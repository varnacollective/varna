-- Existing suppliers: a supplier who has already submitted an assessment
-- (for any hotel) gets the existing-supplier email, and on the form can copy
-- their latest submitted answers and documents into the new one, or start fresh.

alter table public.partner_invitations
  add column if not exists copy_from uuid references public.partner_invitations(id) on delete set null,
  add column if not exists copy_choice text,
  add column if not exists copy_decided_at timestamptz;
alter table public.partner_invitations drop constraint if exists partner_invitations_copy_choice_check;
alter table public.partner_invitations
  add constraint partner_invitations_copy_choice_check check (copy_choice in ('copy', 'fresh'));

create index if not exists partner_invitations_email_idx on public.partner_invitations (lower(contact_email));

-- When this list row's email last submitted an assessment (not counting the
-- row's own invitation), or null. Read as the column "on_varna", so every
-- page that lists suppliers shows it live.
create or replace function public.on_varna(s public.list_upload_suppliers)
returns timestamptz
language sql
stable
set search_path = public
as $$
  select max(coalesce(r.submitted_at, i.created_at))
  from public.partner_invitations i
  left join public.partner_form_responses r on r.invitation_id = i.id and r.status = 'submitted'
  where s.email is not null
    and lower(i.contact_email) = lower(trim(s.email))
    and i.status in ('submitted', 'registration_completed')
    and i.id is distinct from s.invitation_id
$$;

revoke execute on function public.on_varna(public.list_upload_suppliers) from public, anon, authenticated;
grant execute on function public.on_varna(public.list_upload_suppliers) to service_role;

notify pgrst, 'reload schema';
