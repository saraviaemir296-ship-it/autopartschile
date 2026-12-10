import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TELEGRAM_BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const TELEGRAM_CHAT_ID = Deno.env.get("TELEGRAM_CHAT_ID")!;
const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;

const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

// Compra para desarme: sin restricción de marca, deuda, papeles o siniestro no declarado.
// Año mínimo 2000. El score es puramente valor de desarme/repuestos vs. precio.
const UMBRAL_SCORE = 70;
const ANIO_MINIMO = 2000;
const MAX_ITEMS_NUEVOS_POR_CORRIDA = 60;
const MODELO_RADAR = "claude-sonnet-5-5";

// Freno de gasto de IA compartido con los demás agentes (migración 20261209_agente_uso_ia.sql; mismo tope que
// _shared/agente.ts). Radar no usa esa librería: consulta agente_uso_hoy antes de cada llamada y registra lo gastado
// con agente_uso_registrar. FALLA CERRADO: si no se puede leer el medidor (migración sin aplicar, permisos, error),
// no se llama a la IA; las publicaciones no analizadas no se guardan y se evalúan en la corrida siguiente.
// ORDEN: aplicar la migración del medidor ANTES de desplegar esta versión.
const TOPE_TOKENS_DIA = (() => {
  const n = Number(Deno.env.get("TOPE_TOKENS_DIA"));
  return Number.isFinite(n) && n > 0 ? n : 600_000;
})();
type EstadoFreno = "ok" | "tope_diario" | "sin_medidor";
async function frenoIA(): Promise<EstadoFreno> {
  try {
    const { data, error } = await supabase.rpc("agente_uso_hoy");
    const n = Number(data);
    if (error || data == null || !Number.isFinite(n)) return "sin_medidor";
    return n >= TOPE_TOKENS_DIA ? "tope_diario" : "ok";
  } catch { return "sin_medidor"; }
}
const nTok = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };
/** Anota en el medidor lo que gastó una respuesta (uso del intento que respondió). Nunca bota la corrida. */
// deno-lint-ignore no-explicit-any
async function registrarUso(body: any): Promise<void> {
  const u = body?.usage ?? {};
  try {
    const { error } = await supabase.rpc("agente_uso_registrar", {
      p_agente: "radar", p_modelo: typeof body?.model === "string" && body.model ? body.model : MODELO_RADAR,
      p_entrada: nTok(u.input_tokens), p_salida: nTok(u.output_tokens),
      p_cache_lectura: nTok(u.cache_read_input_tokens), p_cache_escritura: nTok(u.cache_creation_input_tokens),
    });
    if (error) console.warn("[radar/uso_ia] no se registró el uso:", error.message);
  } catch (e) { console.warn("[radar/uso_ia] no se registró el uso:", e instanceof Error ? e.message : String(e)); }
}

// 02-12-2026: antes cualquiera podía ejecutar esta función (gasta IA y manda Telegram).
// Ahora solo el cron, que envía x-cron-key leída de private_config (no visible desde la web).
async function autorizado(req: Request): Promise<boolean> {
  const recibida = req.headers.get("x-cron-key") ?? "";
  if (!recibida) return false;
  const { data } = await supabase.from("private_config").select("value").eq("key", "radar_cron_key").maybeSingle();
  const esperada = String(data?.value ?? "");
  if (!esperada || esperada.length !== recibida.length) return false;
  let diff = 0;
  for (let i = 0; i < esperada.length; i++) diff |= esperada.charCodeAt(i) ^ recibida.charCodeAt(i);
  return diff === 0;
}

interface MLItem {
  id: string;
  title: string;
  price: number;
  currency_id: string;
  permalink: string;
  thumbnail: string;
  attributes?: { id: string; value_name: string | null }[];
  address?: { state_name?: string; city_name?: string };
}

async function fetchMercadoLibre(params: string): Promise<MLItem[]> {
  const url = `https://api.mercadolibre.com/sites/MLC/search?category=MLC1744&${params}&limit=50`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`ML fetch error (${params}): ${res.status}`);
    return [];
  }
  const data = await res.json();
  return data.results ?? [];
}

