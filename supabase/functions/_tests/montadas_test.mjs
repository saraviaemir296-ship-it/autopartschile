// Prueba del interruptor de piezas montadas (SV-0012) en webpay-create-transaction y mp-create-preference.
// Sin red ni base: carga el index.ts real con dependencias simuladas que registran cada llamada.
// Uso: node --experimental-strip-types supabase/functions/_tests/montadas_test.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "montadas-"));
let env = {};
let productos = [];
let limiteRechaza = false;
let reg = { tablas: [], reserva: 0, tbk: 0, fetch: 0 };

// Cliente de base simulado: cada consulta es encadenable y al final devuelve según tabla y operación.
function cliente() {
  return {
    from(tabla) {
      const ops = [];
      const b = new Proxy({}, {
        get(_t, k) {
          if (k === "then") return (res, rej) => Promise.resolve(resultado(tabla, ops)).then(res, rej);
          return () => { ops.push(k); return b; };
        },
      });
      return b;
    },
    rpc: async () => ({ data: null, error: null }),
  };
}
function resultado(tabla, ops) {
  reg.tablas.push(tabla + (ops.includes("insert") ? ":insert" : ops.includes("update") ? ":update" : ""));
  if (tabla === "products") return { data: productos, error: null };
  if (tabla === "customers" && ops.includes("insert")) return { data: { id: 5 }, error: null };
  if (tabla === "customers") return { data: null, error: null };
  if (tabla === "orders" && ops.includes("insert")) return { data: { id: 9 }, error: null };
  return { data: null, error: null };
}

globalThis.__mock = {
  createClient: () => cliente(),
  adminClient: () => cliente(),
  currentEnv: () => ({ env: { name: "integration" } }),
  SUPABASE_URL: "http://sb",
  tbkRequest: async () => { reg.tbk++; return { token: "t", url: "u" }; },
  cotizarDespacho: () => ({ ok: true, shipping: 0 }),
  preciosOferta: async () => new Map(),
  // Cupones (20261229): sin cupón en el pedido no hay descuento.
  aplicarCupon: async () => ({ ok: true, codigo: null, porcentaje: 0, descuento: 0 }),
  cuponSigueDisponible: async () => true,
  MSG_CUPON: "cupón",
  liberarPedido: async () => {},
  // La reserva responde "no disponible" a propósito: así el camino normal termina sin Transbank ni MP,
  // pero queda registrado que la validación dejó pasar la pieza hasta la reserva.
  reservarPedido: async () => { reg.reserva++; return { ok: false, noDisponibles: ["X"] }; },
  // Tope de pedidos (SV-0220): deja pasar salvo que una prueba encienda limiteRechaza.
  revisarLimitePedido: async () => { reg.limite = (reg.limite || 0) + 1; return limiteRechaza ? { ok: false, motivo: "correo" } : { ok: true }; },
  MSG_LIMITE: "Recibimos varios intentos de compra seguidos. Espere unos minutos e intente de nuevo, o escríbanos por WhatsApp y lo atendemos.",
};
globalThis.fetch = async () => { reg.fetch++; return new Response("{}", { status: 500 }); };

async function cargar(src, nombre, deps) {
  const code = "const { " + deps.join(", ") + " } = globalThis.__mock;\n" +
    fs.readFileSync(src, "utf8").replace(/^import .*$/gm, "");
  const tmp = path.join(dir, nombre + ".mts");
  fs.writeFileSync(tmp, code);
  let handler;
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
  await import(pathToFileURL(tmp).href);
  if (typeof handler !== "function") throw new Error(nombre + ": Deno.serve no registró el handler");
  return handler;
}

const FUNCIONES = [
  ["webpay-create-transaction", await cargar("supabase/functions/webpay-create-transaction/index.ts", "webpay", ["adminClient", "currentEnv", "SUPABASE_URL", "tbkRequest", "cotizarDespacho", "preciosOferta", "aplicarCupon", "cuponSigueDisponible", "MSG_CUPON", "liberarPedido", "reservarPedido", "revisarLimitePedido", "MSG_LIMITE"])],
  ["mp-create-preference", await cargar("supabase/functions/mp-create-preference/index.ts", "mp", ["createClient", "cotizarDespacho", "preciosOferta", "aplicarCupon", "cuponSigueDisponible", "MSG_CUPON", "liberarPedido", "reservarPedido", "revisarLimitePedido", "MSG_LIMITE"])],
];
const BASE_ENV = { SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "k", MP_ACCESS_TOKEN: "x" };
const pieza = (estado) => [{ id: 1, sku: "TEST-1", name: "Pieza de prueba", price_sale: 50000, stock: 1, is_active: true, part_status: estado }];
const cuerpo = { items: [{ sku: "TEST-1", quantity: 1 }], customer: { email: "prueba@example.com", first_name: "Prueba" }, delivery: { method: "pickup" } };

