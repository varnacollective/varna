-- Where a chat lives: the side panel, or claude.ai through the connector.
-- Each user has one hidden "claude" chat that holds what Claude did (for Undo
-- and Confirm); it is not listed under Past chats.
alter table public.chat_sessions
  add column if not exists source text not null default 'panel'
  check (source in ('panel', 'claude'));

create unique index if not exists chat_sessions_one_claude_per_user
  on public.chat_sessions (user_id) where source = 'claude';
