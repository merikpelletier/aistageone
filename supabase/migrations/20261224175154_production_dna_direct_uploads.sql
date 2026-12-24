insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('production-dna','production-dna',false,52428800,array['image/jpeg','image/png','image/webp','image/gif','image/svg+xml','image/avif','video/mp4','video/webm','video/quicktime','audio/mpeg','audio/wav','audio/mp4','audio/aac','audio/ogg','audio/flac','application/pdf','font/ttf','font/otf','font/woff','font/woff2']);

create policy dna_owner_boundary on storage.objects as restrictive for all
using (bucket_id <> 'production-dna' or ((select auth.uid())='fd3ceec1-0d99-4d7e-9793-284e342efe90'::uuid and (select public.is_admin())))
with check (bucket_id <> 'production-dna' or (((select auth.uid())='fd3ceec1-0d99-4d7e-9793-284e342efe90'::uuid and (select public.is_admin())) and name ~ '^(sckript|aistage|leplateau)/[0-9a-f-]{36}[.](jpg|jpeg|png|webp|gif|svg|avif|mp4|webm|mov|mp3|wav|m4a|aac|ogg|flac|pdf|ttf|otf|woff|woff2)$'));
create policy dna_read on storage.objects for select to authenticated
using (bucket_id='production-dna' and ((select auth.uid())='fd3ceec1-0d99-4d7e-9793-284e342efe90'::uuid and (select public.is_admin())));
create policy dna_upload on storage.objects for insert to authenticated
with check (bucket_id='production-dna' and ((select auth.uid())='fd3ceec1-0d99-4d7e-9793-284e342efe90'::uuid and (select public.is_admin())) and name ~ '^(sckript|aistage|leplateau)/[0-9a-f-]{36}[.](jpg|jpeg|png|webp|gif|svg|avif|mp4|webm|mov|mp3|wav|m4a|aac|ogg|flac|pdf|ttf|otf|woff|woff2)$');
create policy dna_cleanup on storage.objects for delete to authenticated
using (bucket_id='production-dna' and ((select auth.uid())='fd3ceec1-0d99-4d7e-9793-284e342efe90'::uuid and (select public.is_admin())) and not exists (
 select 1 from public.marketing_production_dna d where d.kind='file' and d.source_id=storage.objects.name
));
alter table public.marketing_production_dna
 drop constraint marketing_production_dna_kind_check,
 drop constraint marketing_production_dna_check,
 add constraint marketing_production_dna_kind_check check(kind in ('vault','media','person','text','link','rule','file')),
 add constraint marketing_production_dna_check check(case
 when kind='file' then source_id is not null and source_id ~ '^(sckript|aistage|leplateau)/[0-9a-f-]{36}[.](jpg|jpeg|png|webp|gif|svg|avif|mp4|webm|mov|mp3|wav|m4a|aac|ogg|flac|pdf|ttf|otf|woff|woff2)$' and split_part(source_id,'/',1)=brand
 when kind in ('vault','media','person') then source_id is not null and length(source_id) between 1 and 200
 else source_id is null end);
