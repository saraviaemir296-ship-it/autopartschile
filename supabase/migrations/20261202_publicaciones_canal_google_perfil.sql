-- 01-12-2026 · Aplicada con apply_migration: canal 'google_perfil' para la cola de novedades del Perfil de Google.
alter table public.publicaciones drop constraint publicaciones_canal_check;
alter table public.publicaciones add constraint publicaciones_canal_check
  check (canal = any (array['web','marketplace','grupo_facebook','muro_facebook','instagram','mercadolibre','tiktok','google_perfil','otro']));
