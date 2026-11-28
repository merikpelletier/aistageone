create table public.asset_shop_commerce_settings (
 id boolean primary key default true check(id),
 annual_access_cad numeric(12,2) check(annual_access_cad>=0),
 management_fee_cad numeric(12,2) check(management_fee_cad>=0),
 updated_at timestamptz not null default now()
);
insert into public.asset_shop_commerce_settings(id) values(true);
alter table public.asset_shop_commerce_settings enable row level security;
revoke all on public.asset_shop_commerce_settings from public,anon,authenticated;
grant select,update on public.asset_shop_commerce_settings to authenticated;
create policy asset_commerce_admin on public.asset_shop_commerce_settings for all to authenticated using(public.is_admin()) with check(public.is_admin());
grant select,insert,update on public.asset_shop_seller to authenticated;
create policy seller_admin_insert on public.asset_shop_seller for insert to authenticated with check(public.is_admin());
create policy seller_admin_update on public.asset_shop_seller for update to authenticated using(public.is_admin()) with check(public.is_admin());
create function public.admin_asset_shop_sellers() returns table(seller_id uuid,email text,sales_access_until timestamptz,enabled boolean,stripe_connected boolean) language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Admin required'; end if;
 return query select u.id,u.email::text,s.sales_access_until,coalesce(s.enabled,false),exists(select 1 from public.creator_subscription_plan c where c.creator_id=u.id and c.stripe_account_id is not null and c.stripe_details_submitted and c.stripe_payouts_enabled) from auth.users u left join public.asset_shop_seller s on s.seller_id=u.id order by u.email;
end $$;
revoke all on function public.admin_asset_shop_sellers() from public,anon;
grant execute on function public.admin_asset_shop_sellers() to authenticated;
insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','assetshop.commerce','{"en":"Seller management","fr":"Gestion des vendeurs"}'),
('ui','assetshop.annual','{"en":"Annual sales access (CAD)","fr":"Accès annuel à la vente (CAD)"}'),
('ui','assetshop.fee','{"en":"Management fee per sale (CAD)","fr":"Frais de gestion par vente (CAD)"}'),
('ui','assetshop.save','{"en":"Save","fr":"Enregistrer"}'),
('ui','assetshop.enabled','{"en":"Sales enabled","fr":"Vente autorisée"}'),
('ui','assetshop.expiry','{"en":"Access expiry","fr":"Expiration de l’accès"}'),
('ui','assetshop.stripe','{"en":"Stripe Connect status (informational)","fr":"État Stripe Connect (informatif)"}'),
('ui','assetshop.connected','{"en":"Connected","fr":"Connecté"}'),
('ui','assetshop.notconnected','{"en":"Not connected","fr":"Non connecté"}'),
('ui','assetshop.sales','{"en":"Asset sales","fr":"Ventes d’assets"}'),
('ui','assetshop.gross','{"en":"Gross sales value (CAD)","fr":"Valeur brute des ventes (CAD)"}'),
('ui','assetshop.review','{"en":"Funding review","fr":"Financement à vérifier"}'),
('ui','assetshop.platform','{"en":"Platform sale","fr":"Vente de la plateforme"}'),
('ui','assetshop.payable','{"en":"Payable","fr":"À verser"}'),
('ui','assetshop.paid','{"en":"Paid","fr":"Versé"}'),
('ui','assetshop.reversed','{"en":"Reversed","fr":"Annulé"}'),
('ui','assetshop.empty','{"en":"No sales yet","fr":"Aucune vente pour le moment"}'),
('ui','assetshop.unconfigured','{"en":"Not configured","fr":"Non configuré"}'),
('ui','assetshop.saved','{"en":"Saved","fr":"Enregistré"}'),
('ui','assetshop.feenotice','{"en":"Fees are configuration only until the funded settlement engine is enabled.","fr":"Les frais sont configurables, mais ne sont pas prélevés tant que le moteur de règlement financé n’est pas activé."}')
on conflict(namespace,source_key) do nothing;
