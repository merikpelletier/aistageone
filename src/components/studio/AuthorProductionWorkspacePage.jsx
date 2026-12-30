import {directionFor,readyForOutput} from './scenoramaPlayback.js';
import {reviseShot} from './scenoramaShotTools.js';
import ScenoramaPlates from './ScenoramaPlates';
import ScenoramaMaster from './ScenoramaMaster';
import ScenoramaWriting from './ScenoramaWriting';
import ScenoramaFaces from './ScenoramaFaces';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { base44 } from '@/api/base44Client';
import { supabase } from '@/api/supabaseClient';
import { toast } from 'sonner';
import {
  Smile, ArrowLeft, Check, Clock3, Image as ImageIcon, Loader2, MapPin,
  MessageSquareText, Mic2, PanelLeft, Play, Save, Sparkles, Store, Type, Upload,
  UserRound, Users, Volume2, Wand2, X, Settings2,
  Film, SlidersHorizontal, Trash2, RotateCcw, Plus,
} from 'lucide-react';
import VoicePicker from './VoicePicker';
import FotoPlayAudioPanel from './FotoPlayAudioPanel';
import VaultPickerModal from './VaultPickerModal';
import StoryImageAdjustment from './StoryImageAdjustment.jsx';
import StoryImageFileActions from './StoryImageFileActions';
import FotoPlayWebtoonPanel from './FotoPlayWebtoonPanel';
import { IMAGE_RATIOS, TIME_OPTIONS, prepareScenoramaPublication, normalizeSegment, selectedItems } from './authorStoryModel';
import { adjustmentFingerprint, adjustmentRecord } from './storyImageAdjustment.js';

const dark = 'w-full border border-white/15 bg-[#20242a] px-3 py-2.5 text-sm font-semibold text-white placeholder:text-white/35 focus:border-[#23c7be] focus:outline-none';
const action = 'inline-flex items-center justify-center gap-2 border border-white/10 px-3 py-2.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-35';
const uniqueImages = (values) => [...new Set(values.filter((value) => typeof value === 'string' && value.trim()))];
const assetGallery = (item, catalogGalleries) => uniqueImages([item?.active_look_reference_url, item?.image_url, ...(Array.isArray(item?.look_reference_images) ? item.look_reference_images : []), ...(Array.isArray(item?.reference_images) ? item.reference_images : []), ...(catalogGalleries[item?.image_source_id] || [])]);
const normalizedTextBoxes = (boxes) => (Array.isArray(boxes) ? boxes : []).map((box) => ({
  ...box,
  id: box.id || crypto.randomUUID(), type: box.type === 'dialogue' ? 'dialogue' : 'narration', text: box.text || '',
  x: Number.isFinite(Number(box.x)) ? Number(box.x) : 8, y: Number.isFinite(Number(box.y)) ? Number(box.y) : 8,
  width: Number.isFinite(Number(box.width)) ? Number(box.width) : 42, height: Number.isFinite(Number(box.height)) ? Number(box.height) : 16,
}));


