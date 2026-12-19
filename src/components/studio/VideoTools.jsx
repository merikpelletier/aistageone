import { authorizedActors, shootVoice } from '@/lib/actorVoice';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Camera, CheckCircle2, Folder, Image as ImageIcon, Loader2, Plus, Save, ShoppingBag, Trash2, Upload, Users, Video, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/api/supabaseClient';
import { toast } from 'sonner';
import ProductionContextInfo from '@/components/ProductionContextInfo';
import VaultPickerModal from '@/components/studio/VaultPickerModal';
import SaveToVaultModal from '@/components/studio/SaveToVaultModal';
import { useAiPriceQuote } from '@/hooks/useAiPriceQuote';
import { useAiModelOptions } from '@/hooks/useAiModelOptions';
import ShootTimelineEngine from '@/components/studio/ShootTimelineEngine';
import { getAIPilotComponentLibrary } from '@/lib/aiPilotComponents';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { buildModelToolInput, getMappedModelField } from '@/components/studio/DynamicAiModelControls';

const RATIOS = [
  { id: '16:9', label: 'Landscape' },
  { id: '9:16', label: 'Portrait' },
  { id: '1:1', label: 'Square' },
];

const STANDARD_SHOT_TYPES = [
  'Wide shot',
  'Medium shot',
  'Medium close-up',
  'Close-up',
  'Two-shot',
  'Over-the-shoulder',
  'Reverse angle',
];

const SHOT_MODES = [
  { id: 'standard', label: 'Standard' },
  { id: 'establishing', label: 'Establishing' },
  { id: 'insert', label: 'Insert / detail' },
];

const ACTION_PRESETS = [
  { label: 'Already seated in armchair', value: 'Character is already seated naturally in an armchair that is present in the set. Their weight is supported by the seat and backrest, feet placed naturally on the floor, hands relaxed, body posture anatomically correct. Preserve the exact chair, set layout, wardrobe and body proportions.' },
  { label: 'Already seated on sofa', value: 'Character is already seated naturally on a sofa that is present in the set. Their hips and back are supported by the cushions, feet placed naturally, hands relaxed, body posture anatomically correct. Preserve the exact sofa, set layout, wardrobe and body proportions.' },
  { label: 'Sit down in armchair', value: 'Character turns toward the armchair already present in the set, aligns their body with the seat, bends naturally at the hips and knees, lowers themselves onto the seat, then settles with their back supported and feet naturally placed on the floor. Do not move or redesign the chair.' },
  { label: 'Sit down on sofa', value: 'Character approaches the sofa already present in the set, turns naturally, bends at the hips and knees, lowers themselves onto the cushion, then settles into a stable seated posture. Do not move, resize or redesign the sofa.' },
  { label: 'Stand up', value: 'Character rises naturally from the seat by leaning slightly forward, placing weight through the feet, extending the knees and hips, and reaching a stable standing posture. Preserve the furniture position and avoid unnatural body deformation.' },
  { label: 'Lean forward while seated', value: 'While remaining seated, character leans their upper body forward naturally from the hips, keeping balance through the feet and seat, with realistic posture and weight distribution.' },
  { label: 'Lean back while seated', value: 'While remaining seated, character gently leans back into the chair or sofa backrest, keeping realistic body contact, posture and weight distribution.' },
  { label: 'Cross legs while seated', value: 'While seated, character naturally lifts one leg and crosses it over the other, keeping the pelvis stable, feet and knees anatomically correct, and maintaining natural contact with the seat.' },
  { label: 'Walk across room', value: 'Character walks naturally across the existing room with realistic alternating steps, balanced weight transfer and subtle arm movement, avoiding furniture and preserving the exact set layout.' },
  { label: 'Walk toward camera', value: 'Character walks naturally toward the camera with realistic steps, balanced body movement and stable identity, remaining correctly grounded in the set.' },
  { label: 'Walk away from camera', value: 'Character turns and walks naturally away from the camera with realistic steps, balanced movement and stable identity, remaining correctly grounded in the set.' },
  { label: 'Enter room', value: 'Character enters the visible room naturally from the available entrance, crosses the threshold with realistic body movement, then continues into the set without changing the architecture or door position.' },
  { label: 'Exit room', value: 'Character moves naturally toward the existing exit, crosses the threshold and leaves the visible space. Preserve the architecture, door and set layout exactly.' },
  { label: 'Turn toward character', value: 'Character naturally turns their head first, then shoulders and torso as needed, directing their attention toward the other selected character while keeping realistic posture and eyeline.' },
  { label: 'Turn away', value: 'Character naturally turns their head and body away from the current subject or direction, with realistic weight shift and continuous body motion.' },
  { label: 'Look at character', value: 'Character directs their eyes and head toward the other selected character, maintaining a natural eyeline and subtle facial reaction without unnecessary body movement.' },
  { label: 'Look toward object', value: 'Character naturally shifts their gaze and head toward the specified object, establishing a clear eyeline while keeping the rest of the body stable unless movement is required.' },
  { label: 'Pick up object', value: 'Character reaches toward the existing object, makes clear hand contact, closes the fingers naturally around it, lifts it with realistic weight and keeps the object stable and unchanged.' },
  { label: 'Put down object', value: 'Character lowers the held object onto the specified existing surface, keeps clear hand contact until the object is supported, then releases it naturally. Preserve the object appearance and surface position.' },
  { label: 'Reach for object', value: 'Character extends the appropriate arm and hand toward the specified existing object with natural shoulder, elbow and wrist movement, maintaining a clear physical relationship to the object.' },
  { label: 'Open door', value: 'Character approaches the existing door, reaches for the handle, makes clear hand contact, operates the handle and opens the door naturally on its existing hinges. Do not redesign, relocate or replace the door.' },
  { label: 'Close door', value: 'Character makes contact with the existing door and closes it naturally along its existing hinge path until it reaches the frame. Do not redesign, relocate or replace the door.' },
  { label: 'Stop and react', value: 'Character stops their current movement, settles their weight naturally, then gives a clear but controlled reaction through eyes, face and posture without exaggerated or unrelated movement.' },
  { label: 'Nod', value: 'Character gives a natural controlled nod using a small downward and upward head movement while maintaining stable posture and eyeline.' },
  { label: 'Shake head', value: 'Character gives a natural controlled side-to-side head movement indicating disagreement or disbelief while maintaining stable posture.' },
  { label: 'Gesture while speaking', value: 'Character uses restrained natural hand and forearm gestures synchronized with the spoken line, keeping the gestures secondary to the dialogue and avoiding exaggerated movement.' },
];

const catalogImages = (asset) => [...new Set([
  asset?.featured_image,
  ...(Array.isArray(asset?.preview_images) ? asset.preview_images : []),
].filter(Boolean))];

const newCastMember = (index = 0) => ({
  id: crypto.randomUUID(),
  name: `Character ${index + 1}`,
  type: 'human',
  reference_url: '',
  voice_or_sound: '',
  manner: '',
  description: '',
});

const newBeat = (characterId = '') => ({
  id: crypto.randomUUID(),
  character_id: characterId,
  dialogue: '',
  emotion: '',
  action: '',
});

const newShot = (index = 0) => ({
  id: crypto.randomUUID(),
  order: index + 1,
  label: `Shot ${index + 1}`,
  mode: 'standard',
  duration: 5,
  framing: 'Medium shot',
  character_ids: [],
  lines: [],
  shot_references: [],
  shot_video_references: [],
  transition_reference_id: '',
  transition_instruction: '',
  description: '',
  camera: '',
  sound: '',
  result_url: '',
});

const spokenWordCount = (dialogue = '') => String(dialogue)
  .trim()
  .split(/\s+/)
  .filter(Boolean).length;

const estimatedSpeechSeconds = (dialogue = '') => spokenWordCount(dialogue) / 2.2;
const fittedDuration = (dialogue = '') => Math.max(3, Math.min(15, Math.ceil(estimatedSpeechSeconds(dialogue) + 1)));
const cleanScenePassage = (value = '') => String(value).replace(/\*\*/g, '').trim();
const shotDialogueText = (shot) => (Array.isArray(shot?.lines) ? shot.lines : []).map((line) => line.dialogue || '').filter(Boolean).join(' ');

