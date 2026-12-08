-- Link language editions of the same production without linking their creative content.
-- Only FR/EN editorial descriptions synchronize. Narration and visual media remain dossier-local.

create table if not exists public.dossier_editorial_group (
  id uuid primary key default gen_random_uuid(),
  created_by_id text not null,
  localized_names_enabled boolean not null default false,
  localized_names jsonb not null default '[]'::jsonb
    check (jsonb_typeof(localized_names) = 'array'),
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now()
);

create table if not exists public.dossier_editorial_group_member (
  group_id uuid not null references public.dossier_editorial_group(id) on delete cascade,
  dossier_id text not null references public.dossier(id) on delete cascade,
  created_date timestamptz not null default now(),
  primary key (group_id, dossier_id),
  unique (dossier_id)
);

create unique index if not exists dossier_page_editorial_presentation_unique
  on public.dossier_page (dossier_id)
  where page_type = 'editorial_presentation';

alter table public.dossier_editorial_group enable row level security;
alter table public.dossier_editorial_group_member enable row level security;

grant select, insert, update, delete on public.dossier_editorial_group to authenticated;
grant select, insert, delete on public.dossier_editorial_group_member to authenticated;

drop policy if exists dossier_editorial_group_select on public.dossier_editorial_group;
create policy dossier_editorial_group_select on public.dossier_editorial_group
for select to authenticated using (created_by_id = (select auth.uid())::text or public.is_admin());

drop policy if exists dossier_editorial_group_insert on public.dossier_editorial_group;
create policy dossier_editorial_group_insert on public.dossier_editorial_group
for insert to authenticated with check (created_by_id = (select auth.uid())::text or public.is_admin());

drop policy if exists dossier_editorial_group_update on public.dossier_editorial_group;
create policy dossier_editorial_group_update on public.dossier_editorial_group
for update to authenticated using (created_by_id = (select auth.uid())::text or public.is_admin())
with check (created_by_id = (select auth.uid())::text or public.is_admin());

drop policy if exists dossier_editorial_group_delete on public.dossier_editorial_group;
create policy dossier_editorial_group_delete on public.dossier_editorial_group
for delete to authenticated using (created_by_id = (select auth.uid())::text or public.is_admin());

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.can_manage_dossier_editorial_group(p_group_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.dossier_editorial_group g
    where g.id = p_group_id
      and (g.created_by_id = (select auth.uid())::text or public.is_admin())
  );
$$;
revoke all on function private.can_manage_dossier_editorial_group(uuid) from public, anon;
grant execute on function private.can_manage_dossier_editorial_group(uuid) to authenticated;

drop policy if exists dossier_editorial_group_member_select on public.dossier_editorial_group_member;
create policy dossier_editorial_group_member_select on public.dossier_editorial_group_member
for select to authenticated using (private.can_manage_dossier_editorial_group(group_id));

drop policy if exists dossier_editorial_group_member_insert on public.dossier_editorial_group_member;
create policy dossier_editorial_group_member_insert on public.dossier_editorial_group_member
for insert to authenticated with check (private.can_manage_dossier_editorial_group(group_id));

drop policy if exists dossier_editorial_group_member_delete on public.dossier_editorial_group_member;
create policy dossier_editorial_group_member_delete on public.dossier_editorial_group_member
for delete to authenticated using (private.can_manage_dossier_editorial_group(group_id));

grant select on public.dossier_editorial_group to anon;
grant select on public.dossier_editorial_group_member to anon;

drop policy if exists dossier_editorial_group_public_read on public.dossier_editorial_group;
create policy dossier_editorial_group_public_read on public.dossier_editorial_group
for select to anon, authenticated using (
  exists (
    select 1 from public.dossier_editorial_group_member m
    join public.dossier d on d.id = m.dossier_id
    where m.group_id = dossier_editorial_group.id and d.status = 'published'
  )
);

drop policy if exists dossier_editorial_group_member_public_read on public.dossier_editorial_group_member;
create policy dossier_editorial_group_member_public_read on public.dossier_editorial_group_member
for select to anon, authenticated using (
  exists (select 1 from public.dossier d where d.id = dossier_editorial_group_member.dossier_id and d.status = 'published')
);

