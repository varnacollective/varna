-- Automatic reminders to suppliers who were invited but haven't submitted.
-- 1. The outbox knows which emails are reminders: sending a reminder must not
--    set an opened invitation back to "sent", and each reminder number is
--    queued once per invitation, however many runs overlap.
-- 2. The team can stop an invitation's reminders.
-- 3. Every 15 minutes the app checks for reminders that are due (it only
--    sends 10:00–17:00 India time, Monday to Saturday). Uses the same Vault
--    secrets as the email-outbox job.

alter table public.email_outbox
  add column if not exists kind text not null default 'invite',
  add column if not exists reminder_number int;

alter table public.email_outbox drop constraint if exists email_outbox_kind_check;
alter table public.email_outbox
  add constraint email_outbox_kind_check check (
    (kind = 'invite' and reminder_number is null)
    or (kind = 'reminder' and reminder_number > 0)
  );

create unique index if not exists email_outbox_reminder_once
  on public.email_outbox (invitation_id, reminder_number)
  where kind = 'reminder';

alter table public.partner_invitations
  add column if not exists reminders_stopped_at timestamptz,
  add column if not exists reminders_stopped_by text;

select cron.unschedule('supplier-reminders')
where exists (select 1 from cron.job where jobname = 'supplier-reminders');

select cron.schedule(
  'supplier-reminders',
  '*/15 * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'email_worker_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'email_worker_secret')
      ),
      body := '{"reminders": true}'::jsonb,
      timeout_milliseconds := 5000
    );
  $job$
);

notify pgrst, 'reload schema';
