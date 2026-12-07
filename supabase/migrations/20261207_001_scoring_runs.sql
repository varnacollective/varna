-- Sutra score reviews: one row per scoring of a submitted assessment.
-- Stores only what can't be recalculated: the AI's document exams and
-- judgements (with every try, model and cost, as evidence), the reviewer's
-- registry checks and edits, and the approved inputs and score. Everything
-- else (grades, proposals, the score) is recalculated by code on each view.
-- Only the server (service role) reads or writes this table.

create table if not exists public.scoring_runs (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.partner_invitations(id) on delete cascade,
  -- Hotel code (client_master); null for Varna Collective suppliers.
  client_id text,
  status text not null default 'running' check (status in ('running', 'ready', 'failed', 'approved')),
  framework_version text not null,
  -- Per uploaded file: { documentId, fileId, fileName, documents (null = unreadable) }.
  exams jsonb not null default '[]'::jsonb,
  -- The AI's judgements (E1, E3, C1–C3, product certification, illegal sources); null if not run.
  judgement jsonb,
  -- Every AI task run: type, prompt version, executor, provider, model, tokens, tries, problems.
  ai_runs jsonb not null default '[]'::jsonb,
  cost_usd numeric not null default 0,
  error text,
  -- The reviewer's work.
  registry_results jsonb not null default '[]'::jsonb,
  edits jsonb not null default '{}'::jsonb,
  approved_inputs jsonb,
  approved_score jsonb,
  approval_note text,
  approved_by text,
  approved_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists scoring_runs_invitation_idx on public.scoring_runs (invitation_id, created_at desc);
create index if not exists scoring_runs_client_idx on public.scoring_runs (client_id, created_at);

alter table public.scoring_runs enable row level security;
revoke all on public.scoring_runs from anon, authenticated;
