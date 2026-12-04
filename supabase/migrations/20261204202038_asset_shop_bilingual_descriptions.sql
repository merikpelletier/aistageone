-- Add persistent per-product FR/EN descriptions without rewriting legacy content.
alter table public.catalog_asset add column if not exists description_fr text;
alter table public.catalog_asset add column if not exists description_en text;

create or replace function public.sync_catalog_asset_descriptions() returns trigger
language plpgsql security invoker set search_path='' as $$
declare lang text:=case when lower(btrim(coalesce(new.original_language,'')))='fr' then 'fr' else 'en' end;
begin
 if tg_op='INSERT' then
   if lang='fr' then new.description_fr:=coalesce(new.description_fr,new.description); else new.description_en:=coalesce(new.description_en,new.description); end if;
 elsif new.description is distinct from old.description or lower(coalesce(new.original_language,'')) is distinct from lower(coalesce(old.original_language,'')) then
   if lang='fr' and new.description_fr is distinct from new.description then
     new.description_fr:=new.description;
     if new.description_en is not distinct from old.description_en then new.description_en:=null; end if;
   elsif lang='en' and new.description_en is distinct from new.description then
     new.description_en:=new.description;
     if new.description_fr is not distinct from old.description_fr then new.description_fr:=null; end if;
   end if;
 end if;
 return new;
end $$;
revoke all on function public.sync_catalog_asset_descriptions() from public,anon,authenticated;
create trigger sync_catalog_asset_descriptions_trg before insert or update of description,original_language,description_fr,description_en on public.catalog_asset for each row execute function public.sync_catalog_asset_descriptions();

-- Preserve the legacy RPC; the bilingual overload keeps its existing eligibility checks.
CREATE OR REPLACE FUNCTION public.submit_vault_asset_to_shop_complete(p_vault_id text, p_category_id text, p_subcategory_id text, p_title text, p_description text, p_language text, p_rights boolean, p_expected_credits integer, p_creator_name text, p_tags text[], p_preview_ids text[], p_description_fr text, p_description_en text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); result jsonb; cid text; preview_urls jsonb; eligible_count integer; chosen_count integer; source_url text; current_status text;
begin
 if uid is null then raise exception 'unauthorized'; end if;
 if p_language not in ('fr','en') or nullif(btrim(p_description_fr),'') is null or nullif(btrim(p_description_en),'') is null or length(p_description_fr)>10000 or length(p_description_en)>10000 or btrim(p_description) is distinct from btrim(case when p_language='fr' then p_description_fr else p_description_en end) then raise exception 'invalid_bilingual_description'; end if;
 if nullif(btrim(p_creator_name),'') is null or length(p_creator_name)>200 or nullif(btrim(p_description),'') is null or coalesce(cardinality(p_tags),0) not between 1 and 30 or exists(select 1 from unnest(p_tags) t where nullif(btrim(t),'') is null or length(t)>80) or coalesce(cardinality(p_preview_ids),0)>8 then raise exception 'invalid_listing_details'; end if;
 if p_subcategory_id is null and exists(select 1 from public.asset_subcategory s where s.category_id=p_category_id and s.is_active) then raise exception 'subcategory_required'; end if;
 if p_subcategory_id is not null and not exists(select 1 from public.asset_subcategory s where s.id=p_subcategory_id and s.category_id=p_category_id and s.is_active) then raise exception 'invalid_subcategory'; end if;
 select count(distinct id) into chosen_count from unnest(coalesce(p_preview_ids,array[]::text[])) id;
 select count(*),coalesce(jsonb_agg(v.url order by array_position(p_preview_ids,v.id)),'[]'::jsonb) into eligible_count,preview_urls from public.vault_asset v where v.id=any(coalesce(p_preview_ids,array[]::text[])) and v.created_by_id=uid::text and v.media_type='image' and not coalesce(v.is_sample,false) and nullif(v.source_asset_id,'') is null and coalesce(v.product_placement_sources,'[]'::jsonb)='[]'::jsonb and v.url like 'https://%';
 if eligible_count<>chosen_count then raise exception 'preview_asset_ineligible'; end if;
 select url into source_url from public.vault_asset where id=p_vault_id and created_by_id=uid::text;
 if source_url is null then raise exception 'vault_asset_ineligible'; end if;
 perform pg_advisory_xact_lock(hashtextextended('asset-shop-url:'||source_url,0));
 if exists(select 1 from public.catalog_asset a where a.featured_image=source_url and a.status in ('published','review') and not exists(select 1 from public.asset_shop_publication p where p.catalog_asset_id=a.id and p.owner_id=uid and p.vault_asset_id=p_vault_id)) then raise exception 'duplicate_asset'; end if;
 result:=public.submit_vault_asset_to_shop(p_vault_id,p_category_id,p_subcategory_id,p_title,p_description,p_language,p_rights,p_expected_credits);
 if coalesce((result->>'already_submitted')::boolean,false) then select status into current_status from public.catalog_asset where id=result->>'asset_id'; return result||jsonb_build_object('status',current_status); end if;
 cid:=result->>'asset_id';
 update public.catalog_asset a set creator_name=btrim(p_creator_name),description_fr=btrim(p_description_fr),description_en=btrim(p_description_en),status='published',rights_confirmed=true,tags=to_jsonb(p_tags),preview_images=jsonb_build_array(a.featured_image)||preview_urls,updated_at=now() where a.id=cid and a.owner_id=uid and a.status='review';
 if not found then raise exception 'listing_update_failed'; end if;
 return result||jsonb_build_object('status','published');
