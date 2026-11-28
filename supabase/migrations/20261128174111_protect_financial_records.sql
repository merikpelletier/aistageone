-- Preserve owner reads and administrator workflows, deny direct member financial writes.
do $$
declare t text; op text;
begin
 foreach t in array array['user_token_balance','token_transaction','member_earnings','asset_license','asset_purchase'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke truncate,trigger,references on public.%I from public,anon,authenticated',t);
   execute format('revoke insert,update,delete on public.%I from public,anon',t);
   execute format('grant select,insert,update,delete on public.%I to service_role',t);
   execute format('create policy financial_admin_insert on public.%I as restrictive for insert to authenticated with check (public.is_admin())',t);
   execute format('create policy financial_admin_update on public.%I as restrictive for update to authenticated using (public.is_admin()) with check (public.is_admin())',t);
   execute format('create policy financial_admin_delete on public.%I as restrictive for delete to authenticated using (public.is_admin())',t);
 end loop;
end $$;
-- Existing permissive prelaunch policies cannot override these restrictive guards.
