create table public.marketing_social_deliveries (
 id uuid primary key default gen_random_uuid(),
 draft_id uuid not null, revision timestamptz not null,
 network text not null check(network in ('instagram','linkedin')),
 approved_by uuid not null check(approved_by='fd3ceec1-0d99-4d7e-9793-284e342efe90'),
 account_id text not null, account_name text not null,
 title text not null, language text not null check(language in ('fr','en')),
 fingerprint text not null, created_at timestamptz not null default now(),
 state text not null default 'sending' check(state in ('sending','failed','unknown','published')),
 remote_id text, error_code integer,
 check(state<>'published' or remote_id is not null)
);
create unique index social_one_submission on public.marketing_social_deliveries(draft_id,network) where state<>'failed';
alter table public.marketing_social_deliveries enable row level security;
revoke all on public.marketing_social_deliveries from public,anon,authenticated;
grant select on public.marketing_social_deliveries to authenticated;
grant select,insert,update on public.marketing_social_deliveries to service_role;
create policy owner_history on public.marketing_social_deliveries for select to authenticated using ((select auth.uid())=approved_by and public.is_admin());
