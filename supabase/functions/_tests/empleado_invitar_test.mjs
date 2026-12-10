// Prueba de empleado-invitar (SV-0177): solo el administrador da acceso, y nunca a una cuenta que ya existía
// sin haber nacido de una invitación (cuenta creada desde el registro público del sitio).
// Sin red ni base: carga el index.ts real con un cliente simulado que registra cada escritura.
// Uso: node --experimental-strip-types supabase/functions/_tests/empleado_invitar_test.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";

const SRC = process.argv[2] ?? "supabase/functions/empleado-invitar/index.ts";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "empleado-invitar-"));
const env = { SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "srv", SUPABASE_ANON_KEY: "anon" };

// esc: escenario de cada caso. reg: lo que la función intentó hacer.
let esc = {};
let reg = {};

function consulta(tabla) {
  const ops = [];
  const b = new Proxy({}, {
    get(_t, k) {
      if (k === "then") return (res, rej) => Promise.resolve(resultado(tabla, ops)).then(res, rej);
      return (...args) => { ops.push(k); if (k === "upsert") reg.upserts.push({ tabla, fila: args[0] }); return b; };
    },
  });
  return b;
}
function resultado(tabla, ops) {
  if (ops.includes("upsert")) return { error: null };
  if (tabla === "admins") return { data: esc.destinoEsAdmin ? { user_id: "u-destino" } : null, error: null };
  if (tabla === "empleados") return { data: esc.yaEraEmpleado ? { user_id: "u-destino" } : null, error: null };
  return { data: null, error: null };
}

const servicio = {
  from: consulta,
  auth: {
    admin: {
      generateLink: async ({ type }) => {
        reg.links.push(type);
        if (type === "invite" && esc.cuentaExiste) return { data: null, error: { message: "A user with this email address has already been registered" } };
        const invitedAt = type === "invite" ? "2026-12-10T00:00:00Z" : esc.invitedAt ?? null;
        return { data: { user: { id: "u-destino", invited_at: invitedAt }, properties: { hashed_token: "h" } }, error: null };
      },
    },
  },
};
const sesion = {
  rpc: async (fn) => ({ data: fn === "is_admin" ? esc.llamaAdmin : null, error: null }),
  auth: { getUser: async () => ({ data: { user: { id: "u-admin" } }, error: null }) },
};

globalThis.__mock = { createClient: (_url, key) => (key === "srv" ? servicio : sesion) };
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { globalThis.__handler = h; } };
const tmp = path.join(dir, "empleado-invitar.mts");
fs.writeFileSync(tmp, "const { createClient } = globalThis.__mock;\n" + fs.readFileSync(SRC, "utf8").replace(/^import .*$/gm, ""));
await import(pathToFileURL(tmp).href);
const handler = globalThis.__handler;
if (typeof handler !== "function") throw new Error("Deno.serve no registró el handler");

// authorization: null → sin encabezado; string → se envía tal cual.
const pedir = (body, authorization = "Bearer tk") => {
  const headers = { "content-type": "application/json" };
  if (authorization !== null) headers.authorization = authorization;
  return handler(new Request("http://x/empleado-invitar", { method: "POST", headers, body: JSON.stringify(body) }));
};

let ok = 0, fallos = 0;
const exigir = (c, m) => { if (!c) throw new Error(m); };
async function caso(nombre, escenario, fn) {
  esc = escenario;
  reg = { upserts: [], links: [] };
  try { await fn(); ok++; console.log("  ok   " + nombre); }
  catch (e) { fallos++; console.log("  FALLA " + nombre + ": " + e.message); }
}
const datos = { email: "nuevo@example.com", nombre: "Empleado Prueba" };

await caso("sin encabezado de sesión → 401 y sin escrituras", { llamaAdmin: true }, async () => {
  const r = await pedir(datos, null);
  exigir(r.status === 401, "status " + r.status);
  exigir(reg.upserts.length === 0 && reg.links.length === 0, "no debía generar links ni escribir");
});

await caso("encabezado 'Bearer' sin token → 401 y sin escrituras", { llamaAdmin: true }, async () => {
  const r = await pedir(datos, "Bearer ");
  exigir(r.status === 401, "status " + r.status);
  exigir(reg.upserts.length === 0 && reg.links.length === 0, "no debía generar links ni escribir");
});

await caso("quien llama no es administrador → 403 y sin escrituras", { llamaAdmin: false }, async () => {
  const r = await pedir(datos);
  exigir(r.status === 403, "status " + r.status);
  exigir(reg.upserts.length === 0 && reg.links.length === 0, "no debía generar links ni escribir");
});

await caso("correo nuevo → invitación, queda como empleado y recibe link", { llamaAdmin: true }, async () => {
  const r = await pedir(datos);
  const j = await r.json();
  exigir(r.status === 200 && j.ok === true && j.nuevo === true, "respuesta " + r.status + " " + JSON.stringify(j));
  exigir(reg.upserts.length === 1 && reg.upserts[0].tabla === "empleados", "debía guardar el empleado");
  exigir(String(j.link).includes("type=invite"), "link de invitación");
});

await caso("cuenta creada desde el registro público (sin invitación) → se rechaza y no se le da acceso",
  { llamaAdmin: true, cuentaExiste: true, invitedAt: null, yaEraEmpleado: false }, async () => {
  const r = await pedir(datos);
  const j = await r.json();
  exigir(r.status === 409, "status " + r.status + " " + JSON.stringify(j));
  exigir(!j.link, "no debía entregar link");
  exigir(reg.upserts.length === 0, "no debía guardar el empleado");
});

await caso("cuenta que nació de una invitación anterior → link para nueva clave y acceso",
  { llamaAdmin: true, cuentaExiste: true, invitedAt: "2026-12-01T00:00:00Z", yaEraEmpleado: false }, async () => {
  const r = await pedir(datos);
  const j = await r.json();
  exigir(r.status === 200 && j.ok === true && j.nuevo === false, "respuesta " + r.status + " " + JSON.stringify(j));
  exigir(String(j.link).includes("type=recovery"), "link de recuperación");
  exigir(reg.upserts.length === 1, "debía reactivar al empleado");
});

await caso("empleado dado de baja antes (ya estaba en la tabla) → se reactiva",
  { llamaAdmin: true, cuentaExiste: true, invitedAt: null, yaEraEmpleado: true }, async () => {
  const r = await pedir(datos);
  const j = await r.json();
  exigir(r.status === 200 && j.ok === true, "respuesta " + r.status + " " + JSON.stringify(j));
  exigir(reg.upserts.length === 1, "debía reactivar al empleado");
});

await caso("el correo es del administrador → 400 y sin escrituras",
  { llamaAdmin: true, cuentaExiste: true, invitedAt: "2026-11-01T00:00:00Z", destinoEsAdmin: true }, async () => {
  const r = await pedir(datos);
  exigir(r.status === 400, "status " + r.status);
  exigir(reg.upserts.length === 0, "no debía guardar el empleado");
});

await caso("correo inválido → 400 sin generar links", { llamaAdmin: true }, async () => {
  const r = await pedir({ email: "no-es-correo" });
  exigir(r.status === 400, "status " + r.status);
  exigir(reg.links.length === 0, "no debía generar links");
});

console.log(`\n${ok} ok, ${fallos} fallas`);
process.exit(fallos ? 1 : 0);
