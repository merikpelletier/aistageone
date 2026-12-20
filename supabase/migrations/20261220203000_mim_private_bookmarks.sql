-- A nullable name distinguishes the automatic reading position from named bookmarks.
create table public.mim_reader_mark (
  id uuid primary key default gen_random_uuid(),
  reader uuid not null references public.mim_reader_copy(serial) on delete cascade,
  chapter text not null references public.dossier_page(id) on delete cascade,
  sheet integer not null check(sheet between 0 and 100000),
  name text check(length(name) between 1 and 100),
  saved_at timestamptz not null default now()
);
create unique index mim_one_position on public.mim_reader_mark(reader) where name is null;
create unique index mim_one_bookmark on public.mim_reader_mark(reader,chapter,sheet) where name is not null;
create index mim_mark_chapter on public.mim_reader_mark(chapter);
alter table public.mim_reader_mark enable row level security;
revoke all on public.mim_reader_mark from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.mim_reader_mark to service_role;

alter function public.mim_reader_tools(text,uuid,boolean,jsonb) rename to mim_reader_discussion;
create function public.mim_reader_tools(p_book text,p_copy uuid,p_group boolean,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text:=p_data->>'op';
  section text:=p_data->>'chapter';
  pos integer;
  label text;
  result jsonb;
begin
  if op not in ('position','bookmarks','bookmark','unbookmark','resume') then
    return public.mim_reader_discussion(p_book,p_copy,p_group,p_data);
  end if;
  if not exists(select 1 from public.mim_reader_copy where dossier_id=p_book and serial=p_copy)
    then return null; end if;
  if op='unbookmark' then
    delete from public.mim_reader_mark where id=(p_data->>'id')::uuid and reader=p_copy and name is not null;
    if not found then return null; end if;
  elsif op in ('position','bookmark') then
    pos:=(p_data->>'sheet')::integer;
    if pos is null or pos not between 0 and 100000 or not exists(
      select 1 from public.dossier_page where dossier_id=p_book and id=section
      and not coalesce(is_hidden_from_public,false) and not coalesce(is_locked,false)
      and page_type not in ('index','editorial_presentation')
      and not (page_type='cast' and coalesce(cast_members_only,false))) then return null; end if;
    if op='position' then
      insert into public.mim_reader_mark(reader,chapter,sheet) values(p_copy,section,pos)
      on conflict(reader) where name is null do update set chapter=excluded.chapter,sheet=excluded.sheet,saved_at=now();
      return jsonb_build_object('saved',true);
    end if;
    label:=btrim(p_data->>'name');
    if label is null or length(label) not between 1 and 100 then return null; end if;
    insert into public.mim_reader_mark(reader,chapter,sheet,name) values(p_copy,section,pos,label)
    on conflict(reader,chapter,sheet) where name is not null do update set name=excluded.name,saved_at=now();
  end if;
  select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'chapter',m.chapter,'sheet',m.sheet) order by m.saved_at desc)
    into result from public.mim_reader_mark m join public.dossier_page p on p.id=m.chapter
    where m.reader=p_copy and (m.name is null)=(op='resume') and p.dossier_id=p_book
    and not coalesce(p.is_hidden_from_public,false) and not coalesce(p.is_locked,false)
    and p.page_type not in ('index','editorial_presentation')
    and not (p.page_type='cast' and coalesce(p.cast_members_only,false));
  if op='resume' then return jsonb_build_object('position',result->0); end if;
  return jsonb_build_object('bookmarks',coalesce(result,'[]'::jsonb));
end;
$$;
revoke all on function public.mim_reader_tools(text,uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.mim_reader_tools(text,uuid,boolean,jsonb) to service_role;
