// Prueba de mp-reconcile con base y Mercado Pago simulados (sin red).
// Uso: MOTOR=0|1 node --experimental-strip-types supabase/functions/_tests/mp_reconcile_test.mjs supabase/functions/mp-reconcile/index.ts
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";

const SRC = process.argv[2];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mprc-"));
const inline = (f) => fs.readFileSync(f, "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "");
const shared = path.join(path.dirname(SRC), "..", "_shared");
// Se incrusta el código real de reservas y de reglas de pago (las mismas que usa el aviso).
const code = "const { createClient } = globalThis.__mock;\n" + inline(path.join(shared, "reserva.ts")) + "\n" + inline(path.join(shared, "mp_pago.ts")) + "\n" + inline(SRC);
const tmp = path.join(dir, "rc.mts");
fs.writeFileSync(tmp, code);

const MOTOR = process.env.MOTOR === "1";
const H = 3600000, NOW = Date.now();
const hace = (h) => new Date(NOW - h * H).toISOString();
let db, rpcCalls, env, mp, mpFalla, tg, adminOk;
function reset() {
  db = {
    orders: [
      { id: 1, status: "pending", payment_method: "mercadopago", total: 100000, currency: "CLP", mp_payment_id: null, mp_payment_status: null, review_reason: null, created_at: hace(5) },   // pagó (aviso perdido)
      { id: 2, status: "pending", payment_method: "mercadopago", total: 50000, currency: "CLP", mp_payment_id: null, mp_payment_status: null, review_reason: null, created_at: hace(72) },  // abandonó
      { id: 3, status: "pending", payment_method: "mercadopago", total: 50000, currency: "CLP", mp_payment_id: null, mp_payment_status: null, review_reason: null, created_at: hace(10) },  // reciente sin pago
      { id: 4, status: "pending", payment_method: "mercadopago", total: 80000, currency: "CLP", mp_payment_id: null, mp_payment_status: null, review_reason: null, created_at: hace(80) },  // API falla
      { id: 5, status: "pending", payment_method: "mercadopago", total: 90000, currency: "CLP", mp_payment_id: null, mp_payment_status: null, review_reason: null, created_at: hace(60) },  // rechazado y luego aprobado
      { id: 6, status: "pending", payment_method: "mercadopago", total: 90000, currency: "CLP", mp_payment_id: null, mp_payment_status: null, review_reason: null, created_at: hace(6) },   // pagó de menos
      { id: 7, status: "completed", payment_method: "mercadopago", total: 70000, currency: "CLP", mp_payment_id: "700", mp_payment_status: "approved", review_reason: null, created_at: hace(30) },
      { id: 8, status: "pending", payment_method: "webpay", total: 70000, currency: "CLP", mp_payment_id: null, mp_payment_status: null, review_reason: null, created_at: hace(90) },
    ],
    order_items: [1, 2, 3, 4, 5, 6].map((i) => ({ order_id: i, product_id: 10 + i, sku: "SKU" + i, name: "Pieza " + i, quantity: 1 })),
    products: [1, 2, 3, 4, 5, 6].map((i) => ({ id: 10 + i, stock: 1 })),
  };
  mp = {
    "1": [{ id: 101, status: "approved", transaction_amount: 100000, currency_id: "CLP", external_reference: "1" }],
    "2": [], "3": [],
    "5": [{ id: 502, status: "approved", transaction_amount: 90000, currency_id: "CLP", external_reference: "5" },
          { id: 501, status: "rejected", transaction_amount: 90000, currency_id: "CLP", external_reference: "5" }],
    "6": [{ id: 601, status: "approved", transaction_amount: 9000, currency_id: "CLP", external_reference: "6" }],
  };
  mpFalla = new Set(["4"]); rpcCalls = []; tg = []; adminOk = true;
  env = { SUPABASE_URL: "http://x", SUPABASE_ANON_KEY: "anon", MP_ACCESS_TOKEN: "t", SUPABASE_SERVICE_ROLE_KEY: "svc", TELEGRAM_BOT_TOKEN: "b", TELEGRAM_CHAT_ID: "c" };
}

function q(table) {
  const st = { filters: [], op: "select", patch: null, wantRows: false, lim: null };
  const ok = (r) => st.filters.every(([k, c, v]) => {
    if (k === "eq") return String(r[c]) === String(v);
    if (k === "neq") return String(r[c]) !== String(v);
    if (k === "in") return v.map(String).includes(String(r[c]));
    if (k === "gte") return r[c] >= v;
    if (k === "is") return r[c] === v;
    return true;
  });
  const run = () => {
    let rows = db[table].filter(ok);
    if (st.op === "update") { rows.forEach((r) => Object.assign(r, st.patch)); return { data: st.wantRows ? rows.map((r) => ({ id: r.id })) : null, error: null }; }
    if (st.lim) rows = rows.slice(0, st.lim);
    return { data: rows.map((r) => ({ ...r })), error: null };
  };
  const b = {
    select() { if (st.op === "update") st.wantRows = true; return b; },
    update(p) { st.op = "update"; st.patch = p; return b; },
    eq(c, v) { st.filters.push(["eq", c, v]); return b; }, neq(c, v) { st.filters.push(["neq", c, v]); return b; },
    in(c, v) { st.filters.push(["in", c, v]); return b; }, gte(c, v) { st.filters.push(["gte", c, v]); return b; },
    is(c, v) { st.filters.push(["is", c, v]); return b; },
    order() { return b; }, limit(n) { st.lim = n; return b; },
    single() { const r = run(); return Promise.resolve(r.data.length === 1 ? { data: r.data[0], error: null } : { data: null, error: { message: "no rows" } }); },
    then(res, rej) { return Promise.resolve(run()).then(res, rej); },
  };
  return b;
}
const ausente = { code: "PGRST202", message: "Could not find the function" };
globalThis.__mock = {
  createClient: (_u, key) => ({
    from: q,
    auth: { getUser: async () => ({ data: { user: key === "anon" ? { id: "u" } : null } }) },
    rpc: async (name, args) => {
      rpcCalls.push([name, args]);
      if (name === "is_admin") return { data: adminOk, error: null };
      if (name === "try_decrement_product_stock") { const p = db.products.find((x) => x.id === args.p_product_id); if (p && p.stock >= args.p_qty) { p.stock -= args.p_qty; return { data: true, error: null }; } return { data: false, error: null }; }
      if (!MOTOR) return { data: null, error: ausente };
      if (name === "descontar_stock_pedido") { db.order_items.filter((i) => i.order_id === args.p_order_id).forEach((i) => { db.products.find((p) => p.id === i.product_id).stock -= i.quantity; }); return { data: { ok: true }, error: null }; }
      return { data: true, error: null };
    },
  }),
};
let handler;
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("api.telegram.org")) { tg.push(u); return { ok: true, json: async () => ({}) }; }
  const ref = new URL(u).searchParams.get("external_reference");
  if (mpFalla.has(ref)) return { ok: false, status: 500, json: async () => ({}) };
  return { ok: true, json: async () => ({ results: mp[ref] ?? [] }) };
};
reset();
await import(pathToFileURL(tmp).href);

