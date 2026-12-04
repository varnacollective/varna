-- One AI budget for everything a supplier uses: the help chat and document
-- reading count toward the same hotel and overall monthly budgets, and each
-- supplier has an AI allowance in total (help chat + reading).

-- Document reading can be switched off on its own (the help chat has ai_enabled).
alter table public.supplier_help_settings
  add column if not exists document_reading_enabled boolean not null default true;

-- What each document read cost (every try), in US dollars.
alter table public.supplier_document_reads
  add column if not exists cost_usd numeric(12, 6) not null default 0;

-- Reads made before costs were recorded (all Flash-Lite: $0.30 in, $2.50 out per 1M tokens).
update public.supplier_document_reads
   set cost_usd = (input_tokens * 0.30 + output_tokens * 2.50) / 1000000
 where cost_usd = 0 and (input_tokens > 0 or output_tokens > 0) and attempts::text ilike '%flash-lite%';

-- Most AI spend for one supplier, ever. ~1¢ is a normal supplier; this leaves room for retries and questions.
alter table public.supplier_help_settings
  add column if not exists supplier_total_usd numeric(10, 2) not null default 0.25 check (supplier_total_usd >= 0);

-- Budgets now cover document reading too.
alter table public.supplier_help_settings alter column hotel_monthly_usd set default 10;
alter table public.supplier_help_settings alter column overall_monthly_usd set default 50;
update public.supplier_help_settings
   set hotel_monthly_usd = 10, overall_monthly_usd = 50
 where id = 1 and hotel_monthly_usd = 5 and overall_monthly_usd = 20;

-- What one AI call may use: the supplier's counts and spend, and the month's spend.
create or replace function public.supplier_help_usage(
  p_invitation_id uuid, p_client_id text, p_day_start timestamptz, p_month_start timestamptz
) returns jsonb
language sql stable
as $$
  select jsonb_build_object(
    'supplier_today', (select count(*) from public.supplier_questions
                        where invitation_id = p_invitation_id and created_at >= p_day_start),
    'supplier_total', (select count(*) from public.supplier_questions where invitation_id = p_invitation_id),
    'supplier_usd', (select coalesce(sum(cost_usd), 0) from public.supplier_questions where invitation_id = p_invitation_id)
                  + (select coalesce(sum(cost_usd), 0) from public.supplier_document_reads where invitation_id = p_invitation_id),
    'hotel_month_usd', (select coalesce(sum(cost_usd), 0) from public.supplier_questions
                         where client_id is not distinct from p_client_id and created_at >= p_month_start)
                     + (select coalesce(sum(cost_usd), 0) from public.supplier_document_reads
                         where client_id is not distinct from p_client_id and created_at >= p_month_start),
    'overall_month_usd', (select coalesce(sum(cost_usd), 0) from public.supplier_questions where created_at >= p_month_start)
                       + (select coalesce(sum(cost_usd), 0) from public.supplier_document_reads where created_at >= p_month_start),
    'hotel_budget_usd', (select monthly_usd from public.supplier_help_budgets where client_id = p_client_id)
  );
$$;

-- This month's AI use and spend per hotel, for the settings page.
drop function if exists public.supplier_help_spend(timestamptz);
create function public.supplier_help_spend(p_month_start timestamptz)
returns table (client_id text, questions bigint, ai_questions bigint, documents_read bigint, cost_usd numeric)
language sql stable
as $$
  select t.client_id, sum(t.questions)::bigint, sum(t.ai_questions)::bigint, sum(t.documents_read)::bigint, sum(t.cost_usd)
    from (
      select q.client_id, count(*) as questions,
             count(*) filter (where q.source = 'ai' or q.model is not null) as ai_questions,
             0::bigint as documents_read, coalesce(sum(q.cost_usd), 0) as cost_usd
        from public.supplier_questions q
       where q.created_at >= p_month_start
       group by q.client_id
      union all
      select r.client_id, 0, 0, count(*), coalesce(sum(r.cost_usd), 0)
        from public.supplier_document_reads r
       where r.created_at >= p_month_start
       group by r.client_id
    ) t
   group by t.client_id;
$$;

revoke all on function public.supplier_help_usage(uuid, text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.supplier_help_spend(timestamptz) from public, anon, authenticated;
grant execute on function public.supplier_help_usage(uuid, text, timestamptz, timestamptz) to service_role;
grant execute on function public.supplier_help_spend(timestamptz) to service_role;
