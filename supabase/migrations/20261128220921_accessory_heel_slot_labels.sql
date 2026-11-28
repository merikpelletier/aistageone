insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','actor.accessory.feet.flat','{"en":"Flat","fr":"À plat"}'),
('ui','actor.accessory.feet.mid','{"en":"Mid heel","fr":"Talon intermédiaire"}'),
('ui','actor.accessory.feet.high','{"en":"High heel","fr":"Talon haut"}')
on conflict(namespace,source_key) do nothing;