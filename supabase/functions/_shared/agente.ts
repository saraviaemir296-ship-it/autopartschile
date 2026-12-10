// Librería común del "equipo IA" (fase 2.0). La usan todas las edge functions de agentes.
// Reglas que impone por diseño:
//  - Cada corrida queda en agente_tareas (entrada, salida, modelo, tokens, duración, error).
//  - Nada que salga hacia un cliente/canal se ejecuta aquí: se registra como PROPUESTA
//    (requiere_aprobacion = true) y la ejecuta crm-outbox-worker solo cuando Emir aprueba.
//  - Español de Chile; nunca inventar precio, stock ni compatibilidad: eso lo valida el
//    llamador leyendo v_repuestos; la IA solo redacta sobre datos que se le pasan.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

export type Agente =
  | "recepcionista" | "cotizador" | "seguimiento" | "red_desarmadurias"
  | "catalogador" | "disenador" | "publicador" | "ingreso_vehiculo"
  | "radar" | "despacho" | "cierre_dia" | "auditor" | "cotizador_grua" | "sistema"
  | "recuperador_pagos" | "finanzas" | "precio_mercado" | "marketing_ads" | "redes_sociales" | "seo_geo" | "mercadolibre" | "importaciones" | "estratega" | "dropi" | "grupos_facebook" | "cerrador" | "recortador";

export const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
export const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
export const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
export const MODELO_RAPIDO = Deno.env.get("MODELO_RAPIDO") ?? "claude-haiku-5-5";
export const MODELO_REDACTOR = Deno.env.get("MODELO_REDACTOR") ?? "claude-sonnet-5-5";

export const NEGOCIO = {
  nombre: "Desarmaduría Saravia / AutopartsChile",
  direccion: "Av. Lo Blanco 1072, La Pintana, Santiago",
  patio: "Guacolda 2050, La Pintana",
  whatsapp: "+56 9 5381 7335",
  whatsappLink: "https://wa.me/56953817335",
  web: "https://desarmaduriasaravia.cl",
  horario: "Lun–Vie 10:00–18:00, Sáb 10:00–15:30",
  // Política vigente (publicar-repuestos-marketplace, 12-nov-2026). Si Emir la cambia, se cambia aquí.
  // 09-dic: el texto de piezas eléctricas/electrónicas NO lleva la palabra "garantía" (regla de Emir): al cliente
  // se le dice que se prueba antes de la entrega y se le envía video. Quien arme una frase con estos textos debe
  // rotularla "Condición de venta: ...", nunca "Garantía: ...".
  garantiaMecanica: "garantía de funcionamiento 7 días",
  garantiaElectrica: "se prueba antes de la entrega y se le envía video (pieza eléctrica/electrónica)",
};

export const db: SupabaseClient = createClient(SB_URL, SERVICE_KEY, { auth: { persistSession: false } });

export const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json; charset=utf-8" } });

/** Quién puede invocar un agente: service role, pg_cron con nonce de un solo uso (agente_lanzar) o Emir (admin). */
export async function autorizar(req: Request, agente: Agente): Promise<boolean> {
  const auth = req.headers.get("authorization") ?? "";
  const tk = auth.replace(/^Bearer\s+/i, "");
  if (!tk) return false;
  if (tk === SERVICE_KEY) return true;
  const nonce = req.headers.get("x-agente-nonce");
  if (nonce) {
    const { data, error } = await db.rpc("agente_nonce_consumir", { p_nonce: nonce, p_agente: agente });
    return !error && data === true;
  }
  const anon = createClient(SB_URL, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    global: { headers: { Authorization: `Bearer ${tk}` } }, auth: { persistSession: false },
  });
  const { data, error } = await anon.rpc("is_admin");
  return !error && data === true;
}

