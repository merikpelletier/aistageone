create table public.marketing_facebook_deliveries (
 id uuid primary key default gen_random_uuid(),
 draft_id uuid not null,
 revision timestamptz not null,
 approved_by uuid not null check (approved_by='fd3ceec1-0d99-4d7e-9793-284e342efe90'),
 page_id text not null check(page_id='115310049841736'),
 language text not null check(language in ('fr','en')),
 title text not null,
 fingerprint text not null,
 created_at timestamptz not null default now(),
 scheduled_at timestamptz,
 state text not null default 'sending' check(state in ('sending','scheduled','published','unknown','failed')),
 remote_id text,
 error_code integer
);
create unique index facebook_one_delivery on public.marketing_facebook_deliveries(draft_id) where state <> 'failed';
alter table public.marketing_facebook_deliveries enable row level security;
revoke all on public.marketing_facebook_deliveries from public, anon, authenticated;
grant select on public.marketing_facebook_deliveries to authenticated;
grant select,insert,update on public.marketing_facebook_deliveries to service_role;
create policy facebook_owner_history on public.marketing_facebook_deliveries for select to authenticated using (approved_by=auth.uid() and public.is_admin());

insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','Sending to Facebook','{"en":"Sending to Facebook","fr":"Envoi à Facebook en cours"}'::jsonb),
('ui','Published on Facebook','{"en":"Published on Facebook","fr":"Publié sur Facebook"}'::jsonb),
('ui','Scheduled on Facebook','{"en":"Scheduled on Facebook","fr":"Programmé sur Facebook"}'::jsonb),
('ui','Check Facebook before retrying','{"en":"Check Facebook before retrying","fr":"Envoi incertain. Vérifie la Page dans Meta Business Suite avant tout nouvel envoi."}'::jsonb),
('ui','Facebook rejected the submission','{"en":"Facebook rejected the submission","fr":"Échec de l’envoi à Facebook"}'::jsonb),
('ui','Reopen the preview. The draft has changed.','{"en":"Reopen the preview. The draft has changed.","fr":"Le brouillon a changé. Actualise la page et rouvre l’aperçu."}'::jsonb),
('ui','Already submitted. Check the history.','{"en":"Already submitted. Check the history.","fr":"Envoi déjà enregistré. Consulte l’historique."}'::jsonb),
('ui','Choose a time between 10 minutes and 30 days from now.','{"en":"Choose a time between 10 minutes and 30 days from now.","fr":"Choisis une date dans 10 minutes à 30 jours."}'::jsonb),
('ui','Add a caption and use up to 10 authorized photos. Video is not supported here.','{"en":"Add a caption and use up to 10 authorized photos. Video is not supported here.","fr":"Ajoute un texte et jusqu’à 10 photos autorisées. La vidéo n’est pas prise en charge ici."}'::jsonb),
('ui','Reconnect Facebook in Social Accounts','{"en":"Reconnect Facebook in Social Accounts","fr":"Reconnecte Facebook dans Comptes sociaux."}'::jsonb),
('ui','Check the connection and history before retrying.','{"en":"Check the connection and history before retrying.","fr":"Vérifie la connexion et l’historique avant de réessayer."}'::jsonb),
('ui','Facebook history','{"en":"Facebook history","fr":"Historique Facebook"}'::jsonb),
('ui','Facebook preview','{"en":"Facebook preview","fr":"Aperçu Facebook"}'::jsonb),
('ui','Publish now','{"en":"Publish now","fr":"Publier maintenant"}'::jsonb),
('ui','Schedule on Facebook','{"en":"Schedule on Facebook","fr":"Programmer sur Facebook"}'::jsonb),
('ui','After confirmation, manage the schedule in Meta Business Suite.','{"en":"After confirmation, manage the schedule in Meta Business Suite.","fr":"Après confirmation, gère la programmation dans Meta Business Suite."}'::jsonb),
('ui','Approve and publish now','{"en":"Approve and publish now","fr":"Approuver et publier maintenant"}'::jsonb),
('ui','Approve and schedule on Facebook','{"en":"Approve and schedule on Facebook","fr":"Approuver et programmer sur Facebook"}'::jsonb),
('ui','Confirm Facebook delivery in Publishing Studio.','{"en":"Confirm Facebook delivery in Publishing Studio.","fr":"Confirme l’envoi à Facebook dans le studio de publication."}'::jsonb)
on conflict(namespace,source_key) do nothing;