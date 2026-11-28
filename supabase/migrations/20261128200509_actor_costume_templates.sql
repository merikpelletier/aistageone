create table if not exists public.actor_costume_templates (
 template_key text primary key check (template_key in ('male','female','neutral')),
 image_url text,
 updated_at timestamptz not null default now()
);
alter table public.actor_costume_templates enable row level security;
revoke all on public.actor_costume_templates from anon, authenticated;
grant select, update on public.actor_costume_templates to authenticated;
create policy actor_costume_read on public.actor_costume_templates for select to authenticated using (true);
create policy actor_costume_admin_update on public.actor_costume_templates for update to authenticated using (public.is_admin()) with check (public.is_admin());
insert into public.actor_costume_templates(template_key) values ('male'),('female'),('neutral') on conflict do nothing;
insert into public.translation_dictionary(namespace,source_key,translations,synonyms) values
('ui','actor.costume.title','{"en":"Costume","fr":"Costume"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.male','{"en":"Male","fr":"Homme"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.female','{"en":"Female","fr":"Femme"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.neutral','{"en":"Neutral","fr":"Neutre"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.empty','{"en":"Image not configured","fr":"Image à configurer"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.admin','{"en":"Costume templates","fr":"Templates de costumes"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.upload','{"en":"Upload image","fr":"Importer une image"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.replace','{"en":"Replace image","fr":"Remplacer l’image"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.saved','{"en":"Template updated","fr":"Template mis à jour"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.error','{"en":"Unable to load costume templates","fr":"Impossible de charger les templates de costumes"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.upload_error','{"en":"Image upload failed","fr":"Échec de l’importation"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.select','{"en":"Choose a costume base","fr":"Choisir une base de costume"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.invalid','{"en":"Choose a PNG, JPEG or WebP image","fr":"Choisir une image PNG, JPEG ou WebP"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.loading','{"en":"Loading…","fr":"Chargement…"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.selected','{"en":"Selected","fr":"Sélectionné"}'::jsonb,'{}'::jsonb)
on conflict(namespace,source_key) do update set translations=public.translation_dictionary.translations || excluded.translations, updated_at=now();