// Piezas eléctricas/electrónicas por nombre (regla de Emir: nunca la palabra "garantía"; se prueban antes de la entrega
// y se envía video). LISTA ÚNICA: la misma cadena está en supabase/migrations/20261209_cerrador_top5_sin_repetir.sql
// (cerrador_mensaje). La prueba supabase/functions/_tests/seguimiento_reglas_test.mjs falla si se separan.
// Solo sintaxis común a JS y a las expresiones de Postgres: alternativas, (?:...) y clases [oó]; sin \b ni lookarounds.
export const ELECTRICAS_RE = "el[eé]ctric|electr[oó]nic|[oó]ptico|foco|faro|neblinero|intermitente|fusible|m[oó]dulo|bcm|ecu|computador|airbag|radio|pantalla|tablero|switch|rel[eé]|sensor|alternador|motor de partida|motor de arranque|bobina|alzavidrio|bomba de (?:bencina|combustible)|electroventilador|ventilador|inyector|cuerpo de aceleraci[oó]n|ramal|arn[eé]s|inmovilizador|telecomando|comando|bocina|parlante|antena|clockspring|cinta de volante|climatizador|blower|actuador|compresor|aire acondicionado|limpiaparabrisas|panel de instrumentos|cuadro de instrumentos|veloc[ií]metro|sin[oó]ptico|cierre centralizado|chapa de contacto|fluj[oó]metro";
const ELECTRICA = new RegExp(`(?:${ELECTRICAS_RE})|abs\\b`, "i");

/** ¿Pieza eléctrica/electrónica? Mira el nombre y la categoría juntos (p. ej. categoría "Eléctrico y electrónica" u
 *  "Ópticos y focos"). En la duda, es eléctrica: así nunca se le escribe "garantía". */
export function esElectrica(nombre: string, categoria?: string | null): boolean {
  return ELECTRICA.test(`${nombre ?? ""} ${categoria ?? ""}`);
}

export function garantiaPara(nombre: string, categoria?: string | null): string {
  return esElectrica(nombre, categoria) ? NEGOCIO.garantiaElectrica : NEGOCIO.garantiaMecanica;
}

export const clp = (n: number | string | null | undefined) =>
  n == null ? "" : "$" + Math.round(Number(n)).toLocaleString("es-CL");

/** Enlace para que Emir envíe el mensaje con un toque desde el celular (no requiere API de WhatsApp). */
export function waLink(telefono: string | null | undefined, texto: string): string | null {
  if (!telefono) return null;
  const digits = telefono.replace(/\D/g, "");
  const num = digits.startsWith("56") ? digits : digits.length === 9 ? "56" + digits : digits.length === 8 ? "569" + digits : digits;
  return `https://wa.me/${num}?text=${encodeURIComponent(texto)}`;
}

export async function enHorario(ts = new Date()): Promise<boolean> {
  const { data, error } = await db.rpc("crm_in_business_hours", { p_ts: ts.toISOString() });
  if (error) {
    // Respaldo local si la función no está disponible.
    const scl = new Date(ts.toLocaleString("en-US", { timeZone: "America/Santiago" }));
    const d = scl.getDay(), m = scl.getHours() * 60 + scl.getMinutes();
    if (d === 0) return false;
    if (d === 6) return m >= 600 && m <= 930;
    return m >= 600 && m <= 1080;
  }
  return data === true;
}

// ---------------------------------------------------------------- agente_tareas
export interface TareaCtx { id: number; agente: Agente; accion: string; t0: number; }

export async function iniciarTarea(agente: Agente, accion: string, entidad?: { tipo: string; id: string | number }, entrada: unknown = {}): Promise<TareaCtx> {
  const { data, error } = await db.from("agente_tareas").insert({
    agente, accion, entidad_tipo: entidad?.tipo ?? null, entidad_id: entidad ? String(entidad.id) : null,
    entrada, resultado: "ok",
  }).select("id").single();
  if (error) throw new Error("agente_tareas insert: " + error.message);
  return { id: data.id, agente, accion, t0: Date.now() };
}

export async function cerrarTarea(t: TareaCtx, salida: unknown, uso?: { modelo?: string; tokens?: number }, resultado: "ok" | "omitida" = "ok") {
  await db.from("agente_tareas").update({
    salida, resultado, duracion_ms: Date.now() - t.t0, modelo: uso?.modelo ?? null, tokens: uso?.tokens ?? null,
  }).eq("id", t.id);
}

export async function fallarTarea(t: TareaCtx, err: unknown, salida: unknown = {}) {
  const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`[${t.agente}/${t.accion}]`, msg);
  await db.from("agente_tareas").update({
    resultado: "error", error: msg.slice(0, 2000), salida, duracion_ms: Date.now() - t.t0,
  }).eq("id", t.id);
}

