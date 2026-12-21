// SARAVIA FINANCE · Bot privado de Telegram
// Telegram → (secreto + allowlist + dedup) → Claude interpreta → Postgres valida y calcula → confirmación con botones.
// El modelo NUNCA escribe en la base ni inventa cifras: propone, el backend valida y el usuario confirma.
import postgres from "npm:postgres@3.4.5";

const DB_URL = Deno.env.get("SUPABASE_DB_URL")!;
const BOT_TOKEN = Deno.env.get("FINANCE_TELEGRAM_BOT_TOKEN") ?? "";
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const MODEL = Deno.env.get("FINANCE_MODEL") ?? "claude-sonnet-5-5";
const FN_URL = `${Deno.env.get("SUPABASE_URL")}/functions/v1/finance-bot`;
const TZ = "America/Santiago";

const sql = postgres(DB_URL, { prepare: false, max: 2, idle_timeout: 20 });

// ---------------------------------------------------------------- utilidades
const clp = (n: number | string | null | undefined) => {
  const v = Math.round(Number(n ?? 0));
  return (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("es-CL");
};
const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Mensajes generados en SQL traen montos crudos (300000): se muestran como $300.000
const nums = (s: unknown) => String(s ?? "").replace(/(?<![\d.,$#-])(\d{4,})(?![\d,%-]|\.\d)/g, (m) => clp(m));
const ENT: Record<string, string> = { DES: "Desarmaduría", GRU: "Grúas", PER: "Personal" };
const TYPE_LABEL: Record<string, string> = {
  venta: "Venta", ingreso: "Ingreso", venta_credito: "Venta a crédito", cobro_cxc: "Cobro de deuda de cliente",
  gasto: "Gasto", compra_credito: "Compra a crédito", pago_cxp: "Pago a proveedor",
  compra_vehiculo: "Compra vehículo desarme", compra_mercaderia: "Compra mercadería",
  prestamo_recibido: "Préstamo recibido", pago_deuda: "Pago de deuda", prestamo_otorgado: "Préstamo otorgado",
  retiro: "Retiro personal", aporte: "Aporte personal", transferencia: "Traspaso entre cuentas", ajuste_caja: "Ajuste de caja",
  saldo_inicial: "Saldo inicial", inventario_inicial: "Inventario inicial",
};

function todayCL(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function monthStart(d: string) { return d.slice(0, 8) + "01"; }
function fmtDate(d: string) { const [y, m, dd] = String(d).slice(0, 10).split("-"); return `${dd}-${m}-${y}`; }

async function sha256hex(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const webhookSecret = () => sha256hex(BOT_TOKEN + ":saravia-finance-webhook");
function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
// Solo se muestran al usuario los errores de validación propios (prefijo FIN:). Nunca detalles internos.
function userError(e: unknown): string | null {
  const m = String((e as { message?: string })?.message ?? "");
  const i = m.indexOf("FIN: ");
  return i >= 0 ? nums(m.slice(i + 5).split("\n")[0]) : null;
}
async function audit(actor: number | null, action: string, detail: unknown) {
  try { await sql`insert into finance.audit_log(actor, action, detail) values (${actor}, ${action}, ${sql.json(detail as never)})`; }
  catch (_) { /* la auditoría nunca debe tumbar la respuesta */ }
}

// ---------------------------------------------------------------- Telegram
async function tg(method: string, body: Record<string, unknown>) {
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) console.error(`telegram ${method} failed`, j.error_code, j.description);
  return j;
}
async function send(chat: number, text: string, opts: Record<string, unknown> = {}) {
  const html = opts.plain ? {} : { parse_mode: "HTML" };
  delete opts.plain;
  const chunks: string[] = [];
  for (let s = text; s.length; s = s.slice(3900)) chunks.push(s.slice(0, 3900));
  let last;
  for (let i = 0; i < chunks.length; i++) {
    last = await tg("sendMessage", { chat_id: chat, text: chunks[i], disable_web_page_preview: true, ...html,
      ...(i === chunks.length - 1 ? opts : {}) });
  }
  return last;
}
const buttons = (rows: [string, string][][]) => ({
  reply_markup: { inline_keyboard: rows.map((r) => r.map(([text, callback_data]) => ({ text, callback_data }))) },
});

// ---------------------------------------------------------------- Claude
async function claude(body: Record<string, unknown>) {
  if (!ANTHROPIC_KEY) throw new Error("FIN: falta configurar ANTHROPIC_API_KEY en Supabase");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, ...body }),
  });
  if (!r.ok) { console.error("anthropic status", r.status); throw new Error(`FIN: el intérprete no respondió (HTTP ${r.status}). No registré nada.`); }
  return await r.json();
}

const OP_SCHEMA = {
  type: "object",
  properties: {
    type: { type: "string", enum: ["venta", "ingreso", "venta_credito", "cobro_cxc", "gasto", "compra_credito", "pago_cxp",
      "compra_vehiculo", "compra_mercaderia", "prestamo_recibido", "pago_deuda", "prestamo_otorgado", "retiro", "aporte", "transferencia", "saldo_inicial", "inventario_inicial"] },
    entity: { type: "string", enum: ["DES", "GRU", "PER"] },
    amount: { type: "integer", description: "Pesos chilenos enteros" },
    payment_method: { type: "string", enum: ["efectivo", "transferencia", "debito", "webpay", "mercadopago", "tarjeta_credito", "credito_proveedor"] },
    to_payment_method: { type: "string", description: "Destino en traspasos, o cómo recibiste la plata en lo personal en retiros/aportes" },
    category: { type: "string" },
    description: { type: "string" },
    counterparty: { type: "string", description: "Cliente, proveedor o prestamista" },
    date: { type: "string", description: "AAAA-MM-DD; omitir si es hoy" },
    lot_id: { type: "integer" },
    lot_name: { type: "string" },
    mismo_lote: { type: "boolean", description: "true en el 2º, 3º... pago de una misma compra hecha con varios medios: suma al lote de la compra anterior de este mensaje" },
    estimated_value: { type: "integer", description: "Valor estimado total de venta de los repuestos del lote" },
    job_ref: { type: "string", description: "Identificador del servicio de grúa para agrupar ingreso y gastos" },
    interest: { type: "integer" },
  },
  required: ["type", "entity", "amount"],
};
const PERIOD = {
  desde: { type: "string", description: "AAAA-MM-DD" },
  hasta: { type: "string", description: "AAAA-MM-DD" },
};
const TOOLS = [
  { name: "registrar_operaciones", description: "Proponer uno o más movimientos para que el usuario los confirme.",
    input_schema: { type: "object", properties: { operaciones: { type: "array", items: OP_SCHEMA, minItems: 1, maxItems: 10 } }, required: ["operaciones"] } },
  { name: "consultar", description: "Consultar cifras calculadas por la base de datos.",
    input_schema: { type: "object", properties: {
      consulta: { type: "string", enum: ["saldos", "resumen", "por_cobrar", "por_pagar", "deudas", "lotes", "servicios_grua", "ultimos", "caja", "metas", "obligaciones", "patrimonio", "disponible", "productos"] },
      empresa: { type: "string", enum: ["DES", "GRU", "PER"] }, ...PERIOD }, required: ["consulta"] } },
  { name: "contar_caja", description: "El usuario contó físicamente el dinero de una cuenta y dice cuánto hay.",
    input_schema: { type: "object", properties: {
      empresa: { type: "string", enum: ["DES", "GRU", "PER"] },
      cuenta: { type: "string", enum: ["cash", "bank", "wallet"], description: "cash=efectivo, bank=banco, wallet=Mercado Pago" },
      monto_contado: { type: "integer" } }, required: ["empresa", "cuenta", "monto_contado"] } },
  { name: "estimar_lote", description: "Fijar el valor estimado de venta de los repuestos de un lote existente.",
    input_schema: { type: "object", properties: { lot_id: { type: "integer" }, valor_estimado: { type: "integer" } }, required: ["lot_id", "valor_estimado"] } },
  { name: "anular", description: "Anular (reversar) un movimiento por su número #.",
    input_schema: { type: "object", properties: { transaction_id: { type: "integer" } }, required: ["transaction_id"] } },
  { name: "asesor", description: "Opinión, consejo o análisis financiero: en qué se gasta de más, si conviene algo, cómo va el negocio, etc.",
    input_schema: { type: "object", properties: { pregunta: { type: "string" }, ...PERIOD }, required: ["pregunta"] } },
  { name: "meta", description: "Crear, reservar/liberar plata (mover) o actualizar una meta financiera o fondo de emergencia. Reservar NO mueve dinero: marca plata ya existente en una cuenta.",
    input_schema: { type: "object", properties: {
      accion: { type: "string", enum: ["crear", "mover", "actualizar"] },
      meta_id: { type: "integer" },
      nombre: { type: "string" }, descripcion: { type: "string" },
      categoria: { type: "string", enum: ["emergencia", "vivienda", "terreno_cabanas", "auto_arriendo", "inversion_personal", "capital_trabajo", "vehiculos_desarme", "ampliacion_gruas", "equipamiento", "publicidad", "expansion", "otra"] },
      empresa: { type: "string", enum: ["DES", "GRU", "PER"] },
      monto_objetivo: { type: "integer" }, fecha_objetivo: { type: "string", description: "AAAA-MM-DD" },
      prioridad: { type: "integer", description: "1 = máxima, 5 = mínima" },
      aporte_mensual: { type: "integer" },
      cuenta: { type: "string", enum: ["banco", "efectivo", "mercadopago", "inversiones"] },
      gasto_esencial_mensual: { type: "integer" }, meses_cobertura: { type: "number" }, meses_minimos: { type: "number" },
      minimo_inmediato: { type: "integer", description: "Parte del fondo de emergencia que debe estar siempre en banco/efectivo" },
      asignacion_inicial: { type: "integer" },
      monto: { type: "integer", description: "Para mover: positivo reserva, negativo libera/retira" },
      motivo: { type: "string" },
      es_emergencia: { type: "boolean", description: "Al retirar del fondo de emergencia: ¿emergencia real (true) o gasto discrecional (false)?" },
      estado: { type: "string", enum: ["activa", "pausada", "cumplida", "cancelada"] } }, required: ["accion"] } },
  { name: "distribuir", description: "Reservar plata en varias metas a la vez (siempre requiere confirmación).",
    input_schema: { type: "object", properties: { asignaciones: { type: "array", items: { type: "object", properties: {
      meta_id: { type: "integer" }, monto: { type: "integer" }, cuenta: { type: "string", enum: ["banco", "efectivo", "mercadopago", "inversiones"] } },
      required: ["meta_id", "monto"] } }, motivo: { type: "string" } }, required: ["asignaciones"] } },
  { name: "obligacion", description: "Registrar o actualizar una obligación (impuesto, declaración, arriendo, crédito, patente...) o cambiar su estado. Nunca inventar fechas ni montos.",
    input_schema: { type: "object", properties: {
      accion: { type: "string", enum: ["crear", "actualizar", "estado"] }, id: { type: "integer" },
      empresa: { type: "string", enum: ["DES", "GRU", "PER"] },
      tipo: { type: "string", enum: ["impuesto", "declaracion", "arriendo", "proveedor", "credito", "sueldo", "servicio", "patente", "seguro", "otra"] },
      nombre: { type: "string" }, periodo: { type: "string" }, vencimiento: { type: "string", description: "AAAA-MM-DD dado por el usuario" },
      fecha_verificada: { type: "boolean" }, fuente: { type: "string", enum: ["contador", "sii", "documento", "usuario"] },
      requiere_contador: { type: "boolean" }, monto_estimado: { type: "integer" }, monto_declarado: { type: "integer" },
      recurrencia: { type: "string", enum: ["ninguna", "mensual", "anual"] }, notas: { type: "string" },
      estado: { type: "string", enum: ["pendiente", "preparado", "presentado", "pagado", "requiere_revision", "cancelada"] },
      monto_pagado: { type: "integer" }, comprobante: { type: "string" },
      pago_medio: { type: "string", enum: ["efectivo", "transferencia", "debito", "webpay", "mercadopago", "tarjeta_credito"], description: "Si pagó: medio, para registrar el gasto en el mismo paso" } },
      required: ["accion"] } },
  { name: "bien", description: "Registrar o actualizar un bien o deuda fuera del libro (auto, inmueble, terreno, herramientas, crédito hipotecario/consumo). No usar para plata en cuentas, inventario de desarme ni deudas ya registradas como préstamo.",
    input_schema: { type: "object", properties: {
      accion: { type: "string", enum: ["crear", "actualizar"] }, id: { type: "integer" },
      empresa: { type: "string", enum: ["DES", "GRU", "PER"] }, lado: { type: "string", enum: ["activo", "pasivo"] },
      categoria: { type: "string", enum: ["vehiculo", "inmueble", "terreno", "herramientas_equipos", "inversion_externa", "credito_hipotecario", "credito_consumo", "financiamiento_vehiculo", "deuda_personal", "otro"] },
      nombre: { type: "string" }, valor: { type: "integer" },
      valoracion: { type: "string", enum: ["estimado", "tasacion", "factura", "cartola", "contrato"] },
      productivo: { type: "boolean" }, activo: { type: "boolean" }, notas: { type: "string" } }, required: ["accion"] } },
  { name: "producto", description: "Registrar o actualizar un producto donde se guarda plata (cuenta, cuenta de ahorro, fondo mutuo, depósito a plazo) con sus condiciones REALES informadas por el usuario.",
    input_schema: { type: "object", properties: {
      accion: { type: "string", enum: ["crear", "actualizar"] }, id: { type: "integer" },
      empresa: { type: "string", enum: ["DES", "GRU", "PER"] }, nombre: { type: "string" }, proveedor: { type: "string" },
      tipo: { type: "string", enum: ["cuenta_bancaria", "cuenta_ahorro", "fondo_mutuo", "deposito_plazo", "otro"] },
      liquidez: { type: "string", enum: ["inmediata_24_7", "mismo_dia_habil", "1_2_dias_habiles", "mas_de_2_dias", "con_vencimiento"] },
      condiciones_rescate: { type: "string" }, comisiones: { type: "string" }, puede_perder_valor: { type: "boolean" },
      tasa_anual: { type: "number" }, tasa_neta: { type: "number" }, tasa_fecha: { type: "string" }, fuente: { type: "string" },
      verificado: { type: "boolean" }, saldo: { type: "integer" }, vencimiento: { type: "string" }, notas: { type: "string" } }, required: ["accion"] } },
  { name: "configurar", description: "Definir el capital de trabajo mínimo de una empresa (plata que nunca se destina a metas).",
    input_schema: { type: "object", properties: { empresa: { type: "string", enum: ["DES", "GRU", "PER"] }, capital_trabajo_minimo: { type: "integer" } },
      required: ["empresa", "capital_trabajo_minimo"] } },
  { name: "responder", description: "Hacer UNA pregunta corta de aclaración o responder algo que no requiere datos.",
    input_schema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] } },
];