end $function$;
revoke all on function public.submit_vault_asset_to_shop_complete(text,text,text,text,text,text,boolean,integer,text,text[],text[],text,text) from public,anon;
grant execute on function public.submit_vault_asset_to_shop_complete(text,text,text,text,text,text,boolean,integer,text,text[],text[],text,text) to authenticated;

create or replace function public.publish_ai_pilot_version(p_version_id uuid,p_description_fr text,p_description_en text,p_language text) returns void
language plpgsql security invoker set search_path='' as $$
declare pilot_id uuid; pilot_description text; pilot_distribution text;
begin
 if coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' then raise exception 'Admin access required'; end if;
 select p.id,p.description,p.distribution_mode into pilot_id,pilot_description,pilot_distribution from public.ai_pilots p join public.ai_pilot_versions v on v.ai_pilot_id=p.id where v.id=p_version_id and not v.is_published;
 if pilot_id is null then raise exception 'Draft AI Pilot version not found'; end if;
 if pilot_distribution='assets_shop' and (p_language not in ('fr','en') or nullif(btrim(p_description_fr),'') is null or nullif(btrim(p_description_en),'') is null or length(p_description_fr)>20000 or length(p_description_en)>20000 or btrim(pilot_description) is distinct from btrim(case when p_language='fr' then p_description_fr else p_description_en end)) then raise exception 'invalid_bilingual_description'; end if;
 perform public.publish_ai_pilot_version(p_version_id);
 if pilot_distribution='assets_shop' then
   update public.catalog_asset a set original_language=p_language,description=btrim(pilot_description),description_fr=btrim(p_description_fr),description_en=btrim(p_description_en),updated_at=now() from public.ai_pilots p where p.id=pilot_id and a.id=p.catalog_asset_id;
   if not found then raise exception 'listing_update_failed'; end if;
 end if;
end $$;
revoke all on function public.publish_ai_pilot_version(uuid,text,text,text) from public,anon;
grant execute on function public.publish_ai_pilot_version(uuid,text,text,text) to authenticated;

insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','shop.description_fr','{"en":"French description","fr":"Description française"}'),
('ui','shop.description_en','{"en":"English description","fr":"Description anglaise"}'),
('ui','shop.translate_description','{"en":"Translate description","fr":"Traduire la description"}'),
('ui','shop.translation_required','{"en":"Both descriptions are required for publication.","fr":"Les deux descriptions sont requises pour la publication."}'),
('ui','shop.translation_note','{"en":"Missing translations are generated using the existing AI text service when publishing. You can also enter both versions manually.","fr":"Les traductions manquantes sont générées par le service de texte IA existant à la publication. Vous pouvez aussi saisir les deux versions manuellement."}'),
('ui','shop.translation_error','{"en":"Unable to translate the description.","fr":"Impossible de traduire la description."}'),
('ui','shop.translation_source','{"en":"Original description language","fr":"Langue originale de la description"}')
on conflict(namespace,source_key) do nothing;