function getAttr(item: MLItem, id: string): string | null {
  return item.attributes?.find((a) => a.id === id)?.value_name ?? null;
}

function getAnio(item: MLItem): number | null {
  const raw = getAttr(item, "VEHICLE_YEAR");
  return raw ? Number(raw) : null;
}

async function scoreWithClaude(item: MLItem): Promise<{ score: number; analisis: string }> {
  const marca = getAttr(item, "BRAND") ?? "desconocida";
  const modelo = getAttr(item, "MODEL") ?? "desconocido";
  const anio = getAttr(item, "VEHICLE_YEAR") ?? "desconocido";
  const km = getAttr(item, "KILOMETERS") ?? "desconocido";

  const prompt = `Eres un tasador experto para un comprador chileno que adquiere vehículos EXCLUSIVAMENTE para desarme y venta de repuestos (no para revender el auto andando).

Contexto clave: al comprador NO le importa deuda, falta de papeles, o siniestro no declarado — de hecho esas cosas suelen ser la razón del precio bajo y no deben penalizar el score. Su único criterio es: valor total de repuestos aprovechables vs. precio de compra.

Analiza esta publicación de MercadoLibre Chile:
Título: ${item.title}
Marca: ${marca} | Modelo: ${modelo} | Año: ${anio} | Km: ${km}
Precio: $${item.price} CLP
Ubicación: ${item.address?.city_name ?? "?"}, ${item.address?.state_name ?? "?"}

Evalúa el score basándote en:
- Cuán barato está vs. lo que valdrían sus repuestos por separado en el mercado chileno (motor, caja, planchadería, eléctrico, etc.)
- Si la marca/modelo tiene demanda de repuestos conocida en Chile (somos desarmaduría multimarca y solo compramos vehículos 2008 en adelante; descarta años anteriores (la única excepción son las Jeep Grand Cherokee que ya están en desarme, no se compran más): evalúa toda marca por volumen de parque circulante en Chile, escasez del repuesto en desarmadurías y precio del repuesto nuevo; Suzuki, Kia, Hyundai y Chevrolet tienen demanda muy probada)
- NO bajes el score por deuda, falta de papeles o siniestro — eso es irrelevante para desarme.
- Sí menciona si el título sugiere "encargo por robo" o lenguaje que indique vehículo robado (categoría legal distinta, requiere que el comprador lo verifique él mismo antes de comprar).

Devuelve SOLO un JSON (sin markdown, sin texto adicional) con este formato exacto:
{"score": <número 0-100, potencial de rentabilidad para desarme>, "analisis": "<máximo 2 frases en español sobre valor de repuestos vs precio>"}`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      // Si el modelo declina por seguridad, la API reintenta sola con otro modelo.
      "anthropic-beta": "server-side-fallback-2026-07-01",
    },
    body: JSON.stringify({
      model: MODELO_RADAR,
      fallbacks: "default",
      // El razonamiento interno cuenta dentro de max_tokens: margen para que no corte el JSON.
      max_tokens: 2300,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!res.ok) {
    console.error(`Claude API error: ${res.status} ${await res.text()}`);
    return { score: 0, analisis: "Error al analizar" };
  }

  const data = await res.json();
  // El uso se anota apenas llega la respuesta: un rechazo o un JSON roto también gastaron tokens.
  await registrarUso(data);
  if (data?.stop_reason === "refusal") return { score: 0, analisis: "Claude declinó analizar esta publicación" };
  // La respuesta puede empezar con bloques de razonamiento: se leen solo los bloques de texto.
  const text = (Array.isArray(data?.content) ? data.content : [])
    .filter((b: { type?: string }) => b?.type === "text").map((b: { text?: string }) => b.text ?? "").join("") || "{}";
  try {
    const clean = text.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(clean);
    return { score: Number(parsed.score) || 0, analisis: String(parsed.analisis || "") };
  } catch {
    console.error("No se pudo parsear respuesta de Claude:", text);
    return { score: 0, analisis: "Error al parsear análisis" };
  }
}

