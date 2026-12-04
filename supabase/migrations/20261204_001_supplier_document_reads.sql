-- Supplier documents read by AI to fill in assessment answers: one row per
-- read of one file. Kept as evidence (what the model answered, every try)
-- and to track AI cost per supplier and hotel. A file is read again only
-- when the instructions change (prompt_version) or the last read failed.
-- Only the server (service role) reads or writes this table.

create table if not exists public.supplier_document_reads (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.partner_invitations(id) on delete cascade,
  -- Hotel code (client_master); null for Varna Collective suppliers.
  client_id text,
  document_id uuid not null references public.partner_documents(id) on delete cascade,
  kind text not null check (kind in ('gst', 'udyam', 'certificates')),
  status text not null check (status in ('ok', 'wrong_kind', 'failed')),
  -- The answers the checked reading gives, by question key (see proposalsFrom).
  proposals jsonb not null default '[]'::jsonb,
  error text,
  executor text not null,
  provider text not null,
  model text,
  prompt_version text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  -- Every try: raw answer, tokens, time, problems found.
  attempts jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists supplier_document_reads_doc_idx
  on public.supplier_document_reads (document_id, prompt_version, created_at desc);
create index if not exists supplier_document_reads_invitation_idx
  on public.supplier_document_reads (invitation_id, created_at);
create index if not exists supplier_document_reads_client_idx
  on public.supplier_document_reads (client_id, created_at);

alter table public.supplier_document_reads enable row level security;
revoke all on public.supplier_document_reads from anon, authenticated;