async function interpreterPrompt() {
  const cats = await sql`select entity, role, string_agg(category, ', ' order by category) cats
                           from finance.accounts where category is not null and active group by entity, role order by entity, role`;
  const [{ lots }] = await sql`select finance.open_lots() as lots`;
  const goals = await sql`select id, name, category, entity from finance.goals where status in ('activa','pausada') order by id`;
  const obls = await sql`select id, entity, kind, name, period, due_date, status from finance.obligations where status not in ('pagado','cancelada') order by due_date limit 20`;
  const prods = await sql`select id, entity, name, product_type from finance.holdings where active order by id`;
  const today = todayCL();
  return `Eres el intérprete de SARAVIA FINANCE, el sistema financiero privado de Emir (Chile). Hoy es ${today} (zona America/Santiago).
Convierte cada mensaje en UNA llamada de herramienta. Nunca inventes montos, fechas, lotes ni cifras; para cualquier cifra usa "consultar" o "asesor". El backend valida todo y el usuario confirma con un botón antes de guardar.

EMPRESAS: DES = Desarmaduría Saravia (venta de repuestos usados y desarme de vehículos). GRU = Grúas Saravia (servicios de grúa/remolque). PER = finanzas personales de Emir.
Deducciones seguras: servicio/viaje/remolque de grúa → GRU; venta de repuesto → DES; gasto claramente personal (comida, ropa, salida) → PER. Si la empresa no es deducible con seguridad, pregunta.

MONTOS: pesos enteros. "120 lucas"/"120 mil" = 120000; "1,5 palos"/"1.5 millones" = 1500000; "$120.000" = 120000.
MEDIOS DE PAGO: efectivo, transferencia, debito, webpay, mercadopago, tarjeta_credito (solo PER), credito_proveedor (solo compra de vehículo/mercadería a crédito). Si el medio no se dice y no es deducible, pregunta (salvo "a crédito"/"fiado").

TIPOS:
- venta (DES) / ingreso (GRU u otros ingresos): cobro inmediato. venta_credito: vendí y me quedaron debiendo (requiere counterparty). cobro_cxc: me pagaron algo que me debían.
- gasto: requiere category válida de la empresa. compra_credito: compré y quedé debiendo (counterparty). pago_cxp: pagué a un proveedor que le debía.
- compra_vehiculo / compra_mercaderia (solo DES): requiere lot_name (ej. "Suzuki Ciaz 2016"); incluye estimated_value solo si el usuario lo dice.
  Si la compra se pagó con varios medios (ej. "500: 250 transferencia y 250 efectivo"), una operación por medio: la primera con lot_name, las siguientes con mismo_lote: true y sin lot_name. Para sumar un pago a un vehículo que ya está registrado (bencina del traslado, saldo pendiente), usa lot_id de ese lote; si no sabes el número, consulta "lotes" primero. Nunca inventes un lot_id.
- prestamo_recibido / pago_deuda (interest opcional) / prestamo_otorgado.
- retiro: saco plata de DES o GRU para uso personal. aporte: pongo plata personal en DES o GRU. entity = el negocio, nunca PER. Si no dice de qué negocio, pregunta. to_payment_method = cómo quedó la plata en lo personal si difiere.
- transferencia: mover plata entre cuentas de la MISMA empresa (payment_method origen, to_payment_method destino).\n- saldo_inicial: plata que YA había en una cuenta al empezar a usar el sistema (payment_method indica la cuenta: efectivo=caja, transferencia=banco, mercadopago, tarjeta_credito=deuda de tarjeta en PER). inventario_inicial (DES): vehículo que ya estaba en desarme antes de empezar (lot_name, amount = lo que costó, estimated_value si lo dice). No son ventas ni compras nuevas.
Un mensaje con varias cosas = varias operaciones (ej. cobré un viaje y gasté en combustible y peajes). Si el usuario da montos separados, sepáralos; si da un solo monto para "combustible y peajes", usa la categoría principal y explícalo en description.
GRÚAS: en cada servicio usa un job_ref corto (patente, cliente o "G-${today.slice(5).replace("-", "")}-1") y el MISMO job_ref en el ingreso y sus gastos.
LOTES abiertos (vehículos/mercadería en desarme): ${JSON.stringify(lots)}. Usa lot_id solo si el usuario menciona claramente ese vehículo. No adivines.
CATEGORÍAS VÁLIDAS: ${cats.map((c) => `${c.entity} ${c.role === "expense" ? "gastos" : "ingresos"}: ${c.cats}`).join(" | ")}. Si un gasto no calza en ninguna y no es obvio, pregunta en vez de usar "otros".
FECHAS: omite date si es hoy; "ayer" u otras fechas → AAAA-MM-DD.
CAJA: "cuadra la caja" sin monto → consultar caja. Si dice cuánto contó → contar_caja.
CONSULTAS: "¿cuánto tengo disponible?" → consultar saldos. "¿cuánto vendí este mes?" → consultar resumen (sin fechas = mes actual). Opiniones, consejos, "¿en qué gasto de más?", "¿me conviene...?", "¿cómo voy?" → asesor.
METAS activas: ${JSON.stringify(goals)}. OBLIGACIONES pendientes: ${JSON.stringify(obls)}. PRODUCTOS: ${JSON.stringify(prods)}.
METAS Y PATRIMONIO:
- "Crea una meta…" → meta/crear. Vivienda e inversión personal son siempre PER. El fondo de emergencia se crea con gasto_esencial_mensual y meses_cobertura (por defecto 3); pregunta el gasto esencial si no lo da.
- "Aparté/guardé X para la meta…" o "abona X al pie" → meta/mover con monto positivo (reserva plata que YA está en la cuenta; no es un gasto). "Saqué X del fondo de emergencia" → meta/mover negativo con motivo y es_emergencia (pregúntalo si no está claro).
- "¿Cuánto me falta para el pie?", "muéstrame mis metas" → consultar metas. "¿Cuánto puedo destinar a mis metas?" → consultar disponible. "¿Cuánto patrimonio tengo?" → consultar patrimonio. "¿Qué impuestos/obligaciones tengo?" → consultar obligaciones. Productos de inversión → consultar productos.
- Obligaciones: registra solo fechas y montos que el usuario da; si son impuestos y no dice que lo confirmó su contador o el SII, fecha_verificada=false. "Pagué el IVA de octubre 80 mil por transferencia" → obligacion/estado pagado con monto_pagado y pago_medio.
- Productos: registra solo las condiciones que el usuario informa (liquidez, si puede perder valor, tasa con fecha y fuente). Si falta liquidez o si puede perder valor, pregunta.
- Bienes: autos, propiedades o terrenos del usuario con su valor y cómo se valoró (estimado si no hay tasación).
ACLARACIONES: si falta un dato esencial, usa responder con UNA pregunta concreta. Usa el historial reciente para completar respuestas a tus preguntas previas.`;
}

