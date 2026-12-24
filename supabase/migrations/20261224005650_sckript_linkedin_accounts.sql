alter table public.marketing_social_config
 drop constraint marketing_social_config_provider_check,
 drop constraint marketing_social_config_brand_check,
 add constraint marketing_social_config_provider_check check(provider in ('meta','youtube','linkedin_profile','linkedin_page')),
 add constraint marketing_social_config_brand_check check(
   (brand in ('aistage','leplateau') and provider in ('meta','youtube')) or
   (brand='sckript' and ((provider='meta' and client_id='1834741341142178') or provider in ('linkedin_profile','linkedin_page')))
 );

CREATE OR REPLACE FUNCTION public.marketing_social_list_config()
 RETURNS TABLE(brand text, provider text, client_id text, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not public.is_admin() then raise exception 'admin_required' using errcode='42501'; end if;
 return query select c.brand,c.provider,c.client_id,c.updated_at from public.marketing_social_config c where c.provider not in ('linkedin_profile','linkedin_page') or auth.uid()='fd3ceec1-0d99-4d7e-9793-284e342efe90'::uuid;
end $function$
;

CREATE OR REPLACE FUNCTION public.marketing_social_save_config(p_brand text, p_provider text, p_client_id text, p_secret text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sid uuid;
begin
 if not public.is_admin() then raise exception 'admin_required' using errcode='42501'; end if;
 if p_provider in ('linkedin_profile','linkedin_page') then
   if p_brand is distinct from 'sckript' or auth.uid() is distinct from 'fd3ceec1-0d99-4d7e-9793-284e342efe90'::uuid then raise exception 'owner_required' using errcode='42501'; end if;
   if coalesce(trim(p_client_id),'') !~ '^[a-zA-Z0-9_-]{4,128}$' or coalesce(length(trim(p_secret)),0) not between 1 and 4096 then raise exception 'invalid_configuration'; end if;
 elsif p_brand='sckript' and (auth.uid() is distinct from 'fd3ceec1-0d99-4d7e-9793-284e342efe90'::uuid or p_provider<>'meta' or trim(p_client_id)<>'1834741341142178') then
   raise exception 'owner_required' using errcode='42501';
 end if;
 if p_brand not in ('aistage','leplateau','sckript') or p_provider not in ('meta','youtube','linkedin_profile','linkedin_page') or length(trim(p_client_id)) not between 1 and 512 or length(p_secret) not between 1 and 4096 then raise exception 'invalid_configuration'; end if;
 perform pg_advisory_xact_lock(hashtextextended('marketing-social:'||p_brand||':'||p_provider,0));
 select secret_id into sid from public.marketing_social_config where brand=p_brand and provider=p_provider;
 if sid is null then sid:=vault.create_secret(p_secret,'marketing-social-'||p_brand||'-'||p_provider,'Marketing OAuth client secret');
 else perform vault.update_secret(sid,p_secret); end if;
 insert into public.marketing_social_config(brand,provider,client_id,secret_id) values(p_brand,p_provider,trim(p_client_id),sid) on conflict(brand,provider) do update set client_id=excluded.client_id,secret_id=excluded.secret_id,updated_at=now();
end $function$
;

-- Serialize replacement and removal to avoid orphaned or duplicate Vault entries.
create function public.marketing_linkedin_connection(p_provider text,p_config_time timestamptz,p_account text,p_name text,p_token text,p_expiry timestamptz,p_scope text)
returns void language plpgsql security definer set search_path='' as $$
declare old_id uuid; sid uuid;
begin
 if p_provider is null or p_provider not in ('linkedin_profile','linkedin_page') or nullif(p_account,'') is null then raise exception 'invalid_selection'; end if;
 perform pg_advisory_xact_lock(hashtextextended('marketing-social:sckript:'||p_provider,0));
 if not exists(select 1 from public.marketing_social_config where brand='sckript' and provider=p_provider and updated_at=p_config_time) then raise exception 'configuration_changed'; end if;
 select token_id into old_id from public.marketing_social_connections where brand='sckript' and provider=p_provider and network=p_provider and account_id=p_account;
 if p_token is null then
   delete from public.marketing_social_connections where brand='sckript' and provider=p_provider and network=p_provider and account_id=p_account;
 else
   if exists(select 1 from public.marketing_social_connections where brand='sckript' and provider=p_provider and account_id<>p_account) then raise exception 'account_mismatch'; end if;
   sid:=public.marketing_oauth_store(p_token);
   insert into public.marketing_social_connections(brand,provider,network,account_id,account_name,token_id,expires_at,scopes,verified_at)
   values('sckript',p_provider,p_provider,p_account,p_name,sid,p_expiry,p_scope,now())
   on conflict(brand,provider,network,account_id) do update set account_name=excluded.account_name,token_id=excluded.token_id,expires_at=excluded.expires_at,scopes=excluded.scopes,verified_at=now();
 end if;
 if old_id is not null then perform public.marketing_oauth_delete(old_id); end if;
end $$;
revoke all on function public.marketing_linkedin_connection(text,timestamptz,text,text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.marketing_linkedin_connection(text,timestamptz,text,text,text,timestamptz,text) to service_role;
