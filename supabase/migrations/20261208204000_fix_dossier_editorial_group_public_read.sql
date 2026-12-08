-- Published series viewers can read localization labels for published dossiers only.
grant select on public.dossier_editorial_group to anon;
grant select on public.dossier_editorial_group_member to anon;

drop policy if exists dossier_editorial_group_public_read on public.dossier_editorial_group;
create policy dossier_editorial_group_public_read
  on public.dossier_editorial_group for select to anon, authenticated
  using (
    exists (
      select 1
      from public.dossier_editorial_group_member m
      join public.dossier d on d.id = m.dossier_id
      where m.group_id = dossier_editorial_group.id
        and d.status = 'published'
    )
  );

drop policy if exists dossier_editorial_group_member_public_read on public.dossier_editorial_group_member;
create policy dossier_editorial_group_member_public_read
  on public.dossier_editorial_group_member for select to anon, authenticated
  using (
    exists (
      select 1
      from public.dossier d
      where d.id = dossier_editorial_group_member.dossier_id
        and d.status = 'published'
    )
  );