let ok = 0, fallos = 0;
const exigir = (c, m) => { if (!c) throw new Error(m); };
async function caso(nombre, fn) {
  for (const [fname, handler] of FUNCIONES) {
    reg = { tablas: [], reserva: 0, tbk: 0, fetch: 0 };
    try {
      await fn(async (body) => {
        const r = await handler(new Request("http://x/" + fname, { method: "POST", headers: { "content-type": "application/json", origin: "https://desarmaduriasaravia.cl" }, body: JSON.stringify(body) }));
        return { r, j: await r.json() };
      });
      ok++; console.log("  ✓ [" + fname + "] " + nombre);
    } catch (e) { fallos++; console.log("  ✗ [" + fname + "] " + nombre + " → " + e.message); }
  }
}

await caso("VENDER_MONTADAS=false + pieza en_vehiculo: 409 pieza_montada sin crear pedido, reserva ni cobro", async (pedir) => {
  env = { ...BASE_ENV, VENDER_MONTADAS: "false" }; productos = pieza("en_vehiculo");
  const { r, j } = await pedir(cuerpo);
  exigir(r.status === 409, "status " + r.status + " " + JSON.stringify(j));
  exigir(j.code === "pieza_montada" && j.sku === "TEST-1", "respuesta " + JSON.stringify(j));
  exigir(/WhatsApp/.test(j.error), "el mensaje debe ofrecer WhatsApp");
  exigir(!reg.tablas.some((t) => t.startsWith("orders") || t.startsWith("customers")), "tocó pedidos/clientes: " + reg.tablas.join(","));
  exigir(reg.reserva === 0 && reg.tbk === 0 && reg.fetch === 0, "hubo reserva/cobro: " + JSON.stringify(reg));
  exigir(r.headers.get("access-control-allow-origin") === "https://desarmaduriasaravia.cl", "falta CORS en el 409");
});
await caso("VENDER_MONTADAS=' FALSE ' (mayúsculas y espacios) también activa el modo consulta", async (pedir) => {
  env = { ...BASE_ENV, VENDER_MONTADAS: " FALSE " }; productos = pieza("en_vehiculo");
  const { j } = await pedir(cuerpo);
  exigir(j.code === "pieza_montada", "respuesta " + JSON.stringify(j));
});
await caso("VENDER_MONTADAS=false + pieza desmontada: sigue el flujo normal hasta la reserva", async (pedir) => {
  env = { ...BASE_ENV, VENDER_MONTADAS: "false" }; productos = pieza("desmontada");
  const { j } = await pedir(cuerpo);
  exigir(j.code !== "pieza_montada", "bloqueó una pieza desmontada");
  exigir(reg.reserva === 1, "no llegó a la reserva: " + JSON.stringify(reg));
});
await caso("Sin VENDER_MONTADAS (como hoy): la pieza en_vehiculo se vende como siempre", async (pedir) => {
  env = { ...BASE_ENV }; productos = pieza("en_vehiculo");
  const { j } = await pedir(cuerpo);
  exigir(j.code !== "pieza_montada", "bloqueó sin el secreto");
  exigir(reg.reserva === 1, "no llegó a la reserva: " + JSON.stringify(reg));
});
await caso("VENDER_MONTADAS=true: no bloquea", async (pedir) => {
  env = { ...BASE_ENV, VENDER_MONTADAS: "true" }; productos = pieza("en_vehiculo");
  const { j } = await pedir(cuerpo);
  exigir(j.code !== "pieza_montada" && reg.reserva === 1, "bloqueó con true");
});
await caso("Carrito mixto (desmontada + montada) con VENDER_MONTADAS=false: bloquea todo el pedido", async (pedir) => {
  env = { ...BASE_ENV, VENDER_MONTADAS: "false" };
  productos = [{ ...pieza("desmontada")[0], sku: "OK-1", id: 2 }, ...pieza("en_vehiculo")];
  const { r, j } = await pedir({ ...cuerpo, items: [{ sku: "OK-1", quantity: 1 }, { sku: "TEST-1", quantity: 1 }] });
  exigir(r.status === 409 && j.code === "pieza_montada" && j.sku === "TEST-1", "respuesta " + r.status + " " + JSON.stringify(j));
  exigir(reg.reserva === 0 && !reg.tablas.some((t) => t.startsWith("orders")), "creó pedido o reserva");
});