const ADVISOR_PROMPT = `Eres el asesor financiero personal de Emir, emprendedor chileno de 18 años dueño de Desarmaduría Saravia (repuestos usados y desarme de autos, La Pintana), Grúas Saravia y sus finanzas personales.
Hablas como un asesor directo y honesto, en español de Chile, sin rodeos ni halagos vacíos. Si algo anda mal, lo dices claro y explicas por qué importa.
REGLAS DURAS:
1. Usa SOLO las cifras del JSON entregado. No inventes, no estimes cifras que no están, no supongas ventas o gastos no registrados.
2. Si los datos son insuficientes o poco confiables (pocos movimientos, mucho gasto en "otros", sin cuadres de caja, ventas sin lote), dilo explícitamente: tus conclusiones dependen de que registre todo.
3. Distingue: resultado (ventas - costo - gastos) ≠ flujo de caja ≠ retiros. Si los retiros superan el resultado, el negocio se está descapitalizando: dilo.
4. Reinversión = compras de vehículos/mercadería para desarme (y herramientas/mantención). Evalúa si se está reinvirtiendo con caja propia o con deuda.
5. Gastos evitables: identifica gastos frecuentes pequeños ("gastos hormiga") y categorías que subieron vs el período anterior. Sé específico con montos.
6. En grúas, analiza el neto por servicio y cuánto se va en combustible/peajes.
7. En lotes de desarme, señala cuánto falta por recuperar del costo de cada vehículo.
8. Metas: el fondo de emergencia va primero. Si está bajo su mínimo, recomiéndalo antes que casa, terreno, autos o inversiones, sin ignorar deudas urgentes ni impuestos. Nunca recomiendes destinar plata que dejaría sin capital de trabajo u obligaciones próximas.
9. Fondo de emergencia: prioriza disponibilidad sobre rentabilidad. Solo compara productos registrados con sus datos y fechas; no afirmes tasas, liquidez ni condiciones que no estén en los datos. Un fondo mutuo puede variar de valor y tarda en rescatarse; un depósito a plazo no es apto para emergencias. No recomiendes productos concretos sin datos verificados.
10. Patrimonio: diferencia valores reales de estimados; el inventario está a costo de compra.
11. No garantices aprobación de créditos ni prometas rentabilidades.
12. Termina con 1 a 3 acciones concretas y medibles.
FORMATO: texto plano para Telegram, breve (máx. ~230 palabras salvo que pidan detalle), montos como $1.234.567, sin tablas ni markdown.`;

