// SEMÁFORO ANTI CUELLO DE BOTELLA (02-12-2026).
// Junta lo que está trancando ventas (clientes esperando, piezas vendidas activas en ML, grupos sin publicar,
// aprobaciones atrasadas) y lo manda en UN mensaje por el bot de finanzas de Telegram a los usuarios autorizados.
// Solo envía si hay algo en rojo. Lo llama el cron con x-cron-key (clave en private_config, invisible desde la web).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const BOT = Deno.env.get("FINANCE_TELEGRAM_BOT_TOKEN") ?? "";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

async function autorizado(req: Request): Promise<boolean> {
  const recibida = req.headers.get("x-cron-key") ?? "";
  if (!recibida) return false;
  const { data } = await db.from("private_config").select("value").eq("key", "semaforo_cron_key").maybeSingle();
  const esperada = String(data?.value ?? "");
  if (!esperada || esperada.length !== recibida.length) return false;
  let diff = 0;
  for (let i = 0; i < esperada.length; i++) diff |= esperada.charCodeAt(i) ^ recibida.charCodeAt(i);
  return diff === 0;
}

interface Item { clave: string; valor: number; texto: string; accion: string; url: string }

Deno.serve(async (req) => {
  if (!(await autorizado(req))) return new Response("Forbidden", { status: 403 });
  const { data: s, error } = await db.rpc("semaforo_cuellos");
  if (error) return json({ error: error.message }, 500);
  const rojos: Item[] = s?.rojos ?? [];
  const amarillos: Item[] = s?.amarillos ?? [];
  if (!rojos.length) return json({ enviado: false, motivo: "nada en rojo", amarillos: amarillos.length });

  const lineas = [`🚦 Semáforo de ventas · ${s.hora_chile}`, ""];
  for (const r of rojos) lineas.push(`🔴 ${r.texto}`, `👉 ${r.accion}`, r.url, "");
  for (const a of amarillos) lineas.push(`🟡 ${a.texto}`, `👉 ${a.accion}`, "");
  lineas.push("Llega solo cuando hay algo en rojo, máximo 4 veces al día.");
  const texto = lineas.join("\n").slice(0, 4000);

  const { data: ids } = await db.rpc("semaforo_destinatarios");
  let ok = 0;
  const errores: number[] = [];
  if (BOT) {
    for (const chat of (ids ?? []) as number[]) {
      const r = await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: texto, disable_web_page_preview: true }),
      });
      if (r.ok) ok++; else errores.push(r.status);
      await r.body?.cancel();
    }
  }
  // También queda como aviso push (llega a los celulares que activen las notificaciones en /admin/hoy.html).
  await db.rpc("notificar", {
    p_titulo: `🚦 ${rojos.length} en rojo`, p_texto: rojos.map((r) => r.texto).join(" · ").slice(0, 300),
    p_url: "/admin/hoy.html", p_dedupe: "semaforo:" + new Date().toISOString().slice(0, 13), p_payload: {},
  });
  return json({ enviado: ok > 0, destinatarios: (ids ?? []).length, ok, errores, rojos: rojos.length, amarillos: amarillos.length });
});
