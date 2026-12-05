create view public.creative_direction_production_live with (security_invoker=true) as
select e.id,e.created_by_id,e.created_date,e.updated_date,e.kind,
 coalesce(nullif(d.title,''),e.title) as title,
 e.entry_date,e.entry_time,e.owner,e.priority,e.status,e.progress,e.details,e.blockers,e.project_name,e.recurring_key,e.editorial_needs,e.editorial_notes,e.dossier_id,
 d.status as dossier_status,d.cover_image as dossier_cover_image,d.cover_image_landscape as dossier_cover_image_landscape,
 d.original_language as dossier_original_language,d.default_language as dossier_default_language,d.audio_languages as dossier_audio_languages,d.subtitle_languages as dossier_subtitle_languages,
 d.updated_date as dossier_updated_date
from public.creative_direction_entry e
left join public.dossier d on d.id=e.dossier_id
where e.kind='production';
revoke all on public.creative_direction_production_live from public,anon,authenticated;
grant select on public.creative_direction_production_live to authenticated;
insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','creative_room.source_dossier','{"en":"Linked dossier","fr":"Dossier associé"}'::jsonb),
('ui','creative_room.source_title','{"en":"Title from the dossier","fr":"Titre du Dossier"}'::jsonb),
('ui','creative_room.source_publication','{"en":"Publication status","fr":"État de publication"}'::jsonb),
('ui','creative_room.source_tracking','{"en":"Tracking status","fr":"État du suivi"}'::jsonb),
('ui','creative_room.source_audio','{"en":"Audio","fr":"Audio"}'::jsonb),
('ui','creative_room.source_subtitles','{"en":"Subtitles","fr":"Sous-titres"}'::jsonb),
('ui','creative_room.source_original','{"en":"Original language","fr":"Langue originale"}'::jsonb),
('ui','creative_room.source_default','{"en":"Default language","fr":"Langue par défaut"}'::jsonb),
('ui','creative_room.source_unpublished','{"en":"Unpublished","fr":"Non publié"}'::jsonb),
('ui','creative_room.source_draft','{"en":"Draft","fr":"Brouillon"}'::jsonb),
('ui','creative_room.source_pending','{"en":"Pending","fr":"En attente"}'::jsonb),
('ui','creative_room.source_review','{"en":"In review","fr":"En révision"}'::jsonb),
('ui','creative_room.source_rejected','{"en":"Rejected","fr":"Refusé"}'::jsonb),
('ui','creative_room.source_archived','{"en":"Archived","fr":"Archivé"}'::jsonb),
('ui','creative_room.source_unknown','{"en":"Unavailable","fr":"Indisponible"}'::jsonb),
('ui','creative_room.source_sync','{"en":"Title, cover, publication status and languages are read from the original dossier.","fr":"Le titre, la couverture, le statut de publication et les langues proviennent du Dossier original."}'::jsonb)
on conflict(namespace,source_key) do nothing;
notify pgrst, 'reload schema';
