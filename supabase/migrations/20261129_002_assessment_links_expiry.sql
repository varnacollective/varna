-- Assessment links expire 90 days after they are created.
--
-- The live table never had expires_at, although the code reads and writes it
-- (creating links and checking them failed). Existing links get the same rule:
-- created_at + 90 days. New links default to 90 days from now.

alter table public.assessment_links
  add column if not exists expires_at timestamptz;

update public.assessment_links
  set expires_at = coalesce(created_at, now()) + interval '90 days'
  where expires_at is null;

alter table public.assessment_links
  alter column expires_at set default now() + interval '90 days',
  alter column expires_at set not null;

-- Signed-in users only read (superadmins, through the policy).
revoke trigger, references on public.assessment_links from authenticated;
