// DAR ACCESO A UN EMPLEADO (02-12-2026). La llama /admin/hoy.html, solo el administrador.
// Crea la cuenta del empleado (o reutiliza la que ya existe), lo deja activo en la tabla empleados y devuelve
// un link de un solo uso para que elija su contraseña. El link lo manda Emir por WhatsApp: no depende del correo
// de Supabase (que solo envía a miembros del equipo) ni de la lista de redirecciones permitidas.
// El link lleva token_hash y lo canjea /admin/set-password.html con verifyOtp. Vence cuando vence el OTP (1 hora por defecto).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const db = createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const SITE = "https://desarmaduriasaravia.cl";
const CORS = { "Access-Control-Allow-Origin": SITE, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return out({ error: "Método no permitido" }, 405);

  // Solo un administrador con sesión válida.
  const tk = /^Bearer\s+(\S+)$/i.exec((req.headers.get("authorization") ?? "").trim())?.[1] ?? "";
  if (!tk) return out({ error: "Sin sesión" }, 401);
  const yo = createClient(SB_URL, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { global: { headers: { Authorization: `Bearer ${tk}` } }, auth: { persistSession: false } });
  const [{ data: esAdmin, error: eAdm }, { data: quien }] = await Promise.all([yo.rpc("is_admin"), yo.auth.getUser(tk)]);
  if (eAdm || esAdmin !== true || !quien?.user) return out({ error: "Solo el administrador puede dar acceso." }, 403);

  let body: { email?: string; nombre?: string } = {};
  try { body = await req.json(); } catch { return out({ error: "Datos inválidos" }, 400); }
  const email = String(body.email ?? "").trim().toLowerCase();
  const nombre = String(body.nombre ?? "").trim().slice(0, 80) || null;
  if (email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return out({ error: "Correo inválido" }, 400);

  // Cuenta nueva: link de invitación. Si ya existe: link para elegir una contraseña nueva.
  let tipo: "invite" | "recovery" = "invite";
  let r = await db.auth.admin.generateLink({ type: "invite", email });
  if (r.error) {
    tipo = "recovery";
    r = await db.auth.admin.generateLink({ type: "recovery", email });
  }
  const uid = r.data?.user?.id;
  const hash = r.data?.properties?.hashed_token;
  if (r.error || !uid || !hash) return out({ error: "No se pudo crear el acceso. Revisa el correo e inténtalo de nuevo." }, 500);

  // Un administrador no se convierte en empleado (y no se le genera un link de cambio de clave desde aquí).
  const { data: adm } = await db.from("admins").select("user_id").eq("user_id", uid).maybeSingle();
  if (adm) return out({ error: "Ese correo ya es administrador." }, 400);

  // Solo se da acceso a cuentas que nacieron de una invitación o que ya estuvieron como empleado (SV-0177).
  if (tipo === "recovery" && !r.data?.user?.invited_at) {
    const { data: previo } = await db.from("empleados").select("user_id").eq("user_id", uid).maybeSingle();
    if (!previo) return out({ error: "Ese correo ya tiene una cuenta creada desde el sitio, no por invitación. Por seguridad no se le da acceso: pídele otro correo, o borra esa cuenta en Supabase (Authentication → Users) y vuelve a intentarlo." }, 409);
  }

  const { error: eEmp } = await db.from("empleados").upsert({ user_id: uid, nombre, activo: true, creado_por: quien.user.id }, { onConflict: "user_id" });
  if (eEmp) return out({ error: "No se pudo guardar el empleado." }, 500);

  const link = `${SITE}/admin/set-password.html?token_hash=${encodeURIComponent(hash)}&type=${tipo}`;
  return out({ ok: true, nuevo: tipo === "invite", email, nombre, link });
});
