// Pruebas del seguimiento de leads y del freno de gasto de IA (revisión del 09-12, SV-0173).
// Sin red ni base: carga el index.ts y el _shared/agente.ts REALES con un cliente de base simulado en memoria y un
// fetch simulado (nunca llama a la API de IA ni a Supabase).
// Uso: node --experimental-strip-types supabase/functions/_tests/seguimiento_reglas_test.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const SRC_AGENTE = path.join(ROOT, "supabase/functions/_shared/agente.ts");
const SRC_INDEX = path.join(ROOT, "supabase/functions/seguimiento-leads/index.ts");
const SRC_CERRADOR = path.join(ROOT, "supabase/migrations/20261209_cerrador_top5_sin_repetir.sql");
const HORA = 3600e3, DIA = 24 * HORA;

// ------------------------------------------------------------------ base simulada (filtros mínimos de PostgREST)
let db = { tablas: {}, rpc: {}, rpcLlamadas: [], inserts: [], updates: [], errorSi: () => false, sigId: 1000 };
let fetchLlamadas = [];
let respuestaIA = null; // función (body) => objeto JSON que devuelve la "IA"
function reiniciarDB() { db = { tablas: {}, rpc: {}, rpcLlamadas: [], inserts: [], updates: [], errorSi: () => false, sigId: 1000 }; fetchLlamadas = []; respuestaIA = null; }

function aplicar(filas, ops) {
  let out = [...filas];
  for (const [op, a] of ops) {
    if (op === "eq") out = out.filter((f) => f[a[0]] === a[1]);
    else if (op === "neq") out = out.filter((f) => f[a[0]] !== a[1]);
    else if (op === "in") out = out.filter((f) => a[1].includes(f[a[0]]));
    else if (op === "is") out = out.filter((f) => (f[a[0]] ?? null) === a[1]);
    else if (op === "gte") out = out.filter((f) => f[a[0]] != null && f[a[0]] >= a[1]);
    else if (op === "gt") out = out.filter((f) => f[a[0]] != null && f[a[0]] > a[1]);
  }
  const orden = ops.filter(([op]) => op === "order").map(([, a]) => a);
  for (const [col, o] of orden.reverse()) {
    const asc = o?.ascending !== false;
    out.sort((x, y) => (x[col] == null) - (y[col] == null) || (x[col] < y[col] ? (asc ? -1 : 1) : x[col] > y[col] ? (asc ? 1 : -1) : 0));
  }
  const rango = ops.find(([op]) => op === "range");
  if (rango) out = out.slice(rango[1][0], rango[1][1] + 1);
  const lim = ops.find(([op]) => op === "limit");
  if (lim) out = out.slice(0, lim[1][0]);
  return out;
}
function resolver(tabla, ops) {
  if (db.errorSi(tabla, ops)) return { data: null, error: { message: "error simulado en " + tabla } };
  const filas = (db.tablas[tabla] ??= []);
  const ins = ops.find(([op]) => op === "insert");
  if (ins) {
    const fila = { id: db.sigId++, created_at: new Date().toISOString(), ...ins[1][0] };
    filas.push(fila); db.inserts.push({ tabla, fila });
    return { data: { id: fila.id }, error: null };
  }
  const upd = ops.find(([op]) => op === "update");
  if (upd) { const sel = aplicar(filas, ops); for (const f of sel) Object.assign(f, upd[1][0]); db.updates.push({ tabla, cambios: upd[1][0] }); return { data: null, error: null }; }
  const res = aplicar(filas, ops);
  if (ops.some(([op]) => op === "maybeSingle" || op === "single")) return { data: res[0] ?? null, error: null };
  return { data: res, error: null };
}
function cliente() {
  return {
    from(tabla) {
      const ops = [];
      const b = new Proxy({}, {
        get(_t, k) {
          if (k === "then") return (res, rej) => Promise.resolve(resolver(tabla, ops)).then(res, rej);
          return (...args) => { ops.push([k, args]); return b; };
        },
      });
      return b;
    },
    async rpc(fn, args) {
      db.rpcLlamadas.push([fn, args]);
      const r = db.rpc[fn];
      return typeof r === "function" ? r(args) : (r ?? { data: null, error: { message: "función " + fn + " no existe" } });
    },
  };
}
globalThis.__mock = { createClient: () => cliente() };
globalThis.fetch = async (url, init) => {
  fetchLlamadas.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
  if (!String(url).includes("api.anthropic.com")) return new Response("{}", { status: 404 });
  const diag = respuestaIA ? respuestaIA(JSON.parse(init.body)) : { accion: "esperar", etapa_real: "nuevo", por_que_no_cerro: "x", mensaje: "", siguiente_contacto_horas: 24 };
  return new Response(JSON.stringify({ model: "claude-sonnet-5-5", stop_reason: "end_turn",
    usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    content: [{ type: "text", text: JSON.stringify(diag) }] }), { status: 200 });
};

