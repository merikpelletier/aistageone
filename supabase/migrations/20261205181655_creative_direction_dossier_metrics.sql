alter table public.creative_direction_entry add column dossier_id text references public.dossier(id) on delete set null;
alter table public.creative_direction_entry add constraint creative_direction_dossier_kind check (dossier_id is null or kind='production');
update public.creative_direction_entry e set dossier_id=d.id
from public.dossier d where e.kind='production' and e.dossier_id is null
and d.id=substring(e.details from 'Identifiant Dossier : ([A-Za-z0-9_-]+)');

create table public.dossier_view_event (
 id uuid primary key,
 dossier_id text not null references public.dossier(id) on delete cascade,
 recorded_at timestamptz not null default now()
);
alter table public.dossier_view_event enable row level security;
revoke all on public.dossier_view_event from public,anon,authenticated;
grant insert(id,dossier_id) on public.dossier_view_event to anon,authenticated;
grant select on public.dossier_view_event to authenticated;
create policy dossier_view_record on public.dossier_view_event for insert to anon,authenticated with check (
 public.can_access_dossier(dossier_id) and exists(select 1 from public.dossier d where d.id=dossier_id and d.status='published' and (d.publish_until is null or d.publish_until>now()))
);
create policy dossier_view_admin_read on public.dossier_view_event for select to authenticated using ((select public.is_admin()));
create index dossier_view_event_dossier_idx on public.dossier_view_event(dossier_id);

create table public.dossier_like (
 dossier_id text not null references public.dossier(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(dossier_id,user_id)
);
alter table public.dossier_like enable row level security;
revoke all on public.dossier_like from public,anon,authenticated;
grant select,delete on public.dossier_like to authenticated;
grant insert(dossier_id,user_id) on public.dossier_like to authenticated;
create policy dossier_like_read on public.dossier_like for select to authenticated using (user_id=(select auth.uid()) or (select public.is_admin()));
create policy dossier_like_add on public.dossier_like for insert to authenticated with check (
 user_id=(select auth.uid()) and public.can_access_dossier(dossier_id) and exists(select 1 from public.dossier d where d.id=dossier_id and d.status='published' and (d.publish_until is null or d.publish_until>now()))
);
create policy dossier_like_remove on public.dossier_like for delete to authenticated using (user_id=(select auth.uid()));

create function public.creative_direction_dossier_metrics(p_entry_ids uuid[])
returns table(entry_id uuid, views bigint, likes bigint, comments bigint)
language sql stable security invoker set search_path='' as $$
 select e.id,
 (select count(*) from public.dossier_view_event v where v.dossier_id=d.id),
 (select count(*) from public.dossier_like l where l.dossier_id=d.id),
 (select count(*) from public.dossier_comment c where c.dossier_id=d.id)
 from public.creative_direction_entry e
 join public.dossier d on d.id=coalesce(e.dossier_id,substring(e.details from 'Identifiant Dossier : ([A-Za-z0-9_-]+)'))
 where (select public.is_admin()) and e.created_by_id=(select auth.uid())::text and e.kind='production'
 and cardinality(p_entry_ids)<=50 and e.id=any(p_entry_ids);
$$;
revoke all on function public.creative_direction_dossier_metrics(uuid[]) from public,anon,authenticated;
grant execute on function public.creative_direction_dossier_metrics(uuid[]) to authenticated;

insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','creative_room.metrics_views','{"en":"Views","fr":"Vues"}'::jsonb),
('ui','creative_room.metrics_likes','{"en":"Likes","fr":"J’aime"}'::jsonb),
('ui','creative_room.metrics_comments','{"en":"Comments","fr":"Commentaires"}'::jsonb),
('ui','creative_room.metrics_since','{"en":"Views and likes tracked from December 5, 2026; comments use existing records.","fr":"Vues et J’aime comptabilisés à partir du 5 décembre 2026 ; commentaires issus des données existantes."}'::jsonb),
('ui','creative_room.metrics_unavailable','{"en":"Metrics unavailable","fr":"Statistiques indisponibles"}'::jsonb),
('ui','creative_room.metrics_loading','{"en":"Loading metrics…","fr":"Chargement des statistiques…"}'::jsonb),
('ui','creative_room.metrics_unlinked','{"en":"No linked dossier","fr":"Aucun Dossier associé"}'::jsonb),
('ui','creative_room.like','{"en":"Like this dossier","fr":"Aimer ce Dossier"}'::jsonb),
('ui','creative_room.unlike','{"en":"Remove like","fr":"Retirer le J’aime"}'::jsonb),
('ui','creative_room.like_sign_in','{"en":"Sign in to like","fr":"Connecte-toi pour aimer"}'::jsonb),
('ui','creative_room.like_error','{"en":"Unable to save your like.","fr":"Impossible d’enregistrer ton J’aime."}'::jsonb)
on conflict(namespace,source_key) do nothing;
notify pgrst, 'reload schema';
