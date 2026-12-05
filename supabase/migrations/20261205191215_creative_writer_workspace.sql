create table public.creative_manuscript (
 id uuid primary key default gen_random_uuid(),
 created_by_id text not null default auth.uid()::text,
 created_date timestamptz not null default now(),
 updated_date timestamptz not null default now(),
 title text not null check(char_length(btrim(title)) between 1 and 200),
 format text not null check(format in ('short_story','novel','screenplay')),
 language text not null check(language in ('fr','en')),
 synopsis text not null default '' check(char_length(synopsis)<=20000),
 status text not null default 'active' check(status in ('active','archived')),
 unique(id,created_by_id)
);
create table public.creative_manuscript_section (
 id uuid primary key default gen_random_uuid(),
 manuscript_id uuid not null,
 created_by_id text not null default auth.uid()::text,
 created_date timestamptz not null default now(),
 updated_date timestamptz not null default now(),
 kind text not null check(kind in ('chapter','scene','character','world','timeline','research','note')),
 title text not null check(char_length(btrim(title)) between 1 and 200),
 position integer not null default 0 check(position between 0 and 1000000),
 content text not null default '' check(char_length(content)<=100000),
 author_notes text not null default '' check(char_length(author_notes)<=20000),
 elio_notes text not null default '' check(char_length(elio_notes)<=20000),
 proposal text not null default '' check(char_length(proposal)<=100000),
 status text not null default 'active' check(status in ('active','archived')),
 unique(id,created_by_id),
 foreign key(manuscript_id,created_by_id) references public.creative_manuscript(id,created_by_id)
);
create table public.creative_manuscript_version (
 id uuid primary key default gen_random_uuid(),
 section_id uuid not null,
 created_by_id text not null,
 saved_at timestamptz not null default clock_timestamp(),
 revision timestamptz not null,
 snapshot jsonb not null,
 foreign key(section_id,created_by_id) references public.creative_manuscript_section(id,created_by_id),
 unique(section_id,revision)
);
create index creative_manuscript_owner_idx on public.creative_manuscript(created_by_id,updated_date desc);
create index creative_manuscript_section_parent_idx on public.creative_manuscript_section(manuscript_id,position,id);
create index creative_manuscript_version_section_idx on public.creative_manuscript_version(section_id,saved_at desc);
alter table public.creative_manuscript enable row level security;
revoke all on public.creative_manuscript from public,anon,authenticated;
grant select,insert,update on public.creative_manuscript to authenticated;
create policy writer_read on public.creative_manuscript for select to authenticated using ((select auth.uid())::text=created_by_id and (select public.is_admin()));
create policy writer_insert on public.creative_manuscript for insert to authenticated with check ((select auth.uid())::text=created_by_id and (select public.is_admin()));
create policy writer_update on public.creative_manuscript for update to authenticated using ((select auth.uid())::text=created_by_id and (select public.is_admin())) with check ((select auth.uid())::text=created_by_id and (select public.is_admin()));
alter table public.creative_manuscript_section enable row level security;
revoke all on public.creative_manuscript_section from public,anon,authenticated;
grant select,insert,update on public.creative_manuscript_section to authenticated;
create policy writer_read on public.creative_manuscript_section for select to authenticated using ((select auth.uid())::text=created_by_id and (select public.is_admin()));
create policy writer_insert on public.creative_manuscript_section for insert to authenticated with check ((select auth.uid())::text=created_by_id and (select public.is_admin()));
create policy writer_update on public.creative_manuscript_section for update to authenticated using ((select auth.uid())::text=created_by_id and (select public.is_admin())) with check ((select auth.uid())::text=created_by_id and (select public.is_admin()));
alter table public.creative_manuscript_version enable row level security;
revoke all on public.creative_manuscript_version from public,anon,authenticated;
grant select,insert on public.creative_manuscript_version to authenticated;
create policy writer_read on public.creative_manuscript_version for select to authenticated using ((select auth.uid())::text=created_by_id and (select public.is_admin()));
create policy writer_insert on public.creative_manuscript_version for insert to authenticated with check ((select auth.uid())::text=created_by_id and (select public.is_admin()));

