-- Supplier help chat, round 3.
-- 1. When the chat can't answer, it asks the supplier before sending the
--    question to the team ('offer'); 'declined' is a "no thanks", and
--    'confirmed' is a typed yes or no. The chat also explains form questions
--    and terms ('explain') and answers small talk ('chat').
-- 2. Facts apply to every hotel: the per-hotel option is removed.

alter table public.supplier_questions drop constraint if exists supplier_questions_reply_kind_check;
alter table public.supplier_questions
  add constraint supplier_questions_reply_kind_check
  check (reply_kind in ('answer', 'explain', 'chat', 'confirmed', 'missing', 'off_topic', 'offer', 'declined', 'handoff'));

-- Hotel-specific facts would otherwise start showing for every hotel.
delete from public.supplier_faq where client_id is not null;
drop index if exists public.supplier_faq_client_idx;
alter table public.supplier_faq drop column if exists client_id;