await caso("Tope de pedidos (SV-0220): pasa el tope antes de crear cliente y pedido", async (pedir) => {
  env = { ...BASE_ENV }; productos = pieza("desmontada");
  await pedir(cuerpo);
  exigir(reg.limite === 1 && reg.reserva === 1, "no consultó el tope o no siguió: " + JSON.stringify(reg));
});
await caso("Tope de pedidos (SV-0220) excedido: 429 limite_pedidos sin crear cliente, pedido, reserva ni cobro", async (pedir) => {
  env = { ...BASE_ENV }; productos = pieza("desmontada"); limiteRechaza = true;
  try {
    const { r, j } = await pedir(cuerpo);
    exigir(r.status === 429 && j.code === "limite_pedidos", "respuesta " + r.status + " " + JSON.stringify(j));
    exigir(/Espere unos minutos/.test(j.error) && /WhatsApp/.test(j.error), "mensaje: " + j.error);
    exigir(!reg.tablas.some((t) => t.startsWith("orders") || t.startsWith("customers")), "tocó pedidos/clientes: " + reg.tablas.join(","));
    exigir(reg.reserva === 0 && reg.tbk === 0 && reg.fetch === 0, "hubo reserva/cobro: " + JSON.stringify(reg));
    exigir(r.headers.get("access-control-allow-origin") === "https://desarmaduriasaravia.cl", "falta CORS en el 429");
  } finally { limiteRechaza = false; }
});

// SV-0220: validación del carrito. Ambas funciones deben sumar líneas repetidas del mismo SKU antes de
// comparar con el stock (si no, dos líneas de 1 venden dos veces una pieza única) y poner topes.
const sinPedido = () => exigir(reg.reserva === 0 && !reg.tablas.some((t) => t.startsWith("orders") || t.startsWith("customers")), "creó pedido o reserva: " + JSON.stringify(reg));
await caso("Carrito con el mismo SKU repetido en dos líneas y stock 1: 400 sin stock, sin pedido", async (pedir) => {
  env = { ...BASE_ENV }; productos = pieza("desmontada");
  const { r, j } = await pedir({ ...cuerpo, items: [{ sku: "TEST-1", quantity: 1 }, { sku: "TEST-1", quantity: 1 }] });
  exigir(r.status === 400 && /stock/i.test(j.error), "respuesta " + r.status + " " + JSON.stringify(j));
  sinPedido();
});
await caso("Más de 50 líneas en el carrito: 400 sin pedido", async (pedir) => {
  env = { ...BASE_ENV }; productos = [{ ...pieza("desmontada")[0], stock: 500 }];  // stock alto: el 400 debe venir del tope de líneas
  const { r } = await pedir({ ...cuerpo, items: Array.from({ length: 51 }, () => ({ sku: "TEST-1", quantity: 1 })) });
  exigir(r.status === 400, "status " + r.status);
  sinPedido();
});
await caso("Cantidad sobre 99 de un SKU: 400 sin pedido", async (pedir) => {
  env = { ...BASE_ENV }; productos = [{ ...pieza("desmontada")[0], stock: 500 }];
  const { r } = await pedir({ ...cuerpo, items: [{ sku: "TEST-1", quantity: 100 }] });
  exigir(r.status === 400, "status " + r.status);
  sinPedido();
});
await caso("Item sin SKU: 400 sin pedido", async (pedir) => {
  env = { ...BASE_ENV }; productos = pieza("desmontada");
  const { r, j } = await pedir({ ...cuerpo, items: [{ quantity: 1 }] });
  exigir(r.status === 400 && /sku/i.test(j.error) && !reg.tablas.includes("products"), "respuesta " + r.status + " " + JSON.stringify(j));
  sinPedido();
});
await caso("SKU de más de 64 caracteres: 400 sin consultar productos", async (pedir) => {
  env = { ...BASE_ENV }; productos = pieza("desmontada");
  const { r, j } = await pedir({ ...cuerpo, items: [{ sku: "X".repeat(65), quantity: 1 }] });
  exigir(r.status === 400 && /sku/i.test(j.error) && !reg.tablas.includes("products"), "respuesta " + r.status + " " + JSON.stringify(j));
});

