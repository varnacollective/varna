-- Missing emails, asked of the hotel: a superadmin sends the hotel's contact
-- a link; on it the hotel downloads the missing-emails Excel, fills it in and
-- uploads it back. Only a hash of the link's token is stored.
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
