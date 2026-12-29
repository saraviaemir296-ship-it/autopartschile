// Pruebas simuladas (sin red) de los cupones en las funciones de pago.
// Corre sobre el parche de producción (docs/despliegues/2026-12-29-cupones/parche) con run_cupones.sh.
import { db } from "./sb_mock.ts";

Deno.env.set("SUPABASE_URL", "https://proj.supabase.co");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "svc");
Deno.env.set("MP_ACCESS_TOKEN", "mp");

const handlers: Record<string, (r: Request) => Promise<Response>> = {};
let currentName = "";
(Deno as any).serve = (h: any) => { handlers[currentName] = h; return {} as any; };
currentName = "webpay"; await import("./webpay-create-transaction.ts");
currentName = "mp"; await import("./mp-create-preference.ts");

const calls: Array<{ url: string; body: any }> = [];
(globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
  const body = init.body ? JSON.parse(String(init.body)) : null;
  calls.push({ url, body });
  if (url.includes("webpay")) return new Response(JSON.stringify({ token: "tokX", url: "https://webpay/pay" }), { status: 200 });
  if (url.includes("mercadopago")) return new Response(JSON.stringify({ id: "pref1", init_point: "https://mp/pay" }), { status: 201 });
  throw new Error("fetch inesperado " + url);
};

const HOY = new Date().toISOString();
function reset(precio = 100000) {
  db.tables = { orders: [], order_items: [], products: [], customers: [] } as any;
  (db.tables as any).cupones = [
    { codigo: "SAR-X7K2", porcentaje: 10, usos_max: 1, vence_at: null, activo: true, email: "cliente@correo.cl" },
    { codigo: "LIBRE-20", porcentaje: 20, usos_max: 5, vence_at: null, activo: true, email: null },
    { codigo: "VENCIDO-1", porcentaje: 10, usos_max: 1, vence_at: "2026-01-01T00:00:00Z", activo: true, email: null },
    { codigo: "APAGADO-1", porcentaje: 10, usos_max: 1, vence_at: null, activo: false, email: null },
  ];
  db.rpcCalls = [];
  calls.length = 0;
  db.tables.products.push({ id: 7, sku: "COMP-1", name: "Compresor", price_sale: precio, stock: 1, is_active: true });
}
const req = (extra: any = {}) => new Request("https://x/fn", {
  method: "POST",
  body: JSON.stringify({ items: [{ sku: "COMP-1", quantity: 1 }], customer: { email: "Cliente@Correo.cl" }, delivery: { method: "pickup" }, ...extra }),
});
const nuevo = () => db.tables.orders[db.tables.orders.length - 1];
const tbkMonto = () => calls.find((c) => c.url.includes("webpay"))?.body?.amount;
const mpItems = () => calls.find((c) => c.url.includes("mercadopago"))?.body?.items ?? [];

const results: string[] = [];
async function t(name: string, fn: () => Promise<void>) {
  try { await fn(); results.push("PASS " + name); } catch (e) { results.push("FAIL " + name + ": " + (e as Error).message); }
}
function assert(c: unknown, m: string) { if (!c) throw new Error(m); }

