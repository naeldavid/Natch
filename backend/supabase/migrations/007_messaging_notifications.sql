-- Migration 007: Messaging and notifications

-- Conversations
create table public.conversations (
  id uuid default uuid_generate_v4() primary key,
  participant1_id uuid references public.users(id) on delete cascade not null,
  participant2_id uuid references public.users(id) on delete cascade not null,
  provider_id uuid references public.provider_profiles(id),
  customer_id uuid references public.users(id),
  last_message_at timestamp with time zone,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Messages
create table public.messages (
  id uuid default uuid_generate_v4() primary key,
  conversation_id uuid references public.conversations(id) on delete cascade not null,
  sender_id uuid references public.users(id) on delete cascade not null,
  content text not null,
  message_type text not null check (message_type in ('text', 'image', 'file')) default 'text',
  attachment_url text,
  is_read boolean default false,
  created_at timestamp with time zone default now()
);

-- Notifications
create table public.notifications (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.users(id) on delete cascade not null,
  type text not null,
  title_fr text not null,
  body_fr text,
  data jsonb default '{}'::jsonb,
  is_read boolean default false,
  read_at timestamp with time zone,
  created_at timestamp with time zone default now()
);

-- Enable RLS
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;

-- RLS Policies
create policy "Users can view their own conversations" on public.conversations
  for select using (auth.uid() = participant1_id or auth.uid() = participant2_id);

create policy "Participants can send messages" on public.messages
  for insert with check (auth.uid() = sender_id);

create policy "Users can view messages in their conversations" on public.messages
  for select using (
    auth.uid() = sender_id or
    auth.uid() = (select participant1_id from conversations where id = conversation_id) or
    auth.uid() = (select participant2_id from conversations where id = conversation_id)
  );

create policy "Users can view their own notifications" on public.notifications
  for select using (auth.uid() = user_id);

create policy "Users can update their own notifications" on public.notifications
  for update using (auth.uid() = user_id);

-- Indexes
create index idx_conversations_participant1 on public.conversations(participant1_id);
create index idx_conversations_participant2 on public.conversations(participant2_id);
create index idx_messages_conversation on public.messages(conversation_id);
create index idx_messages_sender on public.messages(sender_id);
create index idx_notifications_user on public.notifications(user_id);
create index idx_notifications_unread on public.notifications(user_id, is_read);
