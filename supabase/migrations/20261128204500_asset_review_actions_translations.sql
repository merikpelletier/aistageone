insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','Review asset','{"en":"Review","fr":"Réviser"}'),
('ui','Edit asset','{"en":"Edit","fr":"Modifier"}'),
('ui','Approve and publish','{"en":"Approve and publish","fr":"Approuver et publier"}')
on conflict(namespace,source_key) do nothing;