for (const fn of ["webpay", "mp"]) {
  await t(`${fn}: sin cupón cobra el precio completo`, async () => {
    reset(); const r = await handlers[fn](req());
    assert(r.status === 200, "status " + r.status);
    assert(Number(nuevo().total) === 100000 && Number(nuevo().descuento) === 0 && nuevo().cupon_codigo === null, "orden " + JSON.stringify(nuevo()));
    if (fn === "webpay") assert(tbkMonto() === 100000, "monto TBK " + tbkMonto());
    else assert(mpItems().length === 1 && mpItems()[0].unit_price === 100000, "items MP " + JSON.stringify(mpItems()));
  });
  await t(`${fn}: cupón del cliente descuenta 10% (mayúsculas y espacios no importan)`, async () => {
    reset(); const r = await handlers[fn](req({ cupon: " sar-x7k2 " }));
    assert(r.status === 200, "status " + r.status);
    const o = nuevo();
    assert(Number(o.subtotal) === 100000 && Number(o.descuento) === 10000 && Number(o.total) === 90000 && o.cupon_codigo === "SAR-X7K2", "orden " + JSON.stringify(o));
    if (fn === "webpay") assert(tbkMonto() === 90000, "monto TBK " + tbkMonto());
    else {
      const suma = mpItems().reduce((n: number, i: any) => n + i.unit_price * i.quantity, 0);
      assert(suma === 90000 && mpItems().every((i: any) => i.unit_price > 0), "items MP " + JSON.stringify(mpItems()));
    }
    assert(Number(db.tables.order_items[0].unit_price) === 100000, "el ítem guarda el precio publicado");
  });
  await t(`${fn}: cupón con otro correo se rechaza sin crear pedido`, async () => {
    reset(); const r = await handlers[fn](new Request("https://x", { method: "POST", body: JSON.stringify({ items: [{ sku: "COMP-1" }], customer: { email: "otro@correo.cl" }, delivery: { method: "pickup" }, cupon: "SAR-X7K2" }) }));
    const j = await r.json();
    assert(r.status === 400 && j.code === "cupon_invalido", "resp " + r.status + JSON.stringify(j));
    assert(db.tables.orders.length === 0 && calls.length === 0, "no debió crear pedido ni llamar al medio de pago");
  });
  for (const c of ["VENCIDO-1", "APAGADO-1", "NO-EXISTE", "x' or 1=1"]) {
    await t(`${fn}: cupón ${c} se rechaza`, async () => {
      reset(); const r = await handlers[fn](req({ cupon: c }));
      assert(r.status === 400 && db.tables.orders.length === 0 && calls.length === 0, "status " + r.status);
    });
  }
  await t(`${fn}: cupón de uso único ya usado se rechaza`, async () => {
    reset(); db.tables.orders.push({ id: 99, status: "completed", cupon_codigo: "SAR-X7K2", created_at: HOY });
    const r = await handlers[fn](req({ cupon: "SAR-X7K2" }));
    assert(r.status === 400 && db.tables.orders.length === 1, "status " + r.status);
  });
  await t(`${fn}: un pedido cancelado libera el cupón`, async () => {
    reset(); db.tables.orders.push({ id: 99, status: "cancelled", cupon_codigo: "SAR-X7K2", created_at: HOY });
    const r = await handlers[fn](req({ cupon: "SAR-X7K2" }));
    assert(r.status === 200 && Number(nuevo().total) === 90000, "status " + r.status);
  });
  await t(`${fn}: dos pagos simultáneos con el mismo cupón: el segundo se anula`, async () => {
    reset(); db.tables.orders.push({ id: 99, status: "pending", cupon_codigo: "SAR-X7K2", created_at: HOY });
    (db as any).carreraCupon = true; // la revisión previa no ve el pedido #99
    const r = await handlers[fn](req({ cupon: "SAR-X7K2" }));
    const j = await r.json();
    assert(r.status === 409 && j.code === "cupon_invalido", "resp " + r.status + JSON.stringify(j));
    assert(nuevo().status === "cancelled" && calls.length === 0, "el pedido nuevo debió anularse sin ir al medio de pago");
  });
  await t(`${fn}: pendiente viejo con pago MP iniciado sigue ocupando el cupón`, async () => {
    reset(); db.tables.orders.push({ id: 99, status: "pending", cupon_codigo: "SAR-X7K2", created_at: "2026-01-01T00:00:00Z", mp_payment_id: "123" });
    const r = await handlers[fn](req({ cupon: "SAR-X7K2" }));
    assert(r.status === 400, "status " + r.status);
  });
  await t(`${fn}: todos los rechazos dan el mismo mensaje`, async () => {
    const msgs = new Set<string>();
    for (const [c, em] of [["NO-EXISTE", "cliente@correo.cl"], ["SAR-X7K2", "otro@correo.cl"], ["VENCIDO-1", "cliente@correo.cl"]]) {
      reset(); const r = await handlers[fn](new Request("https://x", { method: "POST", body: JSON.stringify({ items: [{ sku: "COMP-1" }], customer: { email: em }, delivery: { method: "pickup" }, cupon: c }) }));
      msgs.add((await r.json()).error);
    }
    reset(); db.tables.orders.push({ id: 99, status: "completed", cupon_codigo: "SAR-X7K2", created_at: HOY });
    msgs.add((await (await handlers[fn](req({ cupon: "SAR-X7K2" }))).json()).error);
    assert(msgs.size === 1, "mensajes distintos: " + [...msgs].join(" | "));
  });
  if (fn === "mp") await t("mp: con cupón el link vence en 15 min y excluye efectivo; sin cupón no cambia", async () => {
    reset(); await handlers.mp(req({ cupon: "SAR-X7K2" }));
    const b = calls.find((c) => c.url.includes("mercadopago"))!.body;
    const min = (new Date(b.expiration_date_to).getTime() - Date.now()) / 60000;
    assert(b.expires === true && min > 14 && min <= 15 && b.payment_methods.excluded_payment_types.length === 2, JSON.stringify(b));
    reset(); await handlers.mp(req());
    const b2 = calls.find((c) => c.url.includes("mercadopago"))!.body;
    assert(b2.expires === undefined && b2.payment_methods === undefined, "sin cupón no debe cambiar: " + JSON.stringify(b2));
  });
  await t(`${fn}: despacho gratis se evalúa con el monto ya descontado`, async () => {
    reset(42000); // 42.000 - 20% = 33.600 < 40.000: el económico ya no es gratis
    const r = await handlers[fn](req({ cupon: "LIBRE-20", delivery: { method: "home_delivery", region: "Región Metropolitana", comuna: "La Florida", direccion: "Calle 1", modalidad: "economico" } }));
    assert(r.status === 200, "status " + r.status);
    const o = nuevo();
    assert(Number(o.descuento) === 8400 && Number(o.shipping) === 9000 && Number(o.total) === 33600 + 9000, "orden " + JSON.stringify(o));
    if (fn === "webpay") assert(tbkMonto() === 42600, "monto TBK " + tbkMonto());
    else assert(mpItems().reduce((n: number, i: any) => n + i.unit_price * i.quantity, 0) === 42600, "items MP");
  });
}

console.log(results.join("\n"));
const fails = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - fails}/${results.length} OK`);
if (fails) Deno.exit(1);
