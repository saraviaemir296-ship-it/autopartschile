// Prueba de la confirmación escrita por correo (sin red: base y Brevo simulados).
// Uso: node --experimental-strip-types supabase/functions/_tests/confirmacion_test.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL, fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, "..", "_shared", "confirmacion.ts"), "utf8").replace(/^import .*$/gm, "");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "conf-"));
fs.writeFileSync(path.join(dir, "c.mts"), src);

let env = {};
globalThis.Deno = { env: { get: (k) => env[k] } };

// Base simulada mínima: select/eq/is/single/update/gte/limit con filtros acumulados.
let db;
function mk(table) {
  const f = []; let upd = null; let one = false; let lim = null;
  const api = {
    select() { return api; }, single() { one = true; return api; }, limit(n) { lim = n; return api; },
    eq(c, v) { f.push((r) => r[c] === v); return api; }, is(c, v) { f.push((r) => r[c] === v); return api; },
    gte(c, v) { f.push((r) => r[c] >= v); return api; },
    in(c, vs) { f.push((r) => vs.includes(r[c])); return api; },
    update(v) { upd = v; return api; },
    then(res, rej) {
      try {
        let rows = db[table].filter((r) => f.every((fn) => fn(r)));
        if (upd) { rows.forEach((r) => Object.assign(r, upd)); }
        if (lim) rows = rows.slice(0, lim);
        res({ data: one ? rows[0] ?? null : rows.map((r) => ({ ...r })), error: null });
      } catch (e) { rej(e); }
    },
  };
  return api;
}
const supabase = { from: (t) => mk(t) };

let sent, brevoMode;
globalThis.fetch = async (_url, init) => {
  sent.push(JSON.parse(init.body));
  if (brevoMode === "down") throw new Error("ECONNRESET");
  if (brevoMode === "500") return new Response(JSON.stringify({ message: "fallo" }), { status: 500 });
  return new Response(JSON.stringify({ messageId: "<m" + sent.length + ">" }), { status: 201 });
};

function reset(status = "completed") {
  db = {
    orders: [{ id: 7, status, total: 249990, subtotal: 249990, shipping: 0, delivery_method: "pickup", carrier: null, customer_id: 1, payment_method: "mercadopago", created_at: new Date().toISOString(),
      notes: JSON.stringify({ condiciones: { version: "2026-12-09-provisional", aceptadas: true, registradas_at: "2026-12-10T03:00:00Z" } }) }],
    customers: [{ id: 1, email: "cliente@example.com" }],
    products: [{ sku: "CIAZ-ECU-CF", condicion: null }],
    order_items: [{ order_id: 7, sku: "CIAZ-ECU-CF", name: "Computador Ciaz", quantity: 1, unit_price: 249990, total_price: 249990 }],
  };
  sent = []; brevoMode = "ok"; env = { BREVO_API_KEY: "x", CONFIRM_FROM_EMAIL: "ventas@desarmaduriasaravia.cl", VENDEDOR_RAZON_SOCIAL: "RAZON DE PRUEBA SPA", VENDEDOR_RUT: "11.111.111-1", CONFIRM_MODO: "real" };
}
const notesOf = () => JSON.parse(db.orders[0].notes);

const { enviarConfirmacion, reintentarConfirmaciones } = await import(pathToFileURL(path.join(dir, "c.mts")).href);
let fail = 0;
const ok = (c, m) => { console.log((c ? "  OK     " : "  FALLA  ") + m); if (!c) fail++; };

reset(); env = {};
ok(await enviarConfirmacion(supabase, 7, "webpay") === "omitido" && sent.length === 0, "sin secretos de Brevo no envía nada");
reset(); delete env.VENDEDOR_RUT;
ok(await enviarConfirmacion(supabase, 7, "webpay") === "omitido" && sent.length === 0, "sin RUT real del vendedor no envía (no se inventa)");
reset(); await enviarConfirmacion(supabase, 7, "webpay");
ok(/RAZON DE PRUEBA SPA/.test(sent[0].htmlContent) && /11\.111\.111-1/.test(sent[0].htmlContent) && /\$249\.990/.test(sent[0].htmlContent) && /Copia íntegra/.test(sent[0].htmlContent) && /7 días/.test(sent[0].htmlContent) && /5 días/.test(sent[0].htmlContent), "contenido: vendedor, RUT, precios, copia íntegra de condiciones y garantías");