/** Deja una acción esperando el sí de Emir. `propuesta` es lo que él lee en el celular. */
export async function proponer(p: {
  agente: Agente; accion: string; entidad?: { tipo: string; id: string | number };
  propuesta: string; entrada?: unknown; salida?: unknown; modelo?: string; tokens?: number; duracion_ms?: number;
}): Promise<number> {
  const { data, error } = await db.from("agente_tareas").insert({
    agente: p.agente, accion: p.accion,
    entidad_tipo: p.entidad?.tipo ?? null, entidad_id: p.entidad ? String(p.entidad.id) : null,
    entrada: p.entrada ?? {}, salida: p.salida ?? {}, propuesta: p.propuesta,
    requiere_aprobacion: true, estado_aprobacion: "pendiente",
    modelo: p.modelo ?? null, tokens: p.tokens ?? null, duracion_ms: p.duracion_ms ?? null,
  }).select("id").single();
  if (error) throw new Error("proponer: " + error.message);
  return data.id;
}

/** ¿Ya hay una propuesta pendiente para esta entidad y acción? Evita duplicar en cada corrida. */
export async function hayPropuestaPendiente(agente: Agente, accion: string, entidadTipo: string, entidadId: string | number): Promise<boolean> {
  const { count } = await db.from("agente_tareas").select("id", { count: "exact", head: true })
    .eq("agente", agente).eq("accion", accion).eq("entidad_tipo", entidadTipo).eq("entidad_id", String(entidadId))
    .eq("estado_aprobacion", "pendiente");
  return (count ?? 0) > 0;
}

// ---------------------------------------------------------------- Medidor y freno de gasto de IA
// Tabla agente_uso_ia + funciones agente_uso_registrar / agente_uso_hoy (migración 20261209_agente_uso_ia.sql).
// ORDEN OBLIGATORIO: aplicar esa migración ANTES de desplegar cualquier función con esta librería.
// El freno FALLA CERRADO (revisión 09-12): si agente_uso_hoy no responde (migración sin aplicar, permisos, error
// transitorio) se usa de respaldo la suma de tokens de hoy en las filas de corrida de agente_tareas; si tampoco se
// puede leer, NO se llama a la IA (TopeIAError con motivo "sin_medidor") y el agente sigue por plantilla.
// Alcance: mide las llamadas que pasan por claudeJSON de las funciones desplegadas con ESTA versión del archivo, más
// radar-oportunidades, que consulta y registra el medidor por su cuenta. Una función desplegada con una copia anterior
// de agente.ts (hoy: catalogador-vision y estratega, hasta que se redespliegen) no lo consulta ni lo alimenta.
export const TOPE_TOKENS_DIA = (() => {
  const n = Number(Deno.env.get("TOPE_TOKENS_DIA"));
  return Number.isFinite(n) && n > 0 ? n : 600_000;
})();

/** Se lanza ANTES de llamar a la API cuando el día (hora de Chile) ya gastó el tope de tokens, o cuando no se pudo
 *  leer cuánto se gastó (motivo "sin_medidor": el freno falla cerrado). */
export class TopeIAError extends Error {
  usados: number | null; tope: number; motivo: "tope" | "sin_medidor";
  constructor(usados: number | null, tope: number, motivo: "tope" | "sin_medidor" = "tope") {
    super(motivo === "sin_medidor"
      ? "Freno de IA: no se pudo leer el gasto de hoy (ni el medidor ni el respaldo en agente_tareas); no se llama a la IA"
      : `Tope diario de IA alcanzado: ${usados} de ${tope} tokens`);
    this.name = "TopeIAError"; this.usados = usados; this.tope = tope; this.motivo = motivo;
  }
}
/** ¿El error es el freno de gasto diario? El llamador puede seguir por plantilla en vez de fallar. */
export function esTopeIA(e: unknown): boolean {
  return e instanceof TopeIAError || (e instanceof Error && e.name === "TopeIAError");
}

/** Inicio del día de hoy en Chile (00:00 America/Santiago), en ISO UTC. */
export function inicioDiaChile(ahora = new Date()): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(ahora).map((x) => [x.type, x.value]));
  const localComoUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const desfase = localComoUTC - Math.floor(ahora.getTime() / 1000) * 1000; // hora de Chile − UTC
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day) - desfase).toISOString();
}

