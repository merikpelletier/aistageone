insert into public.translation_dictionary(namespace,source_key,translations,synonyms) values
('ui','studio.assistant.transfer.open','{"en":"Transfer to tool","fr":"Transférer vers l’outil"}'::jsonb,'{}'::jsonb),
('ui','studio.assistant.transfer.destination','{"en":"Destination","fr":"Destination"}'::jsonb,'{}'::jsonb),
('ui','studio.assistant.transfer.transformation_prompt','{"en":"Transformation prompt","fr":"Prompt de transformation"}'::jsonb,'{}'::jsonb),
('ui','studio.assistant.transfer.costume_description','{"en":"Costume description","fr":"Description du costume"}'::jsonb,'{}'::jsonb),
('ui','studio.assistant.transfer.edit','{"en":"Review text","fr":"Relire le texte"}'::jsonb,'{}'::jsonb),
('ui','studio.assistant.transfer.current','{"en":"Current text","fr":"Texte actuel"}'::jsonb,'{}'::jsonb),
('ui','studio.assistant.transfer.append','{"en":"Append","fr":"Ajouter"}'::jsonb,'{}'::jsonb),
('ui','studio.assistant.transfer.replace','{"en":"Replace","fr":"Remplacer"}'::jsonb,'{}'::jsonb),
('ui','studio.assistant.transfer.confirm','{"en":"Apply text","fr":"Appliquer le texte"}'::jsonb,'{}'::jsonb),
('ui','studio.assistant.transfer.done','{"en":"Text applied. No generation started.","fr":"Texte appliqué. Aucune génération lancée."}'::jsonb,'{}'::jsonb),
('ui','studio.assistant.transfer.stale','{"en":"The target changed. Reopen the transfer from the current tool.","fr":"La destination a changé. Relance le transfert depuis l’outil actif."}'::jsonb,'{}'::jsonb)
on conflict(namespace,source_key) do update set translations=public.translation_dictionary.translations || excluded.translations, updated_at=now();