// SV-0220: productos internos "QA-" bloqueados en Mercado Pago salvo MP_PERMITIR_QA=1 (solo MP:
// Webpay ya los bloquea en producción por entorno, y aquí corre como "integration").
async function casoMP(nombre, fn) {
  const [fname, handler] = FUNCIONES.find(([n]) => n === "mp-create-preference");
  reg = { tablas: [], reserva: 0, tbk: 0, fetch: 0 };
  try {
    await fn(async (body) => {
      const r = await handler(new Request("http://x/" + fname, { method: "POST", headers: { "content-type": "application/json", origin: "https://desarmaduriasaravia.cl" }, body: JSON.stringify(body) }));
      return { r, j: await r.json() };
    });
    ok++; console.log("  ✓ [" + fname + "] " + nombre);
  } catch (e) { fallos++; console.log("  ✗ [" + fname + "] " + nombre + " → " + e.message); }
}
const piezaQA = [{ id: 2, sku: "QA-WEBPAY-001", name: "Producto QA", price_sale: 1000, stock: 9, is_active: true, part_status: "desmontada" }];
for (const skuQA of ["QA-WEBPAY-001", "qa-webpay-001", " QA-WEBPAY-001 ", "TBK-PRUEBA-01", "tbk-prueba-01"]) {
  await casoMP(`SKU de prueba ${JSON.stringify(skuQA)} sin MP_PERMITIR_QA: 400 sin consultar productos ni reservar`, async (pedir) => {
    env = { ...BASE_ENV }; productos = piezaQA;
    const { r, j } = await pedir({ ...cuerpo, items: [{ sku: skuQA, quantity: 1 }] });
    exigir(r.status === 400 && /no disponible/i.test(j.error), "respuesta " + r.status + " " + JSON.stringify(j));
    exigir(!reg.tablas.includes("products") && reg.reserva === 0 && reg.fetch === 0, "avanzó: " + JSON.stringify(reg));
  });
}
await casoMP("SKU de prueba mezclado con una pieza real: se rechaza todo el carrito", async (pedir) => {
  env = { ...BASE_ENV }; productos = [...pieza("desmontada"), ...piezaQA];
  const { r } = await pedir({ ...cuerpo, items: [{ sku: "TEST-1", quantity: 1 }, { sku: "QA-WEBPAY-001", quantity: 1 }] });
  exigir(r.status === 400 && reg.reserva === 0, "status " + r.status + " " + JSON.stringify(reg));
});
for (const valor of ["true", "si", "0", ""]) {
  await casoMP(`MP_PERMITIR_QA=${JSON.stringify(valor)} no abre el bloqueo`, async (pedir) => {
    env = { ...BASE_ENV, MP_PERMITIR_QA: valor }; productos = piezaQA;
    const { r } = await pedir({ ...cuerpo, items: [{ sku: "QA-WEBPAY-001", quantity: 1 }] });
    exigir(r.status === 400 && !reg.tablas.includes("products"), "status " + r.status);
  });
}
await casoMP("MP_PERMITIR_QA=1 (proyecto de pruebas): el SKU QA llega hasta la reserva", async (pedir) => {
  env = { ...BASE_ENV, MP_PERMITIR_QA: "1" }; productos = piezaQA;
  await pedir({ ...cuerpo, items: [{ sku: "QA-WEBPAY-001", quantity: 1 }] });
  exigir(reg.tablas.includes("products") && reg.reserva === 1, "no llegó a la reserva: " + JSON.stringify(reg));
});
await casoMP("Un SKU normal que contiene QA pero no empieza así (AQUA-1) no se bloquea", async (pedir) => {
  env = { ...BASE_ENV }; productos = [{ ...pieza("desmontada")[0], sku: "AQUA-1" }];
  await pedir({ ...cuerpo, items: [{ sku: "AQUA-1", quantity: 1 }] });
  exigir(reg.tablas.includes("products") && reg.reserva === 1, "se bloqueó: " + JSON.stringify(reg));
});

console.log(`\n${ok} pruebas OK, ${fallos} fallidas`);
process.exit(fallos ? 1 : 0);
