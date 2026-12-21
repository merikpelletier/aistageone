-- One counter per copy. No IPs, page history, text, account links or precise locations.
create table public.mim_reading_totals (
  reader uuid primary key references public.mim_reader_copy(serial) on delete cascade,
  covers integer not null default 0,
  last_cover timestamptz,
  sessions integer not null default 0,
  last_read timestamptz,
  active_ms bigint not null default 0,
  progress integer not null default 0
);
-- First measured reading only. Never attach geography to an individual record.
create table public.mim_audience_regions (
  book text not null references public.dossier(id) on delete cascade,
  area text not null,
  readers bigint not null default 1,
  primary key(book,area)
);
alter table public.mim_reading_totals enable row level security;
alter table public.mim_audience_regions enable row level security;
revoke all on public.mim_reading_totals,public.mim_audience_regions from public,anon,authenticated;

-- Same edition-scoped session as the reader. Only a hash of the HttpOnly cookie
-- crosses this boundary. Serial alone confers no rights. Serialize concurrent tabs.
create function public.mim_reading_pulse(p_mobile text,p_serial uuid,p_hash text,
  p_chapter text,p_percent integer,p_ms integer,p_area text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  b text;
  prev timestamptz;
  stamp timestamptz;
  gap interval:=interval '30 minutes';
begin
  select c.dossier_id into b from public.mim_reader_copy c
    join public.mim_reader_session s on s.serial=c.serial and s.generation=c.generation
    join public.dossier d on d.id=c.dossier_id
    where s.token_hash=p_hash and s.expires_at>now() and c.serial=p_serial
      and d.mobile_public_id=p_mobile and d.mobile_enabled and d.status='published'
      and (d.publish_until is null or d.publish_until>now())
      and ((d.access_level='public' and d.access_model='free' and not d.commercial_access_required
        and not d.adult_age_gate_required and not d.adult_warning_page_required and d.content_rating<>'18+')
        or (auth.uid() is not null and public.can_access_dossier(d.id)));
  if b is null then return false; end if;
  if p_chapter is null then
    insert into public.mim_reading_totals as t(reader,covers,last_cover) values(p_serial,1,now())
      on conflict(reader) do update set covers=t.covers+1,last_cover=now()
      where t.last_cover is null or t.last_cover<=now()-gap;
    return true;
  end if;
  if p_percent is null or p_percent not between 1 and 100 or p_ms is null or p_ms not between 0 and 30000
    or not exists(select 1 from public.dossier_page p where p.id=p_chapter and p.dossier_id=b
      and not coalesce(p.is_hidden_from_public,false) and not coalesce(p.is_locked,false)
      and p.page_type not in ('index','editorial_presentation')
      and not (p.page_type='cast' and coalesce(p.cast_members_only,false))) then return false; end if;
  insert into public.mim_reading_totals(reader) values(p_serial) on conflict do nothing;
  select last_read into prev from public.mim_reading_totals where reader=p_serial for update;
  stamp:=clock_timestamp();
  update public.mim_reading_totals set
    sessions=sessions+case when prev is null or stamp-prev>=gap then 1 else 0 end,
    active_ms=active_ms+case when prev is null or stamp-prev>=gap then 0
      else least(p_ms,greatest(0,floor(extract(epoch from stamp-prev)*1000)::integer)) end,
    progress=greatest(progress,p_percent),last_read=stamp
    where reader=p_serial;
  if prev is null and p_area ~ '^[A-Z]{2}-[A-Z0-9]{1,3}$' then
    insert into public.mim_audience_regions as r(book,area) values(b,p_area)
      on conflict(book,area) do update set readers=r.readers+1;
  end if;
  return true;
end;
$$;
revoke all on function public.mim_reading_pulse(text,uuid,text,text,integer,integer,text) from public;
grant execute on function public.mim_reading_pulse(text,uuid,text,text,integer,integer,text) to anon,authenticated;

-- Aggregate without joining posts to pulses. Only count contributions already
-- visible to everyone. Never return a nickname, full serial or regional breakdown by copy.
create function public.mim_audience(p_book text default null,p_offset integer default 0)
returns jsonb language sql stable security definer set search_path='' as $$
with owned as materialized (
  select id,title from public.dossier where created_by_id=auth.uid()::text
    and mobile_public_id is not null and (p_book is null or id=p_book)
), posts as (
  select e.book,e.writer,count(*) as interactions from public.mim_reader_entry e
    join owned d on d.id=e.book where e.visibility='public' group by e.book,e.writer
), copies as materialized (
  select c.dossier_id book,c.serial,t.sessions,t.covers,t.last_read,t.progress,t.active_ms,
    coalesce(p.interactions,0) interactions
  from public.mim_reader_copy c join owned d on d.id=c.dossier_id
    left join public.mim_reading_totals t on t.reader=c.serial
    left join posts p on p.writer=c.serial and p.book=c.dossier_id
), books as (
  select d.id,d.title,count(c.serial) copies,count(c.last_read) readers,
    coalesce(sum(c.covers),0) covers,coalesce(sum(c.sessions),0) sessions,
    coalesce(sum(c.active_ms),0) active_ms,max(c.last_read) last_read,
    round(avg(c.progress) filter(where c.last_read is not null)) progress,
    coalesce(sum(c.interactions),0) interactions
  from owned d left join copies c on c.book=d.id group by d.id,d.title
), readers as (
  select left(serial::text,8) as code,coalesce(sessions,0) sessions,last_read,progress,
    coalesce(active_ms,0) active_ms,interactions
  from copies where book=p_book order by last_read desc nulls last,serial
  limit 25 offset greatest(0,p_offset)
), regions as (
  select r.area,sum(r.readers) n from public.mim_audience_regions r join owned d on d.id=r.book
  where r.readers>=3 group by r.area
)
select jsonb_build_object(
  'books',coalesce((select jsonb_agg(books order by last_read desc nulls last,id) from books),'[]'),
  'rows',coalesce((select jsonb_agg(readers) from readers),'[]'),
  'regions',coalesce((select jsonb_agg(regions order by n desc,area) from regions),'[]')
);
$$;
revoke all on function public.mim_audience(text,integer) from public,anon;
grant execute on function public.mim_audience(text,integer) to authenticated;