const ratioSize = (ratio) => {
  if (ratio === '9:16') return { width: 720, height: 1280 };
  if (ratio === '1:1') return { width: 1080, height: 1080 };
  return { width: 1280, height: 720 };
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function AssetsShopPicker({ user, onSelect, onClose, embedded = false }) {
  const t = useStudioTranslation();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [subcategory, setSubcategory] = useState('all');
  const [assets, setAssets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from('catalog_asset').select('id,title,description,featured_image,preview_images,creator_name,tags,category_id,subcategory_id,actor_details,owner_id').eq('status', 'published').order('title', { ascending: true }).limit(500),
      supabase.from('asset_category').select('id,key,label_en,label_fr').eq('is_active', true).order('display_order', { ascending: true }),
      supabase.from('asset_subcategory').select('id,category_id,key,label_en,label_fr').eq('is_active', true).order('display_order', { ascending: true }),
    ])
      .then(async ([assetResult, categoryResult, subcategoryResult]) => {
        if (!active) return;
        if (assetResult.error) throw assetResult.error;
        if (categoryResult.error) throw categoryResult.error;
        if (subcategoryResult.error) throw subcategoryResult.error;
        const rows=await authorizedActors(supabase,user,assetResult.data||[]);
        if (!active) return;
        setAssets(rows.filter((asset) => catalogImages(asset).length));
        setCategories(categoryResult.data || []);
        setSubcategories(subcategoryResult.data || []);
      })
      .catch((loadError) => {
        if (!active) return;
        setError(loadError?.message || 'Assets Shop could not load.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user?.id,user?.role]);

  useEffect(() => { setSubcategory('all'); }, [category]);

  const availableSubcategories = category === 'all' ? subcategories : subcategories.filter((item) => item.category_id === category);
  const term = search.trim().toLowerCase();
  const filtered = assets.filter((asset) => {
    if (category !== 'all' && asset.category_id !== category) return false;
    if (subcategory !== 'all' && asset.subcategory_id !== subcategory) return false;
    if (!term) return true;
    const tags = Array.isArray(asset.tags) ? asset.tags.join(' ') : String(asset.tags || '');
    return `${asset.title || ''} ${asset.description || ''} ${asset.creator_name || ''} ${tags}`.toLowerCase().includes(term);
  });

  const frameClass = embedded
    ? 'fixed top-14 right-0 bottom-[64px] left-0 lg:bottom-0 lg:left-[var(--studio-toolbar-width)]'
    : 'fixed inset-0';

  return (
    <motion.div className={`${frameClass} z-[99999] flex items-center justify-center bg-black/90 p-3`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden border border-white/10 bg-[#17191d]" onClick={(event) => event.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-white/10 p-5">
          <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#23c7be]">{t("shoot.shop", "Assets Shop")}</p><h3 className="text-xl font-black text-white">{t("shoot.shop_choose", "Choose a reference image")}</h3></div>
          <button type="button" onClick={onClose} className="p-2 text-white"><X size={18} /></button>
        </header>
        <div className="grid gap-2 border-b border-white/10 p-4 md:grid-cols-[minmax(0,1fr)_220px_220px]">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("shoot.shop_search", "Search Assets Shop")} className="w-full border border-white/10 bg-black/30 px-4 py-3 text-sm text-white" />
          <select value={category} onChange={(event) => setCategory(event.target.value)} className="w-full border border-white/10 bg-black/30 px-3 py-3 text-sm text-white">
            <option value="all">{t("shoot.shop_all_categories", "All categories")}</option>
            {categories.map((item) => <option key={item.id} value={item.id}>{item.label_en || item.label_fr || item.key}</option>)}
          </select>
          <select value={subcategory} onChange={(event) => setSubcategory(event.target.value)} className="w-full border border-white/10 bg-black/30 px-3 py-3 text-sm text-white">
            <option value="all">{t("shoot.shop_all_subcategories", "All subcategories")}</option>
            {availableSubcategories.map((item) => <option key={item.id} value={item.id}>{item.label_en || item.label_fr || item.key}</option>)}
          </select>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? <div className="flex min-h-56 items-center justify-center"><Loader2 className="animate-spin text-[#23c7be]" /></div>
            : error ? <div className="border border-red-400/25 bg-red-400/10 p-4 text-sm text-red-200">{error}</div>
              : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{filtered.flatMap((asset) => catalogImages(asset).map((url, index) => (
                <button key={`${asset.id}-${index}`} type="button" onClick={() => onSelect(url, asset.title, asset)} className="overflow-hidden border border-white/10 bg-black text-left hover:border-[#23c7be]">
                  <div className="aspect-[4/3]"><img src={url} alt="" className="h-full w-full object-contain" /></div>
                  <div className="p-2"><p className="truncate text-xs font-bold text-white">{asset.title}</p><p className="text-[9px] text-white/35">Image {index + 1} of {catalogImages(asset).length}</p></div>
                </button>
              )))}</div>}
        </div>
      </div>
    </motion.div>
  );
}


function ShootAIPilotImagePicker({ target, onSelect, onClose, embedded = false }) {
  const t = useStudioTranslation();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [pilotFilter, setPilotFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        const userId = auth?.user?.id;
        if (!userId) throw new Error('Sign in to access your AI Pilots.');
        const { data: accesses, error: accessError } = await supabase.from('member_ai_pilots')
          .select('id,ai_pilot_id,version_id').eq('user_id', userId);
        if (accessError) throw accessError;
        if (!accesses?.length) return;
        const { data: pilots, error: pilotsError } = await supabase.from('ai_pilots')
          .select('id,name,current_published_version_id').in('id', [...new Set(accesses.map((a) => a.ai_pilot_id))]);
        if (pilotsError) throw pilotsError;
        const versionFor = (a) => pilots?.find((p) => p.id === a.ai_pilot_id)?.current_published_version_id || a.version_id;
        const versions = [...new Set(accesses.map(versionFor).filter(Boolean))];
        const [actors, blocks, media, additions, mySets] = await Promise.all([
          versions.length && target === 'cast' ? supabase.from('ai_pilot_characters').select('*').in('version_id', versions).eq('is_active', true) : Promise.resolve({ data: [], error: null }),
          versions.length && target === 'set' ? supabase.from('ai_pilot_blocks').select('version_id,content').in('version_id', versions).eq('block_key', 'series-direction').eq('is_active', true) : Promise.resolve({ data: [], error: null }),
          versions.length ? supabase.from('ai_pilot_media').select('version_id,component_type,component_key,media_type,url').in('version_id', versions).eq('media_type', 'image').eq('is_active', true) : Promise.resolve({ data: [], error: null }),
          supabase.from('member_ai_pilot_extensions').select('id,member_ai_pilot_id,extension_type,name,content,operation,target_item_id').eq('user_id', userId).eq('is_active', true).in('member_ai_pilot_id', accesses.map((a) => a.id)),
          target === 'set' ? supabase.from('set_designer_project').select('id,name,images,reference_sheet')
            .eq('created_by_id', userId) : Promise.resolve({ data: [], error: null }),
        ]);
        const failed = [actors, blocks, media, additions, mySets].find((result) => result.error);
        if (failed) throw failed.error;
        const urls = (list) => (Array.isArray(list) ? list : []).map((value) => typeof value === 'string' ? value : value?.url).filter(Boolean);
        const result = [];
        const add = (access, name, id, refs, origin, characterData = null) => {
          const pilot = pilots?.find((p) => p.id === access.ai_pilot_id);
          [...new Set(refs.filter(Boolean))].forEach((url, i) => result.push({
            key: String(access.id) + ':' + id + ':' + i, pilotId: access.ai_pilot_id,
            pilotName: pilot?.name || 'AI Pilot', name: name || 'Unnamed', url, origin, characterData,
          }));
        };
        for (const access of accesses) {
          const versionId = versionFor(access);
          const additional = (additions.data || []).filter((item) => item.member_ai_pilot_id === access.id && item.operation === 'add');
          if (target === 'cast') {
            for (const actor of (actors.data || []).filter((item) => item.version_id === versionId)) {
              const extra = (media.data || []).filter((item) => item.version_id === versionId && item.component_type === 'character' && [actor.id, actor.role_name].includes(item.component_key)).map((item) => item.url);
              add(access, actor.role_name, actor.id, [...urls(actor.reference_images), ...extra], 'Official', {
                name: actor.role_name,
                voice_or_sound: [actor.voice_identity, actor.voice_delivery, actor.voice_emotional_range, actor.speech_style, actor.dialogue_style, actor.signature_speech_traits, actor.voice_continuity].filter(Boolean).join('\n'),
                manner: [actor.physical_performance, actor.behavior].filter(Boolean).join('\n'),
                description: [actor.description, actor.visual_identity, actor.visual_continuity, actor.wardrobe_look, actor.continuity_locks, actor.production_notes].filter(Boolean).join('\n\n'),
              });
            }
          } else {
            const series = (blocks.data || []).find((item) => item.version_id === versionId)?.content || {};
            const sets = Array.isArray(series.sets) ? series.sets : [];
            const locations = Array.isArray(series.locations) ? series.locations : [];
            for (const set of sets) {
              const extra = (media.data || []).filter((item) => item.version_id === versionId && ['set', 'location'].includes(item.component_type) && [set.id, set.name].includes(item.component_key)).map((item) => item.url);
              const memberLink = (additions.data || []).find((entry) => entry.member_ai_pilot_id === access.id && entry.extension_type === 'set' && entry.operation === 'replace' && entry.target_item_id === set.id);
              const linkedId = memberLink?.content?.my_set_id ?? set.my_set_id;
              const linked = (mySets.data || []).find((item) => item.id === linkedId);
              const sheetImages = (linked?.reference_sheet?.extracted_elements || []).map((element) => element.image_url).filter(Boolean);
              const linkedViews = Array.isArray(linked?.images) ? linked.images.filter(Boolean) : [];
              add(access, set.name || locations.find((loc) => loc.id === set.location_id)?.name, set.id || set.name,
                [...linkedViews, ...urls(set.reference_images), ...extra, ...sheetImages], linked ? 'My Set · Reference Sheet' : 'Official');
            }
            for (const location of locations.filter((loc) => !sets.some((set) => set.location_id === loc.id))) {
              const extra = (media.data || []).filter((item) => item.version_id === versionId && item.component_type === 'location' && [location.id, location.name].includes(item.component_key)).map((item) => item.url);
              add(access, location.name, location.id || location.name, [...urls(location.reference_images), ...extra], 'Official');
            }
          }
          for (const item of additional.filter((item) => target === 'cast' ? item.extension_type === 'character_style' : ['set', 'location'].includes(item.extension_type))) {
            const pictures = urls((item.content?.media || []).filter((file) => file.type === 'image' || file.mime_type?.startsWith('image/')));
            add(access, item.name, item.id, pictures, 'Personal', target === 'cast' ? {
              name: item.name,
              voice_or_sound: item.content?.voice || '',
              manner: [item.content?.personality, item.content?.behavior].filter(Boolean).join('\n'),
              description: [item.content?.description, item.content?.appearance, item.content?.wardrobe, item.content?.continuity, item.content?.notes].filter(Boolean).join('\n\n'),
            } : null);
          }
        }
        if (active) setItems(result);
      } catch (e) { if (active) setError(e?.message || 'Could not load AI Pilot images.'); }
      finally { if (active) setLoading(false); }
    };
    void load();
    return () => { active = false; };
  }, [target]);
  const pilots = [...new Map(items.map((item) => [item.pilotId, item.pilotName])).entries()];
  const shown = items.filter((item) => (pilotFilter === 'all' || item.pilotId === pilotFilter) &&
    (item.name + ' ' + item.pilotName + ' ' + item.origin).toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <motion.div className={(embedded ? 'fixed top-14 right-0 bottom-[64px] left-0 lg:bottom-0 lg:left-[var(--studio-toolbar-width)]' : 'fixed inset-0') + ' z-[99999] flex items-center justify-center bg-black/90 p-3'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden border border-white/10 bg-[#17191d]" onClick={(event) => event.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-white/10 p-5"><div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#23c7be]">AI Pilot · {target === 'cast' ? t("shoot.cast","Cast") : t("shoot.set","Set")}</p><h3 className="text-xl font-black text-white">{t("shoot.shop_choose", "Choose a reference image")}</h3></div><button type="button" onClick={onClose} className="p-2 text-white"><X size={18} /></button></header>
        <div className="grid gap-2 border-b border-white/10 p-4 md:grid-cols-[1fr_220px]">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("shoot.pilot_search", "Search AI Pilot images")} className="border border-white/10 bg-black/30 px-4 py-3 text-sm text-white" />
          <select value={pilotFilter} onChange={(event) => setPilotFilter(event.target.value)} className="border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"><option value="all">{t("shoot.pilot_all", "All my AI Pilots")}</option>{pilots.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        </div>
        <div className="min-h-40 flex-1 overflow-y-auto p-4">
          {loading ? <div className="flex min-h-56 items-center justify-center"><Loader2 className="animate-spin text-[#23c7be]" /></div> : error ? <p className="p-6 text-center text-sm text-red-300">{error}</p> : shown.length ?
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{shown.map((item) => <button key={item.key} type="button" onClick={() => onSelect(item.url, item.name, item.characterData)} className="overflow-hidden border border-white/10 bg-black text-left hover:border-[#23c7be]"><div className="aspect-[4/3]"><img src={item.url} alt={item.name} className="h-full w-full object-contain" /></div><div className="p-2"><p className="truncate text-xs font-bold text-white">{item.name}</p><p className="truncate text-[10px] text-white/45">{item.pilotName} · {item.origin}</p></div></button>)}</div> :
            <p className="p-10 text-center text-sm text-white/45">{t("shoot.pilot_no_matches", "No matching AI Pilot images.")}</p>}
        </div>
      </div>
    </motion.div>
  );
}

export default function VideoTools({ onClose, referenceMedia = [], productionMethod = null, block = null, character = null, user, embedded = false }) {
  const t = useStudioTranslation();
  const showContext = productionMethod && block;
  const [step, setStep] = useState('setup');
  const [sceneId, setSceneId] = useState(null);
  const [title, setTitle] = useState('Untitled scene');
  const [cast, setCast] = useState([newCastMember(0), newCastMember(1)]);
  const [setReference, setSetReference] = useState({ name: '', url: '', description: '' });
  const [sceneText, setSceneText] = useState('');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [shotPlan, setShotPlan] = useState([]);
  const [approved, setApproved] = useState(false);
  const [selectedModel, setSelectedModel] = useState(null);
  const [modelParamsByKey, setModelParamsByKey] = useState({});
  const [busy, setBusy] = useState(false);
  const [regeneratingShotId, setRegeneratingShotId] = useState(null);
  const [activeShotId, setActiveShotId] = useState(null);
  const [modifyVideoPrompt, setModifyVideoPrompt] = useState('');
  const [showVaultPicker, setShowVaultPicker] = useState(false);
  const [pickerTarget, setPickerTarget] = useState(null);
  const [showAssetsShop, setShowAssetsShop] = useState(false);
  const [showAIPilotImages, setShowAIPilotImages] = useState(false);
  const [pilotActionPrompts, setPilotActionPrompts] = useState([]);
  const [showSaveVault, setShowSaveVault] = useState(false);
  const [vaultVideoUrl, setVaultVideoUrl] = useState(null);
  const [vaultSaveSource, setVaultSaveSource] = useState('shot');
  const [savingEditToVault, setSavingEditToVault] = useState(false);
  const [userEmail, setUserEmail] = useState(user?.email || null);
  const [showMyScenes, setShowMyScenes] = useState(false);
  const [showMyProjects, setShowMyProjects] = useState(false);
  const [shootProjects, setShootProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState('all');
  const [sceneProjectId, setSceneProjectId] = useState(null);
  const [newProjectName, setNewProjectName] = useState('');
  const [projectsBusy, setProjectsBusy] = useState(false);
  const [savedScenes, setSavedScenes] = useState([]);
  const [loadingScenes, setLoadingScenes] = useState(false);
  const [deletingSceneId, setDeletingSceneId] = useState(null);
  const [promptEdits, setPromptEdits] = useState({});
  const [selectedScenePassage, setSelectedScenePassage] = useState(null);
  const [quickAddCharacterId, setQuickAddCharacterId] = useState('');
  const [quickAddText, setQuickAddText] = useState('');
  const [editClips, setEditClips] = useState([]);
  const [selectedEditClipId, setSelectedEditClipId] = useState(null);
  const [editRatio, setEditRatio] = useState('16:9');
  const [editMusic, setEditMusic] = useState({ url: '', name: '', volume: 0.55, start: 0, trim_start: 0, trim_end: 0, duration: 0, loop: false, fade_in: 0, fade_out: 0 });
  const [editPlayhead, setEditPlayhead] = useState(0);
  const [editTimelineZoom, setEditTimelineZoom] = useState(1);
  const [editTimelineViewportWidth, setEditTimelineViewportWidth] = useState(0);
  const [editPlaying, setEditPlaying] = useState(false);
  const [editUndoStack, setEditUndoStack] = useState([]);
  const [exportingEdit, setExportingEdit] = useState(false);
  const editTimelineEngineRef = useRef(null);
  const editTimelineViewportRef = useRef(null);

  useEffect(() => {
    if (user?.email) {
      setUserEmail(user.email);
      return;
    }
    supabase.auth.getUser().then(({ data }) => setUserEmail(data.user?.email || null)).catch(() => {});
  }, [user?.email]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!auth?.user?.id) return;
        // Only selectable production actions and blocking instructions, never unrelated AI Pilot content.
        const all = await getAIPilotComponentLibrary({ userId: auth.user.id });
        if (active) setPilotActionPrompts(all.filter((item) =>
          (item.component_type === 'action_prompt' || item.component_type === 'blocking_prompt') &&
          (!item.personal || item.source_kind !== 'member_extension' || item.data)
        ));
      } catch (error) {
        // The standard action presets remain available even if the member library cannot load.
        if (active) setPilotActionPrompts([]);
      }
    };
    void load();
    return () => { active = false; };
  }, [userEmail]);

  const scenePassages = useMemo(() => String(sceneText || '')
    .split(/\n\s*\n/)
    .map((value) => value.trim())
    .filter(Boolean), [sceneText]);

  const normalizeShotCastIds = (shot, castData = cast) => {
    const ids = new Set(Array.isArray(shot?.character_ids) ? shot.character_ids : []);
    const mode = shot?.mode || (shot?.framing === 'Establishing shot' ? 'establishing' : shot?.framing === 'Insert / detail' ? 'insert' : 'standard');
    if (mode === 'standard') {
      (Array.isArray(shot?.lines) ? shot.lines : []).forEach((line) => { if (line.character_id) ids.add(line.character_id); });
      if (!ids.size && Array.isArray(shot?.characters)) {
        const legacyNames = new Set(shot.characters.map((value) => String(value).trim().toLowerCase()));
        castData.filter((member) => legacyNames.has(String(member.name || '').trim().toLowerCase())).forEach((member) => ids.add(member.id));
      }
    }
    return [...ids].filter((id) => castData.some((member) => member.id === id));
  };

  const findCharacterIdBySpeaker = (speaker, castData = cast) => {
    const key = String(speaker || '').trim().toLowerCase();
    const found = castData.find((member, index) => [member.name, `Character ${index + 1}`].filter(Boolean).some((label) => String(label).trim().toLowerCase() === key));
    return found?.id || '';
  };

  const migrateShotPlan = (shots, castData) => (Array.isArray(shots) ? shots : []).map((shot) => {
    if (Array.isArray(shot.lines)) {
      return {
        ...shot,
        mode: shot.mode || (shot.framing === 'Establishing shot' ? 'establishing' : shot.framing === 'Insert / detail' ? 'insert' : 'standard'),
        character_ids: normalizeShotCastIds(shot, castData),
        shot_references: Array.isArray(shot.shot_references) ? shot.shot_references : [],
        shot_video_references: Array.isArray(shot.shot_video_references) ? shot.shot_video_references : [],
        transition_reference_id: shot.transition_reference_id || '',
        transition_instruction: shot.transition_instruction || '',
      };
    }
    const legacyDialogue = String(shot.dialogue || '').trim();
    const legacyAction = String(shot.action || '').trim();
    const match = legacyDialogue.match(/^([^:\n]{1,80}):\s*(.+)$/s);
    const characterId = match ? findCharacterIdBySpeaker(match[1], castData) : normalizeShotCastIds(shot, castData)[0] || '';
    const legacyMode = shot.framing === 'Establishing shot' ? 'establishing' : shot.framing === 'Insert / detail' ? 'insert' : 'standard';
    return {
      ...shot,
      mode: legacyMode,
      character_ids: normalizeShotCastIds(shot, castData),
      lines: legacyMode === 'standard' && (legacyDialogue || legacyAction) ? [{
        id: crypto.randomUUID(),
        character_id: characterId,
        dialogue: match ? match[2].trim() : legacyDialogue,
        emotion: '',
        action: legacyAction,
      }] : [],
      shot_references: [],
      shot_video_references: [],
      transition_reference_id: '',
      transition_instruction: '',
      description: legacyMode !== 'standard' ? (legacyAction || legacyDialogue) : '',
    };
  });

  const loadShootProjects = async () => {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!auth?.user?.id) throw new Error('Sign in to access Shoot projects.');
    const { data, error } = await supabase.from('shoot_project')
      .select('id,name,created_at').eq('user_id', auth.user.id).order('created_at', { ascending: true });
    if (error) throw error;
    setShootProjects(data || []);
    return data || [];
  };

  useEffect(() => {
    loadShootProjects().catch((error) => toast.error(error.message || t("shoot.message.projects_load","Shoot projects could not load.")));
  }, []);

  const createShootProject = async () => {
    const name = newProjectName.trim();
    if (!name) return toast.error(t("shoot.message.project_name","Enter a project name."));
    setProjectsBusy(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const userId = auth?.user?.id;
      if (!userId) throw new Error('Sign in to create a Shoot project.');
      const { data, error } = await supabase.from('shoot_project')
        .insert({ user_id: userId, name }).select('id,name,created_at').single();
      if (error) throw error;
      setShootProjects((items) => [...items, data]);
      setSelectedProjectId(data.id);
      setNewProjectName('');
      toast.success(t("shoot.message.project_created","Shoot project created."));
    } catch (error) { toast.error(error.message || t("shoot.message.project_create_failed","Project could not be created.")); }
    finally { setProjectsBusy(false); }
  };

  const renameShootProject = async (project) => {
    const name = window.prompt(t("shoot.message.project_rename_prompt","Rename Shoot project:"), project.name)?.trim();
    if (!name || name === project.name) return;
    setProjectsBusy(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth?.user?.id) throw new Error('Sign in to rename a project.');
      const { data, error } = await supabase.from('shoot_project')
        .update({ name, updated_at: new Date().toISOString() })
        .eq('id', project.id).eq('user_id', auth.user.id).select('id,name,created_at').single();
      if (error) throw error;
      setShootProjects((items) => items.map((item) => item.id === data.id ? data : item));
      toast.success(t("shoot.message.project_renamed","Project renamed."));
    } catch (error) { toast.error(error.message || t("shoot.message.project_rename_failed","Project could not be renamed.")); }
    finally { setProjectsBusy(false); }
  };

  const moveSceneToProject = async (scene, projectId) => {
    setProjectsBusy(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth?.user?.id) throw new Error('Sign in to move a scene.');
      const nextId = projectId || null;
      const { data, error } = await supabase.from('shoot_scene')
        .update({ project_id: nextId, updated_at: new Date().toISOString() })
        .eq('id', scene.id).eq('user_id', auth.user.id).select('id,project_id').single();
      if (error) throw error;
      setSavedScenes((items) => items.map((item) => item.id === data.id ? { ...item, project_id: data.project_id } : item));
      if (sceneId === data.id) setSceneProjectId(data.project_id);
      toast.success(t("shoot.message.scene_moved","Scene moved to project."));
    } catch (error) { toast.error(error.message || t("shoot.message.scene_move_failed","Scene could not be moved.")); }
    finally { setProjectsBusy(false); }
  };

  const loadMyScenes = async () => {
    setLoadingScenes(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const ownerId = authData.user?.id;
      if (!ownerId) throw new Error('You must be signed in to open My Scenes.');
      const { data, error } = await supabase.from('shoot_scene').select('*').eq('user_id', ownerId).order('updated_at', { ascending: false });
      if (error) throw error;
      setSavedScenes(data || []);
    } catch (error) {
      toast.error(error?.message || t("shoot.message.scene_load_failed","My Scenes could not load."));
    } finally {
      setLoadingScenes(false);
    }
  };

  const openMyScenes = async () => {
    const nextOpen = !showMyScenes;
    setShowMyScenes(nextOpen);
    if (nextOpen) await loadMyScenes();
  };

  const deleteScene = async (scene) => {
    if (!window.confirm(t('shoot.message.delete_scene','Delete "{title}" from My Scenes? This cannot be undone.').replace('{title}',scene.title || t('shoot.untitled','Untitled scene')))) return;
    setDeletingSceneId(scene.id);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const ownerId = authData.user?.id;
      if (!ownerId) throw new Error('You must be signed in to delete a scene.');
      const { data, error } = await supabase.from('shoot_scene')
        .delete().eq('id', scene.id).eq('user_id', ownerId).select('id');
      if (error) throw error;
      if (!data?.some((row) => row.id === scene.id)) throw new Error('Scene not found or delete not permitted.');
      setSavedScenes((current) => current.filter((item) => item.id !== scene.id));
      if (sceneId === scene.id) {
        setSceneId(null);
        setSceneProjectId(null);
        setTitle('Untitled scene');
        setCast([newCastMember(0), newCastMember(1)]);
        setSetReference({ name: '', url: '', description: '' });
        setSceneText('');
        setAspectRatio('16:9');
        setShotPlan([]);
        setApproved(false);
        setActiveShotId(null);
        setPromptEdits({});
        setSelectedScenePassage(null);
        setEditClips([]);
        setSelectedEditClipId(null);
        setEditMusic({ url: '', name: '', volume: 0.55, start: 0, trim_start: 0, trim_end: 0, duration: 0, loop: false, fade_in: 0, fade_out: 0 });
        setEditPlayhead(0);
        setEditTimelineZoom(1);
        setEditPlaying(false);
        setEditUndoStack([]);
        setEditRatio('16:9');
        setStep('setup');
      }
      toast.success(t("shoot.message.scene_deleted","Scene deleted."));
    } catch (error) {
      toast.error(error?.message || t("shoot.message.scene_delete_failed","Scene could not be deleted."));
    } finally {
      setDeletingSceneId(null);
    }
  };

  const restoreScene = (scene) => {
    const restoredCast = Array.isArray(scene.cast_data) ? scene.cast_data : [];
    const restoredShots = migrateShotPlan(scene?.shot_plan, restoredCast);
    const restoredStatus = scene?.status || 'setup';
    const canShoot = ['approved', 'shooting', 'complete', 'completed'].includes(restoredStatus);
    setSceneId(scene.id);
    setSceneProjectId(scene.project_id || null);
    setSelectedProjectId(scene.project_id || 'unassigned');
    setTitle(scene.title || 'Untitled scene');
    setAspectRatio(scene.aspect_ratio || '16:9');
    setCast(restoredCast);
    setSetReference(scene.set_reference || { name: '', url: '', description: '' });
    setSceneText(scene.scene_text || '');
    setShotPlan(restoredShots);
    setApproved(canShoot);
    setActiveShotId(restoredShots[0]?.id || null);
    setPromptEdits({});
    setSelectedScenePassage(null);
    setEditClips([]);
    setSelectedEditClipId(null);
    setEditPlayhead(0);
    setStep(restoredStatus === 'planned' ? 'plan' : (canShoot ? 'shoot' : 'setup'));
    setShowMyScenes(false);
    toast.success(t("shoot.message.scene_restored","Scene restored"));
  };

  const activeShot = shotPlan.find((shot) => shot.id === activeShotId) || shotPlan[0] || null;
  const shotCast = (shot) => normalizeShotCastIds(shot).map((id) => cast.find((member) => member.id === id)).filter(Boolean);
  const shotMode = (shot) => shot?.mode || 'standard';
  const quoteService = 'generateVideo:video';
  const modelDiscoveryInput = useMemo(() => ({
    duration: Number(activeShot?.duration || 5),
    aspect_ratio: aspectRatio,
    prompt: activeShot ? `${activeShot.framing || 'Medium shot'}. ${activeShot.description || ''} ${shotDialogueText(activeShot)}`.trim() : '',
    reference_images: activeShot ? [setReference.url, ...shotCast(activeShot).map((member) => member.reference_url), ...(activeShot.shot_references || []).map((ref) => ref.url)].filter(Boolean) : [setReference.url].filter(Boolean),
  }), [activeShot, aspectRatio, cast, setReference.url]);
  const { options: modelOptions, loading: modelsLoading } = useAiModelOptions({ service: quoteService, kind: 'video', input: modelDiscoveryInput });
  const effectiveModel = selectedModel || modelOptions.find((item) => item.recommended)?.model_key || modelOptions[0]?.model_key || null;
  const effectiveModelOption = modelOptions.find((item) => item.model_key === effectiveModel) || null;
  const modelParams = effectiveModel ? (modelParamsByKey[effectiveModel] || {}) : {};
  const durationBinding = getMappedModelField(effectiveModelOption, 'duration');
  const durationField = durationBinding?.schema || {};
  const modelDurationMin = Number.isFinite(Number(durationField.minimum)) ? Number(durationField.minimum) : 3;
  const modelDurationMax = Number.isFinite(Number(durationField.maximum)) ? Number(durationField.maximum) : 15;
  const normalizeVideoDuration = (value) => Math.max(modelDurationMin, Math.min(modelDurationMax, Number(value) || modelDurationMin));
  const aspectBinding = getMappedModelField(effectiveModelOption, 'aspect_ratio');
  const modelAspectRatios = Array.isArray(aspectBinding?.schema?.enum) && aspectBinding.schema.enum.length ? aspectBinding.schema.enum.map(String) : RATIOS.map((ratio) => ratio.id);
  const referenceBinding = getMappedModelField(effectiveModelOption, 'reference_images');
  // Kling 4.0 allows 10 image inputs in total. Its schema omits maxItems,
  // so do not apply the generic seven-image fallback to this model.
  const modelReferenceMax = Number.isFinite(Number(referenceBinding?.schema?.maxItems))
    ? (effectiveModel === 'kwaivgi/kling-v4.0' ? Math.min(10, Number(referenceBinding.schema.maxItems)) : Number(referenceBinding.schema.maxItems))
    : (effectiveModel === 'kwaivgi/kling-v4.0' ? 10 : 7);
  const resolutionBinding = getMappedModelField(effectiveModelOption, 'resolution');
  const resolutionOptions = Array.isArray(resolutionBinding?.schema?.enum) ? resolutionBinding.schema.enum.map(String) : [];
  const resolutionValue = resolutionBinding ? (modelParams[resolutionBinding.name] ?? resolutionBinding.schema?.default ?? resolutionOptions[0] ?? '') : '';
  const audioBinding = getMappedModelField(effectiveModelOption, 'generate_audio');
  const audioValue = audioBinding ? Boolean(modelParams[audioBinding.name] ?? audioBinding.schema?.default ?? false) : false;
  const referenceVideoBinding = getMappedModelField(effectiveModelOption, 'reference_videos');
  const referenceVideoMax = Number.isFinite(Number(referenceVideoBinding?.schema?.maxItems)) ? Number(referenceVideoBinding.schema.maxItems) : 5;
  const activeVideoReferenceUrls = (Array.isArray(activeShot?.shot_video_references) ? activeShot.shot_video_references : []).map((ref) => ref?.url).filter(Boolean).slice(0, referenceVideoMax);
  const systemModelInput = useMemo(() => ({
    duration: normalizeVideoDuration(activeShot?.duration || 5),
    aspect_ratio: aspectRatio,
    prompt: modelDiscoveryInput.prompt,
    reference_images: modelDiscoveryInput.reference_images.slice(0, modelReferenceMax),
  }), [activeShot?.duration, aspectRatio, modelDiscoveryInput.prompt, modelDiscoveryInput.reference_images, modelDurationMin, modelDurationMax, modelReferenceMax]);
  const pricingModelParams = useMemo(() => {
    const next = { ...modelParams };
    if (resolutionBinding && resolutionValue) next[resolutionBinding.name] = resolutionValue;
    if (audioBinding) next[audioBinding.name] = audioValue;
    if (referenceVideoBinding) next[referenceVideoBinding.name] = activeVideoReferenceUrls;
    return next;
  }, [modelParams, resolutionBinding?.name, resolutionValue, audioBinding?.name, audioValue, referenceVideoBinding?.name, activeVideoReferenceUrls.join('|')]);
  const pricingInput = useMemo(() => buildModelToolInput(effectiveModelOption, pricingModelParams, systemModelInput), [effectiveModelOption, pricingModelParams, systemModelInput]);
  const { quote: priceQuote } = useAiPriceQuote({ service: quoteService, kind: 'video', input: pricingInput, modelKey: effectiveModel });

  const updateCast = (id, patch) => setCast((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  const updateShot = (id, patch) => setShotPlan((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  const updateBeat = (shotId, beatId, patch) => setShotPlan((items) => items.map((shot) => shot.id === shotId ? { ...shot, lines: (shot.lines || []).map((line) => line.id === beatId ? { ...line, ...patch } : line) } : shot));
  const updateModelParam = (name, value) => { if (!effectiveModel) return; setModelParamsByKey((current) => { const next = { ...(current[effectiveModel] || {}) }; if (value === undefined || value === null || value === '') delete next[name]; else next[name] = value; return { ...current, [effectiveModel]: next }; }); };

  const setShotMode = (shot, mode) => {
    const patch = { mode };
    if (mode === 'establishing') { patch.framing = 'Establishing shot'; patch.character_ids = []; }
    if (mode === 'insert') { patch.framing = 'Insert / detail'; patch.character_ids = []; }
    if (mode === 'standard' && !STANDARD_SHOT_TYPES.includes(shot.framing)) patch.framing = 'Medium shot';
    updateShot(shot.id, patch);
  };

  const characterIdsForPassage = (passage) => {
    const clean = cleanScenePassage(passage).toLowerCase();
    return cast.filter((member, index) => [member.name, `Character ${index + 1}`].filter(Boolean).some((label) => clean.includes(String(label).toLowerCase()))).map((member) => member.id);
  };

  const addShot = async () => {
    if (selectedScenePassage === null || !scenePassages[selectedScenePassage]) {
      toast.error(t("shoot.message.passage_needed","Select a Scene passage first."));
      return;
    }
    const source = cleanScenePassage(scenePassages[selectedScenePassage]);
    const match = source.match(/^([^:\n]{1,80}):\s*(.+)$/s);
    const detectedIds = characterIdsForPassage(source);
    const speakerId = match ? findCharacterIdBySpeaker(match[1]) : detectedIds[0] || '';
    const shot = {
      ...newShot(shotPlan.length),
      character_ids: detectedIds,
      lines: [{ ...newBeat(speakerId), dialogue: match ? match[2].trim() : '', action: match ? '' : source }],
      duration: match ? fittedDuration(match[2]) : 5,
    };
    const nextShots = [...shotPlan, shot];
    setShotPlan(nextShots);
    setActiveShotId(shot.id);
    setApproved(false);
    setStep('plan');
    try {
      await saveScene({ shot_plan: nextShots, status: 'planned' });
      toast.success(`${shot.label} ${t('shoot.message.shot_added','added')}`);
    } catch (error) {
      toast.error(error.message || t("shoot.message.shot_save_failed","Shot could not be saved."));
    }
  };

  const startManualCuts = async () => {
    setShotPlan([]);
    setActiveShotId(null);
    setApproved(false);
    setPromptEdits({});
    setSelectedScenePassage(null);
    setEditClips([]);
    setSelectedEditClipId(null);
    setEditPlayhead(0);
    setStep('plan');
    try {
      await saveScene({ shot_plan: [], status: 'planned' });
      toast.success(t("shoot.message.plan_cleared","Old shot plan removed. Select a Scene passage to create your first shot."));
    } catch (error) {
      toast.error(error.message);
    }
  };

  const toggleShotCharacter = async (shot, memberId) => {
    const current = normalizeShotCastIds(shot);
    const exists = current.includes(memberId);
    const nextCharacterIds = exists ? current.filter((id) => id !== memberId) : [...current, memberId];
    const previousShots = shotPlan;
    const nextShots = shotPlan.map((item) => item.id === shot.id ? { ...item, character_ids: nextCharacterIds } : item);
    setShotPlan(nextShots);
    if (!sceneId) return;
    const { error } = await supabase.from('shoot_scene').update({ shot_plan: nextShots, updated_at: new Date().toISOString() }).eq('id', sceneId);
    if (error) {
      setShotPlan(previousShots);
      toast.error(error.message || t("shoot.message.cast_update_failed","Could not update shot cast."));
    }
  };

  const uploadImage = async (file, target) => {
    if (!file) return;
    const { data: authData } = await supabase.auth.getUser();
    const owner = authData.user?.id || 'public';
    const extension = file.name?.split('.').pop() || 'jpg';
    const path = `${owner}/shoot/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from('media').upload(path, file, { cacheControl: '3600', upsert: false });
    if (error) throw error;
    const { data } = supabase.storage.from('media').getPublicUrl(path);
    applyPickedImage(data.publicUrl, file.name, target);
  };

  const uploadVideoReference = async (file, target) => {
    if (!file) return;
    const { data: authData } = await supabase.auth.getUser();
    const owner = authData.user?.id || 'public';
    const extension = file.name?.split('.').pop() || 'mp4';
    const folder = target?.type === 'shot-video-replacement' ? 'replacements' : 'video-references';
    const path = `${owner}/shoot/${folder}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from('media').upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type || undefined });
    if (error) throw error;
    const { data } = supabase.storage.from('media').getPublicUrl(path);
    await applyPickedVideoReference(data.publicUrl, file.name, target);
  };

  const applyPickedImage = (url, name, target = pickerTarget, characterData = null) => {
    if (!url || !target) return;
    if (target.type === 'cast') updateCast(target.id, { reference_url: url, ...(characterData ? { name: characterData.name || name || '', voice_or_sound: characterData.voice_or_sound || '', manner: characterData.manner || '', description: characterData.description || '' } : {}) });
    if (target.type === 'set') setSetReference((value) => ({ ...value, url, name: value.name || name || 'Set' }));
    if (target.type === 'shot-reference') {
      setShotPlan((items) => items.map((shot) => {
        if (shot.id !== target.shotId) return shot;
        const currentRefs = Array.isArray(shot.shot_references) ? shot.shot_references : [];
        const baseReferenceCount = (setReference.url ? 1 : 0) + shotCast(shot).filter((member) => member.reference_url).length;
        if (baseReferenceCount + currentRefs.length >= modelReferenceMax) return shot;
        return { ...shot, shot_references: [...currentRefs, { id: crypto.randomUUID(), name: name || `Shot reference ${currentRefs.length + 1}`, url }] };
      }));
    }
    if (target.type === 'music') setEditMusic((value) => ({ ...value, url, name: name || 'Vault music', start: 0, trim_start: 0, trim_end: 0, duration: 0, loop: false, fade_in: 0, fade_out: 0 }));
    setShowVaultPicker(false);
    setShowAssetsShop(false);
    setShowAIPilotImages(false);
    setPickerTarget(null);
  };

  const replaceShotResult = async (shotId, url) => {
    if (!shotId || !url) return;
    const nextShots = shotPlan.map((shot) => shot.id === shotId ? { ...shot, result_url: url } : shot);
    setShotPlan(nextShots);
    setEditClips([]);
    setSelectedEditClipId(null);
    setEditPlayhead(0);
    const currentScene = sceneId || (await saveScene({ shot_plan: nextShots, status: 'shooting' })).id;
    const { error } = await supabase.from('shoot_scene').update({ shot_plan: nextShots, status: 'shooting', updated_at: new Date().toISOString() }).eq('id', currentScene);
    if (error) throw error;
    toast.success(t("shoot.message.shot_replaced","Shot video replaced"));
  };

  const applyPickedVideoReference = async (url, name, target = pickerTarget) => {
    if (!url || !target) return;
    if (target.type === 'shot-video-replacement') {
      try {
        await replaceShotResult(target.shotId, url);
        setShowVaultPicker(false);
        setPickerTarget(null);
      } catch (error) {
        toast.error(error?.message || t("shoot.message.shot_replace_failed","Shot video could not be replaced."));
      }
      return;
    }
    if (target.type !== 'shot-video-reference') return;
    setShotPlan((items) => items.map((shot) => {
      if (shot.id !== target.shotId) return shot;
      const currentRefs = Array.isArray(shot.shot_video_references) ? shot.shot_video_references : [];
      if (!referenceVideoBinding || currentRefs.length >= referenceVideoMax) return shot;
      return { ...shot, shot_video_references: [...currentRefs, { id: crypto.randomUUID(), name: name || `Video reference ${currentRefs.length + 1}`, url }] };
    }));
    setShowVaultPicker(false);
    setPickerTarget(null);
  };

  const buildScenePayload = (overrides = {}) => ({
    title: title.trim() || 'Untitled scene',
    aspect_ratio: aspectRatio,
    cast_data: cast,
    set_reference: setReference.url ? setReference : null,
    project_id: sceneId ? sceneProjectId : (selectedProjectId !== 'all' && selectedProjectId !== 'unassigned' ? selectedProjectId : null),
    scene_text: sceneText,
    shot_plan: shotPlan,
    status: approved ? 'approved' : (shotPlan.length ? 'planned' : 'setup'),
    updated_at: new Date().toISOString(),
    ...overrides,
  });

  const saveScene = async (overrides = {}) => {
    const payload = buildScenePayload(overrides);
    const query = sceneId ? supabase.from('shoot_scene').update(payload).eq('id', sceneId).select('*').single() : supabase.from('shoot_scene').insert(payload).select('*').single();
    const { data, error } = await query;
    if (error) throw error;
    setSceneId(data.id);
    setSceneProjectId(data.project_id || null);
    return data;
  };

  const startNewScene = async () => {
    const hasCurrentScene = Boolean(sceneId || title.trim() !== 'Untitled scene' || sceneText.trim() || shotPlan.length || setReference.url || cast.some((member) => member.reference_url || member.voice_or_sound || member.manner || member.description));
    if (hasCurrentScene) {
      const completed = shotPlan.length > 0 && shotPlan.every((shot) => shot.result_url);
      try {
        await saveScene({ status: completed ? 'complete' : (approved ? 'approved' : (shotPlan.length ? 'planned' : 'setup')) });
      } catch (error) {
        toast.error(error.message || t("shoot.message.scene_save_failed","Current scene could not be saved."));
        return;
      }
    }
    setSceneId(null);
    setSceneProjectId(null);
    setTitle('Untitled scene');
    setCast([newCastMember(0), newCastMember(1)]);
    setSetReference({ name: '', url: '', description: '' });
    setSceneText('');
    setAspectRatio('16:9');
    setShotPlan([]);
    setApproved(false);
    setActiveShotId(null);
    setPromptEdits({});
    setSelectedScenePassage(null);
    setEditClips([]);
    setSelectedEditClipId(null);
    setEditMusic({ url: '', name: '', volume: 0.55, start: 0, trim_start: 0, trim_end: 0, duration: 0, loop: false, fade_in: 0, fade_out: 0 });
    setEditPlayhead(0);
    setEditTimelineZoom(1);
    setEditPlaying(false);
    setEditUndoStack([]);
    setEditRatio('16:9');
    setShowMyScenes(false);
    setStep('setup');
    toast.success(hasCurrentScene ? t("shoot.message.new_scene_saved","Scene saved. New scene ready.") : t("shoot.message.new_scene_ready","New scene ready."));
  };

  const shotReferences = (shot) => {
    const refs = [];
    if (setReference.url) refs.push({ role: 'SET REFERENCE', url: setReference.url, member: null, shotReference: null });
    shotCast(shot).filter((member) => member.reference_url).forEach((member, index) => refs.push({ role: `CHARACTER ${index + 1} REFERENCE`, url: member.reference_url, member, shotReference: null }));
    (Array.isArray(shot.shot_references) ? shot.shot_references : []).filter((ref) => ref.url).forEach((shotReference) => refs.push({ role: 'SHOT VISUAL REFERENCE', url: shotReference.url, member: null, shotReference }));
    return refs;
  };

  const shotReferenceUrls = (shot) => shotReferences(shot).map((ref) => ref.url);

  const buildShotPrompt = (shot) => {
    const refs = shotReferences(shot);
    const characterRefs = refs.filter((ref) => ref.member);
    const roleById = new Map(characterRefs.map((ref) => [ref.member.id, ref.role.replace(' REFERENCE', '')]));
    const imageNumberByShotReferenceId = new Map(refs.map((ref, index) => [ref.shotReference?.id, index + 1]).filter(([id]) => id));
    const referenceRules = refs.map((ref, index) => {
      if (ref.shotReference) return `SHOT VISUAL REFERENCE = ${effectiveModel === 'kwaivgi/kling-v4.0' ? `@image_${index + 1}` : `Image ${index + 1}`}. Use the specified image exactly when the shot calls for it. Do not redesign or replace its visible content.`;
      if (!ref.member) return `${ref.role} = ${effectiveModel === 'kwaivgi/kling-v4.0' ? `@image_${index + 1}` : `Image ${index + 1}`}. Use this exact set as the physical location master. Do not redesign, reinterpret, move, remove, resize, recolor or substitute architecture, furniture, props, materials or lighting fixtures.`;
      const member = ref.member;
      const voice = member.voice_or_sound ? ` BASE VOICE / SOUND: ${member.voice_or_sound}.` : '';
      const manner = member.manner ? ` BASE PERFORMANCE: ${member.manner}.` : '';
      const notes = member.description ? ` CHARACTER NOTES: ${member.description}.` : '';
      return `${ref.role} = ${effectiveModel === 'kwaivgi/kling-v4.0' ? `@image_${index + 1}` : `Image ${index + 1}`}. IDENTITY: "${member.name || 'Unnamed character'}". This exact picture is assigned ONLY to this named character. Match its face, body, hairstyle, wardrobe and accessories; never swap it with another actor or infer identity from image filenames. The image is authoritative.${voice}${manner}${notes}`;
    }).join(' ');
    const framingRule = `FRAMING LOCK: ${shot.framing} is mandatory. Do not substitute a different shot size, angle or composition.`;
    let contentRule = '';
    if (shotMode(shot) === 'standard') {
      const beats = (shot.lines || []).map((line, index) => {
        const role = roleById.get(line.character_id) || 'UNASSIGNED CHARACTER';
        const dialogue = line.dialogue ? ` DIALOGUE: ${line.dialogue}.` : '';
        const emotion = line.emotion ? ` DELIVERY / EMOTION: ${line.emotion}. Apply this only to this beat while preserving the base voice identity.` : '';
        const action = line.action ? ` ACTION: ${line.action}.` : '';
        return `BEAT ${index + 1}: ${role}.${dialogue}${emotion}${action}`;
      }).join(' ');
      contentRule = `${beats} Execute beats in listed order. Only a character assigned dialogue moves their mouth during that beat; other visible characters remain silent and may react.`;
    } else {
      const label = shotMode(shot) === 'establishing' ? 'ESTABLISHING DESCRIPTION' : 'INSERT DESCRIPTION';
      contentRule = `${label}: ${shot.description || 'No description specified.'}`;
    }
    const transitionImageNumber = imageNumberByShotReferenceId.get(shot.transition_reference_id);
    const transitionImageTag = transitionImageNumber ? (effectiveModel === 'kwaivgi/kling-v4.0' ? `@image_${transitionImageNumber}` : `Image ${transitionImageNumber}`) : '';
    const transitionRule = transitionImageTag && String(shot.transition_instruction || '').trim() ? ` TRANSITION: After the listed shot action/beats, ${String(shot.transition_instruction).trim()} to ${transitionImageTag}. ${transitionImageTag} becomes the specified visual target; do not substitute another image.` : '';
    return `${referenceRules} ${framingRule} ${contentRule}${transitionRule} ${shot.camera ? `CAMERA NOTES: ${shot.camera}.` : ''} ${shot.sound ? `SOUND / AMBIENCE: ${shot.sound}.` : ''} Preserve exact reference identities, exact set continuity, wardrobe, eyelines and screen direction. Duration ${shot.duration} seconds.`;
  };

  const finalPromptForShot = (shot) => promptEdits[shot.id] ?? buildShotPrompt(shot);

  const invokeGenerateVideo = async (body, headers = undefined) => {
    const { data, error } = await supabase.functions.invoke('generateVideo', { body, ...(headers ? { headers } : {}) });
    if (error) {
      let message = error.message || t("shoot.message.shot_generation_failed","Shot generation failed");
      try {
        if (error.context && typeof error.context.json === 'function' && !error.context.bodyUsed) {
          const details = await error.context.json();
          message = details?.error || details?.message || message;
        }
      } catch {}
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);
    return data;
  };

  const generateShot = async (shot) => {
    if (!sceneId) {
      try { await saveScene({ status: 'approved' }); } catch (error) { return toast.error(error.message); }
    }
    const selectedCast = shotCast(shot);
    if (shot.framing === 'Over-the-shoulder' && selectedCast.length < 2) return toast.error(t("shoot.message.ots_two","Over-the-shoulder requires two selected characters."));
    if (selectedCast.some((member) => !member.reference_url)) return toast.error(t("shoot.message.missing_character_ref","Every selected character needs a reference image."));
    if (!setReference.url) return toast.error(t("shoot.message.missing_set_ref","Add a set reference before generating this shot."));
    const requiredRefs = shotReferences(shot);
    if (requiredRefs.length > modelReferenceMax) return toast.error(t('shoot.message.ref_limit','This shot has {count} visual references, but the selected video model supports {max}. Reduce references or select a model with a higher limit. No identity reference will be discarded.').replace('{count}',requiredRefs.length).replace('{max}',modelReferenceMax));
    if (new Set(requiredRefs.map((ref) => ref.url)).size !== requiredRefs.length) return toast.error(t("shoot.message.duplicated_refs","The same image is assigned to multiple roles in this shot. Select distinct reference images so character identities are unambiguous."));
    if (shotMode(shot) === 'standard') {
      const incompleteBeat = (shot.lines || []).find((line) => (line.dialogue || line.action) && !line.character_id);
      if (incompleteBeat) return toast.error(t("shoot.message.missing_dialogue_character","Every active dialogue/action line must be assigned to a character."));
    }
    if (shot.transition_reference_id && !shotReferences(shot).some((ref) => ref.shotReference?.id === shot.transition_reference_id)) return toast.error(t("shoot.message.transition_missing","The selected transition reference is no longer available."));
    const finalPrompt = finalPromptForShot(shot).trim();
    if (!finalPrompt) return toast.error(t("shoot.message.final_prompt_empty","Final prompt cannot be empty."));
    const speechSeconds = estimatedSpeechSeconds(shotDialogueText(shot));
    if (speechSeconds > Number(shot.duration || 0)) return toast.error(t('shoot.message.dialogue_too_long','Dialogue needs about {needed}s but this shot is {duration}s. Increase duration or shorten the dialogue.').replace('{needed}',Math.ceil(speechSeconds)).replace('{duration}',shot.duration));
    setBusy(true);
    setRegeneratingShotId(shot.result_url ? shot.id : null);
    setActiveShotId(shot.id);
    try {
      const refs = shotReferenceUrls(shot);
      const shotVideoUrls = (Array.isArray(shot.shot_video_references) ? shot.shot_video_references : []).map((ref) => ref?.url).filter(Boolean).slice(0, referenceVideoMax);
      const generationModelParams = { ...modelParams };
      if (resolutionBinding && resolutionValue) generationModelParams[resolutionBinding.name] = resolutionValue;
      if (audioBinding) generationModelParams[audioBinding.name] = audioValue;
      if (referenceVideoBinding) generationModelParams[referenceVideoBinding.name] = shotVideoUrls;
      const effectiveInput = buildModelToolInput(effectiveModelOption, generationModelParams, {
        duration: normalizeVideoDuration(shot.duration),
        aspect_ratio: aspectRatio,
        prompt: finalPrompt,
        reference_images: refs,
      });
      const startData = await invokeGenerateVideo({
        async_mode: true,
        prompt: finalPrompt,
        reference_image_urls: refs,
        duration: normalizeVideoDuration(shot.duration),
        aspect_ratio: aspectRatio,
        engine: 'video',
        model_key: effectiveModel || undefined,
        model_input: effectiveInput,
      }, { 'x-idempotency-key': crypto.randomUUID() });

      if (!startData?.prediction_id) throw new Error('Video job did not start.');

      let statusData = startData;
      while (statusData?.status !== 'succeeded') {
        await sleep(5000);
        statusData = await invokeGenerateVideo({
          action: 'status',
          prediction_id: startData.prediction_id,
          credit_charge: startData.credit_charge,
          lineage_inputs: startData.lineage_inputs,
        });
        if (['failed', 'canceled', 'aborted'].includes(statusData?.status)) {
          throw new Error(statusData?.error || `Video generation ${statusData.status}`);
        }
      }

      const url = statusData?.file_url;
      if (!url) throw new Error('No video returned.');
      const nextShots = shotPlan.map((item) => item.id === shot.id ? { ...item, result_url: url } : item);
      setShotPlan(nextShots);
      setEditClips([]);
      setSelectedEditClipId(null);
      setEditPlayhead(0);
      const currentScene = sceneId || (await saveScene({ shot_plan: nextShots, status: 'shooting' })).id;
      const { error: updateError } = await supabase.from('shoot_scene').update({ shot_plan: nextShots, status: 'shooting', updated_at: new Date().toISOString() }).eq('id', currentScene);
      if (updateError) throw updateError;
      toast.success(`${shot.label} ${t('shoot.message.shot_generated','generated')}`);
    } catch (error) {
      toast.error(error?.message || t("shoot.message.shot_generation_failed","Shot generation failed"));
    } finally {
      setRegeneratingShotId(null);
      setBusy(false);
    }
  };

  const modifyActiveShotVideo = async (shot) => {
    if (!shot?.result_url) return toast.error(t("shoot.message.need_shot_first","Generate this shot before modifying it."));
    if (!modifyVideoPrompt.trim()) return toast.error(t("shoot.message.describe_changes","Describe what to change."));
    setBusy(true);
    try {
      const startData = await invokeGenerateVideo({
        async_mode: true,
        engine: 'kling_video_edit',
        video_url: shot.result_url,
        prompt: modifyVideoPrompt.trim(),
      }, { 'x-idempotency-key': crypto.randomUUID() });
      if (!startData?.prediction_id) throw new Error('Video job did not start.');
      let statusData = startData;
      while (statusData?.status !== 'succeeded') {
        await sleep(5000);
        statusData = await invokeGenerateVideo({
          action: 'status',
          prediction_id: startData.prediction_id,
          credit_charge: startData.credit_charge,
          lineage_inputs: startData.lineage_inputs,
        });
        if (['failed', 'canceled', 'aborted'].includes(statusData?.status)) {
          throw new Error(statusData?.error || `Video generation ${statusData.status}`);
        }
      }
      const url = statusData?.file_url;
      if (!url) throw new Error('No video returned.');
      const nextShots = shotPlan.map((item) => item.id === shot.id ? { ...item, result_url: url } : item);
      setShotPlan(nextShots);
      const currentScene = sceneId || (await saveScene({ shot_plan: nextShots, status: 'shooting' })).id;
      const { error: updateError } = await supabase.from('shoot_scene').update({ shot_plan: nextShots, status: 'shooting', updated_at: new Date().toISOString() }).eq('id', currentScene);
      if (updateError) throw updateError;
      setModifyVideoPrompt('');
      toast.success(t("shoot.message.video_modified","Video modified"));
    } catch (error) {
      toast.error(error?.message || t("shoot.message.video_modify_failed","Video modification failed"));
    } finally {
      setBusy(false);
    }
  };

  const approvePlan = async () => {
    if (!shotPlan.length) return toast.error(t("shoot.message.no_shots","Add at least one shot."));
    setApproved(true);
    setStep('shoot');
    try {
      await saveScene({ shot_plan: shotPlan, status: 'approved' });
      toast.success(t("shoot.message.plan_approved","Shot plan approved"));
    } catch (error) {
      toast.error(error.message);
    }
  };

  const allShotDuration = shotPlan.reduce((sum, shot) => sum + Number(shot.duration || 0), 0);
  const completedCount = shotPlan.filter((shot) => shot.result_url).length;

  const buildDefaultEditorClips = () => shotPlan.filter((shot) => shot.result_url).map((shot) => ({ id: crypto.randomUUID(), shot_id: shot.id, label: shot.label, url: shot.result_url, source_duration: null, trim_start: 0, trim_end: 0, expand_trim_to_source_on_load: true, scale: 1, x: 0, y: 0, volume: 1, muted: false }));
  const editClipDuration = (clip) => Math.max(0.05, Number(clip?.trim_end || 0) - Number(clip?.trim_start || 0));
  const editTimelineDuration = editClips.reduce((sum, clip) => sum + editClipDuration(clip), 0);
  const editTimelineTick = editTimelineZoom >= 2 ? 0.5 : 1;
  const editTimelineWidth = Math.max(1, editTimelineViewportWidth || 1) * editTimelineZoom;
  const editTimelinePixelsPerSecond = editTimelineDuration > 0 ? editTimelineWidth / editTimelineDuration : 0;
  const editClipStart = (id) => {
    let total = 0;
    for (const clip of editClips) {
      if (clip.id === id) return total;
      total += editClipDuration(clip);
    }
    return 0;
  };
  const editLocationAt = (time) => {
    const safe = Math.max(0, Math.min(Number(time || 0), Math.max(0, editTimelineDuration)));
    let cursor = 0;
    for (let index = 0; index < editClips.length; index += 1) {
      const clip = editClips[index];
      const duration = editClipDuration(clip);
      const end = cursor + duration;
      if (safe < end || index === editClips.length - 1) return { clip, index, start: cursor, end, local: Math.max(0, Math.min(duration, safe - cursor)) };
      cursor = end;
    }
    return null;
  };

  useEffect(() => {
    if (step !== 'edit') return undefined;
    const node = editTimelineViewportRef.current;
    if (!node) return undefined;
    const updateWidth = () => setEditTimelineViewportWidth(node.clientWidth || 0);
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(node);
    return () => observer.disconnect();
  }, [step]);

  const openEditor = () => {
    if (!shotPlan.some((shot) => shot.result_url)) return toast.error(t("shoot.message.need_generation","Generate at least one shot before editing."));
    const savedTimeline = Array.isArray(shotPlan[0]?.editor_timeline) ? shotPlan[0].editor_timeline.filter((clip) => clip?.url) : [];
    const syncedTimeline = savedTimeline.map((clip) => {
      const sourceShot = shotPlan.find((shot) => shot.id === clip.shot_id);
      return sourceShot?.result_url && sourceShot.result_url !== clip.url
        ? { ...clip, url: sourceShot.result_url, source_duration: null, expand_trim_to_source_on_load: Math.abs(Number(clip.trim_start || 0)) < 0.02 && Math.abs(Number(clip.trim_end || 0) - Number(clip.source_duration || clip.trim_end || 0)) < 0.02 }
        : (clip.source_duration == null ? { ...clip, expand_trim_to_source_on_load: true } : clip);
    });
    const existingShotIds = new Set(syncedTimeline.map((clip) => clip.shot_id).filter(Boolean));
    const missingGeneratedClips = buildDefaultEditorClips().filter((clip) => !existingShotIds.has(clip.shot_id));
    const next = syncedTimeline.length ? [...syncedTimeline, ...missingGeneratedClips] : missingGeneratedClips;
    setEditClips(next);
    setSelectedEditClipId(next[0]?.id || null);
    setEditPlayhead(0);
    setEditTimelineZoom(1);
    setEditPlaying(false);
    setEditUndoStack([]);
    setEditRatio(shotPlan[0]?.editor_ratio || aspectRatio || '16:9');
    setEditMusic({ url: '', name: '', volume: 0.55, start: 0, trim_start: 0, trim_end: 0, duration: 0, loop: false, fade_in: 0, fade_out: 0, ...(shotPlan[0]?.editor_music || {}) });
    setStep('edit');
  };

  const selectedEditClip = editClips.find((clip) => clip.id === selectedEditClipId) || editClips[0] || null;
  const selectedEditClipIndex = selectedEditClip ? editClips.findIndex((clip) => clip.id === selectedEditClip.id) : -1;
  const rememberEdit = () => setEditUndoStack((stack) => [...stack.slice(-49), { clips: editClips.map((clip) => ({ ...clip })), selectedId: selectedEditClipId }]);
  const updateEditClip = (id, patch, remember = true) => { if (remember) rememberEdit(); setEditClips((items) => items.map((clip) => clip.id === id ? { ...clip, ...patch } : clip)); };
  const syncEditClipMediaDuration = (clip, rawDuration) => { const duration = Number(rawDuration); if (!Number.isFinite(duration) || duration <= 0) return; const oldSourceDuration = Number(clip.source_duration || 0); const wasFullLength = Math.abs(Number(clip.trim_start || 0)) < 0.02 && oldSourceDuration > 0 && Math.abs(Number(clip.trim_end || 0) - oldSourceDuration) < 0.02; updateEditClip(clip.id, (clip.expand_trim_to_source_on_load || clip.source_duration == null || wasFullLength) ? { source_duration: duration, trim_end: duration, expand_trim_to_source_on_load: false } : { source_duration: duration, trim_end: Math.min(Number(clip.trim_end || duration), duration) }, false); };
  const undoEdit = () => setEditUndoStack((stack) => {
    if (!stack.length) return stack;
    const previous = stack[stack.length - 1];
    setEditClips(previous.clips);
    setSelectedEditClipId(previous.selectedId || previous.clips[0]?.id || null);
    setEditPlayhead((value) => Math.min(value, previous.clips.reduce((sum, clip) => sum + editClipDuration(clip), 0)));
    return stack.slice(0, -1);
  });

  useEffect(() => {
    if (step !== 'edit') return undefined;
    const handleUndoKey = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== 'z') return;
      const target = event.target;
      if (target?.matches?.('input, textarea, select') || target?.isContentEditable) return;
      event.preventDefault();
      undoEdit();
    };
    window.addEventListener('keydown', handleUndoKey);
    return () => window.removeEventListener('keydown', handleUndoKey);
  }, [step, editUndoStack, editClips, selectedEditClipId]);

  const persistEditorTimeline = async (clips, music = editMusic, ratio = editRatio) => {
    if (!shotPlan.length) return;
    const nextShots = shotPlan.map((shot, index) => index === 0 ? { ...shot, editor_timeline: clips, editor_music: music, editor_ratio: ratio } : shot);
    setShotPlan(nextShots);
    try {
      if (sceneId) {
        const { error } = await supabase.from('shoot_scene').update({ shot_plan: nextShots, updated_at: new Date().toISOString() }).eq('id', sceneId);
        if (error) throw error;
      } else await saveScene({ shot_plan: nextShots });
    } catch (error) {
      toast.error(error.message || t("shoot.message.timeline_failed","Timeline could not be saved."));
    }
  };

  const deleteEditClip = (id) => {
    const index = editClips.findIndex((clip) => clip.id === id);
    if (index < 0) return;
    rememberEdit();
    const nextSelectedId = editClips[index + 1]?.id || editClips[index - 1]?.id || null;
    const next = editClips.filter((item) => item.id !== id);
    setEditClips(next);
    void persistEditorTimeline(next);
    if (selectedEditClipId === id) setSelectedEditClipId(nextSelectedId);
  };

  const moveEditClip = (id, direction) => {
    const index = editClips.findIndex((clip) => clip.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= editClips.length) return;
    rememberEdit();
    const next = [...editClips];
    [next[index], next[target]] = [next[target], next[index]];
    setEditClips(next);
    void persistEditorTimeline(next);
  };

  const seekEditorPlayhead = (time) => {
    if (!editClips.length) return;
    const safe = Math.max(0, Math.min(Number(time || 0), Math.max(0, editTimelineDuration)));
    const location = editLocationAt(safe);
    setEditPlayhead(safe);
    if (location?.clip?.id) setSelectedEditClipId(location.clip.id);
    void editTimelineEngineRef.current?.seek(safe, editPlaying);
  };

  const playEditTimeline = () => {
    if (!editClips.length) return;
    void editTimelineEngineRef.current?.play(editPlayhead);
  };

  const pauseEditTimeline = () => {
    editTimelineEngineRef.current?.pause();
  };

  const splitEditClip = () => {
    const location = editLocationAt(editPlayhead);
    const clip = location?.clip;
    if (!clip) return;
    const at = Number(clip.trim_start || 0) + Number(location.local || 0);
    if (at <= Number(clip.trim_start) + 0.05 || at >= Number(clip.trim_end) - 0.05) return toast.error(t("shoot.message.playhead_split","Move the playhead inside the trimmed clip before splitting."));
    const left = { ...clip, id: crypto.randomUUID(), trim_end: at, label: `${clip.label} A` };
    const right = { ...clip, id: crypto.randomUUID(), trim_start: at, label: `${clip.label} B` };
    rememberEdit();
    const index = editClips.findIndex((item) => item.id === clip.id);
    const next = [...editClips.slice(0, index), left, right, ...editClips.slice(index + 1)];
    setEditClips(next);
    void persistEditorTimeline(next);
    setSelectedEditClipId(right.id);
  };

  const uploadEditorMusic = async (file) => {
    if (!file) return;
    try {
      const { data: authData } = await supabase.auth.getUser();
      const owner = authData.user?.id || 'public';
      const extension = file.name?.split('.').pop() || 'mp3';
      const path = `${owner}/shoot/music/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from('media').upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type || undefined });
      if (error) throw error;
      const { data } = supabase.storage.from('media').getPublicUrl(path);
      setEditMusic((value) => ({ ...value, url: data.publicUrl, name: file.name, start: 0, trim_start: 0, trim_end: 0, duration: 0, loop: false, fade_in: 0, fade_out: 0 }));
      toast.success(t("shoot.message.music_added","Music added"));
    } catch (error) {
      toast.error(error.message || t("shoot.message.music_upload_failed","Music upload failed."));
    }
  };

  const saveEditor = async () => {
    if (!shotPlan.length) return;
    const nextShots = shotPlan.map((shot, index) => index === 0 ? { ...shot, editor_timeline: editClips, editor_music: editMusic, editor_ratio: editRatio } : shot);
    setShotPlan(nextShots);
    try {
      if (sceneId) {
        const { error } = await supabase.from('shoot_scene').update({ shot_plan: nextShots, updated_at: new Date().toISOString() }).eq('id', sceneId);
        if (error) throw error;
      } else await saveScene({ shot_plan: nextShots });
      toast.success(t("shoot.message.edit_saved","Edit saved"));
    } catch (error) {
      toast.error(error.message || t("shoot.message.edit_save_failed","Edit could not be saved."));
    }
  };

  const drawVideoFrame = (ctx, canvas, video, clip) => {
    const vw = Number(video.videoWidth || canvas.width);
    const vh = Number(video.videoHeight || canvas.height);
    const base = Math.max(canvas.width / vw, canvas.height / vh);
    const scale = base * Math.max(0.25, Number(clip.scale || 1));
    const width = vw * scale;
    const height = vh * scale;
    const x = (canvas.width - width) / 2 + (Number(clip.x || 0) / 100) * (canvas.width / 2);
    const y = (canvas.height - height) / 2 + (Number(clip.y || 0) / 100) * (canvas.height / 2);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(video, x, y, width, height);
  };

  const renderEditTimeline = async () => {
    if (!editClips.length) throw new Error('There are no clips to export.');
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error('This browser cannot render the edit locally.');
    let canvasStream;
    let audioContext;
    let musicElement;
    let exportVideo;
    try {
      const { width, height } = ratioSize(editRatio);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      canvasStream = canvas.captureStream(30);
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
      await audioContext.resume();
      const audioDestination = audioContext.createMediaStreamDestination();
      exportVideo = document.createElement('video');
      exportVideo.crossOrigin = 'anonymous';
      exportVideo.playsInline = true;
      exportVideo.preload = 'auto';
      const videoSource = audioContext.createMediaElementSource(exportVideo);
      const videoGain = audioContext.createGain();
      videoSource.connect(videoGain).connect(audioDestination);
      let musicGain = null;
      let musicStartTimer = null;
      if (editMusic.url) {
        musicElement = document.createElement('audio');
        musicElement.crossOrigin = 'anonymous';
        musicElement.src = editMusic.url;
        musicElement.loop = Boolean(editMusic.loop);
        musicElement.preload = 'auto';
        await new Promise((resolve, reject) => {
          const ready = () => { cleanup(); resolve(); };
          const failed = () => { cleanup(); reject(new Error('Music track could not be loaded for export.')); };
          const cleanup = () => { musicElement.removeEventListener('loadedmetadata', ready); musicElement.removeEventListener('error', failed); };
          musicElement.addEventListener('loadedmetadata', ready);
          musicElement.addEventListener('error', failed);
          musicElement.load();
        });
        const musicSource = audioContext.createMediaElementSource(musicElement);
        musicGain = audioContext.createGain();
        musicGain.gain.value = 0;
        musicSource.connect(musicGain).connect(audioDestination);
        const trimStart = Math.max(0, Number(editMusic.trim_start || 0));
        const trimEnd = Math.max(trimStart, Math.min(Number(editMusic.trim_end || musicElement.duration || 0), Number(musicElement.duration || 0)));
        musicElement.currentTime = trimStart;
        const trackStart = Math.max(0, Number(editMusic.start || 0));
        const trackLength = Math.max(0, Math.min(editTimelineDuration - trackStart, editMusic.loop ? editTimelineDuration - trackStart : trimEnd - trimStart));
        const baseVolume = Math.max(0, Math.min(1, Number(editMusic.volume || 0)));
        const fadeIn = Math.max(0, Math.min(Number(editMusic.fade_in || 0), trackLength));
        const fadeOut = Math.max(0, Math.min(Number(editMusic.fade_out || 0), trackLength));
        const startMusic = async () => {
          const now = audioContext.currentTime;
          musicGain.gain.cancelScheduledValues(now);
          musicGain.gain.setValueAtTime(fadeIn > 0 ? 0 : baseVolume, now);
          if (fadeIn > 0) musicGain.gain.linearRampToValueAtTime(baseVolume, now + fadeIn);
          if (fadeOut > 0) {
            const fadeOutAt = Math.max(now, now + trackLength - fadeOut);
            musicGain.gain.setValueAtTime(baseVolume, fadeOutAt);
            musicGain.gain.linearRampToValueAtTime(0, now + trackLength);
          }
          await musicElement.play();
          if (!editMusic.loop && trackLength > 0) setTimeout(() => musicElement.pause(), trackLength * 1000);
        };
        if (trackLength > 0) {
          if (trackStart > 0) musicStartTimer = setTimeout(() => { void startMusic(); }, trackStart * 1000);
          else await startMusic();
        }
      }
      const combinedStream = new MediaStream([...canvasStream.getVideoTracks(), ...audioDestination.stream.getAudioTracks()]);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm';
      const recorder = new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 8000000 });
      const chunks = [];
      recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
      const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
      recorder.start(500);
      const loadVideo = (url) => new Promise((resolve, reject) => {
        const onReady = () => { cleanup(); resolve(); };
        const onError = () => { cleanup(); reject(new Error('A clip could not be loaded for export.')); };
        const cleanup = () => { exportVideo.removeEventListener('loadedmetadata', onReady); exportVideo.removeEventListener('error', onError); };
        exportVideo.addEventListener('loadedmetadata', onReady);
        exportVideo.addEventListener('error', onError);
        exportVideo.src = url;
        exportVideo.load();
      });
      for (const clip of editClips) {
        await loadVideo(clip.url);
        const trimStart = Math.max(0, Number(clip.trim_start || 0));
        const mediaDuration = Number.isFinite(exportVideo.duration) ? exportVideo.duration : Number(clip.source_duration || 5);
        const trimEnd = Math.max(trimStart + 0.05, Math.min(Number(clip.trim_end || mediaDuration), mediaDuration));
        exportVideo.currentTime = Math.min(trimStart, Math.max(0, mediaDuration - 0.05));
        await new Promise((resolve) => exportVideo.addEventListener('seeked', resolve, { once: true }));
        videoGain.gain.value = clip.muted ? 0 : Math.max(0, Math.min(1, Number(clip.volume ?? 1)));
        await exportVideo.play();
        await new Promise((resolve) => {
          const render = () => {
            drawVideoFrame(ctx, canvas, exportVideo, clip);
            if (exportVideo.currentTime >= trimEnd || exportVideo.ended) { exportVideo.pause(); resolve(); return; }
            requestAnimationFrame(render);
          };
          render();
        });
      }
      recorder.stop();
      await stopped;
      if (musicElement) musicElement.pause();
      if (musicStartTimer) clearTimeout(musicStartTimer);
      const blob = new Blob(chunks, { type: mimeType });
      return { blob, mimeType };
    } finally {
      try { exportVideo?.pause(); } catch {}
      try { musicElement?.pause(); } catch {}
      try { canvasStream?.getTracks().forEach((track) => track.stop()); } catch {}
      try { await audioContext?.close(); } catch {}
    }
  };

  const exportEditor = async () => {
    setExportingEdit(true);
    try {
      const { blob } = await renderEditTimeline();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${(title || 'scene').replace(/[^a-z0-9_-]+/gi, '_')}_edit.webm`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast.success(t("shoot.message.scene_exported","Scene exported"));
    } catch (error) {
      toast.error(error.message || t("shoot.message.export_failed","Export failed. Some video hosts may block browser-side rendering."));
    } finally {
      setExportingEdit(false);
    }
  };

  const saveEditToVault = async () => {
    setSavingEditToVault(true);
    try {
      const { blob } = await renderEditTimeline();
      const { data: authData } = await supabase.auth.getUser();
      const owner = authData.user?.id || 'public';
      const path = `${owner}/shoot/exports/${crypto.randomUUID()}.webm`;
      const { error } = await supabase.storage.from('media').upload(path, blob, { cacheControl: '3600', upsert: false, contentType: 'video/webm' });
      if (error) throw error;
      const { data } = supabase.storage.from('media').getPublicUrl(path);
      setVaultVideoUrl(data.publicUrl);
      setVaultSaveSource('scene');
      setShowSaveVault(true);
    } catch (error) {
      toast.error(error.message || t("shoot.message.vault_save_failed","Could not save the edit to Vault."));
    } finally {
      setSavingEditToVault(false);
    }
  };

  const renderCharacterData = (shot) => {
    const members = shotCast(shot);
    if (!members.length) return <p className="mt-2 text-[10px] text-white/35">{t("shoot.references_none", "No character references linked to this shot.")}</p>;
    return <div className="mt-2 grid gap-2 md:grid-cols-2">{members.map((member, index) => <div key={member.id} className="border border-white/10 bg-black/20 p-2"><div className="flex items-center justify-between"><span className="text-xs font-bold text-white">{member.name}</span><span className="text-[9px] font-black text-[#8ee9e4]">{t("shoot.character","Character")} {index + 1}</span></div><p className="mt-1 text-[9px] uppercase text-white/35">{t("shoot.base_voice", "Base voice / sound")}</p><p className="text-[11px] text-white/75">{member.voice_or_sound || 'Not defined'}</p><p className="mt-1 text-[9px] uppercase text-white/35">{t("shoot.base_performance", "Base performance")}</p><p className="text-[11px] text-white/75">{member.manner || 'Not defined'}</p></div>)}</div>;
  };

  const renderShotReferences = (shot) => {
    const refs = Array.isArray(shot.shot_references) ? shot.shot_references : [];
    const videoRefs = Array.isArray(shot.shot_video_references) ? shot.shot_video_references : [];
    const allRefs = shotReferences(shot);
    const imageNumberFor = (id) => {
      const index = allRefs.findIndex((ref) => ref.shotReference?.id === id);
      return index >= 0 ? index + 1 : null;
    };
    return <div className="mt-4 border-t border-white/10 pt-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.visual_references", "Shot visual references")}</p><p className="text-[10px] text-white/35">{t("shoot.visual_references_help", "Optional images used only by this shot. Their Image number is the real order sent to the model.")}</p></div><div className="flex gap-1"><label className="cursor-pointer bg-white/10 px-3 py-2 text-[10px] font-bold"><Upload size={11} className="mr-1 inline" /> {t("shoot.upload", "Upload")}<input type="file" accept="image/*" className="hidden" onChange={(event) => uploadImage(event.target.files?.[0], { type: 'shot-reference', shotId: shot.id }).catch((error) => toast.error(error.message))} /></label><button type="button" onClick={() => { setPickerTarget({ type: 'shot-reference', shotId: shot.id }); setShowVaultPicker(true); }} className="bg-white/10 px-3 py-2 text-[10px] font-bold"><Folder size={11} className="mr-1 inline" /> {t("shoot.vault", "Vault")}</button><button type="button" onClick={() => { setPickerTarget({ type: 'shot-reference', shotId: shot.id }); setShowAssetsShop(true); }} className="bg-white/10 px-3 py-2 text-[10px] font-bold"><ShoppingBag size={11} className="mr-1 inline" /> {t("shoot.assets", "Assets")}</button></div></div>{refs.length ? <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{refs.map((ref) => <div key={ref.id} className="border border-white/10 bg-black/20 p-2"><div className="aspect-video overflow-hidden bg-black"><img src={ref.url} alt="" className="h-full w-full object-contain" /></div><div className="mt-2 flex items-center justify-between gap-2"><div className="min-w-0"><p className="truncate text-[10px] font-bold text-white">{ref.name || t("shoot.shot_reference","Shot reference")}</p><p className="text-[9px] font-black text-[#8ee9e4]">IMAGE {imageNumberFor(ref.id) || '—'}</p></div><button type="button" onClick={() => updateShot(shot.id, { shot_references: refs.filter((item) => item.id !== ref.id), transition_reference_id: shot.transition_reference_id === ref.id ? '' : shot.transition_reference_id })} className="text-white/35"><Trash2 size={12} /></button></div></div>)}</div> : <p className="text-[10px] text-white/35">{t("shoot.no_visual_reference", "No additional visual reference.")}</p>}{refs.length > 0 && <div className="mt-3 grid gap-2 md:grid-cols-[220px_1fr]"><label className="text-[10px] font-black uppercase text-white/40">{t("shoot.transition_target", "Transition target")}<select value={shot.transition_reference_id || ''} onChange={(event) => updateShot(shot.id, { transition_reference_id: event.target.value })} className="mt-1 w-full bg-black/30 p-2 text-xs text-white"><option value="">{t("shoot.no_transition", "No transition")}</option>{refs.map((ref) => <option key={ref.id} value={ref.id}>Image {imageNumberFor(ref.id)} — {ref.name || t("shoot.shot_reference","Shot reference")}</option>)}</select></label><label className="text-[10px] font-black uppercase text-white/40">{t("shoot.transition_instruction", "Transition instruction")}<input value={shot.transition_instruction || ''} onChange={(event) => updateShot(shot.id, { transition_instruction: event.target.value })} className="mt-1 w-full bg-black/30 p-2 text-xs text-white" placeholder={t("shoot.transition_example", "Example: dissolve smoothly / fade slowly / cut sharply")} /></label></div>}<div className="mt-4 border-t border-white/10 pt-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.video_references", "Video references")}</p><p className="text-[10px] text-white/35">{t("shoot.video_references_help","Optional motion, camera or style references for models that support reference video input.")}</p></div>{referenceVideoBinding && <div className="flex gap-1"><label className="cursor-pointer bg-white/10 px-3 py-2 text-[10px] font-bold"><Upload size={11} className="mr-1 inline" /> {t("shoot.upload", "Upload")}<input type="file" accept="video/mp4,video/quicktime,video/*" className="hidden" onChange={(event) => uploadVideoReference(event.target.files?.[0], { type: 'shot-video-reference', shotId: shot.id }).catch((error) => toast.error(error.message))} /></label><button type="button" onClick={() => { setPickerTarget({ type: 'shot-video-reference', shotId: shot.id }); setShowVaultPicker(true); }} className="bg-white/10 px-3 py-2 text-[10px] font-bold"><Folder size={11} className="mr-1 inline" /> {t("shoot.vault", "Vault")}</button></div>}</div>{!referenceVideoBinding ? <p className="text-[10px] text-white/35">{t("shoot.no_reference_video_support", "The selected model does not support reference videos.")}</p> : videoRefs.length ? <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{videoRefs.map((ref, index) => <div key={ref.id} className="border border-white/10 bg-black/20 p-2"><div className="aspect-video overflow-hidden bg-black"><video src={ref.url} muted preload="metadata" className="h-full w-full object-contain" /></div><div className="mt-2 flex items-center justify-between gap-2"><div className="min-w-0"><p className="truncate text-[10px] font-bold text-white">{ref.name || `${t("shoot.shot.video_ref_name","Video reference")} ${index + 1}`}</p><p className="text-[9px] font-black text-[#8ee9e4]">VIDEO {index + 1}</p></div><button type="button" onClick={() => updateShot(shot.id, { shot_video_references: videoRefs.filter((item) => item.id !== ref.id) })} className="text-white/35"><Trash2 size={12} /></button></div></div>)}</div> : <p className="text-[10px] text-white/35">{t("shoot.no_video_reference", "No video reference.")}</p>}</div></div>;
  };

  return (
    <div className={`fixed z-[100] ${embedded ? 'top-14 right-0 bottom-[64px] left-0 lg:bottom-0 lg:left-[var(--studio-toolbar-width)] overflow-y-auto bg-[#202328]' : 'inset-0 flex items-center justify-center bg-black/80 p-4'}`}>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={embedded ? 'min-h-full w-full bg-[#202328] p-5 pb-28 text-white md:p-8' : 'max-h-[92vh] w-full max-w-6xl overflow-y-auto border border-white/10 bg-[#202328] p-6 text-white'}>
        <div className="mx-auto max-w-7xl">
          <header className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#17191d] px-4 py-4">
            <div className="flex min-w-0 items-center gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center border border-[#23c7be]/30 bg-[#23c7be]/10 text-[#23c7be]"><Camera size={20} /></div><div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#23c7be]">{t("shoot.scene_production", "Scene Production")}</p><div className="flex flex-wrap items-center gap-3"><h3 className="text-xl font-black">Shoot</h3><input value={title} onChange={(event) => setTitle(event.target.value)} aria-label={t("shoot.scene_name", "Scene name")} className="min-w-[220px] max-w-[420px] flex-1 border border-white/10 bg-black/25 px-3 py-1.5 text-sm font-black text-white outline-none focus:border-[#23c7be]" placeholder={t("shoot.scene_name", "Scene name")} /></div><p className="mt-1 text-xs text-white/45">{t("shoot.scene_description","Build technical shots, generate them, then finish the scene in Edit.")}</p></div></div>
            <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setShowMyProjects((open) => !open)} className={`flex items-center gap-2 border px-3 py-2 text-xs font-bold ${showMyProjects ? 'border-[#23c7be] bg-[#23c7be]/10 text-[#8ee9e4]' : 'border-white/10 bg-white/[0.05]'}`}><Folder size={14} /> {t("shoot.my_projects", "My Projects")}</button><button type="button" onClick={startNewScene} disabled={busy || exportingEdit} className="flex items-center gap-2 border border-[#23c7be]/30 bg-[#23c7be]/10 px-3 py-2 text-xs font-bold text-[#8ee9e4] hover:bg-[#23c7be]/20 disabled:opacity-50"><Plus size={14} /> {t("shoot.new_scene", "New Scene")}</button><button type="button" onClick={openMyScenes} className={`flex items-center gap-2 border px-3 py-2 text-xs font-bold ${showMyScenes ? 'border-[#23c7be] bg-[#23c7be]/10 text-[#8ee9e4]' : 'border-white/10 bg-white/[0.05]'}`}><Folder size={14} /> {t("shoot.my_scenes", "My Scenes")}</button><button type="button" onClick={() => (step === 'edit' ? saveEditor() : saveScene().then(() => toast.success(t("shoot.shoot_scene_saved","Shoot scene saved"))).catch((error) => toast.error(error.message)))} className="flex items-center gap-2 border border-white/10 bg-white/[0.05] px-3 py-2 text-xs font-bold"><Save size={14} /> {t("shoot.save", "Save")}</button>{!embedded && <button type="button" onClick={onClose} className="p-2"><X size={19} /></button>}</div>
          </header>

          <div className="mb-4 flex flex-wrap items-center gap-3 border border-white/10 bg-[#17191d] px-4 py-3">
            <span className="text-xs font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.shoot_project", "Shoot Project")}</span>
            <select aria-label={t("shoot.active_project","Active Shoot project")} value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)} className="min-w-[190px] max-w-full flex-1 bg-black/30 px-3 py-2 text-sm font-bold text-white">
              <option value="all">{t("shoot.all_projects", "All projects")}</option>
              <option value="unassigned">{t("shoot.unassigned_scenes", "Unassigned scenes")}</option>
              {shootProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
            <span className="text-[11px] text-white/45">{selectedProjectId !== 'all' && selectedProjectId !== 'unassigned' ? t('shoot.new_project_assigned', 'New scenes will be saved in this project.') : t('shoot.select_project', 'Select a project to group new scenes.')}</span>
          </div>
          {showMyProjects && <section className="mb-5 space-y-3 border border-white/10 bg-[#17191d] p-4">
            <p className="text-xs font-black uppercase tracking-[0.15em] text-[#23c7be]">{t("shoot.my_projects", "My Projects")}</p>
            <div className="flex flex-wrap gap-2">
              <input value={newProjectName} maxLength={160} onChange={(event) => setNewProjectName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void createShootProject(); }} placeholder={t("shoot.new_project_name", "New Shoot project name")} aria-label={t("shoot.new_project_name", "New Shoot project name")} className="min-w-[180px] flex-1 bg-black/30 px-3 py-2 text-sm text-white" />
              <button type="button" onClick={createShootProject} disabled={projectsBusy || !newProjectName.trim()} className="bg-[#23c7be] px-4 py-2 text-xs font-black text-black disabled:opacity-40"><Plus size={13} className="mr-1 inline" /> {t("shoot.create_project", "Create Project")}</button>
            </div>
            <div className="grid gap-2 md:grid-cols-2">{shootProjects.map((project) => <div key={project.id} className="flex items-center gap-2 border border-white/10 bg-black/20 p-2">
              <button type="button" onClick={() => { setSelectedProjectId(project.id); setShowMyProjects(false); setShowMyScenes(true); void loadMyScenes(); }} className="min-w-0 flex-1 truncate px-2 py-2 text-left text-sm font-bold text-white hover:text-[#8ee9e4]"><Folder size={13} className="mr-2 inline" /> {project.name}</button>
              <button type="button" onClick={() => renameShootProject(project)} disabled={projectsBusy} className="bg-white/10 px-3 py-2 text-xs text-white/75 disabled:opacity-40">{t("shoot.rename", "Rename")}</button>
            </div>)}</div>
            {!shootProjects.length && <p className="text-sm text-white/45">{t("shoot.no_projects", "Create a Shoot project to organize your scenes.")}</p>}
          </section>}

          {showMyScenes && <section className="mb-5 border border-white/10 bg-[#17191d] p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div><p className="text-xs font-black uppercase tracking-[0.15em] text-[#23c7be]">{t("shoot.my_scenes", "My Scenes")}</p><p className="text-xs text-white/45">{t("shoot.my_scenes_help", "Open saved Shoot scenes or move them between projects.")}</p></div>
              <button type="button" onClick={loadMyScenes} disabled={loadingScenes} className="bg-white/10 px-3 py-2 text-xs font-bold disabled:opacity-50">{t("shoot.refresh", "Refresh")}</button>
            </div>
            {loadingScenes ? <div className="flex min-h-24 items-center justify-center"><Loader2 className="animate-spin text-[#23c7be]" /></div> :
              (() => {
                const visibleScenes = savedScenes.filter((scene) => selectedProjectId === 'all' || (selectedProjectId === 'unassigned' ? !scene.project_id : scene.project_id === selectedProjectId));
                return visibleScenes.length ? <div className="grid gap-2 md:grid-cols-2">{visibleScenes.map((scene) => <div key={scene.id} className="border border-white/10 bg-black/20 hover:border-[#23c7be]">
                  <button type="button" onClick={() => restoreScene(scene)} className="w-full p-3 text-left">
                    <div className="flex items-center justify-between gap-3"><span className="truncate text-sm font-black">{scene.title || t('shoot.untitled','Untitled scene')}</span><span className="text-[10px] font-bold uppercase text-[#8ee9e4]">{t('shoot.status.'+(scene.status || 'setup'),scene.status || 'setup')}</span></div>
                    <p className="mt-1 text-[10px] text-white/40">{scene.aspect_ratio || '16:9'} · {Array.isArray(scene.shot_plan) ? scene.shot_plan.length : 0} {t('shoot.shots','shots')}</p>
                  </button>
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-2">
                    <select aria-label={'Project for ' + (scene.title || 'Untitled scene')} value={scene.project_id || ''} disabled={projectsBusy || Boolean(deletingSceneId)} onChange={(event) => moveSceneToProject(scene, event.target.value)} className="min-w-0 flex-1 bg-[#202328] px-2 py-2 text-xs text-white/75 disabled:opacity-40">
                      <option value="">{t("shoot.unassigned", "Unassigned")}</option>
                      {shootProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                    </select>
                    <button type="button" onClick={() => deleteScene(scene)} disabled={Boolean(deletingSceneId) || projectsBusy} aria-label={'Delete ' + (scene.title || 'Untitled scene')} className="flex items-center gap-1 bg-red-400/10 px-2 py-2 text-[10px] font-bold text-red-300 hover:bg-red-400/20 disabled:opacity-40">{deletingSceneId === scene.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />} {t("shoot.delete","Delete")}</button>
                  </div>
                </div>)}</div> : <div className="border border-white/10 bg-black/20 p-4 text-sm text-white/45">{t("shoot.no_scenes", "No scenes in this project.")}</div>;
              })()}
          </section>}

          {showContext && <ProductionContextInfo productionMethod={productionMethod} block={block} character={character} referenceMedia={referenceMedia} />}

          <div className="mb-5 grid grid-cols-4 border border-white/10 bg-[#17191d] text-center text-xs font-black"><button type="button" onClick={() => setStep('setup')} className={`p-3 ${step === 'setup' ? 'bg-[#23c7be] text-black' : 'text-white/60'}`}>1 · {t("shoot.step_setup","Setup")}</button><button type="button" onClick={() => sceneText.trim() && setStep('plan')} className={`p-3 ${step === 'plan' ? 'bg-[#23c7be] text-black' : 'text-white/60'}`}>2 · {t("shoot.step_cuts","Cuts")}</button><button type="button" onClick={() => approved && setStep('shoot')} className={`p-3 ${step === 'shoot' ? 'bg-[#23c7be] text-black' : 'text-white/60'}`}>3 · {t("shoot.step_shoot","Shoot")}</button><button type="button" onClick={openEditor} className={`p-3 ${step === 'edit' ? 'bg-[#23c7be] text-black' : 'text-white/60'}`}>4 · {t("shoot.step_edit","Edit")}</button></div>

          {step === 'setup' && <div className="space-y-5">
            <section className="border border-white/10 bg-[#17191d] p-4"><div className="grid gap-3 md:grid-cols-[1fr_460px]"><input value={title} onChange={(event) => setTitle(event.target.value)} className="border border-white/10 bg-black/30 px-4 py-3 text-sm font-bold" placeholder={t("shoot.scene_title", "Scene title")} /><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{modelAspectRatios.map((ratioId) => { const ratio = RATIOS.find((item) => item.id === ratioId); return <button key={ratioId} type="button" onClick={() => setAspectRatio(ratioId)} className={`border p-2 text-xs font-bold ${aspectRatio === ratioId ? 'border-[#23c7be] bg-[#23c7be]/10 text-[#8ee9e4]' : 'border-white/10 text-white/55'}`}>{ratio?.label ? t('shoot.ratio.'+ratio.label,ratio.label) : ratioId}<br /><span className="font-black">{ratioId}</span></button>; })}</div></div><div className="mt-3 grid gap-3 md:grid-cols-3"><label className="text-[10px] font-black uppercase tracking-[0.08em] text-white/55">{t("shoot.model", "Model")}<select value={effectiveModel || ''} onChange={(event) => setSelectedModel(event.target.value || null)} disabled={modelsLoading || !modelOptions.length} className="mt-1 w-full border border-white/10 bg-black/30 p-3 text-sm text-white">{modelsLoading && <option>{t("shoot.loading_models", "Loading models…")}</option>}{modelOptions.map((item) => <option key={item.model_key} value={item.model_key}>{item.name || item.model_key}{item.recommended ? ` — ${t('shoot.recommended', 'Recommended')}` : ''}</option>)}</select></label>{resolutionBinding && resolutionOptions.length > 0 && <label className="text-[10px] font-black uppercase tracking-[0.08em] text-white/55">{t("shoot.resolution", "Resolution")}<select value={String(resolutionValue)} onChange={(event) => updateModelParam(resolutionBinding.name, event.target.value)} className="mt-1 w-full border border-white/10 bg-black/30 p-3 text-sm text-white">{resolutionOptions.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>}{audioBinding && <label className="text-[10px] font-black uppercase tracking-[0.08em] text-white/55">{t("shoot.generate_audio", "Generate audio")}<button type="button" onClick={() => updateModelParam(audioBinding.name, !audioValue)} className={`mt-1 w-full border p-3 text-sm font-black ${audioValue ? 'border-[#23c7be] bg-[#23c7be]/10 text-[#8ee9e4]' : 'border-white/10 bg-black/30 text-white/65'}`}>{audioValue ? t('shoot.on', 'On') : t('shoot.off', 'Off')}</button></label>}</div></section>
            <section className="border border-white/10 bg-[#17191d] p-4"><div className="mb-3 flex items-center justify-between"><div><p className="text-xs font-black uppercase tracking-[0.15em] text-[#23c7be]">{t("shoot.cast", "Cast")}</p><p className="text-xs text-white/45">{t("shoot.cast_description","Master character references, voices and performance.")}</p></div><button type="button" onClick={() => setCast((items) => [...items, newCastMember(items.length)])} className="flex items-center gap-1 bg-white/10 px-3 py-2 text-xs font-bold"><Plus size={13} /> {t("shoot.cast", "Cast")}</button></div><div className="space-y-3">{cast.map((member) => <div key={member.id} className="grid gap-3 border border-white/10 p-3 lg:grid-cols-[120px_1fr_1fr_1fr_40px]"><div className="space-y-2"><div className="aspect-square overflow-hidden border border-white/10 bg-black">{member.reference_url ? <img src={member.reference_url} alt="" className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-white/25"><Users /></div>}</div><div className="grid grid-cols-4 gap-1"><label className="cursor-pointer bg-white/10 p-1 text-center"><Upload size={11} className="mx-auto" /><input type="file" accept="image/*" className="hidden" onChange={(event) => uploadImage(event.target.files?.[0], { type: 'cast', id: member.id }).catch((error) => toast.error(error.message))} /></label><button type="button" onClick={() => { setPickerTarget({ type: 'cast', id: member.id }); setShowVaultPicker(true); }} className="bg-white/10 p-1"><Folder size={11} className="mx-auto" /></button><button type="button" onClick={() => { setPickerTarget({ type: 'cast', id: member.id }); setShowAssetsShop(true); }} className="bg-white/10 p-1" title={t("shoot.shop", "Assets Shop")}><ShoppingBag size={11} className="mx-auto" /></button><button type="button" onClick={() => { setPickerTarget({ type: 'cast', id: member.id }); setShowAIPilotImages(true); }} className="bg-white/10 p-1" title={t("shoot.aipilot_cast","AI Pilot characters")} aria-label={t("shoot.aipilot_cast_select","Choose AI Pilot character image")}><ImageIcon size={11} className="mx-auto" /></button></div></div><div className="space-y-2"><input value={member.name} onChange={(event) => updateCast(member.id, { name: event.target.value })} className="w-full bg-black/30 p-2 text-sm font-bold" placeholder={t("shoot.name", "Name")} /><select value={member.type} onChange={(event) => updateCast(member.id, { type: event.target.value })} className="w-full bg-black/30 p-2 text-xs"><option value="human">{t("shoot.human", "Human")}</option><option value="animal">{t("shoot.animal", "Animal")}</option><option value="creature">{t("shoot.creature", "Creature / being")}</option><option value="robot">{t("shoot.robot", "Robot / synthetic")}</option></select></div><div className="min-w-0 space-y-1">{['fr','en'].map(code=>member.shopVoices?.[code]?.url && <label key={code} className="block text-xs">{code.toUpperCase()}<audio preload="none" controls className="w-full h-9" src={member.shopVoices[code].url}/></label>)}
            {member.shopVoices && <button type="button" className="text-xs text-teal-300" onClick={()=>updateCast(member.id,{shopVoices:null,voice_or_sound:''})}>{t('actor.voice.remove',{fr:'Retirer cette voix',en:'Remove this voice'})}</button>}
            <textarea value={member.voice_or_sound} onChange={(event) => updateCast(member.id, { voice_or_sound: event.target.value })} className="w-full min-h-24 bg-black/30 p-2 text-xs" placeholder={member.type === 'human' ? t('shoot.base_voice_hint', 'Base voice: age, tone, accent, texture…') : t('shoot.base_sound_hint', 'Base sound / vocalization…')} /></div><div className="space-y-2"><textarea value={member.manner} onChange={(event) => updateCast(member.id, { manner: event.target.value })} className="min-h-11 w-full bg-black/30 p-2 text-xs" placeholder={t("shoot.base_manner", "Base manner / performance")} /><textarea value={member.description} onChange={(event) => updateCast(member.id, { description: event.target.value })} className="min-h-11 w-full bg-black/30 p-2 text-xs" placeholder={t("shoot.character_notes", "Character notes")} /></div><button type="button" onClick={() => setCast((items) => items.filter((item) => item.id !== member.id))} className="text-white/45"><Trash2 size={15} /></button></div>)}</div></section>
            <section className="border border-white/10 bg-[#17191d] p-4"><p className="mb-3 text-xs font-black uppercase tracking-[0.15em] text-[#23c7be]">{t("shoot.set", "Set")}</p><div className="grid gap-3 md:grid-cols-[180px_1fr]"><div><div className="aspect-video overflow-hidden border border-white/10 bg-black">{setReference.url ? <img src={setReference.url} alt="" className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-white/25"><ImageIcon /></div>}</div><div className="mt-2 grid grid-cols-4 gap-1"><label className="cursor-pointer bg-white/10 p-2 text-center"><Upload size={13} className="mx-auto" /><input type="file" accept="image/*" className="hidden" onChange={(event) => uploadImage(event.target.files?.[0], { type: 'set' }).catch((error) => toast.error(error.message))} /></label><button type="button" onClick={() => { setPickerTarget({ type: 'set' }); setShowVaultPicker(true); }} className="bg-white/10"><Folder size={13} className="mx-auto" /></button><button type="button" onClick={() => { setPickerTarget({ type: 'set' }); setShowAssetsShop(true); }} className="bg-white/10" title={t("shoot.shop", "Assets Shop")}><ShoppingBag size={13} className="mx-auto" /></button><button type="button" onClick={() => { setPickerTarget({ type: 'set' }); setShowAIPilotImages(true); }} className="bg-white/10" title={t("shoot.aipilot_set","AI Pilot sets")} aria-label={t("shoot.aipilot_set_select","Choose AI Pilot set image")}><ImageIcon size={13} className="mx-auto" /></button></div></div><div className="space-y-2"><input value={setReference.name} onChange={(event) => setSetReference((value) => ({ ...value, name: event.target.value }))} className="w-full bg-black/30 p-3 text-sm font-bold" placeholder={t("shoot.set_name", "Set name")} /><textarea value={setReference.description} onChange={(event) => setSetReference((value) => ({ ...value, description: event.target.value }))} className="min-h-28 w-full bg-black/30 p-3 text-xs" placeholder={t("shoot.continuity_notes", "Continuity notes only — the image remains authoritative.")} /></div></div></section>
            <section className="border border-white/10 bg-[#17191d] p-4"><p className="mb-2 text-xs font-black uppercase tracking-[0.15em] text-[#23c7be]">{t("shoot.scene", "Scene")}</p><div className="mb-3 grid gap-2 md:grid-cols-[200px_1fr_140px]"><select value={quickAddCharacterId} onChange={(event) => setQuickAddCharacterId(event.target.value)} className="bg-black/30 p-2 text-xs text-white"><option value="">{t("shoot.choose_character", "Choose character")}</option>{cast.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select><input value={quickAddText} onChange={(event) => setQuickAddText(event.target.value)} className="bg-black/30 p-2 text-xs text-white" placeholder={t("shoot.dialogue_action", "Dialogue / Action")} /><button type="button" onClick={() => { const member = cast.find((item) => item.id === quickAddCharacterId); if (!member) return toast.error(t('shoot.message.choose_character_first','Choose a character first.')); if (!quickAddText.trim()) return toast.error(t('shoot.message.enter_dialogue','Enter dialogue or action text.')); const line = `${member.name}: ${quickAddText.trim()}`; setSceneText((current) => { const trimmed = String(current || '').replace(/\s+$/, ''); return trimmed ? `${trimmed}\n\n${line}` : line; }); setQuickAddText(''); }} className="bg-[#23c7be] px-3 py-2 text-xs font-black text-black hover:bg-[#8ee9e4]">{t("shoot.add_to_scene", "Add to Scene")}</button></div><textarea value={sceneText} onChange={(event) => setSceneText(event.target.value)} className="min-h-[260px] w-full bg-black/30 p-4 text-sm leading-6" placeholder={t("shoot.scene_source_help", "Keep the complete scene here as your source. You build the shots yourself in Cuts.")} /></section>
            <div className="grid gap-2 md:grid-cols-2"><Button onClick={() => saveScene().then(() => toast.success(t("shoot.setup_saved","Scene setup saved"))).catch((error) => toast.error(error.message))} className="bg-white/10 text-white hover:bg-white/15 hover:text-white"><Save size={16} className="mr-2" /> {t("shoot.save_setup", "Save Scene Setup")}</Button><Button onClick={startManualCuts} className="bg-[#23c7be] font-black text-black hover:bg-[#8ee9e4] hover:text-black"><Plus className="mr-2" /> {t("shoot.create_shots", "Create Shots")}</Button></div>
          </div>}

          {step === 'plan' && <div className="space-y-4">
            <section className="border border-white/10 bg-[#17191d] p-4"><div className="mb-3 flex items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[0.15em] text-[#23c7be]">{t("shoot.scene_source", "Scene source")}</p><p className="text-xs text-white/45">{t("shoot.scene_source_help_2","Select a source passage, then Add Shot. The source itself is never changed.")}</p></div><button type="button" onClick={addShot} className="flex items-center gap-1 bg-[#23c7be] px-4 py-2 text-xs font-black text-black hover:bg-[#8ee9e4]"><Plus size={13} /> {t("shoot.add_shot", "Add Shot")}</button></div><div className="space-y-2">{scenePassages.map((passage, index) => <button key={`${index}-${passage.slice(0, 24)}`} type="button" onClick={() => setSelectedScenePassage(index)} className={`w-full border p-3 text-left text-sm leading-6 ${selectedScenePassage === index ? 'border-[#23c7be] bg-[#23c7be]/10 text-white' : 'border-white/10 bg-black/20 text-white/75'}`}><span className="mr-2 text-[10px] font-black text-[#8ee9e4]">{index + 1}</span>{cleanScenePassage(passage)}</button>)}</div></section>
            <div className="flex flex-wrap items-center justify-between gap-3 border border-white/10 bg-[#17191d] p-4"><div><p className="text-sm font-black">{t("shoot.your_shot_plan", "Your shot plan")}</p><p className="text-xs text-white/45">{shotPlan.length} {t('shoot.shots','shots')} · {t('shoot.approximately','approximately')} {allShotDuration}s {t('shoot.total','total')}. {t('shoot.shot_plan_about','Each shot is a technical instruction list.')}</p></div><button type="button" onClick={approvePlan} disabled={!shotPlan.length} className="bg-[#23c7be] px-4 py-2 text-xs font-black text-black hover:bg-[#8ee9e4] disabled:opacity-30">{t("shoot.approve_shoot", "Approve & Shoot")}</button></div>
            <div className="space-y-3">{shotPlan.map((shot, index) => {
              const speechSeconds = estimatedSpeechSeconds(shotDialogueText(shot));
              const timingProblem = speechSeconds > Number(shot.duration || 0);
              const selectedIds = normalizeShotCastIds(shot);
              return <div key={shot.id} className={`border bg-[#17191d] p-4 ${timingProblem ? 'border-red-400/60' : 'border-white/10'}`}>
                <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-3"><span className="flex h-7 w-7 items-center justify-center bg-[#23c7be]/10 text-xs font-black text-[#8ee9e4]">{index + 1}</span><input value={shot.label} onChange={(event) => updateShot(shot.id, { label: event.target.value })} className="bg-transparent text-sm font-black" /></div><button type="button" onClick={() => setShotPlan((items) => items.filter((item) => item.id !== shot.id))} className="text-white/40"><Trash2 size={14} /></button></div>
                <div className="grid gap-2 md:grid-cols-4"><label className="text-[10px] text-white/45">{t("shoot.duration", "Duration")}<div className="mt-1 flex gap-1"><input type="number" min={modelDurationMin} max={modelDurationMax} value={shot.duration} onChange={(event) => updateShot(shot.id, { duration: normalizeVideoDuration(event.target.value) })} className="min-w-0 flex-1 bg-black/30 p-2 text-xs text-white" /><button type="button" onClick={() => updateShot(shot.id, { duration: normalizeVideoDuration(Math.ceil(estimatedSpeechSeconds(shotDialogueText(shot)) + 1)) })} className="bg-white/10 px-2 text-[9px] font-bold">{t("shoot.fit", "Fit")}</button></div></label><label className="text-[10px] text-white/45">{t("shoot.shot_mode", "Shot mode")}<select value={shotMode(shot)} onChange={(event) => setShotMode(shot, event.target.value)} className="mt-1 w-full bg-black/30 p-2 text-xs text-white">{SHOT_MODES.map((mode) => <option key={mode.id} value={mode.id}>{t('shoot.mode.'+mode.label,mode.label)}</option>)}</select></label><label className="text-[10px] text-white/45">{t("shoot.framing", "Framing")}<select value={shot.framing} onChange={(event) => updateShot(shot.id, { framing: event.target.value })} disabled={shotMode(shot) !== 'standard'} className="mt-1 w-full bg-black/30 p-2 text-xs text-white disabled:opacity-50">{shotMode(shot) === 'standard' ? STANDARD_SHOT_TYPES.map((type) => <option key={type} value={type}>{t('shoot.shot.'+type,type)}</option>) : <option value={shot.framing}>{t('shoot.shot.'+shot.framing,shot.framing)}</option>}</select></label><div><p className="text-[10px] text-white/45">{t("shoot.characters_present", "Characters present — optional")}</p><div className="mt-1 flex min-h-9 flex-wrap gap-1 bg-black/20 p-1">{cast.map((member) => { const selected = selectedIds.includes(member.id); return <button key={member.id} type="button" onClick={() => toggleShotCharacter(shot, member.id)} className={`border px-2 py-1 text-[10px] font-bold ${selected ? 'border-[#23c7be] bg-[#23c7be]/10 text-[#8ee9e4]' : 'border-white/10 bg-white/[0.04] text-white/55'}`}>{selected ? '✓ ' : '+ '}{member.name}</button>; })}</div></div></div>
                {renderCharacterData(shot)}
                {shotMode(shot) === 'standard' ? <div className="mt-4 border-t border-white/10 pt-3"><div className="mb-2 flex items-center justify-between"><div><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.technical_lines", "Technical lines")}</p><p className="text-[10px] text-white/35">{t("shoot.technical_lines_help","Each line = character → dialogue → emotion → action preset → editable action.")}</p></div><button type="button" onClick={() => updateShot(shot.id, { lines: [...(shot.lines || []), newBeat()] })} className="flex items-center gap-1 bg-white/10 px-3 py-2 text-[10px] font-bold"><Plus size={11} /> {t("shoot.add_line", "Add Line")}</button></div><div className="space-y-2">{(shot.lines || []).map((line, lineIndex) => <div key={line.id} className="grid gap-2 border border-white/10 bg-black/20 p-2 lg:grid-cols-[28px_160px_1fr_150px_190px_1fr_32px]"><span className="flex h-8 items-center justify-center text-[10px] font-black text-[#8ee9e4]">{lineIndex + 1}</span><select value={line.character_id || ''} onChange={(event) => updateBeat(shot.id, line.id, { character_id: event.target.value })} className="h-9 bg-[#202328] px-2 text-xs text-white"><option value="">{t("shoot.choose_character", "Choose character")}</option>{cast.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select><textarea value={line.dialogue || ''} onChange={(event) => updateBeat(shot.id, line.id, { dialogue: event.target.value })} className="min-h-14 bg-[#202328] p-2 text-xs" placeholder={t("shoot.dialogue_optional", "Dialogue — optional")} /><input value={line.emotion || ''} onChange={(event) => updateBeat(shot.id, line.id, { emotion: event.target.value })} className="h-9 bg-[#202328] px-2 text-xs" placeholder={t("shoot.emotion_delivery", "Emotion / delivery")} /><select defaultValue="" onChange={(event) => { const preset = event.target.value; if (preset) updateBeat(shot.id, line.id, { action: preset }); event.currentTarget.value = ''; }} className="h-9 bg-[#202328] px-2 text-xs text-white"><option value="">{t("shoot.action_preset", "Action preset…")}</option>{ACTION_PRESETS.map((preset) => <option key={preset.label} value={preset.value}>{t('shoot.action.'+preset.label,preset.label)}</option>)}{pilotActionPrompts.length > 0 && <optgroup label={t("shoot.ai_pilot_blocking","AI Pilot — Action & Blocking")}>{pilotActionPrompts.map((item) => { const instruction = String(item.data?.text || item.data?.description || item.data?.notes || '').trim(); return instruction ? <option key={item.key} value={instruction}>{item.pilot?.name || 'AI Pilot'} · {item.label || (item.component_type === 'blocking_prompt' ? 'Blocking' : 'Action')}</option> : null; })}</optgroup>}</select><textarea value={line.action || ''} onChange={(event) => updateBeat(shot.id, line.id, { action: event.target.value })} className="min-h-14 bg-[#202328] p-2 text-xs" placeholder={t("shoot.action_editable", "Action — editable after preset")} /><button type="button" onClick={() => updateShot(shot.id, { lines: (shot.lines || []).filter((item) => item.id !== line.id) })} className="text-white/35"><Trash2 size={13} /></button>{line.character_id && <div className="lg:col-start-3 lg:col-span-4 text-[10px] text-white/35">{t('shoot.base_voice_inline','Base voice')}: {cast.find((member) => member.id === line.character_id)?.voice_or_sound || t('shoot.not_defined_lower','not defined')} · {t('shoot.base_perf_inline','Base performance')}: {cast.find((member) => member.id === line.character_id)?.manner || t('shoot.not_defined_lower','not defined')}</div>}</div>)}</div></div> : <div className="mt-4 border-t border-white/10 pt-3"><label className="text-[10px] font-black uppercase text-[#23c7be]">{shotMode(shot) === 'establishing' ? t("shoot.establishing_desc","Establishing description") : t("shoot.insert_desc","Insert / detail description")}<textarea value={shot.description || ''} onChange={(event) => updateShot(shot.id, { description: event.target.value })} className="mt-1 min-h-24 w-full bg-black/30 p-3 text-xs text-white" placeholder={shotMode(shot) === 'establishing' ? 'Describe what the establishing shot must show.' : 'Describe the object or detail this insert must show.'} /></label></div>}
                {renderShotReferences(shot)}
                <div className="mt-3 grid gap-2 md:grid-cols-2"><label className="text-[10px] font-black uppercase text-white/40">{t("shoot.camera", "Camera")}<textarea value={shot.camera || ''} onChange={(event) => updateShot(shot.id, { camera: event.target.value })} className="mt-1 min-h-16 w-full bg-black/30 p-2 text-xs text-white" placeholder={t("shoot.camera_placeholder", "Optional camera movement / placement")} /></label><label className="text-[10px] font-black uppercase text-white/40">{t("shoot.sound_ambience", "Sound / Ambience")}<textarea value={shot.sound || ''} onChange={(event) => updateShot(shot.id, { sound: event.target.value })} className="mt-1 min-h-16 w-full bg-black/30 p-2 text-xs text-white" placeholder={t("shoot.sound_placeholder", "Optional sound / ambience")} /></label></div>
                {timingProblem && <p className="mt-2 text-xs font-bold text-red-300">Timing conflict: dialogue needs about {Math.ceil(speechSeconds)}s, but the shot is {shot.duration}s.</p>}
              </div>;
            })}</div>
          </div>}

          {step === 'shoot' && <div className="grid gap-4 lg:grid-cols-[330px_1fr]">
            <aside className="space-y-2 border border-white/10 bg-[#17191d] p-3"><div className="mb-3"><p className="text-xs font-black uppercase tracking-[0.15em] text-[#23c7be]">{t("shoot.shot_list", "Shot list")}</p><p className="text-[10px] text-white/45">{completedCount}/{shotPlan.length} {t('shoot.generated','generated')}</p></div>{shotPlan.map((shot, index) => <button key={shot.id} type="button" onClick={() => setActiveShotId(shot.id)} className={`w-full border p-3 text-left ${activeShot?.id === shot.id ? 'border-[#23c7be] bg-[#23c7be]/10' : 'border-white/10 bg-black/20'}`}><div className="flex items-center justify-between"><span className="text-xs font-black">{index + 1}. {shot.label}</span>{shot.result_url && <CheckCircle2 size={14} className="text-[#23c7be]" />}</div><p className="mt-1 text-[10px] text-white/45">{shot.duration}s · {t('shoot.shot.'+shot.framing,shot.framing)}</p></button>)}</aside>
            <main className="space-y-4">{activeShot && <>
              <section className="border border-white/10 bg-[#17191d] p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-lg font-black">{activeShot.label}</p><p className="text-xs text-white/45">{activeShot.duration}s · {t('shoot.shot.'+activeShot.framing,activeShot.framing)} · {shotCast(activeShot).map((member) => member.name).join(', ') || t('shoot.no_characters','No characters')}</p></div><span className="text-xs font-bold text-[#8ee9e4]">{priceQuote?.credits ? `${priceQuote.credits} ${t('shoot.credits','credits')}` : ''}</span></div>{renderCharacterData(activeShot)}{shotMode(activeShot) === 'standard' ? <div className="mt-4 space-y-2 border-t border-white/10 pt-3"><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.technical_lines", "Technical lines")}</p>{(activeShot.lines || []).map((line, index) => { const member = cast.find((item) => item.id === line.character_id); return <div key={line.id} className="border border-white/10 bg-black/20 p-3 text-xs"><span className="font-black text-[#8ee9e4]">{index + 1}. {member?.name || t("shoot.unassigned_character","Unassigned")}</span>{line.dialogue && <p className="mt-1"><span className="text-white/40">{t("shoot.dialogue_colon","Dialogue:")}</span> {line.dialogue}</p>}{line.emotion && <p><span className="text-white/40">{t("shoot.emotion_colon","Emotion:")}</span> {line.emotion}</p>}{line.action && <p><span className="text-white/40">{t("shoot.action_colon","Action:")}</span> {line.action}</p>}</div>; })}</div> : <div className="mt-4 border-t border-white/10 pt-3"><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.description", "Description")}</p><p className="mt-1 text-sm">{activeShot.description || '—'}</p></div>}{renderShotReferences(activeShot)}</section>
              <section className="border border-white/10 bg-[#17191d] p-4"><p className="mb-2 text-[10px] font-black uppercase text-white/40">{t("shoot.exact_references", "Exact references sent for this shot")}</p><div className="flex flex-wrap gap-2">{shotReferences(activeShot).map((ref, index) => <div key={`${ref.url}-${index}`} className="w-28"><div className="aspect-square overflow-hidden bg-black"><img src={ref.url} alt="" className="h-full w-full object-contain" /></div><p className="mt-1 text-[9px] font-bold text-[#8ee9e4]">{ref.role}</p><p className="truncate text-[9px] text-white/40">Image {index + 1}</p></div>)}</div></section>
              <section className="border border-[#23c7be]/30 bg-[#17191d] p-4"><div className="mb-2 flex items-center justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.final_prompt", "Final prompt sent to video model")}</p><p className="text-[10px] text-white/40">{t("shoot.final_prompt_help", "This is the exact prompt. Review and correct it before generating.")}</p></div>{promptEdits[activeShot.id] !== undefined && <button type="button" onClick={() => setPromptEdits((current) => { const next = { ...current }; delete next[activeShot.id]; return next; })} className="bg-white/10 px-3 py-2 text-[10px] font-bold">{t("shoot.reset", "Reset")}</button>}</div><textarea value={finalPromptForShot(activeShot)} onChange={(event) => setPromptEdits((current) => ({ ...current, [activeShot.id]: event.target.value }))} className="min-h-64 w-full border border-white/10 bg-black/30 p-3 text-xs leading-5 text-white" /></section>
              {activeShot.result_url ? <section className="border border-white/10 bg-black p-3"><video src={activeShot.result_url} controls className="max-h-[60vh] w-full" /><div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={() => generateShot(activeShot)} disabled={busy} className="flex items-center justify-center bg-white/10 py-3 text-xs font-bold disabled:opacity-60">{regeneratingShotId === activeShot.id ? <><Loader2 size={14} className="mr-2 animate-spin" /> {t("shoot.regenerating", "Regenerating…")}</> : t('shoot.regenerate_prompt', 'Regenerate With This Prompt')}</button><button type="button" onClick={() => { setVaultVideoUrl(activeShot.result_url); setVaultSaveSource('shot'); setShowSaveVault(true); }} disabled={regeneratingShotId === activeShot.id} className="bg-[#23c7be] py-3 text-xs font-black text-black hover:bg-[#8ee9e4] disabled:opacity-50">{t("shoot.save_shot_vault", "Save Shot to Vault")}</button></div><div className="mt-2 grid grid-cols-2 gap-2"><label className="flex cursor-pointer items-center justify-center bg-white/10 py-3 text-xs font-bold hover:bg-white/15"><Upload size={14} className="mr-2" /> {t("shoot.upload_video", "Upload Video")}<input type="file" accept="video/mp4,video/quicktime,video/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) uploadVideoReference(file, { type: 'shot-video-replacement', shotId: activeShot.id }).catch((error) => toast.error(error.message || 'Video upload failed.')); }} /></label><button type="button" onClick={() => { setPickerTarget({ type: 'shot-video-replacement', shotId: activeShot.id }); setShowVaultPicker(true); }} className="flex items-center justify-center bg-white/10 py-3 text-xs font-bold hover:bg-white/15"><Folder size={14} className="mr-2" /> {t("shoot.replace_vault", "Replace from Vault")}</button></div><div className="mt-2 border-t border-white/10 pt-2"><textarea value={modifyVideoPrompt} onChange={(event) => setModifyVideoPrompt(event.target.value)} className="min-h-16 w-full bg-black/30 p-2 text-xs text-white" placeholder={t("shoot.modify_video_hint", "Describe what to change in this video…")} /><button type="button" onClick={() => modifyActiveShotVideo(activeShot)} disabled={busy || !modifyVideoPrompt.trim()} className="mt-2 w-full bg-white/10 py-3 text-xs font-bold disabled:opacity-50">{busy ? <Loader2 size={14} className="mr-2 inline animate-spin" /> : null}Modify Video</button></div></section> : <Button onClick={() => generateShot(activeShot)} disabled={busy || modelsLoading} className="w-full bg-[#23c7be] py-5 font-black text-black hover:bg-[#8ee9e4] hover:text-black">{busy ? <Loader2 className="mr-2 animate-spin" /> : <Video className="mr-2" />} Generate With This Prompt</Button>}
              {completedCount > 0 && <button type="button" onClick={openEditor} className="w-full border border-[#23c7be]/30 bg-[#23c7be]/10 py-4 text-sm font-black text-[#8ee9e4] hover:bg-[#23c7be]/20">{t("shoot.open_editor", "Open Scene Editor")}</button>}
            </>}</main>
          </div>}

          {step === 'edit' && <div className="space-y-4">
            <section className="flex flex-wrap items-center justify-between gap-3 border border-white/10 bg-[#17191d] p-4"><div><p className="text-xs font-black uppercase tracking-[0.15em] text-[#23c7be]">{t("shoot.scene_editor", "Scene Editor")}</p><p className="text-xs text-white/45">{t("shoot.scene_editor_help","Assemble generated shots, trim, split, reframe, mix music and export.")}</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={undoEdit} disabled={!editUndoStack.length} className="bg-white/10 px-4 py-2 text-xs font-bold disabled:opacity-30">↶ {t("shoot.undo","Undo")}</button><button type="button" onClick={exportEditor} disabled={exportingEdit || savingEditToVault || !editClips.length} className="bg-[#23c7be] px-4 py-2 text-xs font-black text-black hover:bg-[#8ee9e4] disabled:opacity-40">{exportingEdit ? <><Loader2 size={13} className="mr-1 inline animate-spin" /> {t("shoot.rendering", "Rendering…")}</> : t("shoot.export_scene","Export Scene")}</button><button type="button" onClick={saveEditToVault} disabled={exportingEdit || savingEditToVault || !editClips.length} className="border border-[#23c7be]/30 bg-[#23c7be]/10 px-4 py-2 text-xs font-black text-[#8ee9e4] hover:bg-[#23c7be]/20 disabled:opacity-40">{savingEditToVault ? <><Loader2 size={13} className="mr-1 inline animate-spin" /> {t("shoot.rendering", "Rendering…")}</> : t('shoot.save_vault', 'Save to Vault')}</button></div></section>

            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <section className="border border-white/10 bg-black p-3"><div className={`mx-auto overflow-hidden bg-black ${editRatio === '9:16' ? 'aspect-[9/16] max-h-[620px]' : editRatio === '1:1' ? 'aspect-square max-h-[620px]' : 'aspect-video'}`}>{selectedEditClip ? <ShootTimelineEngine ref={editTimelineEngineRef} clips={editClips} music={editMusic} playhead={editPlayhead} playing={editPlaying} onPlayhead={setEditPlayhead} onPlayingChange={setEditPlaying} onActiveClip={setSelectedEditClipId} videoStyle={{ transform: `translate(${Number(selectedEditClip.x || 0)}%, ${Number(selectedEditClip.y || 0)}%) scale(${Number(selectedEditClip.scale || 1)})`, transformOrigin: 'center center' }} /> : <div className="flex h-full min-h-64 items-center justify-center text-sm text-white/30">{t("shoot.no_editor_shots", "No generated shots in the editor.")}</div>}</div></section>

              <aside className="space-y-3 border border-white/10 bg-[#17191d] p-4"><div><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.output", "Output")}</p><div className="mt-2 grid grid-cols-3 gap-1">{RATIOS.map((ratio) => <button key={ratio.id} type="button" onClick={() => setEditRatio(ratio.id)} className={`border p-2 text-[10px] font-bold ${editRatio === ratio.id ? 'border-[#23c7be] bg-[#23c7be]/10 text-[#8ee9e4]' : 'border-white/10 text-white/45'}`}>{ratio.id}</button>)}</div></div>{selectedEditClip && <><div className="border-t border-white/10 pt-3"><div className="mb-2 flex items-center justify-between"><p className="text-xs font-black">{selectedEditClip.label}</p><button type="button" onClick={splitEditClip} className="bg-white/10 px-2 py-1 text-[10px] font-bold">{t("shoot.split_playhead", "Split at playhead")}</button></div><div className="mb-3 grid grid-cols-3 gap-1"><button type="button" disabled={selectedEditClipIndex <= 0} onClick={() => moveEditClip(selectedEditClip.id, -1)} className="border border-white/10 bg-white/5 px-2 py-2 text-[10px] font-bold disabled:opacity-25">← {t("shoot.move_left","Move left")}</button><button type="button" onClick={() => deleteEditClip(selectedEditClip.id)} className="border border-red-400/25 bg-red-400/10 px-2 py-2 text-[10px] font-bold text-red-200">{t("shoot.delete", "Delete")}</button><button type="button" disabled={selectedEditClipIndex < 0 || selectedEditClipIndex >= editClips.length - 1} onClick={() => moveEditClip(selectedEditClip.id, 1)} className="border border-white/10 bg-white/5 px-2 py-2 text-[10px] font-bold disabled:opacity-25">{t("shoot.move_right","Move right")} →</button></div><div className="grid grid-cols-2 gap-2"><label className="text-[10px] text-white/45">{t("shoot.trim_start", "Trim start")}<input type="number" min="0" step="0.05" value={selectedEditClip.trim_start} onChange={(event) => updateEditClip(selectedEditClip.id, { trim_start: Math.max(0, Math.min(Number(event.target.value) || 0, Number(selectedEditClip.trim_end) - 0.05)) })} className="mt-1 w-full bg-black/30 p-2 text-xs text-white" /></label><label className="text-[10px] text-white/45">{t("shoot.trim_end", "Trim end")}<input type="number" min="0.05" step="0.05" value={selectedEditClip.trim_end} onChange={(event) => updateEditClip(selectedEditClip.id, { trim_end: Math.max(Number(selectedEditClip.trim_start) + 0.05, Math.min(Number(event.target.value) || 0.05, Number(selectedEditClip.source_duration || 999))) })} className="mt-1 w-full bg-black/30 p-2 text-xs text-white" /></label></div></div><label className="block text-[10px] text-white/45">Zoom · {Number(selectedEditClip.scale || 1).toFixed(2)}×<input type="range" min="1" max="2.5" step="0.05" value={selectedEditClip.scale} onChange={(event) => updateEditClip(selectedEditClip.id, { scale: Number(event.target.value) })} className="mt-1 w-full" /></label><label className="block text-[10px] text-white/45">Position X · {selectedEditClip.x}%<input type="range" min="-100" max="100" step="1" value={selectedEditClip.x} onChange={(event) => updateEditClip(selectedEditClip.id, { x: Number(event.target.value) })} className="mt-1 w-full" /></label><label className="block text-[10px] text-white/45">Position Y · {selectedEditClip.y}%<input type="range" min="-100" max="100" step="1" value={selectedEditClip.y} onChange={(event) => updateEditClip(selectedEditClip.id, { y: Number(event.target.value) })} className="mt-1 w-full" /></label><label className="block text-[10px] text-white/45">Clip volume · {Math.round(Number(selectedEditClip.volume || 0) * 100)}%<input type="range" min="0" max="1" step="0.05" value={selectedEditClip.volume} onChange={(event) => updateEditClip(selectedEditClip.id, { volume: Number(event.target.value) })} className="mt-1 w-full" /></label><button type="button" onClick={() => updateEditClip(selectedEditClip.id, { muted: !selectedEditClip.muted })} className={`w-full border p-2 text-xs font-bold ${selectedEditClip.muted ? 'border-[#23c7be] text-[#8ee9e4]' : 'border-white/10 text-white/60'}`}>{selectedEditClip.muted ? t("shoot.muted","Muted") : t("shoot.clip_audio_on","Clip audio on")}</button></>}</aside>
            </div>

            <section className="border border-white/10 bg-[#17191d] p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.timeline", "Timeline")}</p><p className="text-[10px] text-white/35">{t("shoot.timeline_help", "Scrub directly over the clips. Their widths now represent the real edited duration.")}</p></div><div className="flex items-center gap-2"><button type="button" onClick={editPlaying ? pauseEditTimeline : playEditTimeline} disabled={!editClips.length} className="border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-black disabled:opacity-30">{editPlaying ? '❚❚ Pause' : '▶ Play Timeline'}</button><div className="flex items-center border border-white/10"><button type="button" onClick={() => setEditTimelineZoom((value) => Math.max(1, Number((value - 0.5).toFixed(1))))} disabled={editTimelineZoom <= 1} className="px-2 py-1 text-xs font-black disabled:opacity-25">−</button><span className="min-w-[118px] px-2 text-center text-[9px] font-bold text-white/55">Timeline Zoom · {Math.round(editTimelineZoom * 100)}%</span><button type="button" onClick={() => setEditTimelineZoom((value) => Math.min(3, Number((value + 0.5).toFixed(1))))} disabled={editTimelineZoom >= 3} className="px-2 py-1 text-xs font-black disabled:opacity-25">+</button></div><p className="text-xs font-bold text-white/55">{editPlayhead.toFixed(2)}s / {editTimelineDuration.toFixed(2)}s</p></div></div><div ref={editTimelineViewportRef} className="overflow-x-auto border border-white/10 bg-black/30"><div className="relative" style={{ width: `${editTimelineWidth}px`, minWidth: '100%' }}><div className="relative h-7 border-b border-white/10">{Array.from({ length: Math.floor(editTimelineDuration / editTimelineTick) + 1 }, (_, index) => { const second = index * editTimelineTick; return <div key={second} className="absolute inset-y-0 border-l border-white/15" style={{ left: `${second * editTimelinePixelsPerSecond}px` }}><span className="absolute left-1 top-1 text-[8px] text-white/35">{second.toFixed(editTimelineTick === 1 ? 0 : editTimelineTick === 0.5 ? 1 : 2)}s</span></div>; })}</div><div className="relative flex h-32 cursor-ew-resize overflow-hidden" onPointerDown={(event) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture?.(event.pointerId); const rect = event.currentTarget.getBoundingClientRect(); const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) : 0; seekEditorPlayhead(ratio * editTimelineDuration); }} onPointerMove={(event) => { if ((event.buttons & 1) !== 1) return; const rect = event.currentTarget.getBoundingClientRect(); const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) : 0; seekEditorPlayhead(ratio * editTimelineDuration); }}>{editClips.map((clip, index) => { const duration = editClipDuration(clip); return <div key={clip.id} onClick={() => setSelectedEditClipId(clip.id)} className={`relative h-full overflow-hidden border-r border-black/70 ${selectedEditClip?.id === clip.id ? 'z-10 ring-2 ring-inset ring-[#23c7be] bg-[#23c7be]/15' : 'bg-black/20'}`} style={{ flex: `0 0 ${duration * editTimelinePixelsPerSecond}px` }}><video src={clip.url} muted preload="metadata" onLoadedMetadata={(event) => syncEditClipMediaDuration(clip, event.currentTarget.duration)} className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-65" /><div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent" /><div className="pointer-events-none absolute bottom-2 left-2 right-2"><p className="truncate text-[10px] font-black">{index + 1}. {clip.label}</p><p className="text-[8px] text-white/55">{duration.toFixed(2)}s</p></div></div>; })}<div className="pointer-events-none absolute bottom-0 top-0 z-40 w-[2px] bg-[#23c7be]" style={{ left: `${editPlayhead * editTimelinePixelsPerSecond}px` }}><div className="absolute -left-[5px] top-0 h-0 w-0 border-l-[6px] border-r-[6px] border-t-[8px] border-l-transparent border-r-transparent border-t-[#23c7be]" /></div></div></div></div><div className="mt-2 flex justify-between text-[9px] text-white/35"><span>{t("shoot.timeline_tooltip_seek","Click or drag over the timeline to seek")}</span><span>{t("shoot.timeline_tooltip_split","Split uses this playhead position")}</span></div></section>

            <section className="border border-white/10 bg-[#17191d] p-4"><div className="grid gap-3 md:grid-cols-[1fr_220px]"><div><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.music_track", "Music track")}</p><div className="mt-2 flex flex-wrap items-center gap-2"><label className="cursor-pointer bg-white/10 px-3 py-2 text-xs font-bold"><Upload size={12} className="mr-1 inline" /> {t("shoot.add_music", "Add Music")}<input type="file" accept="audio/*" className="hidden" onChange={(event) => uploadEditorMusic(event.target.files?.[0])} /></label><button type="button" onClick={() => { setPickerTarget({ type: 'music' }); setShowVaultPicker(true); }} className="bg-white/10 px-3 py-2 text-xs font-bold"><Folder size={12} className="mr-1 inline" /> {t("shoot.vault", "Vault")}</button>{editMusic.url && <><span className="max-w-sm truncate text-xs text-white/65">{editMusic.name || t("shoot.music","Music")}</span><button type="button" onClick={() => setEditMusic({ url: '', name: '', volume: 0.55, start: 0, trim_start: 0, trim_end: 0, duration: 0, loop: false, fade_in: 0, fade_out: 0 })} className="bg-white/10 px-2 py-2 text-[10px]">{t("shoot.remove", "Remove")}</button></>}</div>{editMusic.url && <audio src={editMusic.url} className="hidden" preload="metadata" onLoadedMetadata={(event) => { const duration = Number(event.currentTarget.duration || 0); setEditMusic((value) => ({ ...value, duration, trim_end: value.trim_end > 0 ? Math.min(value.trim_end, duration) : duration })); }} />}</div><label className="text-[10px] text-white/45">Music volume · {Math.round(Number(editMusic.volume || 0) * 100)}%<input type="range" min="0" max="1" step="0.05" value={editMusic.volume} onChange={(event) => setEditMusic((value) => ({ ...value, volume: Number(event.target.value) }))} className="mt-2 w-full" /></label></div></section>
            {editMusic.url && <section className="border border-white/10 bg-[#17191d] p-4"><div className="mb-2 flex items-center justify-between"><div><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#23c7be]">{t("shoot.music_timeline", "Music timeline")}</p><p className="text-[10px] text-white/35">{t("shoot.music_timeline_help", "Visible audio track aligned to the scene timeline.")}</p></div><span className="text-[10px] text-white/45">{Number(editMusic.start || 0).toFixed(2)}s → {Math.min(editTimelineDuration, Number(editMusic.start || 0) + Math.max(0, (editMusic.loop ? editTimelineDuration : Number(editMusic.trim_end || editMusic.duration || 0) - Number(editMusic.trim_start || 0)))).toFixed(2)}s</span></div><div className="overflow-x-auto border border-white/10 bg-black/30"><div className="relative h-16" style={{ width: `${editTimelineWidth}px`, minWidth: '100%' }}><div className="absolute inset-y-2 border border-[#23c7be]/50 bg-[#23c7be]/15 px-2 py-1" style={{ left: `${Math.max(0, Number(editMusic.start || 0)) * editTimelinePixelsPerSecond}px`, width: `${Math.max(8, Math.min(Math.max(0, editTimelineDuration - Number(editMusic.start || 0)), editMusic.loop ? Math.max(0, editTimelineDuration - Number(editMusic.start || 0)) : Math.max(0, Number(editMusic.trim_end || editMusic.duration || 0) - Number(editMusic.trim_start || 0))) * editTimelinePixelsPerSecond)}px` }}><p className="truncate text-[10px] font-black text-[#8ee9e4]">♫ {editMusic.name || t("shoot.music","Music")}</p><p className="text-[8px] text-white/50">{editMusic.loop ? t("shoot.loop","Loop") : t("shoot.single_play","Single play")}</p></div><div className="pointer-events-none absolute bottom-0 top-0 z-40 w-[2px] bg-[#23c7be]" style={{ left: `${editPlayhead * editTimelinePixelsPerSecond}px` }} /></div></div><div className="mt-3 grid gap-2 md:grid-cols-3"><label className="text-[10px] text-white/45">{t("shoot.start_timeline", "Start on timeline")}<input type="number" min="0" max={Math.max(0, editTimelineDuration)} step="0.05" value={editMusic.start || 0} onChange={(event) => setEditMusic((value) => ({ ...value, start: Math.max(0, Math.min(editTimelineDuration, Number(event.target.value) || 0)) }))} className="mt-1 w-full bg-black/30 p-2 text-xs text-white" /></label><label className="text-[10px] text-white/45">{t("shoot.trim_start", "Trim start")}<input type="number" min="0" max={Math.max(0, Number(editMusic.trim_end || editMusic.duration || 0))} step="0.05" value={editMusic.trim_start || 0} onChange={(event) => setEditMusic((value) => ({ ...value, trim_start: Math.max(0, Math.min(Number(event.target.value) || 0, Number(value.trim_end || value.duration || 0))) }))} className="mt-1 w-full bg-black/30 p-2 text-xs text-white" /></label><label className="text-[10px] text-white/45">{t("shoot.trim_end", "Trim end")}<input type="number" min={Number(editMusic.trim_start || 0)} max={Math.max(0, Number(editMusic.duration || 0))} step="0.05" value={editMusic.trim_end || 0} onChange={(event) => setEditMusic((value) => ({ ...value, trim_end: Math.max(Number(value.trim_start || 0), Math.min(Number(event.target.value) || 0, Number(value.duration || 0))) }))} className="mt-1 w-full bg-black/30 p-2 text-xs text-white" /></label><label className="text-[10px] text-white/45">{t("shoot.fade_in", "Fade in")}<input type="number" min="0" step="0.1" value={editMusic.fade_in || 0} onChange={(event) => setEditMusic((value) => ({ ...value, fade_in: Math.max(0, Number(event.target.value) || 0) }))} className="mt-1 w-full bg-black/30 p-2 text-xs text-white" /></label><label className="text-[10px] text-white/45">{t("shoot.fade_out", "Fade out")}<input type="number" min="0" step="0.1" value={editMusic.fade_out || 0} onChange={(event) => setEditMusic((value) => ({ ...value, fade_out: Math.max(0, Number(event.target.value) || 0) }))} className="mt-1 w-full bg-black/30 p-2 text-xs text-white" /></label><button type="button" onClick={() => setEditMusic((value) => ({ ...value, loop: !value.loop }))} className={`self-end border p-2 text-xs font-bold ${editMusic.loop ? 'border-[#23c7be] bg-[#23c7be]/10 text-[#8ee9e4]' : 'border-white/10 text-white/60'}`}>{editMusic.loop ? t("shoot.loop_on","Loop on") : t("shoot.loop_off","Loop off")}</button></div></section>}

          </div>}
        </div>

        {showVaultPicker && userEmail && <VaultPickerModal userEmail={userEmail} mediaType={pickerTarget?.type === 'music' ? 'audio' : (pickerTarget?.type === 'shot-video-reference' || pickerTarget?.type === 'shot-video-replacement') ? 'video' : 'image'} onSelect={(url, name) => (pickerTarget?.type === 'shot-video-reference' || pickerTarget?.type === 'shot-video-replacement') ? applyPickedVideoReference(url, name || (pickerTarget?.type === 'shot-video-replacement' ? 'Vault replacement video' : 'Vault video reference')) : applyPickedImage(url, name || (pickerTarget?.type === 'music' ? 'Vault music' : 'Vault reference'))} onClose={() => { setShowVaultPicker(false); setPickerTarget(null); }} embedded={embedded} />}
        {showAssetsShop && <AssetsShopPicker user={user} embedded={embedded} onSelect={(url, name, asset) => {
          if (pickerTarget?.type==='cast') {
            const member=cast.find(item=>item.id===pickerTarget.id);
            const direction=shootVoice(asset);
            updateCast(pickerTarget.id,{
              reference_url:url, shopVoices:asset.actor_details?.studioVoices || null,
              ...(!member?.voice_or_sound || member.voice_or_sound===member.shopVoices?.direction ? {voice_or_sound:direction} : {}),
            });
            setShowAssetsShop(false);setPickerTarget(null);
          } else applyPickedImage(url,name);
        }} onClose={() => { setShowAssetsShop(false); setPickerTarget(null); }} />}
        {showAIPilotImages && <ShootAIPilotImagePicker embedded={embedded} target={pickerTarget?.type === 'set' ? 'set' : 'cast'} onSelect={(url, name, characterData) => applyPickedImage(url, name, pickerTarget, characterData)} onClose={() => { setShowAIPilotImages(false); setPickerTarget(null); }} />}
        {showSaveVault && vaultVideoUrl && userEmail && <SaveToVaultModal userEmail={userEmail} imageUrl={vaultVideoUrl} mediaType="video" onClose={() => setShowSaveVault(false)} onSaved={() => { setShowSaveVault(false); toast.success(vaultSaveSource === 'scene' ? t("shoot.message.scene_saved_vault","Scene saved to Vault") : t("shoot.message.shot_saved_vault","Shot saved to Vault")); }} />}
      </motion.div>
    </div>
  );
}
