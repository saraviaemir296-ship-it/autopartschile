-- El radar de oportunidades era público (cualquiera podía ejecutarlo, gastar IA y mandar Telegram).
-- Ahora exige x-cron-key; la clave se genera aquí, vive en private_config (sin acceso desde la API) y el cron la envía.
insert into public.private_config(key, value, updated_at)
values ('radar_cron_key', encode(extensions.gen_random_bytes(24), 'hex'), now())
on conflict (key) do nothing;

select cron.alter_job(
  (select jobid from cron.job where jobname = 'radar-oportunidades-cada-3h'),
  command := $cmd$
  SELECT net.http_post(
    url := 'https://zlyforhywunqhitrdreo.supabase.co/functions/v1/radar-oportunidades',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-key', (select value from public.private_config where key = 'radar_cron_key'))
  );
  $cmd$);
