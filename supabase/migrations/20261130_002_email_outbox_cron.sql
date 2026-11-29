-- Every minute, ask the app to send queued emails (retries, emails left after
-- a daily limit, anything a closed request didn't finish). The app also
-- starts sending straight away when emails are queued; this is the safety net.
--
-- Before running this, store two secrets in Supabase Vault (Dashboard →
-- Project Settings → Vault, or SQL):
--   select vault.create_secret('https://<app domain>/api/email-outbox/run', 'email_worker_url');
--   select vault.create_secret('<same value as EMAIL_WORKER_SECRET>', 'email_worker_secret');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('email-outbox')
where exists (select 1 from cron.job where jobname = 'email-outbox');

select cron.schedule(
  'email-outbox',
  '* * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'email_worker_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'email_worker_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 5000
    )
    where exists (select 1 from public.email_outbox where status = 'queued' and next_attempt_at <= now());
  $job$
);
