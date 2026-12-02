-- Supplier help chat, round 2.
-- 1. Each saved question records what kind of reply it got, so the chat can
--    show the right buttons: an answer, "missing" (the page lists required
--    questions still unanswered), "off_topic", or a handoff to the team.
-- 2. Starter facts for all hotels. The team edits them on the Help page.

alter table public.supplier_questions add column if not exists reply_kind text;
update public.supplier_questions
  set reply_kind = case when status = 'open' or open_reason is not null then 'handoff' else 'answer' end
  where reply_kind is null;
alter table public.supplier_questions alter column reply_kind set not null;
alter table public.supplier_questions alter column reply_kind set default 'answer';
alter table public.supplier_questions drop constraint if exists supplier_questions_reply_kind_check;
alter table public.supplier_questions
  add constraint supplier_questions_reply_kind_check check (reply_kind in ('answer', 'missing', 'off_topic', 'handoff'));

-- created_at is staggered so the facts keep this order (F1, F2…).
insert into public.supplier_faq (client_id, question, answer, updated_by, created_at)
select null, f.question, f.answer, 'starter facts', now() + f.n * interval '1 millisecond'
from (values
  (1, 'Saving', 'Your answers save automatically as you type. You can close the page and come back any time.'),
  (2, 'Required questions', 'Questions marked * are required. You can submit once all of them are answered.'),
  (3, 'What is left to fill', 'The Review page lists any required questions you haven''t answered, with links to each one.'),
  (4, 'After submitting', 'You can''t change your answers after you submit, so check them on the Review page first.'),
  (5, 'File size and types', 'Files can be up to 10 MB each (PDF, photo, Word, Excel or CSV). Videos can be up to 50 MB (MP4, MOV or WebM).'),
  (6, 'When to upload documents', 'You can upload documents any time before you submit.'),
  (7, 'Videos bigger than 50 MB', 'In the craft section, for a video bigger than 50 MB, choose "Drive / YouTube Link" and paste a Google Drive, Dropbox or YouTube link instead.')
) as f(n, question, answer)
where not exists (
  select 1 from public.supplier_faq existing where existing.client_id is null and existing.question = f.question
)
order by f.n;
