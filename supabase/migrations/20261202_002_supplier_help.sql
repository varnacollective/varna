-- Supplier help chat: FAQ, questions (with AI usage and cost), settings and
-- per-hotel budgets. Only the server (service role) reads or writes these.
-- Hotels are client_master codes (e.g. CLT-001); null means "No hotel" for
-- questions and "all hotels" for FAQ entries.

create table if not exists public.supplier_help_settings (
  id int primary key default 1 check (id = 1),
  ai_enabled boolean not null default false,
  notify_emails text[] not null default '{}',
  supplier_daily_questions int not null default 20 check (supplier_daily_questions between 1 and 1000),
  supplier_total_questions int not null default 100 check (supplier_total_questions between 1 and 10000),
  max_question_chars int not null default 500 check (max_question_chars between 50 and 5000),
  hotel_monthly_usd numeric(10, 2) not null default 5 check (hotel_monthly_usd >= 0),
  overall_monthly_usd numeric(10, 2) not null default 20 check (overall_monthly_usd >= 0),
  input_usd_per_million numeric(10, 4) check (input_usd_per_million >= 0),
  output_usd_per_million numeric(10, 4) check (output_usd_per_million >= 0),
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.supplier_help_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.supplier_help_budgets (
  client_id text primary key references public.client_master(client_id) on delete cascade,
  monthly_usd numeric(10, 2) not null check (monthly_usd >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.supplier_faq (
  id uuid primary key default gen_random_uuid(),
  client_id text references public.client_master(client_id) on delete cascade,
  question text not null check (length(question) between 1 and 500),
  answer text not null check (length(answer) between 1 and 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text
);
create index if not exists supplier_faq_client_idx on public.supplier_faq (client_id);

create table if not exists public.supplier_questions (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.partner_invitations(id) on delete cascade,
  client_id text,
  question text not null,
  question_hash text not null,
  faq_version text not null,
  status text not null check (status in ('answered', 'open')),
  answer text,
  source text check (source in ('ai', 'cache', 'team')),
  faq_ids text[] not null default '{}',
  open_reason text,
  model text,
  prompt_version text,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  ai_attempts jsonb,
  replied_at timestamptz,
  replied_by text,
  reply_emailed boolean,
  created_at timestamptz not null default now()
);
create index if not exists supplier_questions_invitation_idx on public.supplier_questions (invitation_id, created_at);
create index if not exists supplier_questions_client_idx on public.supplier_questions (client_id, created_at);
create index if not exists supplier_questions_open_idx on public.supplier_questions (created_at) where status = 'open';
create index if not exists supplier_questions_hash_idx on public.supplier_questions (question_hash, faq_version);

do $$
declare t text;
begin
  foreach t in array array['supplier_help_settings', 'supplier_help_budgets', 'supplier_faq', 'supplier_questions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- What one question may use: the supplier's counts and the month's spend.
create or replace function public.supplier_help_usage(
  p_invitation_id uuid, p_client_id text, p_day_start timestamptz, p_month_start timestamptz
) returns jsonb
language sql stable
as $$
  select jsonb_build_object(
    'supplier_today', (select count(*) from public.supplier_questions
                        where invitation_id = p_invitation_id and created_at >= p_day_start),
    'supplier_total', (select count(*) from public.supplier_questions where invitation_id = p_invitation_id),
    'hotel_month_usd', (select coalesce(sum(cost_usd), 0) from public.supplier_questions
                         where client_id is not distinct from p_client_id and created_at >= p_month_start),
    'overall_month_usd', (select coalesce(sum(cost_usd), 0) from public.supplier_questions
                           where created_at >= p_month_start),
    'hotel_budget_usd', (select monthly_usd from public.supplier_help_budgets where client_id = p_client_id)
  );
$$;

-- This month's spend and questions per hotel, for the settings page.
create or replace function public.supplier_help_spend(p_month_start timestamptz)
returns table (client_id text, questions bigint, ai_questions bigint, cost_usd numeric)
language sql stable
as $$
  select q.client_id, count(*), count(*) filter (where q.source = 'ai' or q.model is not null), coalesce(sum(q.cost_usd), 0)
    from public.supplier_questions q
   where q.created_at >= p_month_start
   group by q.client_id;
$$;

revoke all on function public.supplier_help_usage(uuid, text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.supplier_help_spend(timestamptz) from public, anon, authenticated;
grant execute on function public.supplier_help_usage(uuid, text, timestamptz, timestamptz) to service_role;
grant execute on function public.supplier_help_spend(timestamptz) to service_role;
