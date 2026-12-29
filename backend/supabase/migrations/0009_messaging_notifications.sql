-- Migration 0009: Messaging (conversations, messages) and notifications

create table public.conversations (
  id uuid primary key default uuid_generate_v4(),
  -- Canonical ordering guarantees one conversation per user pair
  participant_low uuid not null references public.users (id) on delete cascade,
  participant_high uuid not null references public.users (id) on delete cascade,
  -- Optional booking context
  booking_id uuid references public.bookings (id) on delete set null,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (participant_low, participant_high),
  check (participant_low < participant_high)
);

create table public.messages (
  id uuid primary key default uuid_generate_v4(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.users (id) on delete cascade,
  content text check (content is null or char_length(content) <= 4000),
  message_type text not null default 'text'
    check (message_type in ('text', 'image', 'file', 'system')),
  attachment_url text,
  is_read boolean not null default false,
  read_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

-- Per-user read state for conversations (unread badges)
create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table public.notifications (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.users (id) on delete cascade,
  type text not null,
  title_fr text not null,
  body_fr text,
  data jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- APNs device tokens
create table public.push_tokens (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.users (id) on delete cascade,
  token text not null unique,
  platform text not null default 'ios' check (platform in ('ios', 'web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

create trigger trg_push_tokens_updated_at
  before update on public.push_tokens
  for each row execute function public.set_updated_at();

-- Keep conversation.last_message_at in sync
create or replace function public.touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations
  set last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

create trigger trg_messages_touch_conversation
  after insert on public.messages
  for each row execute function public.touch_conversation();

-- ---------------------------------------------------------------------------
-- Row Level Security — reads for participants; writes via backend only.
-- ---------------------------------------------------------------------------
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_reads enable row level security;
alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;

create policy "conversations_select_participants" on public.conversations
  for select using (
    participant_low = auth.uid()
    or participant_high = auth.uid()
    or public.is_admin()
  );

create policy "messages_select_participants" on public.messages
  for select using (
    deleted_at is null
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.participant_low = auth.uid()
             or c.participant_high = auth.uid()
             or public.is_admin())
    )
  );

create policy "conversation_reads_cud_own" on public.conversation_reads
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "notifications_select_own" on public.notifications
  for select using (user_id = auth.uid());

create policy "notifications_update_own" on public.notifications
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "push_tokens_cud_own" on public.push_tokens
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index idx_conversations_participant_low on public.conversations (participant_low);
create index idx_conversations_participant_high on public.conversations (participant_high);
create index idx_messages_conversation_created on public.messages (conversation_id, created_at);
create index idx_notifications_user_unread on public.notifications (user_id, is_read, created_at desc);
create index idx_push_tokens_user on public.push_tokens (user_id);