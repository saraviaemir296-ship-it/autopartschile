// Prueba de meli-publish v23-v24 (SV-0070): compatibilidades con Mercado Libre.
// - v24: marca+modelo+año nunca en motores, cajas, ECU o dirección; en el resto solo con metadata.ml_compat_familias_ok.
// - Solo se declaran los años que ML tiene en su catálogo; nunca años ni modelos fuera de la ficha.
// - Si ML no tiene el vehículo, no se crea la publicación (quedaría en revisión), salvo metadata.ml_sin_compat_ok.
// - 0 compatibilidades creadas es error (salvo que ya estuvieran cargadas) y el resultado queda en metadata.meli_compat.
// Sin red ni base: carga el index.ts real con fetch y Supabase simulados.
// Uso: node --experimental-strip-types supabase/functions/_tests/meli_publish_compat_test.mjs [ruta/index.ts]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";

const SRC = process.argv[2] ?? "supabase/functions/meli-publish/index.ts";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meli-publish-"));
const env = { SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "srv", SUPABASE_ANON_KEY: "anon", MELI_CLIENT_ID: "x", MELI_CLIENT_SECRET: "y" };

// esc: escenario del caso. reg: lo que la función hizo.
let esc = {};
let reg = {};

// ---------- Supabase simulado ----------
function consulta(tabla) {
  const st = { ops: [], args: {} };
  const b = new Proxy({}, {
    get(_t, k) {
      if (k === "then") return (res, rej) => Promise.resolve(resultado(tabla, st)).then(res, rej);
      return (...a) => { st.ops.push(k); st.args[k] = a; return b; };
    },
  });
  return b;
}
function resultado(tabla, st) {
  if (st.ops.includes("update")) { reg.updates.push({ tabla, fila: st.args.update[0], id: st.args.eq?.[1] }); return { error: null }; }
  if (tabla === "meli_account") return { data: { id: 1, access_token: "tok", refresh_token: "r", user_id: 7, expires_at: new Date(Date.now() + 3600e3).toISOString() }, error: null };
  if (tabla === "products") return { data: esc.productos.map((p) => structuredClone(p)), error: null };
  if (tabla === "vehiculos") return { data: esc.vehiculos ?? [], error: null };
  return { data: null, error: null };
}
const servicio = { from: consulta };
const sesion = {
  rpc: async (fn) => ({ data: fn === "is_admin" ? true : null, error: null }),
  auth: { getUser: async () => ({ data: { user: { id: "u-admin" } }, error: null }) },
};

// ---------- Mercado Libre simulado ----------
const MARCAS = [{ id: "B-AUDI", name: "Audi" }, { id: "B-SUZ", name: "Suzuki" }, { id: "B-KIA", name: "Kia" }];
const MODELOS = { "B-AUDI": [{ id: "M-A4", name: "A4" }], "B-SUZ": [{ id: "M-SWIFT", name: "Swift" }], "B-KIA": [{ id: "M-CER", name: "Cerato" }] };
const resp = (status, data) => new Response(data === undefined ? null : JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url));
  const m = (init.method || "GET").toUpperCase();
  const body = init.body ? JSON.parse(init.body) : null;
  const p = u.pathname;
  reg.ml.push(`${m} ${p}`);
  if (p.endsWith("/BRAND/top_values")) return resp(200, MARCAS);
  if (p.endsWith("/CAR_AND_VAN_MODEL/top_values")) return resp(200, MODELOS[body.known_attributes[0].value_id] ?? []);
  if (p === "/catalog_compatibilities/products_search/count_family_products") {
    const y = body.attributes.find((a) => a.id === "YEAR")?.value_name;
    return resp(200, { count: (esc.catalogo ?? {})[y ?? "sin"] ?? 0 });
  }
  if (p === "/sites/MLC/domain_discovery/search") return resp(200, [{ category_id: "MLC1", category_name: "Focos" }]);
  if (p === "/categories/MLC1") return resp(200, { name: "Focos", path_from_root: [{ name: "Accesorios para Vehículos" }, { name: "Repuestos Autos y Camionetas" }] });
  if (p === "/categories/MLC1/attributes") return resp(200, []);
  if (p === "/sites/MLC/listing_prices") return resp(200, [{ sale_fee_amount: 1000, sale_fee_details: { percentage_fee: 10, fixed_fee: 0 } }]);
  if (p === "/items/validate") return resp(204);
  if (p === "/items" && m === "POST") { reg.creadas.push(body); return resp(201, { id: "MLC999", status: "active", permalink: "https://ml/x" }); }
  if (/^\/items\/MLC\d+\/description$/.test(p)) return resp(201, {});
  if (/^\/items\/MLC\d+$/.test(p)) return resp(200, { id: "MLC999", user_product_id: "MLCU1" });
  if (p === "/user-products/MLCU1/compatibilities" && m === "POST") {
    reg.compat.push(body);
    if (esc.escrituraFalla) return resp(400, { message: "invalid compatibilities", cause: [{ type: "error", message: "bad family" }] });
    return resp(200, { created_compatibilities_count: esc.creadas ?? body.products_families.length * 4 });
  }
  if (/^\/items\/MLC\d+\/compatibilities$/.test(p)) return resp(200, { products: Array.from({ length: esc.existentes ?? 0 }, (_, i) => ({ id: String(i) })) });
  return resp(404, { message: "no simulado: " + m + " " + p });
};

