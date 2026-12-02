-- Supplier login: one-time codes emailed to the invited address, and the
-- sessions they start. Only hashes are stored. Only the server (service role)
-- reads or writes these tables.

create table if not exists public.supplier_login_codes (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.partner_invitations(id) on delete cascade,
  code_hash text not null,
  salt text not null,
  tries int not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists supplier_login_codes_invitation_idx
  on public.supplier_login_codes (invitation_id, created_at desc);

create table if not exists public.supplier_sessions (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.partner_invitations(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists supplier_sessions_invitation_idx
  on public.supplier_sessions (invitation_id);

alter table public.supplier_login_codes enable row level security;
alter table public.supplier_sessions enable row level security;
revoke all on public.supplier_login_codes from anon, authenticated;
revoke all on public.supplier_sessions from anon, authenticated;

-- Counts one try on a code in a single statement, so parallel guesses can't
-- get past the limit. False when the code is used, expired or out of tries.
create or replace function public.supplier_login_use_try(p_code_id uuid, p_max_tries int, p_now timestamptz)
returns boolean
language sql
as $$
  with updated as (
    update public.supplier_login_codes
       set tries = tries + 1
     where id = p_code_id
       and used_at is null
       and expires_at > p_now
       and tries < p_max_tries
    returning 1
  )
  select exists (select 1 from updated);
$$;

revoke all on function public.supplier_login_use_try(uuid, int, timestamptz) from public, anon, authenticated;
grant execute on function public.supplier_login_use_try(uuid, int, timestamptz) to service_role;
