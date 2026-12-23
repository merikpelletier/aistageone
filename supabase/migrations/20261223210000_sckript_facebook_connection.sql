alter table public.marketing_social_config
 drop constraint marketing_social_config_brand_check,
 add constraint marketing_social_config_brand_check check (brand in ('aistage','leplateau') or
 (brand='sckript' and provider='meta' and client_id='1834741341142178'));

CREATE OR REPLACE FUNCTION public.marketing_social_save_config(p_brand text, p_provider text, p_client_id text, p_secret text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sid uuid;
begin
 if not public.is_admin() then raise exception 'admin_required' using errcode='42501'; end if;
 if p_brand='sckript' and (auth.uid() is distinct from 'fd3ceec1-0d99-4d7e-9793-284e342efe90'::uuid or p_provider<>'meta' or trim(p_client_id)<>'1834741341142178') then
   raise exception 'owner_required' using errcode='42501';
 end if;
 if p_brand not in ('aistage','leplateau','sckript') or p_provider not in ('meta','youtube') or length(trim(p_client_id)) not between 1 and 512 or length(p_secret) not between 1 and 4096 then raise exception 'invalid_configuration'; end if;
 perform pg_advisory_xact_lock(hashtextextended('marketing-social:'||p_brand||':'||p_provider,0));
 select secret_id into sid from public.marketing_social_config where brand=p_brand and provider=p_provider;
 if sid is null then sid:=vault.create_secret(p_secret,'marketing-social-'||p_brand||'-'||p_provider,'Marketing OAuth client secret');
 else perform vault.update_secret(sid,p_secret); end if;
 insert into public.marketing_social_config(brand,provider,client_id,secret_id) values(p_brand,p_provider,trim(p_client_id),sid) on conflict(brand,provider) do update set client_id=excluded.client_id,secret_id=excluded.secret_id,updated_at=now();
end $function$;

insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','Facebook user access token','{"en":"Facebook user access token","fr":"Jeton utilisateur Facebook"}'::jsonb),
('ui','Connect Facebook','{"en":"Connect Facebook","fr":"Connecter Facebook"}'::jsonb),
('ui','Facebook connection failed. Check the app secret, user token and Page permissions.','{"en":"Facebook connection failed. Check the app secret, user token and Page permissions.","fr":"Connexion Facebook impossible. Vérifie la clé secrète de l’application, le jeton utilisateur et les droits sur la Page."}'::jsonb)
on conflict(namespace,source_key) do nothing;