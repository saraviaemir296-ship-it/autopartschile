// Publica productos de autopartschile en Mercado Libre Chile (MLC).
// POST { product_ids: number[], listing_type_id: string, markup_pct?: number, cover_fee?: boolean, dry_run?: boolean }
// POST { product_ids, action: "compat" } agrega compatibilidades a productos ya publicados.
// Solo admin. dry_run usa /items/validate (no publica nada).
// v14: en ML usa solo fotos limpias (archivo con "foto" en el nombre) si existen, porque ML modera
//      las imágenes promo con sellos; compatibilidades con domain_id y en lotes de 10.
// v15: la descripción incluye metadata.nota_estado (detalles visibles: rayones, color, mica opaca).
// v17 (30-nov): nunca manda a ML imágenes editadas (*promo*, *-promo-e*, plantilla, portada), ni siquiera si el nombre trae "foto".
// v18 (1-dic): además del admin logueado, acepta un job_token de un solo uso de tmp_meli_jobs (tabla con RLS sin políticas:
//      solo la crea el servidor/SQL) para publicar desde tareas del sistema. Piezas eléctricas: la descripción no habla de
//      garantía, dice que se prueba antes de la entrega y se manda video. Si ML pide dirección pendiente, se detiene el lote.
// v19 (1-dic): títulos sin conectores colgando ("…con Suzuki") y metadata.ml_title para fijar el título a mano.
// v20 (2-dic): nunca manda solo la imagen promo; respeta metadata.ml_fotos / ml_fotos_excluir de la auditoría de fotos.
// v23 (10-dic): compatibilidades solo con años que ML tiene en su catálogo; el resultado queda en metadata.meli_compat
//      y no se publica una pieza cuyo vehículo ML no tiene (quedaría en revisión). Ver resolverCompat.
// v24 (10-dic): nada de compatibilidades por marca+modelo+año sin confirmar (nunca en motores, cajas, ECU ni dirección;
//      en el resto solo con metadata.ml_compat_familias_ok). Ver el comentario sobre SENSIBLES.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const CLIENT_ID = Deno.env.get("MELI_CLIENT_ID") ?? "";
const CLIENT_SECRET = Deno.env.get("MELI_CLIENT_SECRET") ?? "";
const SITE = "https://desarmaduriasaravia.cl";
const API = "https://api.mercadolibre.com";
const LISTING_TYPES = ["free", "gold_special", "gold_pro"];
const CORS = {
  "Access-Control-Allow-Origin": "https://desarmaduriasaravia.cl",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const admin = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function token(): Promise<string> {
  const { data: a } = await admin.from("meli_account").select("*").eq("id", 1).maybeSingle();
  if (!a?.refresh_token) throw new Error("Mercado Libre no está conectado");
  if (a.access_token && new Date(a.expires_at).getTime() - Date.now() > 5 * 60_000) return a.access_token;
  const r = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: CLIENT_ID, client_secret: CLIENT_SECRET, refresh_token: a.refresh_token }),
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.access_token) throw new Error("No se pudo renovar el acceso a Mercado Libre: " + (t.message || r.status));
  await admin.from("meli_account").update({
    access_token: t.access_token, refresh_token: t.refresh_token ?? a.refresh_token,
    expires_at: new Date(Date.now() + (Number(t.expires_in) || 21600) * 1000).toISOString(), updated_at: new Date().toISOString(),
  }).eq("id", 1);
  return t.access_token;
}

