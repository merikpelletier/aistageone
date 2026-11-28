create table public.asset_shop_seller (
 seller_id uuid primary key references auth.users(id),
 sales_access_until timestamptz not null,
 enabled boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.asset_shop_seller_listing (
 asset_id text primary key references public.catalog_asset(id),
 seller_id uuid not null references public.asset_shop_seller(seller_id),
 approved_at timestamptz not null default now()
);
alter table public.asset_shop_seller enable row level security;
alter table public.asset_shop_seller_listing enable row level security;
revoke all on public.asset_shop_seller,public.asset_shop_seller_listing from public,anon,authenticated;
grant select on public.asset_shop_seller,public.asset_shop_seller_listing to authenticated;
grant select,insert,update,delete on public.asset_shop_seller,public.asset_shop_seller_listing to service_role;
create policy seller_read on public.asset_shop_seller for select to authenticated using(seller_id=auth.uid() or public.is_admin());
create policy seller_listing_read on public.asset_shop_seller_listing for select to authenticated using(seller_id=auth.uid() or public.is_admin());
create function public.attribute_asset_credit_sale() returns trigger language plpgsql security definer set search_path='' as $$
declare seller uuid;
begin
 select l.seller_id into seller from public.asset_shop_seller_listing l join public.asset_shop_seller s on s.seller_id=l.seller_id join public.catalog_asset a on a.id=l.asset_id and a.owner_id=l.seller_id where l.asset_id=new.asset_id and s.enabled and s.sales_access_until>now();
 if found then
   if seller=new.buyer_id then raise exception 'self_purchase'; end if;
   new.seller_id:=seller;
   new.settlement_status:='funding_review';
 elsif exists(select 1 from public.asset_shop_seller_listing l where l.asset_id=new.asset_id) then
   raise exception 'seller_access_unavailable';
 else
   new.seller_id:=null;
   new.settlement_status:='platform_sale';
 end if;
 return new;
end $$;
revoke all on function public.attribute_asset_credit_sale() from public,anon,authenticated;
create trigger attribute_asset_credit_sale before insert on public.asset_credit_sale for each row execute function public.attribute_asset_credit_sale();
-- No existing listing is attributed to a seller; all existing catalog assets belong to the platform.
