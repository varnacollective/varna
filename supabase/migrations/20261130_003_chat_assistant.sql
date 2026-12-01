-- Chat assistant: the side panel on superadmin pages.
--
--   chat_sessions     one chat; private to the user who started it
--   chat_messages     every message in order, tool calls and results included
--                     (kept as evidence, with the model that wrote each one)
--   chat_actions      every change the assistant made or prepared: what to
--                     undo, or what waits for the user's Confirm
--   chat_attachments  files attached in the chat, before they become a list
--
-- Only the server (service role) reads and writes these tables; the public
-- key and signed-in users get nothing directly. Chats are kept until the
-- user deletes them.

create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  title text not null default 'New chat',
  -- Running summary of the messages the model no longer sees in full.
  summary text not null default '',
  summary_upto int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chat_sessions_by_user on public.chat_sessions (user_id, updated_at desc);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions(id) on delete cascade,
  seq int not null check (seq > 0),
  role text not null check (role in ('user', 'assistant')),
  -- 'event': a note from the dashboard (e.g. a list finished reading), not typed by the user.
  kind text not null default 'message' check (kind in ('message', 'event')),
  parts jsonb not null,
  -- Files attached to a user's message (id, name, size, kind), shown as chips.
  attachments jsonb not null default '[]'::jsonb,
  model text,
  prompt_version text,
  input_tokens int,
  output_tokens int,
  thinking_tokens int,
  raw_response text,
  created_at timestamptz not null default now(),
  unique (session_id, seq)
);

create table if not exists public.chat_actions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions(id) on delete cascade,
  user_id text not null,
  tool text not null,
  status text not null check (status in ('proposed', 'done', 'undone', 'cancelled', 'failed')),
  -- What the user sees on the card.
  summary text not null,
  args jsonb not null default '{}'::jsonb,
  -- What undoing needs (the values before the change).
  undo jsonb,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chat_actions_by_session on public.chat_actions (session_id, created_at);

create table if not exists public.chat_attachments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions(id) on delete cascade,
  user_id text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint not null,
  -- In the private list-uploads bucket, under chat/.
  storage_path text not null,
  -- Set once the file has been read as a supplier list.
  upload_id uuid references public.list_uploads(id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists chat_attachments_by_session on public.chat_attachments (session_id);

do $$
declare
  t text;
begin
  foreach t in array array['chat_sessions', 'chat_messages', 'chat_actions', 'chat_attachments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
