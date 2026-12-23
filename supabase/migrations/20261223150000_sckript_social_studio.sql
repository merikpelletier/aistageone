alter table public.marketing_campaigns
 drop constraint marketing_campaigns_brand_check,
 add constraint marketing_campaigns_brand_check check (brand in ('aistage','leplateau','sckript'));
alter table public.marketing_media
 drop constraint marketing_media_brand_check,
 add constraint marketing_media_brand_check check (brand in ('aistage','leplateau','sckript','both'));
alter table public.marketing_publication_drafts
 drop constraint marketing_publication_drafts_brand_check,
 add constraint marketing_publication_drafts_brand_check check (brand in ('aistage','leplateau','sckript'));
alter table public.marketing_publication_drafts
 drop constraint marketing_publication_drafts_network_check,
 add constraint marketing_publication_drafts_network_check check (network in ('facebook','instagram','youtube','linkedin')),
 add constraint marketing_sckript_destination check (brand <> 'sckript' or
 destination_path ~ '^/(fr|en)/participate(/(costumes|props|sets|locations|acting|makeup|photo|production|writing|art|music))?$');

create or replace function public.marketing_validate_publication_draft() returns trigger language plpgsql set search_path='' as $$
begin
 if new.campaign_id is not null and not exists(select 1 from public.marketing_campaigns c where c.id=new.campaign_id and c.brand=new.brand and c.status<>'archived') then raise exception 'invalid_campaign';end if;
 if exists(select 1 from unnest(new.media_ids) m(id) where not exists(select 1 from public.marketing_media a where a.id=m.id and a.authorized and not a.archived and (a.brand=new.brand or (new.brand<>'sckript' and a.brand='both')) and a.language in(case new.brand when 'aistage' then 'en' when 'sckript' then split_part(new.destination_path,'/',2) else 'fr' end,'both') and a.media_type in('image','video'))) then raise exception 'invalid_media';end if;
 if cardinality(new.media_ids)<>(select count(distinct m) from unnest(new.media_ids) m) then raise exception 'duplicate_media';end if;
 if new.network='youtube' and (cardinality(new.media_ids)>1 or exists(select 1 from public.marketing_media where id=any(new.media_ids) and media_type<>'video')) then raise exception 'youtube_video_only';end if;
 new.updated_at=now();return new;
end $$;

insert into public.translation_dictionary(namespace,source_key,translations) values
 ('ui','Professional sector','{"en":"Professional sector","fr":"Secteur professionnel"}'::jsonb),
 ('ui','All sectors','{"en":"All sectors","fr":"Tous les secteurs"}'::jsonb)
on conflict(namespace,source_key) do nothing;
