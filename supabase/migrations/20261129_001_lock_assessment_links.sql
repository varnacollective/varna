-- Lock assessment_links.
--
-- Suppliers open and submit their assessment through the server, which uses
-- the service role (it bypasses RLS). Nobody else may list or change links:
--   • the public (anon) key gets no access;
--   • signed-in superadmins may read (no writes from the browser);
--   • every other existing policy is dropped.

alter table public.assessment_links enable row level security;

revoke all on public.assessment_links from anon;
revoke insert, update, delete, truncate on public.assessment_links from authenticated;

do $$
declare
  pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'assessment_links'
  loop
    execute format('drop policy if exists %I on public.assessment_links', pol.policyname);
  end loop;
end $$;

create policy "Superadmins read assessment links" on public.assessment_links
  for select to authenticated
  using (private.is_superadmin());