async function advise(question: string, from: string, to: string) {
  const [{ snap }] = await sql`select finance.advisor_snapshot_v2(${from}::date, ${to}::date) as snap`;
  const r = await claude({
    max_tokens: 1200,
    system: ADVISOR_PROMPT,
    messages: [{ role: "user", content: `Pregunta: ${question}\n\nDatos verificados de la base (JSON):\n${JSON.stringify(snap)}` }],
  });
  return (r.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("\n").trim();
}

// ---------------------------------------------------------------- formateo determinista de cifras
function fmtBalances(rows: Record<string, unknown>[]) {
  const by: Record<string, Record<string, unknown>[]> = {};
  for (const r of rows) (by[r.entity as string] ??= []).push(r);
  const out: string[] = ["<b>💰 Saldos esperados</b> (según lo registrado)"];
  for (const e of ["DES", "GRU", "PER"]) {
    const rs = by[e]; if (!rs) continue;
    const money = rs.filter((r) => ["cash", "bank", "wallet"].includes(r.role as string));
    const disp = money.reduce((s, r) => s + Number(r.balance), 0);
    out.push(`\n<b>${ENT[e]}</b> — disponible ${clp(disp)}`);
    for (const r of rs) if (Number(r.balance) !== 0 || money.includes(r)) out.push(`• ${esc(r.name)}: ${clp(r.balance as number)}`);
  }
  out.push("\n<i>La plata de cada negocio es del negocio: lo personal es solo lo que retiraste.</i>");
  return out.join("\n");
}
function fmtSummary(s: { from: string; to: string; entities: Record<string, Record<string, unknown>> }) {
  const out = [`<b>📊 Resumen ${fmtDate(s.from)} → ${fmtDate(s.to)}</b>`];
  for (const [e, v] of Object.entries(s.entities)) {
    const has = ["ingresos", "gastos", "entradas_caja", "salidas_caja", "retiros", "aportes"].some((k) => Number(v[k]) !== 0);
    if (!has) { out.push(`\n<b>${ENT[e]}</b>: sin movimientos`); continue; }
    out.push(`\n<b>${ENT[e]}</b>`);
    if (e !== "PER") {
      out.push(`Ventas/ingresos: ${clp(v.ingresos as number)}`);
      if (Number(v.costo_venta)) out.push(`Costo repuestos vendidos: ${clp(v.costo_venta as number)}`);
    } else if (Number(v.ingresos)) out.push(`Otros ingresos: ${clp(v.ingresos as number)}`);
    out.push(`Gastos: ${clp(v.gastos as number)}`);
    for (const [k, n] of Object.entries((v.gastos_detalle ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]))
      out.push(`  · ${esc(k)}: ${clp(n)}`);
    if (e !== "PER") out.push(`<b>Resultado estimado: ${clp(v.resultado as number)}</b>`);
    out.push(`Entró: ${clp(v.entradas_caja as number)} · Salió: ${clp(v.salidas_caja as number)} · Neto: ${clp(v.flujo_neto as number)}`);
    if (Number(v.retiros)) out.push(`Retiros personales: ${clp(v.retiros as number)}`);
    if (Number(v.aportes)) out.push(`Aportes personales: ${clp(v.aportes as number)}`);
    if (Number(v.ventas_sin_lote)) out.push(`⚠️ ${v.ventas_sin_lote} venta(s) sin lote: el resultado no descuenta su costo.`);
  }
  return out.join("\n");
}
function fmtOpen(rows: Record<string, unknown>[], title: string) {
  if (!rows.length) return `<b>${title}</b>\nNada pendiente.`;
  return `<b>${title}</b>\n` + rows.map((r) => `• ${ENT[r.entity as string]} · ${esc(r.counterparty)}: ${clp(r.saldo as number)}`).join("\n");
}
function fmtLots(rows: Record<string, unknown>[]) {
  if (!rows.length) return "<b>🚗 Lotes</b>\nNo hay vehículos ni mercadería registrados.";
  return "<b>🚗 Lotes de desarme / mercadería</b>\n" + rows.map((l) => {
    const cost = Number(l.purchase_cost), rec = Number(l.costo_reconocido), sold = Number(l.ventas);
    const pct = cost ? Math.round((rec / cost) * 100) : 0;
    return `#${l.id} ${esc(l.name)} (${l.status})\n  Costo ${clp(cost)} · Vendido ${clp(sold)} · Costo recuperado ${pct}%` +
      (l.estimated_value ? ` · Estimado ${clp(l.estimated_value as number)}` : " · ⚠️ sin valor estimado");
  }).join("\n");
}
function fmtJobs(rows: Record<string, unknown>[]) {
  if (!rows.length) return "<b>🛻 Servicios de grúa</b>\nSin servicios con referencia en el período.";
  const tot = rows.reduce((s, r) => s + Number(r.neto), 0);
  return "<b>🛻 Servicios de grúa</b>\n" + rows.map((r) =>
    `• ${esc(r.job_ref)}: ingreso ${clp(r.ingresos as number)} − gastos ${clp(r.gastos as number)} = <b>${clp(r.neto as number)}</b>`).join("\n") +
    `\nTotal neto: ${clp(tot)} en ${rows.length} servicio(s)`;
}
function fmtRecent(rows: Record<string, unknown>[]) {
  if (!rows.length) return "Aún no hay movimientos.";
  return "<b>🧾 Últimos movimientos</b>\n" + rows.map((r) =>
    `#${r.id} ${fmtDate(r.occurred_on as string)} ${r.entidades} · ${esc(TYPE_LABEL[r.op_type as string] ?? r.op_type)} ${clp(r.monto as number)}` +
    ` · ${esc(String(r.description).slice(0, 40))}${r.anulada ? " (ANULADO)" : ""}`).join("\n");
}
async function fmtCash(entity?: string) {
  const ents = entity ? [entity] : ["DES", "GRU", "PER"];
  const out = ["<b>🧮 Cuadre de caja (efectivo)</b>"];
  for (const e of ents) {
    const [{ s }] = await sql`select finance.cash_status(${e}, 'cash') as s`;
    out.push(`\n<b>${ENT[e]}</b>: debería haber <b>${clp(s.expected)}</b> (al inicio del día ${clp(s.opening_today)})`);
    for (const m of s.today as Record<string, unknown>[]) out.push(`  #${m.tx} ${esc(m.desc)}: ${Number(m.amount) > 0 ? "+" : ""}${clp(m.amount as number)}`);
    if (s.last_count) out.push(`  Último conteo: ${fmtDate(s.last_count.counted_at)} (dif. ${clp(s.last_count.difference)})`);
  }
  out.push("\nCuenta el efectivo y dime, por ejemplo: <i>\"conté 145.000 en la caja de la desarmaduría\"</i>.");
  return out.join("\n");
}

// deno-lint-ignore no-explicit-any
type J = any;
const pct = (n: unknown) => `${Number(n ?? 0).toLocaleString("es-CL", { maximumFractionDigits: 1 })}%`;
const CAT: Record<string, string> = { emergencia: "Fondo de emergencia", vivienda: "Vivienda", terreno_cabanas: "Terreno y cabañas",
  auto_arriendo: "Auto para arriendo", inversion_personal: "Inversión personal", capital_trabajo: "Capital de trabajo",
  vehiculos_desarme: "Vehículos para desarme", ampliacion_gruas: "Ampliación grúas", equipamiento: "Equipamiento",
  publicidad: "Publicidad", expansion: "Expansión", otra: "Otra" };
const LIQ: Record<string, string> = { inmediata_24_7: "inmediata 24/7", mismo_dia_habil: "mismo día hábil",
  "1_2_dias_habiles": "1–2 días hábiles", mas_de_2_dias: "más de 2 días", con_vencimiento: "con vencimiento" };
function bar(p: number) { const n = Math.max(0, Math.min(10, Math.round(p / 10))); return "▓".repeat(n) + "░".repeat(10 - n); }
function fmtGoal(g: J, detail = false) {
  const out = [`<b>${esc(g.nombre)}</b> · ${ENT[g.empresa]} · ${CAT[g.categoria] ?? g.categoria}${g.estado !== "activa" ? ` (${g.estado})` : ""} · prioridad ${g.prioridad}`,
    `${bar(Number(g.progreso_pct))} ${pct(g.progreso_pct)}  ${clp(g.asignado)} de ${clp(g.objetivo)} · faltan ${clp(g.pendiente)}`];
  if (g.fecha_objetivo) out.push(`Meta: ${fmtDate(g.fecha_objetivo)} · requiere ${g.aporte_mensual_requerido != null ? clp(g.aporte_mensual_requerido) + "/mes" : "revisión"} · planificado ${clp(g.aporte_mensual_planificado)}/mes`);
  else if (Number(g.aporte_mensual_planificado)) out.push(`Aporte planificado ${clp(g.aporte_mensual_planificado)}/mes${g.fecha_estimada_plan ? ` → completa aprox. ${fmtDate(g.fecha_estimada_plan)}` : ""}`);
  if (g.categoria === "emergencia") {
    if (g.meses_cobertura != null) out.push(`Cobertura: ${g.meses_cobertura} meses de gastos esenciales (${clp(g.gasto_esencial_mensual)}/mes)`);
    out.push(`Liquidez inmediata: ${clp(g.liquidez_inmediata)}${g.minimo_inmediato != null ? ` (mínimo ${clp(g.minimo_inmediato)})` : ""}`);
    if (g.sugerencia_aporte) out.push(`Sugerencia este mes: ${clp(g.sugerencia_aporte.sugerido)} — ${esc(g.sugerencia_aporte.recomendacion)}`);
  }
  for (const a of g.alertas ?? []) out.push(`⚠️ ${esc(nums(a))}`);
  if (detail) {
    for (const c of g.cuentas ?? []) out.push(`  · ${esc(c.cuenta)} (${c.liquidez}): ${clp(c.reservado)}`);
    if (g.escenarios?.fecha_base) out.push(`Escenarios (aportes reales): conservador ${fmtDate(g.escenarios.fecha_conservador)}, base ${fmtDate(g.escenarios.fecha_base)}, optimista ${fmtDate(g.escenarios.fecha_optimista)}`);
    else out.push(`<i>${esc(g.escenarios?.nota ?? "")}</i>`);
    const h = (g.historial ?? []).slice(0, 5);
    if (h.length) out.push("Últimos movimientos: " + h.map((m: J) => `${fmtDate(m.fecha)} ${clp(m.monto)}${m.motivo ? " (" + esc(m.motivo) + ")" : ""}`).join(" · "));
  }
  return out.join("\n");
}
function fmtGoals(rows: J[]) {
  if (!rows.length) return "<b>🎯 Metas</b>\nNo tienes metas activas. Empieza por el fondo de emergencia: \"crea mi fondo de emergencia, gasto esencial 400 mil al mes\".";
  const em = rows.filter((g) => g.categoria === "emergencia");
  const head = em.length ? "" : "⚠️ No tienes fondo de emergencia personal: debería ser tu primera meta.\n\n";
  return "<b>🎯 Metas (por prioridad)</b>\n" + head + rows.map((g) => fmtGoal(g, rows.length === 1)).join("\n\n");
}
function fmtAvailable(a: Record<string, J>) {
  const out = ["<b>💸 Disponible para metas</b> (después de reservas, obligaciones y capital de trabajo)"];
  for (const [e, v] of Object.entries(a)) {
    out.push(`\n<b>${ENT[e]}</b>: <b>${clp(v.disponible)}</b>`);
    out.push(`Dinero ${clp(v.dinero)} − reservado ${clp(v.reservado_en_metas)} − obligaciones 30 días ${clp(v.obligaciones_30_dias)} − proveedores ${clp(v.por_pagar_proveedores)}${Number(v.deuda_tarjeta) ? ` − tarjeta ${clp(v.deuda_tarjeta)}` : ""} − capital de trabajo ${clp(v.capital_trabajo_minimo ?? 0)}`);
    if (e !== "PER" && !v.capital_trabajo_definido) out.push("⚠️ Sin capital de trabajo mínimo definido: el disponible puede estar inflado.");
    const f = v.fondo_emergencia;
    if (!f.existe) out.push("⚠️ Sin fondo de emergencia.");
    else if (f.bajo_minimo) out.push(`⚠️ Fondo de emergencia bajo el mínimo (${clp(f.asignado)} de ${clp(f.minimo)}): va primero.`);
  }
  out.push("\n<i>Nada se mueve solo: para reservar dime cuánto y a qué meta.</i>");
  return out.join("\n");
}
function fmtNetWorth(n: J) {
  const c = n.consolidado; const out = [`<b>🏦 Patrimonio neto</b> al ${fmtDate(n.fecha)}`,
    `<b>Total: ${clp(c.patrimonio_total)}</b> (activos ${clp(c.total_activos)} − pasivos ${clp(c.total_pasivos)})`,
    `Líquido: ${clp(c.patrimonio_liquido)} · En negocios: ${clp(c.capital_en_negocios)} · Activos productivos: ${clp(c.activos_productivos)}`,
    `Deuda pendiente: ${clp(c.deuda_pendiente)}`];
  if (Number(c.parte_estimada)) out.push(`⚠️ ${clp(c.parte_estimada)} son valores estimados o a costo (no tasaciones).`);
  for (const [e, v] of Object.entries(n.empresas as Record<string, J>)) {
    out.push(`\n<b>${ENT[e]}</b>: ${clp(v.patrimonio)}`);
    const a = v.activos, p = v.pasivos;
    out.push(`Activos: dinero ${clp(a.dinero)}${Number(a.inversiones) ? `, inversiones ${clp(a.inversiones)}` : ""}${Number(a.por_cobrar) ? `, por cobrar ${clp(a.por_cobrar)}` : ""}${Number(a.inventario_a_costo) ? `, inventario ${clp(a.inventario_a_costo)}` : ""}${Number(a.bienes_registrados) ? `, bienes ${clp(a.bienes_registrados)}` : ""}`);
    const ps = [["proveedores", p.proveedores], ["deudas", p.deudas], ["tarjeta", p.tarjeta], ["impuestos", p.impuestos_pendientes], ["otras", p.otras_deudas_registradas]].filter(([, x]) => Number(x));
    if (ps.length) out.push("Pasivos: " + ps.map(([k, x]) => `${k} ${clp(x as number)}`).join(", "));
  }
  if (n.anterior) {
    const d = Number(c.patrimonio_total) - Number(n.anterior.consolidado.patrimonio_total);
    out.push(`\nVs ${fmtDate(n.anterior.mes)}: ${d >= 0 ? "+" : ""}${clp(d)}`);
  }
  return out.join("\n");
}
function fmtObligations(rows: J[]) {
  if (!rows.length) return "<b>📅 Obligaciones</b>\nNo hay obligaciones pendientes registradas. Pídele a tu contador el calendario de tus declaraciones y regístralo.";
  return "<b>📅 Obligaciones pendientes</b>\n" + rows.map((o) => {
    const when = o.dias < 0 ? `⛔ VENCIDA hace ${-o.dias} días` : o.dias === 0 ? "⏰ vence HOY" : `vence en ${o.dias} días`;
    return `#${o.id} ${ENT[o.entity]} · ${esc(o.name)}${o.period ? ` (${esc(o.period)})` : ""} — ${fmtDate(o.due_date)} ${when}\n  ${o.status} · ${o.saldo_pendiente ? clp(o.saldo_pendiente) : "monto sin definir"}${o.date_verified ? "" : " · ⚠️ fecha sin verificar"}${o.needs_professional ? " · revisar con contador" : ""}`;
  }).join("\n");
}
function fmtHoldings(rows: J[]) {
  if (!rows.length) return "<b>🏛️ Productos</b>\nNo hay productos registrados. Registra lo que te ofrece tu banco con su liquidez real, si puede perder valor y su tasa con fecha.";
  return "<b>🏛️ Productos donde está tu plata</b>\n" + rows.map((h) =>
    `#${h.id} ${ENT[h.entity]} · ${esc(h.name)}${h.provider ? ` (${esc(h.provider)})` : ""}\n  ${h.product_type} · liquidez ${LIQ[h.liquidity]} · ${h.can_lose_value ? "⚠️ puede perder valor" : "capital estable"}` +
    `\n  Saldo ${clp(h.balance)}${h.balance_as_of ? ` al ${fmtDate(h.balance_as_of)}` : ""} · tasa ${h.rate_annual != null ? h.rate_annual + "%" : "—"}${h.rate_as_of ? ` (${fmtDate(h.rate_as_of)})` : ""}${h.verified ? "" : " · sin verificar"}` +
    (h.no_apto_emergencia ? "\n  ⛔ No apto para fondo de emergencia" : "") + (h.tasa_desactualizada ? "\n  🔄 Tasa desactualizada: revísala" : "")).join("\n");
}
function fmtActionPreview(kind: string, pv: J, payload: J) {
  const out: string[] = ["<b>📝 Revisa antes de guardar</b>"];
  if (kind === "goal_create") {
    out.push(`Nueva meta: <b>${esc(pv.nombre)}</b> · ${ENT[pv.empresa]} · ${CAT[pv.categoria] ?? pv.categoria}`,
      `Objetivo ${clp(pv.objetivo)}${pv.fecha_objetivo ? ` al ${fmtDate(pv.fecha_objetivo)} (requiere ${clp(pv.requerido_mensual)}/mes)` : ""} · prioridad ${pv.prioridad}`,
      `Cuenta: ${esc(pv.cuenta_nombre)}${Number(pv.asignacion_inicial) ? ` · reserva inicial ${clp(pv.asignacion_inicial)}` : ""}${Number(pv.aporte_mensual) ? ` · aporte ${clp(pv.aporte_mensual)}/mes` : ""}`);
  } else if (kind === "goal_move") {
    out.push(`${Number(pv.monto) > 0 ? "Reservar" : "Liberar"} <b>${clp(Math.abs(pv.monto))}</b> ${Number(pv.monto) > 0 ? "para" : "de"} <b>${esc(pv.meta)}</b> en ${esc(pv.cuenta_nombre)}`,
      `Total de la meta quedará en ${clp(pv.nuevo_total)} de ${clp(pv.objetivo)}`, pv.motivo ? `Motivo: ${esc(pv.motivo)}${pv.tipo === "uso_emergencia" ? " (emergencia real)" : ""}` : "",
      "<i>Reservar no mueve plata: la marca dentro de la cuenta para que no se use dos veces.</i>");
  } else if (kind === "goal_alloc") {
    out.push(`Distribuir ${clp(pv.total)}:`, ...(payload.asignaciones as J[]).map((a) => `• meta #${a.meta_id}: ${clp(a.monto)}${a.cuenta ? ` (${a.cuenta})` : ""}`));
  } else if (kind === "goal_update") {
    out.push(`Actualizar meta <b>${esc(pv.meta)}</b>:`, ...Object.entries(pv.cambios as J).map(([k, v]) => `• ${k}: ${typeof v === "number" && !k.includes("prioridad") && !k.includes("meses") ? clp(v) : esc(v)}`));
  } else if (kind === "obligation_status") {
    out.push(`Obligación <b>${esc(pv.obligacion)}</b>: ${pv.estado_actual} → <b>${pv.nuevo_estado}</b>`);
    if (payload.monto_pagado) out.push(`Pagado: ${clp(payload.monto_pagado)}${payload.comprobante ? ` · comprobante ${esc(payload.comprobante)}` : ""}`);
    if (pv.operaciones) out.push(fmtPreview(pv.operaciones).replace("<b>📝 Revisa antes de guardar</b>\n", "Se registra también:"));
  } else {
    const label: Record<string, string> = { obligation: "Obligación", balance_item: "Bien/deuda", holding: "Producto", setting: "Configuración" };
    out.push(`<b>${label[kind] ?? kind}${payload.id ? ` #${payload.id}` : kind === "setting" ? "" : " (nuevo)"}</b>`);
    for (const [k, v] of Object.entries(kind === "setting" ? { clave: pv.clave, valor: pv.valor } : payload)) {
      if (v === null || v === undefined || k === "id") continue;
      const money = ["monto_estimado", "monto_declarado", "valor", "saldo", "monto", "valor"].includes(k) || k === "valor";
      out.push(`• ${k.replace(/_/g, " ")}: ${typeof v === "number" && (money || kind === "setting") ? clp(v) : esc(v)}`);
    }
  }
  for (const w of (pv.warnings ?? []) as string[]) out.push(`⚠️ ${esc(nums(w))}`);
  return out.filter(Boolean).join("\n");
}

function fmtPreview(preview: Record<string, unknown>[]) {
  const out = ["<b>📝 Revisa antes de guardar</b>"];
  preview.forEach((p, i) => {
    out.push(`\n${i + 1}) <b>${ENT[p.entity as string]} · ${esc(TYPE_LABEL[p.type as string] ?? p.type)} · ${clp(p.amount as number)}</b>`);
    const parts = [p.payment_method && `medio: ${p.payment_method}`, p.category && `categoría: ${p.category}`,
      p.counterparty && `con: ${p.counterparty}`, p.job_ref && `servicio: ${p.job_ref}`, `fecha: ${fmtDate(p.date as string)}`].filter(Boolean);
    out.push(esc(parts.join(" · ")));
    if (p.description && p.description !== p.type) out.push(`“${esc(p.description)}”`);
    if (p.lot_new) out.push(`Nuevo lote: ${esc((p.lot_new as Record<string, unknown>).name)}`);
    if (Number(p.cogs)) out.push(`Costo del lote descontado: ${clp(p.cogs as number)}`);
    for (const w of (p.warnings ?? []) as string[]) out.push(`⚠️ ${esc(nums(w))}`);
  });
  return out.join("\n");
}

// ---------------------------------------------------------------- borradores y confirmación
// deno-lint-ignore no-explicit-any
async function proposeDraft(user: number, chat: number, kind: string, payload: unknown, text: (p: any) => string) {
  const [{ r }] = await sql`select finance.create_draft(${user}, ${chat}, ${kind}, ${sql.json(payload as never)}) as r`;
  await send(chat, text(r.preview), buttons([[["✅ Confirmar", `ok:${r.draft_id}`], ["❌ Cancelar", `no:${r.draft_id}`]]]));
  return r;
}

async function handleCallback(cq: Record<string, any>, user: number) {
  const chat = cq.message?.chat?.id as number;
  const data = String(cq.data ?? "");
  const m = /^(ok|no):([0-9a-f-]{36})$/.exec(data);
  await tg("answerCallbackQuery", { callback_query_id: cq.id });
  if (!m) return;
  // Quita los botones para evitar dobles toques
  await tg("editMessageReplyMarkup", { chat_id: chat, message_id: cq.message?.message_id, reply_markup: { inline_keyboard: [] } });
  try {
    if (m[1] === "no") {
      await sql`select finance.cancel_draft(${m[2]}::uuid, ${user})`;
      await send(chat, "❌ Cancelado. No se registró ningún movimiento.");
      return;
    }
    const [{ r }] = await sql`select finance.confirm_draft(${m[2]}::uuid, ${user}) as r`;
    const ids = (r.transaction_ids ?? []) as number[];
    // Relectura independiente: solo se afirma "guardado" si las filas existen en la base
    const [{ n }] = await sql`select count(*)::int as n from finance.transactions where id = any(${ids}::bigint[])`;
    if (!r.verified || n !== ids.length) {
      await audit(user, "persist_mismatch", { draft: m[2], ids, n });
      await send(chat, "⚠️ No pude verificar que se guardó. Revisa con /ultimos antes de volver a enviarlo.");
      return;
    }
    if (r.already) { await send(chat, `Ya estaba guardado (#${ids.join(", #")}). No se duplicó.`); return; }
    if (!ids.length) {
      const extra = r.meta_id ? `\n${fmtGoal((await sql`select finance.goal_status(${Number(r.meta_id)}) as g`)[0].g)}` : "";
      await send(chat, `✅ <b>Guardado y verificado</b>${extra}`);
      return;
    }
    const accts = [...new Set((r.postings as Record<string, unknown>[]).map((p) => p.account as string))];
    const bals = await sql`select a.name, case when a.type='asset' then finance._bal(a.id) else -finance._bal(a.id) end as b
                             from finance.accounts a where a.code = any(${accts}) and a.is_money order by a.code`;
    await send(chat, `✅ <b>Guardado y verificado</b> ${ids.length ? "(#" + ids.join(", #") + ")" : ""}` +
      (bals.length ? "\n" + bals.map((b) => `${esc(b.name)}: ${clp(b.b)}`).join("\n") : "") +
      (ids.length ? "\nSi te equivocaste: /anular " + ids[ids.length - 1] : ""));
  } catch (e) {
    const ue = userError(e);
    await audit(user, "confirm_failed", { draft: m[2], error: ue ?? "interno" });
    await send(chat, `⛔ No se guardó nada: ${esc(ue ?? "error interno, intenta de nuevo")}`);
  }
}

// ---------------------------------------------------------------- comandos y lenguaje natural
const HELP = `<b>Saravia Finance</b> — escríbeme como hablas:
• "Desarmaduría: vendí un alternador en 120 lucas por transferencia"
• "Grúas: cobré 100 mil en efectivo por un viaje a Buin, gasté 20 mil en bencina y 5 en peajes"
• "Saqué 30 mil de la caja de la desarmaduría para mí"
• "Compré un Suzuki Ciaz para desarme en 1 palo por transferencia, calculo sacarle 7 millones"
• "¿Cuánto tengo disponible?" · "¿Cuánto vendí este mes?" · "Cuadra la caja"
• "¿En qué estoy gastando de más?"

<b>Primero</b> carga lo que ya tienes: "saldo inicial desarmaduría: 350 mil en caja y 1,2 palos en el banco" e "inventario inicial: Suzuki Ciaz, costó 1 palo, estimo sacarle 7 millones".

Comandos: /saldo /hoy /mes /cierre /lotes /gruas /ultimos /cuadre /anular N /deshacer
Metas y patrimonio: /metas /disponible /patrimonio /obligaciones /productos
Nada se guarda sin que toques ✅.`;

async function runQuery(chat: number, q: Record<string, any>) {
  const today = todayCL();
  const from = q.desde ?? monthStart(today), to = q.hasta ?? today;
  const ent = q.empresa ?? null;
  switch (q.consulta) {
    case "saldos": { const [{ r }] = await sql`select finance.balances(${ent}) as r`; return send(chat, fmtBalances(r)); }
    case "resumen": { const [{ r }] = await sql`select finance.period_summary(${ent}, ${from}::date, ${to}::date) as r`; return send(chat, fmtSummary(r)); }
    case "por_cobrar": { const [{ r }] = await sql`select finance.open_items('receivable') as r`; return send(chat, fmtOpen(r, "📥 Por cobrar")); }
    case "por_pagar": { const [{ r }] = await sql`select finance.open_items('payable') as r`; return send(chat, fmtOpen(r, "📤 Por pagar a proveedores")); }
    case "deudas": { const [{ r }] = await sql`select finance.open_items('debt') as r`; return send(chat, fmtOpen(r, "🏦 Deudas")); }
    case "lotes": { const [{ r }] = await sql`select finance.lots_report() as r`; return send(chat, fmtLots(r)); }
    case "servicios_grua": { const [{ r }] = await sql`select finance.jobs_report(${from}::date, ${to}::date) as r`; return send(chat, fmtJobs(r)); }
    case "ultimos": { const [{ r }] = await sql`select finance.recent(10) as r`; return send(chat, fmtRecent(r)); }
    case "caja": return send(chat, await fmtCash(ent ?? undefined));
    case "metas": { const [{ r }] = await sql`select finance.goals_report(${ent}) as r`; return send(chat, fmtGoals(r)); }
    case "obligaciones": { const [{ r }] = await sql`select finance.obligations_report(60) as r`; return send(chat, fmtObligations(r)); }
    case "patrimonio": { const [{ r }] = await sql`select finance.net_worth() as r`; return send(chat, fmtNetWorth(r)); }
    case "disponible": { const [{ r }] = await sql`select finance.available_for_goals(${ent}) as r`; return send(chat, fmtAvailable(r)); }
    case "productos": { const [{ r }] = await sql`select finance.holdings_report(${ent}) as r`; return send(chat, fmtHoldings(r)); }
  }
  return send(chat, "No entendí la consulta.");
}

async function reverse(user: number, chat: number, txId: number) {
  return proposeDraft(user, chat, "reverse", { transaction_id: txId }, (p: Record<string, any>) =>
    `<b>Anular movimiento #${txId}</b>\n${esc(TYPE_LABEL[p.transaction.op_type] ?? p.transaction.op_type)} · ${fmtDate(p.transaction.occurred_on)}\n“${esc(p.transaction.description)}”\n` +
    "Se creará un contra-asiento (el original queda en el historial).");
}

async function handleText(text: string, user: number, chat: number) {
  const t = text.trim();
  const today = todayCL();
  const cmd = t.startsWith("/") ? t.split(/\s+/)[0].split("@")[0].toLowerCase() : null;
  if (cmd) {
    const arg = t.split(/\s+/)[1];
    switch (cmd) {
      case "/start": case "/ayuda": case "/help": return send(chat, HELP);
      case "/saldo": return runQuery(chat, { consulta: "saldos" });
      case "/hoy": return runQuery(chat, { consulta: "resumen", desde: today, hasta: today });
      case "/mes": return runQuery(chat, { consulta: "resumen" });
      case "/lotes": return runQuery(chat, { consulta: "lotes" });
      case "/gruas": return runQuery(chat, { consulta: "servicios_grua" });
      case "/ultimos": return runQuery(chat, { consulta: "ultimos" });
      case "/cuadre": return runQuery(chat, { consulta: "caja" });
      case "/metas": return runQuery(chat, { consulta: "metas" });
      case "/patrimonio": return runQuery(chat, { consulta: "patrimonio" });
      case "/obligaciones": return runQuery(chat, { consulta: "obligaciones" });
      case "/disponible": return runQuery(chat, { consulta: "disponible" });
      case "/productos": return runQuery(chat, { consulta: "productos" });
      case "/cierre": return monthlyReport([chat], arg === "actual");
      case "/anular": {
        if (!/^\d+$/.test(arg ?? "")) return send(chat, "Uso: /anular 123 (el número sale en /ultimos)");
        return reverse(user, chat, Number(arg));
      }
      case "/deshacer": {
        const rows = await sql`select id from finance.transactions t where created_by = ${user} and reverses_id is null
                                 and not exists (select 1 from finance.transactions r where r.reverses_id = t.id) order by id desc limit 1`;
        if (!rows.length) return send(chat, "No hay movimientos para deshacer.");
        return reverse(user, chat, Number(rows[0].id));
      }
    }
    return send(chat, "Comando desconocido. /ayuda");
  }

  if (t.length > 1500) return send(chat, "Mensaje muy largo. Envíalo en partes.");
  const history = await sql`select role, content from finance.chat_log where telegram_user_id = ${user}
                              and at > now() - interval '2 hours' order by id desc limit 8`;
  const messages = [...history.reverse().map((h) => ({ role: h.role, content: h.content })), { role: "user", content: t }];
  // La API exige alternancia y que empiece por el usuario
  const merged: { role: string; content: string }[] = [];
  for (const m of messages) {
    if (merged.length && merged[merged.length - 1].role === m.role) merged[merged.length - 1].content += "\n" + m.content;
    else merged.push({ ...m });
  }
  while (merged.length && merged[0].role !== "user") merged.shift();
  await sql`insert into finance.chat_log(telegram_user_id, role, content) values (${user}, 'user', ${t})`;

  const r = await claude({ max_tokens: 1500, system: await interpreterPrompt(), tools: TOOLS, tool_choice: { type: "any" }, messages: merged });
  const call = (r.content ?? []).find((b: { type: string }) => b.type === "tool_use");
  if (!call) return send(chat, "No entendí. Prueba de nuevo o escribe /ayuda.");
  const input = call.input as Record<string, any>;
  await audit(user, "interpreted", { tool: call.name, input });
  const logReply = (s: string) => sql`insert into finance.chat_log(telegram_user_id, role, content) values (${user}, 'assistant', ${s.slice(0, 1500)})`;

  switch (call.name) {
    case "responder":
      await logReply(input.texto);
      return send(chat, String(input.texto ?? ""), { plain: true });
    case "registrar_operaciones": {
      const ops = (input.operaciones ?? []).map((o: Record<string, any>) => {
        const c = { ...o };
        for (const k of ["amount", "lot_id", "estimated_value", "interest"]) {
          if (typeof c[k] === "string" && /^\d+$/.test(c[k])) c[k] = Number(c[k]);
        }
        return c;
      });
      await logReply(`[Propuse registrar: ${JSON.stringify(ops)}]`);
      return proposeDraft(user, chat, "operations", { operations: ops }, fmtPreview);
    }
    case "consultar":
      await logReply(`[Consulta ${input.consulta}]`);
      return runQuery(chat, input);
    case "contar_caja": {
      const [{ c }] = await sql`select finance.record_cash_count(${user}, ${input.empresa}, ${input.cuenta}, ${input.monto_contado}) as c`;
      const diff = Number(c.difference);
      await logReply(`[Conteo ${c.account}: contado ${c.counted}, esperado ${c.expected}]`);
      let msg = `<b>🧮 ${esc(c.name)}</b>\nSistema: ${clp(c.expected)}\nContado: ${clp(c.counted)}\n`;
      if (diff === 0) return send(chat, msg + "✅ Cuadra exacto. Conteo registrado.");
      msg += `<b>Diferencia: ${diff > 0 ? "sobran" : "faltan"} ${clp(Math.abs(diff))}</b>\n\n` +
        "Antes de ajustar, revisa si falta registrar algún movimiento de hoy (/cuadre). Ajustar sin investigar esconde fugas.";
      const [{ d }] = await sql`select finance.create_draft(${user}, ${chat}, 'cash_adjust', ${sql.json({ cash_count_id: c.cash_count_id })}) as d`;
      return send(chat, msg, buttons([[["Registrar ajuste", `ok:${d.draft_id}`], ["Dejar pendiente", `no:${d.draft_id}`]]]));
    }
    case "meta": {
      const { accion, ...rest } = input;
      const kind = accion === "crear" ? "goal_create" : accion === "mover" ? "goal_move" : "goal_update";
      const payload = accion === "crear" ? rest : { ...rest, meta_id: input.meta_id };
      if (kind !== "goal_create" && !input.meta_id) return send(chat, "¿A qué meta? Revisa el número con /metas.");
      await logReply(`[Meta ${accion}: ${JSON.stringify(payload)}]`);
      return proposeDraft(user, chat, kind, payload, (pv) => fmtActionPreview(kind, pv, payload));
    }
    case "distribuir":
      await logReply(`[Distribuir: ${JSON.stringify(input)}]`);
      return proposeDraft(user, chat, "goal_alloc", input, (pv) => fmtActionPreview("goal_alloc", pv, input));
    case "obligacion": {
      const { accion, pago_medio, ...rest } = input;
      let kind = "obligation"; let payload: J = rest;
      if (accion === "estado") {
        kind = "obligation_status";
        if (!input.id) return send(chat, "¿Qué obligación? Revisa el número con /obligaciones.");
        payload = { id: input.id, estado: input.estado, monto_pagado: input.monto_pagado, monto_declarado: input.monto_declarado, comprobante: input.comprobante };
        if (input.estado === "pagado" && input.monto_pagado && pago_medio) {
          const [ob] = await sql`select entity, kind, name, period from finance.obligations where id = ${input.id}`;
          if (ob) payload.operations = [{ type: "gasto", entity: ob.entity, amount: input.monto_pagado, payment_method: pago_medio,
            category: ["impuesto", "declaracion", "patente"].includes(ob.kind) ? "impuestos" : ob.kind === "arriendo" ? (ob.entity === "PER" ? "hogar" : "arriendo") : "otros",
            description: `${ob.name}${ob.period ? " " + ob.period : ""}` }];
        }
        payload = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined));
      } else if (accion === "actualizar" && !input.id) return send(chat, "¿Qué obligación? Revisa el número con /obligaciones.");
      await logReply(`[Obligación ${accion}: ${JSON.stringify(payload)}]`);
      return proposeDraft(user, chat, kind, payload, (pv) => fmtActionPreview(kind, pv, payload));
    }
    case "bien": case "producto": {
      const { accion: _a, ...payload } = input;
      const kind = call.name === "bien" ? "balance_item" : "holding";
      await logReply(`[${call.name}: ${JSON.stringify(payload)}]`);
      return proposeDraft(user, chat, kind, payload, (pv) => fmtActionPreview(kind, pv, payload));
    }
    case "configurar": {
      const payload = { clave: "capital_trabajo_min", empresa: input.empresa, monto: input.capital_trabajo_minimo };
      return proposeDraft(user, chat, "setting", payload, (pv) => fmtActionPreview("setting", pv, payload));
    }
    case "estimar_lote":
      await logReply(`[Estimar lote ${input.lot_id}]`);
      return proposeDraft(user, chat, "lot_update", { lot_id: input.lot_id, estimated_value: input.valor_estimado },
        () => `<b>Actualizar lote #${Number(input.lot_id)}</b>\nValor estimado de repuestos: ${clp(input.valor_estimado)}\nAfecta el costo de las ventas futuras de ese lote (no las pasadas).`);
    case "anular":
      return reverse(user, chat, Number(input.transaction_id));
    case "asesor": {
      const from = input.desde ?? monthStart(today), to = input.hasta ?? today;
      const answer = await advise(String(input.pregunta ?? t), from, to);
      await logReply(answer);
      return send(chat, answer || "No tengo una respuesta útil con los datos actuales.", { plain: true });
    }
  }
  return send(chat, "No entendí. /ayuda");
}

