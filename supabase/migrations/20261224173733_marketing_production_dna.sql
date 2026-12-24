create table public.marketing_production_dna (
 id uuid primary key default gen_random_uuid(),
 brand text not null check (brand in ('sckript','aistage','leplateau')),
 sector text not null check (sector in ('visual','sound','people','motion','graphics','products','sets','messages','distribution')),
 kind text not null check (kind in ('vault','media','person','text','link','rule')),
 source_id text,
 name text not null check (length(btrim(name)) between 1 and 200),
 language text not null default 'both' check(language in ('fr','en','both')),
 body text not null default '' check(length(body)<=12000),
 usage_notes text not null default '' check(length(usage_notes)<=6000),
 archived boolean not null default false,
 revision uuid not null default gen_random_uuid(),
 created_at timestamptz not null default now(),
 check(case when kind in ('vault','media','person') then source_id is not null and length(source_id) between 1 and 200 else source_id is null end),
 check(kind not in ('text','rule','link') or length(btrim(body))>0),
 check(kind <> 'link' or body ~ '^https://[^[:space:]]+$')
);
create unique index marketing_dna_active_source on public.marketing_production_dna(brand,sector,kind,source_id) where not archived;
alter table public.marketing_production_dna enable row level security;
revoke all on public.marketing_production_dna from public,anon,authenticated;
grant select,insert on public.marketing_production_dna to authenticated;
grant update (sector,name,language,body,usage_notes,archived,revision) on public.marketing_production_dna to authenticated;
create policy production_owner on public.marketing_production_dna for all to authenticated
using ((select auth.uid())='fd3ceec1-0d99-4d7e-9793-284e342efe90' and public.is_admin())
with check ((select auth.uid())='fd3ceec1-0d99-4d7e-9793-284e342efe90' and public.is_admin() and
 (archived or case kind
 when 'vault' then exists (select 1 from public.vault_asset v where v.id=source_id and v.created_by_id=(select auth.uid())::text)
 when 'media' then exists (select 1 from public.marketing_media m where m.id::text=source_id and m.authorized and not m.archived and m.brand in (marketing_production_dna.brand, 'both'))
 when 'person' then exists (select 1 from public.marketing_spokespersons p where p.id::text=source_id and not p.archived and p.brand in (marketing_production_dna.brand, 'both'))
 else true end));