/** Estado del medidor en este proceso. Se guarda el peor visto desde reiniciarEstadoMedidor(). */
export type EstadoMedidor = "no_consultado" | "ok" | "respaldo_agente_tareas" | "sin_medidor";
const GRAVEDAD: Record<EstadoMedidor, number> = { no_consultado: 0, ok: 1, respaldo_agente_tareas: 2, sin_medidor: 3 };
let estadoMedidor: EstadoMedidor = "no_consultado";
const anotarEstado = (e: EstadoMedidor) => { if (GRAVEDAD[e] > GRAVEDAD[estadoMedidor]) estadoMedidor = e; };
export const estadoMedidorIA = (): EstadoMedidor => estadoMedidor;
export const reiniciarEstadoMedidor = () => { estadoMedidor = "no_consultado"; };

// Tokens gastados por este proceso hoy: los que el medidor no alcanzó a anotar y el total (para el respaldo).
const local = { dia: "", gastados: 0, sinRegistrar: 0 };
const localHoy = () => { const d = inicioDiaChile(); if (local.dia !== d) { local.dia = d; local.gastados = 0; local.sinRegistrar = 0; } return local; };

/** Tokens de IA gastados hoy según el medidor (entrada + salida + caché). null si no se pudo leer. */
export async function usoIAHoy(): Promise<number | null> {
  try {
    const { data, error } = await db.rpc("agente_uso_hoy");
    if (error || data == null) return null;
    const n = Number(data);
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch { return null; }
}

/** Respaldo: suma de `tokens` de las filas de corrida de hoy en agente_tareas (requiere_aprobacion = false).
 *  Cuenta de más (una corrida y sus diagnósticos pueden repetir tokens): sirve para frenar, no para facturar.
 *  null si no se puede leer. */
export async function usoIAHoyRespaldo(): Promise<number | null> {
  try {
    const desde = inicioDiaChile();
    let total = 0;
    for (let p = 0; p < 10; p++) {
      const { data, error } = await db.from("agente_tareas").select("tokens")
        .eq("requiere_aprobacion", false).gt("tokens", 0).gte("created_at", desde)
        .order("id", { ascending: true }).range(p * 1000, p * 1000 + 999);
      if (error || !Array.isArray(data)) return null;
      for (const f of data) total += nTok((f as { tokens?: unknown })?.tokens);
      if (data.length < 1000) break;
    }
    return total;
  } catch { return null; }
}

/** Tokens gastados hoy para decidir el freno. null = no se pudo saber (el llamador NO debe llamar a la IA). */
export async function tokensUsadosHoy(): Promise<number | null> {
  const l = localHoy();
  const medidor = await usoIAHoy();
  if (medidor != null) { anotarEstado("ok"); return medidor + l.sinRegistrar; }
  const respaldo = await usoIAHoyRespaldo();
  if (respaldo != null) { anotarEstado("respaldo_agente_tareas"); return respaldo + l.gastados; }
  anotarEstado("sin_medidor");
  return null;
}

export interface UsoIntento { modelo: string; entrada: number; salida: number; cache_lectura: number; cache_escritura: number; }
const nTok = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };
const leerUsage = (u: Record<string, unknown> | null | undefined) => ({
  entrada: nTok(u?.input_tokens), salida: nTok(u?.output_tokens),
  cache_lectura: nTok(u?.cache_read_input_tokens), cache_escritura: nTok(u?.cache_creation_input_tokens),
});
export const totalTokens = (u: { entrada: number; salida: number; cache_lectura: number; cache_escritura: number }) =>
  u.entrada + u.salida + u.cache_lectura + u.cache_escritura;

/** Uso real de una respuesta de /v1/messages, por intento. `input_tokens` es solo lo NO cacheado: el total del
 *  prompt es input + cache_read + cache_creation. Si hubo reintento en otro modelo (fallback), `usage.iterations`
 *  trae un renglón por intento y el `usage` de arriba cubre solo el intento que respondió. */
