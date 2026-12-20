-- Each entry belongs to one registered copy. Only the reader service may call the RPC.
create table public.mim_reader_entry (
  id uuid primary key default gen_random_uuid(),
  book text not null references public.dossier(id) on delete cascade,
  writer uuid not null references public.mim_reader_copy(serial) on delete cascade,
  chapter text not null,
  sheet integer not null check(sheet between 0 and 100000),
  kind text not null check(kind in ('note','question','reply')),
  parent uuid references public.mim_reader_entry(id) on delete cascade,
  body text not null check(length(body) between 1 and 3000),
  visibility text not null check(visibility in ('private','public','selected')),
  recipients uuid[] not null default '{}',
  followers uuid[] not null default '{}',
  alerts uuid[] not null default '{}',
  seen uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  check ((parent is null) = (kind <> 'reply'))
);
create index mim_entries_book on public.mim_reader_entry(book,created_at desc);
create index mim_entries_parent on public.mim_reader_entry(parent);
create index mim_entries_alerts on public.mim_reader_entry using gin(alerts);
alter table public.mim_reader_entry enable row level security;
revoke all on public.mim_reader_entry from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.mim_reader_entry to service_role;

create function public.mim_reader_tools(p_book text,p_copy uuid,p_group boolean,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text:=p_data->>'op';
  target uuid:=(p_data->>'id')::uuid;
  section text:=p_data->>'chapter';
  pos integer:=(p_data->>'sheet')::integer;
  msg text:=btrim(p_data->>'body');
  scope text:=coalesce(p_data->>'visibility','private');
  names text[];
  audience uuid[]:='{}';
  topic public.mim_reader_entry%rowtype;
  answer jsonb;
begin
  if not exists(select 1 from public.mim_reader_copy where dossier_id=p_book and serial=p_copy)
    then return null; end if;
  if op in ('note','question','reply') then
    if msg is null or length(msg) not between 1 and 3000 then return null; end if;
    if op='reply' then
      if not p_group then return null; end if;
      select * into topic from public.mim_reader_entry
        where book=p_book and id=target and kind='question' for update;
      if not found then return null; end if;
      section:=topic.chapter; pos:=topic.sheet;
    end if;
    if pos is null or pos not between 0 and 100000 or not exists(
      select 1 from public.dossier_page where dossier_id=p_book and id=section
      and not coalesce(is_hidden_from_public,false) and not coalesce(is_locked,false)
      and page_type not in ('index','editorial_presentation')
      and not (page_type='cast' and coalesce(cast_members_only,false))) then return null; end if;
    if op='note' then
      if scope not in ('private','public','selected') then return null; end if;
      if scope='selected' then
        select array_agg(distinct value) into names from jsonb_array_elements_text(p_data->'names');
        if coalesce(cardinality(names),0) not between 1 and 20 then return null; end if;
        select array_agg(serial) into audience from public.mim_reader_copy
          where dossier_id=p_book and name_key=any(names) and serial<>p_copy;
        if coalesce(cardinality(audience),0)<>cardinality(names) then return jsonb_build_object('error','recipient'); end if;
      end if;
      if target is not null then
        update public.mim_reader_entry set body=msg,visibility=scope,recipients=audience,alerts=audience,
          seen=case when recipients=audience then seen else '{}'::uuid[] end
          where id=target and writer=p_copy and book=p_book and kind='note';
        if not found then return null; end if;
      else
        insert into public.mim_reader_entry(book,writer,chapter,sheet,kind,body,visibility,recipients,alerts)
          values(p_book,p_copy,section,pos,op,msg,scope,audience,audience) returning id into target;
      end if;
    elsif p_group and op='question' then
      insert into public.mim_reader_entry(book,writer,chapter,sheet,kind,body,visibility)
        values(p_book,p_copy,section,pos,op,msg,'public') returning id into target;
    elsif p_group and op='reply' then
      insert into public.mim_reader_entry(book,writer,chapter,sheet,kind,body,visibility,parent,alerts)
        values(p_book,p_copy,section,pos,op,msg,'public',topic.id,array_remove(array_append(topic.followers,topic.writer),p_copy))
        returning id into target;
    else return null;
    end if;
  elsif op='remove' then
    delete from public.mim_reader_entry where id=target and book=p_book and writer=p_copy;
    if not found then return null; end if;
  elsif op='follow' and p_group then
    update public.mim_reader_entry set followers=case when p_data->>'active'='true'
      then array_append(array_remove(followers,p_copy),p_copy) else array_remove(followers,p_copy) end
      where book=p_book and id=target and kind='question' and writer<>p_copy;
    if not found then return null; end if;
  elsif op='seen' then
    update public.mim_reader_entry set seen=array_append(seen,p_copy)
      where book=p_book and (id=target or target is null) and p_copy=any(alerts) and not p_copy=any(seen)
        and (kind='note' or p_group);
  elsif op is null or op not in ('list','count') then return null;
  end if;
  if op='count' then
    return jsonb_build_object('count',(select count(*) from public.mim_reader_entry
      where book=p_book and alerts @> array[p_copy] and not p_copy=any(seen) and (kind='note' or p_group)));
  end if;
  if op='list' then
    select coalesce(jsonb_agg(item order by item.created_at desc,item.id),'[]'::jsonb) into answer from (
      select e.id,e.kind,e.chapter,e.sheet,e.parent,e.body,e.visibility,e.created_at,c.nickname,
        e.writer=p_copy as mine,p_copy=any(e.followers) as following,
        p_copy=any(e.alerts) as notified,p_copy=any(e.seen) as seen,
        case when e.writer=p_copy and e.visibility='selected' then
          array(select nickname from public.mim_reader_copy where dossier_id=p_book and serial=any(e.recipients))
        end as names
      from public.mim_reader_entry e join public.mim_reader_copy c on c.serial=e.writer and c.dossier_id=p_book
      join public.dossier_page d on d.dossier_id=p_book and d.id=e.chapter
      where e.book=p_book and not coalesce(d.is_hidden_from_public,false) and not coalesce(d.is_locked,false)
        and (e.kind='note' or p_group)
        and (e.writer=p_copy or e.visibility='public' or p_copy=any(e.recipients))
      order by e.created_at desc,e.id limit 100 offset greatest(0,(p_data->>'offset')::int)
    ) item;
    return jsonb_build_object('entries',answer,'groupOpen',p_group);
  end if;
  return jsonb_build_object('id',target);
end;
$$;
revoke all on function public.mim_reader_tools(text,uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.mim_reader_tools(text,uuid,boolean,jsonb) to service_role;
