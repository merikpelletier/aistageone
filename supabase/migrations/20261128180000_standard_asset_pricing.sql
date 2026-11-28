-- Separate tariff configuration from legacy digital downloads and free tools.
create table public.asset_standard_price (
 category_id text primary key references public.asset_category(id) on delete cascade,
 credits integer not null check (credits > 0),
 updated_at timestamptz not null default now()
);
alter table public.asset_standard_price enable row level security;
revoke all on public.asset_standard_price from public,anon,authenticated;
grant select on public.asset_standard_price to anon,authenticated;
grant insert,update,delete on public.asset_standard_price to authenticated;
create policy standard_price_read on public.asset_standard_price for select to anon,authenticated using (true);
create policy standard_price_admin on public.asset_standard_price for all to authenticated using (public.is_admin()) with check (public.is_admin());
insert into public.asset_standard_price(category_id,credits)
select c.id,v.credits from public.asset_category c join (values ('accessories',100),('props',100),('clothes',150),('costume',200),('actor',300),('character',300),('sets',300),('personality',100)) v(key,credits) on c.key=v.key where not coalesce(c.is_free_reference,false);
create function public.apply_asset_standard_price() returns trigger language plpgsql set search_path=public as $$
declare price integer; free_tool boolean;
begin
 if coalesce(new.is_digital_download,false) or coalesce(new.is_product_placement,false) then return new; end if;
 select c.is_free_reference,p.credits into free_tool,price from public.asset_category c left join public.asset_standard_price p on p.category_id=c.id where c.id=new.category_id;
 if coalesce(free_tool,false) then
   if auth.uid() is not null and not public.is_admin() then raise exception 'Free creation tools are reserved for administrators'; end if;
   new.credit_cost:=0;
 elsif price is not null then
   new.credit_cost:=price;
   new.credit_cost_influencer:=price;
   new.credit_cost_production:=price;
   new.credit_cost_brands:=price;
 end if;
 return new;
end $$;
create trigger asset_standard_price_guard before insert or update of category_id,credit_cost,credit_cost_influencer,credit_cost_production,credit_cost_brands,is_digital_download,is_product_placement on public.catalog_asset for each row execute function public.apply_asset_standard_price();
create function public.admin_set_asset_standard_price(p_category_id text,p_credits integer) returns integer language plpgsql security invoker set search_path=public as $$
declare affected integer;
begin
 if not public.is_admin() then raise exception 'Admin required'; end if;
 if p_credits is null or p_credits<=0 then raise exception 'Positive credit price required'; end if;
 update public.asset_standard_price set credits=p_credits,updated_at=now() where category_id=p_category_id;
 if not found then raise exception 'Category not eligible'; end if;
 update public.catalog_asset set credit_cost=p_credits,credit_cost_influencer=p_credits,credit_cost_production=p_credits,credit_cost_brands=p_credits where category_id=p_category_id and not coalesce(is_digital_download,false) and not coalesce(is_product_placement,false) and exists(select 1 from public.asset_category c where c.id=p_category_id and not coalesce(c.is_free_reference,false));
 get diagnostics affected=row_count; return affected;
end $$;
revoke all on function public.admin_set_asset_standard_price(text,integer) from public,anon;
grant execute on function public.admin_set_asset_standard_price(text,integer) to authenticated;
update public.catalog_asset a set credit_cost=p.credits,credit_cost_influencer=p.credits,credit_cost_production=p.credits,credit_cost_brands=p.credits from public.asset_standard_price p join public.asset_category c on c.id=p.category_id where a.category_id=p.category_id and not coalesce(c.is_free_reference,false) and not coalesce(a.is_digital_download,false) and not coalesce(a.is_product_placement,false);
insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','Standard asset pricing','{"en":"Standard asset pricing","fr":"Tarification standardisée des assets"}'),
('ui','Save price','{"en":"Save price","fr":"Enregistrer le tarif"}'),
('ui','Free creation tools','{"en":"Free creation tools","fr":"Outils de création gratuits"}'),
('ui','Price updated','{"en":"Price updated","fr":"Tarif mis à jour"}'),
('ui','Credits','{"en":"Credits","fr":"Crédits"}'),
('ui','Pricing applies to commercial assets only','{"en":"Pricing applies to commercial assets only","fr":"Tarification réservée aux assets commerciaux"}')
on conflict(namespace,source_key) do nothing;
