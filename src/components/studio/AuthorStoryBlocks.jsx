import ScenoramaActorShots from './ScenoramaActorShots.jsx';
import { addActorShot } from './scenoramaActorShots.js';
import React, { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { supabase } from '@/api/supabaseClient';
import { motion } from 'framer-motion';
import { ArrowLeft, BookOpen, Check, ChevronRight, Clock3, Film, Image as ImageIcon, Library, Loader2, MapPin, Pencil, Plus, Save, Sparkles, Trash2, UserRound, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import VaultPickerModal from './VaultPickerModal';
import AuthorProductionWorkspace from './AuthorProductionWorkspace';
import ProjectCreditsFields from './ProjectCreditsFields';
import { translatedProduction } from './scenoramaProduction.js';
import { normalizeAuthorProject, scenoramaActs } from './authorStoryModel';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { actorDefaults, authorizedActors, voicePatch } from '@/lib/actorVoice';
import { VOICE_NAMES as FOTOPLAY_VOICE_OPTIONS } from '@/lib/voiceCatalog';

const IMAGE_TYPES = ['Wide shot', 'Full shot', 'Medium shot', 'Close-up', 'Detail shot', 'Aerial view', 'Other'];
const TIME_OPTIONS = ['Dawn', 'Morning', 'Afternoon', 'Evening', 'Night', 'Late night'];
const fieldClass = 'w-full rounded-2xl border-2 border-black/10 bg-white px-4 py-3 text-sm font-semibold text-black placeholder-black/35 focus:border-black/40 focus:outline-none';
const labelClass = 'mb-1.5 block text-xs font-black uppercase tracking-wider text-black';


const pilotText = (...values) => values.filter((value) => typeof value === 'string' && value.trim()).map((value) => value.trim()).join('\n\n');
const pilotImages = (images) => (Array.isArray(images) ? images : []).map((image) => typeof image === 'string' ? image : image?.url).filter(Boolean);
const pilotToFotoPlay = (project, pilot, version, blocks, actors, media, personalAdditions = [], mySets = []) => {
  const block = (key) => blocks.find((item) => item.block_key === key)?.content || {};
  const series = block('series-direction');
  const scenario = block('scenario');
  const structure = block('story-structure');
  const visuals = block('visual-direction');
  const direction = blocks.filter((item) => item.is_active && (!Array.isArray(item.tool_targets) || !item.tool_targets.length || item.tool_targets.includes('fotoplay')))
    .map(({ block_key, title, content, priority }) => ({ block_key, title, content, priority }));
  const characters = actors.filter((actor) => actor.is_active !== false && actor.role_name?.trim()).map((actor) => {
    const refs = pilotImages(actor.reference_images);
    const extra = pilotImages(media.filter((item) => item.media_type === 'image' && item.component_type === 'character' && [actor.role_name, actor.id].includes(item.component_key)).map((item) => item.url));
    const images = [...new Set([...refs, ...extra])];
    return { id: crypto.randomUUID(), source: 'ai_pilot', source_id: actor.id, name: actor.role_name, voice_id: actor.voice_id || '', voice_sample_url: actor.voice_sample_url || '', voice_sample_text: actor.voice_sample_text || '', description: pilotText(actor.description, actor.narrative_function, actor.personality, actor.behavior, actor.visual_identity, actor.visual_continuity, actor.wardrobe_look, actor.continuity_locks, actor.production_notes), image_url: images[0] || '', reference_images: images, pilot_character_data: actor };
  });
  const setEntries = Array.isArray(series.sets) ? series.sets : [];
  const locationEntries = Array.isArray(series.locations) ? series.locations : [];
  const locations = [
    ...setEntries.map((set) => {
      const location = locationEntries.find((item) => item.id === set.location_id);
      const personalLink = personalAdditions.find((entry) => entry.extension_type === 'set' && entry.operation === 'replace' && entry.target_item_id === set.id);
      const linkedId = personalLink?.content?.my_set_id ?? set.my_set_id;
      const linked = mySets.find((project) => project.id === linkedId);
      const sheet = linked?.reference_sheet || null;
      const sheetImages = (sheet?.extracted_elements || []).map((item) => item.image_url).filter(Boolean);
      const baseImages = [...new Set([
        ...(Array.isArray(linked?.images) ? linked.images.filter(Boolean) : []),
        ...pilotImages(set.reference_images),
        ...media.filter((item) => item.media_type === 'image' && ['set', 'location'].includes(item.component_type) && [set.name, set.id].includes(item.component_key)).map((item) => item.url),
      ])];
      const images = [...new Set([...baseImages, ...sheetImages])];
      return {
        id: crypto.randomUUID(), source: 'ai_pilot', source_id: set.id,
        my_set_id: linked?.id || null,
        name: set.name || location?.name || 'Set',
        description: pilotText(location?.description, linked?.description || set.description),
        image_url: images[0] || '', reference_images: images,
        reference_sheet: sheet,
      };
    }),
    ...locationEntries.filter((item) => !setEntries.some((set) => set.location_id === item.id)).map((item) => {
      const images = media.filter((mediaItem) => mediaItem.media_type === 'image' && mediaItem.component_type === 'location' && [item.name, item.id].includes(mediaItem.component_key)).map((mediaItem) => mediaItem.url);
      return { id: crypto.randomUUID(), source: 'ai_pilot', source_id: item.id, name: item.name || 'Location', description: item.description || '', image_url: images[0] || '', reference_images: images };
    }),
  ].filter((item) => item.name);
  // Personal extensions complement the official version; they never update its published content.
  const personal = personalAdditions.filter((item) => item.is_active !== false && item.operation === 'add');
  const personalImages = (item) => pilotImages((Array.isArray(item.content?.media) ? item.content.media : []).filter((file) => file.type === 'image' || file.mime_type?.startsWith('image/')));
  const personalMedia = (item) => (Array.isArray(item.content?.media) ? item.content.media : []).filter((file) => file.type !== 'image' && !file.mime_type?.startsWith('image/'));
  const personalDescription = (item) => pilotText(
    item.content?.description,
    ...Object.entries(item.content || {}).filter(([key, value]) => !['description', 'media'].includes(key) && typeof value === 'string' && value.trim()).map(([key, value]) => key.replace(/_/g, ' ') + ': ' + value)
  );
  const personalCharacters = personal.filter((item) => item.extension_type === 'character_style' && item.name?.trim()).map((item) => {
    const images = personalImages(item);
    return { id: crypto.randomUUID(), source: 'ai_pilot_personal', source_id: item.id, name: item.name, description: personalDescription(item), image_url: images[0] || '', reference_images: images, pilot_media: personalMedia(item) };
  });
  const personalLocations = personal.filter((item) => ['set', 'location'].includes(item.extension_type) && item.name?.trim()).map((item) => {
    const images = personalImages(item);
    return { id: crypto.randomUUID(), source: 'ai_pilot_personal', source_id: item.id, name: item.name, description: personalDescription(item), image_url: images[0] || '', reference_images: images, pilot_media: personalMedia(item) };
  });
  const personalDirection = personal.filter((item) => !['character_style', 'set', 'location'].includes(item.extension_type)).map((item) => ({
    source: 'ai_pilot_personal', source_id: item.id, type: item.extension_type, name: item.name, content: item.content || {},
  }));
  return {
    ...project,
    genre: project.genre || pilot.category || '',
    story_description: pilotText(scenario.creative_brief, pilot.description) || project.story_description,
    tone_rules: pilotText(series.tone) || project.tone_rules,
    story_rules: pilotText(series.rules, series.what_to_avoid) || project.story_rules,
    cover_image: project.cover_image || pilot.cover_url || '',
    characters: [...characters, ...personalCharacters],
    locations: [...locations, ...personalLocations],
    production_settings: {
      ...project.production_settings,
      ai_pilot_id: pilot.id,
      ai_pilot_version_id: version.id,
      ai_pilot_name: pilot.name,
      ai_pilot_direction: direction,
      ai_pilot_story_structure: structure,
      ai_pilot_scenario: scenario,
      ai_pilot_visual_direction: visuals,
      ai_pilot_personal_additions: personal.map((item) => ({ id: item.id, source: 'ai_pilot_personal', type: item.extension_type, name: item.name, content: item.content || {} })),
      ai_pilot_personal_direction: personalDirection,
      ai_pilot_shot_set_references: personalAdditions
        .filter((item) => item.extension_type === 'set_reference' && item.operation === 'replace')
        .map((item) => ({
          shot_id: item.target_item_id,
          source_set_id: item.content?.source_set_id || '',
          reference_urls: Array.isArray(item.content?.reference_urls) ? item.content.reference_urls : [],
        })),
    },
  };
};

const emptyProject = () => normalizeAuthorProject();
const newSegment = (number) => ({ id: crypto.randomUUID(), number, narration_text: '', image_type: 'Wide shot', image_instruction: '', character_ids: [], location_ids: [], time_periods: [], transition_notes: '', image_url: '', narration_url: '', status: 'draft' });
const newChapter = (count, mode, topicId) => ({ id: crypto.randomUUID(), number: count + 1, title: `Chapter ${count + 1}`, creation_mode: mode, topic_id: topicId || null, segments: Array.from({ length: 9 }, (_, index) => newSegment(index + 1)) });

const duplicateForTranslation = (source, language) => {
  const original = normalizeAuthorProject(source);
  const idMap = new Map();
  const remapId = (id) => idMap.get(id) || id;
  const copyItems = (items) => items.map((item) => {
    const id = crypto.randomUUID();
    if (item.id) idMap.set(item.id, id);
    return { ...item, id, translation_source_id: item.id };
  });
  const characters = copyItems(original.characters);
  const locations = copyItems(original.locations);
  const topics = copyItems(original.topics);
  const remapKeys = (value) => Object.fromEntries(
    Object.entries(value && typeof value === 'object' && !Array.isArray(value) ? value : {})
      .map(([key, item]) => [remapId(key), item])
  );
  const chapters = original.chapters.map((chapter) => {
    const id = crypto.randomUUID();
    if (chapter.id) idMap.set(chapter.id, id);
    return { ...chapter, id, segments: chapter.segments.map((segment) => {
      const newId = crypto.randomUUID();
      if (segment.id) idMap.set(segment.id, newId);
      return { ...segment, id: newId };
    }) };
  }).map((chapter) => ({
    ...chapter,
    topic_id: chapter.topic_id ? remapId(chapter.topic_id) : null,
    appearance_continuity: remapKeys(chapter.appearance_continuity),
    segments: chapter.segments.map((segment) => ({
      ...segment,
      character_ids: (segment.character_ids || []).map(remapId),
      location_ids: (segment.location_ids || []).map(remapId),
      character_directions: remapKeys(segment.character_directions),
      character_reference_images: remapKeys(segment.character_reference_images),
      character_generated_reference_images: remapKeys(segment.character_generated_reference_images),
      location_reference_images: remapKeys(segment.location_reference_images),
      location_changes: remapKeys(segment.location_changes),
      comic_panels: (segment.comic_panels || []).map(panel => ({
        ...panel,
        shoulder_character_id: remapId(panel.shoulder_character_id),
        shot_subject_id: remapId(panel.shot_subject_id),
      })),
      narrator_language: language,
      audio_stale: Boolean(segment.narration_url),
      status: 'draft',
    })),
  }));
  const { id: _id, created_at: _createdAt, created_date: _createdDate,
    updated_at: _updatedAt, updated_date: _updatedDate,
    published_dossier_id: _publishedDossierId, ...fields } = original;
  return {
    ...fields,
    title: `${original.title} — Copy`,
    characters, locations, topics, chapters,
    status: 'draft',
    production_settings: {
      ...original.production_settings,
      ...(original.production_settings.scenorama ? {
        scenorama: translatedProduction(original.production_settings.scenorama, remapId),
      } : {}),
      original_language: language,
      narrator_language: language,
      translation_source_project_id: source.id,
      translation_language: language,
    },
  };
};


export default function AuthorStoryBlocks({ user, onBack, storyPacks = [], packCharacters = [], packSets = [], packTopics = [], packsLoading = false, onOpenActor, onOpenSet }) {
  const [view, setView] = useState('dashboard');
  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeChapterId, setActiveChapterId] = useState(null);
  const [shopCharacters, setShopCharacters] = useState([]);
  const [shopSets, setShopSets] = useState([]);
  const [availablePilots, setAvailablePilots] = useState([]);
  const [loadingPilot, setLoadingPilot] = useState(false);

  const loadProjects = async () => {
    setLoading(true);
    try { setProjects(await base44.entities.AuthorStoryProject.list('-updated_date', 100)); }
    catch (error) { toast.error(error.message || 'Unable to load your author projects'); }
    finally { setLoading(false); }
  };
  useEffect(() => { loadProjects(); }, []);

  useEffect(() => {
    const loadShopSelections = async () => {
      const { data: categories, error: categoryError } = await supabase
        .from('asset_category')
        .select('id,key,label_en,label_fr')
        .eq('is_active', true);
      if (categoryError) throw categoryError;

      const { data: subcategories, error: subcategoryError } = await supabase
        .from('asset_subcategory')
        .select('id,category_id,key,label_en,label_fr')
        .eq('is_active', true);
      if (subcategoryError) throw subcategoryError;

      const categoryText = (category) => `${category.key || ''} ${category.label_en || ''} ${category.label_fr || ''}`.toLowerCase();
      const categoryById = new Map((categories || []).map((category) => [category.id, category]));
      const subcategoryById = new Map((subcategories || []).map((subcategory) => [subcategory.id, subcategory]));
      const characterCategoryIds = (categories || []).filter((category) => /\b(actor|character|acteur|personnage)s?\b/.test(categoryText(category))).map((category) => category.id);
      const setCategoryIds = (categories || []).filter((category) => /\b(set|sets|décor|decor|lieu|location)s?\b/.test(categoryText(category))).map((category) => category.id);
      const selectAssets = async (categoryIds) => {
        if (!categoryIds.length) return [];
        const { data, error } = await supabase
          .from('catalog_asset')
          .select('id,title,description,featured_image,preview_images,category_id,subcategory_id,creator_name,actor_details,owner_id')
          .eq('status', 'published')
          .in('category_id', categoryIds)
          .order('title', { ascending: true })
          .limit(300);
        if (error) throw error;
        return (data || []).map((asset) => {
          const category = categoryById.get(asset.category_id);
          const subcategory = subcategoryById.get(asset.subcategory_id);
          return {
            ...asset,
            category_key: category?.key || '',
            category_label: category?.label_en || category?.label_fr || category?.key || '',
            subcategory_key: subcategory?.key || '',
            subcategory_label: subcategory?.label_en || subcategory?.label_fr || subcategory?.key || '',
          };
        });
      };
      const [characters, sets] = await Promise.all([selectAssets(characterCategoryIds), selectAssets(setCategoryIds)]);
      setShopCharacters(await authorizedActors(supabase,user,characters));
      setShopSets(sets);
    };

    loadShopSelections().catch((error) => toast.error(error.message || 'Unable to load Assets Shop selections'));
  }, [user?.id,user?.role]);


  useEffect(() => {
    let current = true;
    const loadPilots = async () => {
      const { data, error } = await supabase.from('ai_pilots')
        .select('id,name,description,category,cover_url,current_published_version_id,status')
        .eq('status', 'published').not('current_published_version_id', 'is', null).order('name');
      if (error) throw error;
      if (current) setAvailablePilots(data || []);
    };
    loadPilots().catch((error) => toast.error(error.message || 'Unable to load AI Pilots'));
    return () => { current = false; };
  }, []);

  const loadPilot = async (pilotId) => {
    const selected = availablePilots.find((item) => item.id === pilotId);
    if (!selected || !project) return;
    if ((project.characters.length || project.locations.length || project.story_description?.trim()) &&
      !window.confirm('Load this AI Pilot? Existing story definition, characters and locations will be replaced.')) return;
    setLoadingPilot(true);
    try {
      const versionId = selected.current_published_version_id;
      const [versionResult, blocksResult, charactersResult, mediaResult] = await Promise.all([
        supabase.from('ai_pilot_versions').select('*').eq('id', versionId).eq('is_published', true).single(),
        supabase.from('ai_pilot_blocks').select('*').eq('version_id', versionId).eq('is_active', true),
        supabase.from('ai_pilot_characters').select('*').eq('version_id', versionId).eq('is_active', true),
        supabase.from('ai_pilot_media').select('*').eq('version_id', versionId).eq('is_active', true),
      ]);
      const failed = [versionResult, blocksResult, charactersResult, mediaResult].find((result) => result.error);
      if (failed) throw failed.error;
      // Load only extensions belonging to the currently signed-in member and selected Pilot.
      const { data: ownedAccess, error: accessError } = await supabase.from('member_ai_pilots')
        .select('id').eq('user_id', user.id).eq('ai_pilot_id', selected.id);
      if (accessError) throw accessError;
      let personalAdditions = [];
      if (ownedAccess?.length) {
        const { data, error } = await supabase.from('member_ai_pilot_extensions')
          .select('*').eq('user_id', user.id).eq('is_active', true)
          .in('member_ai_pilot_id', ownedAccess.map((row) => row.id))
          .order('sort_order', { ascending: true });
        if (error) throw error;
        personalAdditions = data || [];
      }
      const { data: mySets, error: setsError } = await supabase.from('set_designer_project')
        .select('id,name,description,images,reference_sheet')
        .eq('created_by_id', user.id);
      if (setsError) throw setsError;
      setProject((current) => pilotToFotoPlay(current, selected, versionResult.data, blocksResult.data || [], charactersResult.data || [], mediaResult.data || [], personalAdditions, mySets || []));
      toast.success('AI Pilot loaded into SCENORAMA');
    } catch (error) { toast.error(error.message || 'Unable to load AI Pilot'); }
    finally { setLoadingPilot(false); }
  };

  const openProject = (row) => {
    const complete = row.story_description && row.characters?.length && row.locations?.length;
    const opened = normalizeAuthorProject(row);
    const chapters = scenoramaActs(opened.chapters);
    setProject({ ...opened, chapters });
    setActiveChapterId(chapters[0].id);
    setView(complete ? 'workspace' : 'setup');
  };

  const cloneTranslation = async (source, language) => {
    setSaving(true);
    try {
      const translated = duplicateForTranslation(source, language);
      const { title, genre, story_description, tone_rules, story_rules, cover_image,
        author_name, contributors, characters, locations, topics, chapters,
        production_settings, status } = translated;
      const copy = await base44.entities.AuthorStoryProject.create({
        title, genre, story_description, tone_rules, story_rules, cover_image,
        author_name, contributors, characters, locations, topics, chapters,
        production_settings, status,
      });
      if (!copy?.id || copy.id === source.id) throw new Error('The translated copy was not created independently.');
      setProjects((current) => [copy, ...current]);
      toast.success('Copy created');
      return true;
    } catch (error) {
      toast.error(error.message || 'Unable to duplicate the series');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveProject = async (nextView = view, sourceProject = project, options = {}) => {
    if (!sourceProject?.title?.trim()) { toast.error('Add a story title'); return null; }
    setSaving(true);
    try {
      const payload = options.audioOnly && sourceProject.id
        ? { production_settings: sourceProject.production_settings }
        : { title: sourceProject.title.trim(), genre: sourceProject.genre?.trim() || null, story_description: sourceProject.story_description.trim(), tone_rules: sourceProject.tone_rules?.trim() || null, story_rules: sourceProject.story_rules?.trim() || null, cover_image: sourceProject.cover_image || null, author_name: sourceProject.author_name?.trim() || user?.full_name || user?.email || '', contributors: Array.isArray(sourceProject.contributors) ? sourceProject.contributors : [], characters: sourceProject.characters || [], locations: sourceProject.locations || [], topics: sourceProject.topics || [], chapters: scenoramaActs(sourceProject.chapters || []), production_settings: sourceProject.production_settings || {}, status: sourceProject.status || 'draft' };
      const saved = sourceProject.id ? await base44.entities.AuthorStoryProject.update(sourceProject.id, payload, options.expectedRevision) : await base44.entities.AuthorStoryProject.create(payload);
      if (saved?.published_dossier_id) {
        await base44.functions.invoke('syncPublishedCredits', { project_id: saved.id }).catch((error) => {
          console.warn('Published credits sync failed:', error);
        });
      }
      setProject(saved);
      if (!saved.chapters?.some(act => act.id === activeChapterId)) setActiveChapterId(saved.chapters?.[0]?.id || null);
      setProjects((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      setView(nextView);
      if (!options.silent) toast.success('Private project saved');
      return saved;
    } catch (error) { toast.error(error.message || 'Unable to save the project'); return null; }
    finally { setSaving(false); }
  };

  if (view === 'dashboard') return <AuthorDashboard
    projects={projects} loading={loading} duplicating={saving} onDuplicate={cloneTranslation} onBack={onBack}
    onNew={() => { setProject(emptyProject()); setView('setup'); }} onOpen={openProject}
    onDelete={async (id) => { if (!window.confirm('Delete this private author project?')) return; try { await base44.entities.AuthorStoryProject.delete(id); setProjects((rows) => rows.filter((row) => row.id !== id)); } catch (error) { toast.error(error.message); } }}
  />;

  if (view === 'start') return <AuthorStart
    storyPacks={storyPacks} packCharacters={packCharacters} packSets={packSets} packTopics={packTopics} loading={packsLoading}
    onBack={() => setView('dashboard')}
    onBlank={() => { setProject(emptyProject()); setView('setup'); }}
    onImport={(nextProject) => { setProject(nextProject); setView('setup'); }}
  />;

  const savedProduction = projects.find(row=>row.id===project?.id);
  const saveActorShot = async (id,shot) => {
    if (saving || !project?.updated_date || savedProduction?.updated_date!==project.updated_date)
      throw Error('Stale project');
    setSaving(true);
    try {
      const characters=addActorShot(savedProduction.characters,id,shot);
      const saved=await base44.entities.AuthorStoryProject.update(project.id,{characters},project.updated_date);
      if (!saved?.characters?.find(c=>c.id===id)?.actor_shots?.some(s=>s.id===shot.id && s.image_url===shot.image_url))
        throw Error('Unconfirmed actor shot');
      setProjects(rows=>rows.map(row=>row.id===saved.id?saved:row));
      setProject(current=>current?.id===saved.id && current.characters.some(c=>c.id===id)
        ? {...current,updated_date:saved.updated_date,characters:addActorShot(current.characters,id,shot)} : current);
    } finally { setSaving(false); }
  };

  if (view === 'setup' && project) return <ProjectSetup savedProduction={savedProduction} saveActorShot={saveActorShot} onOpenActor={onOpenActor} onOpenSet={onOpenSet}
    user={user} project={project} setProject={setProject} shopCharacters={shopCharacters} shopSets={shopSets}
    availablePilots={availablePilots} loadingPilot={loadingPilot} onLoadPilot={loadPilot} saving={saving} onBack={() => setView(project.id ? 'workspace' : 'dashboard')} onSave={(foundationComplete) => saveProject(foundationComplete ? 'workspace' : 'setup')}
  />;

  if (view === 'workspace' && project) return <AuthorProductionWorkspace
    translationSource={projects.find(item => item.id === project.production_settings?.translation_source_project_id)}
    user={user} project={project} setProject={setProject} activeChapterId={activeChapterId} setActiveChapterId={setActiveChapterId}
    saving={saving} onBack={() => { setView('dashboard'); loadProjects(); }} onEditSetup={() => setView('setup')} onSave={(sourceProject, options) => saveProject('workspace', sourceProject || project, options)}
  />;
  return null;
}

function AuthorDashboard({ projects, loading, duplicating, onDuplicate, onBack, onNew, onOpen, onDelete }) {
  const t = useStudioTranslation();
  const [duplicateSource, setDuplicateSource] = useState(null);
  const [copyLanguage, setCopyLanguage] = useState('fr');
  const [customLanguage, setCustomLanguage] = useState('');
  const languages = [['fr','Français'],['en','English'],['es','Español'],['de','Deutsch'],['it','Italiano'],['pt','Português'],['nl','Nederlands'],['ja','日本語'],['ko','한국어'],['zh','中文'],['ar','العربية']];
  const selectedCopyLanguage = copyLanguage === 'other' ? customLanguage.trim().toLowerCase() : copyLanguage;
  const submitDuplicate = async () => {
    if (!duplicateSource || !/^[a-z]{2,3}(?:-[a-z]{2,4})?$/.test(selectedCopyLanguage)) return;
    const created = await onDuplicate(duplicateSource, selectedCopyLanguage);
    if (created) { setDuplicateSource(null); setCopyLanguage('fr'); setCustomLanguage(''); }
  };
  return <div className="fotoplay-author-dashboard mx-auto min-h-[calc(100vh-4rem)] w-full max-w-[1500px] bg-[#101317] px-4 pb-16 pt-4 text-white sm:px-5 lg:px-4 lg:pt-3">
    <div className="mb-4 flex items-center gap-3 lg:mb-2"><button onClick={onBack} className="flex h-8 w-8 shrink-0 items-center justify-center border border-white/15 bg-[#1c2228] text-[#23c7be]"><ArrowLeft size={20} /></button><div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/50">{t('fotoplay.dashboard.workspace', 'Private author workspace')}</p><h2 className="truncate text-xl font-bold text-white lg:text-lg">{t('scenorama.dashboard.title', { en: 'My SCENORAMA projects', fr: 'Mes projets SCENORAMA' })}</h2></div><button onClick={onNew} className="flex items-center gap-2 border border-[#23c7be]/50 bg-[#142a2b] px-3 py-2 text-xs font-semibold text-[#5fe0d8]"><Plus size={18} /><span className="hidden sm:inline">{t('scenorama.dashboard.new', { en: 'New SCENORAMA', fr: 'Nouveau SCENORAMA' })}</span><span className="sm:hidden">{t('fotoplay.dashboard.new_short', 'New')}</span></button></div>
    <div className="mb-4 border border-white/10 bg-[#171c21] px-4 py-3 lg:mb-3 lg:px-3 lg:py-2 text-white lg:flex lg:items-center lg:justify-between lg:gap-5"><div><div className="mb-1 flex items-center gap-2 text-[#23c7be]"><Sparkles size={18} /><span className="text-[11px] font-semibold uppercase tracking-[0.1em]">{t('fotoplay.dashboard.tagline', 'Your stories, your production')}</span></div><p className="max-w-3xl text-xs font-normal leading-relaxed text-white/65 lg:text-xs">{t('scenorama.dashboard.description', { en: 'Direct four acts of nine segments each.', fr: 'Réalisez quatre actes de neuf segments chacun.' })}</p></div><div className="mt-3 shrink-0 border border-[#23c7be]/25 bg-[#1c292c] px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-[#5fe0d8] lg:mt-0">{t('fotoplay.dashboard.private', 'Private until published')}</div></div>
    {loading ? <div className="flex justify-center py-12"><Loader2 className="animate-spin text-[#23c7be]" size={30} /></div> : projects.length === 0 ? <button onClick={onNew} className="flex w-full flex-col items-center border border-dashed border-white/20 bg-[#171b20] px-5 py-10 text-center"><BookOpen size={42} className="mb-4" /><p className="text-base font-semibold text-white">{t('scenorama.dashboard.first', { en: 'Create your first SCENORAMA', fr: 'Créez votre premier SCENORAMA' })}</p><p className="mt-2 text-xs font-normal text-white/55">{t('scenorama.dashboard.first_description', { en: 'Define the story, cast and locations before preparing the acts.', fr: 'Préparez l’histoire, la distribution et les lieux avant les actes.' })}</p></button> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 lg:gap-2">{projects.map((item) => <motion.article key={item.id} whileHover={{ y: -3 }} className="overflow-hidden border border-white/10 bg-[#171b20]"><button onClick={() => onOpen(item)} className="block w-full text-left"><div className="flex h-36 items-center justify-center bg-[#20252a] lg:h-28 xl:h-24">{item.cover_image ? <img src={item.cover_image} alt="" className="h-full max-w-full object-contain" /> : <div className="flex h-full items-center justify-center"><BookOpen size={42} /></div>}</div><div className="p-3 lg:p-2"><p className="truncate text-sm lg:text-xs font-semibold text-white">{item.production_settings?.translation_source_project_id ? item.title.replace(/ — FR$/, ' — Copy') : item.title}</p><p className="mt-1 line-clamp-2 text-xs font-normal text-white/60">{item.story_description}</p><div className="mt-2 flex flex-wrap gap-3 text-[11px] lg:mt-1 lg:gap-2 font-normal text-white/50"><span>{item.characters?.length || 0} {t('fotoplay.dashboard.characters', 'characters')}</span><span>{item.locations?.length || 0} {t('fotoplay.dashboard.locations', 'locations')}</span><span>{Math.max(4, item.chapters?.length || 0)} {t('scenorama.dashboard.chapters', { en: 'acts', fr: 'actes' })}</span></div></div></button><div className="flex items-center justify-between border-t border-white/10 px-3 py-2 lg:px-2 lg:py-1.5"><span className="text-[10px] font-semibold uppercase tracking-wider text-[#23c7be]">{t('fotoplay.dashboard.draft', 'Private draft')}</span><div className="flex items-center gap-2 lg:gap-1"><button type="button" disabled={duplicating} onClick={() => { setDuplicateSource(item); setCopyLanguage('fr'); setCustomLanguage(''); }} className="border border-white/20 px-2 py-1 text-[11px] font-semibold text-white/75 disabled:opacity-50">{t('fotoplay.dashboard.duplicate', 'Duplicate')}</button><button onClick={() => onDelete(item.id)} className="bg-red-500/10 p-1.5 text-red-300"><Trash2 size={15} /></button></div></div></motion.article>)}</div>}
    {duplicateSource && <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label={t('scenorama.duplicate.heading', { en: 'Duplicate SCENORAMA', fr: 'Dupliquer le SCENORAMA' })}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 text-black shadow-2xl">
        <h3 className="text-lg font-black">{t('scenorama.duplicate.heading', { en: 'Duplicate SCENORAMA', fr: 'Dupliquer le SCENORAMA' })}</h3>
        <p className="mt-2 text-sm text-black/60">{duplicateSource.title}</p>
        <label className="mt-5 block text-xs font-black uppercase tracking-wide" htmlFor="fotoplay-copy-language">{t('fotoplay.duplicate.language', 'Copy language')}</label>
        <select id="fotoplay-copy-language" value={copyLanguage} onChange={(event) => setCopyLanguage(event.target.value)} className={fieldClass + ' mt-2'}>
          {languages.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          <option value="other">{t('fotoplay.duplicate.other', 'Other language…')}</option>
        </select>
        {copyLanguage === 'other' && <input value={customLanguage} onChange={(event) => setCustomLanguage(event.target.value)} className={fieldClass + ' mt-3'} maxLength={8} placeholder={t('fotoplay.duplicate.languageCode', 'Language code (e.g. sv, pl, hi)')} />}
        <p className="mt-3 text-xs text-black/60">{t('scenorama.duplicate.help', { en: 'Copy the images and acts. You can replace the narration in the selected language.', fr: 'Copiez les images et les actes. Vous pourrez remplacer la narration dans la langue choisie.' })}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" disabled={duplicating} onClick={() => setDuplicateSource(null)} className="rounded-xl border border-black/15 px-4 py-2 text-sm font-bold">{t('fotoplay.duplicate.cancel', 'Cancel')}</button>
          <button type="button" disabled={duplicating || !/^[a-z]{2,3}(?:-[a-z]{2,4})?$/.test(selectedCopyLanguage)} onClick={submitDuplicate} className="rounded-xl bg-black px-4 py-2 text-sm font-bold text-white disabled:opacity-40">{duplicating ? t('fotoplay.duplicate.creating', 'Duplicating…') : t('fotoplay.dashboard.duplicate', 'Duplicate')}</button>
        </div>
      </div>
    </div>}
  </div>;
}

function AuthorStart({ storyPacks, packCharacters, packSets, packTopics, loading, onBack, onBlank, onImport }) {
  const [selectedPack, setSelectedPack] = useState(null);
  const [selection, setSelection] = useState({ foundation: true, cover: true, characterIds: [], locationIds: [], topicIds: [] });
  const packItems = useMemo(() => {
    if (!selectedPack) return { characters: [], locations: [], topics: [] };
    const characterIds = new Set(selectedPack.story_character_ids || []);
    const locationIds = new Set(selectedPack.story_set_ids || []);
    const topicIds = new Set(selectedPack.starting_topic_ids || []);
    return {
      characters: packCharacters.filter((item) => characterIds.has(item.id)),
      locations: packSets.filter((item) => locationIds.has(item.id)),
      topics: packTopics.filter((item) => topicIds.has(item.id) || item.theme_id === selectedPack.id),
    };
  }, [selectedPack, packCharacters, packSets, packTopics]);
  const choosePack = (pack) => {
    const characterIds = new Set(pack.story_character_ids || []);
    const locationIds = new Set(pack.story_set_ids || []);
    const topicIds = new Set(pack.starting_topic_ids || []);
    setSelectedPack(pack);
    setSelection({
      foundation: true,
      cover: true,
      characterIds: packCharacters.filter((item) => characterIds.has(item.id)).map((item) => item.id),
      locationIds: packSets.filter((item) => locationIds.has(item.id)).map((item) => item.id),
      topicIds: packTopics.filter((item) => topicIds.has(item.id) || item.theme_id === pack.id).map((item) => item.id),
    });
  };
  const toggle = (field, id) => setSelection((current) => ({ ...current, [field]: current[field].includes(id) ? current[field].filter((value) => value !== id) : [...current[field], id] }));
  const importPack = () => {
    if (!selectedPack) return;
    const source = { id: selectedPack.id, title: selectedPack.title, imported_at: new Date().toISOString() };
    const project = normalizeAuthorProject({
      genre: selection.foundation ? selectedPack.type || '' : '',
      story_description: selection.foundation ? selectedPack.description || '' : '',
      tone_rules: selection.foundation ? selectedPack.tone_rules || '' : '',
      story_rules: selection.foundation ? selectedPack.story_rules || '' : '',
      cover_image: selection.cover ? selectedPack.cover_image || selectedPack.cover_template_image || '' : '',
      characters: packItems.characters.filter((item) => selection.characterIds.includes(item.id)).map((item) => ({ id: crypto.randomUUID(), name: item.name, description: item.description || '', image_url: item.photos?.[0] || item.reference_sheet || '', reference_images: [...new Set([...(item.photos || []), item.reference_sheet].filter(Boolean))], source: 'story_pack', source_id: item.id, source_pack_id: selectedPack.id, source_pack_title: selectedPack.title })),
      locations: packItems.locations.filter((item) => selection.locationIds.includes(item.id)).map((item) => ({ id: crypto.randomUUID(), name: item.name, description: item.description || '', image_url: item.images?.[0] || '', reference_images: item.images || [], source: 'story_pack', source_id: item.id, source_pack_id: selectedPack.id, source_pack_title: selectedPack.title })),
      topics: packItems.topics.filter((item) => selection.topicIds.includes(item.id)).map((item) => ({ id: crypto.randomUUID(), title: item.title, description: item.description || '', source: 'story_pack', source_id: item.id, source_pack_id: selectedPack.id, source_pack_title: selectedPack.title })),
      production_settings: { story_pack_source: source },
    });
    onImport(project);
  };
  if (selectedPack) return <div className="mx-auto w-full max-w-[1500px] px-5 pb-24 lg:px-10">
    <div className="mb-8 flex items-center gap-3"><button onClick={() => setSelectedPack(null)} className="flex h-11 w-11 items-center justify-center rounded-2xl bg-black text-yellow-400"><ArrowLeft size={20} /></button><div className="min-w-0 flex-1"><p className="text-xs font-black uppercase tracking-widest text-black/55">Start from a Story Pack</p><h2 className="truncate text-2xl font-black lg:text-4xl">Choose what to bring into your story</h2></div><button onClick={importPack} className="rounded-2xl bg-black px-5 py-3 text-sm font-black text-yellow-400">Use selected components</button></div>
    <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]"><aside className="overflow-hidden rounded-[2rem] bg-black text-white">{(selectedPack.cover_image || selectedPack.cover_template_image) && <img src={selectedPack.cover_image || selectedPack.cover_template_image} alt="" className="aspect-video w-full object-cover" />}<div className="p-6"><p className="text-xs font-black uppercase tracking-widest text-yellow-400">Story Pack</p><h3 className="mt-2 text-2xl font-black">{selectedPack.title}</h3><p className="mt-3 text-sm font-semibold leading-relaxed text-white/65">{selectedPack.description}</p><p className="mt-5 text-xs font-bold text-white/45">The pack remains unchanged. Your selections are copied into a private project and can be edited or removed at any time.</p></div></aside>
      <main className="space-y-5"><PackSection title="Story foundation" description="World, genre, tone and story rules" checked={selection.foundation} onToggle={() => setSelection((current) => ({ ...current, foundation: !current.foundation }))} /><PackSection title="Pack cover" description="Use the pack image as a starting cover" checked={selection.cover} onToggle={() => setSelection((current) => ({ ...current, cover: !current.cover }))} image={selectedPack.cover_image || selectedPack.cover_template_image} />
        <PackItemGroup title="Characters" items={packItems.characters} selected={selection.characterIds} onToggle={(id) => toggle('characterIds', id)} imageFor={(item) => item.photos?.[0] || item.reference_sheet} />
        <PackItemGroup title="Locations" items={packItems.locations} selected={selection.locationIds} onToggle={(id) => toggle('locationIds', id)} imageFor={(item) => item.images?.[0]} />
        <PackItemGroup title="Inspiration topics" items={packItems.topics} selected={selection.topicIds} onToggle={(id) => toggle('topicIds', id)} />
      </main></div>
  </div>;
  return <div className="mx-auto w-full max-w-[1500px] px-5 pb-24 lg:px-10"><div className="mb-8 flex items-center gap-3"><button onClick={onBack} className="flex h-11 w-11 items-center justify-center rounded-2xl bg-black text-yellow-400"><ArrowLeft size={20} /></button><div><p className="text-xs font-black uppercase tracking-widest text-black/55">SCENORAMA</p><h2 className="text-2xl font-black lg:text-4xl">How do you want to begin?</h2></div></div>
    <div className="grid gap-5 lg:grid-cols-2"><button onClick={onBlank} className="min-h-64 rounded-[2rem] bg-black p-7 text-left text-white"><Pencil className="text-yellow-400" size={34} /><h3 className="mt-12 text-3xl font-black">Create from scratch</h3><p className="mt-3 text-sm font-semibold text-white/60">Build your own story, cast, locations and topics with every existing Author tool.</p></button><section className="rounded-[2rem] bg-yellow-400 p-7"><Library size={34} /><h3 className="mt-8 text-3xl font-black">Start from a Story Pack</h3><p className="mt-3 text-sm font-semibold text-black/60">Choose only the components you want, then adapt them freely in your private project.</p></section></div>
    <div className="mt-6"><h3 className="mb-4 text-sm font-black uppercase tracking-widest">Available Story Packs</h3>{loading ? <div className="flex justify-center py-16"><Loader2 className="animate-spin" /></div> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{storyPacks.filter((pack) => pack.is_active !== false).map((pack) => <button key={pack.id} onClick={() => choosePack(pack)} className="overflow-hidden rounded-3xl bg-black text-left text-white"><div className="aspect-video bg-black/10">{(pack.cover_image || pack.cover_template_image) ? <img src={pack.cover_image || pack.cover_template_image} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-yellow-400"><BookOpen size={34} /></div>}</div><div className="p-5"><p className="text-xs font-black uppercase tracking-widest text-yellow-400">{pack.type || 'Story Pack'}</p><h4 className="mt-1 text-lg font-black">{pack.title}</h4><p className="mt-2 line-clamp-2 text-xs font-semibold text-white/55">{pack.description}</p></div></button>)}</div>}</div>
  </div>;
}

function PackSection({ title, description, checked, onToggle, image }) {
  return <button onClick={onToggle} className={`flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left ${checked ? 'border-black bg-yellow-400' : 'border-black/10 bg-white'}`}>{image && <img src={image} alt="" className="h-14 w-20 rounded-xl object-cover" />}<div className="flex-1"><p className="font-black">{title}</p><p className="text-xs font-semibold text-black/55">{description}</p></div><span className={`flex h-7 w-7 items-center justify-center rounded-full ${checked ? 'bg-black text-yellow-400' : 'bg-black/10'}`}>{checked && <Check size={16} />}</span></button>;
}

function PackItemGroup({ title, items, selected, onToggle, imageFor }) {
  if (!items.length) return null;
  return <section className="rounded-3xl bg-black p-5 text-white"><div className="mb-4 flex items-center justify-between"><h3 className="font-black text-yellow-400">{title}</h3><span className="text-xs font-bold text-white/50">{selected.length}/{items.length} selected</span></div><div className="grid gap-2 sm:grid-cols-2">{items.map((item) => { const checked = selected.includes(item.id); const image = imageFor?.(item); return <button key={item.id} onClick={() => onToggle(item.id)} className={`flex items-center gap-3 rounded-2xl border p-3 text-left ${checked ? 'border-yellow-400 bg-yellow-400/10' : 'border-white/10 bg-white/5'}`}>{image && <img src={image} alt="" className="h-12 w-12 rounded-xl object-cover" />}<div className="min-w-0 flex-1"><p className="truncate text-sm font-black">{item.name || item.title}</p><p className="line-clamp-1 text-xs text-white/45">{item.description}</p></div><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${checked ? 'bg-yellow-400 text-black' : 'bg-white/10'}`}>{checked && <Check size={14} />}</span></button>; })}</div></section>;
}

function ProjectSetup({ savedProduction, saveActorShot, user, project, setProject, shopCharacters, shopSets, availablePilots, loadingPilot, onLoadPilot, saving, onBack, onSave, onOpenActor, onOpenSet }) {
  const t = useStudioTranslation();
  const [characterDraft, setCharacterDraft] = useState({ name: '', description: '', image_url: '', image_source: '', image_source_id: null, reference_images: [], voice: '' });
  const [locationDraft, setLocationDraft] = useState({ name: '', description: '', image_url: '', image_source: '', image_source_id: null, reference_images: [] });
  const [generatingShot, setGeneratingShot] = useState(false);
  const [editingCharacterId, setEditingCharacterId] = useState(null);
  const [editingLocationId, setEditingLocationId] = useState(null);
  const [vaultTarget, setVaultTarget] = useState(null);
  const emptyAssetDraft = () => ({ name: '', description: '', image_url: '', image_source: '', image_source_id: null, reference_images: [], voice: '' });
  const addCustom = (kind) => {
    const draft = kind === 'character' ? characterDraft : locationDraft;
    if (!draft.name.trim()) { toast.error(`Add a ${kind} name`); return; }
    const field = kind === 'character' ? 'characters' : 'locations';
    const editingId = kind === 'character' ? editingCharacterId : editingLocationId;
    setProject((current) => {
      const inherited = kind==='character' && draft.shopVoices
        ? voicePatch(draft.voice==='custom:replicate' ? draft.shopVoices : null) : {};
      const values = { ...inherited, name: draft.name.trim(), description: draft.description.trim(), image_url: draft.image_url, image_source: draft.image_source || null, image_source_id: draft.image_source_id || null, reference_images: Array.isArray(draft.reference_images) ? draft.reference_images : [], ...(kind === 'character' ? { voice: draft.voice || '' } : {}) };
      if (editingId) return { ...current, [field]: current[field].map((item) => item.id === editingId ? { ...item, ...values } : item) };
      return { ...current, [field]: [...current[field], { id: crypto.randomUUID(), source: 'author', source_id: null, ...values }] };
    });
    if (kind === 'character') { setCharacterDraft(emptyAssetDraft()); setEditingCharacterId(null); }
    else { setLocationDraft(emptyAssetDraft()); setEditingLocationId(null); }
  };
  const editAsset = (kind, item) => {
    const draft = { shopVoices:item.shopVoices, voice_sample_url_fr:item.voice_sample_url_fr, name: item.name || '', description: item.description || '', image_url: item.image_url || '', image_source: item.image_source || '', image_source_id: item.image_source_id || null, reference_images: Array.isArray(item.reference_images) ? item.reference_images : [], voice: item.voice || '', voice_sample_url: item.voice_sample_url || item.pilot_character_data?.voice_sample_url || '', voice_id: item.voice_id || '' };
    if (kind === 'character') { setCharacterDraft(draft); setEditingCharacterId(item.id); }
    else { setLocationDraft(draft); setEditingLocationId(item.id); }
  };
  const cancelEdit = (kind) => {
    if (kind === 'character') { setCharacterDraft(emptyAssetDraft()); setEditingCharacterId(null); }
    else { setLocationDraft(emptyAssetDraft()); setEditingLocationId(null); }
  };
  const removeAsset = (kind, id) => {
    const field = kind === 'character' ? 'characters' : 'locations';
    setProject((current) => ({ ...current, [field]: current[field].filter((item) => item.id !== id) }));
    if ((kind === 'character' ? editingCharacterId : editingLocationId) === id) cancelEdit(kind);
  };
  const selectLibraryImage = (kind, source, selectedImage) => {
    const image = selectedImage || source.featured_image || source.preview_images?.[0] || '';
    if (!image) { toast.error('This Assets Shop selection has no image'); return; }
    const setDraft = kind === 'character' ? setCharacterDraft : setLocationDraft;
    const referenceImages = [...new Set([source.featured_image, ...(Array.isArray(source.preview_images) ? source.preview_images : [])].filter(Boolean))];
    setDraft((current) => ({ ...current, image_url: image, image_source: 'olo_shop', image_source_id: source.id, reference_images: referenceImages, ...(kind==='character' ? actorDefaults(current,source) : {}) }));
  };
  const complete = project.title.trim() && project.story_description.trim() && project.characters.length && project.locations.length;
  return <div className="mx-auto w-full max-w-[1500px] px-5 pb-28 lg:px-10">
    <div className="mb-8 flex items-center gap-3"><button onClick={onBack} disabled={generatingShot || saving} className="flex h-11 w-11 items-center justify-center rounded-2xl bg-black text-[#23c7be]"><ArrowLeft size={20} /></button><div className="min-w-0 flex-1"><p className="text-xs font-black uppercase tracking-widest text-black/55">{t('scenorama.setup.author', { en: 'SCENORAMA', fr: 'SCENORAMA' })}</p><h2 className="truncate text-2xl font-black text-black lg:text-4xl">{t('fotoplay.setup.define', 'Define your story')}</h2></div><button onClick={() => onSave(complete)} disabled={generatingShot || saving || !project.title.trim()} className="flex items-center gap-2 rounded-2xl bg-black px-5 py-3 text-sm font-black text-[#23c7be] disabled:opacity-35">{saving ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />} {complete ? t('fotoplay.setup.save_continue', 'Save & continue') : t('fotoplay.setup.save_draft', 'Save draft')}</button></div>
    {project.production_settings?.story_pack_source && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-black bg-[#23c7be] px-5 py-4"><div><p className="text-xs font-black uppercase tracking-widest">{t('fotoplay.setup.from_pack', 'Started from Story Pack')}</p><p className="font-black">{project.production_settings.story_pack_source.title}</p></div><p className="max-w-xl text-xs font-semibold text-black/60">{t('fotoplay.setup.pack_help', 'This is your private editable copy. You can change or remove every imported component without changing the original pack.')}</p></div>}
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-5 rounded-[2rem] bg-black/5 p-5 lg:p-7">
        <div className="rounded-2xl border border-white/15 bg-[#181c21] p-4 text-white">
          <label className="mb-2 block text-xs font-black uppercase tracking-wider text-white">{t('fotoplay.setup.load_pilot', 'Load an AI Pilot')}</label>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label={t('fotoplay.setup.select_pilot', 'Select AI Pilot')} defaultValue="" disabled={loadingPilot} id="fotoplay-ai-pilot-select" className="min-w-0 flex-1 rounded-xl border border-white/20 bg-[#20242a] px-3 py-3 text-sm text-white">
              <option value="">{t('fotoplay.setup.choose_pilot', 'Choose an available AI Pilot')}</option>
              {availablePilots.map((pilot) => <option key={pilot.id} value={pilot.id}>{pilot.name}</option>)}
            </select>
            <button type="button" disabled={loadingPilot} onClick={() => { const id = document.getElementById('fotoplay-ai-pilot-select')?.value; if (id) onLoadPilot(id); else toast.error(t('fotoplay.setup.pilot_required', 'Select an AI Pilot')); }} className="rounded-xl bg-[#23c7be] px-4 py-3 text-sm font-black text-black disabled:opacity-50">{loadingPilot ? t('fotoplay.setup.loading', 'Loading…') : t('fotoplay.setup.load', 'Load')}</button>
          </div>
          {project.production_settings?.ai_pilot_name && <p className="mt-2 text-xs text-[#23c7be]">{t('fotoplay.setup.loaded', 'Loaded')}: {project.production_settings.ai_pilot_name}</p>}
        </div>
        <div><label className={labelClass}>{t('fotoplay.setup.story_title', 'Story title')} *</label><input className={fieldClass} value={project.title} onChange={(e) => setProject({ ...project, title: e.target.value })} placeholder={t('fotoplay.setup.title_placeholder', 'Title of your story')} /></div>
        <ProjectCreditsFields
          authorName={project.author_name || user?.full_name || user?.email || ''}
          onAuthorChange={(value) => setProject({ ...project, author_name: value })}
          contributors={project.contributors || []}
          onContributorsChange={(contributors) => setProject({ ...project, contributors })}
        />
        <div><label className={labelClass}>{t('fotoplay.setup.genre', 'Genre')}</label><input className={fieldClass} value={project.genre || ''} onChange={(e) => setProject({ ...project, genre: e.target.value })} placeholder={t('fotoplay.setup.genre_placeholder', 'Drama, comedy, thriller, science fiction...')} /></div>
        <div><label className={labelClass}>{t('fotoplay.setup.story_definition', 'Story definition')} *</label><textarea className={`${fieldClass} min-h-36 resize-y`} value={project.story_description} onChange={(e) => setProject({ ...project, story_description: e.target.value })} placeholder={t('fotoplay.setup.story_placeholder', 'Define the story, its world, central conflict and direction.')} /></div>
        <div className="grid gap-4 md:grid-cols-2"><div><label className={labelClass}>{t('fotoplay.setup.tone', 'Tone and atmosphere')}</label><textarea className={`${fieldClass} min-h-28`} value={project.tone_rules || ''} onChange={(e) => setProject({ ...project, tone_rules: e.target.value })} /></div><div><label className={labelClass}>{t('fotoplay.setup.story_rules', 'Story rules')}</label><textarea className={`${fieldClass} min-h-28`} value={project.story_rules || ''} onChange={(e) => setProject({ ...project, story_rules: e.target.value })} /></div></div>
        <div><label className={labelClass}>{t('fotoplay.setup.cover', 'Cover image')}</label><button onClick={() => setVaultTarget('cover')} className="flex aspect-video w-full max-w-sm items-center justify-center overflow-hidden rounded-2xl bg-black text-[#23c7be]">{project.cover_image ? <img src={project.cover_image} alt="" className="h-full w-full object-contain" /> : <><ImageIcon size={20} /><span className="ml-2 text-xs font-black">{t('fotoplay.setup.choose_vault', 'Choose from Vault')}</span></>}</button></div>
      </section>
      <section className="rounded-2xl bg-[#101317] p-5 text-white lg:p-7"><div className="mb-6 flex items-center gap-4"><Users size={27} className="text-[#23c7be]" /><div><h3 className="text-xl font-bold">{t('fotoplay.setup.foundation', 'Project foundation')}</h3><p className="text-sm text-white/55">{t('scenorama.setup.required', { en: 'Required before the first act', fr: 'Requis avant le premier acte' })}</p></div></div>
        {onOpenActor && <button type="button" onClick={onOpenActor} className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#23c7be]/40 py-2.5 text-xs font-black text-[#23c7be]"><UserRound size={15} />{t('studio.tool.actor', 'Actor')}</button>}
        <AssetBuilder locked={generatingShot || saving} actorPlans={item=><ScenoramaActorShots key={project.id+'-'+item.id} actor={item} projectId={project.id}
          saving={saving} setGenerating={setGeneratingShot} save={saveActorShot} available={!!project.updated_date && project.updated_date===savedProduction?.updated_date && !!savedProduction?.characters?.some(c=>c.id===item.id)}/>}
          title={t('fotoplay.setup.characters', 'Characters')} kind="character" icon={UserRound} items={project.characters} draft={characterDraft} setDraft={setCharacterDraft} editingId={editingCharacterId} onAdd={() => addCustom('character')} onEdit={(item) => editAsset('character', item)} onCancelEdit={() => cancelEdit('character')} onRemove={(id) => removeAsset('character', id)} onVault={() => setVaultTarget('character')} library={shopCharacters} onSelectImage={(item, imageUrl) => selectLibraryImage('character', item, imageUrl)} selected={(item, imageUrl) => characterDraft.image_source === 'olo_shop' && characterDraft.image_source_id === item.id && characterDraft.image_url === imageUrl} />
        <div className="my-7 h-px bg-white/10" />
        {onOpenSet && <button type="button" onClick={onOpenSet} className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#23c7be]/40 py-2.5 text-xs font-black text-[#23c7be]"><MapPin size={15} />{t('studio.tool.set', 'Set')}</button>}
        <AssetBuilder title={t('fotoplay.setup.locations', 'Locations')} kind="location" icon={MapPin} items={project.locations} draft={locationDraft} setDraft={setLocationDraft} editingId={editingLocationId} onAdd={() => addCustom('location')} onEdit={(item) => editAsset('location', item)} onCancelEdit={() => cancelEdit('location')} onRemove={(id) => removeAsset('location', id)} onVault={() => setVaultTarget('location')} library={shopSets} onSelectImage={(item, imageUrl) => selectLibraryImage('location', item, imageUrl)} selected={(item, imageUrl) => locationDraft.image_source === 'olo_shop' && locationDraft.image_source_id === item.id && locationDraft.image_url === imageUrl} />
      </section>
    </div>
    {vaultTarget && <VaultPickerModal allowUpload userEmail={user?.email} onClose={() => setVaultTarget(null)} onSelect={(url) => { if (vaultTarget === 'cover') setProject((p) => ({ ...p, cover_image: url })); if (vaultTarget === 'character') setCharacterDraft((p) => ({ ...p, image_url: url, image_source: 'vault', image_source_id: null })); if (vaultTarget === 'location') setLocationDraft((p) => ({ ...p, image_url: url, image_source: 'vault', image_source_id: null })); setVaultTarget(null); }} />}
  </div>;
}

function AssetBuilder({ locked, actorPlans, title, kind, icon: Icon, items, draft, setDraft, editingId, onAdd, onEdit, onCancelEdit, onRemove, onVault, library, onSelectImage, selected }) {
  const t = useStudioTranslation();
  const itemName = t(kind === 'character' ? 'fotoplay.setup.character' : 'fotoplay.setup.location', kind === 'character' ? 'character' : 'location');
  const displayedName = editingId ? t('fotoplay.setup.edit', 'Edit') : t('fotoplay.setup.new', 'New');
  const assetName = `${displayedName} ${itemName} ${t('fotoplay.setup.name', 'name')}`;
  const [openPlans, setOpenPlans] = useState(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');
  const [libraryCreator, setLibraryCreator] = useState('all');
  const [libraryCategory, setLibraryCategory] = useState('all');
  const [librarySubcategory, setLibrarySubcategory] = useState('all');
  const libraryCreators = useMemo(() => [...new Set(library.map((item) => item.creator_name).filter(Boolean))].sort(), [library]);
  const libraryCategories = useMemo(() => [...new Set(library.map((item) => item.category_label).filter(Boolean))].sort(), [library]);
  const librarySubcategories = useMemo(() => [...new Set(library.filter((item) => libraryCategory === 'all' || item.category_label === libraryCategory).map((item) => item.subcategory_label).filter(Boolean))].sort(), [library, libraryCategory]);
  const filteredLibrary = useMemo(() => {
    const term = librarySearch.trim().toLowerCase();
    return library.filter((item) => {
      if (libraryCreator !== 'all' && item.creator_name !== libraryCreator) return false;
      if (libraryCategory !== 'all' && item.category_label !== libraryCategory) return false;
      if (librarySubcategory !== 'all' && item.subcategory_label !== librarySubcategory) return false;
      if (!term) return true;
      return [item.title, item.description, item.creator_name, item.category_label, item.subcategory_label]
        .some((value) => String(value || '').toLowerCase().includes(term));
    });
  }, [library, librarySearch, libraryCreator, libraryCategory, librarySubcategory]);
  const filteredLibraryImages = useMemo(() => filteredLibrary.flatMap((item) => {
    const images = [...new Set([item.featured_image, ...(Array.isArray(item.preview_images) ? item.preview_images : [])].filter(Boolean))];
    return images.map((imageUrl, imageIndex) => ({ item, imageUrl, imageIndex }));
  }), [filteredLibrary]);
  const clearLibraryFilters = () => { setLibrarySearch(''); setLibraryCreator('all'); setLibraryCategory('all'); setLibrarySubcategory('all'); };
  return <div><div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2"><Icon size={17} className="text-[#23c7be]" /><h4 className="text-base font-bold">{title} *</h4></div><span className="rounded-full bg-[#23c7be] px-3 py-1 text-xs font-bold text-black">{items.length}</span></div>
    <div className="space-y-2">{items.map((item) => <div key={item.id}><div className={`flex items-center gap-1 sm:gap-3 rounded-2xl p-2.5 ${editingId === item.id ? 'bg-[#23c7be]/15 ring-1 ring-[#23c7be]' : 'bg-[#20242a]'}`}><div className="flex h-9 w-9 sm:h-14 sm:w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#20242a] text-white">{item.image_url ? <img src={item.image_url} alt="" className="h-full w-full object-cover" /> : <Icon size={18} />}</div><div className="min-w-0 flex-1"><p className="truncate text-base font-bold">{item.name}</p>{kind === 'character' && (item.voice || item.voice_id || item.voice_sample_url || item.pilot_character_data?.voice_sample_url) && <p className="truncate text-xs font-semibold text-[#23c7be]">{(item.voice_sample_url || item.pilot_character_data?.voice_sample_url) && (!item.voice || item.voice === 'custom:replicate') ? t('fotoplay.setup.pilot_voice', 'AI Pilot voice') : item.voice || t('fotoplay.setup.pilot_voice', 'AI Pilot voice')}</p>}<p className="text-xs font-semibold text-white/50">{item.source === 'olo_shop' ? t('Assets Shop', 'Assets Shop') + ' selection' : item.source === 'story_pack' ? `Story Pack · ${item.source_pack_title || t('fotoplay.setup.imported', 'Imported')}` : t('fotoplay.setup.author_asset', 'Author asset')}</p></div>
      {actorPlans && <button type="button" className="min-h-9 shrink-0 border border-[#23c7be]/50 px-2 text-xs font-bold text-[#23c7be] aria-expanded:bg-[#153c3c]"
        disabled={locked} aria-expanded={openPlans===item.id} onClick={()=>setOpenPlans(openPlans===item.id?null:item.id)}>
        {t('scenorama.actorShots.plans',{fr:'Plans',en:'Shots'})} {item.actor_shots?.length || 0}
      </button>}
      <button onClick={() => onEdit(item)} className="p-2 text-[#23c7be]" aria-label={`${t('fotoplay.setup.edit', 'Edit')} ${item.name}`} title={t('fotoplay.setup.edit', 'Edit')}><Pencil size={15} /></button><button disabled={locked} onClick={() => onRemove(item.id)} className="p-2 text-red-400" aria-label={`${t('fotoplay.setup.remove', 'Remove')} ${item.name}`} title={t('fotoplay.setup.remove', 'Remove')}><X size={15} /></button></div>
      {actorPlans && openPlans===item.id && actorPlans(item)}
    </div>)}</div>
    <div className="mt-3 space-y-2 rounded-2xl bg-white/5 p-3">{editingId && <div className="flex items-center justify-between rounded-xl bg-[#23c7be]/15 px-3 py-2"><span className="text-xs font-black uppercase tracking-wider text-[#23c7be]">{t('fotoplay.setup.editing', 'Editing')} {itemName}</span><button onClick={onCancelEdit} className="text-xs font-black text-white/70">{t('fotoplay.setup.cancel', 'Cancel')}</button></div>}<input className="w-full rounded-xl bg-white px-3 py-2.5 text-sm font-bold text-black" placeholder={assetName} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /><textarea className="w-full rounded-xl bg-white px-3 py-2.5 text-sm font-semibold text-black" rows={2} placeholder={t('fotoplay.setup.description', 'Description')} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />{kind === 'character' && <label className="block text-xs font-semibold text-white/75">{t('fotoplay.setup.voice', 'Character voice')}<select className="mt-1 w-full rounded-lg border border-white/15 bg-[#20242a] px-3 py-2.5 text-sm text-white" value={draft.voice || (!draft.shopVoices && draft.voice_sample_url ? 'custom:replicate' : '')} onChange={(event) => setDraft({ ...draft, voice: event.target.value })}><option value="">{t('fotoplay.setup.voice_default', 'Select a voice')}</option>{(draft.voice_sample_url || draft.shopVoices?.fr) && <option value="custom:replicate">{draft.shopVoices ? t('actor.voice.shop',{fr:'Voix de l’Assets Shop',en:'Assets Shop voice'}) : t('fotoplay.setup.pilot_voice', 'AI Pilot voice')}</option>}{draft.voice && draft.voice !== 'custom:replicate' && !FOTOPLAY_VOICE_OPTIONS.includes(draft.voice) && <option value={draft.voice}>{draft.voice}</option>}{FOTOPLAY_VOICE_OPTIONS.map((voice) => <option key={voice} value={voice}>{voice}</option>)}</select></label>}{draft.image_url && <div className="flex items-center gap-3 rounded-xl border border-[#23c7be]/30 bg-black/30 p-2"><img src={draft.image_url} alt={t('fotoplay.setup.selected_reference', 'Selected reference')} className="h-14 w-14 rounded-lg object-cover" /><div className="min-w-0 flex-1"><p className="text-xs font-black text-[#23c7be]">{t('fotoplay.setup.selected_image', 'Selected image')}</p><p className="truncate text-[11px] font-semibold text-white/50">{draft.image_source === 'olo_shop' ? 'Assets Shop' : 'Vault'}</p></div><button onClick={() => setDraft({ ...draft, image_url: '', image_source: '', image_source_id: null })} className="p-2 text-red-400" aria-label={t('fotoplay.setup.remove_image', 'Remove selected image')}><X size={15} /></button></div>}<div className="flex gap-2"><button onClick={onVault} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white/10 py-2.5 text-xs font-black text-[#23c7be]"><Library size={14} /> {t('fotoplay.setup.select_vault', 'Select image from Vault')}</button><button onClick={onAdd} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#23c7be] py-2.5 text-xs font-black text-black">{editingId ? <Save size={14} /> : <Plus size={14} />} {editingId ? t('fotoplay.setup.save_changes', 'Save changes') : t('fotoplay.setup.add', 'Add')}</button></div></div>
    <button onClick={() => setShowLibrary(!showLibrary)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#23c7be]/40 py-2.5 text-xs font-black text-[#23c7be]"><Library size={14} /> {showLibrary ? t('fotoplay.setup.hide_shop', 'Hide Assets Shop images') : t('fotoplay.setup.select_shop', 'Select image from Assets Shop')}</button>
    {showLibrary && <div className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-3">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <input value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} placeholder={t('fotoplay.setup.search_shop', 'Search Assets Shop')} className="rounded-xl bg-white px-3 py-2.5 text-sm font-semibold text-black placeholder:text-black/40" />
        <select value={libraryCategory} onChange={(event) => { setLibraryCategory(event.target.value); setLibrarySubcategory('all'); }} className="rounded-xl bg-white px-3 py-2.5 text-sm font-bold text-black"><option value="all">{t('fotoplay.setup.all_categories', 'All categories')}</option>{libraryCategories.map((category) => <option key={category} value={category}>{category}</option>)}</select>
        <select value={librarySubcategory} onChange={(event) => setLibrarySubcategory(event.target.value)} className="rounded-xl bg-white px-3 py-2.5 text-sm font-bold text-black"><option value="all">{t('fotoplay.setup.all_subcategories', 'All subcategories')}</option>{librarySubcategories.map((subcategory) => <option key={subcategory} value={subcategory}>{subcategory}</option>)}</select>
        <select value={libraryCreator} onChange={(event) => setLibraryCreator(event.target.value)} className="rounded-xl bg-white px-3 py-2.5 text-sm font-bold text-black"><option value="all">{t('fotoplay.setup.all_creators', 'All creators')}</option>{libraryCreators.map((creator) => <option key={creator} value={creator}>{creator}</option>)}</select>
      </div>
      <div className="my-3 flex items-center justify-between text-xs font-bold text-white/55"><span>{filteredLibraryImages.length} {t('fotoplay.setup.images_from', 'images from')} {filteredLibrary.length} {t('fotoplay.setup.assets', 'assets')}</span>{(librarySearch || libraryCategory !== 'all' || librarySubcategory !== 'all' || libraryCreator !== 'all') && <button onClick={clearLibraryFilters} className="text-[#23c7be]">{t('fotoplay.setup.clear_filters', 'Clear filters')}</button>}</div>
      <div className="grid grid-cols-2 gap-2">{filteredLibraryImages.map(({ item, imageUrl, imageIndex }) => <button key={`${item.id}-${imageIndex}`} onClick={() => onSelectImage(item, imageUrl)} className={`rounded-xl border p-2 text-left ${selected(item, imageUrl) ? 'border-[#23c7be] bg-[#23c7be]/15' : 'border-white/10 bg-white/5'}`}><div className="mb-2 aspect-video overflow-hidden rounded-lg bg-white/5"><img src={imageUrl} alt={`${item.title} ${t('fotoplay.setup.reference', 'reference')} ${imageIndex + 1}`} className="h-full w-full object-contain" /></div><div className="flex items-center justify-between gap-2"><div className="min-w-0"><span className="block truncate text-xs font-black">{item.title}</span><span className="block truncate text-[10px] text-white/45">Image {imageIndex + 1} · {item.category_label}{item.subcategory_label ? ` · ${item.subcategory_label}` : ''}{item.creator_name ? ` · ${item.creator_name}` : ''}</span></div>{selected(item, imageUrl) && <Check size={14} className="shrink-0 text-[#23c7be]" />}</div></button>)}</div>
    </div>}
  </div>;
}

function ProjectWorkspace({ project, setProject, activeChapterId, setActiveChapterId, saving, onBack, onEditSetup, onSave }) {
  const [topic, setTopic] = useState({ title: '', description: '' });
  const [mode, setMode] = useState('manual');
  const [topicId, setTopicId] = useState('');
  const active = useMemo(() => project.chapters.find((c) => c.id === activeChapterId), [project.chapters, activeChapterId]);
  const updateChapter = (updater) => setProject((p) => ({ ...p, chapters: p.chapters.map((c) => c.id === activeChapterId ? updater(c) : c) }));
  const updateSegment = (id, values) => updateChapter((c) => ({ ...c, segments: c.segments.map((s) => s.id === id ? { ...s, ...values } : s) }));
  const addChapter = () => { if (mode === 'topic' && !topicId) return toast.error('Select a topic'); const chapter = newChapter(project.chapters.length, mode, topicId); setProject((p) => ({ ...p, chapters: [...p.chapters, chapter] })); setActiveChapterId(chapter.id); };
  return <div className="mx-auto w-full max-w-[1700px] px-5 pb-28 lg:px-10"><div className="mb-6 flex items-center gap-3"><button onClick={onBack} className="flex h-11 w-11 items-center justify-center rounded-2xl bg-black text-yellow-400"><ArrowLeft size={20} /></button><div className="min-w-0 flex-1"><p className="text-xs font-black uppercase tracking-widest text-black/55">Private author project</p><h2 className="truncate text-2xl font-black lg:text-4xl">{project.title}</h2></div><button onClick={onEditSetup} className="hidden rounded-2xl bg-black/10 px-4 py-3 text-sm font-black md:block">Story, cast & locations</button><button onClick={onSave} disabled={saving} className="flex items-center gap-2 rounded-2xl bg-black px-4 py-3 text-sm font-black text-yellow-400">{saving ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />} Save</button></div>
    <div className="grid gap-5 lg:grid-cols-[330px_minmax(0,1fr)]"><aside className="space-y-5"><section className="rounded-3xl bg-black p-5 text-white"><div className="mb-3 flex items-center gap-2 text-yellow-400"><Sparkles size={17} /><h3 className="text-sm font-black uppercase tracking-wider">Inspiration topics</h3></div><p className="mb-4 text-xs font-semibold text-white/55">Optional ideas for an automated chapter draft.</p><div className="space-y-2">{project.topics.map((t) => <div key={t.id} className="rounded-xl bg-white/10 p-3"><div className="flex gap-2"><div className="flex-1"><p className="text-sm font-black">{t.title}</p><p className="text-xs text-white/55">{t.description}</p></div><button onClick={() => setProject((p) => ({ ...p, topics: p.topics.filter((x) => x.id !== t.id) }))}><X size={14} className="text-red-400" /></button></div></div>)}</div><div className="mt-3 space-y-2"><input className="w-full rounded-xl bg-white px-3 py-2.5 text-sm font-bold text-black" placeholder="Topic title" value={topic.title} onChange={(e) => setTopic({ ...topic, title: e.target.value })} /><textarea className="w-full rounded-xl bg-white px-3 py-2.5 text-sm text-black" rows={2} placeholder="Starting idea" value={topic.description} onChange={(e) => setTopic({ ...topic, description: e.target.value })} /><button onClick={() => { if (!topic.title.trim()) return; setProject((p) => ({ ...p, topics: [...p.topics, { id: crypto.randomUUID(), title: topic.title.trim(), description: topic.description.trim() }] })); setTopic({ title: '', description: '' }); }} className="w-full rounded-xl bg-yellow-400 py-2.5 text-xs font-black text-black">Add topic</button></div></section>
      <section className="rounded-3xl bg-black/5 p-4"><h3 className="mb-3 text-sm font-black uppercase tracking-wider">Chapters</h3><div className="space-y-2">{project.chapters.map((c) => <button key={c.id} onClick={() => setActiveChapterId(c.id)} className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ${c.id === activeChapterId ? 'bg-black text-yellow-400' : 'bg-white text-black'}`}><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-yellow-400 text-xs font-black text-black">{c.number}</span><span className="flex-1 truncate text-sm font-black">{c.title}</span><ChevronRight size={15} /></button>)}</div><div className="mt-4 space-y-2"><div className="grid grid-cols-2 gap-2"><button onClick={() => setMode('manual')} className={`rounded-xl py-2.5 text-xs font-black ${mode === 'manual' ? 'bg-black text-yellow-400' : 'bg-white'}`}>Write directly</button><button onClick={() => setMode('topic')} className={`rounded-xl py-2.5 text-xs font-black ${mode === 'topic' ? 'bg-black text-yellow-400' : 'bg-white'}`}>Use a topic</button></div>{mode === 'topic' && <select value={topicId} onChange={(e) => setTopicId(e.target.value)} className={fieldClass}><option value="">Select a topic</option>{project.topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>}<button onClick={addChapter} className="flex w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 py-3 text-xs font-black"><Plus size={15} /> New chapter</button></div></section></aside>
      <main>{!active ? <div className="flex min-h-[520px] flex-col items-center justify-center rounded-[2rem] border-2 border-dashed border-black/20 bg-black/5 p-10 text-center"><Film size={44} className="mb-4" /><h3 className="text-xl font-black">Create the first chapter</h3><p className="mt-2 text-sm font-semibold text-black/55">Every chapter starts with nine editable narrative segments.</p></div> : <section className="overflow-hidden rounded-[2rem] bg-black text-white"><div className="flex flex-col gap-3 border-b border-white/10 p-5 md:flex-row md:items-center"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-yellow-400 font-black text-black">{active.number}</div><input value={active.title} onChange={(e) => updateChapter((c) => ({ ...c, title: e.target.value }))} className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 text-lg font-black text-white" /><span className="rounded-xl bg-black px-3 py-2 text-xs font-black uppercase text-yellow-400">9 segments · {active.creation_mode === 'topic' ? 'Topic assisted' : 'Author directed'}</span></div><div className="space-y-4 p-4 lg:p-6">{active.segments.map((s) => <SegmentEditor key={s.id} segment={s} characters={project.characters} locations={project.locations} onChange={(values) => updateSegment(s.id, values)} />)}</div></section>}</main></div>
  </div>;
}

function SegmentEditor({ segment, characters, locations, onChange }) {
  const [open, setOpen] = useState(segment.number === 1);
  const toggle = (field, value) => onChange({ [field]: segment[field].includes(value) ? segment[field].filter((x) => x !== value) : [...segment[field], value] });
  return <article className="overflow-hidden rounded-2xl border border-white/10 bg-white/5"><button onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 p-4 text-left"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-yellow-400 text-xs font-black text-black">{segment.number}</span><div className="min-w-0 flex-1"><p className="text-sm font-black">Segment {segment.number}</p><p className="truncate text-xs text-white/45">{segment.narration_text || 'Narration and production instructions'}</p></div><ChevronRight size={17} className={`text-yellow-400 ${open ? 'rotate-90' : ''}`} /></button>{open && <div className="grid gap-4 border-t border-white/10 p-4 xl:grid-cols-2"><div className="space-y-4"><div><label className="mb-1 block text-xs font-black uppercase text-yellow-400">Narration text</label><textarea value={segment.narration_text} onChange={(e) => onChange({ narration_text: e.target.value })} rows={5} className="w-full rounded-xl bg-white p-3 text-sm font-semibold text-black" /></div><div className="grid gap-3 sm:grid-cols-[180px_1fr]"><select value={segment.image_type} onChange={(e) => onChange({ image_type: e.target.value })} className="rounded-xl bg-white p-3 text-sm font-bold text-black">{IMAGE_TYPES.map((type) => <option key={type}>{type}</option>)}</select><input value={segment.image_instruction} onChange={(e) => onChange({ image_instruction: e.target.value })} className="rounded-xl bg-white p-3 text-sm text-black" placeholder="Image instruction for the AI" /></div><textarea value={segment.transition_notes} onChange={(e) => onChange({ transition_notes: e.target.value })} rows={3} className="w-full rounded-xl bg-white p-3 text-sm text-black" placeholder="Changes of location or time inside this segment" /></div><div className="space-y-5"><ChoiceGrid title="Characters present" icon={Users} items={characters} selected={segment.character_ids} onToggle={(id) => toggle('character_ids', id)} /><ChoiceGrid title="Locations concerned" icon={MapPin} items={locations} selected={segment.location_ids} onToggle={(id) => toggle('location_ids', id)} /><div><div className="mb-2 flex items-center gap-2 text-yellow-400"><Clock3 size={15} /><p className="text-xs font-black uppercase">Time periods</p></div><div className="flex flex-wrap gap-2">{TIME_OPTIONS.map((time) => <button key={time} onClick={() => toggle('time_periods', time)} className={`rounded-xl px-3 py-2 text-xs font-black ${segment.time_periods.includes(time) ? 'bg-yellow-400 text-black' : 'bg-white/10'}`}>{time}</button>)}</div></div></div></div>}</article>;
}

function ChoiceGrid({ title, icon: Icon, items, selected, onToggle }) {
  return <div><div className="mb-2 flex items-center gap-2 text-yellow-400"><Icon size={15} /><p className="text-xs font-black uppercase">{title}</p></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{items.map((item) => <button key={item.id} onClick={() => onToggle(item.id)} className={`flex items-center gap-2 rounded-xl border p-2 text-left ${selected.includes(item.id) ? 'border-yellow-400 bg-yellow-400/15' : 'border-white/10 bg-white/5'}`}><div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg bg-yellow-400 text-black">{item.image_url ? <img src={item.image_url} alt="" className="h-full w-full object-cover" /> : <Icon size={15} />}</div><span className="flex-1 truncate text-xs font-black">{item.name}</span>{selected.includes(item.id) && <Check size={13} className="text-yellow-400" />}</button>)}</div></div>;
}
