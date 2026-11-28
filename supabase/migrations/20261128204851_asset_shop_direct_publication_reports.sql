create or replace function public.submit_vault_asset_to_shop_complete(
 p_vault_id text,p_category_id text,p_subcategory_id text,p_title text,p_description text,p_language text,p_rights boolean,p_expected_credits integer,p_creator_name text,p_tags text[],p_preview_ids text[]
) returns jsonb language plpgsql security definer set search_path='' as $assetpub$
declare uid uuid:=auth.uid(); result jsonb; cid text; preview_urls jsonb; eligible_count integer; chosen_count integer; source_url text; current_status text;
begin
 if uid is null then raise exception 'unauthorized'; end if;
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
 update public.catalog_asset a set creator_name=btrim(p_creator_name),status='published',rights_confirmed=true,tags=to_jsonb(p_tags),preview_images=jsonb_build_array(a.featured_image)||preview_urls,updated_at=now() where a.id=cid and a.owner_id=uid and a.status='review';
 if not found then raise exception 'listing_update_failed'; end if;
 return result||jsonb_build_object('status','published');
end $assetpub$;
revoke all on function public.submit_vault_asset_to_shop_complete(text,text,text,text,text,text,boolean,integer,text,text[],text[]) from public,anon;
grant execute on function public.submit_vault_asset_to_shop_complete(text,text,text,text,text,text,boolean,integer,text,text[],text[]) to authenticated;
create table public.asset_shop_report (
 id uuid primary key default gen_random_uuid(), asset_id text not null references public.catalog_asset(id) on delete cascade,
 reporter_id uuid not null references auth.users(id) on delete cascade, reason text not null check(length(btrim(reason)) between 10 and 1000),
 status text not null default 'open' check(status in ('open','resolved')), created_at timestamptz not null default now(), unique(asset_id,reporter_id)
);
alter table public.asset_shop_report enable row level security;
revoke all on public.asset_shop_report from public,anon,authenticated;
grant select,insert,update on public.asset_shop_report to authenticated;
create policy report_insert on public.asset_shop_report for insert to authenticated with check(reporter_id=auth.uid() and status='open' and exists(select 1 from public.catalog_asset a where a.id=asset_id and a.status='published' and a.owner_id is distinct from auth.uid()));
create policy report_admin_read on public.asset_shop_report for select to authenticated using(public.is_admin());
create policy report_admin_update on public.asset_shop_report for update to authenticated using(public.is_admin()) with check(public.is_admin());
insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','shop.publishnow','{"en":"Publish now","fr":"Publier maintenant"}'),
('ui','shop.published','{"en":"Published in Assets Shop. Your Vault asset is preserved.","fr":"Publié dans Assets Shop. Votre ressource est conservée dans la Voûte."}'),
('ui','shop.alreadyreview','{"en":"This listing already exists and was not republished.","fr":"Cette fiche existe déjà et n’a pas été republiée."}'),
('ui','shop.done','{"en":"Done","fr":"Terminé"}'),
('ui','shop.duplicate','{"en":"This image is already listed in Assets Shop.","fr":"Cette image figure déjà dans Assets Shop."}'),
('ui','shop.invaliddetails','{"en":"Complete the required details. Use 1–30 keywords, up to 80 characters each.","fr":"Complétez les champs requis. Indiquez 1 à 30 mots-clés de 80 caractères maximum chacun."}'),
('ui','shop.invalidsubcategory','{"en":"Select a valid subcategory.","fr":"Sélectionnez une sous-catégorie valide."}'),
('ui','shop.invalidpreview','{"en":"One or more images are not eligible for sale.","fr":"Une ou plusieurs images ne sont pas admissibles à la vente."}'),
('ui','shop.pricechanged','{"en":"The price changed. Reopen the form to review the current price.","fr":"Le prix a changé. Rouvrez le formulaire pour consulter le tarif actuel."}'),
('ui','shop.report','{"en":"Report asset","fr":"Signaler la ressource"}'),
('ui','shop.reportreason','{"en":"Explain the issue (10–1000 characters)","fr":"Décrivez le problème (10 à 1000 caractères)"}'),
('ui','shop.reportsent','{"en":"Report received.","fr":"Signalement reçu."}'),
('ui','shop.reportfailed','{"en":"Unable to report this asset, or already reported.","fr":"Signalement impossible ou déjà transmis."}'),
('ui','shop.reports','{"en":"Reported assets","fr":"Ressources signalées"}'),
('ui','shop.resolve','{"en":"Resolve report","fr":"Clore le signalement"}')
on conflict(namespace,source_key) do nothing;
