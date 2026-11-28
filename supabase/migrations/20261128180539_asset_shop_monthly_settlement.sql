alter table public.asset_shop_commerce_settings add column payout_minimum_cad numeric(12,2) not null default 25 check(payout_minimum_cad>0);
create table public.asset_shop_monthly_settlement (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null references public.asset_shop_seller(seller_id),
 settlement_month date not null check(extract(day from settlement_month)=1),
 amount_cad numeric(14,2) not null check(amount_cad>0),
 status text not null default 'prepared' check(status in ('prepared','transferring','transferred','failed','reconciled')),
 stripe_transfer_id text unique,
 created_at timestamptz not null default now(),
 unique(seller_id,settlement_month)
);
alter table public.asset_shop_monthly_settlement enable row level security;
revoke all on public.asset_shop_monthly_settlement from public,anon,authenticated;
grant select on public.asset_shop_monthly_settlement to authenticated;
grant select,insert,update on public.asset_shop_monthly_settlement to service_role;
create policy monthly_settlement_read on public.asset_shop_monthly_settlement for select to authenticated using(seller_id=auth.uid() or public.is_admin());
alter table public.asset_credit_sale add column settlement_id uuid references public.asset_shop_monthly_settlement(id), add column verified_funding_cad numeric(14,2) check(verified_funding_cad>=0 and verified_funding_cad<=gross_cad), add column management_fee_cad numeric(14,2) check(management_fee_cad>=0 and management_fee_cad<=gross_cad);
-- Only trusted reconciliation may mark funds payable. No automatic assumption of purchased credit backing.
create function public.prepare_asset_shop_monthly_settlements(p_month date) returns integer language plpgsql security invoker set search_path='' as $$
declare r record; sid uuid; n integer:=0; threshold numeric; total numeric;
begin
 if p_month is null or extract(day from p_month)<>1 or p_month>=date_trunc('month',now() at time zone 'America/Toronto')::date then raise exception 'Completed month required'; end if;
 perform pg_advisory_xact_lock(hashtextextended('asset_shop_monthly_settlements',0));
 select payout_minimum_cad into threshold from public.asset_shop_commerce_settings where id=true;
 if threshold is null then raise exception 'Threshold unavailable'; end if;
 for r in select distinct seller_id from public.asset_credit_sale where seller_id is not null and settlement_status='payable' and settlement_id is null and created_at<((p_month+interval '1 month')::timestamp at time zone 'America/Toronto') loop
   if exists(select 1 from public.asset_shop_monthly_settlement where seller_id=r.seller_id and settlement_month=p_month) then continue; end if;
   perform 1 from public.asset_credit_sale where seller_id=r.seller_id and settlement_status='payable' and settlement_id is null and created_at<((p_month+interval '1 month')::timestamp at time zone 'America/Toronto') for update;
   select sum(verified_funding_cad-management_fee_cad) into total from public.asset_credit_sale where seller_id=r.seller_id and settlement_status='payable' and settlement_id is null and verified_funding_cad=gross_cad and management_fee_cad is not null and created_at<((p_month+interval '1 month')::timestamp at time zone 'America/Toronto');
   if total is null or total<threshold then continue; end if;
   insert into public.asset_shop_monthly_settlement(seller_id,settlement_month,amount_cad) values(r.seller_id,p_month,total) returning id into sid;
   update public.asset_credit_sale set settlement_id=sid where seller_id=r.seller_id and settlement_status='payable' and settlement_id is null and verified_funding_cad=gross_cad and management_fee_cad is not null and created_at<((p_month+interval '1 month')::timestamp at time zone 'America/Toronto');
   n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.prepare_asset_shop_monthly_settlements(date) from public,anon,authenticated;
grant execute on function public.prepare_asset_shop_monthly_settlements(date) to service_role;
grant select on public.asset_shop_commerce_settings to service_role;
insert into public.translation_dictionary(namespace,source_key,translations) values ('ui','assetshop.payoutminimum','{"en":"Minimum monthly settlement (CAD)","fr":"Seuil de versement mensuel (CAD)"}'),('ui','assetshop.settlements','{"en":"Monthly settlements","fr":"Règlements mensuels"}'),('ui','assetshop.settlementnotice','{"en":"Only verified funded sales can be settled. Bank transfers are not activated.","fr":"Seules les ventes dont le financement est vérifié peuvent être réglées. Les transferts bancaires ne sont pas activés."}') on conflict(namespace,source_key) do nothing;