// deno-lint-ignore no-explicit-any
export function usoDeRespuesta(body: any, modeloPedido: string): UsoIntento[] {
  const servido = typeof body?.model === "string" && body.model ? body.model : modeloPedido;
  const arriba: UsoIntento = { modelo: servido, ...leerUsage(body?.usage) };
  const its: unknown[] = Array.isArray(body?.usage?.iterations) ? body.usage.iterations : [];
  // deno-lint-ignore no-explicit-any
  const porIntento: UsoIntento[] = its.map((it: any) => ({
    modelo: typeof it?.model === "string" && it.model ? it.model : it?.type === "fallback_message" ? servido : modeloPedido,
    ...leerUsage(it),
  })).filter((x) => totalTokens(x) > 0);
  const sumaIntentos = porIntento.reduce((s, x) => s + totalTokens(x), 0);
  const lista = porIntento.length && sumaIntentos >= totalTokens(arriba) ? porIntento : [arriba];
  // El modelo rápido cobra otra tarifa cuando el prompt pasa de 100 mil tokens: se anota aparte para estimar bien.
  return lista.map((x) => /^claude-haiku-5-5/.test(x.modelo) && x.entrada + x.cache_lectura + x.cache_escritura > 100_000
    ? { ...x, modelo: x.modelo + ":mas100k" } : x);
}

/** Suma el uso al medidor del día. Nunca bota la corrida: si falla, deja aviso en el log y devuelve los tokens que
 *  no quedaron anotados (el freno de este proceso los suma igual). */
async function registrarUsoIA(agente: string, intentos: UsoIntento[]): Promise<number> {
  let sinRegistrar = 0;
  for (const u of intentos) {
    if (totalTokens(u) <= 0) continue;
    try {
      const { error } = await db.rpc("agente_uso_registrar", {
        p_agente: agente, p_modelo: u.modelo, p_entrada: u.entrada, p_salida: u.salida,
        p_cache_lectura: u.cache_lectura, p_cache_escritura: u.cache_escritura,
      });
      if (error) { sinRegistrar += totalTokens(u); console.warn("[uso_ia] no se registró el uso:", error.message); }
    } catch (e) { sinRegistrar += totalTokens(u); console.warn("[uso_ia] no se registró el uso:", e instanceof Error ? e.message : String(e)); }
  }
  return sinRegistrar;
}

// ---------------------------------------------------------------- Claude
/** `tokens` = entrada + salida + caché leída + caché escrita, de todos los intentos (lo que mide el tope diario). */
export interface ClaudeUso {
  modelo: string; tokens: number;
  entrada?: number; salida?: number; cache_lectura?: number; cache_escritura?: number;
  /** Modelo que respondió de verdad (distinto de `modelo` solo si la API reintentó en otro). */
  modelo_servido?: string;
}

/** Conocimiento del negocio que viene de las skills de Emir (tabla conocimiento_agentes). Se cachea por corrida. */
const conocimientoCache = new Map<string, string>();
export async function conocimiento(agente: Agente): Promise<string> {
  if (conocimientoCache.has(agente)) return conocimientoCache.get(agente)!;
  const { data, error } = await db.rpc("conocimiento_para", { p_agente: agente });
  const txt = !error && typeof data === "string" ? data : "";
  conocimientoCache.set(agente, txt); return txt;
}

/** Pide a Claude un JSON y lo valida. Lanza error si la API falla o la respuesta no es JSON;
 *  lanza TopeIAError (ver esTopeIA) sin llamar a la API si el día ya gastó TOPE_TOKENS_DIA o si no se pudo leer
 *  cuánto se gastó (el freno falla cerrado). */