async function ml(tk: string, method: string, path: string, body?: unknown) {
  const r = await fetch(API + path, {
    method, headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data: any = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: r.ok, status: r.status, data };
}

function onlyWarnings(d: any): boolean {
  const c = Array.isArray(d?.cause) ? d.cause : [];
  return c.length > 0 && c.every((x: any) => x.type === "warning");
}
function errorCauses(d: any): any[] {
  return (Array.isArray(d?.cause) ? d.cause : []).filter((x: any) => x.type !== "warning");
}

function realImages(arr: unknown): string[] {
  return (Array.isArray(arr) ? arr : [])
    .filter((u) => typeof u === "string" && u && !/favicon|placeholder|logo/i.test(u))
    .map((u: string) => (/^https?:\/\//.test(u) ? u : SITE + (u.startsWith("/") ? "" : "/") + u));
}

function compat(p: any) {
  const v = p._veh;
  if (v?.marca && v?.modelo) {
    const yrs = v.anio_desde ? (v.anio_hasta && v.anio_hasta !== v.anio_desde ? `${v.anio_desde}-${v.anio_hasta}` : String(v.anio_desde)) : "";
    return { make: v.marca, model: v.modelo, years: yrs, engine: v.motor || "" };
  }
  const vc = p.vehicle_compatibility && typeof p.vehicle_compatibility === "object" && !Array.isArray(p.vehicle_compatibility) ? p.vehicle_compatibility : {};
  return { make: vc.make || p.brand || "", model: vc.model || "", years: vc.years || "", engine: vc.engine || "" };
}

function title(p: any) {
  // v19 (1-dic): título manual opcional (metadata.ml_title) y el recorte nunca deja "con", "de", "sin"... colgando al final.
  const manual = String(p.metadata?.ml_title || "").replace(/\s+/g, " ").trim();
  if (manual) return manual.length > 60 ? manual.slice(0, 60).replace(/\s+\S*$/, "") : manual;
  const c = compat(p);
  const eng = (String(c.engine).match(/\d\.\d/) || [""])[0];
  let piece = String(p.name);
  if (c.make) { const i = piece.toLowerCase().indexOf(c.make.toLowerCase()); if (i > 0) piece = piece.slice(0, i); }
  piece = piece.replace(/\([^)]*\)/g, "").replace(/\s*\/\s*\S+/g, "").replace(/lado derecho/i, "Derecho").replace(/lado izquierdo/i, "Izquierdo").replace(/[,;]/g, "").replace(/\s+/g, " ").trim();
  let suffix = [c.make, c.model, eng, c.years].filter(Boolean).join(" ");
  if (!c.model) suffix = "";
  if (suffix.length > 40) suffix = [c.make, c.model, c.years].filter(Boolean).join(" ");
  const budget = 60 - (suffix ? suffix.length + 1 : 0);
  if (piece.length > budget) piece = piece.slice(0, budget).replace(/\s+\S*$/, "");
  while (/\s(con|de|del|y|sin|para|la|el|los|las|a|en)$/i.test(piece)) piece = piece.replace(/\s+\S+$/, "");
  let t =(piece + " " + suffix).replace(/\s+/g, " ").trim();
  if (!/original/i.test(t) && t.length + 9 <= 60) t += " Original";
  return t;
}

async function pickCategory(tk: string, p: any, t: string) {
  const forced = p.metadata?.meli_category_id;
  if (forced) {
    const c = await ml(tk, "GET", `/categories/${forced}`);
    return { category_id: forced, category_name: c.data?.name ?? "", path: (c.data?.path_from_root ?? []).map((x: any) => x.name).join(" > ") };
  }
  const queries = [t, String(p.name)];
  const seen = new Set<string>();
  let first: any = null;
  for (const q of queries) {
    const d = await ml(tk, "GET", `/sites/MLC/domain_discovery/search?limit=8&q=${encodeURIComponent(q)}`);
    for (const cand of Array.isArray(d.data) ? d.data : []) {
      if (!cand?.category_id || seen.has(cand.category_id)) continue;
      seen.add(cand.category_id);
      const c = await ml(tk, "GET", `/categories/${cand.category_id}`);
      const path = (c.data?.path_from_root ?? []).map((x: any) => x.name).join(" > ");
      const cat = { category_id: cand.category_id, category_name: cand.category_name ?? c.data?.name ?? "", path };
      if (!first) first = cat;
      if (/Repuestos Autos y Camionetas/i.test(path) && !/Línea Pesada|Motos|Fundas|Cubre|Ventanas/i.test(path)) return cat;
    }
  }
  return first;
}

async function attachVehicles(ps: any[]) {
  const ids = [...new Set(ps.map((p) => p.vehiculo_id).filter(Boolean))];
  if (!ids.length) return;
  const { data } = await admin.from("vehiculos").select("id, marca, modelo, motor, anio_desde, anio_hasta").in("id", ids);
  const byId = new Map((data ?? []).map((v: any) => [v.id, v]));
  for (const p of ps) if (p.vehiculo_id) p._veh = byId.get(p.vehiculo_id);
}

// v23 (10-dic, SV-0070): las compatibilidades fallaban en silencio. ML Chile no tiene en su catálogo todos los modelo-año
// (p. ej. Audi A4 2005-2008 y Alto 800 2006-2014 dan 0 vehículos); con 0 vehículos ML no crea nada y la función igual
// respondía ok. Además el resultado nunca se guardaba, así que lo que publicaba el cron no dejaba rastro. Ahora:
//  - se cuenta cada año en el catálogo y solo se escriben los años que tienen vehículos (nunca años fuera de la ficha);
//  - 0 compatibilidades creadas es error, salvo que la publicación ya las tuviera;
//  - el resultado queda en products.metadata.meli_compat;
//  - no se crea una publicación nueva si su vehículo no está en el catálogo (ML la dejaría en revisión), salvo que
//    metadata.ml_sin_compat_ok = true (tipos de pieza a los que ML no exige compatibilidades).
// v24 (10-dic, SV-0070 P0): una familia marca+modelo+año incluye TODAS las versiones de ese año en el catálogo de ML
// (motores, cajas, carrocerías y hasta la generación siguiente: "Swift 2017" trae el AZG y el nuevo con CVT y 1.0
// turbo). El barrido del 10-dic encontró motores K14B con 131 vehículos (todos los motores del Swift), cajas automáticas
// con versiones manuales y ECU con diésel. Eso es una sugerencia del catálogo, no una compatibilidad confirmada. Ahora:
//  - motores, cajas, ECU/módulos, cremalleras y demás piezas que dependen de motor, caja o versión: nunca por familia;
//  - el resto: por familia solo si metadata.ml_compat_familias_ok = true (Emir confirmó que la pieza sirve en todas las
//    versiones de esos años);
//  - sin eso no se escribe nada y no se crea la publicación (motivo requiere_compat_confirmada). Las compatibilidades
//    confirmadas se cargan en el editor oficial de ML con su evidencia (N° de parte, catálogo técnico, versión exacta).
const D_COMPAT = "MLC-CARS_AND_VANS_FOR_COMPATIBILITIES";
// Motivos que impiden declarar compatibilidades sin inventarlas: bloquean una publicación nueva.
const COMPAT_BLOQUEA = new Set(["sin_marca_modelo", "marca_no_catalogo", "modelo_no_catalogo", "sin_vehiculos_catalogo", "requiere_compat_confirmada"]);

// Piezas cuya compatibilidad depende de motor, caja, tracción o versión. Devuelve el tipo o null.
const SENSIBLES: [RegExp, string][] = [
  [/\b(ecu|ecm|tcm|bcm|pcm|computador\w*|centralita|inmovilizador|telecomando|llave|modulo|ramal|arnes|sinoptico|velocimetro|tablero (de )?instrumentos|cuadro de instrumentos)\b/, "electrónica (ECU/módulo/instrumentos)"],
  [/\b(caja|transmision|convertidor|embrague|diferencial|transfer|cardan|homocinetica|palier\w*|semieje|selector|piolas? de cambio|palanca de cambio\w*)\b/, "transmisión"],
  [/(?<!\bcon\s)\bmotor\b(?!\s+(de\s+|del\s+)?(alza\s*vidrio\w*|limpia\w*|electroventilador|ventilador|soplador|blower|calefaccion|electrico|espejo\w*|asiento\w*))/, "motor"],
  [/\b(culata|block|ciguenal|levas|valvulas|piston\w*|biela\w*|carter|turbo\w*|inyector\w*|multiple|cuerpo de aceleracion|mariposa|alternador|partida|arranque|encendido|bobina\w*|distribucion|polea|tensor|correa|filtro de aire|flujometro|compresor|cremallera|radiador|intercooler|catalizador)\b/, "componente de motor o dirección"],
  [/\bbomba de (bencina|combustible|aceite|agua|inyeccion|direccion)\b/, "componente de motor o dirección"],
];
function tipoSensible(p: any): string | null {
  const n = String(p?.name ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  for (const [re, tipo] of SENSIBLES) if (re.test(n)) return tipo;
  return null;
}

async function resolverCompat(tk: string, p: any): Promise<any> {
  const c = compat(p);
  if (!c.make || !c.model) return { ok: false, motivo: "sin_marca_modelo", error: "La pieza no tiene marca y modelo de vehículo" };
  const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  const b = await ml(tk, "POST", `/catalog_domains/${D_COMPAT}/attributes/BRAND/top_values`, {});
  if (!b.ok) return { ok: false, motivo: "error_catalogo", error: mlError(b.data) };
  const brand = (Array.isArray(b.data) ? b.data : []).find((x: any) => norm(x.name) === norm(c.make));
  if (!brand) return { ok: false, motivo: "marca_no_catalogo", error: `Mercado Libre no tiene la marca ${c.make} en su catálogo de compatibilidades` };
  const m = await ml(tk, "POST", `/catalog_domains/${D_COMPAT}/attributes/CAR_AND_VAN_MODEL/top_values`, { known_attributes: [{ id: "BRAND", value_id: brand.id }] });
  if (!m.ok) return { ok: false, motivo: "error_catalogo", error: mlError(m.data) };
  const models = Array.isArray(m.data) ? m.data : [];
  const model = models.find((x: any) => norm(x.name) === norm(c.model)) || models.find((x: any) => norm(x.name).startsWith(norm(c.model)));
  if (!model) return { ok: false, motivo: "modelo_no_catalogo", error: `Mercado Libre no tiene el modelo ${c.make} ${c.model} en su catálogo de compatibilidades` };
  const yrs = String(c.years).match(/\d{4}/g) || [];
  const from = Number(yrs[0]), to = Number(yrs[1] || yrs[0]);
  const years: number[] = [];
  if (from) for (let y = from; y <= to && years.length < 30; y++) years.push(y);
  const fam = (y: number) => ({
    domain_id: D_COMPAT,
    attributes: [{ id: "BRAND", value_id: brand.id }, { id: "CAR_AND_VAN_MODEL", value_id: model.id }, ...(y ? [{ id: "YEAR", value_name: String(y) }] : [])],
  });
  const conVehiculos: number[] = []; const sinVehiculos: number[] = [];
  for (const y of years.length ? years : [0]) {
    const cnt = await ml(tk, "POST", "/catalog_compatibilities/products_search/count_family_products", { domain_id: D_COMPAT, attributes: fam(y).attributes });
    if (!cnt.ok) return { ok: false, motivo: "error_catalogo", error: mlError(cnt.data) };
    (Number(cnt.data?.count) > 0 ? conVehiculos : sinVehiculos).push(y);
  }
  const base = { brand: brand.name, model: model.name, years, years_ml: conVehiculos, years_sin_catalogo: sinVehiculos };
  if (!conVehiculos.length) {
    return { ok: false, motivo: "sin_vehiculos_catalogo", ...base,
      error: `Mercado Libre no tiene ${c.make} ${c.model}${c.years ? " " + c.years : ""} en su catálogo de compatibilidades` };
  }
  // v24: marca+modelo+año es solo una sugerencia del catálogo; no se declara sin confirmación.
  const sensible = tipoSensible(p);
  if (sensible) {
    return { ok: false, motivo: "requiere_compat_confirmada", tipo_sensible: sensible, ...base,
      error: `Compatibilidad no confirmada (${sensible}): por marca+modelo+año se declararía para motores, cajas o versiones que no corresponden. Se carga a mano en el editor de Mercado Libre con su evidencia.` };
  }
  if (p.metadata?.ml_compat_familias_ok !== true) {
    return { ok: false, motivo: "requiere_compat_confirmada", ...base,
      error: "Compatibilidad no confirmada: marca+modelo+año incluye todas las versiones (carrocería, motor, generación). Falta confirmar la pieza (metadata.ml_compat_familias_ok) o cargar las versiones exactas en el editor de Mercado Libre." };
  }
  return { ok: true, ...base, families: conVehiculos.map(fam) };
}

// itemId null: solo revisa el catálogo, no escribe. pre: resultado de resolverCompat ya calculado.
async function addCompat(tk: string, itemId: string | null, p: any, pre?: any): Promise<any> {
  const r0: any = pre ?? await resolverCompat(tk, p);
  const { families, ...info } = r0;
  if (!r0.ok) return info;
  if (!itemId) return { ...info, check_only: true };
  // Cuentas con "user products": las compatibilidades van en /user-products/{id}/compatibilities.
  const it = await ml(tk, "GET", `/items/${itemId}?attributes=user_product_id`);
  const up = it.data?.user_product_id;
  const via = up ? "user_product" : "item";
  const path = up ? `/user-products/${up}/compatibilities` : `/items/${itemId}/compatibilities`;
  let created = 0; let lastErr: string | null = null;
  for (let i = 0; i < families.length; i += 10) {
    if (i) await sleep(1500); // ML bloquea escrituras paralelas/rápidas (423)
    const r = await ml(tk, "POST", path, { domain_id: D_COMPAT, products_families: families.slice(i, i + 10) });
    if (r.ok) created += Number(r.data?.created_compatibilities_count ?? 0); else lastErr = mlError(r.data);
  }
  if (created > 0) return { ...info, ok: true, via, count: created, ...(lastErr ? { partial_error: lastErr } : {}) };
  // 0 creadas: puede ser un reintento sobre compatibilidades ya cargadas. Se confirma leyendo la publicación.
  const ya = await ml(tk, "GET", `/items/${itemId}/compatibilities`);
  const existentes = Array.isArray(ya.data?.products) ? ya.data.products.length : 0;
  if (existentes > 0) return { ...info, ok: true, via, count: 0, existentes };
  return { ...info, ok: false, via, motivo: lastErr ? "error_escritura" : "sin_creadas", error: lastErr || "Mercado Libre no creó ninguna compatibilidad" };
}

// Lo que se guarda en products.metadata.meli_compat (sin listas de familias).
function resumenCompat(r: any) {
  return { ok: !!r?.ok, motivo: r?.motivo ?? null, error: r?.error ?? null, tipo_sensible: r?.tipo_sensible ?? null, count: r?.count ?? null, existentes: r?.existentes ?? null,
    model: r?.model ?? null, years_ml: r?.years_ml ?? null, years_sin_catalogo: r?.years_sin_catalogo ?? null, at: new Date().toISOString() };
}

function warrantyDays(p: any): number {
  const m = String(p.warranty || "").match(/(\d+)\s*d[ií]as?/i);
  return m && !/sin garant/i.test(String(p.warranty)) ? Number(m[1]) : 0;
}

function saleTerms(p: any) {
  const d = warrantyDays(p);
  return d > 0
    ? [{ id: "WARRANTY_TYPE", value_name: "Garantía del vendedor" }, { id: "WARRANTY_TIME", value_name: `${d} días` }]
    : [{ id: "WARRANTY_TYPE", value_name: "Sin garantía" }];
}

// Piezas eléctricas/electrónicas: nunca se escribe "garantía"; se prueba antes de la entrega y se manda video.
function pruebaSinGarantia(w: unknown): string {
  const t = String(w || "").replace(/sin garant[ií]a[^.:]*[.:]?\s*/gi, "").replace(/garant[ií]a/gi, "").replace(/\s+/g, " ").trim();
  const base = t || "Venía funcionando en el vehículo y se prueba antes de la entrega.";
  return /video/i.test(base) ? base : base.replace(/\.?$/, ".") + " Le mandamos video de la prueba.";
}

function description(p: any) {
  const c = compat(p);
  const vc = p.vehicle_compatibility && typeof p.vehicle_compatibility === "object" && !Array.isArray(p.vehicle_compatibility) ? p.vehicle_compatibility : {};
  const d = warrantyDays(p);
  return [
    `${p.name}`,
    "",
    "Repuesto original usado, retirado de vehículo en desarme.",
    c.model ? `Vehículo de origen: ${[c.make, c.model, c.engine, c.years].filter(Boolean).join(" ")}.` : "",
    vc.tambien_compatible ? `También compatible: ${vc.tambien_compatible}.` : "",
    p.oem_number ? `Número de parte (referencia): ${p.oem_number}.` : "",
    p.metadata?.nota_estado ? `Estado: ${p.metadata.nota_estado}` : "",
    "",
    "Antes de comprar, compara el número de parte (OEM) de tu pieza con el de la foto, o pregúntanos por la sección de preguntas. No publiques tu patente.",
    d > 0 ? `Garantía de funcionamiento ${d} días.` : pruebaSinGarantia(p.warranty),
    "Retiro en La Pintana o despacho a todo Chile.",
  ].filter((x) => x !== null).join("\n").replace(/\n{3,}/g, "\n\n");
}

async function buildAttributes(tk: string, categoryId: string, p: any) {
  const c = compat(p);
  const r = await ml(tk, "GET", `/categories/${categoryId}/attributes`);
  const attrs: any[] = Array.isArray(r.data) ? r.data : [];
  const out: any[] = [];
  const known: Record<string, string | null> = {
    BRAND: c.make || null, MODEL: c.model || null, PART_NUMBER: p.oem_number || p.sku,
    OEM: p.oem_number || null, ORIGINAL_OEM_NUMBER: p.oem_number || null, ITEM_CONDITION: null, SELLER_SKU: p.sku,
  };
  for (const a of attrs) {
    const required = a.tags?.required || a.tags?.catalog_required || a.tags?.conditional_required;
    const val = known[a.id];
    if (a.id === "ITEM_CONDITION" || a.id === "VEHICLE_TYPE") continue;
    if (val) out.push({ id: a.id, value_name: String(val) });
    else if (required) out.push({ id: a.id, value_id: "-1", value_name: null });
  }
  if (!out.find((x) => x.id === "SELLER_SKU")) out.push({ id: "SELLER_SKU", value_name: p.sku });
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "método no permitido" }, 405);

  const body = await req.json().catch(() => ({}));
  const jobTok = String(body.job_token || "");
  if (jobTok) {
    // Tarea del sistema: token de un solo uso creado por SQL en tmp_meli_jobs con payload.fn = "meli-publish".
    if (jobTok.length < 32) return json({ error: "no autorizado" }, 403);
    const { data: job } = await admin.from("tmp_meli_jobs").delete().eq("token", jobTok).select().maybeSingle();
    if (!job || job.payload?.fn !== "meli-publish" || Date.now() - new Date(job.created_at).getTime() > 15 * 60_000) {
      return json({ error: "no autorizado" }, 403);
    }
  } else {
    const userClient = createClient(SB_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return json({ error: "no autenticado" }, 401);
    const { data: isAdm } = await userClient.rpc("is_admin");
    if (!isAdm) return json({ error: "no autorizado" }, 403);
  }

  const ids: number[] = (Array.isArray(body.product_ids) ? body.product_ids : []).map(Number).filter(Boolean).slice(0, 50);
  const listing = String(body.listing_type_id || "");
  const markup = Math.max(0, Math.min(100, Number(body.markup_pct) || 0));
  const dry = body.dry_run !== false;
  const cover = body.cover_fee === true;
  if (!ids.length) return json({ error: "Sin productos" }, 400);
  if (body.action === "compat") {
    let tk0: string;
    try { tk0 = await token(); } catch (e) { return json({ error: (e as Error).message }, 400); }
    const { data: ps } = await admin.from("products").select("id, sku, name, brand, vehicle_compatibility, meli_item_id, vehiculo_id, metadata").in("id", ids);
    await attachVehicles(ps ?? []);
    const out: any[] = [];
    for (const p of ps ?? []) {
      const r = await addCompat(tk0, p.meli_item_id || null, p);
      if (p.meli_item_id) {
        const meta = (p.metadata && typeof p.metadata === "object") ? p.metadata : {};
        await admin.from("products").update({ metadata: { ...meta, meli_compat: resumenCompat(r) } }).eq("id", p.id);
      }
      out.push({ id: p.id, name: p.name, item: p.meli_item_id, ...r });
    }
    return json({ results: out });
  }
  if (!LISTING_TYPES.includes(listing)) return json({ error: "Elige el tipo de publicación" }, 400);

  let tk: string;
  try { tk = await token(); } catch (e) { return json({ error: (e as Error).message }, 400); }

  const { data: prods, error } = await admin.from("products")
    .select("id, sku, name, description, brand, price_sale, precio_estado, stock, images, oem_number, warranty, metadata, vehicle_compatibility, is_active, part_status, meli_item_id, deleted_at, vehiculo_id")
    .in("id", ids);
  if (error) return json({ error: error.message }, 500);
  await attachVehicles(prods ?? []);

  const results: any[] = [];
  let detener: string | null = null;
  for (const p of prods ?? []) {
    const res: any = { id: p.id, sku: p.sku, name: p.name };
    if (detener) { res.ok = false; res.error = "No se intentó: " + detener; results.push(res); continue; }
    try {
      if (p.deleted_at || !p.is_active) throw new Error("No está publicada en la web");
      if (p.meli_item_id) throw new Error("Ya está en Mercado Libre: " + p.meli_item_id);
      if (!(Number(p.price_sale) > 0)) throw new Error("Sin precio");
      // v24 checklist previa: el precio lo fija Emir y la pieza tiene que existir (antes stock 0 salía publicado con 1).
      if (p.precio_estado !== "fijado") throw new Error("Precio no autorizado: falta que Emir lo fije (precio_estado)");
      if (!(Number(p.stock) > 0)) throw new Error("Sin stock: no se publica una pieza que no está");
      if (["vendida", "no_disponible", "reservada"].includes(p.part_status)) throw new Error("Marcada como " + p.part_status);
      const pics = realImages(p.images);
      if (!pics.length) throw new Error("Sin foto real (Mercado Libre la exige)");
      // ML pausa publicaciones con fotos editadas (sellos, texto, logos). Solo se mandan fotos reales sin editar.
      // v20: la auditoría de fotos marca en metadata.ml_fotos_excluir las que tienen precio, contacto, texto o muestran otra pieza
      // (aunque el nombre del archivo no diga "promo"), y metadata.ml_fotos fija las aptas. Si no queda ninguna apta, NO se publica.
      const archivo = (u: string) => u.split("/").pop() || "";
      const meta = (p.metadata && typeof p.metadata === "object") ? p.metadata : {};
      const excluir = new Set<string>((Array.isArray(meta.ml_fotos_excluir) ? meta.ml_fotos_excluir : []).map((u: string) => archivo(String(u))));
      const aptasMeta = new Set<string>((Array.isArray(meta.ml_fotos) ? meta.ml_fotos : []).map((u: string) => archivo(String(u))));
      const sinEditar = pics.filter((u) => !excluir.has(archivo(u)) && !/promo|plantilla|portada/i.test(archivo(u)));
      const fijadas = sinEditar.filter((u) => aptasMeta.has(archivo(u)));
      const clean = sinEditar.filter((u) => /foto/i.test(archivo(u)));
      const mlPics = fijadas.length ? fijadas : clean.length ? clean : sinEditar;
      if (!mlPics.length) throw new Error("Sin foto real apta para Mercado Libre: solo hay imágenes con texto, precio, contacto o que no muestran la pieza");
      res.ml_pics = `${mlPics.length} foto(s) real(es) sin editar`;

      // v23: si ML no tiene el vehículo en su catálogo, la publicación nace sin compatibilidades y ML la deja en revisión.
      // No se publica (ni se inventan años o modelos), salvo que metadata.ml_sin_compat_ok = true.
      const preCompat = await resolverCompat(tk, p);
      res.compat_check = resumenCompat(preCompat);
      if (!preCompat.ok && COMPAT_BLOQUEA.has(preCompat.motivo) && meta.ml_sin_compat_ok !== true) {
        if (!dry) await admin.from("products").update({ metadata: { ...meta, meli_compat: { ...res.compat_check, bloqueo_publicacion: true } } }).eq("id", p.id);
        throw new Error(`No se publica: ${preCompat.error}. Mercado Libre la dejaría en revisión por compatibilidades.`);
      }

      const t = title(p);
      const cat = await pickCategory(tk, p, t);
      if (!cat?.category_id) throw new Error("Mercado Libre no sugirió categoría para este título");
      res.category = `${cat.category_id} · ${cat.path || cat.category_name}`;

      const web = Number(p.price_sale);
      let price = Math.round((web * (1 + markup / 100)) / 10) * 10;
      if (cover) {
        for (let i = 0; i < 3; i++) {
          const f = await fee(tk, price, cat.category_id, listing);
          if (!f) break;
          const target = Math.ceil((web + f.fixed) / (1 - f.pct / 100));
          price = Math.ceil((target + 10) / 1000) * 1000 - 10;
          const f2 = await fee(tk, price, cat.category_id, listing);
          if (!f2 || price - f2.amount >= web) break;
        }
      }
      const f = await fee(tk, price, cat.category_id, listing);
      if (f) { res.fee = f.amount; res.fee_pct = f.pct; res.net = price - f.amount; }
      const item: any = {
        title: t, family_name: t, category_id: cat.category_id, price, currency_id: "CLP",
        available_quantity: Number(p.stock), buying_mode: "buy_it_now", condition: "used",
        listing_type_id: listing, pictures: mlPics.slice(0, 10).map((source) => ({ source })),
        attributes: await buildAttributes(tk, cat.category_id, p),
        sale_terms: saleTerms(p),
        shipping: { mode: "me2", local_pick_up: true, free_shipping: false },
      };
      res.title = t; res.price = price; res.warranty = item.sale_terms.map((s: any) => s.value_name).join(" · ");

      const validate = async () => { const v = await ml(tk, "POST", "/items/validate", item); return { ...v, good: v.ok || onlyWarnings(v.data) }; };
      let v = await validate();
      if (!v.good && JSON.stringify(v.data ?? "").includes("title")) { delete item.title; v = await validate(); }
      if (!v.good && /me2|shipping/i.test(JSON.stringify(errorCauses(v.data)))) { item.shipping = { mode: "not_specified", local_pick_up: true, free_shipping: false }; v = await validate(); }
      if (!v.good && /sale_terms|WARRANTY/i.test(JSON.stringify(errorCauses(v.data)))) { delete item.sale_terms; res.warranty_note = "ML rechazó sale_terms; garantía solo en descripción"; v = await validate(); }
      res.shipping = item.shipping.mode;
      if (Array.isArray(v.data?.cause)) res.warnings = v.data.cause.filter((x: any) => x.type === "warning").map((x: any) => x.message);
      if (!v.good) throw new Error(mlError(v.data));
      if (dry) {
        res.ok = true; res.validated = true; res.description_preview = description(p);
      } else {
        const c = await ml(tk, "POST", "/items", item);
        if (!c.ok) throw new Error(mlError(c.data));
        res.ok = true; res.meli_item_id = c.data.id; res.permalink = c.data.permalink;
        await ml(tk, "POST", `/items/${c.data.id}/description`, { plain_text: description(p) });
        res.compat = preCompat.ok ? await addCompat(tk, c.data.id, p, preCompat) : preCompat;
        await admin.from("products").update({ meli_item_id: c.data.id, meli_status: c.data.status, meli_synced_at: new Date().toISOString(),
          metadata: { ...meta, meli_compat: resumenCompat(res.compat) } }).eq("id", p.id);
      }
    } catch (e) {
      res.ok = false; res.error = (e as Error).message;
      if (/address[_ ]?pending|direcci[oó]n (pendiente|del vendedor|de la cuenta)/i.test(res.error)) detener = "Mercado Libre pide completar la dirección de la cuenta";
    }
    results.push(res);
  }
  return json({ dry_run: dry, ...(detener ? { detenido: detener } : {}), results });
});

async function fee(tk: string, price: number, categoryId: string, listing: string) {
  const r = await ml(tk, "GET", `/sites/MLC/listing_prices?price=${price}&category_id=${categoryId}&listing_type_id=${listing}`);
  const x = Array.isArray(r.data) ? r.data[0] : r.data;
  if (!x || x.sale_fee_amount == null) return null;
  return { amount: Number(x.sale_fee_amount) || 0, pct: Number(x.sale_fee_details?.percentage_fee) || 0, fixed: Number(x.sale_fee_details?.fixed_fee) || 0 };
}

function mlError(d: any): string {
  if (!d) return "Error de Mercado Libre";
  const errs = errorCauses(d);
  const causes = (errs.length ? errs : (Array.isArray(d.cause) ? d.cause : [])).map((c: any) => c.message || c.code).filter(Boolean);
  const msg = [d.message, ...causes].filter(Boolean).join(" · ");
  return msg.slice(0, 900);
}
