create table public.actor_accessory_templates (
 zone_key text not null check (zone_key in ('head','neck','torso','arms','waist','legs','feet')),
 template_key text not null check (template_key in ('male','female','neutral')),
 image_url text, updated_at timestamptz not null default now(), primary key(zone_key,template_key)
);
alter table public.actor_accessory_templates enable row level security;
revoke all on public.actor_accessory_templates from public,anon,authenticated;
grant select,update on public.actor_accessory_templates to authenticated;
create policy actor_accessory_read on public.actor_accessory_templates for select to authenticated using (true);
create policy actor_accessory_admin_update on public.actor_accessory_templates for update to authenticated using (public.is_admin()) with check(public.is_admin());
insert into public.actor_accessory_templates(zone_key,template_key) values ('head','male'),('head','female'),('head','neutral'),('neck','male'),('neck','female'),('neck','neutral'),('torso','male'),('torso','female'),('torso','neutral'),('arms','male'),('arms','female'),('arms','neutral'),('waist','male'),('waist','female'),('waist','neutral'),('legs','male'),('legs','female'),('legs','neutral'),('feet','male'),('feet','female'),('feet','neutral');
insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','actor.accessory.admin','{"en":"Accessory templates","fr":"Templates d’accessoires"}'),
('ui','actor.accessory.title','{"en":"Accessory","fr":"Accessoire"}'),
('ui','actor.accessory.desc','{"en":"Create reusable accessories","fr":"Créer des accessoires réutilisables"}'),
('ui','actor.accessory.design','{"en":"Design an accessory","fr":"Créer un accessoire"}'),
('ui','actor.accessory.zone','{"en":"Body zone","fr":"Zone du corps"}'),
('ui','actor.accessory.type','{"en":"Accessory type","fr":"Type d’accessoire"}'),
('ui','actor.accessory.select','{"en":"Choose an accessory base","fr":"Choisir une base d’accessoire"}'),
('ui','actor.accessory.name','{"en":"Accessory name","fr":"Nom de l’accessoire"}'),
('ui','actor.accessory.description','{"en":"Describe the accessory, materials, colors and details","fr":"Décrire l’accessoire, les matériaux, les couleurs et les détails"}'),
('ui','actor.accessory.references','{"en":"Accessory references","fr":"Références de l’accessoire"}'),
('ui','actor.accessory.generate','{"en":"Generate accessory","fr":"Générer l’accessoire"}'),
('ui','actor.accessory.generate_error','{"en":"Accessory generation failed","fr":"Échec de la génération de l’accessoire"}'),
('ui','actor.accessory.preview','{"en":"Accessory preview","fr":"Aperçu de l’accessoire"}'),
('ui','actor.accessory.vault_saved','{"en":"Accessory saved to Vault","fr":"Accessoire enregistré dans la Voûte"}'),
('ui','actor.accessory.zone.head','{"en":"Head","fr":"Tête"}'),
('ui','actor.accessory.zone.neck','{"en":"Neck","fr":"Cou"}'),
('ui','actor.accessory.zone.torso','{"en":"Torso","fr":"Torse"}'),
('ui','actor.accessory.zone.arms','{"en":"Arms & hands","fr":"Bras et mains"}'),
('ui','actor.accessory.zone.waist','{"en":"Waist","fr":"Taille"}'),
('ui','actor.accessory.zone.legs','{"en":"Legs","fr":"Jambes"}'),
('ui','actor.accessory.zone.feet','{"en":"Feet","fr":"Pieds"}'),
('ui','actor.accessory.type.hair','{"en":"Hair","fr":"Cheveux"}'),
('ui','actor.accessory.type.hats','{"en":"Hats","fr":"Chapeaux"}'),
('ui','actor.accessory.type.headbands','{"en":"Headbands & crowns","fr":"Serre-têtes et couronnes"}'),
('ui','actor.accessory.type.glasses','{"en":"Glasses","fr":"Lunettes"}'),
('ui','actor.accessory.type.masks','{"en":"Masks","fr":"Masques"}'),
('ui','actor.accessory.type.earrings','{"en":"Earrings","fr":"Boucles d’oreilles"}'),
('ui','actor.accessory.type.headgear','{"en":"Helmets & headphones","fr":"Casques et écouteurs"}'),
('ui','actor.accessory.type.other','{"en":"Other","fr":"Autres"}'),
('ui','actor.accessory.type.necklace','{"en":"Necklaces","fr":"Colliers"}'),
('ui','actor.accessory.type.scarf','{"en":"Scarves","fr":"Foulards"}'),
('ui','actor.accessory.type.brooch','{"en":"Brooches","fr":"Broches"}'),
('ui','actor.accessory.type.harness','{"en":"Harnesses","fr":"Harnais"}'),
('ui','actor.accessory.type.gloves','{"en":"Gloves","fr":"Gants"}'),
('ui','actor.accessory.type.bracelet','{"en":"Bracelets","fr":"Bracelets"}'),
('ui','actor.accessory.type.ring','{"en":"Rings","fr":"Bagues"}'),
('ui','actor.accessory.type.belt','{"en":"Belts","fr":"Ceintures"}'),
('ui','actor.accessory.type.bag','{"en":"Bags","fr":"Sacs"}'),
('ui','actor.accessory.type.legwear','{"en":"Leg accessories","fr":"Accessoires de jambes"}'),
('ui','actor.accessory.type.footwear','{"en":"Footwear","fr":"Chaussures"}')
on conflict(namespace,source_key) do nothing;
