-- Piloto automático: Supabase llama a tu publicador cada minuto.
-- Antes de correrlo: Database → Extensions → activa "pg_cron" y "pg_net".
-- Cambia las dos partes marcadas con TU_... y luego Run.

select cron.schedule(
  'socialhaus-publicar',
  '* * * * *',
  $$
  select net.http_get(
    url := 'https://TU_APP.vercel.app/api/cron/publish',
    headers := jsonb_build_object('Authorization', 'Bearer TU_CRON_SECRET'),
    timeout_milliseconds := 60000
  );
  $$
);

-- Para pausarlo:   select cron.unschedule('socialhaus-publicar');
-- Para ver si corre: select * from cron.job_run_details order by start_time desc limit 10;
