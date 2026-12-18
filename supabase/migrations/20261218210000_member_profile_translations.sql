-- Existing title and bio remain the original version for existing consumers.
alter table public.member_profile
  add column if not exists profile_translations jsonb;
