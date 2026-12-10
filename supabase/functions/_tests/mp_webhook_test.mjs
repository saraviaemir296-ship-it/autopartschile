// Prueba de mp-webhook con base y Mercado Pago simulados (sin red).
// Uso: node --experimental-strip-types supabase/functions/_tests/mp_webhook_test.mjs supabase/functions/mp-webhook/index.ts
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

const SRC = process.argv[2];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mpwh-"));
let code = fs.readFileSync(SRC, "utf8").replace(/^import .*$/gm, "");
// El módulo compartido de reservas se incrusta tal cual (sin import/export) para probar el código real.
const RESERVA = path.join(path.dirname(SRC), "..", "_shared", "reserva.ts");
const reservaSrc = fs.existsSync(RESERVA) ? fs.readFileSync(RESERVA, "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "") : "";
const CONFIRM = path.join(path.dirname(SRC), "..", "_shared", "confirmacion.ts");
const confirmSrc = fs.existsSync(CONFIRM) ? fs.readFileSync(CONFIRM, "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "") : "";
code = "const { createClient } = globalThis.__mock;\n" + reservaSrc + "\n" + confirmSrc + "\n" + code;
const tmp = path.join(dir, "wh.mts");
fs.writeFileSync(tmp, code);

// ---------- Base simulada ----------
let db, rpcCalls, env, mpPayments, tg;
// MOTOR=1 simula la migración de reservas aplicada (descontar_stock_pedido existe); MOTOR=0, sin aplicar.
const MOTOR = process.env.MOTOR === "1";
function reset() {
  db = {
    orders: [{ id: 1, status: "pending", total: 494990, currency: "CLP", mp_payment_id: null, mp_payment_status: null, review_reason: null }],
    order_items: [{ order_id: 1, product_id: 10, sku: "CAJA", name: "Caja de cambios", quantity: 1 }],
    products: [{ id: 10, stock: 1 }],
  };
  rpcCalls = []; tg = [];
  mpPayments = {};
  env = { SUPABASE_URL: "http://x", MP_ACCESS_TOKEN: "t", SUPABASE_SERVICE_ROLE_KEY: "k", MP_WEBHOOK_SECRET: "", TELEGRAM_BOT_TOKEN: "b", TELEGRAM_CHAT_ID: "c" };
}
function q(table) {
  const st = { table, filters: [], op: "select", patch: null, wantRows: false };
  const match = (r) => st.filters.every(([k, c, v]) => (k === "eq" ? String(r[c]) === String(v) : String(r[c]) !== String(v)));
  const run = () => {
    const rows = db[table].filter(match);
    if (st.op === "update") { rows.forEach((r) => Object.assign(r, st.patch)); return { data: st.wantRows ? rows.map((r) => ({ id: r.id })) : null, error: null }; }
    return { data: rows.map((r) => ({ ...r })), error: null };
  };
  const b = {
    select() { if (st.op === "update") st.wantRows = true; return b; },
    update(p) { st.op = "update"; st.patch = p; return b; },
    eq(c, v) { st.filters.push(["eq", c, v]); return b; },
    neq(c, v) { st.filters.push(["neq", c, v]); return b; },
    single() { const r = run(); return Promise.resolve(r.data.length === 1 ? { data: r.data[0], error: null } : { data: null, error: { message: "no rows" } }); },
    maybeSingle() { const r = run(); return Promise.resolve({ data: r.data[0] ?? null, error: null }); },
    then(res, rej) { return Promise.resolve(run()).then(res, rej); },
  };
  return b;
}
globalThis.__mock = {
  createClient: () => ({
    from: q,
    rpc: (name, args) => {
      if (name === "try_decrement_product_stock") {
        rpcCalls.push(args);
        const p = db.products.find((x) => x.id === args.p_product_id);
        if (!p || p.stock < args.p_qty) return Promise.resolve({ data: false, error: null });
        p.stock -= args.p_qty;
        return Promise.resolve({ data: true, error: null });
      }
      if (!MOTOR) return Promise.resolve({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
      if (name === "descontar_stock_pedido") {
        rpcCalls.push(args);
        db.confirmadas = db.confirmadas || new Set();
        if (db.confirmadas.has(args.p_order_id)) return Promise.resolve({ data: { ok: true, idempotente: true }, error: null });
        const items = db.order_items.filter((i) => Number(i.order_id) === args.p_order_id);
        const faltan = items.filter((i) => { const p = db.products.find((x) => x.id === i.product_id); return !p || p.stock < i.quantity; }).map((i) => i.sku);
        if (faltan.length) return Promise.resolve({ data: { ok: false, motivo: "pagado_sin_stock", no_disponibles: faltan }, error: null });
        items.forEach((i) => { db.products.find((x) => x.id === i.product_id).stock -= i.quantity; });
        db.confirmadas.add(args.p_order_id);
        return Promise.resolve({ data: { ok: true }, error: null });
      }
      if (name === "reserva_en_revision") { db.enRevision = (db.enRevision || 0) + 1; return Promise.resolve({ data: true, error: null }); }
      return Promise.resolve({ data: null, error: { code: "PGRST202", message: "Could not find the function " + name } });
    },
  }),
};
let handler;
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
globalThis.fetch = async (url, init) => {
  if (String(url).includes("api.telegram.org")) { tg.push(JSON.parse(init.body).text); return { ok: true, status: 200, json: async () => ({}) }; }
  const id = String(url).split("/").pop();
  const p = mpPayments[id];
  return p ? { ok: true, status: 200, json: async () => p } : { ok: false, status: 404, json: async () => ({}) };
};

reset();
await import(pathToFileURL(tmp).href + "?v=" + Date.now());

function aviso(id, headers = {}) {
  return handler(new Request("http://x/mp-webhook?type=payment&data.id=" + id, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ type: "payment", data: { id: String(id) } }) }));
}
function pago(id, status, amount = 494990, cur = "CLP", ref = "1") { mpPayments[id] = { id: Number(id), status, transaction_amount: amount, currency_id: cur, external_reference: ref }; }
const o = () => db.orders[0];
let fallas = 0;
function ok(cond, msg) { console.log((cond ? "  OK   " : "  FALLA") + "  " + msg); if (!cond) fallas++; }

async function caso(nombre, fn) { reset(); console.log(nombre); await fn(); }
// El secreto se lee al cargar el módulo; para probar firma se recarga.
async function recargar() { await import(pathToFileURL(tmp).href + "?v=" + Math.random()); }

await caso("1. Pago aprobado por el monto correcto", async () => {
  pago(111, "approved"); await aviso(111);
  ok(o().status === "completed" && o().mp_payment_id === "111", "orden completada con el pago 111");
  ok(rpcCalls.length === 1 && db.products[0].stock === 0, "stock descontado una vez (1 → 0)");
  ok(!o().review_reason, "sin marca de revisión");
  ok(tg.length === 1 && /✅ Venta web pagada \(Mercado Pago\) #1 por \$494\.990/.test(tg[0]) && /Caja de cambios \(CAJA\)/.test(tg[0]), "1 aviso Telegram: " + JSON.stringify(tg[0]));
});
await caso("2. Mercado Pago repite el mismo aviso 3 veces", async () => {
  pago(111, "approved"); await aviso(111); await aviso(111); await aviso(111);
  ok(rpcCalls.length === 1, "stock descontado solo una vez");
  ok(tg.length === 1, "un solo aviso de venta por Telegram");
});
await caso("2b. Dos avisos llegan al mismo tiempo", async () => {
  pago(111, "approved"); await Promise.all([aviso(111), aviso(111)]);
  ok(rpcCalls.length === 1, "stock descontado solo una vez");
});
await caso("3. Orden pagada; llega aviso de un pago viejo rechazado (otro id) y luego el aprobado otra vez", async () => {
  pago(111, "approved"); pago(99, "rejected"); await aviso(111); await aviso(99); await aviso(111);
  ok(o().status === "completed" && o().mp_payment_id === "111", "sigue completada con el pago 111");
  ok(rpcCalls.length === 1, "stock descontado solo una vez");
});
await caso("4. Pago aprobado y luego reembolsado", async () => {
  pago(111, "approved"); await aviso(111); pago(111, "refunded"); await aviso(111);
  ok(o().status === "refunded" && /revisar/.test(o().review_reason || ""), "orden en 'refunded' con marca para Emir");
  pago(111, "refunded"); await aviso(111);
  ok(tg.filter((t) => t.startsWith("⚠️")).length === 1, "un solo aviso de reembolso aunque se repita");
  pago(111, "approved"); await aviso(111);
  ok(o().status === "refunded" && rpcCalls.length === 1, "un aviso tardío 'approved' no la revive ni descuenta de nuevo");
});
await caso("5. Pago aprobado por MENOS que el total", async () => {
  pago(111, "approved", 1000); await aviso(111); await aviso(111);
  ok(o().status === "processing" && /revisar/.test(o().review_reason || ""), "queda 'processing' con marca para Emir");
  ok(rpcCalls.length === 0, "no descuenta stock");
  ok(tg.length === 1 && tg[0].startsWith("🚨"), "un solo aviso 🚨 aunque se repita: " + JSON.stringify(tg[0]));
});
await caso("6. Pago aprobado en otra moneda", async () => {
  pago(111, "approved", 494990, "USD"); await aviso(111);
  ok(o().status === "processing" && rpcCalls.length === 0, "queda 'processing' sin descontar stock");
});
await caso("7. Pieza única pagada cuando otra venta ya la dejó en 0", async () => {
  db.products[0].stock = 0; pago(111, "approved"); await aviso(111);
  ok(o().status === "completed" && /sin stock/i.test(o().review_reason || ""), "completada y marcada 'Pagada sin stock' para avisar al cliente");
  ok(tg.length === 1 && /SIN STOCK: CAJA/.test(tg[0]), "el aviso de venta dice SIN STOCK");
});
await caso("8. Pago pendiente y luego rechazado", async () => {
  pago(111, "in_process"); await aviso(111);
  ok(o().status === "processing", "en proceso → 'processing'");
  pago(111, "rejected"); await aviso(111);
  ok(o().status === "cancelled" && rpcCalls.length === 0, "rechazado → 'cancelled' sin tocar stock");
});
await caso("9. Aviso falso: id inexistente o no numérico, otro topic, orden inexistente", async () => {
  const r1 = await aviso(555); const r2 = await aviso("abc"); pago(112, "approved", 494990, "CLP", "999"); const r3 = await aviso(112);
  ok([r1, r2, r3].every((r) => r.status === 200) && o().status === "pending" && rpcCalls.length === 0, "responde 200 y no cambia nada");
});
await caso("10. Con MP_WEBHOOK_SECRET: firma inválida y firma válida", async () => {
  env.MP_WEBHOOK_SECRET = "secreto"; await recargar();
  pago(111, "approved");
  const malo = await aviso(111, { "x-signature": "ts=1,v1=deadbeef", "x-request-id": "r1" });
  ok(malo.status === 403 && o().status === "pending", "firma inválida → 403, sin cambios");
  const sin = await aviso(111);
  ok(sin.status === 403, "sin firma → 403");
  const ts = "1764600000", rid = "req-1";
  const v1 = crypto.createHmac("sha256", "secreto").update(`id:111;request-id:${rid};ts:${ts};`).digest("hex");
  const bueno = await aviso(111, { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": rid });
  ok(bueno.status === 200 && o().status === "completed", "firma válida → procesa y completa");
});
console.log(fallas ? `\n${fallas} FALLA(S)` : "\nTodo OK");
process.exit(fallas ? 1 : 0);
