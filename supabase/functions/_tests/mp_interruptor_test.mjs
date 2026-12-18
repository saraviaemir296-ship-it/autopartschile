// Prueba del interruptor de servidor de Mercado Pago (SV-0002) en mp-create-preference.
// Sin red ni base: carga el index.ts real con dependencias simuladas que cuentan cada llamada.
// Uso: node --experimental-strip-types supabase/functions/_tests/mp_interruptor_test.mjs supabase/functions/mp-create-preference/index.ts
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";

const SRC = process.argv[2] || "supabase/functions/mp-create-preference/index.ts";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mpsw-"));
const code = "const { createClient, cotizarDespacho, preciosOferta, liberarPedido, reservarPedido, revisarLimitePedido, MSG_LIMITE } = globalThis.__mock;\n" +
  fs.readFileSync(SRC, "utf8").replace(/^import .*$/gm, "");
const tmp = path.join(dir, "mp.mts");
fs.writeFileSync(tmp, code);

let env = {};
let llamadas = { db: 0, fetch: 0, reserva: 0 };
const consulta = () => new Proxy(function () {}, {
  get: (_t, k) => (k === "then" ? (res) => res({ data: [], error: null }) : consulta()),
  apply: () => { llamadas.db++; return consulta(); },
});
globalThis.__mock = {
  createClient: () => ({ from: () => { llamadas.db++; return consulta(); }, rpc: async () => { llamadas.db++; return { data: null, error: null }; } }),
  cotizarDespacho: async () => ({ ok: true, costo: 0 }),
  preciosOferta: async () => new Map(),
  liberarPedido: async () => { llamadas.reserva++; },
  reservarPedido: async () => { llamadas.reserva++; return { ok: true }; },
  revisarLimitePedido: async () => ({ ok: true }),   // tope SV-0220: probado en montadas_test y webpay_test
  MSG_LIMITE: "limite",
};
let handler;
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
globalThis.fetch = async () => { llamadas.fetch++; return new Response("{}", { status: 500 }); };

await import(pathToFileURL(tmp).href);
if (typeof handler !== "function") throw new Error("Deno.serve no registró el handler");

const pedir = (body) => handler(new Request("http://x/mp-create-preference", {
  method: "POST", headers: { "content-type": "application/json", origin: "https://desarmaduriasaravia.cl" }, body: JSON.stringify(body),
}));
const cuerpoValido = {
  items: [{ sku: "TEST-1", quantity: 1 }],
  customer: { email: "prueba@example.com", first_name: "Prueba" },
  delivery: { method: "retiro" },
};

let ok = 0, fallos = 0;
async function caso(nombre, fn) {
  llamadas = { db: 0, fetch: 0, reserva: 0 };
  try { await fn(); ok++; console.log("  ✓ " + nombre); }
  catch (e) { fallos++; console.log("  ✗ " + nombre + " → " + e.message); }
}
const exigir = (c, m) => { if (!c) throw new Error(m); };

await caso("MP_ENABLED=false: responde 503 mp_deshabilitado sin tocar base, reservas ni Mercado Pago", async () => {
  env = { SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "k", MP_ACCESS_TOKEN: "x", MP_ENABLED: "false" };
  const r = await pedir(cuerpoValido);
  const j = await r.json();
  exigir(r.status === 503, "status " + r.status);
  exigir(j.code === "mp_deshabilitado", "code " + j.code);
  exigir(/Webpay/.test(j.error) && /WhatsApp/.test(j.error), "el mensaje debe ofrecer alternativas");
  exigir(llamadas.db === 0 && llamadas.fetch === 0 && llamadas.reserva === 0, "hubo llamadas: " + JSON.stringify(llamadas));
});
await caso("MP_ENABLED=FALSE con espacios también apaga", async () => {
  env = { SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "k", MP_ACCESS_TOKEN: "x", MP_ENABLED: "  FALSE " };
  const r = await pedir(cuerpoValido);
  exigir(r.status === 503, "status " + r.status);
});
await caso("El 503 conserva CORS para el sitio (el checkout puede leer el mensaje)", async () => {
  env = { SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "k", MP_ACCESS_TOKEN: "x", MP_ENABLED: "false" };
  const r = await pedir(cuerpoValido);
  exigir(r.status === 503, "status " + r.status);
  exigir(r.headers.get("access-control-allow-origin") === "https://desarmaduriasaravia.cl", "falta Access-Control-Allow-Origin");
});
await caso("Sin MP_ENABLED: el interruptor no actúa (sigue la validación normal)", async () => {
  env = { SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "k", MP_ACCESS_TOKEN: "x" };
  const r = await pedir({ items: [] });
  const j = await r.json();
  exigir(r.status === 400 && j.error === "items vacío", "esperaba 400 items vacío, llegó " + r.status + " " + JSON.stringify(j));
});
await caso("MP_ENABLED=true: el interruptor no actúa", async () => {
  env = { SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "k", MP_ACCESS_TOKEN: "x", MP_ENABLED: "true" };
  const r = await pedir({ items: [] });
  exigir(r.status === 400, "status " + r.status);
});
await caso("OPTIONS (preflight CORS) responde aunque MP esté apagado", async () => {
  env = { SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "k", MP_ACCESS_TOKEN: "x", MP_ENABLED: "false" };
  const r = await handler(new Request("http://x/mp-create-preference", { method: "OPTIONS", headers: { origin: "https://desarmaduriasaravia.cl" } }));
  exigir(r.status === 200, "status " + r.status);
});

console.log(`\n${ok} pruebas OK, ${fallos} fallidas`);
process.exit(fallos ? 1 : 0);
