-- Email outbox: emails are queued here and sent by a server worker, so
-- sending never depends on a browser tab staying open.
--
--   queued       waiting to be sent (next_attempt_at says when)
--   sending      claimed by the worker, being sent now
--   sent         the mail server accepted it
--   failed       rejected for good, or still failing after 3 tries
--   needs_check  the worker stopped mid-send: it may or may not have gone
--                out, so a person checks instead of risking a second copy
--
-- Only the server (service role) reads and writes it. Signed-in superadmins
-- may read; the public key gets nothing.

create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.partner_invitations(id) on delete cascade,
  client_id text references public.client_master(client_id) on update cascade on delete set null,
  to_email text not null,
  subject text not null,
  html_body text not null,
  text_body text not null,
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'failed', 'needs_check')),
  attempts int not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One email in flight per invitation: the same invitation can never be
-- queued twice at once.
create unique index if not exists email_outbox_one_active
  on public.email_outbox (invitation_id)
  where status in ('queued', 'sending');

create index if not exists email_outbox_due
  on public.email_outbox (next_attempt_at, created_at)
  where status = 'queued';

create index if not exists email_outbox_sent_at
  on public.email_outbox (sent_at)
  where sent_at is not null;

alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon;
revoke insert, update, delete, truncate on public.email_outbox from authenticated;

drop policy if exists "Superadmins read the email outbox" on public.email_outbox;
create policy "Superadmins read the email outbox" on public.email_outbox
  for select to authenticated
  using (private.is_superadmin());

-- Only one worker sends at a time (one row, a lease that runs out by itself
-- if the worker dies).
create table if not exists public.email_outbox_worker (
  id int primary key default 1 check (id = 1),
  holder text,
  locked_until timestamptz not null default '-infinity'
);
insert into public.email_outbox_worker (id) values (1) on conflict (id) do nothing;

alter table public.email_outbox_worker enable row level security;
revoke all on public.email_outbox_worker from anon, authenticated;

-- Take or renew the lease. True when `p_holder` holds it afterwards.
create or replace function public.email_outbox_lease(p_holder text, p_seconds int)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with taken as (
    update public.email_outbox_worker
    set holder = p_holder,
        locked_until = now() + make_interval(secs => p_seconds)
    where id = 1
      and (holder = p_holder or locked_until < now())
    returning 1
  )
  select exists (select 1 from taken);
$$;

-- Give the lease back early, only if `p_holder` still holds it.
create or replace function public.email_outbox_release(p_holder text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.email_outbox_worker
  set holder = null, locked_until = '-infinity'
  where id = 1 and holder = p_holder;
$$;

-- Claim the next due email.
--   1. Emails stuck in 'sending' longer than `p_stale_seconds` become
--      'needs_check' (never re-sent automatically).
--   2. If `p_daily_limit` emails were sent (or are being sent) in the last
--      24 hours, nothing is claimed.
-- Returns { state: 'claimed', email } | { state: 'empty' }
--       | { state: 'waiting', next_at } | { state: 'daily_limit', next_at }.
create or replace function public.email_outbox_claim(p_daily_limit int, p_stale_seconds int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  used int;
  claimed public.email_outbox;
  next_due timestamptz;
  oldest_sent timestamptz;
begin
  -- One claim at a time, so the daily count can't be raced.
  perform pg_advisory_xact_lock(hashtext('public.email_outbox_claim'));

  update public.email_outbox
  set status = 'needs_check',
      last_error = 'The worker stopped while sending this email. Check whether it arrived before sending again.',
      updated_at = now()
  where status = 'sending'
    and claimed_at < now() - make_interval(secs => p_stale_seconds);

  select count(*) into used
  from public.email_outbox
  where status = 'sending'
     or (sent_at is not null and sent_at > now() - interval '24 hours');

  if used >= p_daily_limit then
    select min(sent_at) into oldest_sent
    from public.email_outbox
    where sent_at > now() - interval '24 hours';
    return jsonb_build_object(
      'state', 'daily_limit',
      'next_at', coalesce(oldest_sent + interval '24 hours', now() + interval '1 hour')
    );
  end if;

  update public.email_outbox
  set status = 'sending',
      claimed_at = now(),
      attempts = attempts + 1,
      updated_at = now()
  where id = (
    select id from public.email_outbox
    where status = 'queued' and next_attempt_at <= now()
    order by next_attempt_at, created_at
    limit 1
    for update skip locked
  )
  returning * into claimed;

  if claimed.id is not null then
    return jsonb_build_object('state', 'claimed', 'email', to_jsonb(claimed));
  end if;

  select min(next_attempt_at) into next_due
  from public.email_outbox
  where status = 'queued';

  if next_due is null then
    return jsonb_build_object('state', 'empty');
  end if;
  return jsonb_build_object('state', 'waiting', 'next_at', next_due);
end;
$$;

revoke all on function public.email_outbox_lease(text, int) from public, anon, authenticated;
revoke all on function public.email_outbox_release(text) from public, anon, authenticated;
revoke all on function public.email_outbox_claim(int, int) from public, anon, authenticated;
grant execute on function public.email_outbox_lease(text, int) to service_role;
grant execute on function public.email_outbox_release(text) to service_role;
grant execute on function public.email_outbox_claim(int, int) to service_role;