// ---------------------------------------------------------------- cierre mensual
async function monthlyReport(chats: number[], currentMonth = false) {
  const today = todayCL();
  let from: string, to: string;
  if (currentMonth) { from = monthStart(today); to = today; }
  else {
    const d = new Date(monthStart(today) + "T12:00:00Z"); d.setUTCDate(0);
    to = d.toISOString().slice(0, 10); from = monthStart(to);
  }
  const [{ s }] = await sql`select finance.period_summary(null, ${from}::date, ${to}::date) as s`;
  const [{ snap }] = await sql`select finance.advisor_snapshot(${from}::date, ${to}::date) as snap`;
  if (!currentMonth) await sql`select finance.snapshot_networth()`;
  const [{ goals }] = await sql`select finance.goals_report(null) as goals`;
  const [{ nw }] = await sql`select finance.net_worth() as nw`;
  const reinv = snap.reinversion;
  const header = `<b>🗓️ Cierre ${currentMonth ? "parcial del mes" : "mensual"}</b>\n` + fmtSummary(s) +
    `\n\n<b>Reinversión</b>: compras de vehículos/mercadería ${clp(reinv.compras_inventario)} · herramientas y mantención ${clp(reinv.herramientas_y_mantencion)}` +
    (snap.gruas.cantidad_servicios ? `\n<b>Grúas</b>: ${snap.gruas.cantidad_servicios} servicio(s) con referencia` : "");
  let advice = "";
  try {
    advice = await advise(`Haz el cierre ${currentMonth ? "parcial del mes en curso" : "del mes"}: qué estuvo bien, qué estuvo mal, en qué se fue la plata, gastos evitables, retiros vs resultado, reinversión, grúas y acciones para el próximo mes.`, from, to);
  } catch (e) { advice = "(No pude generar el análisis del asesor: " + (userError(e) ?? "error") + ")"; }
  for (const c of chats) {
    await send(c, header);
    await send(c, fmtGoals(goals));
    await send(c, fmtNetWorth(nw));
    if (advice) await send(c, "🧠 Asesor:\n" + advice, { plain: true });
  }
  await audit(null, "monthly_report", { from, to, chats: chats.length });
}