globalThis.__mock = { createClient: (_url, key) => (key === "srv" ? servicio : sesion) };
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { globalThis.__handler = h; } };
const tmp = path.join(dir, "meli-publish.mts");
fs.writeFileSync(tmp, "const { createClient } = globalThis.__mock;\n" + fs.readFileSync(SRC, "utf8").replace(/^import .*$/gm, ""));
await import(pathToFileURL(tmp).href);
const handler = globalThis.__handler;
if (typeof handler !== "function") throw new Error("Deno.serve no registró el handler");

const pedir = async (body) => {
  const r = await handler(new Request("http://x/meli-publish", { method: "POST", headers: { authorization: "Bearer tk", "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: r.status, j: await r.json() };
};
const publicar = (dry = false) => pedir({ product_ids: [1], listing_type_id: "gold_special", dry_run: dry });

let ok = 0, fallos = 0;
const exigir = (c, m) => { if (!c) throw new Error(m); };
async function caso(nombre, escenario, fn) {
  esc = escenario;
  reg = { updates: [], ml: [], creadas: [], compat: [] };
  try { await fn(); ok++; console.log("  ok   " + nombre); }
  catch (e) { fallos++; console.log("  FALLA " + nombre + ": " + e.message); }
}
const pieza = (extra = {}) => ({ id: 1, sku: "S-1", name: "Foco trasero derecho", brand: "Suzuki", price_sale: 50000, precio_estado: "fijado", stock: 1, images: ["/img/foto-1.jpg"],
  oem_number: null, warranty: "", metadata: {}, vehicle_compatibility: {}, is_active: true, part_status: "disponible", meli_item_id: null, deleted_at: null, vehiculo_id: 5, ...extra });
const audi = { id: 5, marca: "Audi", modelo: "A4", motor: "2.0 TFSI", anio_desde: 2005, anio_hasta: 2008 };
const swift = { id: 5, marca: "Suzuki", modelo: "Swift", motor: "1.2", anio_desde: 2017, anio_hasta: 2019 };
const compatGuardado = () => reg.updates.filter((u) => u.tabla === "products" && u.fila.metadata?.meli_compat).map((u) => u.fila.metadata.meli_compat).pop();

await caso("vehículo sin catálogo en ML → no se publica y queda el motivo", { productos: [pieza()], vehiculos: [audi], catalogo: {} }, async () => {
  const { status, j } = await publicar();
  const r = j.results[0];
  exigir(status === 200 && r.ok === false, "debía fallar: " + JSON.stringify(r));
  exigir(/No se publica/.test(r.error) && /Audi A4 2005-2008/.test(r.error), "mensaje: " + r.error);
  exigir(reg.creadas.length === 0, "creó la publicación igual");
  const g = compatGuardado();
  exigir(g?.motivo === "sin_vehiculos_catalogo" && g.bloqueo_publicacion === true, "metadata: " + JSON.stringify(g));
  exigir(JSON.stringify(g.years_sin_catalogo) === "[2005,2006,2007,2008]", "años sin catálogo: " + JSON.stringify(g.years_sin_catalogo));
});

await caso("validación (dry_run) bloqueada → no escribe nada en la base", { productos: [pieza()], vehiculos: [audi], catalogo: {} }, async () => {
  const { j } = await publicar(true);
  exigir(j.results[0].ok === false && j.results[0].compat_check?.motivo === "sin_vehiculos_catalogo", JSON.stringify(j.results[0]));
  exigir(reg.updates.length === 0, "escribió en la base en un dry_run");
});

await caso("ml_sin_compat_ok → se publica, sin escribir compatibilidades, y se guarda el motivo", { productos: [pieza({ metadata: { ml_sin_compat_ok: true, otra: 1 } })], vehiculos: [audi], catalogo: {} }, async () => {
  const { j } = await publicar();
  const r = j.results[0];
  exigir(r.ok === true && reg.creadas.length === 1, "no publicó: " + JSON.stringify(r));
  exigir(reg.compat.length === 0, "intentó escribir compatibilidades inventadas");
  const up = reg.updates.find((u) => u.fila.meli_item_id === "MLC999");
  exigir(up && up.fila.metadata.otra === 1 && up.fila.metadata.ml_sin_compat_ok === true, "perdió metadata existente: " + JSON.stringify(up?.fila));
  exigir(up.fila.metadata.meli_compat.motivo === "sin_vehiculos_catalogo", "meli_compat: " + JSON.stringify(up.fila.metadata.meli_compat));
});

await caso("años parciales → solo se escriben los años que ML tiene", { productos: [pieza({ metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 0, 2018: 5, 2019: 3 } }, async () => {
  const { j } = await publicar();
  const r = j.results[0];
  exigir(r.ok === true && r.compat?.ok === true, JSON.stringify(r));
  const anios = reg.compat.flatMap((b) => b.products_families.map((f) => f.attributes.find((a) => a.id === "YEAR")?.value_name));
  exigir(JSON.stringify(anios) === '["2018","2019"]', "años escritos: " + JSON.stringify(anios));
  const g = compatGuardado();
  exigir(g?.ok === true && g.count === 8 && JSON.stringify(g.years_sin_catalogo) === "[2017]", "metadata: " + JSON.stringify(g));
});

await caso("ML responde 0 creadas y la publicación no tiene ninguna → error guardado", { productos: [pieza({ metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 }, creadas: 0, existentes: 0 }, async () => {
  const { j } = await publicar();
  const r = j.results[0];
  exigir(r.ok === true, "la publicación sí se creó: " + JSON.stringify(r));
  exigir(r.compat?.ok === false && r.compat.motivo === "sin_creadas", "compat: " + JSON.stringify(r.compat));
  exigir(compatGuardado()?.motivo === "sin_creadas", "no quedó registrado");
});

await caso("0 creadas pero ya estaban cargadas (reintento) → ok", { productos: [pieza({ metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 }, creadas: 0, existentes: 12 }, async () => {
  const { j } = await publicar();
  exigir(j.results[0].compat?.ok === true && j.results[0].compat.existentes === 12, JSON.stringify(j.results[0].compat));
});

await caso("ML rechaza la escritura → error_escritura con el mensaje de ML", { productos: [pieza({ metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 }, escrituraFalla: true }, async () => {
  const { j } = await publicar();
  const c = j.results[0].compat;
  exigir(c?.ok === false && c.motivo === "error_escritura" && /bad family/.test(c.error), JSON.stringify(c));
});

await caso("modelo que ML no tiene (Cerato Koup) → no se publica", { productos: [pieza({ brand: "Kia", vehiculo_id: null, vehicle_compatibility: { make: "Kia", model: "Cerato Koup", years: "2010-2013" } })], catalogo: {} }, async () => {
  const { j } = await publicar();
  const r = j.results[0];
  exigir(r.ok === false && r.compat_check?.motivo === "modelo_no_catalogo" && reg.creadas.length === 0, JSON.stringify(r));
});

await caso("pieza sin marca/modelo → no se publica", { productos: [pieza({ vehiculo_id: null, brand: "", vehicle_compatibility: {} })], catalogo: {} }, async () => {
  const { j } = await publicar();
  exigir(j.results[0].ok === false && j.results[0].compat_check?.motivo === "sin_marca_modelo" && reg.creadas.length === 0, JSON.stringify(j.results[0]));
});

await caso("acción compat sobre publicación existente → escribe años válidos y guarda el resultado", { productos: [pieza({ meli_item_id: "MLC555", metadata: { x: 1, ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 1, 2018: 0, 2019: 1 } }, async () => {
  const { j } = await pedir({ product_ids: [1], action: "compat" });
  const r = j.results[0];
  exigir(r.ok === true && r.count === 8, JSON.stringify(r));
  const anios = reg.compat.flatMap((b) => b.products_families.map((f) => f.attributes.find((a) => a.id === "YEAR")?.value_name));
  exigir(JSON.stringify(anios) === '["2017","2019"]', "años: " + JSON.stringify(anios));
  const up = reg.updates.find((u) => u.tabla === "products");
  exigir(up?.fila.metadata.x === 1 && up.fila.metadata.meli_compat.ok === true && up.id === 1, "update: " + JSON.stringify(up));
});

await caso("acción compat sin publicación → solo revisa, no escribe", { productos: [pieza()], vehiculos: [audi], catalogo: {} }, async () => {
  const { j } = await pedir({ product_ids: [1], action: "compat" });
  exigir(j.results[0].ok === false && j.results[0].motivo === "sin_vehiculos_catalogo", JSON.stringify(j.results[0]));
  exigir(reg.updates.length === 0 && reg.compat.length === 0, "escribió algo");
});

// ---------- v24: compatibilidad confirmada ----------
const anios = () => reg.compat.flatMap((b) => b.products_families.map((f) => f.attributes.find((a) => a.id === "YEAR")?.value_name));

await caso("v24 foco sin confirmar → no se publica ni se escriben familias", { productos: [pieza()], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await publicar();
  const r = j.results[0];
  exigir(r.ok === false && r.compat_check?.motivo === "requiere_compat_confirmada", JSON.stringify(r));
  exigir(reg.creadas.length === 0 && reg.compat.length === 0, "publicó o escribió compatibilidades sin confirmar");
  const g = compatGuardado();
  exigir(g?.motivo === "requiere_compat_confirmada" && g.bloqueo_publicacion === true && JSON.stringify(g.years_ml) === "[2017,2018,2019]", "metadata: " + JSON.stringify(g));
});

await caso("v24 motor con ml_compat_familias_ok → igual bloqueado (depende del motor)", { productos: [pieza({ name: "Motor K14B 1.4 Suzuki Swift", metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await publicar();
  const r = j.results[0];
  exigir(r.ok === false && r.compat_check?.motivo === "requiere_compat_confirmada" && r.compat_check.tipo_sensible === "motor", JSON.stringify(r));
  exigir(reg.creadas.length === 0 && reg.compat.length === 0, "publicó un motor con compatibilidades por familia");
});

await caso("v24 acción compat en ECU publicada → no escribe, guarda motivo y tipo", { productos: [pieza({ name: "Computador de motor (ECU) automático Swift", meli_item_id: "MLC555", metadata: { x: 1, ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await pedir({ product_ids: [1], action: "compat" });
  const r = j.results[0];
  exigir(r.ok === false && r.motivo === "requiere_compat_confirmada" && /electr/.test(r.tipo_sensible), JSON.stringify(r));
  exigir(reg.compat.length === 0, "escribió compatibilidades en una ECU");
  const up = reg.updates.find((u) => u.tabla === "products");
  exigir(up?.fila.metadata.x === 1 && up.fila.metadata.meli_compat.motivo === "requiere_compat_confirmada" && /electr/.test(up.fila.metadata.meli_compat.tipo_sensible), "update: " + JSON.stringify(up));
});

await caso("v24 caja automática, cremallera, alternador y bomba de bencina son sensibles", { productos: [
    pieza({ id: 1, name: "Caja automática 4x4 Santa Fe", meli_item_id: "MLC1", metadata: { ml_compat_familias_ok: true } }),
    pieza({ id: 2, name: "Cremallera dirección Swift", meli_item_id: "MLC2", metadata: { ml_compat_familias_ok: true } }),
    pieza({ id: 3, name: "Alternador Swift 1.2", meli_item_id: "MLC3", metadata: { ml_compat_familias_ok: true } }),
    pieza({ id: 4, name: "Bomba de Bencina Completa Baleno", meli_item_id: "MLC4", metadata: { ml_compat_familias_ok: true } }),
    pieza({ id: 5, name: "Ejes palieres completos (par) Celerio", meli_item_id: "MLC5", metadata: { ml_compat_familias_ok: true } }),
    pieza({ id: 6, name: "Kit de encendido completo Celerio", meli_item_id: "MLC6", metadata: { ml_compat_familias_ok: true } }),
    pieza({ id: 7, name: "Sinóptico-tablero de instrumentos (velocímetro) Celerio", meli_item_id: "MLC7", metadata: { ml_compat_familias_ok: true } }),
  ], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await pedir({ product_ids: [1, 2, 3, 4, 5, 6, 7], action: "compat" });
  exigir(j.results.length === 7 && j.results.every((r) => r.ok === false && r.motivo === "requiere_compat_confirmada" && r.tipo_sensible), JSON.stringify(j.results));
  exigir(reg.compat.length === 0, "escribió compatibilidades");
});

await caso("v24 accesorio \"con motor\" (bidón limpiaparabrisas) confirmado → no es sensible", { productos: [pieza({ name: "Bidón de agua limpiaparabrisas con motor Celerio", meli_item_id: "MLC555", metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await pedir({ product_ids: [1], action: "compat" });
  exigir(j.results[0].ok === true && !j.results[0].tipo_sensible, JSON.stringify(j.results[0]));
});

await caso("v24 motor soplador de calefacción confirmado → no es sensible", { productos: [pieza({ name: "Motor Soplador Blower Calefacción Chevrolet D-Max", meli_item_id: "MLC555", metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await pedir({ product_ids: [1], action: "compat" });
  exigir(j.results[0].ok === true && !j.results[0].tipo_sensible && reg.compat.length > 0, JSON.stringify(j.results[0]));
});

await caso("v24 motor alzavidrio confirmado → no es sensible, escribe los años", { productos: [pieza({ name: "Motor alzavidrio delantero derecho Swift", metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 0 } }, async () => {
  const { j } = await publicar();
  const r = j.results[0];
  exigir(r.ok === true && r.compat?.ok === true && reg.creadas.length === 1, JSON.stringify(r));
  exigir(JSON.stringify(anios()) === '["2017","2018"]', "años: " + JSON.stringify(anios()));
});

await caso("v24 ml_compat_familias_ok distinto de true (\"si\", 1) no cuenta como confirmación", { productos: [pieza({ metadata: { ml_compat_familias_ok: "si" } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await publicar(true);
  exigir(j.results[0].ok === false && j.results[0].compat_check?.motivo === "requiere_compat_confirmada", JSON.stringify(j.results[0]));
  exigir(reg.updates.length === 0 && reg.compat.length === 0, "escribió algo en un dry_run");
});

// ---------- v24: checklist previa (precio autorizado, stock real) ----------
await caso("v24 stock 0 → no se publica (antes salía con cantidad 1)", { productos: [pieza({ stock: 0, metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await publicar();
  exigir(j.results[0].ok === false && /Sin stock/.test(j.results[0].error) && reg.creadas.length === 0, JSON.stringify(j.results[0]));
});

await caso("v24 precio no fijado por Emir → no se publica", { productos: [pieza({ precio_estado: "sugerido", metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await publicar();
  exigir(j.results[0].ok === false && /Precio no autorizado/.test(j.results[0].error) && reg.creadas.length === 0, JSON.stringify(j.results[0]));
});

await caso("v24 pieza reservada → no se publica", { productos: [pieza({ part_status: "reservada", metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await publicar();
  exigir(j.results[0].ok === false && /reservada/.test(j.results[0].error) && reg.creadas.length === 0, JSON.stringify(j.results[0]));
});

await caso("v24 se publica con la cantidad real de stock", { productos: [pieza({ stock: 2, metadata: { ml_compat_familias_ok: true } })], vehiculos: [swift], catalogo: { 2017: 2, 2018: 2, 2019: 2 } }, async () => {
  const { j } = await publicar();
  exigir(j.results[0].ok === true && reg.creadas[0]?.available_quantity === 2, "cantidad: " + JSON.stringify(reg.creadas[0]?.available_quantity));
});

console.log(`\n${ok} ok, ${fallos} fallas`);
process.exit(fallos ? 1 : 0);
