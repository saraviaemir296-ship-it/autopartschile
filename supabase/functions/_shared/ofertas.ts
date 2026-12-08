// Precio acordado por "Hacer una oferta" (estilo eBay). El cliente manda offer_token por ítem;
// solo vale si la oferta está aceptada, vigente y corresponde al mismo SKU. Si no, se cobra el precio publicado.
const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function preciosOferta(supabase: any, rawItems: Array<{ sku?: unknown; offer_token?: unknown }>): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const skuByToken = new Map<string, string>();
  for (const it of rawItems) {
    const t = String(it?.offer_token ?? "").trim();
    if (TOKEN_RE.test(t)) skuByToken.set(t.toLowerCase(), String(it?.sku ?? "").trim());
  }
  if (!skuByToken.size) return out;
  const { data, error } = await supabase.from("ofertas_clientes")
    .select("token, sku, estado, precio_final, expira_at").in("token", [...skuByToken.keys()]);
  if (error) { console.error("ofertas:", error.message); return out; }
  const now = Date.now();
  for (const o of data ?? []) {
    const vigente = o.expira_at && new Date(o.expira_at).getTime() > now;
    if (o.estado === "aceptada" && vigente && Number(o.precio_final) > 0 && skuByToken.get(String(o.token).toLowerCase()) === o.sku) {
      out.set(o.sku, Number(o.precio_final));
    }
  }
  return out;
}
