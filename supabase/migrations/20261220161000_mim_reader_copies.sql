-- Each namespace belongs to one publication, independently of Studio accounts.
create table public.mim_reader_copy (
  serial uuid primary key default gen_random_uuid(),
  dossier_id text not null references public.dossier(id) on delete cascade,
  nickname text not null check (length(nickname) between 1 and 30),
  name_key text not null,
  salt text not null,
  password_hash text not null,
  recovery_hash text not null,
  generation integer not null default 1,
  created_at timestamptz not null default now(),
  unique (dossier_id,name_key),
  unique (dossier_id,recovery_hash)
);
create table public.mim_reader_session (
  token_hash text primary key,
  serial uuid not null references public.mim_reader_copy(serial) on delete cascade,
  generation integer not null,
  expires_at timestamptz not null
);
create index mim_reader_session_serial on public.mim_reader_session(serial);
create index mim_reader_session_expiry on public.mim_reader_session(expires_at);
create table public.mim_reader_limit (
  bucket text primary key,
  until_at timestamptz not null,
  attempts integer not null
);
create index mim_reader_limit_expiry on public.mim_reader_limit(until_at);
alter table public.mim_reader_copy enable row level security;
alter table public.mim_reader_session enable row level security;
alter table public.mim_reader_limit enable row level security;
revoke all on public.mim_reader_copy, public.mim_reader_session, public.mim_reader_limit
  from public, anon, authenticated, service_role;
grant select,insert on public.mim_reader_copy to service_role;
grant update(salt,password_hash,recovery_hash,generation) on public.mim_reader_copy to service_role;
grant select,insert,delete on public.mim_reader_session to service_role;
grant select,insert,update,delete on public.mim_reader_limit to service_role;

create function public.mim_reader_attempt(p_bucket text,p_max integer)
returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
  insert into public.mim_reader_limit as l (bucket,until_at,attempts)
    values(p_bucket, now()+interval '10 minutes',1)
    on conflict (bucket) do update set
    attempts=case when l.until_at<=now() then 1 else l.attempts+1 end,
    until_at=case when l.until_at<=now() then excluded.until_at else l.until_at end
    returning attempts into n;
  if random()<0.03 then
    delete from public.mim_reader_limit where until_at<now();
    delete from public.mim_reader_session where expires_at<now();
  end if;
  return n<=p_max;
end;
$$;
revoke all on function public.mim_reader_attempt(text,integer) from public,anon,authenticated;
grant execute on function public.mim_reader_attempt(text,integer) to service_role;