create trigger manuscript_updated before update on public.creative_manuscript for each row execute function public.set_updated_date();
create trigger manuscript_section_updated before update on public.creative_manuscript_section for each row execute function public.set_updated_date();
create function public.snapshot_manuscript_section() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.creative_manuscript_version(section_id,created_by_id,revision,snapshot)
 values(new.id,new.created_by_id,new.updated_date,jsonb_build_object('title',new.title,'kind',new.kind,'position',new.position,'content',new.content,'author_notes',new.author_notes,'elio_notes',new.elio_notes,'proposal',new.proposal,'status',new.status))
 on conflict(section_id,revision) do nothing;
 return new;
end $$;
revoke all on function public.snapshot_manuscript_section() from public,anon,authenticated;
create trigger manuscript_section_snapshot after insert or update on public.creative_manuscript_section for each row execute function public.snapshot_manuscript_section();
insert into public.translation_dictionary(namespace,source_key,translations) values
('ui','creative_room.writer','{"en":"Writer''s Room","fr":"Atelier d’écriture"}'::jsonb),
('ui','creative_room.writer_desc','{"en":"Private writing workspace — manuscripts, scripts and narrative continuity.","fr":"Espace privé d’écriture — manuscrits, scénarios et continuité narrative."}'::jsonb),
('ui','creative_room.writer_new','{"en":"New manuscript","fr":"Nouveau manuscrit"}'::jsonb),
('ui','creative_room.writer_library','{"en":"Manuscripts","fr":"Manuscrits"}'::jsonb),
('ui','creative_room.writer_title','{"en":"Title","fr":"Titre"}'::jsonb),
('ui','creative_room.writer_format','{"en":"Format","fr":"Format"}'::jsonb),
('ui','creative_room.writer_short_story','{"en":"Short story","fr":"Nouvelle"}'::jsonb),
('ui','creative_room.writer_novel','{"en":"Novel","fr":"Roman"}'::jsonb),
('ui','creative_room.writer_screenplay','{"en":"Screenplay","fr":"Scénario"}'::jsonb),
('ui','creative_room.writer_language','{"en":"Language","fr":"Langue"}'::jsonb),
('ui','creative_room.writer_fr','{"en":"French","fr":"Français"}'::jsonb),
('ui','creative_room.writer_en','{"en":"English","fr":"Anglais"}'::jsonb),
('ui','creative_room.writer_synopsis','{"en":"Synopsis","fr":"Synopsis"}'::jsonb),
('ui','creative_room.writer_outline','{"en":"Outline & narrative bible","fr":"Structure et bible narrative"}'::jsonb),
('ui','creative_room.writer_add','{"en":"Add section","fr":"Ajouter une section"}'::jsonb),
('ui','creative_room.writer_chapter','{"en":"Chapter","fr":"Chapitre"}'::jsonb),
('ui','creative_room.writer_scene','{"en":"Scene","fr":"Scène"}'::jsonb),
('ui','creative_room.writer_character','{"en":"Character","fr":"Personnage"}'::jsonb),
('ui','creative_room.writer_world','{"en":"World","fr":"Univers"}'::jsonb),
('ui','creative_room.writer_timeline','{"en":"Timeline","fr":"Chronologie"}'::jsonb),
('ui','creative_room.writer_research','{"en":"Research","fr":"Recherche"}'::jsonb),
('ui','creative_room.writer_note','{"en":"Notes","fr":"Notes"}'::jsonb),
('ui','creative_room.writer_text','{"en":"Manuscript text","fr":"Texte du manuscrit"}'::jsonb),
('ui','creative_room.writer_author_notes','{"en":"Author notes","fr":"Notes de l’auteur"}'::jsonb),
('ui','creative_room.writer_elio_notes','{"en":"Élio’s annotations","fr":"Annotations d’Élio"}'::jsonb),
('ui','creative_room.writer_proposal','{"en":"Proposed rewrite","fr":"Proposition de réécriture"}'::jsonb),
('ui','creative_room.writer_apply','{"en":"Apply proposal to draft","fr":"Appliquer la proposition au brouillon"}'::jsonb),
('ui','creative_room.writer_versions','{"en":"Saved versions","fr":"Versions enregistrées"}'::jsonb),
('ui','creative_room.writer_compare','{"en":"Compare with current draft","fr":"Comparer au brouillon actuel"}'::jsonb),
('ui','creative_room.writer_restore','{"en":"Use this version in draft","fr":"Utiliser cette version dans le brouillon"}'::jsonb),
('ui','creative_room.writer_words','{"en":"Words","fr":"Mots"}'::jsonb),
('ui','creative_room.writer_position','{"en":"Order","fr":"Ordre"}'::jsonb),
('ui','creative_room.writer_save','{"en":"Save","fr":"Enregistrer"}'::jsonb),
('ui','creative_room.writer_saved','{"en":"Saved","fr":"Enregistré"}'::jsonb),
('ui','creative_room.writer_conflict','{"en":"Changed elsewhere. Your draft is retained; copy it before reloading.","fr":"Modifié ailleurs. Ton brouillon est conservé ; copie-le avant d’actualiser."}'::jsonb),
('ui','creative_room.writer_error','{"en":"Unable to complete this operation.","fr":"Impossible de terminer cette opération."}'::jsonb),
('ui','creative_room.writer_discard','{"en":"Discard unsaved changes?","fr":"Abandonner les modifications non enregistrées ?"}'::jsonb),
('ui','creative_room.writer_empty','{"en":"Create or select a manuscript.","fr":"Crée ou sélectionne un manuscrit."}'::jsonb),
('ui','creative_room.writer_section_empty','{"en":"Add or select a section.","fr":"Ajoute ou sélectionne une section."}'::jsonb),
('ui','creative_room.writer_save_first','{"en":"Save the manuscript before adding sections.","fr":"Enregistre le manuscrit avant d’ajouter des sections."}'::jsonb),
('ui','creative_room.writer_refresh','{"en":"Refresh","fr":"Actualiser"}'::jsonb),
('ui','creative_room.writer_loading','{"en":"Loading…","fr":"Chargement…"}'::jsonb),
('ui','creative_room.writer_history_empty','{"en":"No saved versions.","fr":"Aucune version enregistrée."}'::jsonb),
('ui','creative_room.writer_private','{"en":"Private drafts. Writing and annotations are free; nothing is generated or published automatically.","fr":"Brouillons privés. L’écriture et les annotations sont gratuites ; aucune génération ni publication automatique."}'::jsonb),
('ui','creative_room.writer_screenplay_hint','{"en":"Use scene headings (INT./EXT.), action and character names above dialogue. Text is preserved as written.","fr":"Utilise les en-têtes de scène (INT./EXT.), les actions et les noms des personnages au-dessus des dialogues. Le texte est conservé tel quel."}'::jsonb),
('ui','creative_room.writer_current','{"en":"Current draft","fr":"Brouillon actuel"}'::jsonb),
('ui','creative_room.writer_cancel','{"en":"Cancel","fr":"Annuler"}'::jsonb),
('ui','creative_room.writer_metadata','{"en":"Manuscript details","fr":"Fiche du manuscrit"}'::jsonb),
('ui','creative_room.writer_archive','{"en":"Archived","fr":"Archivé"}'::jsonb),
('ui','creative_room.writer_show_archived','{"en":"Show archived","fr":"Afficher les archives"}'::jsonb),
('ui','creative_room.writer_active','{"en":"Active","fr":"Actif"}'::jsonb),
('ui','creative_room.writer_status','{"en":"Status","fr":"État"}'::jsonb),
('ui','creative_room.writer_copy','{"en":"Copy text","fr":"Copier le texte"}'::jsonb),
('ui','creative_room.writer_copied','{"en":"Copied","fr":"Copié"}'::jsonb),
('ui','creative_room.writer_connector','{"en":"Write together through the aistage one connector. Suggestions stay separate until accepted.","fr":"Écris avec Élio via le connecteur aistage one. Les propositions restent séparées jusqu’à leur acceptation."}'::jsonb),
('ui','creative_room.writer_more','{"en":"Load more","fr":"Charger la suite"}'::jsonb)
on conflict(namespace,source_key) do nothing;
notify pgrst, 'reload schema';
