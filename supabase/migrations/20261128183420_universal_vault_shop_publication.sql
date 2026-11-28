create table public.asset_shop_publication (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id),
 vault_asset_id text not null,
 catalog_asset_id text not null unique references public.catalog_asset(id),
 created_at timestamptz not null default now(),
 unique(owner_id,vault_asset_id)
);
alter table public.asset_shop_publication enable row level security;
revoke all on public.asset_shop_publication from public,anon,authenticated;
grant select on public.asset_shop_publication to authenticated;
grant select,insert,update on public.asset_shop_publication to service_role;
create policy publication_read on public.asset_shop_publication for select to authenticated using(owner_id=auth.uid() or public.is_admin());
create function public.submit_vault_asset_to_shop(p_vault_id text,p_category_id text,p_subcategory_id text,p_title text,p_description text,p_language text,p_rights boolean,p_expected_credits integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); v public.vault_asset%rowtype; cost integer; cid text; existing public.asset_shop_publication%rowtype; admin boolean; em text;
begin
 if uid is null then raise exception 'unauthorized'; end if;
 admin:=coalesce(public.is_admin(),false);
 select email into em from auth.users where id=uid;
 if not admin and not exists(select 1 from public.asset_shop_seller s where s.seller_id=uid and s.enabled and s.sales_access_until>now()) then raise exception 'seller_access_required'; end if;
 if p_rights is distinct from true or nullif(trim(p_title),'') is null or length(p_title)>200 or length(coalesce(p_description,''))>10000 or p_language is null or p_language not in ('fr','en') then raise exception 'invalid_publication'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':'||p_vault_id,0));
 select * into existing from public.asset_shop_publication where owner_id=uid and vault_asset_id=p_vault_id;
 if found then return jsonb_build_object('ok',true,'already_submitted',true,'asset_id',existing.catalog_asset_id); end if;
 select * into v from public.vault_asset where id=p_vault_id and created_by_id=uid::text for share;
 if not found or v.media_type is distinct from 'image' or v.is_sample or nullif(v.source_asset_id,'') is not null or coalesce(v.product_placement_sources,'[]'::jsonb)<>'[]'::jsonb or coalesce(v.url,'') not like 'https://%' then raise exception 'vault_asset_ineligible'; end if;
 select p.credits into cost from public.asset_standard_price p join public.asset_category c on c.id=p.category_id where c.id=p_category_id and c.is_active and not coalesce(c.is_free_reference,false);
 if cost is null or cost<=0 or cost is distinct from p_expected_credits then raise exception 'price_changed'; end if;
 if p_subcategory_id is not null and not exists(select 1 from public.asset_subcategory s where s.id=p_subcategory_id and s.category_id=p_category_id) then raise exception 'invalid_subcategory'; end if;
 insert into public.catalog_asset(owner_id,title,description,original_language,category_id,subcategory_id,featured_image,preview_images,credit_cost,status,rights_confirmed,rights_source,is_digital_download,is_product_placement)
 values(uid,trim(p_title),coalesce(p_description,''),p_language,p_category_id,p_subcategory_id,v.url,jsonb_build_array(v.url),cost,'review',false,'creator_declaration',false,false) returning id into cid;
 insert into public.asset_shop_publication(owner_id,vault_asset_id,catalog_asset_id) values(uid,v.id,cid);
 if not admin then insert into public.asset_shop_seller_listing(asset_id,seller_id) values(cid,uid); end if;
 return jsonb_build_object('ok',true,'asset_id',cid,'status','review');
end $$;
revoke all on function public.submit_vault_asset_to_shop(text,text,text,text,text,text,boolean,integer) from public,anon;
grant execute on function public.submit_vault_asset_to_shop(text,text,text,text,text,text,boolean,integer) to authenticated;
-- Protect submitted listings against direct owner edits to approval, price and provenance.
create function public.guard_shop_publication() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or public.is_admin() then if TG_OP='DELETE' then return old; else return new; end if; end if;
 if exists(select 1 from public.asset_shop_publication where catalog_asset_id=old.id) then raise exception 'publication_admin_review_required'; end if;
 if TG_OP='DELETE' then return old; end if; return new;
end $$;
revoke all on function public.guard_shop_publication() from public,anon,authenticated;
create trigger guard_shop_publication before update or delete on public.catalog_asset for each row execute function public.guard_shop_publication();
insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','shop.publish','{"en":"Publish to Assets Shop","fr":"Publier dans Assets Shop"}'),
('ui','shop.submit','{"en":"Submit for review","fr":"Soumettre pour validation"}'),
('ui','shop.title','{"en":"Title","fr":"Titre"}'),
('ui','shop.description','{"en":"Description","fr":"Description"}'),
('ui','shop.category','{"en":"Category","fr":"Catégorie"}'),
('ui','shop.subcategory','{"en":"Subcategory (optional)","fr":"Sous-catégorie (facultative)"}'),
('ui','shop.rights','{"en":"I hold the rights required to sell this asset.","fr":"Je détiens les droits nécessaires pour vendre cet asset."}'),
('ui','shop.submitted','{"en":"Submitted for review. Your Vault asset is preserved.","fr":"Soumis pour validation. Ton asset reste dans la Vault."}'),
('ui','shop.access','{"en":"Active seller access is required.","fr":"Un droit de vente actif est requis."}'),
('ui','shop.credit','{"en":"credits","fr":"crédits"}'),
('ui','shop.saveonly','{"en":"Save to Vault only","fr":"Enregistrer dans la Vault seulement"}'),
('ui','shop.publisherror','{"en":"Unable to submit. Check your seller access and asset eligibility.","fr":"Impossible de soumettre. Vérifie ton droit de vente et l’admissibilité de l’asset."}')
on conflict(namespace,source_key) do nothing;