reset();
let r = await enviarConfirmacion(supabase, 7, "mercadopago");
ok(r === "enviado" && sent.length === 1, "pedido pagado → un correo");
ok(sent[0].to[0].email === "cliente@example.com" && /#7/.test(sent[0].subject), "va al comprador e identifica el pedido");
ok(/Mercado Pago/.test(sent[0].htmlContent) && /2026-12-09-provisional/.test(sent[0].htmlContent) && /retracto/i.test(sent[0].htmlContent), "incluye medio de pago, versión de condiciones y retracto");
ok(notesOf().confirmacion_escrita.estado === "enviado" && notesOf().condiciones.aceptadas === true, "registro del envío sin borrar las condiciones aceptadas");
ok(!JSON.stringify(notesOf()).includes("cliente@example.com"), "el correo del comprador no se copia al registro");
ok(await enviarConfirmacion(supabase, 7, "mercadopago") === "ya_enviado" && sent.length === 1, "aviso repetido → no duplica el correo");

reset();
const [a, b] = await Promise.all([enviarConfirmacion(supabase, 7, "mercadopago"), enviarConfirmacion(supabase, 7, "mercadopago")]);
ok(sent.length === 1 && [a, b].includes("enviado"), "dos avisos simultáneos → un solo correo");

reset(); brevoMode = "500";
r = await enviarConfirmacion(supabase, 7, "webpay");
ok(r === "error" && db.orders[0].status === "completed" && db.orders[0].total === 249990, "Brevo falla → el pedido sigue pagado y sin cambios de monto");
ok(notesOf().confirmacion_escrita.estado === "error" && notesOf().confirmacion_escrita.intentos === 1, "la falla queda registrada con el intento");

reset(); brevoMode = "500";
await enviarConfirmacion(supabase, 7, "webpay");
await reintentarConfirmaciones(supabase); await reintentarConfirmaciones(supabase); await reintentarConfirmaciones(supabase);
ok(sent.length === 3 && notesOf().confirmacion_escrita.intentos === 3, "reintentos controlados: tope de 3 intentos");
brevoMode = "ok";
ok(await enviarConfirmacion(supabase, 7, "webpay") === "agotado" && sent.length === 3, "después del tope no sigue intentando");

reset("pending");
ok(await enviarConfirmacion(supabase, 7, "webpay") === "omitido" && sent.length === 0, "pedido no pagado → no envía");

reset(); db.customers[0].email = null;
ok(await enviarConfirmacion(supabase, 7, "webpay") === "error" && sent.length === 0, "pedido sin correo → registra error, no envía");

// Modo prueba: cargar los secretos no activa envíos a clientes.
reset(); delete env.CONFIRM_MODO;
ok(await enviarConfirmacion(supabase, 7, "webpay") === "omitido" && sent.length === 0, "secretos cargados sin modo real ni correo de prueba → no envía nada");
reset(); delete env.CONFIRM_MODO; env.CONFIRM_TEST_TO = "prueba@autorizado.test";
r = await enviarConfirmacion(supabase, 7, "webpay");
ok(r === "prueba" && sent.length === 1 && sent[0].to[0].email === "prueba@autorizado.test" && /^\[PRUEBA\]/.test(sent[0].subject), "modo prueba → solo al correo autorizado, asunto [PRUEBA], nunca al cliente");
ok(await enviarConfirmacion(supabase, 7, "webpay") === "ya_enviado" && sent.length === 1, "modo prueba: aviso repetido no manda otra copia");
env.CONFIRM_MODO = "real";
ok(await enviarConfirmacion(supabase, 7, "webpay") === "enviado" && sent.length === 2 && sent[1].to[0].email === "cliente@example.com", "al autorizar modo real, el cliente recibe su confirmación");

// Brevo pudo aceptar y se perdió la respuesta: no se reenvía solo.
reset(); brevoMode = "down";
r = await enviarConfirmacion(supabase, 7, "webpay");
await reintentarConfirmaciones(supabase); await reintentarConfirmaciones(supabase);
ok(r === "incierto" && sent.length === 1 && notesOf().confirmacion_escrita.estado === "incierto", "sin respuesta de Brevo → queda incierto para revisión, sin reenvío automático");
reset();
const n0 = notesOf(); n0.confirmacion_escrita = { estado: "enviando", intentos: 1, version: "x", medio_pago: "webpay", at: new Date(Date.now() - 3600e3).toISOString() };
db.orders[0].notes = JSON.stringify(n0);
ok(await enviarConfirmacion(supabase, 7, "webpay") === "incierto" && sent.length === 0 && notesOf().confirmacion_escrita.estado === "incierto", "proceso caído a mitad del envío → incierto, no se arriesga un duplicado");

reset(); db.products[0].condicion = "nuevo";
await enviarConfirmacion(supabase, 7, "webpay");
ok(/CIAZ-ECU-CF\) — nuevo/.test(sent[0].htmlContent), "pieza marcada nueva en la ficha → el correo dice nuevo (art. 14)");
reset(); await enviarConfirmacion(supabase, 7, "webpay");
ok(/CIAZ-ECU-CF\) — condición según la ficha publicada \(no registrada en el pedido\)/.test(sent[0].htmlContent) && !/CIAZ-ECU-CF\) — usado/.test(sent[0].htmlContent),
   "sin condición verificada → no se supone «usado»; se dice que no está registrada");
reset(); db.products[0].condicion = "usado";
await enviarConfirmacion(supabase, 7, "webpay");
ok(/CIAZ-ECU-CF\) — usado/.test(sent[0].htmlContent), "ficha marcada usada → el correo dice usado");
reset(); db.products[0].condicion = "nuevo"; db.order_items[0].metadata = { instantanea: { condicion: "usado" } };
await enviarConfirmacion(supabase, 7, "webpay");
ok(/CIAZ-ECU-CF\) — usado/.test(sent[0].htmlContent), "la instantánea del pedido manda sobre la ficha actual (cambios posteriores no alteran la venta)");
delete db.order_items[0].metadata;

console.log(fail ? `\n${fail} FALLAS` : "\nTodo OK");
process.exit(fail ? 1 : 0);
