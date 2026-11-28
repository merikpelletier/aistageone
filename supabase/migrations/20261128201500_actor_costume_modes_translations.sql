insert into public.translation_dictionary(namespace,source_key,translations,synonyms) values
('ui','actor.mode.choose','{"en":"Choose your creation mode","fr":"Choisir le mode de création"}'::jsonb,'{}'::jsonb),
('ui','actor.mode.actor','{"en":"Actor","fr":"Acteur"}'::jsonb,'{}'::jsonb),
('ui','actor.mode.actor_desc','{"en":"Create a character","fr":"Créer un personnage"}'::jsonb,'{}'::jsonb),
('ui','actor.mode.costume_desc','{"en":"Create a reusable costume","fr":"Créer un costume réutilisable"}'::jsonb,'{}'::jsonb),
('ui','actor.mode.costume_title','{"en":"Design a costume","fr":"Créer un costume"}'::jsonb,'{}'::jsonb),
('ui','actor.mode.back','{"en":"Creation modes","fr":"Modes de création"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.name','{"en":"Costume name","fr":"Nom du costume"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.description','{"en":"Describe clothing, materials, colors and accessories","fr":"Décrire les vêtements, les matières, les couleurs et les accessoires"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.references','{"en":"Wardrobe references","fr":"Références vestimentaires"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.vault','{"en":"My Vault","fr":"Ma Voûte"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.shop','{"en":"Assets Shop","fr":"Boutique de ressources"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.remove','{"en":"Remove reference","fr":"Retirer la référence"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.generate','{"en":"Generate costume","fr":"Générer le costume"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.generate_error','{"en":"Costume generation failed","fr":"Échec de la génération du costume"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.preview','{"en":"Costume preview","fr":"Aperçu du costume"}'::jsonb,'{}'::jsonb),
('ui','actor.costume.vault_saved','{"en":"Costume saved to Vault","fr":"Costume enregistré dans la Voûte"}'::jsonb,'{}'::jsonb),
('ui','vault.category.costume','{"en":"Costume","fr":"Costume"}'::jsonb,'{}'::jsonb)
on conflict(namespace,source_key) do update set translations=public.translation_dictionary.translations || excluded.translations, updated_at=now();
