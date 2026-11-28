create table public.asset_credit_sale (
 id uuid primary key default gen_random_uuid(), asset_id text not null references public.catalog_asset(id), buyer_id uuid not null, seller_id uuid, purchase_id uuid not null unique references public.asset_purchase(id), license_id text not null unique references public.asset_license(id), credits integer not null check(credits>0), gross_cad numeric(14,2) not null check(gross_cad>0), settlement_status text not null default 'funding_review' check(settlement_status in ('funding_review','platform_sale','payable','paid','reversed')), created_at timestamptz not null default now(), unique(buyer_id,asset_id)
);
alter table public.asset_credit_sale enable row level security;
revoke all on public.asset_credit_sale from public,anon,authenticated;
grant select on public.asset_credit_sale to authenticated;
grant select,insert,update on public.asset_credit_sale to service_role;
create policy asset_credit_sale_read on public.asset_credit_sale for select to authenticated using (buyer_id=auth.uid() or seller_id=auth.uid() or public.is_admin());
CREATE OR REPLACE FUNCTION public.purchase_standard_asset(p_asset_id text, p_expected_credits integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); em text; a public.catalog_asset%rowtype; b public.user_token_balance%rowtype; existing public.asset_credit_sale%rowtype; cost integer; rate numeric; gross numeric; pid uuid; lid text; bal double precision;
begin
 if uid is null then raise exception 'unauthorized'; end if;
 select email into em from auth.users where id=uid;
 if em is null then raise exception 'unauthorized'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':'||p_asset_id,0));
 select * into existing from public.asset_credit_sale where buyer_id=uid and asset_id=p_asset_id;
 if found then return jsonb_build_object('ok',true,'already_owned',true,'license_id',existing.license_id); end if;
 select * into a from public.catalog_asset where id=p_asset_id for share;
 if not found or a.status<>'published' or not coalesce(a.rights_confirmed,false) or coalesce(a.is_digital_download,false) or coalesce(a.is_product_placement,false) then raise exception 'asset_unavailable'; end if;
 if a.owner_id=uid then return jsonb_build_object('ok',true,'already_owned',true); end if;
 select p.credits into cost from public.asset_standard_price p join public.asset_category c on c.id=p.category_id where p.category_id=a.category_id and not coalesce(c.is_free_reference,false);
 if cost is null or cost<=0 or cost is distinct from p_expected_credits then raise exception 'price_changed'; end if;
 if exists(select 1 from public.asset_license l where l.asset_id=a.id and l.buyer_id=uid and l.status='active' and (l.expiration_date is null or l.expiration_date>now())) then return jsonb_build_object('ok',true,'already_owned',true); end if;
 select credit_value_cad into rate from public.credit_economy_settings where id=true;
 if rate is null or rate<=0 then raise exception 'credit_rate_unavailable'; end if;
 gross:=round(cost*rate,2);
 select * into b from public.user_token_balance where lower(user_email)=lower(em) for update;
 if not found or coalesce(b.balance,0)<cost or b.balance='NaN'::double precision or b.balance='Infinity'::double precision then raise exception 'insufficient_credits'; end if;
 bal:=b.balance-cost;
 update public.user_token_balance set balance=bal,last_updated=now(),updated_date=now() where id=b.id;
 insert into public.asset_purchase(checkout_reference,asset_id,buyer_id,buyer_email,subtotal,tax_amount,total_amount,currency,provider,status,completed_at) values(gen_random_uuid()::text,a.id,uid,em,gross,0,gross,'CAD','credits','completed',now()) returning id into pid;
 insert into public.asset_license(asset_id,buyer_id,buyer_email,license_code,license_type,credits_spent,status,purchase_id) values(a.id,uid,em,gen_random_uuid()::text,'studio',cost,'active',pid) returning id into lid;
 insert into public.token_transaction(user_email,created_by_id,created_by,transaction_type,token_amount,balance_after,related_entity,payment_id,created_at) values(em,uid::text,em,'usage',-cost,bal,a.id,pid::text,now());
 -- Current catalog belongs to platform; future verified seller attribution requires explicit registration.
 insert into public.asset_credit_sale(asset_id,buyer_id,purchase_id,license_id,credits,gross_cad,settlement_status) values(a.id,uid,pid,lid,cost,gross,'platform_sale');
 return jsonb_build_object('ok',true,'license_id',lid,'credits',cost,'balance_after',bal);
end $function$;
revoke all on function public.purchase_standard_asset(text,integer) from public,anon;
grant execute on function public.purchase_standard_asset(text,integer) to authenticated;