// ---------------------------------------------------------------- endpoints
async function settingEquals(key: string, provided: string | null) {
  const rows = await sql`select value from finance.settings where key = ${key}`;
  return rows.length > 0 && safeEqual(provided ?? "", rows[0].value);
}

async function handleUpdate(update: Record<string, any>) {
  const id = Number(update.update_id);
  if (!Number.isFinite(id)) return;
  const fresh = await sql`insert into finance.processed_updates(update_id) values (${id}) on conflict do nothing returning update_id`;
  if (!fresh.length) return; // reintento de Telegram: ya procesado
  const msg = update.message ?? update.edited_message;
  const cq = update.callback_query;
  const from = (cq?.from ?? msg?.from) as Record<string, any> | undefined;
  const chat = (cq?.message?.chat?.id ?? msg?.chat?.id) as number | undefined;
  if (!from || !chat) return;
  const user = Number(from.id);
  const ok = await sql`select 1 from finance.authorized_users where telegram_user_id = ${user}`;
  if (!ok.length) { await audit(user, "unauthorized", { username: from.username ?? null, chat }); return; } // silencio total
  if ((cq?.message?.chat?.type ?? msg?.chat?.type) !== "private") return; // solo chat privado

  try {
    if (cq) return await handleCallback(cq, user);
    if (update.edited_message) return await send(chat, "Los mensajes editados no se procesan. Envía uno nuevo.");
    if (typeof msg.text !== "string") return await send(chat, "Por ahora solo entiendo texto.");
    await handleText(msg.text, user, chat);
  } catch (e) {
    const ue = userError(e);
    await audit(user, "error", { error: ue ?? String((e as Error)?.message ?? e).slice(0, 300) });
    await send(chat, `⛔ No registré nada: ${esc(ue ?? "error interno. Intenta de nuevo en un momento.")}`);
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const action = url.searchParams.get("action");
  if (req.method !== "POST") return new Response("Not found", { status: 404 });

  if (action === "register") {
    if (!(await settingEquals("setup_token", req.headers.get("x-setup-token")))) return new Response("Forbidden", { status: 403 });
    if (!BOT_TOKEN) return Response.json({ ok: false, error: "FINANCE_TELEGRAM_BOT_TOKEN no configurado" }, { status: 503 });
    const me = await tg("getMe", {});
    const r = await tg("setWebhook", { url: FN_URL, secret_token: await webhookSecret(), allowed_updates: ["message", "edited_message", "callback_query"], drop_pending_updates: true, max_connections: 5 });
    await tg("setMyCommands", { commands: [
      ["saldo", "Saldos disponibles"], ["hoy", "Resumen de hoy"], ["mes", "Resumen del mes"], ["cierre", "Cierre del mes anterior + asesor"],
      ["cuadre", "Cuadrar caja"], ["lotes", "Vehículos en desarme"], ["gruas", "Servicios de grúa"], ["ultimos", "Últimos movimientos"],
      ["metas", "Metas y fondo de emergencia"], ["disponible", "Plata disponible para metas"], ["patrimonio", "Patrimonio neto"],
      ["obligaciones", "Impuestos y vencimientos"], ["productos", "Dónde está tu plata"],
      ["deshacer", "Anular el último movimiento"], ["ayuda", "Cómo usar el bot"]].map(([command, description]) => ({ command, description })) });
    // Token de un solo uso: se rota después de usarlo
    await sql`update finance.settings set value = encode(extensions.gen_random_bytes(32),'hex'), updated_at = now() where key = 'setup_token'`;
    await audit(null, "webhook_registered", { ok: r.ok, bot: me?.result?.username });
    return Response.json({ ok: !!r.ok, bot: me?.result?.username ?? null, description: r.description ?? null });
  }

  if (action === "daily" || action === "weekly") {
    if (!(await settingEquals("cron_key", req.headers.get("x-cron-key")))) return new Response("Forbidden", { status: 403 });
    if (!BOT_TOKEN) return new Response("Not configured", { status: 503 });
    const users = (await sql`select telegram_user_id from finance.authorized_users`).map((u) => Number(u.telegram_user_id));
    const msgs: string[] = [];
    const due = (await sql`select finance.obligations_report(3) as r`)[0].r as J[];
    if (due.length) msgs.push("⏰ <b>Vencimientos próximos</b>\n" + fmtObligations(due).split("\n").slice(1).join("\n"));
    const mats = await sql`select name, maturity_date from finance.holdings where active and maturity_date between finance._today() and finance._today() + 7`;
    if (mats.length) msgs.push("🏛️ <b>Productos que vencen esta semana</b>\n" + mats.map((m) => `• ${esc(m.name)}: ${fmtDate(m.maturity_date)}`).join("\n"));
    if (action === "weekly") {
      const [{ goals }] = await sql`select finance.goals_report(null) as goals`;
      const em = (goals as J[]).filter((g) => g.categoria === "emergencia");
      msgs.push("🛟 <b>Resumen semanal del fondo de emergencia</b>\n" + (em.length ? em.map((g) => fmtGoal(g)).join("\n\n") : "Aún no creas tu fondo de emergencia. Es la primera meta."));
      const late = (goals as J[]).filter((g) => g.categoria !== "emergencia" && (g.alertas ?? []).length);
      if (late.length) msgs.push("🎯 <b>Metas con alertas</b>\n" + late.map((g) => `• ${esc(g.nombre)}: ${esc(nums(g.alertas[0]))}`).join("\n"));
      const stale = ((await sql`select finance.holdings_report(null) as r`)[0].r as J[]).filter((h) => h.tasa_desactualizada || h.saldo_desactualizado);
      if (stale.length) msgs.push("🔄 <b>Actualiza estos productos</b> (tasa o saldo con más de 30 días)\n" + stale.map((h) => `• #${h.id} ${esc(h.name)}`).join("\n"));
    } else {
      const [{ goals }] = await sql`select finance.goals_report(null) as goals`;
      for (const g of (goals as J[]).filter((g) => g.categoria === "emergencia")) {
        if (g.minimo_inmediato != null && Number(g.liquidez_inmediata) < Number(g.minimo_inmediato))
          msgs.push(`🚨 <b>${esc(g.nombre)}</b>: liquidez inmediata ${clp(g.liquidez_inmediata)} bajo el mínimo ${clp(g.minimo_inmediato)}.`);
      }
    }
    for (const c of users) for (const m of msgs) await send(c, m);
    await audit(null, `${action}_report`, { messages: msgs.length });
    return Response.json({ ok: true, messages: msgs.length });
  }

  if (action === "monthly") {
    if (!(await settingEquals("cron_key", req.headers.get("x-cron-key")))) return new Response("Forbidden", { status: 403 });
    if (!BOT_TOKEN) return new Response("Not configured", { status: 503 });
    const users = await sql`select telegram_user_id from finance.authorized_users`;
    await monthlyReport(users.map((u) => Number(u.telegram_user_id)));
    return Response.json({ ok: true });
  }

  // Webhook de Telegram
  if (!BOT_TOKEN) return new Response("Not configured", { status: 503 });
  if (!safeEqual(req.headers.get("x-telegram-bot-api-secret-token") ?? "", await webhookSecret())) {
    return new Response("Forbidden", { status: 403 });
  }
  let update: Record<string, any>;
  try { update = await req.json(); } catch { return new Response("ok"); }
  try { await handleUpdate(update); } catch (e) { console.error("update failed", userError(e) ?? (e as Error)?.name); }
  return new Response("ok"); // siempre 200 para que Telegram no reintente en bucle (la dedup cubre los reintentos)
});