drop trigger if exists set_dossier_editorial_group_updated_date on public.dossier_editorial_group;
create trigger set_dossier_editorial_group_updated_date before update on public.dossier_editorial_group
for each row execute function public.set_updated_date();

create or replace function public.create_dossier_editorial_group(p_dossier_ids text[])
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_group_id uuid;
  v_count integer;
  v_unique_count integer;
  v_existing_count integer;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_dossier_ids is null or coalesce(array_length(p_dossier_ids, 1), 0) < 2 then
    raise exception 'At least two productions are required';
  end if;
  select count(*), count(distinct item) into v_count, v_unique_count from unnest(p_dossier_ids) as ids(item);
  if v_count <> v_unique_count then raise exception 'Duplicate productions are not allowed'; end if;
  select count(*) into v_existing_count from public.dossier d where d.id = any(p_dossier_ids);
  if v_existing_count <> v_count then raise exception 'One or more productions were not found'; end if;
  if not public.is_admin() and exists (
    select 1 from public.dossier d where d.id = any(p_dossier_ids)
    and not (d.created_by_id = auth.uid()::text or lower(coalesce(d.created_by, '')) = v_email)
  ) then raise exception 'You can only link productions you own'; end if;
  if exists (select 1 from public.dossier_editorial_group_member m where m.dossier_id = any(p_dossier_ids)) then
    raise exception 'A production is already linked to another editorial group';
  end if;
  insert into public.dossier_editorial_group(created_by_id) values(auth.uid()::text) returning id into v_group_id;
  insert into public.dossier_editorial_group_member(group_id,dossier_id)
  select v_group_id,item from unnest(p_dossier_ids) as ids(item);
  return v_group_id;
end;
$$;

create or replace function public.remove_dossier_editorial_group_member(p_group_id uuid,p_dossier_id text)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_group_owner text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select g.created_by_id into v_group_owner from public.dossier_editorial_group g where g.id=p_group_id for update;
  if v_group_owner is null then raise exception 'Editorial group not found'; end if;
  if not public.is_admin() and v_group_owner <> auth.uid()::text then raise exception 'You cannot manage this editorial group'; end if;
  delete from public.dossier_editorial_group_member where group_id=p_group_id and dossier_id=p_dossier_id;
  if not found then raise exception 'Linked production not found'; end if;
end;
$$;

