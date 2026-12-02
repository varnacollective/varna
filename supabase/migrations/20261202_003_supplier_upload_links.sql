-- Supplier uploads: every one-time upload link handed out, so the server can
-- cap how much one supplier uploads and delete files whose upload was never
-- finished. Only the server (service role) reads or writes this table.

create table if not exists public.supplier_upload_links (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.partner_invitations(id) on delete cascade,
  path text not null unique,
  claimed_size bigint not null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  removed_at timestamptz
);
create index if not exists supplier_upload_links_invitation_idx
  on public.supplier_upload_links (invitation_id, created_at desc);
create index if not exists supplier_upload_links_open_idx
  on public.supplier_upload_links (created_at)
  where finished_at is null and removed_at is null;

alter table public.supplier_upload_links enable row level security;
revoke all on public.supplier_upload_links from anon, authenticated;

-- Checks the limits and records the link in one step. A lock per invitation
-- means parallel requests can't all pass the same check. Returns 'ok' or the
-- limit that was hit. p_stored_* describe the files already in storage.
create or replace function public.supplier_upload_reserve(
  p_invitation_id uuid,
  p_path text,
  p_size bigint,
  p_now timestamptz,
  p_stored_files int,
  p_stored_bytes bigint,
  p_max_files int,
  p_max_bytes bigint,
  p_max_links_per_hour int,
  p_max_open int,
  p_open_minutes int
)
returns text
language plpgsql
as $$
declare
  v_last_hour int;
  v_open int;
  v_open_bytes bigint;
begin
  perform pg_advisory_xact_lock(hashtext('supplier_upload:' || p_invitation_id::text));

  select count(*) into v_last_hour
  from public.supplier_upload_links
  where invitation_id = p_invitation_id and created_at > p_now - interval '1 hour';
  if v_last_hour >= p_max_links_per_hour then return 'links_per_hour'; end if;

  select count(*), coalesce(sum(claimed_size), 0) into v_open, v_open_bytes
  from public.supplier_upload_links
  where invitation_id = p_invitation_id
    and finished_at is null and removed_at is null
    and created_at > p_now - make_interval(mins => p_open_minutes);
  if v_open >= p_max_open then return 'open_uploads'; end if;
  if p_stored_files + v_open >= p_max_files then return 'files'; end if;
  if p_stored_bytes + v_open_bytes + p_size > p_max_bytes then return 'bytes'; end if;

  insert into public.supplier_upload_links (invitation_id, path, claimed_size, created_at)
  values (p_invitation_id, p_path, p_size, p_now);
  return 'ok';
end;
$$;

revoke all on function public.supplier_upload_reserve(uuid, text, bigint, timestamptz, int, bigint, int, bigint, int, int, int) from public, anon, authenticated;
grant execute on function public.supplier_upload_reserve(uuid, text, bigint, timestamptz, int, bigint, int, bigint, int, int, int) to service_role;