let fallas = 0;
const chk = (n, c, extra = "") => { console.log((c ? "OK    " : "FALLA ") + n + (extra ? "  " + extra : "")); if (!c) fallas++; };
const call = (qs = "", auth = "Bearer svc", method = "POST") => handler(new Request("http://x/mp-reconcile" + qs, { method, headers: auth ? { Authorization: auth } : {} }));
const ord = (id) => db.orders.find((o) => o.id === id);

// Autorización
reset();
chk("sin token: 401", (await call("", "")).status === 401);
adminOk = false; chk("usuario no admin: 401", (await call("", "Bearer jwt-usuario")).status === 401);
adminOk = true; chk("admin con sesión: 200", (await call("", "Bearer jwt-usuario")).status === 200);
chk("GET rechazado", (await call("", "Bearer svc", "GET")).status === 405);

// Solo informe: no escribe nada
reset();
const antes = JSON.stringify(db);
const r1 = await (await call()).json();
chk("por defecto solo informa", r1.resumen.modo === "solo_informe");
chk("solo informe no cambia la base", JSON.stringify(db) === antes);
chk("solo informe no avisa por Telegram", tg.length === 0);
chk("revisa solo MP pending/processing (6)", r1.resumen.revisadas === 6, JSON.stringify(r1.resumen));
chk("informa 3 con pago, 1 a cancelar, 1 esperar, 1 error API", r1.resumen.con_pago === 3 && r1.resumen.cancelar_sin_pago === 1 && r1.resumen.esperar === 1 && r1.resumen.error_api === 1);
const d5 = r1.detalle.find((d) => d.orden === 5);
chk("con rechazado + aprobado elige el aprobado", d5 && d5.pago === "502");

// Aplicar
reset();
const r2 = await (await call("?aplicar=1")).json();
chk("aplicar: orden 1 completada", ord(1).status === "completed" && ord(1).mp_payment_id === "101");
chk("aplicar: stock de la 1 descontado una vez", db.products.find((p) => p.id === 11).stock === 0);
chk("aplicar: orden 2 (72 h, sin pagos) cancelada", ord(2).status === "cancelled" && ord(2).mp_payment_status === "sin_pago");
chk("aplicar: reserva de la 2 liberada", rpcCalls.some(([n, a]) => n === "liberar_reserva_pedido" && a.p_order_id === 2));
chk("aplicar: orden 3 (10 h) sigue pendiente", ord(3).status === "pending");
chk("aplicar: orden 4 (API falló) no se toca", ord(4).status === "pending" && ord(4).mp_payment_status === null);
chk("aplicar: orden 5 completada con el pago aprobado", ord(5).status === "completed" && ord(5).mp_payment_id === "502");
chk("aplicar: orden 6 (pagó de menos) queda en revisión", ord(6).status === "processing" && /revisar/.test(ord(6).review_reason || ""));
chk("aplicar: stock de la 6 no se descuenta", db.products.find((p) => p.id === 16).stock === 1);
chk("aplicar: completada y webpay no se tocan", ord(7).status === "completed" && ord(8).status === "pending");
chk("aplicar: avisos de venta y de monto", tg.length === 3, "avisos=" + tg.length);

// Idempotencia
const snap = JSON.stringify(db.orders), stock = JSON.stringify(db.products), avisos = tg.length;
await call("?aplicar=1");
chk("segunda ejecución no cambia órdenes", JSON.stringify(db.orders) === snap);
chk("segunda ejecución no descuenta stock", JSON.stringify(db.products) === stock);
chk("segunda ejecución no repite avisos", tg.length === avisos, `${avisos} → ${tg.length}`);

// Carrera: la orden 2 recibe un pago entre la búsqueda y la cancelación
reset();
delete mp["1"]; delete mp["5"]; delete mp["6"]; mpFalla = new Set(["1", "3", "4", "5", "6"]);
ord(2).mp_payment_id = "999";
await call("?aplicar=1");
chk("no cancela si ya tiene un pago registrado", ord(2).status === "pending");

console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTODO OK");
process.exit(fallas ? 1 : 0);