create or replace function public.save_dossier_editorial_sheet(p_dossier_id text,p_content text,p_media_url text,p_images jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_group_id uuid;
  v_dossier_ids text[];
  v_target_id text;
  v_title text;
  v_original_language text;
  v_existing_content text;
  v_existing_json jsonb;
  v_incoming jsonb;
  v_new_content jsonb;
  v_local_fr_audio text;
  v_local_en_audio text;
  v_local_media_url text;
  v_local_images jsonb;
  v_page_exists boolean;
  v_count integer := 0;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not public.is_admin() and not exists (
    select 1 from public.dossier d where d.id=p_dossier_id
    and (d.created_by_id=auth.uid()::text or lower(coalesce(d.created_by,''))=v_email)
  ) then raise exception 'You cannot edit this production'; end if;

  begin
    v_incoming := coalesce(nullif(p_content,''),'{}')::jsonb;
  exception when others then raise exception 'Editorial description payload must be valid JSON'; end;
  if jsonb_typeof(v_incoming) <> 'object' then raise exception 'Editorial description payload must be a JSON object'; end if;

  select m.group_id into v_group_id from public.dossier_editorial_group_member m where m.dossier_id=p_dossier_id;
  if v_group_id is null then v_dossier_ids := array[p_dossier_id];
  else
    select array_agg(m.dossier_id order by m.dossier_id) into v_dossier_ids
    from public.dossier_editorial_group_member m where m.group_id=v_group_id;
  end if;

  if not public.is_admin() and exists (
    select 1 from public.dossier d where d.id=any(v_dossier_ids)
    and not (d.created_by_id=auth.uid()::text or lower(coalesce(d.created_by,''))=v_email)
  ) then raise exception 'All linked productions must be owned by you to synchronize their editorial descriptions'; end if;

  foreach v_target_id in array v_dossier_ids loop
    select d.title,d.original_language into v_title,v_original_language from public.dossier d where d.id=v_target_id;
    if not found then raise exception 'A linked production no longer exists'; end if;

    select p.content,p.media_url,p.images into v_existing_content,v_local_media_url,v_local_images
    from public.dossier_page p where p.dossier_id=v_target_id and p.page_type='editorial_presentation' for update;
    v_page_exists := found;

    if v_page_exists then
      begin
        v_existing_json := coalesce(nullif(v_existing_content,''),'{}')::jsonb;
        if jsonb_typeof(v_existing_json)<>'object' then v_existing_json := '{}'::jsonb; end if;
      exception when others then
        v_existing_json := jsonb_build_object('version',1,
          'frText',case when v_original_language='fr' then coalesce(v_existing_content,'') else '' end,
          'enText',case when v_original_language='en' then coalesce(v_existing_content,'') else '' end);
      end;
      v_local_fr_audio := coalesce(v_existing_json->>'frAudioUrl','');
      v_local_en_audio := coalesce(v_existing_json->>'enAudioUrl','');
      v_local_media_url := coalesce(v_local_media_url,'');
      v_local_images := coalesce(v_local_images,'[]'::jsonb);
    else
      v_existing_json := '{}'::jsonb;
      v_local_fr_audio := '';
      v_local_en_audio := '';
      v_local_media_url := '';
      v_local_images := '[]'::jsonb;
    end if;

    if v_target_id=p_dossier_id then
      v_local_fr_audio := coalesce(v_incoming->>'frAudioUrl',v_local_fr_audio);
      v_local_en_audio := coalesce(v_incoming->>'enAudioUrl',v_local_en_audio);
      v_local_media_url := coalesce(p_media_url,'');
      v_local_images := coalesce(p_images,'[]'::jsonb);
    end if;

    v_new_content := jsonb_set(v_existing_json,'{version}','1'::jsonb,true);
    v_new_content := jsonb_set(v_new_content,'{frText}',to_jsonb(coalesce(v_incoming->>'frText','')),true);
    v_new_content := jsonb_set(v_new_content,'{enText}',to_jsonb(coalesce(v_incoming->>'enText','')),true);
    v_new_content := jsonb_set(v_new_content,'{frAudioUrl}',to_jsonb(v_local_fr_audio),true);
    v_new_content := jsonb_set(v_new_content,'{enAudioUrl}',to_jsonb(v_local_en_audio),true);

    if v_page_exists then
      if v_target_id=p_dossier_id then
        update public.dossier_page set content=v_new_content::text,media_url=v_local_media_url,images=v_local_images,updated_date=now()
        where dossier_id=v_target_id and page_type='editorial_presentation';
      else
        update public.dossier_page set content=v_new_content::text,updated_date=now()
        where dossier_id=v_target_id and page_type='editorial_presentation';
      end if;
    else
      insert into public.dossier_page(dossier_id,page_type,title,content,media_url,images,"order",created_by_id,created_by)
      values(v_target_id,'editorial_presentation',coalesce(v_title,'Editorial presentation'),v_new_content::text,
        v_local_media_url,v_local_images,0,auth.uid()::text,v_email);
    end if;
    v_count := v_count+1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.create_dossier_editorial_group(text[]) from public, anon;
revoke all on function public.remove_dossier_editorial_group_member(uuid,text) from public, anon;
revoke all on function public.save_dossier_editorial_sheet(text,text,text,jsonb) from public, anon;
grant execute on function public.create_dossier_editorial_group(text[]) to authenticated;
grant execute on function public.remove_dossier_editorial_group_member(uuid,text) to authenticated;
grant execute on function public.save_dossier_editorial_sheet(text,text,text,jsonb) to authenticated;