// ------------------------------------------------------------------ carga de los módulos reales
let n = 0;
async function cargar(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seguimiento-" + (n++) + "-"));
  const agente = fs.readFileSync(SRC_AGENTE, "utf8")
    .replace(/^import \{ createClient, type SupabaseClient \} from .*$/m, "const { createClient } = globalThis.__mock; type SupabaseClient = any;");
  assert.ok(agente.includes("globalThis.__mock"), "no se pudo reemplazar el import de supabase-js en agente.ts");
  fs.writeFileSync(path.join(dir, "agente.mts"), agente);
  const index = fs.readFileSync(SRC_INDEX, "utf8").replace(/^import "jsr:.*$/m, "").replace('from "./agente.ts"', 'from "./agente.mts"');
  fs.writeFileSync(path.join(dir, "index.mts"), index);
  let handler = null;
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
  const ag = await import(pathToFileURL(path.join(dir, "agente.mts")).href);
  const ix = await import(pathToFileURL(path.join(dir, "index.mts")).href);
  return { ag, ix, handler: () => handler };
}

const resultados = [];
async function prueba(nombre, fn) {
  try { await fn(); resultados.push(["OK", nombre]); }
  catch (e) { resultados.push(["FALLA", nombre + "\n     " + (e?.message ?? e)]); }
}

const ENV_SIN_IA = { SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "svc", ANTHROPIC_API_KEY: "" };
const ENV_CON_IA = { ...ENV_SIN_IA, ANTHROPIC_API_KEY: "clave-de-prueba" };
const conIA = await cargar(ENV_CON_IA);
const sinIA = await cargar(ENV_SIN_IA);
const X = conIA.ix, A = conIA.ag;

// ------------------------------------------------------------------ datos de ejemplo
const ahora = Date.now();
const iso = (msAtras) => new Date(ahora - msAtras).toISOString();
const lead = (o = {}) => ({ id: "11111111-aaaa-bbbb-cccc-000000000001", cliente: "Juan Perez", telefono: "+56911112222", canal: "whatsapp",
  etapa_detalle: "cotizacion_enviada", etapa: "cotizacion", pieza_buscada: "Foco delantero", vehiculo_buscado: "Swift 2018",
  product_id: null, proximo_contacto: iso(DIA), ultimo_mensaje: "hola", last_message_at: iso(10 * DIA), creado_at: iso(12 * DIA),
  cerrado_at: null, valor_potencial: null, seguimiento_vencido: true, ...o });
const conv = (o = {}) => ({ id: lead().id, wa_archivado_at: null, negocio: null, pieza_buscada: "Foco delantero", vehiculo_buscado: "Swift 2018",
  chat_status: null, categoria_wa: null, duplicate_of: null, precio_cotizado: null, last_inbound_at: iso(10 * DIA), last_outbound_at: null, ...o });
const tarea = (o = {}) => ({ id: db.sigId++, agente: "seguimiento", accion: "proponer_mensaje", entidad_tipo: "crm_conversation", entidad_id: lead().id,
  requiere_aprobacion: true, estado_aprobacion: "aprobada", created_at: iso(5 * DIA), decidido_at: iso(5 * DIA), ejecutado_at: null,
  salida: { diagnostico: { siguiente_contacto_horas: 24 } }, ...o });
const msg = (o = {}) => ({ id: db.sigId++, conversation_id: lead().id, direction: "entrante", sender_type: "cliente", body: "Hola, ¿tiene foco para Swift?", sent_at: iso(10 * DIA), ...o });
const ctx = (o = {}) => ({ esElectrica: false, precioPermitido: null, piezaDisponible: false, sinGarantia: true, ...o });
const motivos = (t, c = ctx()) => X.validarMensajeIA(t, c).motivos;

// ------------------------------------------------------------------ [bloquea] tope de 2 seguimientos
await prueba("tope: 2 seguimientos enviados después del único mensaje del cliente → no cuenta como 'cliente escribió último'", () => {
  const msgs = [msg()];
  const act0 = X.actividadCliente(msgs, conv());
  assert.equal(act0.clienteEscribioUltimo, true, "el CRM solo ve el entrante");
  const h = X.resumirHistorial([tarea({ created_at: iso(8 * DIA), decidido_at: iso(8 * DIA) }), tarea()], act0.ultimoEntrante);
  assert.equal(h.enviados, 2);
  assert.equal(X.clienteEscribioUltimoReal(act0, h), false);
  const act = { ...act0, clienteEscribioUltimo: X.clienteEscribioUltimoReal(act0, h) };
  const d = X.decidirLead(lead(), conv(), h, act, ahora);
  assert.equal(d.tipo, "cierre_directo");
  assert.match(d.razon, /2 seguimientos enviados sin respuesta/);
});
await prueba("tope: tras el 2.º seguimiento se esperan 72 h antes del cierre (24–72 h = esperando_respuesta)", () => {
  const act0 = X.actividadCliente([msg()], conv());
  const h = X.resumirHistorial([tarea({ created_at: iso(4 * DIA), decidido_at: iso(4 * DIA) }), tarea({ created_at: iso(40 * HORA), decidido_at: iso(40 * HORA) })], act0.ultimoEntrante);
  const act = { ...act0, clienteEscribioUltimo: X.clienteEscribioUltimoReal(act0, h) };
  assert.deepEqual(X.decidirLead(lead(), conv(), h, act, ahora), { tipo: "saltar", motivo: "esperando_respuesta" });
  const h2 = X.resumirHistorial([tarea({ created_at: iso(4 * DIA), decidido_at: iso(4 * DIA) }), tarea({ created_at: iso(10 * HORA), decidido_at: iso(10 * HORA) })], act0.ultimoEntrante);
  assert.deepEqual(X.decidirLead(lead(), conv(), h2, { ...act0, clienteEscribioUltimo: false }, ahora), { tipo: "saltar", motivo: "diagnostico_reciente" });
});
await prueba("tope: la IA no puede proponer un 3.er seguimiento (se convierte en cierre)", () => {
  const d = { etapa_real: "cotizado", por_que_no_cerro: "x", accion: "enviar_mensaje", motivo_perdida: null, mensaje: "Hola, ¿lo sigue necesitando?", siguiente_contacto_horas: 24 };
  const t = X.aplicarTopeSeguimientos(d, 2);
  assert.equal(t.accion, "cerrar_perdido"); assert.equal(t.motivo_perdida, "cliente_dejo_de_responder"); assert.equal(t.mensaje, ""); assert.equal(t.tope_aplicado, true);
  assert.equal(X.aplicarTopeSeguimientos(d, 1).accion, "enviar_mensaje");
});
await prueba("tope por cliente: los seguimientos aprobados del cerrador también cuentan", () => {
  const act0 = X.actividadCliente([msg()], conv());
  const h = X.resumirHistorial([tarea({ agente: "cerrador", created_at: iso(8 * DIA), decidido_at: iso(8 * DIA) }), tarea({ agente: "cerrador" })], act0.ultimoEntrante);
  assert.equal(h.enviados, 2);
  assert.equal(X.decidirLead(lead(), conv(), h, { ...act0, clienteEscribioUltimo: X.clienteEscribioUltimoReal(act0, h) }, ahora).tipo, "cierre_directo");
});
await prueba("conteo: si el cliente contestó después de 2 seguimientos, el conteo parte de 0 y la plantilla NO cierra", () => {
  const msgs = [msg({ sent_at: iso(1 * DIA), body: "sí, ¿cuánto sale?" }), msg()];
  const c = conv({ last_inbound_at: iso(1 * DIA) });
  const act0 = X.actividadCliente(msgs, c);
  const h = X.resumirHistorial([tarea({ created_at: iso(8 * DIA), decidido_at: iso(8 * DIA) }), tarea()], act0.ultimoEntrante);
  assert.equal(h.enviados, 0); assert.equal(h.enviadosTotal, 2);
  const act = { ...act0, clienteEscribioUltimo: X.clienteEscribioUltimoReal(act0, h) };
  assert.equal(act.clienteEscribioUltimo, true);
  assert.equal(X.decidirLead(lead({ last_message_at: iso(DIA) }), c, h, act, ahora).tipo, "diagnosticar");
  // Aunque se le pase el conteo viejo, la plantilla mira primero que el cliente escribió último.
  assert.equal(X.diagnosticoPlantilla(lead(), true, 2, null).accion, "esperar");
});
await prueba("conteo: cliente contestó, el local respondió y vuelve a vencer → no hay cierre con motivo falso", () => {
  const msgs = [msg({ direction: "saliente", sender_type: "humano", sent_at: iso(2 * DIA) }), msg({ sent_at: iso(3 * DIA) })];
  const c = conv({ last_inbound_at: iso(3 * DIA), last_outbound_at: iso(2 * DIA) });
  const act0 = X.actividadCliente(msgs, c);
  const h = X.resumirHistorial([tarea({ created_at: iso(8 * DIA), decidido_at: iso(8 * DIA) }), tarea({ created_at: iso(6 * DIA), decidido_at: iso(6 * DIA) })], act0.ultimoEntrante);
  assert.equal(h.enviados, 0);
  assert.equal(X.decidirLead(lead({ last_message_at: iso(2 * DIA) }), c, h, { ...act0, clienteEscribioUltimo: X.clienteEscribioUltimoReal(act0, h) }, ahora).tipo, "diagnosticar");
});
await prueba("espera: un seguimiento enviado obliga a esperar al menos 24 h aunque la IA diga 12", () => {
  const h = X.resumirHistorial([tarea({ created_at: iso(13 * HORA), decidido_at: iso(13 * HORA), salida: { diagnostico: { siguiente_contacto_horas: 12 } } })], ahora - 10 * DIA);
  assert.equal(h.ultima.horas, 24);
  assert.deepEqual(X.decidirLead(lead(), conv(), h, { clienteEscribioUltimo: false, ultimoEntrante: ahora - 10 * DIA }, ahora), { tipo: "saltar", motivo: "diagnostico_reciente" });
});
await prueba("error_lead cuenta como diagnóstico con espera de 12 h (no repite la llamada pagada cada hora)", () => {
  const h = X.resumirHistorial([{ id: 1, agente: "seguimiento", accion: "error_lead", entidad_id: lead().id, estado_aprobacion: null, created_at: iso(2 * HORA), decidido_at: null, ejecutado_at: null, salida: {} }], ahora - 10 * DIA);
  assert.deepEqual(X.decidirLead(lead(), conv(), h, { clienteEscribioUltimo: false, ultimoEntrante: ahora - 10 * DIA }, ahora), { tipo: "saltar", motivo: "diagnostico_reciente" });
});
await prueba("filtros: chat duplicado, spam, venta cerrada o grúa en el vehículo no se tocan", () => {
  const h = X.resumirHistorial([], null), act = { clienteEscribioUltimo: false, ultimoEntrante: null };
  assert.equal(X.decidirLead(lead(), conv({ duplicate_of: "x" }), h, act, ahora).motivo, "chat_cerrado_o_duplicado");
  assert.equal(X.decidirLead(lead(), conv({ chat_status: "spam" }), h, act, ahora).motivo, "chat_cerrado_o_duplicado");
  assert.equal(X.decidirLead(lead(), conv({ categoria_wa: "venta_cerrada" }), h, act, ahora).motivo, "chat_cerrado_o_duplicado");
  assert.equal(X.decidirLead(lead({ vehiculo_buscado: "Grúa horquilla" }), conv({ vehiculo_buscado: "Grúa horquilla" }), h, act, ahora).motivo, "archivado_o_grua");
});
await prueba("borrador pendiente del cerrador: lo marca borradorDeOtroAgente, no 'propuesta_pendiente' propia", () => {
  const h = X.resumirHistorial([tarea({ agente: "cerrador", estado_aprobacion: "pendiente", decidido_at: null, created_at: iso(HORA) })], null);
  assert.equal(h.pendiente, false);
  assert.equal(X.decidirLead(lead(), conv(), h, { clienteEscribioUltimo: false, ultimoEntrante: null, borradorDeOtroAgente: true }, ahora).motivo, "borrador_de_otro_agente");
});
await prueba("enfriamiento de 7 días también tras un borrador del cerrador vencido", () => {
  const h = X.resumirHistorial([tarea({ agente: "cerrador", estado_aprobacion: "expirada", decidido_at: null, created_at: iso(4 * DIA) })], ahora - 10 * DIA);
  assert.equal(X.decidirLead(lead(), conv(), h, { clienteEscribioUltimo: false, ultimoEntrante: ahora - 10 * DIA }, ahora).motivo, "enfriamiento_propuesta");
});

// ------------------------------------------------------------------ plantillas
await prueba("plantilla: el 2.º seguimiento no repite el 1.º en ninguna etapa (salida fácil)", () => {
  for (const et of ["calificacion", "necesidad_identificada", "consulta_disponibilidad", "cotizacion_enviada", "intencion_compra", "otra_etapa"]) {
    const p1 = X.diagnosticoPlantilla(lead({ etapa_detalle: et }), false, 0, null);
    const p2 = X.diagnosticoPlantilla(lead({ etapa_detalle: et }), false, 1, null);
    assert.notEqual(p1.mensaje, p2.mensaje, et);
    assert.match(p2.mensaje, /lo dejamos hasta aquí/, et);
    assert.equal(p2.siguiente_contacto_horas, 72);
  }
});
await prueba("plantilla: pieza_buscada con notas internas o montos no llega al cliente; sin pieza no dice 'de el repuesto'", () => {
  const casos = ["Espejo der $140.000 + parasol der $39.990 + manilla techo", "Pieza S-Cross (ver chat)", "? (pidió fotos)", "pieza de Suzuki Ignis, en audio", "Culata/motor (detalle en audios)", "Renault (derivar)", null];
  for (const pb of casos) {
    const t = X.diagnosticoPlantilla(lead({ pieza_buscada: pb, vehiculo_buscado: "Swift 2018 GLX gen nueva" }), false, 0, null).mensaje;
    assert.ok(!/\$|ver chat|audio|derivar|pidió|\?\s*\(|gen nueva/.test(t), `${pb} → ${t}`);
    assert.ok(!/de el repuesto/.test(t), t);
  }
  assert.equal(X.piezaParaCliente("Caja de cambios (2da mala)"), "Caja de cambios");
  assert.equal(X.piezaParaCliente("Foco trasero izq (pedido web #52)"), "Foco trasero izq");
  assert.equal(X.vehiculoParaCliente("Swift 2018 GLX gen nueva"), "Swift 2018 GLX");
});
await prueba("plantilla: pieza vendida o no disponible → sin precio ni 'sí tenemos'", () => {
  const r = { nombre: "Foco delantero derecho Swift", categoria: "Ópticos y focos", precio_final: 45990, precio_estado: "fijado", estado: "vendido" };
  for (const et of ["cotizacion_enviada", "intencion_compra", "cotizacion_solicitada"]) {
    const t = X.diagnosticoPlantilla(lead({ etapa_detalle: et }), false, 0, r).mensaje;
    assert.ok(!/\$|tenemos|garant/i.test(t), t);
  }
});
await prueba("plantilla: electroventilador (Refrigeración), bomba de bencina y espejo nunca llevan 'garantía'", () => {
  const piezas = [["Electroventilador Swift 1.2 japonés", "Refrigeración"], ["Bomba de Bencina Completa Original Suzuki Alto 800", "Combustible"],
    ["Motor limpiaparabrisas Suzuki Swift 1.2 K12M", "Carrocería"], ["Espejo retrovisor izquierdo manual Suzuki Alto", "Carrocería"]];
  for (const [nombre, categoria] of piezas) {
    const r = { nombre, categoria, precio_final: 94990, precio_estado: "fijado", estado: "disponible" };
    const t = X.diagnosticoPlantilla(lead({ product_id: 1 }), false, 0, r).mensaje;
    assert.ok(!/garant/i.test(t), t);
    assert.match(t, /\$94\.990/);
  }
  assert.match(X.condicionCliente("Espejo retrovisor izquierdo manual Suzuki Alto", "Carrocería"), /se revisa antes de la entrega/);
  assert.match(X.condicionCliente("Parachoque delantero Swift", "Carrocería"), /7 días de garantía/);
});
await prueba("plantilla validada: si el texto con datos del chat no pasa, usa la genérica", () => {
  const d = X.plantillaValidada(lead({ pieza_buscada: "Foco nuevo original" }), false, 0, null, ctx());
  assert.equal(d.accion, "enviar_mensaje");
  assert.ok(!/nuevo/i.test(d.mensaje), d.mensaje);
  assert.deepEqual(d.plantilla_ajustada, ["dice_nuevo"]);
});
await prueba("plantilla: precio cotizado distinto del fijado → sin precio (op.sinPrecio)", () => {
  const r = { nombre: "Foco delantero Swift", categoria: "Ópticos y focos", precio_final: 84990, precio_estado: "fijado", estado: "disponible" };
  const t = X.diagnosticoPlantilla(lead({ product_id: 1 }), false, 0, r, { sinPrecio: true }).mensaje;
  assert.ok(!/\$/.test(t), t);
});

// ------------------------------------------------------------------ piezas eléctricas (lista compartida)
await prueba("eléctricas: las piezas reales que se escapaban ahora se detectan", () => {
  const si = [["Electroventilador Swift 1.2 japonés", "Refrigeración"], ["Bomba de Bencina Completa Original Suzuki Alto 800", "Combustible"],
    ["Cuerpo de aceleración Swift", null], ["Ramal de motor Celerio", null], ["Compresor de A/C SX4", "Climatización"],
    ["Panel de instrumentos (sinóptico)", null], ["Cremallera alzavidrios con motor", null], ["Kit aire acondicionado completo + botón A/C", null],
    ["Motor limpiaparabrisas Swift", null], ["Inmovilizador SX4", null], ["Bocina SX4", null], ["Telecomandos Celerio", null],
    ["Intermitente Celerio", null], ["Cinta de volante Audi", null], ["Inyectores", null], ["Cualquier cosa", "Eléctrico y electrónica"],
    ["Cualquier cosa", "Opticos y focos"]];
  for (const [nombre, cat] of si) assert.equal(X.esPiezaElectrica(nombre, cat), true, `${nombre} / ${cat}`);
  for (const nombre of ["Parachoque delantero Swift", "Capot Alto", "Puerta trasera izquierda", "Llanta aro 14"]) assert.equal(X.esPiezaElectrica(nombre, "Carrocería"), false, nombre);
});
await prueba("eléctricas: la lista del cerrador (SQL) es la misma que ELECTRICAS_RE de agente.ts", () => {
  const sql = fs.readFileSync(SRC_CERRADOR, "utf8");
  assert.ok(sql.includes(`'(?:${A.ELECTRICAS_RE})'`), "la migración del cerrador no contiene la misma lista de piezas eléctricas");
  assert.ok(sql.includes("ver chat|audio|seg[uú]n foto|detalle|derivar|pidi[oó]"), "la limpieza de pieza_buscada del cerrador no calza con la del seguimiento");
});

// ------------------------------------------------------------------ validador de textos
await prueba("validador: precios sin signo y descuentos inventados se rechazan", () => {
  assert.deepEqual(motivos("se lo puedo dejar en 40.000 si lo retira hoy", ctx({ precioPermitido: 45990, piezaDisponible: true })), ["precio_distinto_al_fijado"]);
  assert.ok(motivos("el foco quedó en 45990").includes("precio_sin_dato"));
  assert.ok(motivos("Hola, el foco quedó en 45.000, ¿se lo envío?").includes("precio_sin_dato"));
  assert.ok(motivos("Hola, el foco quedó en 45.000.").includes("precio_sin_dato"), "monto al final de la frase");
  assert.ok(motivos("le puedo hacer un 10% de descuento si paga hoy").includes("descuento_no_autorizado"));
  assert.ok(motivos("le hago una rebaja si lo lleva hoy").includes("descuento_no_autorizado"));
});
await prueba("validador: números que no son precios pasan (año, km, dirección, N° de parte con guion)", () => {
  assert.deepEqual(motivos("Hola Juan, sobre el foco para su Swift 2018: ¿le quedó alguna duda?"), []);
  assert.deepEqual(motivos("El motor tiene 80 mil km. ¿Le sirve?"), []);
  assert.deepEqual(motivos("El motor tiene 80.000 km. ¿Le sirve?"), []);
  assert.deepEqual(motivos("Puede retirar en Av. Lo Blanco 1072, La Pintana. ¿Le acomoda el sábado?"), []);
  assert.deepEqual(motivos("Es el N° 37400-61A00, modelos 2008-2012. ¿Calza con el suyo?"), []);
  assert.deepEqual(motivos("Quedó en $45.990, original y se prueba antes de la entrega.", ctx({ precioPermitido: 45990, piezaDisponible: true, esElectrica: true })), []);
});
await prueba("validador: preguntar o confirmar el pago, en todas sus formas", () => {
  for (const t of ["¿ya realizó la transferencia?", "¿ya hizo el pago?", "Hola Juan, ¿ya pagó el foco o le falta algo?", "¿logró transferir?", "¿ya hizo la transferencia?"])
    assert.ok(motivos(t).includes("pregunta_por_el_pago"), t);
  for (const t of ["ya vimos su transferencia", "pago listo", "ya nos llegó su transferencia, mañana despachamos", "transferencia recibida, gracias"])
    assert.ok(motivos(t).includes("confirma_pago"), t);
});
await prueba("validador: reservar, apartar o guardar; escasez; stock sin pieza disponible", () => {
  for (const t of ["se lo guardo hasta mañana sin compromiso", "se lo aparto hasta el viernes", "se lo dejo separado", "se lo dejo apartado hasta el viernes", "se la reservo"])
    assert.ok(motivos(t).includes("ofrece_reserva"), t);
  for (const t of ["es la única que nos queda", "solo nos queda una", "es la única que tenemos y se va rápido"])
    assert.ok(motivos(t).includes("escasez_inventada"), t);
  for (const t of ["sí tenemos el parachoque disponible", "el foco sigue disponible", "sí, lo tenemos"])
    assert.ok(motivos(t).includes("afirma_stock_sin_dato"), t);
  assert.deepEqual(motivos("el foco sigue disponible a $45.990.", ctx({ piezaDisponible: true, precioPermitido: 45990 })), []);
});
await prueba("validador: 'garantía' en eléctrica, espejo o sin pieza confirmada", () => {
  assert.ok(motivos("tiene 7 días de garantía", ctx({ esElectrica: true })).includes("garantia_en_pieza_electrica"));
  assert.ok(motivos("tiene 7 días de garantía", ctx({ sinGarantia: true })).includes("garantia_no_corresponde"));
  assert.deepEqual(motivos("tiene 7 días de garantía", ctx({ sinGarantia: false, piezaDisponible: true })), []);
});
await prueba("validador: tuteo frecuente y falsos positivos de 'nuevo'", () => {
  assert.ok(motivos("Hola, ¿pudiste verlo? Cualquier cosa me avisas.").includes("tuteo"));
  assert.deepEqual(motivos("Sobre el parachoque del Swift 2018 nueva generación: ¿le quedó alguna duda?"), []);
  assert.deepEqual(motivos("¿Retomamos después de Año Nuevo?"), []);
  assert.ok(motivos("Es un foco nuevo").includes("dice_nuevo"));
});

// ------------------------------------------------------------------ freno de gasto de IA (agente.ts)
const llamarIA = () => A.claudeJSON({ agente: "seguimiento", system: "s", user: "u", modelo: "claude-sonnet-5-5" });
await prueba("freno: sin medidor y sin respaldo → NO llama a la IA (falla cerrado)", async () => {
  reiniciarDB(); A.reiniciarEstadoMedidor();
  db.rpc.agente_uso_hoy = { data: null, error: { message: "function agente_uso_hoy does not exist" } };
  db.errorSi = (tabla) => tabla === "agente_tareas";
  await assert.rejects(llamarIA(), (e) => A.esTopeIA(e) && e.motivo === "sin_medidor");
  assert.equal(fetchLlamadas.length, 0);
  assert.equal(A.estadoMedidorIA(), "sin_medidor");
});
await prueba("freno: sin medidor, el respaldo en agente_tareas sobre el tope → no llama", async () => {
  reiniciarDB(); A.reiniciarEstadoMedidor();
  db.rpc.agente_uso_hoy = { data: null, error: { message: "permission denied" } };
  db.tablas.agente_tareas = [{ id: 1, requiere_aprobacion: false, tokens: 400_000, created_at: new Date().toISOString() },
    { id: 2, requiere_aprobacion: false, tokens: 300_000, created_at: new Date().toISOString() },
    { id: 3, requiere_aprobacion: true, tokens: 900_000, created_at: new Date().toISOString() }];
  await assert.rejects(llamarIA(), (e) => A.esTopeIA(e) && e.motivo === "tope" && e.usados === 700_000);
  assert.equal(fetchLlamadas.length, 0);
  assert.equal(A.estadoMedidorIA(), "respaldo_agente_tareas");
});
await prueba("freno: sin medidor, respaldo bajo el tope → llama y suma lo gastado en el proceso", async () => {
  reiniciarDB(); A.reiniciarEstadoMedidor();
  db.rpc.agente_uso_hoy = { data: null, error: { message: "x" } };
  db.tablas.agente_tareas = [{ id: 1, requiere_aprobacion: false, tokens: 1000, created_at: new Date().toISOString() }];
  const r = await llamarIA();
  assert.equal(fetchLlamadas.length, 1); assert.equal(r.uso.tokens, 150);
});
await prueba("freno: medidor sobre el tope → no llama; medidor bajo el tope → llama y registra", async () => {
  reiniciarDB(); A.reiniciarEstadoMedidor();
  db.rpc.agente_uso_hoy = { data: 650_000, error: null };
  await assert.rejects(llamarIA(), (e) => A.esTopeIA(e) && e.motivo === "tope");
  assert.equal(fetchLlamadas.length, 0);
  db.rpc.agente_uso_hoy = { data: 0, error: null };
  db.rpc.agente_uso_registrar = { data: null, error: null };
  await llamarIA();
  assert.equal(fetchLlamadas.length, 1);
  const reg = db.rpcLlamadas.find(([fn]) => fn === "agente_uso_registrar");
  assert.ok(reg && reg[1].p_agente === "seguimiento" && reg[1].p_entrada === 100 && reg[1].p_salida === 50, JSON.stringify(reg));
  assert.equal(A.estadoMedidorIA(), "ok");
});
await prueba("freno: el medidor responde null sin error → se trata como ilegible (respaldo)", async () => {
  reiniciarDB(); A.reiniciarEstadoMedidor();
  db.rpc.agente_uso_hoy = { data: null, error: null };
  db.errorSi = (tabla) => tabla === "agente_tareas";
  await assert.rejects(llamarIA(), (e) => A.esTopeIA(e) && e.motivo === "sin_medidor");
  assert.equal(fetchLlamadas.length, 0);
});

// ------------------------------------------------------------------ corrida completa (handler real con base simulada)
function baseCorrida({ msgs, tareas, convO = {}, leadO = {} }) {
  reiniciarDB();
  db.rpc.crm_in_business_hours = { data: true, error: null };
  db.rpc.conocimiento_para = { data: "", error: null };
  db.rpc.agente_uso_hoy = { data: 0, error: null };
  db.rpc.agente_uso_registrar = { data: null, error: null };
  db.tablas.v_leads = [lead(leadO)];
  db.tablas.crm_conversations = [conv(convO)];
  db.tablas.crm_messages = msgs;
  db.tablas.agente_tareas = tareas;
  db.tablas.v_repuestos = [];
}
const POST = () => new Request("http://x/", { method: "POST", headers: { authorization: "Bearer svc" } });
const propuestasNuevas = () => db.inserts.filter((i) => i.tabla === "agente_tareas" && i.fila.requiere_aprobacion).map((i) => i.fila);

await prueba("corrida [bloquea]: único mensaje del cliente + 2 seguimientos aprobados → propone CIERRE, sin IA ni 3.er mensaje", async () => {
  baseCorrida({ msgs: [msg()], tareas: [tarea({ created_at: iso(8 * DIA), decidido_at: iso(8 * DIA) }), tarea()] });
  const res = await (await conIA.handler()(POST())).json();
  const nuevas = propuestasNuevas();
  assert.equal(nuevas.length, 1, JSON.stringify(res));
  assert.equal(nuevas[0].accion, "proponer_cierre");
  assert.match(nuevas[0].propuesta, /2 seguimientos enviados sin respuesta/);
  assert.equal(fetchLlamadas.length, 0, "no debe llamar a la IA");
});
await prueba("corrida: lo mismo con los 2 mensajes enviados por el cerrador", async () => {
  baseCorrida({ msgs: [msg()], tareas: [tarea({ agente: "cerrador", created_at: iso(8 * DIA), decidido_at: iso(8 * DIA) }), tarea({ agente: "cerrador" })] });
  await conIA.handler()(POST());
  const nuevas = propuestasNuevas();
  assert.equal(nuevas.length, 1); assert.equal(nuevas[0].accion, "proponer_cierre");
  assert.equal(fetchLlamadas.length, 0);
});
await prueba("corrida: sin conversación que leer no se paga una llamada a la IA (sale la plantilla)", async () => {
  baseCorrida({ msgs: [], tareas: [], convO: { last_inbound_at: null }, leadO: { last_message_at: iso(3 * DIA) } });
  const res = await (await conIA.handler()(POST())).json();
  assert.equal(fetchLlamadas.length, 0);
  assert.equal(res.sin_chat_sin_ia, 1);
  const nuevas = propuestasNuevas();
  assert.equal(nuevas.length, 1); assert.equal(nuevas[0].accion, "proponer_mensaje");
  assert.equal(nuevas[0].salida.diagnostico.ia_omitida, "sin_chat");
  assert.equal(res.medidor_ia, "no_consultado");
});
await prueba("corrida: el cliente contestó después de 2 seguimientos → la IA responde y el texto válido se propone", async () => {
  baseCorrida({ msgs: [msg({ sent_at: iso(DIA), body: "¿Me lo puede enviar a Talca?" }), msg()],
    tareas: [tarea({ created_at: iso(8 * DIA), decidido_at: iso(8 * DIA) }), tarea()], convO: { last_inbound_at: iso(DIA) }, leadO: { last_message_at: iso(DIA) } });
  respuestaIA = () => ({ etapa_real: "negociando", por_que_no_cerro: "preguntó por envío", accion: "enviar_mensaje", motivo_perdida: null,
    mensaje: "Hola Juan, sí hacemos envíos a Talca por Starken; el costo se lo confirmo. ¿Me indica la dirección?", siguiente_contacto_horas: 24 });
  const res = await (await conIA.handler()(POST())).json();
  assert.equal(fetchLlamadas.length, 1, JSON.stringify(res));
  const nuevas = propuestasNuevas();
  assert.equal(nuevas.length, 1); assert.equal(nuevas[0].accion, "proponer_mensaje");
  assert.equal(nuevas[0].salida.diagnostico.origen, "ia");
  assert.equal(res.medidor_ia, "ok");
});
await prueba("corrida: la IA inventa un descuento → se descarta y sale la plantilla", async () => {
  baseCorrida({ msgs: [msg({ sent_at: iso(3 * DIA), direction: "saliente", sender_type: "humano", body: "Le cotizo el foco" }), msg()],
    tareas: [], convO: { last_outbound_at: iso(3 * DIA) }, leadO: { last_message_at: iso(3 * DIA) } });
  respuestaIA = () => ({ etapa_real: "cotizado", por_que_no_cerro: "precio", accion: "enviar_mensaje", motivo_perdida: null,
    mensaje: "Hola Juan, le puedo hacer un 10% de descuento si lo lleva hoy.", siguiente_contacto_horas: 24 });
  const res = await (await conIA.handler()(POST())).json();
  const nuevas = propuestasNuevas();
  assert.equal(nuevas.length, 1);
  assert.equal(nuevas[0].salida.diagnostico.origen, "plantilla_por_validacion");
  assert.ok(nuevas[0].salida.diagnostico.validacion.motivos.includes("descuento_no_autorizado"));
  assert.ok(!/descuento|%/.test(nuevas[0].salida.mensaje));
  assert.equal(res.descartes_validacion, 1);
});
await prueba("corrida: medidor y respaldo ilegibles → sin IA (ia='sin_medidor'), sale la plantilla", async () => {
  baseCorrida({ msgs: [msg({ sent_at: iso(3 * DIA), direction: "saliente", sender_type: "humano", body: "Le cotizo" }), msg()],
    tareas: [], convO: { last_outbound_at: iso(3 * DIA) }, leadO: { last_message_at: iso(3 * DIA) } });
  db.rpc.agente_uso_hoy = { data: null, error: { message: "no existe" } };
  db.errorSi = (tabla, ops) => tabla === "agente_tareas" && ops.some(([op, a]) => op === "select" && a[0] === "tokens");
  const res = await (await conIA.handler()(POST())).json();
  assert.equal(fetchLlamadas.length, 0);
  assert.equal(res.ia, "sin_medidor"); assert.equal(res.medidor_ia, "sin_medidor"); assert.equal(res.llamadas_ia, 0);
  assert.equal(propuestasNuevas().length, 1);
});
await prueba("corrida sin clave de IA: pieza vendida vinculada → la plantilla no da precio", async () => {
  baseCorrida({ msgs: [msg({ sent_at: iso(3 * DIA), direction: "saliente", sender_type: "humano", body: "Le cotizo el foco" }), msg()],
    tareas: [], convO: { last_outbound_at: iso(3 * DIA) }, leadO: { product_id: 7, last_message_at: iso(3 * DIA) } });
  db.tablas.v_repuestos = [{ id: 7, nombre: "Foco delantero Swift", numero_parte: null, categoria: "Ópticos y focos", precio_final: 45990, precio_estado: "fijado", estado: "vendido" }];
  await sinIA.handler()(POST());
  const nuevas = propuestasNuevas();
  assert.equal(nuevas.length, 1);
  assert.ok(!/\$|tenemos|garant/i.test(nuevas[0].salida.mensaje ?? ""), nuevas[0].salida.mensaje);
});

// ------------------------------------------------------------------ resultado
for (const [r, t] of resultados) console.log(`${r}: ${t}`);
const fallas = resultados.filter(([r]) => r !== "OK").length;
console.log(`\n${resultados.length - fallas} de ${resultados.length} pruebas OK`);
process.exit(fallas ? 1 : 0);
