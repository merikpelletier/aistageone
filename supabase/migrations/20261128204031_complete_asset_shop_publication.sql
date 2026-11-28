create or replace function public.submit_vault_asset_to_shop_complete(
 p_vault_id text,p_category_id text,p_subcategory_id text,p_title text,p_description text,p_language text,p_rights boolean,p_expected_credits integer,p_creator_name text,p_tags text[],p_preview_ids text[]
) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb; cid text; preview_urls jsonb; eligible_count integer; chosen_count integer;
begin
 if uid is null then raise exception 'unauthorized'; end if;
 if nullif(btrim(p_creator_name),'') is null or length(p_creator_name)>200 or nullif(btrim(p_description),'') is null or coalesce(cardinality(p_tags),0) not between 1 and 30 or exists(select 1 from unnest(p_tags) t where nullif(btrim(t),'') is null or length(t)>80) or coalesce(cardinality(p_preview_ids),0)>8 then raise exception 'invalid_listing_details'; end if;
 if p_subcategory_id is null and exists(select 1 from public.asset_subcategory s where s.category_id=p_category_id and s.is_active) then raise exception 'subcategory_required'; end if;
 if p_subcategory_id is not null and not exists(select 1 from public.asset_subcategory s where s.id=p_subcategory_id and s.category_id=p_category_id and s.is_active) then raise exception 'invalid_subcategory'; end if;
 select count(distinct id) into chosen_count from unnest(coalesce(p_preview_ids,array[]::text[])) id;
 select count(*),coalesce(jsonb_agg(v.url order by array_position(p_preview_ids,v.id)),'[]'::jsonb) into eligible_count,preview_urls from public.vault_asset v where v.id=any(coalesce(p_preview_ids,array[]::text[])) and v.created_by_id=uid::text and v.media_type='image' and not coalesce(v.is_sample,false) and nullif(v.source_asset_id,'') is null and coalesce(v.product_placement_sources,'[]'::jsonb)='[]'::jsonb and v.url like 'https://%';
 if eligible_count<>chosen_count then raise exception 'preview_asset_ineligible'; end if;
 result:=public.submit_vault_asset_to_shop(p_vault_id,p_category_id,p_subcategory_id,p_title,p_description,p_language,p_rights,p_expected_credits);
 if coalesce((result->>'already_submitted')::boolean,false) then return result; end if;
 cid:=result->>'asset_id';
 update public.catalog_asset a set creator_name=btrim(p_creator_name),tags=to_jsonb(p_tags),preview_images=jsonb_build_array(a.featured_image)||preview_urls,updated_at=now() where a.id=cid and a.owner_id=uid and a.status='review';
 if not found then raise exception 'listing_update_failed'; end if;
 return result;
end $$;
revoke all on function public.submit_vault_asset_to_shop_complete(text,text,text,text,text,text,boolean,integer,text,text[],text[]) from public,anon;
grant execute on function public.submit_vault_asset_to_shop_complete(text,text,text,text,text,text,boolean,integer,text,text[],text[]) to authenticated;
insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','shop.subcategory','{"en":"Subcategory","fr":"Sous-catégorie"}'),
('ui','shop.selectsubcategory','{"en":"Choose a subcategory","fr":"Choisir une sous-catégorie"}'),
('ui','shop.creatorname','{"en":"Public creator name","fr":"Nom public du créateur"}'),
('ui','shop.original_language','{"en":"Original language","fr":"Langue originale"}'),
('ui','shop.tags','{"en":"Keywords (comma separated)","fr":"Mots-clés (séparés par des virgules)"}'),
('ui','shop.standardprice','{"en":"Fixed category price","fr":"Prix fixe de la catégorie"}'),
('ui','shop.additionalpreviews','{"en":"Additional previews from Vault (optional, up to 8)","fr":"Aperçus supplémentaires de la Voûte (facultatif, maximum 8)"}')
on conflict(namespace,source_key) do nothing;
