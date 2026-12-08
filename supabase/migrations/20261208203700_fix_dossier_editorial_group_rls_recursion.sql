-- Break the RLS policy cycle between editorial groups and their members.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.can_manage_dossier_editorial_group(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.dossier_editorial_group g
    where g.id = p_group_id
      and (
        g.created_by_id = (select auth.uid())::text
        or public.is_admin()
      )
  );
$$;

revoke all on function private.can_manage_dossier_editorial_group(uuid) from public, anon;
grant execute on function private.can_manage_dossier_editorial_group(uuid) to authenticated;

drop policy if exists dossier_editorial_group_member_select on public.dossier_editorial_group_member;
create policy dossier_editorial_group_member_select
  on public.dossier_editorial_group_member
  for select to authenticated
  using (private.can_manage_dossier_editorial_group(group_id));

drop policy if exists dossier_editorial_group_member_insert on public.dossier_editorial_group_member;
create policy dossier_editorial_group_member_insert
  on public.dossier_editorial_group_member
  for insert to authenticated
  with check (private.can_manage_dossier_editorial_group(group_id));

drop policy if exists dossier_editorial_group_member_delete on public.dossier_editorial_group_member
  for delete to authenticated
  using (private.can_manage_dossier_editorial_group(group_id));
