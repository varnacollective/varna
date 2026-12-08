-- Missing emails, asked of the hotel: a superadmin sends the hotel's contact
-- a link; on it the hotel downloads the missing-emails Excel, fills it in and
-- uploads it back, after signing in with an emailed code. Only hashes of the
-- link token, codes and session tokens are stored.
-- Read and written only by the server (service role): RLS on, no policies.

create table if not exists public.hotel_email_requests (
  id uuid primary key default gen_random_uuid(),
  client_id text not null,
  token_hash text not null unique,
  sent_to text not null,
  missing_count integer not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  -- The latest file the hotel sent back (kept as evidence) and what it did.
  returned_at timestamptz,
  returned_file_path text,
  returned_updated integer,
  returned_skipped integer
);

create index if not exists hotel_email_requests_client_idx
  on public.hotel_email_requests (client_id, created_at desc);

alter table public.hotel_email_requests enable row level security;
revoke all on public.hotel_email_requests from anon, authenticated;

-- The link alone doesn't open the page: the hotel asks for a 6-digit code,
-- emailed to the address the link was sent to. Same rules as supplier login.
create table if not exists public.hotel_login_codes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.hotel_email_requests(id) on delete cascade,
  code_hash text not null,
  salt text not null,
  tries int not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists hotel_login_codes_request_idx
  on public.hotel_login_codes (request_id, created_at desc);

create table if not exists public.hotel_sessions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.hotel_email_requests(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists hotel_sessions_request_idx
  on public.hotel_sessions (request_id);

alter table public.hotel_login_codes enable row level security;
alter table public.hotel_sessions enable row level security;
revoke all on public.hotel_login_codes from anon, authenticated;
revoke all on public.hotel_sessions from anon, authenticated;

-- One try on a code in a single statement (see supplier_login_use_try).
create or replace function public.hotel_login_use_try(p_code_id uuid, p_max_tries int, p_now timestamptz)
returns boolean
language sql
as $$
  with updated as (
    update public.hotel_login_codes
       set tries = tries + 1
     where id = p_code_id
       and used_at is null
       and expires_at > p_now
       and tries < p_max_tries
    returning 1
  )
  select exists (select 1 from updated);
$$;

revoke all on function public.hotel_login_use_try(uuid, int, timestamptz) from public, anon, authenticated;
grant execute on function public.hotel_login_use_try(uuid, int, timestamptz) to service_role;