async function singleImageInput(prompt, entries, ratio, t) {
  const urls = entries.map(entry => String(entry.url || '').trim());
  const checks = await Promise.all(urls.map(async url => {
    if (!/^(https?:\/\/|data:image\/)/i.test(url)) return false;
    const image = new Image();
    let timer;
    try {
      image.src = url;
      // A slow resource is inconclusive. Leave it to the provider.
      return await Promise.race([
        image.decode().then(() => image.naturalWidth > 0 && image.naturalHeight > 0),
        new Promise(resolve => { timer = setTimeout(() => resolve(true), 10000); }),
      ]);
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }));
  const invalid = checks.findIndex(ok => !ok);
  if (invalid !== -1) {
    const label = entries[invalid].labels.join(' / ');
    throw new Error(t('fotoplay.page.unreadable_reference', {
      fr: 'Référence illisible. Vérifie cette image avant de relancer la génération',
      en: 'Unreadable reference. Check this image before generating again',
    }) + ' (' + (invalid + 1) + ') ' + label);
  }
  return { prompt, reference_image_urls: urls, aspect_ratio: IMAGE_RATIOS.includes(ratio) ? ratio : '16:9' };
}


function ToolButton({ tool, active, onClick }) {
  const Icon = tool.icon;
  return <button type="button" data-tool={tool.key} onClick={onClick} title={tool.label} aria-label={tool.label} aria-pressed={active} className={`flex h-9 w-9 shrink-0 items-center justify-center border transition ${active ? 'border-[#23c7be] bg-[#23c7be] text-black' : 'border-white/10 bg-[#16191d] text-white/70 hover:border-white/30 hover:text-white'}`}><Icon size={18} /></button>;
}

function ChoiceGrid({ title, icon: Icon, items, selected, onToggle }) {
  return <div><div className="mb-2 flex items-center gap-2 text-[#23c7be]"><Icon size={14} /><p className="text-xs font-black uppercase">{title}</p></div><div className="grid grid-cols-2 gap-2">{items.map((item) => <button key={item.id} type="button" onClick={() => onToggle(item.id)} className={`flex items-center gap-2 border p-2 text-left ${selected.includes(item.id) ? 'border-[#23c7be] bg-[#23c7be]/15' : 'border-white/10 bg-white/5'}`}><div className="flex h-9 w-9 items-center justify-center overflow-hidden bg-white/10">{item.image_url ? <img src={item.image_url} alt="" className="h-full w-full object-cover" /> : <Icon size={15} />}</div><span className="min-w-0 flex-1 truncate text-xs font-black">{item.name}</span>{selected.includes(item.id) && <Check size={13} className="text-[#23c7be]" />}</button>)}</div></div>;
}

function referenceSelection(item, field, segment, catalogs, unavailable, sourceItem, sourceSegment) {
  const readList = value => Array.isArray(value) ? value : [];
  const explicit = readList(segment[field]?.[item.id]);
  const generated = field === 'character_reference_images' ? readList(segment.character_generated_reference_images?.[item.id]) : [];
  const originals = sourceItem ? readList(sourceSegment?.[field]?.[sourceItem.id]) : [];
  const originalLooks = sourceItem && field === 'character_reference_images' ? readList(sourceSegment?.character_generated_reference_images?.[sourceItem.id]) : [];
  const local = assetGallery(item, catalogs);
  const sourceGallery = sourceItem ? assetGallery(sourceItem, catalogs) : [];
  const all = uniqueImages([...local, ...generated, ...explicit, ...originals, ...originalLooks, ...sourceGallery]);
  const preferred = explicit.length ? explicit : originals.length ? originals : [item.active_look_reference_url || sourceItem?.active_look_reference_url || all[0]].filter(Boolean);
  const gallery = all.filter(url => !unavailable.has(url));
  const selected = uniqueImages(preferred).filter(url => gallery.includes(url));
  return { gallery, selected, missing: preferred.some(url => unavailable.has(url)) };
}

function sourceAsset(item, list = []) {
  if (item.translation_source_id) return list.find(entry => entry.id === item.translation_source_id);
  const matches = list.filter(entry => item.name && entry.name === item.name && (!item.image_source_id || item.image_source_id === entry.image_source_id));
  return matches.length === 1 ? matches[0] : undefined;
}

function useUnavailableReferences(segment, project, catalogs) {
  const [failed, setFailed] = useState(() => new Set());
  const urls = new Set();
  if (segment) {
    for (const [items, ids, field] of [[project.characters, segment.character_ids, 'character_reference_images'], [project.locations, segment.location_ids, 'location_reference_images']]) {
      for (const item of selectedItems(ids, items)) {
        const choice = referenceSelection(item, field, segment, catalogs, failed);
        for (const url of choice.selected) urls.add(url);
      }
    }
  }
  const key = JSON.stringify([...urls]);
  useEffect(() => {
    let disposed = false;
    const probes = JSON.parse(key).map(url => {
      const image = new Image();
      image.onerror = () => {
        if (!disposed) setFailed(previous => new Set([...previous, url]));
      };
      image.src = url;
      return image;
    });
    return () => { disposed = true; probes.forEach(image => { image.onerror = null; }); };
  }, [key]);
  return [failed, url => setFailed(previous => new Set([...previous, url]))];
}

function ReferencePicker({ title, images, selected, onChange, onBroken }) {
  const t = useStudioTranslation();
  const toggle = (url) => { if (selected.includes(url)) onChange(selected.filter((item) => item !== url)); else if (selected.length < 3) onChange([...selected, url]); else toast.error(t('fotoplay.references.limit', 'Select up to 3 reference images')); };
  return <div className="border border-white/10 bg-[#181c21] p-3"><div className="mb-2 flex justify-between gap-2"><p className="text-[11px] font-black uppercase text-[#23c7be]">{title}</p><span className="text-[10px] text-white/45">{selected.length}/3</span></div><div className="grid grid-cols-3 gap-2">{images.map((url, index) => <button type="button" key={`${url}-${index}`} onClick={() => toggle(url)} className={`relative aspect-square overflow-hidden border-2 ${selected.includes(url) ? 'border-[#23c7be]' : 'border-transparent opacity-60'}`}><img src={url} alt="" onError={() => onBroken?.(url)} className="h-full w-full object-cover" />{selected.includes(url) && <span className="absolute right-1 top-1 bg-[#23c7be] p-1 text-black"><Check size={10} /></span>}</button>)}</div></div>;
}

function OloShopPicker({ onSelect, onClose }) {
  const [assets, setAssets] = useState([]); const [loading, setLoading] = useState(true);
  useEffect(() => { supabase.from('catalog_asset').select('id,title,featured_image,preview_images').eq('status', 'published').order('title').limit(300).then(({ data, error }) => { if (error) throw error; setAssets(data || []); }).catch((error) => toast.error(error.message || 'Unable to load Assets Shop')).finally(() => setLoading(false)); }, []);
  const images = assets.flatMap((asset) => uniqueImages([asset.featured_image, ...(Array.isArray(asset.preview_images) ? asset.preview_images : [])]).map((url, index) => ({ id: `${asset.id}-${index}`, url, label: asset.title || 'Assets Shop image' })));
  return <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/90 p-4"><div className="max-h-[86vh] w-full max-w-5xl overflow-y-auto border border-white/15 bg-[#111418] p-4 text-white"><div className="mb-4 flex items-center justify-between"><h3 className="font-black">Assets Shop images</h3><button onClick={onClose}><X /></button></div>{loading ? <Loader2 className="mx-auto my-20 animate-spin text-[#23c7be]" /> : <div className="grid grid-cols-3 gap-3 md:grid-cols-5">{images.map((item) => <button key={item.id} onClick={() => onSelect(item.url, item.label)} className="overflow-hidden border border-white/10 bg-[#1a1e23]"><img src={item.url} alt="" className="aspect-square w-full object-cover" /><p className="truncate p-2 text-xs font-bold">{item.label}</p></button>)}</div>}</div></div>;
}

export default function AuthorProductionWorkspacePage(props) {
  const active = props.project.chapters.find(act => act.id === props.activeChapterId) || props.project.chapters[0];
  if (!active) return null;
  return <SegmentWorkspace {...props} activeChapterId={active.id} />;
}

function SegmentWorkspace({ user, project, translationSource, setProject, activeChapterId, setActiveChapterId, saving, onBack, onEditSetup, onSave }) {
  const t = useStudioTranslation();
  const [selectedId, setSelectedId] = useState('');
  const [tool,setTool] = useState('');
  const [busy, setBusy] = useState(''); const [notice, setNotice] = useState(''); const [pricing, setPricing] = useState({}); const [catalogGalleries, setCatalogGalleries] = useState({});
  const [showMasterVault, setShowMasterVault] = useState(false); const [showMasterShop, setShowMasterShop] = useState(false); const masterUploadRef = useRef(null);
  const editorRef=useRef(null);
  const openPlans=()=>setTool('');
  const [platesOpen,setPlatesOpen]=useState(false);
  const [masterOpen, setMasterOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [voiceVaultCharacter, setVoiceVaultCharacter] = useState(null);
  const active = useMemo(() => project.chapters.find((chapter) => chapter.id === activeChapterId), [project.chapters, activeChapterId]);
  const firstOpen = active?.segments.findIndex(part=>!readyForOutput(project,part)) ?? 0;
  const firstEdited = active?.segments.findIndex(part=>project.production_settings?.scenorama?.edits?.some(e=>e.segment_id===part.id));
  const currentIndex = firstEdited>=0 ? firstEdited : Math.max(0,firstOpen);
  useEffect(() => { if (!active) return; const selected = active.segments.find((item) => item.id === selectedId); if (!selected) setSelectedId(active.segments[currentIndex].id); }, [active, currentIndex, selectedId]);

  const selectedIndex = active?.segments.findIndex(s=>s.id===selectedId) ?? -1;
  const segment = active?.segments[selectedIndex>=0 ? selectedIndex : currentIndex];
  useEffect(() => { base44.entities.ToolPricing.filter({ is_active: true }).then((rows) => setPricing(Object.fromEntries(rows.map((row) => [row.tool_id, row.token_cost])))).catch(() => {}); }, []);
  useEffect(() => { const ids = [...new Set([...project.characters, ...project.locations].map((item) => item.image_source_id).filter(Boolean))]; if (!ids.length) return setCatalogGalleries({}); supabase.from('catalog_asset').select('id,featured_image,preview_images').in('id', ids).then(({ data }) => setCatalogGalleries(Object.fromEntries((data || []).map((item) => [item.id, uniqueImages([item.featured_image, ...(item.preview_images || [])])])))); }, [project.characters, project.locations]);
  const [unavailable, markBroken] = useUnavailableReferences(segment, project, catalogGalleries);
  if (!active || !segment) return null;
  const withSegment = (values, chapterValues = {}) => ({ ...project, chapters: project.chapters.map((chapter) => chapter.id === activeChapterId ? { ...chapter, ...chapterValues, segments: chapter.segments.map((item, index) => item.id === segment.id ? normalizeSegment({ ...item, ...values }, index) : item) } : chapter) });
  const change = (values) => setProject(withSegment({ ...values, status: values.status || 'draft' }));
  const persist = async (values, chapterValues = {}) => { const next = withSegment(values, chapterValues); setProject(next); return onSave(next, { silent: true }); };

  const originalSegment = translationSource?.chapters?.[active.number - 1]?.segments?.[segment.number - 1];

  const boxes = normalizedTextBoxes(segment.text_boxes); const characters = selectedItems(segment.character_ids, project.characters); const locations = selectedItems(segment.location_ids, project.locations);
  const choiceFor = (item, field) => referenceSelection(item, field, segment, catalogGalleries, unavailable,
    sourceAsset(item, field === 'character_reference_images' ? translationSource?.characters : translationSource?.locations), originalSegment);
  const selectedRefs = (item, field) => choiceFor(item, field).selected;
  const missingRefs = [];
  for (const [items, field] of [[characters, 'character_reference_images'], [locations, 'location_reference_images']]) {
    for (const item of items) {
      if (choiceFor(item, field).missing) missingRefs.push({ name: item.name, field });
    }
  }
  const missingMessage = t('fotoplay.references.none_readable', { fr: 'Référence sélectionnée inaccessible pour', en: 'Selected reference unavailable for' });
  const rawReferenceEntries = [
    ...(active.master_reference_url ? [{ url: active.master_reference_url, label: 'Sequence master' }] : []),
    ...locations.flatMap((item) => selectedRefs(item, 'location_reference_images').map((url) => ({ url, label: `Location: ${item.name}` }))),
    ...characters.flatMap((item) => selectedRefs(item, 'character_reference_images').map((url) => ({ url, label: `Character identity: ${item.name}` }))),
  ];
  const referenceEntries = rawReferenceEntries.reduce((items, entry) => {
    const existing = items.find((item) => item.url === entry.url);
    if (existing) existing.labels.push(entry.label);
    else items.push({ url: entry.url, labels: [entry.label] });
    return items;
  }, []).slice(0, 14);
  const refs = referenceEntries.map((item) => item.url);

  const toggle = (field, id) => change({ [field]: segment[field].includes(id) ? segment[field].filter((item) => item !== id) : [...segment[field], id] });

  const direction = directionFor(project,segment);

  const approve = async () => {
    if (boxes.length && (!segment.narration_url || segment.audio_stale)) return toast.error(t('scenorama.audio_first', { en: 'Build final audio first', fr: 'Assemblez d’abord l’audio final' }));
    if (!direction?.complete || segment.audio_stale || !segment.narration_url) return;
    setBusy('approve');
    try {
      const page = {image_url:direction.clips[0].url};
      const continuity = { ...active.appearance_continuity };
      for (const id of segment.character_ids) {
        const value = segment.character_directions?.[id];
        if (value?.continuity_scope === 'carry') continuity[id] = value;
      }
      const saved = await persist({ ...page, status: 'approved' }, { appearance_continuity: continuity });
      if (!saved) return;
      openPlans();
      if (segment.number < 9) setSelectedId(active.segments[segment.number].id);
      setNotice(`Segment ${segment.number} ${t('scenorama.approved', { en: 'approved', fr: 'approuvé' })}`);
    } catch (error) { toast.error(error.message || 'Approval failed'); }
    finally { setBusy(''); }
  };
  const selectMaster = async (url, source, label) => { if (!url) return; await persist({}, { master_reference_url: url, master_reference_source: source, master_reference_label: label }); setShowMasterVault(false); setShowMasterShop(false); };
  const clearSequenceMaster = async () => {
    if (!active.master_reference_url || busy || saving) return;
    const previousMaster = { master_reference_url: active.master_reference_url, master_reference_source: active.master_reference_source, master_reference_label: active.master_reference_label };
    setBusy('clear-master');
    try {
      const saved = await persist({}, { master_reference_url: '', master_reference_source: '', master_reference_label: '' });
      if (!saved) setProject((current) => ({ ...current, chapters: current.chapters.map((chapter) => chapter.id === active.id && !chapter.master_reference_url ? { ...chapter, ...previousMaster } : chapter) }));
    } finally { setBusy(''); }
  };
  const uploadMaster = async (event) => { const file = event.target.files?.[0]; if (!file) return; const result = await base44.integrations.Core.UploadFile({ file }); await selectMaster(result.file_url, 'upload', file.name || 'Uploaded image'); event.target.value = ''; };

  const publishProject = async publication => {
    if (!project.id || publishing || saving || busy) return;
    if(publication.chapter_ids.some(id=>!project.chapters.find(a=>a.id===id)?.segments.every(s=>readyForOutput(project,s)))) {
      return toast.error(t('scenorama.notReady',{fr:'Termine et approuve chaque segment avant de publier.',en:'Complete and approve each segment before publishing.'}));
    }
    setPublishing(true);
    try {
      const prepared = prepareScenoramaPublication(project, publication.chapter_ids);
      if (!await onSave(prepared, { silent: true })) return;
      const response = await base44.functions.invoke('publishAuthorStory', { project_id: project.id, ...publication });
      const published = { ...prepared, status: 'published', published_dossier_id: response.data.dossier_id };
      setProject(published);
      setShowPublish(false);
      if (await onSave(published, { silent: true })) toast.success(t('scenorama.published', { en: 'SCENORAMA published', fr: 'SCENORAMA publié' }));
    } catch (error) { toast.error(error.message || 'Publication failed'); }
    finally { setPublishing(false); }
  };
  const createLook = async (character) => { const current = { ...(active.appearance_continuity?.[character.id] || {}), ...(segment.character_directions?.[character.id] || {}) }; const description = [current.look, current.costume, current.injuries, current.hair_makeup_accessories, current.physical_state].filter(Boolean).join('; '); if (!description) return toast.error('Describe the look first'); const identity = selectedRefs(character, 'character_reference_images'); if (!identity.length) return toast.error('Choose an identity reference'); setBusy(`look-${character.id}`); try { const response = await base44.integrations.Core.GenerateImage({ prompt: `Preserve exactly the same person in the supplied identity references. Create a clean photorealistic production reference with these look changes only: ${description}. Neutral background, no text.`, reference_image_urls: identity, aspect_ratio: '3:4' }); const next = withSegment({ character_reference_images: { ...segment.character_reference_images, [character.id]: [response.file_url] }, character_generated_reference_images: { ...segment.character_generated_reference_images, [character.id]: uniqueImages([...(segment.character_generated_reference_images?.[character.id] || []), response.file_url]) } }); next.characters = next.characters.map((item) => item.id === character.id ? { ...item, active_look_reference_url: response.file_url, look_reference_images: uniqueImages([...(item.look_reference_images || []), response.file_url]) } : item); setProject(next); await onSave(next, { silent: true }); } catch (error) { toast.error(error.message || 'Unable to create look'); } finally { setBusy(''); } };

  const tools = [
    ['script',Type,'Texte · Scénario','Text · Script'],
    ['cast',Users,'Décors et personnages','Set and cast'],
    ['references',UserRound,'Références et apparences','References and looks'],
    ['expressions',Smile,'Expressions','Expressions'],
    ['direction',SlidersHorizontal,'Cadrage du plan','Shot framing'],
    ['adjust',Wand2,'Retoucher le plan','Adjust shot'],
    ['panel',PanelLeft,'Image du plan','Shot image'],
    ['text',MessageSquareText,'Narration et dialogues','Narration and dialogue'],
    ['voice',Mic2,'Voix et audio','Voice and audio'],
    ['approve',Check,'Approuver le segment','Approve segment'],
    ['shots',Film,'Plans du segment','Segment shots'],
  ].map(([key,icon,fr,en])=>({key,icon,label:t('scenorama.rail.'+key,{fr,en})}));
  const translateTool=item=>item.label;
  function setToolOpen(key){

    if(key==='direction'){
      openPlans();
      if(!editorRef.current?.frameCurrent()) setTool('script');
      return;
    }
    setTool(current=>current===key?'':key);
  }
  function shotTools({edit,source,index,commit,readOnly,stage,marking,toggle,variant}){
    if(!source) return <><button className={action} onClick={()=>setPlatesOpen(true)}>{t('scenorama.variants',{fr:'Variantes',en:'Variations'})}</button><p>{t('scenorama.rail.noShot',{fr:'Sélectionne un passage du scénario pour créer un plan.',en:'Select a script passage to create a shot.'})}</p></>;
    const image={id:edit?.id??source.id,visual_format:'single',image_url:source.image_url,image_adjustments:source.image_adjustments};
    const ratio=source.master_id?'1:1':'16:9';
    const title=t('scenorama.rail.shot',{fr:'Plan',en:'Shot'})+' '+(index+1);
    const cast=project.characters.filter(c=>(source.character_ids?.length?source.character_ids:segment.character_ids)?.includes(c.id));
    async function apply(fields){
      const {next,copy}=reviseShot(project,edit,fields);
      await commit(next,copy);
      openPlans();
      return true;
    }
    const style='flex min-h-9 w-full items-center gap-2 rounded border border-white/15 bg-[#1b2228] px-3 py-2 text-left text-xs font-semibold leading-5 text-teal-100 hover:border-[#23c7be] focus-visible:outline-teal-300 disabled:opacity-50';
    return <section key={image.id} className="space-y-2">
      {tool==='panel' ? <>
        {!marking && <button type="button" disabled={readOnly} className={style} onClick={variant}>
          {t('scenorama.shot.variant',{fr:'Créer une variante du plan',en:'Create a shot variation'})}
        </button>}
        <ScenoramaFaces panel={source} cast={cast} t={t} disabled={readOnly||saving||!!busy}
          inline={{stage,active:marking,toggle,style}} onSave={face_zones=>apply({face_zones})}/>
        {!marking && <StoryImageFileActions compact={{stage,style}} url={source.image_url} userEmail={user?.email||''} name={project.title+' - '+title} ratio={ratio}/>}
        {readOnly && <p className="text-xs text-white/70">{t('scenorama.shot.pending',{fr:'Valide le cadrage ou enregistre le montage avant de modifier le plan.',en:'Confirm framing or save the edit before changing the shot.'})}</p>}
      </> : <><b className="text-teal-200">{title} · {source.title}</b>
        <StoryImageAdjustment userEmail={user?.email||''} imageName={project.title+' - '+title}
        segment={image} ratio={ratio} panelRatio={ratio} price={pricing.compose_scene} busy={busy} setBusy={setBusy}
        referenceImages={refs} onApply={async ({target,url,instruction,reference,restore,fingerprint})=>{
          if(fingerprint!==adjustmentFingerprint(image,ratio)) throw Error(t('scenorama.changed',{fr:'Le plan a changé.',en:'The shot changed.'}));
          const image_url=restore?image.image_adjustments.single.original.source_url:url;
          if(!image_url)throw Error(t('scenorama.noImage',{fr:'Image introuvable.',en:'Image not found.'}));
          await apply({image_url,image_adjustments:adjustmentRecord(image,target,image_url,instruction,reference)});
        }}/></>}
    </section>;
  }
  function protectWork(event){
    if(!editorRef.current || event.target.closest('[data-scenorama-montage],[data-webtoon-preview]'))return;
    if(event.target.closest('header button:last-child') && editorRef.current.saveChanges()) {
      event.preventDefault();event.stopPropagation();return;
    }
    if(!event.target.closest('button,select,a'))return;
    if(editorRef.current.blocked(event.target.closest('[data-tool]')?.dataset.tool)){
      event.preventDefault();event.stopPropagation();
    }
  }
  const updateTextBox = (id, values) => change({audio_stale:true,text_boxes:boxes.map(box=>box.id===id?{...box,...values,audio_stale:true}:box)});
  const deleteTextBox = id => {
    if(project.production_settings?.scenorama?.edits?.some(e=>e.segment_id===segment.id && e.timing.line_id===id))
      return toast.error(t('scenorama.lineInUse',{fr:'Retire les plans liés à ce passage avant de le supprimer.',en:'Remove the shots linked to this passage first.'}));
    change({text_boxes:boxes.filter(box=>box.id!==id),audio_stale:true});
  };
  const saveCharacterVoice = async (characterId, values) => {
    const next = {
      ...project,
      characters: project.characters.map((character) => character.id === characterId ? { ...character, ...(character.shopVoices ? {shopVoices:null} : {}), ...values } : character),
      chapters: project.chapters.map((chapter) => ({
        ...chapter,
        segments: (chapter.segments || []).map((item) => ({
          ...item,
          text_boxes: (item.text_boxes || []).map((box) => box.speaker_id === characterId && box.audio_url
            ? { ...box, audio_stale: true }
            : box),
        })),
      })),
    };
    setProject(next);
    await onSave(next, { silent: true });
  };
  const characterVoiceSample = (character, language) => {
    const pilot = character?.pilot_character_data || {};
    const french = /^fr(?:[-_]|$)/i.test(String(language || ''));
    return french
      ? (pilot.voice_sample_url_fr || character?.voice_sample_url_fr || '')
      : (character?.voice_sample_url || pilot.voice_sample_url || '');
  };
  const generateDialogueAudio = async (box) => {
    const character = project.characters.find((item) => item.id === box.speaker_id);
    if (!character) return toast.error(t('fotoplay.voice.choose_character_first', 'Choose a character first.'));
    if (!box.text?.trim()) return toast.error(t('fotoplay.voice.dialogue_required', 'Add dialogue text first.'));
    const language = segment.narrator_language || project.production_settings?.narrator_language || 'en';
    const isPilot = character.source === 'ai_pilot' && Boolean(character.source_id || character.pilot_character_data?.id);
    const referenceAudio = characterVoiceSample(character, language);
    const referenceText = /^fr(?:[-_]|$)/i.test(language)
      ? (character.pilot_character_data?.voice_sample_text_fr || character.voice_sample_text_fr || '')
      : (character.voice_sample_text || character.pilot_character_data?.voice_sample_text || '');
    if (!referenceAudio) return toast.error(t('fotoplay.voice.sample_required', 'Assign a voice sample to this character first.'));
    if (!isPilot && !referenceText.trim()) return toast.error(t('fotoplay.voice.reference_text_required', 'Enter the exact text spoken in the voice sample first.'));
    setBusy(`dialogue-${box.id}`);
    try {
      const payload = { text: box.text.trim(), language_code: language, model_key: 'qwen/qwen3-tts' };
      if (isPilot) payload.character_id = character.source_id || character.pilot_character_data.id;
      else { payload.voice_mode = 'voice_clone'; payload.reference_audio = referenceAudio; payload.reference_text = referenceText.trim(); }
      const response = await base44.functions.invoke('generateSpeech', payload);
      const audioUrl = response?.data?.file_url;
      if (!audioUrl) throw new Error(response?.data?.error || t('fotoplay.voice.no_audio', 'No dialogue audio was returned.'));
      const nextBoxes = boxes.map((item) => item.id === box.id ? { ...item, audio_url: audioUrl, audio_source_text: item.text, audio_voice_sample_url: referenceAudio, audio_reference_text: referenceText.trim(), audio_language: language, audio_model_key: response.data.model_key || 'qwen/qwen3-tts', audio_stale: false } : item);
      await persist({ text_boxes: nextBoxes, status: 'draft' });
      toast.success(t('fotoplay.voice.dialogue_generated', 'Character dialogue generated with Qwen.'));
    } catch (error) { toast.error(error.message || t('fotoplay.voice.dialogue_failed', 'Dialogue voice generation failed.')); }
    finally { setBusy(''); }
  };

  const visualTool=tool==='panel'||tool==='adjust';
  const drawer = tool && !visualTool && !['script','shots'].includes(tool) ? <div data-workspace-drawer="" className="absolute top-0 right-[44px] z-40 h-full w-[430px] max-w-[calc(100%-44px)] overflow-y-auto border-l border-white/10 shadow-2xl" style={{ backgroundColor: '#111418' }}><div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 px-4 py-3" style={{ backgroundColor: '#111418' }}><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#23c7be]">{t('scenorama.page.tool', { en: 'SCENORAMA', fr: 'SCENORAMA' })}</p><p className="font-black">{translateTool(tools.find((item) => item.key === tool) || {key: tool, label: tool})}</p>{tool === 'webtoon' && <p className="mt-1 text-sm font-bold text-[#23c7be]">{t('fotoplay.approve.segment', 'Segment')} {segment.number ?? selectedIndex + 1} / {active.segments.length}</p>}</div><button onClick={() => setTool('')} aria-label={t('scenorama.close', { en: 'Close', fr: 'Fermer' })} className="p-2 text-white/70"><X size={18} /></button></div><div className="space-y-5 p-4" style={{ backgroundColor: '#111418' }}>
    {tool === 'text' && <><textarea value={segment.summary || ''} onChange={(event) => change({ summary: event.target.value })} rows={3} className={dark} placeholder={t('fotoplay.story.summary_placeholder', 'What happens in this segment?')} /></>}
    {tool === 'expressions' && <>
      {!characters.length && <button className={action} onClick={()=>setTool('cast')}>{tools.find(x=>x.key==='cast').label}</button>}
      {characters.map(({id,name})=><label key={id} className="block text-sm font-bold">{name}
        <textarea className={dark+' mt-2'} rows={2} value={segment.character_directions?.[id]?.expression ?? active.appearance_continuity?.[id]?.expression ?? ''}
          placeholder={t('scenorama.expressionHint',{fr:'Expression et direction du regard',en:'Expression and eyeline'})}
          onChange={e=>change({character_directions:{...segment.character_directions,
            [id]:{...segment.character_directions?.[id],expression:e.target.value}}})}/>
      </label>)}
    </>}
    {tool === 'cast' && <>
      <button className={action} onClick={()=>setMasterOpen(true)}>{t('scenorama.sceneImg',{fr:'Images de scène',en:'Scene images'})}</button><ChoiceGrid title={t('fotoplay.cast.set', 'Set')} icon={MapPin} items={project.locations} selected={segment.location_ids} onToggle={(id) => toggle('location_ids', id)} /><ChoiceGrid title={t('fotoplay.page.characters', 'Characters')} icon={Users} items={project.characters} selected={segment.character_ids} onToggle={(id) => toggle('character_ids', id)} /><div className="flex flex-wrap gap-2">{TIME_OPTIONS.map((time) => <button type="button" key={time} onClick={() => toggle('time_periods', time)} className={`border px-3 py-2 text-xs font-black ${segment.time_periods.includes(time) ? 'border-[#23c7be] bg-[#23c7be] text-black' : 'border-white/10 bg-[#1b1f24]'}`}><Clock3 size={12} className="mr-1 inline" />{t(`fotoplay.cast.time.${time.toLowerCase().replaceAll(' ', '_')}`, time)}</button>)}</div></>}
    {tool === 'references' && <>{missingRefs.length > 0 && <p role="alert" className="mb-2 text-amber-300">{missingMessage} {missingRefs.map(item=>item.name).join(', ')}</p>}<div className="space-y-3">{locations.map((location) => <div key={location.id} className="space-y-2"><ReferencePicker title={`${location.name} · ${t('fotoplay.references.set', 'set references')}`} onBroken={markBroken} images={choiceFor(location, 'location_reference_images').gallery} selected={selectedRefs(location, 'location_reference_images')} onChange={(images) => change({ location_reference_images: { ...segment.location_reference_images, [location.id]: images }, comic_page_source: '' })} /><input className={dark} value={segment.location_changes?.[location.id] || ''} onChange={(e) => change({ location_changes: { ...(segment.location_changes || {}), [location.id]: e.target.value }, comic_page_source: '' })} placeholder={t('fotoplay.references.additions', 'Set additions / changes (clients, props, temporary elements)')} /></div>)}</div>{characters.map((character) => { const value = { ...(active.appearance_continuity?.[character.id] || {}), ...(segment.character_directions?.[character.id] || {}) }; const set = (field, next) => change({ character_directions: { ...segment.character_directions, [character.id]: { ...(segment.character_directions?.[character.id] || {}), [field]: next } } }); return <div key={character.id} className="border border-white/10 bg-[#181c21] p-3"><div className="mb-3 flex items-center gap-3">{selectedRefs(character, 'character_reference_images')[0] && <img src={selectedRefs(character, 'character_reference_images')[0]} alt="" className="h-12 w-12 object-cover" />}<div><p className="font-black">{character.name}</p><p className="text-[10px] text-white/40">{t('fotoplay.references.active', 'Active reference')}</p></div></div><ReferencePicker title={t('fotoplay.references.identity', 'Identity references')} onBroken={markBroken} images={choiceFor(character, 'character_reference_images').gallery} selected={selectedRefs(character, 'character_reference_images')} onChange={(images) => change({ character_reference_images: { ...segment.character_reference_images, [character.id]: images }, comic_page_source: '' })} /><div className="mt-3 grid grid-cols-2 gap-2"><input className={dark} value={value.look || ''} onChange={(e) => set('look', e.target.value)} placeholder={t('fotoplay.references.appearance', 'Appearance')} /><input className={dark} value={value.position || ''} onChange={(e) => set('position', e.target.value)} placeholder={t('fotoplay.references.position', 'Position')} /><input className={dark} value={value.expression || ''} onChange={(e) => set('expression', e.target.value)} placeholder={t('fotoplay.references.expression', 'Expression')} /></div><button onClick={() => createLook(character)} disabled={busy === `look-${character.id}`} className={`${action} mt-3 w-full bg-[#23c7be] text-black`}>{busy === `look-${character.id}` ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {t('fotoplay.references.create', 'Create & use look')} · {pricing.compose_scene ?? '—'}</button></div>; })}</>}

    {tool === 'text' && <>
      {active.source_excerpt && <details className="border border-white/15 bg-[#181c21] p-3">
        <summary className="cursor-pointer text-sm font-bold text-[#23c7be]">{t('scenorama.writing.script', { fr: 'Scénario du chapitre', en: 'Chapter script' })}</summary>
        <div className="mt-3 max-h-72 overflow-y-auto whitespace-pre-wrap break-words font-mono text-sm leading-relaxed text-white">{active.source_excerpt}</div>
      </details>}
      <div className="border border-white/10 bg-[#181c21] p-3"><p className="text-xs text-white/65">{t('scenorama.lines', { en: 'Add narration or dialogue. Choose a speaker for each line.', fr: 'Ajoutez une narration ou un dialogue. Choisissez qui prononce chaque réplique.' })}</p><div className="mt-3 flex gap-2"><button onClick={() => change({ audio_stale:true,text_boxes: [...boxes, { id: crypto.randomUUID(), type: 'narration', text: boxes.length?'':segment.narration_text || '' }] })} className={`${action} flex-1 bg-white text-black`}><Type size={14} /> {t('fotoplay.text.narration', 'Narration')}</button><button onClick={() => change({ audio_stale:true,text_boxes: [...boxes, { id: crypto.randomUUID(), type: 'dialogue', text: '' }] })} className={`${action} flex-1 bg-white text-black`}><MessageSquareText size={14} /> {t('fotoplay.text.dialogue', 'Dialogue')}</button></div></div>{boxes.map((box, index) => <div key={box.id} className="space-y-3 border border-white/10 bg-[#181c21] p-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-black uppercase text-[#23c7be]">{box.type === 'dialogue' ? t('fotoplay.text.dialogue', 'Dialogue') : t('fotoplay.text.narration', 'Narration')} {index + 1}</p><button onClick={() => deleteTextBox(box.id)} className="flex items-center gap-1 bg-red-500/20 px-2 py-1 text-[10px] font-black text-red-200"><Trash2 size={12} /> {t('fotoplay.text.delete', 'Delete block')}</button></div><div className="grid grid-cols-[130px_1fr] gap-2"><select value={box.type} onChange={(e) => updateTextBox(box.id, { type: e.target.value })} className={dark}><option className="text-black" value="narration">{t('fotoplay.text.narration', 'Narration')}</option><option className="text-black" value="dialogue">{t('fotoplay.text.dialogue', 'Dialogue')}</option></select><textarea value={box.text} onChange={(e) => updateTextBox(box.id, { text: e.target.value })} rows={3} className={dark} /></div>

      {box.type === 'dialogue' && <div className="space-y-3 border-t border-white/10 pt-3"><label className="block text-[10px] font-black uppercase text-white/50">{t('fotoplay.text.speaker', 'Character / speaker')}<select value={box.speaker_id || ''} onChange={(e) => updateTextBox(box.id, { speaker_id: e.target.value, voice: '' })} className={`${dark} mt-1`}><option className="text-black" value="">{t('fotoplay.text.choose_character', 'Choose character')}</option>{project.characters.map((character) => <option key={character.id} value={character.id} className="text-black">{character.name}{character.voice ? ` · ${character.voice}` : ` · ${t('fotoplay.text.no_voice', 'no voice assigned')}`}</option>)}</select></label>{box.speaker_id && (() => { const speaker = project.characters.find((character) => character.id === box.speaker_id); const sample = characterVoiceSample(speaker, segment.narrator_language || project.production_settings?.narrator_language || 'en'); return <div className="space-y-2"><p className="text-[10px] font-semibold text-[#23c7be]">{t('fotoplay.text.inherited', 'Voice inherited')}: {speaker?.voice || (sample ? t('fotoplay.voice.custom_sample_linked', 'Custom voice sample linked') : t('fotoplay.text.no_character_voice', 'No character voice assigned yet'))}</p>{sample && <><button type="button" onClick={() => generateDialogueAudio(box)} disabled={Boolean(busy) || !box.text?.trim()} className={`${action} w-full bg-[#23c7be] text-black`}>{busy === `dialogue-${box.id}` ? <Loader2 size={13} className="animate-spin" /> : <Volume2 size={13} />}{box.audio_url ? t('fotoplay.voice.regenerate_dialogue', 'Regenerate dialogue with character voice') : t('fotoplay.voice.generate_dialogue', 'Generate dialogue with character voice')}</button>{box.audio_url && <audio controls src={box.audio_url} className="w-full" />}</>}</div>; })()}</div>}</div>)}</>}
    {tool === 'voice' && <><FotoPlayAudioPanel boxes={boxes} characters={project.characters} segment={segment} project={project} pricing={pricing} busy={busy} setBusy={setBusy} onBoxesChange={(nextBoxes) => change({ text_boxes: nextBoxes, audio_stale: true, status: 'draft' })} onPersist={persist} /><details className="border border-white/10 bg-[#181c21] p-3"><summary className="cursor-pointer text-xs font-black text-white/65">{t('fotoplay.voice.character_voices', 'Character voices')}</summary><div className="space-y-3 border-t border-white/10 pt-4"><div><p className="text-xs font-black uppercase tracking-wider text-[#23c7be]">{t('fotoplay.voice.character_voices', 'Character voices')}</p><p className="mt-1 text-[11px] text-white/50">{t('scenorama.voice.character_voices_help', { en: 'Link a Vault sample to a character for Qwen voice cloning.', fr: 'Associez un échantillon de la Voûte au personnage pour le clonage vocal avec Qwen.' })}</p></div>{project.characters.map((character) => { const sample = characterVoiceSample(character, segment.narrator_language || project.production_settings?.narrator_language || 'en'); const isPilot = character.source === 'ai_pilot'; return <div key={character.id} className="space-y-2 border border-white/10 bg-[#181c21] p-3"><div className="flex items-center justify-between gap-2"><p className="truncate text-xs font-black">{character.name}</p>{isPilot && <span className="shrink-0 text-[9px] font-black uppercase tracking-wider text-[#23c7be]">AI Pilot</span>}</div>{sample ? <><audio controls src={sample} className="w-full" /><p className="text-[10px] text-white/45">{isPilot ? t('fotoplay.voice.pilot_voice_preserved', 'Existing AI Pilot voice connection is preserved.') : t('fotoplay.voice.sample_selected', 'Vault voice sample selected.')}</p></> : <p className="text-[10px] text-white/40">{t('fotoplay.voice.no_sample', 'No voice sample assigned yet.')}</p>}{!isPilot && ['en', 'fr'].map((voiceLanguage) => { const isFrench = voiceLanguage === 'fr'; const sampleUrl = isFrench ? (character.voice_sample_url_fr || '') : (character.voice_sample_url || ''); const sampleText = isFrench ? (character.voice_sample_text_fr || '') : (character.voice_sample_text || ''); const urlKey = isFrench ? 'voice_sample_url_fr' : 'voice_sample_url'; const textKey = isFrench ? 'voice_sample_text_fr' : 'voice_sample_text'; return <div key={voiceLanguage} className="space-y-2 border-t border-white/10 pt-3"><p className="text-[10px] font-black uppercase tracking-wider text-white/55">{isFrench ? t('fotoplay.voice.french_sample', 'French voice sample') : t('fotoplay.voice.english_sample', 'English voice sample')}</p>{sampleUrl ? <audio controls src={sampleUrl} className="w-full" /> : <p className="text-[10px] text-white/40">{t('fotoplay.voice.no_sample', 'No voice sample assigned yet.')}</p>}<button type="button" onClick={() => setVoiceVaultCharacter({ id: character.id, language: voiceLanguage })} className={`${action} w-full bg-white text-black`}>{t('fotoplay.voice.choose_vault_sample', 'Choose audio sample from Vault')}</button><label className="block text-[10px] font-black uppercase text-white/50">{t('fotoplay.voice.reference_text', 'Exact reference text spoken in the sample')}<textarea defaultValue={sampleText} key={`${character.id}-${voiceLanguage}-${sampleText}`} onBlur={(event) => { const value = event.currentTarget.value.trim(); if (value !== sampleText) saveCharacterVoice(character.id, { [textKey]: value }).catch(error => toast.error(error.message || 'Unable to save reference text')); }} rows={2} className={`${dark} mt-1`} placeholder={t('fotoplay.voice.reference_text_placeholder', 'Enter the exact words spoken in this audio sample…')} /></label><button type="button" disabled={!sampleUrl} onClick={() => saveCharacterVoice(character.id, { [urlKey]: '', [textKey]: '' }).catch(error => toast.error(error.message || 'Unable to remove voice sample'))} className={`${action} w-full bg-red-500/15 text-red-200`}>{t('fotoplay.voice.remove_sample', 'Remove sample')}</button></div>; })}</div>; })}{!project.characters.length && <p className="text-xs text-white/40">{t('scenorama.voice.no_characters', { en: 'Add characters to this project first.', fr: 'Ajoutez d’abord des personnages au projet.' })}</p>}</div></details></>}
    {tool === 'references' && <details className="border border-white/10 bg-[#181c21] p-3">
      <summary className="cursor-pointer text-xs font-bold text-white/75">{t('scenorama.reference_import', { fr: 'Importer une référence pour l’acte', en: 'Import an act reference' })}</summary>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button onClick={() => setShowMasterVault(true)} className={`${action} bg-white text-black`}>{t('scenorama.vault', { fr: 'Voûte', en: 'Vault' })}</button>
        <label className={`${action} cursor-pointer bg-[#1b1f24]`}><Upload size={14} /> {t('scenorama.upload', { fr: 'Téléverser', en: 'Upload' })}<input ref={masterUploadRef} type="file" accept="image/*" className="hidden" onChange={uploadMaster} /></label>
        <button onClick={() => setShowMasterShop(true)} className={`${action} bg-[#1b1f24]`}><Store size={14} /> Assets Shop</button>
      </div>
    </details>}

    {tool === 'approve' && !direction ?
      <button className={action+' w-full bg-teal-400 text-black'} onClick={()=>setTool('script')}>{t('scenorama.firstShot',{fr:'Créer le premier plan',en:'Create first shot'})}</button>
      : tool === 'approve' && direction ? <section className="space-y-3">
      <strong>{direction.clips.length} {t('scenorama.shots',{fr:'plans',en:'shots'})}</strong>
      <p>{!direction.complete?t('scenorama.missingCuts',{fr:'Il reste du texte sans plan dans ce segment.',en:'Some text in this segment still has no shot.'}):
        (!segment.narration_url||segment.audio_stale)?t('scenorama.audio_first',{fr:'Assemblez d’abord l’audio final',en:'Build final audio first'}):
        t('scenorama.ready',{fr:'Montage et audio prêts',en:'Edit and audio ready'})}</p>
      <button className={action+' w-full bg-teal-400 text-black'} disabled={saving||!!busy}
        onClick={!direction.complete?()=>setTool('script'):(!segment.narration_url||segment.audio_stale)?()=>setTool('voice'):segment.status==='approved'?()=>change({status:'draft'}):approve}>
        {!direction.complete?t('scenorama.continue',{fr:'Compléter les plans',en:'Complete shots'}):
        (!segment.narration_url||segment.audio_stale)?t('scenorama.openAudio',{fr:'Ouvrir l’audio',en:'Open audio'}):
        segment.status==='approved'?t('fotoplay.approve.unlock','Unlock segment'):t('fotoplay.approve.approve','Approve segment')}
      </button></section> : null}
  </div></div> : null;

  const masterEditor = (chapter, part, close) => <ScenoramaMaster project={project} chapter={chapter} segment={part}
    onSave={onSave} saving={saving} t={t} onClose={close}
    email={user?.email || ''} Shop={OloShopPicker} Picker={ReferencePicker} prepareInput={singleImageInput}
    getReferences={(item, kind, act, linked) => referenceSelection(item, kind + '_reference_images',
      linked || {}, catalogGalleries, unavailable,
      sourceAsset(item, kind === 'character' ? translationSource?.characters : translationSource?.locations),
      linked && translationSource?.chapters?.[act.number - 1]?.segments?.[linked.number - 1])} />;
  const montage = <FotoPlayWebtoonPanel key={segment.id} montage={{tool,library:()=>setPlatesOpen(true),write:()=>{if(!editorRef.current?.blocked()){openPlans();setWriting(true)}},imageTool:tool==='panel',shotTools:visualTool?shotTools:null,closeTool:openPlans,project,prepareInput:singleImageInput,chapter:active,segment,
    onSave:(next,options)=>onSave({...next,chapters:next.chapters.map(a=>a.id!==active.id?a:{...a,segments:a.segments.map(
      s=>s.id!==segment.id?s:{...s,status:'draft'})})},options),saving:saving||!!busy,t,editorRef,
    masterEditor}} />;
  if (platesOpen) return <ScenoramaPlates project={project} chapter={active} segment={segment}
    onSave={onSave} saving={saving} t={t} prepareInput={singleImageInput} onClose={()=>setPlatesOpen(false)}
    openMaster={id=>{setActiveChapterId(id);setPlatesOpen(false);setMasterOpen(true)}} />;
  if (masterOpen) return masterEditor(active,segment,()=>setMasterOpen(false));
  if (writing) return <ScenoramaWriting project={project} setProject={setProject} chapter={active}
    onChapter={setActiveChapterId} saving={saving} onSave={onSave} t={t}
    onClose={(id) => {setWriting(false);if(id)setSelectedId(id);openPlans()}} />;

  return <div onClickCapture={protectWork} data-director="" className="mx-auto w-full max-w-[1900px] px-2 pb-2">
    <header className="mb-1 flex flex-wrap items-center gap-1 border-b border-black/10 bg-white px-2 py-2 text-black"><button onClick={onBack} aria-label={t('scenorama.return',{fr:'Retour',en:'Back'})} className="flex h-10 w-10 items-center justify-center bg-black text-white"><ArrowLeft size={18} /></button><div className="min-w-0 flex-1"><p className="text-[10px] font-black uppercase tracking-[.16em] text-black/45" >{'SCENORAMA'}</p><h2 className="truncate text-lg font-black">{project.title} · {t('scenorama.act', { en: 'Act', fr: 'Acte' })} {active.number} · Segment {segment.number}</h2></div>
      <button onClick={onEditSetup} className="border border-black/15 px-3 py-2 text-xs font-black" >{t('fotoplay.editor.story_cast', {fr:'Histoire et distribution',en:'Story / cast'})}</button>
      <button data-webtoon-preview onClick={() => setShowPreview(editorRef.current?.previewTrack() || true)} className="border border-black/15 px-3 py-2 text-xs font-black">{t('fotoplay.editor.preview', {fr:'Aperçu',en:'Preview'})} · Webtoon</button>
      <button onClick={() => setShowExport(true)} className="border border-black/15 px-3 py-2 text-xs font-black">{t('fotoplay.editor.export', {fr:'Exporter',en:'Export'})}</button>{project.published_dossier_id && <a href={`/Magazine?dossier=${encodeURIComponent(project.published_dossier_id)}`} target="_blank" rel="noreferrer" className="border border-emerald-600 bg-emerald-600 px-3 py-2 text-xs font-black text-white">{t('fotoplay.editor.open_published', {fr:'Ouvrir la publication',en:'Open published'})}</a>}<button onClick={() => setShowPublish(true)} disabled={publishing} className="bg-[#23c7be] px-3 py-2 text-xs font-black text-black">{publishing ? t('scenorama.publishing',{fr:'Publication…',en:'Publishing…'}) : project.published_dossier_id ? t('fotoplay.editor.republish', {fr:'Republier',en:'Republish'}) : t('fotoplay.editor.publish', {fr:'Publier',en:'Publish'})}</button>
      <button onClick={() => onSave(project)} disabled={saving} className="flex items-center gap-2 bg-black px-3 py-2 text-xs font-black text-white">{saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} {t('fotoplay.editor.save', {fr:'Enregistrer',en:'Save'})}</button>
    </header>
    <div className="mb-1 flex gap-1 overflow-x-auto bg-black/5 p-2" data-scenorama-acts>
      {project.chapters.map(act => <button key={act.id} type="button"
        aria-pressed={act.id === activeChapterId} disabled={Boolean(busy) || saving || publishing}
        onClick={() => { setActiveChapterId(act.id); setSelectedId('');openPlans(); setNotice(''); }}
        className={`flex shrink-0 items-center gap-2 border px-3 py-2 text-xs font-black disabled:opacity-50 ${act.id === activeChapterId ? 'border-black bg-black text-white' : 'border-black/10 bg-white text-black'}`}>
        {t('scenorama.act', { en: 'Act', fr: 'Acte' })} {act.number}
        <span className="text-[10px] opacity-75">{act.segments.filter(item => readyForOutput(project,item)).length}/9</span>
      </button>)}
    </div>
    <div className="mb-1 grid grid-cols-9 gap-1 bg-[#111418] p-2">{active.segments.map((item, index) => <button key={item.id} disabled={saving||!!busy} aria-current={item.id===segment.id?'step':undefined} style={item.id===segment.id?{outline:'2px solid white'}:undefined} onClick={() => {setSelectedId(item.id);openPlans()}} className={`h-8 border text-xs font-black ${readyForOutput(project,item) ? 'border-emerald-400 bg-emerald-400 text-black' : item.id === segment.id ? 'border-[#23c7be] bg-[#23c7be] text-black' : 'border-white/15 text-white/70'}`}><span className="inline-flex items-center justify-center gap-1.5">{item.number ?? index + 1}{readyForOutput(project,item) && <Check size={13} />}</span></button>)}</div>
    {notice && <div className="mb-3 flex items-center justify-between border border-[#23c7be]/30 bg-[#102826] px-3 py-2 text-xs font-bold text-[#bffaf5]"><span>{notice}</span><button onClick={() => setNotice('')}><X size={14} /></button></div>}
    <div className="relative h-[calc(100dvh-206px)] min-h-[390px] overflow-hidden border border-white/10 bg-[#0d1013] text-white">
      <div data-scenorama-stage className="grid h-full grid-cols-[minmax(0,1fr)_44px]">
        <main className="min-h-0 min-w-0 overflow-auto">{montage}</main>
        <aside data-scenorama-tools aria-label={t('scenorama.tools', { en: 'Tools', fr: 'Outils' })} className="z-30 flex min-h-0 flex-col items-center gap-1 overflow-y-auto border-l border-white/10 bg-[#0b0d10] py-1">{tools.map((item) => <ToolButton key={item.key} tool={{ ...item, label: translateTool(item) }} active={tool === item.key} onClick={() => setToolOpen(item.key)} />)}</aside>
      </div>{drawer}
    </div>
    {showMasterVault && <VaultPickerModal userEmail={user?.email || ''} allowUpload onSelect={(url) => selectMaster(url, 'vault', 'Vault image')} onClose={() => setShowMasterVault(false)} />}
    {voiceVaultCharacter && <VaultPickerModal userEmail={user?.email || ''} mediaType="audio" onSelect={(url, name) => { const selected = voiceVaultCharacter; setVoiceVaultCharacter(null); const french = selected.language === 'fr'; saveCharacterVoice(selected.id, french ? { voice_sample_url_fr: url, voice_sample_name_fr: name || '', voice_sample_text_fr: '' } : { voice_sample_url: url, voice_sample_name: name || '', voice_sample_text: '' }).then(() => toast.success(t('fotoplay.voice.sample_assigned', 'Voice sample assigned to character.'))).catch(error => toast.error(error.message || 'Unable to assign voice sample')); }} onClose={() => setVoiceVaultCharacter(null)} />}
    {showMasterShop && <OloShopPicker onSelect={(url, label) => selectMaster(url, 'assets_shop', label)} onClose={() => setShowMasterShop(false)} />}
  </div>;
}
