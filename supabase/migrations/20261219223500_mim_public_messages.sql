-- Isolate the opted-in reader discussion from existing members' conversations.
create table public.mim_public_message (
  id uuid primary key default gen_random_uuid(),
  created_date timestamptz not null default now(),
  salon text not null check (salon ~ '^mim_public_.+'),
  created_by_id text,
  session_id text,
  sender_identifier text not null check (length(trim(sender_identifier)) > 0),
  content text not null check (length(trim(content)) between 1 and 4000),
  check ((created_by_id is null) <> (session_id is null))
);
create index mim_public_message_room_date on public.mim_public_message(salon,created_date desc);
alter table public.mim_public_message enable row level security;
revoke all on public.mim_public_message from public, anon, authenticated, service_role;
grant select,insert on public.mim_public_message to service_role;

-- The author may resolve a signed-in participant for private replies, never a guest.
grant select (id,salon,created_by_id) on public.mim_public_message to authenticated;
create policy mim_author_reply_lookup on public.mim_public_message for select to authenticated
  using (created_by_id is not null and exists (
    select 1 from public.dossier d
    where 'mim_public_' || d.id = mim_public_message.salon
      and d.created_by_id = (select auth.uid())::text
      and d.mobile_enabled and d.status='published'
  ));
