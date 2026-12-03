-- Supplier help chat: two more reply kinds. 'chat' is small talk (hi,
-- thanks); 'confirmed' is a typed yes or no to an offer to send a question
-- to the team.

alter table public.supplier_questions drop constraint if exists supplier_questions_reply_kind_check;
alter table public.supplier_questions
  add constraint supplier_questions_reply_kind_check
  check (reply_kind in ('answer', 'explain', 'chat', 'confirmed', 'missing', 'off_topic', 'offer', 'declined', 'handoff'));
