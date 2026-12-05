alter table public.creative_direction_entry
  add column editorial_needs text[] not null default '{}'::text[],
  add column editorial_notes text not null default '',
  add constraint creative_direction_editorial_valid check (
    editorial_needs <@ array['up_to_date','review','reedit','translate','dub','complete','withdraw']::text[]
    and array_position(editorial_needs,null) is null
    and cardinality(editorial_needs)<=7
    and (not ('up_to_date'=any(editorial_needs)) or cardinality(editorial_needs)=1)
    and char_length(editorial_notes)<=20000
    and (kind='production' or (cardinality(editorial_needs)=0 and editorial_notes=''))
  );
insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','creative_room.editorial_needs','{"en":"Editorial needs","fr":"Besoins éditoriaux"}'::jsonb),
('ui','creative_room.editorial_notes','{"en":"Editorial notes","fr":"Notes éditoriales"}'::jsonb),
('ui','creative_room.editorial_filter','{"en":"All editorial needs","fr":"Tous les besoins éditoriaux"}'::jsonb),
('ui','creative_room.editorial_unassessed','{"en":"To assess","fr":"À évaluer"}'::jsonb),
('ui','creative_room.editorial_up_to_date','{"en":"Up to date","fr":"À jour"}'::jsonb),
('ui','creative_room.editorial_review','{"en":"To review","fr":"À réviser"}'::jsonb),
('ui','creative_room.editorial_reedit','{"en":"To re-edit","fr":"À rééditer"}'::jsonb),
('ui','creative_room.editorial_translate','{"en":"To translate","fr":"À traduire"}'::jsonb),
('ui','creative_room.editorial_dub','{"en":"To dub","fr":"À doubler"}'::jsonb),
('ui','creative_room.editorial_complete','{"en":"To complete","fr":"À compléter"}'::jsonb),
('ui','creative_room.editorial_withdraw','{"en":"To withdraw","fr":"À retirer"}'::jsonb),
('ui','creative_room.editorial_hint','{"en":"Select one or more needs. This does not change publication status.","fr":"Choisis un ou plusieurs besoins. Cela ne modifie pas le statut de publication."}'::jsonb)
on conflict(namespace,source_key) do nothing;
notify pgrst, 'reload schema';