async function sendTelegram(item: MLItem, score: number, analisis: string) {
  const marca = getAttr(item, "BRAND") ?? "";
  const modelo = getAttr(item, "MODEL") ?? "";
  const anio = getAttr(item, "VEHICLE_YEAR") ?? "";
  const precio = Number(item.price).toLocaleString("es-CL");

  const msg = `🚨 *Oportunidad desarme - Score ${score}/100*\n\n` +
    `*${marca} ${modelo} ${anio}*\n` +
    `💰 $${precio} CLP\n` +
    `📍 ${item.address?.city_name ?? "?"}\n\n` +
    `${analisis}\n\n` +
    `🔗 ${item.permalink}`;

  await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text: msg,
      parse_mode: "Markdown",
      disable_web_page_preview: false,
    }),
  });
}

Deno.serve(async (req: Request) => {
  if (!(await autorizado(req))) return new Response("Forbidden", { status: 403 });
  const resumen = { procesados: 0, nuevos: 0, descartados_por_anio: 0, notificados: 0, errores: 0, freno_ia: "ok" as EstadoFreno };

  const fetches = [
    "sort=price_asc",
    "sort=price_asc&offset=50",
    `q=${encodeURIComponent("remate")}`,
    `q=${encodeURIComponent("liquidacion")}`,
    `q=${encodeURIComponent("urgente")}`,
    `q=${encodeURIComponent("sin papeles")}`,
    `q=${encodeURIComponent("para desarme")}`,
  ];

  let nuevosScoreados = 0;

  externo:
  for (const params of fetches) {
    if (nuevosScoreados >= MAX_ITEMS_NUEVOS_POR_CORRIDA) break;
    const items = await fetchMercadoLibre(params);

    for (const item of items) {
      if (nuevosScoreados >= MAX_ITEMS_NUEVOS_POR_CORRIDA) break;
      resumen.procesados++;

      const anioItem = getAnio(item);
      if (anioItem !== null && anioItem < ANIO_MINIMO) {
        resumen.descartados_por_anio++;
        continue;
      }

      const { data: existente } = await supabase
        .from("oportunidades")
        .select("id")
        .eq("fuente", "mercadolibre")
        .eq("fuente_id", item.id)
        .maybeSingle();

      if (existente) continue;
      // Freno de gasto antes de cada llamada a la IA: tope del día o medidor ilegible = se corta la corrida.
      const freno = await frenoIA();
      if (freno !== "ok") { resumen.freno_ia = freno; break externo; }
      resumen.nuevos++;
      nuevosScoreados++;

      try {
        const { score, analisis } = await scoreWithClaude(item);

        const { error: insertError } = await supabase.from("oportunidades").insert({
          fuente: "mercadolibre",
          fuente_id: item.id,
          titulo: item.title,
          marca: getAttr(item, "BRAND"),
          modelo: getAttr(item, "MODEL"),
          anio: anioItem,
          precio_clp: item.price,
          url: item.permalink,
          ubicacion: `${item.address?.city_name ?? ""}, ${item.address?.state_name ?? ""}`,
          imagen_url: item.thumbnail,
          score_ia: score,
          analisis_ia: analisis,
          estado: score >= UMBRAL_SCORE ? "notificada" : "nueva",
          notificada_at: score >= UMBRAL_SCORE ? new Date().toISOString() : null,
        });

        if (insertError) {
          console.error("Insert error:", insertError);
          resumen.errores++;
          continue;
        }

        if (score >= UMBRAL_SCORE) {
          await sendTelegram(item, score, analisis);
          resumen.notificados++;
        }
      } catch (e) {
        console.error("Error procesando item:", item.id, e);
        resumen.errores++;
      }
    }
  }

  return new Response(JSON.stringify(resumen), {
    headers: { "Content-Type": "application/json" },
  });
});