export async function claudeJSON<T>(opts: {
  system: string; user: string; modelo?: string; maxTokens?: number; imagenesUrl?: string[]; agente?: Agente;
  esfuerzo?: "low" | "medium" | "high";
  /** Corta la llamada si la API no responde en este plazo (ms). Sin valor, espera lo que tarde. */
  timeoutMs?: number;
}): Promise<{ data: T; uso: ClaudeUso }> {
  if (!ANTHROPIC_KEY) throw new Error("ANTHROPIC_API_KEY no configurada");
  const usadosHoy = await tokensUsadosHoy();
  if (usadosHoy == null) throw new TopeIAError(null, TOPE_TOKENS_DIA, "sin_medidor");
  if (usadosHoy >= TOPE_TOKENS_DIA) throw new TopeIAError(usadosHoy, TOPE_TOKENS_DIA);
  const modelo = opts.modelo ?? MODELO_RAPIDO;
  const saber = opts.agente ? await conocimiento(opts.agente) : "";
  // Bloque de sistema: todo lo estable (conocimiento del negocio primero, después las reglas del agente y el formato).
  // Nada que cambie por llamada va aquí: fechas, nombres y datos del caso van en el mensaje de usuario, para que
  // el prefijo sea idéntico byte a byte entre llamadas y la caché lo lea en vez de volver a cobrarlo entero.
  const sistema = (saber ? `CONOCIMIENTO DEL NEGOCIO (manda sobre cualquier suposición tuya):\n${saber}\n\n---\n${opts.system}` : opts.system)
    + "\nResponde SOLO con un objeto JSON válido, sin markdown ni texto adicional.";
  const content: unknown[] = [];
  for (const url of opts.imagenesUrl ?? []) content.push({ type: "image", source: { type: "url", url } });
  content.push({ type: "text", text: opts.user });
  const headers: Record<string, string> = { "content-type": "application/json", "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01" };
  const payload: Record<string, unknown> = {
    model: modelo,
    // El razonamiento interno del modelo cuenta dentro de max_tokens: se deja margen para que no corte el JSON.
    max_tokens: (opts.maxTokens ?? 1200) + 2000,
    // cache_control en el último bloque de sistema: caché de 5 minutos. La primera llamada de una corrida la escribe
    // (1,25x) y las siguientes la leen a una fracción del precio. Si el bloque es más corto que el mínimo del modelo,
    // la API simplemente no cachea (sin error).
    system: [{ type: "text", text: sistema, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content }],
  };
  // Tareas cortas (clasificar, extraer, redactar un mensaje): esfuerzo bajo salvo que el agente pida más. Los modelos antiguos no aceptan el parámetro.
  if (!/claude-(3|haiku-4|sonnet-4-5|opus-4-5|opus-4-1|opus-4-0|sonnet-4-0)/.test(modelo)) payload.output_config = { effort: opts.esfuerzo ?? "low" };
  // Si el modelo declina por seguridad, la API reintenta sola con otro modelo (solo modelos que lo permiten).
  if (/^claude-(sonnet-5-5|opus-5|fable-5)/.test(modelo)) {
    headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
    payload.fallbacks = "default";
  }
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers, body: JSON.stringify(payload),
    ...(opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}),
  });
  if (!r.ok) throw new Error(`Anthropic HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const body = await r.json();
  // El uso se anota apenas llega la respuesta: un rechazo o un JSON cortado también gastaron tokens.
  const intentos = usoDeRespuesta(body, modelo);
  const suma = intentos.reduce((a, x) => ({
    entrada: a.entrada + x.entrada, salida: a.salida + x.salida,
    cache_lectura: a.cache_lectura + x.cache_lectura, cache_escritura: a.cache_escritura + x.cache_escritura,
  }), { entrada: 0, salida: 0, cache_lectura: 0, cache_escritura: 0 });
  const l = localHoy();
  l.gastados += totalTokens(suma);
  l.sinRegistrar += await registrarUsoIA(opts.agente ?? "sistema", intentos);
  const uso: ClaudeUso = {
    modelo, tokens: totalTokens(suma), ...suma,
    modelo_servido: typeof body?.model === "string" && body.model ? body.model : modelo,
  };
  if (body?.stop_reason === "refusal") throw new Error(`Claude declinó la tarea (${body?.stop_details?.category ?? "sin categoría"})`);
  // La respuesta puede empezar con bloques de razonamiento: se leen solo los bloques de texto.
  const text: string = (Array.isArray(body?.content) ? body.content : [])
    .filter((b: { type?: string }) => b?.type === "text").map((b: { text?: string }) => b.text ?? "").join("");
  let clean = text.replace(/```json|```/g, "").trim();
  const ini = clean.indexOf("{"), fin = clean.lastIndexOf("}");
  if (ini >= 0 && fin > ini) clean = clean.slice(ini, fin + 1);
  let data: T;
  try { data = JSON.parse(clean) as T; } catch {
    const motivo = body?.stop_reason === "max_tokens" ? " (se cortó por largo)" : "";
    throw new Error("Claude no devolvió JSON" + motivo + ": " + clean.slice(0, 200));
  }
  return { data, uso };
}
