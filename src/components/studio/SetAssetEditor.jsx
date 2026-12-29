import SetGeometry from './SetGeometry';
import {validGeometry} from '@/lib/setGeometry';
import {confirmedGeometry} from '@/lib/setReferenceSave';
import SetMaterials from './SetMaterials';
import {resolveMaterials,materialInventory,splitOpenings} from '@/lib/setMaterials';
import {confirmedMaterials} from '@/lib/setReferenceSave';
import SetWallBuilder from './SetWallBuilder';
import {approveWall,wallSlotsByLabel} from '@/lib/setWallPass';
import {confirmedConstruction} from '@/lib/setReferenceSave';
import {extraSlots,roles as IMAGE_ROLES,addSetImage,savedViews} from '@/lib/setWalls';
import SetColorDialog from './SetColorDialog';
import SetMasterPass from './SetMasterPass';
import {nextMaster,passChain,replaceSetView} from '@/lib/setMasterPass';
import SetGroups from './SetGroups';
import SetReferenceClipboard from './SetReferenceClipboard';
import {updatedSheet,confirmedViewHistory,confirmedGroups,confirmedReferences,refreshSetReferences} from '@/lib/setReferenceSave';
import SetObjectBoard from './SetObjectBoard';
import {applyDesign,sharesImage,boardGuides,copyObjectReference} from '@/lib/setObjectBoard';
import SetObjectSheet from './SetObjectSheet';
import {AnalyzeSet,ObjectPlacement} from './SetInventory';
import {copyToComposition,cropBounds,setContinuity,validBox} from '@/lib/setInventory';
import React, { useMemo, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { supabase } from '@/api/supabaseClient';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X, Bookmark, Check, Loader2, ShoppingBag, Upload, Sparkles, Eye, Camera } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import VaultPickerModal from '@/components/studio/VaultPickerModal';
import ImageCropModal from '@/components/studio/ImageCropModal';
import SaveToVaultModal from '@/components/studio/SaveToVaultModal';
import SetGeneratorPanel from '@/components/studio/SetGeneratorPanel';
import CompositionElementsPanel from '@/components/studio/CompositionElementsPanel';
import { toast } from 'sonner';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import SET_DESIGNER_IMAGES from '@/setDesignerImages/all';
import { useAiModelOptions } from '@/hooks/useAiModelOptions';
import { useAiPriceQuote } from '@/hooks/useAiPriceQuote';

const catalogImages = asset => [...new Set([
  asset?.featured_image,
  ...(Array.isArray(asset?.preview_images) ? asset.preview_images : []),
].filter(Boolean))];

const CREATIVE_PRESETS = ['Cinematic', 'Fashion Editorial', 'Gritty Realism', 'Theatrical', 'Retro', 'Minimalist', 'Luxury', 'Futuristic'];
const ERA_OPTIONS = ['Contemporary', '1940s', '1960s', '1980s', 'Near Future', 'Timeless'];
const LIGHTING_OPTIONS = ['Natural', 'Soft Studio', 'High Contrast', 'Neon', 'Moonlight', 'Overcast'];
const TIME_OPTIONS = ['Dawn', 'Day', 'Golden Hour', 'Dusk', 'Night'];
const WEATHER_OPTIONS = ['Clear', 'Cloudy', 'Rain', 'Snow', 'Fog', 'Storm'];
const REALISM_OPTIONS = ['Photoreal', 'Cinematic', 'Stylized', 'Theatrical'];


const fieldPattern = label => new RegExp(`^${label.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}:.*$`, 'mi');
const readBriefField = (text, label) => {
  const match = String(text || '').match(new RegExp(`^${label.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}:\\s*(.*)$`, 'mi'));
  return match?.[1]?.trim() || '';
};
const writeBriefField = (text, label, value) => {
  const clean = String(text || '').trim();
  const line = `${label}: ${value}`;
  if (fieldPattern(label).test(clean)) return clean.replace(fieldPattern(label), line);
  return clean ? `${clean}\n${line}` : line;
};

function OloShopSetPicker({ selectedImages = [], onToggle, onSelect, onClose }) {
  const t = useStudioTranslation();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const { data: categories = [] } = useQuery({
    queryKey: ['olo-asset-categories-for-set-picker'],
    queryFn: async () => {
      const { data, error } = await supabase.from('asset_category').select('id,key,label_en,label_fr,display_order').eq('is_active', true).order('display_order', { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });
  const { data: assets = [], isLoading, error } = useQuery({
    queryKey: ['olo-assets-for-set-picker'],
    queryFn: async () => {
      const { data, error: catalogError } = await supabase.from('catalog_asset').select('id,title,description,featured_image,preview_images,category_id,creator_name,tags').eq('status', 'published').order('title', { ascending: true }).limit(500);
      if (catalogError) throw catalogError;
      return (data || []).filter(asset => catalogImages(asset).length);
    },
  });
  const filteredAssets = useMemo(() => {
    const term = search.trim().toLowerCase();
    return assets.filter(asset => {
      if (categoryId !== 'all' && asset.category_id !== categoryId) return false;
      const tags = Array.isArray(asset.tags) ? asset.tags.join(' ') : String(asset.tags || '');
      return !term || `${asset.title || ''} ${asset.description || ''} ${asset.creator_name || ''} ${tags}`.toLowerCase().includes(term);
    });
  }, [assets, categoryId, search]);

  return (
    <motion.div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/90 p-3 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-[4px] border border-white/10 bg-[#17191d] shadow-2xl" initial={{ y: 24, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 24, scale: 0.98 }} onClick={event => event.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-white/10 p-5">
          <div><p className="text-xs font-black uppercase tracking-[0.24em] text-[#23c7be]">Assets Shop</p><h3 className="mt-1 text-2xl font-black text-white">{t("setdesigner.editor.shop.title","Choose set references")}</h3><p className="mt-1 text-xs text-white/45">{t("setdesigner.editor.shop.help","Choose images from published Assets Shop items.")}</p></div>
          <button onClick={onClose} className="rounded-[3px] bg-white/10 p-2 text-white hover:bg-white/20"><X size={19} /></button>
        </header>
        <div className="space-y-3 border-b border-white/10 p-4">
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder={t("setdesigner.editor.shop.search","Search Assets Shop")} className="w-full rounded-[3px] border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-[#23c7be]" />
          <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
            <button onClick={() => setCategoryId('all')} className={`flex-shrink-0 rounded-[3px] px-4 py-2 text-xs font-black ${categoryId === 'all' ? 'bg-[#23c7be] text-black' : 'bg-white/[0.06] text-white'}`}>{t("setdesigner.editor.shop.all","All")}</button>
            {categories.map(category => <button key={category.id} onClick={() => setCategoryId(category.id)} className={`flex-shrink-0 rounded-[3px] px-4 py-2 text-xs font-black ${categoryId === category.id ? 'bg-[#23c7be] text-black' : 'bg-white/[0.06] text-white'}`}>{(t('setdesigner.workspace.brand', 'Set Designer') === 'Conception de décors' ? category.label_fr : category.label_en) || category.label_en || category.label_fr || category.key}</button>)}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {isLoading ? <div className="flex min-h-64 items-center justify-center"><Loader2 className="animate-spin text-[#23c7be]" /></div>
            : error ? <div className="rounded-[4px] border border-red-400/25 bg-red-400/10 p-8 text-center text-red-100">{t("setdesigner.editor.shop.error","Assets Shop could not load. Try again.")}</div>
            : filteredAssets.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{filteredAssets.map(asset => {
              const gallery = catalogImages(asset);
              const selectedCount = gallery.filter(url => selectedImages.includes(url)).length;
              return <article key={asset.id} className={`overflow-hidden rounded-[4px] border bg-black transition ${selectedCount ? 'border-[#23c7be]' : 'border-white/10'}`}>
                <div className={`grid gap-1 bg-zinc-900 p-1 ${gallery.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>{gallery.map((url, index) => {
                  const selected = !onSelect && selectedImages.includes(url);
                  const full = !onSelect && !selected && selectedImages.filter(Boolean).length >= 8;
                  return <button key={`${asset.id}-${url}`} onClick={() => onSelect ? onSelect(url, asset.title) : onToggle(url)} disabled={full} className={`group relative aspect-[4/3] overflow-hidden rounded-[3px] border transition ${selected ? 'border-[#23c7be]' : 'border-transparent hover:border-[#23c7be]/60'} ${full ? 'cursor-not-allowed opacity-35' : ''}`} title={`${t('setdesigner.editor.shop.use_image', 'Use image')} ${index + 1} ${t('setdesigner.editor.shop.of', 'of')} ${asset.title || t('setdesigner.editor.shop.this_asset', 'this asset')}`}>
                    <img src={url} alt={`${asset.title || t('setdesigner.editor.shop.shop_asset', 'Assets Shop asset')} · ${t("setdesigner.editor.shop.image","image")} ${index + 1}`} className="h-full w-full object-contain transition duration-300 group-hover:scale-105" />
                    <span className={`absolute bottom-1.5 right-1.5 rounded-[3px] px-2 py-0.5 text-[9px] font-black ${selected ? 'bg-[#23c7be] text-black' : 'bg-black/80 text-white'}`}>{selected ? t("setdesigner.editor.shop.selected","Selected") : `${index + 1}/${gallery.length}`}</span>
                  </button>;
                })}</div>
                <div className="p-3"><div className="flex items-center justify-between gap-3"><p className="truncate text-sm font-black text-white">{asset.title || t("setdesigner.editor.shop.untitled","Untitled")}</p><span className="flex-shrink-0 text-[10px] font-bold text-[#8ee9e4]">{gallery.length} {t("setdesigner.editor.shop.images","images")}</span></div><p className="mt-1 truncate text-[10px] text-white/40">{asset.creator_name || 'Assets Shop'}{selectedCount ? ` · ${selectedCount} ${t("setdesigner.editor.shop.selected_count","selected")}` : ''}</p></div>
              </article>;
            })}</div>
            : <div className="flex min-h-64 items-center justify-center rounded-[4px] border border-dashed border-white/15 text-sm text-white/45">{t("setdesigner.editor.shop.none","No published Assets Shop item matches this search.")}</div>}
        </div>
        <footer className="flex items-center justify-between border-t border-white/10 p-4"><span className="text-xs font-bold text-white/50">{onSelect ? t("setdesigner.editor.shop.choose","Choose one image to add to the Reference Sheet") : `${selectedImages.filter(Boolean).length}/8 ${t("setdesigner.editor.shop.set_selected","set images selected")}`}</span><button onClick={onClose} className="rounded-[3px] bg-[#23c7be] px-6 py-3 text-sm font-black text-black">{t("setdesigner.editor.shop.done","Done")}</button></footer>
      </motion.div>
    </motion.div>
  );
}

function ChoiceGroup({ label, options, value, onChange }) {
  const t = useStudioTranslation();
  return (
    <div className="min-w-0">
      <div className="mb-3 flex items-center gap-3">
        <span className="h-5 w-[3px] bg-[#23c7be] shadow-[0_0_12px_rgba(35,199,190,.7)]" />
        <p className="text-[11px] font-black uppercase tracking-[0.22em] text-white/85">{t('setdesigner.choice.label.' + label, label)}</p>
        <span className="h-px flex-1 bg-gradient-to-r from-white/18 to-transparent" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {options.map(option => {
          const selected = value === option;
          const imageSrc = SET_DESIGNER_IMAGES[label]?.[option];
          return (
            <button
              key={option}
              type="button"
              onClick={() => onChange(option)}
              className={`group relative min-h-[92px] overflow-hidden border bg-black text-left transition-all duration-200 ${selected ? 'border-[#23c7be] shadow-[0_0_0_1px_rgba(35,199,190,.28),0_0_24px_rgba(35,199,190,.12)]' : 'border-white/10 hover:border-white/30'}`}
            >
              {imageSrc && <img src={imageSrc} alt={`${label}: ${option}`} className="absolute inset-0 h-full w-full object-cover" />}
              <span className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent" />
              <span className="absolute inset-x-0 top-0 h-px bg-white/10" />
              <span className={`absolute left-0 top-0 h-full w-[2px] transition ${selected ? 'bg-[#23c7be]' : 'bg-transparent group-hover:bg-white/25'}`} />
              <span className="absolute bottom-0 left-0 right-0 flex items-end justify-between gap-2 p-3">
                <span className={`text-[11px] font-black leading-tight ${selected ? 'text-white' : 'text-white/82'}`}>{t('setdesigner.choice.option.' + option, option)}</span>
                {selected && <span className="h-1.5 w-1.5 bg-[#23c7be] shadow-[0_0_8px_rgba(35,199,190,.9)]" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function SetAssetEditor({ asset, userEmail, onClose, onSaved, embedded = false }) {
  const t = useStudioTranslation();
  const qc = useQueryClient();
  const [projectId, setProjectId] = useState(asset?.id || null);
  const [name, setName] = useState(asset?.name || '');
  const [description, setDescription] = useState(asset?.description || '');
  const [tags, setTags] = useState(asset?.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [images, setImages] = useState(asset?.images || []);
  const [viewVariants, setViewVariants] = useState(asset?.reference_sheet?.view_variants || {});
  const [zoneShots] = useState(Array.isArray(asset?.reference_sheet?.zone_shots) ? asset.reference_sheet.zone_shots : []);
  const [compositionElements, setCompositionElements] = useState(Array.isArray(asset?.composition_elements) ? asset.composition_elements : []);
  const [referenceSheet, setReferenceSheet] = useState(asset?.reference_sheet || null);
  const [detectedElements, setDetectedElements] = useState(()=>
    Array.isArray(asset?.reference_sheet?.pending_elements)?asset.reference_sheet.pending_elements:[]);
  const builderRef=useRef(null);
  const [wallLabel,setWallLabel]=useState('');
  const showBuilder=label=>{
    setWallLabel(label);
    requestAnimationFrame(()=>builderRef.current?.scrollIntoView({block:'start'}));
  };
  const savedSection=useRef(null);
  const [saveError,setSaveError]=useState('');
  const [analyzing,setAnalyzing] = useState(false);
  const sheetRef = useRef(null);
  const [extracting, setExtracting] = useState(false);
  const [referenceCopy,setReferenceCopy]=useState(null);
  const [referenceUploadingId, setReferenceUploadingId] = useState(null);
  const [savedReferenceDraft, setSavedReferenceDraft] = useState(Array.isArray(asset?.reference_sheet?.extracted_elements) ? asset.reference_sheet.extracted_elements : []);
  const [editingSavedReferenceId, setEditingSavedReferenceId] = useState(null);
  const [enhanceReferenceId, setEnhanceReferenceId] = useState(null);
  const [enhancePrompt, setEnhancePrompt] = useState('');
  const [enhanceModelKey, setEnhanceModelKey] = useState('');
  const [enhancingImage, setEnhancingImage] = useState(false);
  const [referenceSource, setReferenceSource] = useState(null);
  const [newReferencePrompt, setNewReferencePrompt] = useState('');
  const [newReferenceModel, setNewReferenceModel] = useState('');
  const [newReferenceGenerating, setNewReferenceGenerating] = useState(false);
  const [newReferenceUploading, setNewReferenceUploading] = useState(false);
  const [referencesDirty, setReferencesDirty] = useState(false);
  const [passSession,setPassSession]=useState(null);
  const [viewBusy,setViewBusy]=useState(false);
  const [groupDraft,setGroupDraft]=useState(null);
  const [geometryDraft,setGeometryDraft]=useState(null);
  const geometry=geometryDraft??referenceSheet?.geometry??{};
  const [materialDraft,setMaterialDraft]=useState(null);
  const [materialBusy,setMaterialBusy]=useState(false);
  const materials=materialDraft??splitOpenings(referenceSheet?.materials??{},savedReferenceDraft);
  const materialsFor=label=>resolveMaterials(materials,label,savedReferenceDraft);
  const [layoutDirty,setLayoutDirty]=useState(false);
  const changeWallLayout=(label,layout)=>{
    setViewVariants(current=>({...current,[label]:{...current[label],layout}}));
    setLayoutDirty(true);
  };
  const baseline=useRef(asset);
  const wallDirty=['Hero','Left','Right','Reverse'].some(label=>{
    const index=wallSlotsByLabel[label];
    return (label!=='Hero'&&(images[index]||null)!==(baseline.current?.images?.[index]||null))||
      viewVariants[label]?.night!==baseline.current?.reference_sheet?.view_variants?.[label]?.night;
  });
  const hasEdits=wallDirty||geometryDraft!==null||materialBusy||materialDraft!==null||layoutDirty||referencesDirty||groupDraft!==null;
  React.useEffect(()=>{
    if(!hasEdits)return;
    const warn=event=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[hasEdits]);
  const enhanceTarget = savedReferenceDraft.find(item => item.id === enhanceReferenceId);
  const enhanceInput = useMemo(() => ({
    prompt: enhancePrompt || 'Enhance detail while preserving the original object, colors, shape and composition.',
    reference_image_urls: enhanceTarget?.image_url ? [enhanceTarget.image_url] : [],
    aspect_ratio: '1:1',
  }), [enhancePrompt, enhanceTarget?.image_url]);
  const { options: enhanceModels, loading: enhanceModelsLoading } = useAiModelOptions({
    service: 'replicateGenerate:compose_scene', kind: 'image',
    input: enhanceInput, enabled: Boolean(enhanceReferenceId),
  });
  const chosenEnhanceModel = enhanceModelKey || enhanceModels.find(model => model.recommended)?.model_key || enhanceModels[0]?.model_key || '';
  const { quote: enhanceQuote, loading: enhancePriceLoading } = useAiPriceQuote({
    service: 'replicateGenerate:compose_scene', kind: 'image',
    input: enhanceInput, modelKey: chosenEnhanceModel,
    enabled: Boolean(enhanceReferenceId && chosenEnhanceModel),
  });
  const newReferenceInput = useMemo(() => ({
    prompt: newReferencePrompt, aspect_ratio: '1:1', reference_image_urls: [],
  }), [newReferencePrompt]);
  const { options: newReferenceModels, loading: newReferenceModelsLoading } = useAiModelOptions({
    service: 'replicateGenerate:compose_scene', kind: 'image', input: newReferenceInput,
    enabled: referenceSource === 'prompt' && Boolean(newReferencePrompt.trim()),
  });
  const chosenNewReferenceModel = newReferenceModel || newReferenceModels.find(model => model.recommended)?.model_key || newReferenceModels[0]?.model_key || '';
  const { quote: newReferenceQuote, loading: newReferencePriceLoading } = useAiPriceQuote({
    service: 'replicateGenerate:compose_scene', kind: 'image', input: newReferenceInput,
    modelKey: chosenNewReferenceModel, enabled: referenceSource === 'prompt' && Boolean(chosenNewReferenceModel && newReferencePrompt.trim()),
  });
  const selectionStartRef = useRef(null);
  const [redrawId,setRedrawId] = useState(null);
  const redraw = detectedElements.find(item=>item.id===redrawId && item.source_image_url===images[0]);
  const [selectionPreview, setSelectionPreview] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [vaultPickerOpen, setVaultPickerOpen] = useState(false);
  const [oloPickerOpen, setOloPickerOpen] = useState(false);
  const [cropSource, setCropSource] = useState(null);
  const [vaultSaveUrl, setVaultSaveUrl] = useState(null);


  const request=useRef(0);
  const latest=useRef(null);
  latest.current={passSession,savedReferenceDraft,detectedElements,referencesDirty,saving,extracting};
  const conflict=t('setdesigner.inventory.concurrent',{
    fr:'Le décor a été modifié ailleurs. Sauvegarde interrompue pour protéger les deux versions. Vérifie tes modifications avant de rouvrir le décor.',
    en:'This set changed elsewhere. Saving stopped to protect both versions. Review your edits before reopening the set.'
  });
  const refreshFailed=t('setdesigner.inventory.refreshFailed',{
    fr:'Impossible de vérifier les références. Les valeurs affichées sont conservées.',
    en:'Could not check references. Displayed values were kept.'
  });
  const refreshReferences=React.useCallback(async()=>{
    if(!projectId||latest.current.passSession||latest.current.saving||latest.current.extracting)return;
    const ticket=++request.current;
    const previous=baseline.current;
    try{
      const {data,error}=await supabase.from('set_designer_project')
        .select('id,updated_date,reference_sheet,name,description,tags,images,composition_elements')
        .eq('id',projectId).maybeSingle();
      const current=latest.current;
      if(ticket!==request.current||previous!==baseline.current||current.saving||current.extracting||current.passSession)return;
      if(error||!data)throw Error();
      if(data.updated_date===previous?.updated_date)return;
      const merged=refreshSetReferences(previous,data,current.savedReferenceDraft,current.detectedElements,current.referencesDirty);
      if(!merged){setSaveError(conflict);return;}
      baseline.current=data;
      setReferenceSheet(data.reference_sheet);
      setSavedReferenceDraft(merged.saved);
      setDetectedElements(merged.waiting);
      setSaveError('');
    }catch{
      if(ticket===request.current)toast.error(refreshFailed);
    }
  },[projectId,conflict,refreshFailed]);
  React.useEffect(()=>{
    refreshReferences();
    window.addEventListener('focus',refreshReferences);
    return ()=>{request.current++;window.removeEventListener('focus',refreshReferences);};
  },[refreshReferences]);

  const handleUpload = async (e) => {
    const file = e.target.files[0];
    if (!file || images.filter(Boolean).length >= 8) return;
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setImages(prev => {
        return addSetImage(prev,file_url);
      });
      setVaultSaveUrl(file_url);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleVaultSelect = (url) => {
    setVaultPickerOpen(false);
    setCropSource(url);
  };

  const handleOloToggle = (url) => {
    setImages(current => {
      if (current.includes(url)) return current.map(image => image === url ? null : image);
      if (current.filter(Boolean).length >= 8) { toast.error(t("setdesigner.editor.status.max_images","A set can contain up to 8 images")); return current; }
      return addSetImage(current,url);
    });
  };

  const handleCropConfirm = async (blob) => {
    setUploading(true);
    setCropSource(null);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file: blob });
      setImages(prev => {
        return addSetImage(prev,file_url);
      });
      toast.success(t("setdesigner.editor.status.image_added","Image added to set"), { icon: <Check size={16} /> });
    } finally {
      setUploading(false);
    }
  };

  const removeImage = (idx) => {
    if(idx===0&&!window.confirm(t('setdesigner.walls.removeHero',{fr:'Retirer le plan principal de ce décor ?',en:'Remove the main view from this set?'})))return;
    setImages(prev => {
      const next = [...prev];
      next[idx] = null;
      return next;
    });
  };
  const addTag = (e) => {
    e.preventDefault();
    const t = tagInput.trim();
    if (t && !tags.includes(t)) setTags(prev => [...prev, t]);
    setTagInput('');
  };
  const removeTag = (tag) => setTags(prev => prev.filter(t => t !== tag));
  const setCreativeField = (label, value) => setDescription(prev => writeBriefField(prev, label, value));

  const pointerPosition = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1000, Math.round((event.clientX - rect.left) * 1000 / rect.width))),
      Math.max(0, Math.min(1000, Math.round((event.clientY - rect.top) * 1000 / rect.height))),
    ];
  };

  const beginSelection = (event) => {
    if (!images[0] || extracting || saving || event.button !== 0) return;
    const point = pointerPosition(event);
    selectionStartRef.current = point;
    setSelectionPreview([point[0], point[1], point[0], point[1]]);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveSelection = (event) => {
    if (!selectionStartRef.current) return;
    const [x, y] = pointerPosition(event);
    const [sx, sy] = selectionStartRef.current;
    setSelectionPreview([Math.min(sx,x), Math.min(sy,y), Math.max(sx,x), Math.max(sy,y)]);
  };

  const finishSelection = (event) => {
    if (!selectionStartRef.current) return;
    const [x, y] = pointerPosition(event);
    const [sx, sy] = selectionStartRef.current;
    selectionStartRef.current = null;
    setSelectionPreview(null);
    const bbox = [Math.min(sx,x), Math.min(sy,y), Math.max(sx,x), Math.max(sy,y)];
    if (bbox[2]-bbox[0] < 15 || bbox[3]-bbox[1] < 15) return;
    setReferencesDirty(true);
    if (redraw) {
      setDetectedElements(current=>current.map(item=>item.id===redraw.id
        ? {...item,bbox,included:true,image_url:'',board:null,replacement:false} : item));
      setRedrawId(null);
      return;
    }
    setDetectedElements(current => [...current, {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      name: '', role: 'set_dressing', placement: '',
      bbox, source_image_url: images[0], image_url: '', included: true,
    }]);
  };

  const addExternalReference = (url, proposedName = 'New Reference') => {
    if (!url) return;
    setSavedReferenceDraft(current => [...current, {
      id: `external-${crypto.randomUUID()}`,
      name: String(proposedName || 'New Reference').slice(0, 140),
      image_url: url, source_image_url: url, role: 'set_dressing', placement: '',
      replacement: true, included: true,
    }]);
    setReferencesDirty(true);
    setReferenceSource(null);
    toast.success(t("setdesigner.editor.status.ref_added","Reference added to the sheet. Save changes to keep it."));
  };

  const uploadExternalReference = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast.error(t("setdesigner.editor.status.choose_image","Choose an image."));
    setNewReferenceUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      if (!file_url) throw new Error(t("setdesigner.editor.status.no_upload","Upload returned no image."));
      addExternalReference(file_url, file.name.replace(/\\.[^.]+$/, ''));
    } catch (error) { toast.error(error.message || t("setdesigner.editor.status.upload_failed","Could not upload reference.")); }
    finally { setNewReferenceUploading(false); }
  };

  const generateExternalReference = async () => {
    if (!newReferencePrompt.trim() || !chosenNewReferenceModel || !newReferenceQuote?.credits) return toast.error(t("setdesigner.editor.status.prompt_model","Enter a prompt and choose a priced image model."));
    if (!window.confirm(`Generate one reference for ${newReferenceQuote.credits} credits?`)) return;
    setNewReferenceGenerating(true);
    try {
      const result = await base44.functions.invoke('replicateGenerate', {
        method: 'compose_scene', model_key: chosenNewReferenceModel,
        prompt: `Create a single clean, high-quality production reference image of the following set element: ${newReferencePrompt.trim()}. Isolate the specified subject clearly on a neutral grey studio background. No unrelated objects, no people, no text.`,
        reference_image_urls: [], aspect_ratio: '1:1',
      });
      if (result.data?.error) throw new Error(result.data.error);
      if (!result.data?.file_url) throw new Error(t("setdesigner.editor.status.no_generated_file","Image model returned no file."));
      addExternalReference(result.data.file_url, newReferencePrompt.trim().slice(0, 100));
      setNewReferencePrompt('');
    } catch (error) { toast.error(error.message || t("setdesigner.editor.status.generate_failed","Could not generate reference.")); }
    finally { setNewReferenceGenerating(false); }
  };

  const updateSavedReference = (id, patch) => {
    setSavedReferenceDraft(current => current.map(item => item.id === id ? { ...item, ...patch } : item));
    setReferencesDirty(true);
  };

  const saveProject = async () => {
    if(!referencesDirty)return handleSave();
    if(savedReferenceDraft.some(item=>!item.name?.trim() || !item.image_url))
      return toast.error(t("setdesigner.editor.status.need_name_image","Each saved reference needs a name and image."));
    if(detectedElements.some(item=>item.included!==false))return createReferenceSheet();
    return handleSave(updatedSheet(referenceSheet,savedReferenceDraft,detectedElements));
  };

  const cropSavedReference = async (file) => {
    if (!editingSavedReferenceId) return;
    setReferenceUploadingId(editingSavedReferenceId);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      if (!file_url) throw new Error(t("setdesigner.editor.status.upload_edit_failed","Edited image upload failed."));
      updateSavedReference(editingSavedReferenceId, { image_url: file_url, board:null, replacement: true });
      setEditingSavedReferenceId(null);
      toast.success(t("setdesigner.editor.status.crop_ready","Image crop ready. Save Reference Sheet to keep it."));
    } catch (error) { toast.error(error.message || t("setdesigner.editor.status.crop_failed","Could not crop reference image.")); }
    finally { setReferenceUploadingId(null); }
  };

  const enhanceSavedReference = async () => {
    const target = savedReferenceDraft.find(item => item.id === enhanceReferenceId);
    if (!target?.image_url || !chosenEnhanceModel || !enhancePrompt.trim() || !enhanceQuote?.credits) return toast.error(t("setdesigner.editor.status.enhance_needed","Select an image model, enter the edit direction and confirm the price."));
    if (!window.confirm(`Generate an enhanced version for ${enhanceQuote.credits} credits? The saved original will remain unchanged until you save.`)) return;
    setEnhancingImage(true);
    try {
      const res = await base44.functions.invoke('replicateGenerate', {
        method: 'compose_scene',
        model_key: chosenEnhanceModel,
        prompt: `IMAGE-TO-IMAGE REFINEMENT. The supplied reference image is the mandatory source. Edit ONLY the pictured object according to the following instruction: ${enhancePrompt.trim()}. Preserve the original object's identity, geometry, structure, colors and composition unless the instruction specifically requests a change. Do not introduce unrelated objects, scenery, people or text.`,
        reference_image_urls: [target.image_url],
        aspect_ratio: '1:1',
      });
      if (res.data?.error) throw new Error(res.data.error);
      if (!res.data?.file_url) throw new Error(t("setdesigner.editor.status.no_edited_image","No edited image returned."));
      updateSavedReference(enhanceReferenceId, { image_url: res.data.file_url, board:null, replacement: true });
      setEnhanceReferenceId(null);
      setEnhancePrompt('');
      toast.success(t("setdesigner.editor.status.enhance_ready","Enhanced draft ready. Save Reference Sheet to keep it."));
    } catch (error) { toast.error(error.message || t("setdesigner.editor.status.enhance_failed","Could not enhance reference image.")); }
    finally { setEnhancingImage(false); }
  };

  const cropObject = async (bitmap, bbox, index) => {
    const [x,y,w,h] = cropBounds(bbox,bitmap.width,bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const context = canvas.getContext('2d');
    if (!context) throw new Error(t("setdesigner.editor.status.crop_unavailable","Canvas cropping unavailable."));
    context.drawImage(bitmap, x, y, w, h, 0, 0, w, h);
    const blob = await new Promise((resolve,reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Crop failed')), 'image/png'));
    const { file_url } = await base44.integrations.Core.UploadFile({ file: new File([blob], `set-object-${index}.png`, { type:'image/png' }) });
    if (!file_url) throw new Error(t("setdesigner.editor.status.extract_store_failed","Extracted object could not be stored."));
    return file_url;
  };

  const prepareBoardCrop = async (item,index) => {
    const response=await fetch(item.source_image_url||images[0]);
    if(!response.ok)throw Error(t("setdesigner.editor.status.source_failed","The source image could not be loaded for extraction."));
    const bitmap=await createImageBitmap(await response.blob());
    try { return await cropObject(bitmap,item.bbox,index); }
    finally { bitmap.close(); }
  };

  const clipboardFor=(item,index,pending=false)=>{
    if(!item.id || (pending&&(!validBox(item.bbox)||item.source_image_url!==images[0])))return null;
    return <SetReferenceClipboard item={item} copy={referenceCopy}
      disabled={saving||extracting||analyzing||!!referenceUploadingId}
      onCopy={async()=>{
        setReferenceUploadingId(item.id);
        try{
          const image_url=item.image_url||await prepareBoardCrop(item,index);
          setReferenceCopy(copyObjectReference({...item,image_url}));
          toast.success(t('setdesigner.clipboard.ready',{fr:'Référence copiée',en:'Reference copied'})+' · '+item.name);
        }catch(e){toast.error(e.message);}
        finally{setReferenceUploadingId(null);}
      }}
      onApply={async patch=>{
        if(pending){
          setReferenceUploadingId(item.id);
          try{
            if(patch.board&&!item.image_url)patch={...patch,board:{...patch.board,crop:await prepareBoardCrop(item,index)}};
            setDetectedElements(current=>current.map(el=>el.id===item.id?{...el,...patch}:el));
            setReferencesDirty(true);
          }finally{setReferenceUploadingId(null);}
        }else updateSavedReference(item.id,patch);
        toast.success(t('setdesigner.clipboard.applied',{fr:'Copie appliquée. Enregistre le décor pour la conserver.',en:'Copy applied. Save the set to keep it.'}));
      }}/>;
  };

  const boardActions=(item,pending=false)=>({
    matches:[...savedReferenceDraft,...detectedElements].filter(row=>sharesImage(item,row)).length,
    onBoard:(change,all=false)=>{
      const update=rows=>applyDesign(rows,item,change,all);
      if(!pending||all)setSavedReferenceDraft(update);
      if(pending||all)setDetectedElements(rows=>update(rows).map(row=>
        pending&&row.id===item.id&&change.image_url?{...row,included:true}:row));
      setReferencesDirty(true);
      if(pending){
        toast.success(t('setdesigner.board.pending',{fr:'Planche prête. Clique sur « Ajouter les références sélectionnées » pour la conserver.',en:'Sheet ready. Click Add Selected References to keep it.'}));
      }else{
        toast.success(t('setdesigner.board.savedDraft',{fr:'Planche prête. Enregistre les modifications des références pour la conserver.',en:'Sheet ready. Save reference sheet changes to keep it.'}));
      }
    }
  });

  const buildReferenceSheet = () => {
    const views = savedViews(images);
    if (!views.length) throw new Error(t("setdesigner.editor.status.need_reference","Add at least one set reference image before creating the sheet."));
    const elements = compositionElements.filter((item) => item?.image_url || item?.name).map((item) => ({
      id: item.id, image_url: item.image_url || '', name: item.name || '',
      role: item.role || '', priority: item.priority || '', placement: item.placement || '',
      scale: item.scale || '', instruction: item.instruction || '',
    }));
    return {
      version: 1,
      created_at: new Date().toISOString(),
      name: name.trim(),
      description: description.trim(),
      views,
      composition_elements: elements,
      extracted_elements: savedReferenceDraft,
    };
  };

  const createReferenceSheet = async () => {
    if (!name.trim()) return toast.error(t("setdesigner.editor.status.name_first","Name the Set first."));
    if (!images[0]) return toast.error(t("setdesigner.editor.status.hero_first","Add a Hero reference first."));
    setSaveError('');
    setExtracting(true);
    try {
      const chosen = detectedElements.filter(item => item.included !== false);
      if (chosen.some(item => item.source_image_url !== images[0] && !item.replacement && !item.image_url))
        throw new Error(t("setdesigner.editor.status.different_source","A reference has a different source image. Select it again."));
      if (!chosen.length) throw new Error(t("setdesigner.editor.status.select_object","Select at least one object from the image first."));
      if (chosen.some(item => !item.name?.trim())) throw new Error(t("setdesigner.editor.status.name_objects","Name each selected element before saving."));
      if (chosen.some(item=>!validBox(item.bbox))) throw new Error(t("setdesigner.editor.status.invalid_box","Invalid bounding box; correct the selected element."));
      const extracted = [];
      // Decode the master once, even when a full inventory is selected.
      let bitmap;
      try {
        for (const [index,item] of chosen.entries()) {
          let url = item.image_url;
          if (!url || (item.source_image_url !== images[0] && !item.replacement)) {
            if (!bitmap) {
              const response = await fetch(images[0]);
              if (!response.ok) throw new Error(t("setdesigner.editor.status.source_failed","The source image could not be loaded for extraction."));
              bitmap = await createImageBitmap(await response.blob());
            }
            url = await cropObject(bitmap,item.bbox,index);
          }
          extracted.push({ ...item, source_image_url: images[0], image_url: url });
        }
      } finally { bitmap?.close(); }
      // Existing saved references (including their edited images) are authoritative.
      // New selections are added without regenerating or replacing old crops.
      const existing = savedReferenceDraft;
      const existingIds = new Set(existing.map(item => item.id));
      const additions = extracted.filter(item => !existingIds.has(item.id));
      const pending=detectedElements.filter(item=>item.included===false);
      const sheet=updatedSheet({...referenceSheet,...buildReferenceSheet()},[...existing,...additions],pending);
      return await handleSave(sheet);
    } catch (error) { toast.error(error.message || t("setdesigner.editor.status.extraction_failed","Reference sheet extraction failed.")); }
    finally { setExtracting(false); }
  };

  const openPass=session=>{
    if(hasEdits||!projectId||baseline.current?.images?.[0]!==heroImage||
      (session.wall?(baseline.current.images[wallSlotsByLabel[session.wall.label]]||null)!==session.wall.current:heroImage!==session.group.source)){
      toast.error(t('setdesigner.pass.saveFirst',{fr:'Enregistre le décor avant cette passe.',en:'Save the set before this pass.'}));
      return;
    }
    request.current++;
    setSaveError('');
    const chain=passChain(referenceSheet?.master_passes||[],session.group.source);
    setPassSession({...session,materials:materialsFor(session.wall?.label||'Hero'),original:chain[0]?.base||session.group.source,revision:baseline.current.updated_date});
  };

  const applyMasterColor=async(blob,settings)=>{
    const file=new File([blob],'master-color.png',{type:'image/png'});
    const stored=await base44.integrations.Core.UploadFile({file,saveToVault:false});
    if(!stored?.file_url||stored.error)throw Error('PNG');
    return approvePass({kind:'color',settings,url:stored.file_url,base:passSession.group.source,
      name:t('setdesigner.color.history',{fr:'Étalonnage',en:'Color grade'}),at:new Date().toISOString()});
  };

  const approvePass=pass=>{
    if(passSession.revision!==baseline.current?.updated_date||hasEdits||saving||viewBusy)throw Error(conflict);
    if(passSession.wall){
      const next=approveWall(images,viewVariants,passSession.wall,pass);
      if(!next)throw Error(conflict);
      return handleSave(null,null,next);
    }
    const next=nextMaster(images,{...referenceSheet,view_variants:viewVariants},pass);
    if(!next)throw Error(conflict);
    return handleSave(next.sheet,next.images);
  };

  const replaceView = async edit => {
    if(hasEdits || !name.trim()){
      toast.error(t('setdesigner.walls.saveFirst',{fr:'Enregistre tes modifications avant de remplacer une image.',en:'Save your changes before replacing an image.'}));
      return false;
    }
    const sheet=updatedSheet({...referenceSheet,view_variants:viewVariants},savedReferenceDraft,detectedElements);
    const next=replaceSetView(images,sheet,edit,t('setdesigner.walls.imported',{fr:'Image importée',en:'Imported image'}));
    if(!next){toast.error(conflict);return false;}
    return handleSave(next.sheet,null,null,next.images);
  };

  const handleSave = async (newSheet = null,masterImages = null,wallUpdate = null,replacementImages = null) => {
    if(geometryDraft!==null&&!validGeometry(geometry)){
      toast.error(t('setdesigner.geometry.check',{fr:'Vérifie les mesures dans Géométrie du décor.',en:'Check measurements in Set geometry.'}));
      return null;
    }
    if(materialBusy)return null;
    request.current++;
    setSaveError('');
    setSaving(true);
    try {
      const saveImages=replacementImages??wallUpdate?.images??masterImages??images;
      const payload = {
        user_email: userEmail,
        name: name.trim(),
        description: description.trim(),
        tags,
        images:saveImages,
        composition_elements: compositionElements,
        reference_sheet: { ...(newSheet ?? referenceSheet ?? {}), ...(geometryDraft!==null?{geometry}:{}), ...(materialDraft!==null?{materials}:{}), views:savedViews(saveImages), ...(groupDraft!==null?{reference_groups:groupDraft}:{}), view_variants: (masterImages||replacementImages)?newSheet.view_variants:(wallUpdate?.variants??viewVariants), zone_shots: zoneShots },
        updated_date: new Date().toISOString(),
      };

      let saved;
      if (projectId) {
        let update=supabase.from('set_designer_project').update(payload).eq('id',projectId);
        if(baseline.current?.updated_date)update=update.eq('updated_date',baseline.current.updated_date);
        const {data,error}=await update.select('*').maybeSingle();
        if(error)throw error;
        if(!data)throw Error(conflict);
        saved = data;
      } else {
        const { data, error } = await supabase
          .from('set_designer_project')
          .insert(payload)
          .select('*')
          .single();
        if (error) throw error;
        saved = data;
        setProjectId(data.id);
      }

      if(replacementImages&&(
        JSON.stringify(saved.images)!==JSON.stringify(replacementImages)||
        !confirmedViewHistory(newSheet,saved.reference_sheet)))throw Error(conflict);
      if(wallDirty&&['Hero','Left','Right','Reverse'].some(label=>{
        const i=wallSlotsByLabel[label];
        return (label!=='Hero'&&(saved.images?.[i]||null)!==(payload.images[i]||null))||
          saved.reference_sheet?.view_variants?.[label]?.night!==payload.reference_sheet.view_variants[label]?.night;
      }))throw Error(conflict);
      if(geometryDraft!==null&&!confirmedGeometry(geometry,saved.reference_sheet))throw Error(conflict);
      if(materialDraft!==null&&!confirmedMaterials(materials,saved.reference_sheet))throw Error(conflict);
      if((layoutDirty||wallUpdate)&&!confirmedConstruction(wallUpdate?.variants??viewVariants,saved.reference_sheet))throw Error(conflict);
      if(wallUpdate){
        const url=wallUpdate.images[wallUpdate.index];
        if(saved.images?.[0]!==images[0]||saved.images?.[wallUpdate.index]!==url||
          saved.reference_sheet?.view_variants?.[passSession.wall.label]?.passes?.at(-1)?.url!==url)throw Error(conflict);
        setImages(saved.images);
        setViewVariants(saved.reference_sheet.view_variants);
        setReferenceSheet(saved.reference_sheet);
      }
      if(masterImages&&(saved.images?.[0]!==masterImages[0]||
        !confirmedGroups(newSheet.reference_groups,saved.reference_sheet)||
        saved.reference_sheet?.master_passes?.at(-1)?.url!==masterImages[0]))throw Error(conflict);
      if(groupDraft!==null&&!confirmedGroups(groupDraft,saved?.reference_sheet))
        throw Error(t('setdesigner.groups.failed',{fr:'Les groupes n’ont pas été confirmés. Garde le décor ouvert.',en:'Groups were not confirmed. Keep this set open.'}));
      if(newSheet){
        if(!confirmedReferences(newSheet,saved?.reference_sheet))
          throw Error(t('setdesigner.inventory.notConfirmed',{
            fr:'Le serveur n’a pas confirmé les références. Garde cette page ouverte et réessaie.',
            en:'The server did not confirm the references. Keep this page open and try again.'
          }));
        setReferenceSheet(saved.reference_sheet);
        setSavedReferenceDraft(saved.reference_sheet.extracted_elements);
        setDetectedElements(saved.reference_sheet.pending_elements);
        setReferencesDirty(false);
      }
      if(groupDraft!==null){
        setReferenceSheet(saved.reference_sheet);
        setGroupDraft(null);
      }
      if(masterImages||replacementImages){
        setImages(saved.images);
        setViewVariants(saved.reference_sheet.view_variants);
      }
      if(layoutDirty){
        for(const label of ['Left','Right','Reverse']){
          const expected=viewVariants[label]?.layout;
          const actual=saved.reference_sheet?.view_variants?.[label]?.layout;
          if((expected?.length??-1)!==(actual?.length??-1)||expected?.some(({key,layer},i)=>
            actual[i]?.key!==key||actual[i]?.layer!==layer))throw Error(conflict);
        }
        setLayoutDirty(false);
      }
      if(geometryDraft!==null||materialDraft!==null){
        setGeometryDraft(null);
        setMaterialDraft(null);
        setReferenceSheet(saved.reference_sheet);
      }
      baseline.current=saved;
      qc.invalidateQueries({ queryKey: ['setDesignerProjects'] });
      onSaved?.(saved);
      toast.success(replacementImages?t('setdesigner.walls.replaced',{fr:'Image remplacée et décor enregistré.',en:'Image replaced and set saved.'}):masterImages?t('setdesigner.pass.approved',{fr:'Passe validée et maître enregistré.',en:'Pass approved and master saved.'}):newSheet ? t("setdesigner.editor.status.sheet_saved","Set reference sheet created and saved") : projectId ? t("setdesigner.editor.status.set_updated","Set updated") : t("setdesigner.editor.status.set_saved","Set saved"));
      return saved;
    } catch (error) {
      setSaveError(error?.message || t('setdesigner.editor.status.set_save_failed','Set could not be saved. Try again.'));
      console.error('Set Designer project save failed', error);
      toast.error(error?.message || t("setdesigner.editor.status.set_save_failed","Set could not be saved. Try again."));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const downloadImage = async (url, role) => {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Download failed (${response.status})`);
      const blob = await response.blob();
      const extension = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
      const safeSetName = (name.trim() || 'set').replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '') || 'set';
      const safeRole = String(role || 'image').replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '') || 'image';
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `${safeSetName}-${safeRole}.${extension}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      console.error('Set image download failed', error);
      toast.error(t("setdesigner.editor.status.download_failed","Image could not be downloaded."));
    }
  };

  const heroImage = images[0];
  const inventoryFor=label=>{
    const sheet=materialInventory(referenceSheet,materials,label);
    return {guides:boardGuides(sheet,heroImage),continuity:setContinuity(sheet,heroImage)};
  };
  const referenceCount = images.filter(Boolean).length;
  const archive=[
    ...extraSlots.flatMap(index=>{
      const role=IMAGE_ROLES[index];
      return [{url:images[index],index},{url:viewVariants[role]?.night}];
    }),
    ...(!heroImage?[3,4,2].map(index=>({url:images[index],index})):[]),
    ...zoneShots.flatMap(shot=>[shot.day,shot.night].map(url=>({url,name:shot.label})))
  ].filter(item=>item.url);

  return (
    <motion.div
      className={`fixed z-[100] flex flex-col overflow-y-auto bg-[#202328] text-white ${embedded ? 'top-14 right-0 bottom-[var(--bottom-nav-height)] left-0 lg:left-[var(--studio-toolbar-width)]' : 'inset-0'}`}
      initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
      transition={{ type: 'spring', damping: 30, stiffness: 300 }}
    >
      <div className="flex min-h-screen flex-col bg-[#202328] text-white">
        <div className="sticky top-0 z-10 flex min-h-16 items-center justify-between border-b border-white/10 bg-[#17191d]/95 px-5 py-3 backdrop-blur">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#23c7be]">{t('setdesigner.workspace.brand', 'Set Designer')}</p>
            <h2 className="text-xl font-black text-white">{projectId ? t('setdesigner.editor.edit', 'Edit your set') : t('setdesigner.editor.create', 'Create a set')}</h2>
          </div>
          <button disabled={saving||extracting||analyzing||!!referenceUploadingId} onClick={()=>{
            if(!hasEdits||window.confirm(t('setdesigner.inventory.leave',{fr:'Quitter sans enregistrer les références modifiées ?',en:'Leave without saving reference changes?'})))onClose();
          }} className="border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-black text-white hover:bg-white/10">{embedded ? t('setdesigner.editor.my_sets', 'My Sets') : <X size={20} />}</button>
        </div>

        <div className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-5 pb-28 sm:px-5">
          {heroImage&&<button type="button" className="flex items-center gap-2 text-sm font-semibold text-teal-200 hover:underline"
            onClick={()=>sheetRef.current?.scrollIntoView({block:'start'})}>
            <Sparkles size={16}/>{t('setdesigner.inventory.jump',{fr:'Analyser le décor et placer les objets',en:'Analyze set and place objects'})}
          </button>}
          {heroImage&&<button type="button" disabled={viewBusy||saving||extracting||analyzing||!!referenceUploadingId}
            onClick={()=>openPass({color:true,group:{source:heroImage}})}
            className="rounded border border-teal-300/50 px-4 py-2 text-sm font-semibold text-teal-200 disabled:opacity-40">
            {t('setdesigner.color.title',{fr:'Corriger les couleurs',en:'Correct colors'})}
          </button>}
          {passSession?.color?<SetColorDialog source={passSession.group.source} original={passSession.original} master
            onApply={applyMasterColor} onClose={()=>setPassSession(null)} saveError={saveError}/>:
            passSession&&<SetMasterPass session={passSession} onApprove={approvePass} onClose={()=>setPassSession(null)} saveError={saveError}/>}
          <SetGeometry geometry={geometry} onChange={setGeometryDraft} dirty={geometryDraft!==null} onSave={saveProject}
            disabled={viewBusy||materialBusy||saving||extracting||analyzing||!!referenceUploadingId}/>
          <SetMaterials userEmail={userEmail} config={materials} items={savedReferenceDraft}
            onChange={setMaterialDraft} onBusy={setMaterialBusy} onSave={saveProject} dirty={materialDraft!==null}
            disabled={viewBusy||materialBusy||saving||extracting||analyzing||!!referenceUploadingId}/>
          {heroImage&&<SetGroups onPass={openPass} history={referenceSheet?.master_passes} source={heroImage} items={savedReferenceDraft}
            groups={groupDraft??referenceSheet?.reference_groups??[]} onChange={setGroupDraft}
            dirty={hasEdits||baseline.current?.images?.[0]!==heroImage} onSave={saveProject} disabled={viewBusy||saving||extracting||analyzing||!!referenceUploadingId}/>}
          <SetGeneratorPanel userEmail={userEmail} onReplaceView={replaceView} saveFirst={hasEdits||!name.trim()}
            replaceBusy={extracting||analyzing||!!referenceUploadingId||newReferenceGenerating||newReferenceUploading}
            onMasterColor={()=>openPass({color:true,group:{source:heroImage}})}
            savedProject={baseline.current} onSaveView={saveProject} builderLabel={wallLabel} geometry={geometry} materialsFor={materialsFor} materialBusy={materialBusy} onBuildWall={showBuilder} library={savedReferenceDraft} saving={saving} onLayoutChange={changeWallLayout} onBusy={setViewBusy} inventoryFor={inventoryFor} name={name} description={description} setDescription={setDescription} images={images} setImages={setImages} viewVariants={viewVariants} setViewVariants={setViewVariants} onDownload={downloadImage} onVault={setVaultSaveUrl} onRemove={removeImage} compositionElements={compositionElements}>
          {(edges,colorTools)=>wallLabel&&heroImage&&<div className="scroll-mt-20" ref={builderRef}>
            <SetWallBuilder colorTools={colorTools} edges={edges} geometry={geometry} key={wallLabel} label={wallLabel} images={images} variant={viewVariants[wallLabel]}
              items={savedReferenceDraft} composition={compositionElements}
              groups={(groupDraft??referenceSheet?.reference_groups??[]).filter(g=>g.source===heroImage)}
              onChange={construction=>{
                setViewVariants(prev=>({...prev,[wallLabel]:{...prev[wallLabel],construction}}));
                setLayoutDirty(true);
              }}
              onClose={()=>setWallLabel('')} onPass={openPass} onSave={saveProject}
              onLibrary={()=>savedSection.current?.scrollIntoView({block:'start'})}
              disabled={viewBusy||saving||extracting||analyzing||!!referenceUploadingId||newReferenceGenerating||newReferenceUploading}
              dirty={hasEdits||!projectId||baseline.current?.images?.[0]!==heroImage||
                (baseline.current?.images?.[wallSlotsByLabel[wallLabel]]||null)!==(images[wallSlotsByLabel[wallLabel]]||null)}/>
          </div>}
          </SetGeneratorPanel>

          <details key={heroImage ? 'master-ready' : 'master-empty'} defaultOpen={!heroImage} className="border border-white/10 bg-[#17191d]">
            <summary className="cursor-pointer p-4 text-sm font-black uppercase tracking-wider text-[#23c7be]">{t('setdesigner.details.heading', 'Master Set Details & Creative Direction')} — {heroImage ? t('setdesigner.details.expand', 'Expand to edit') : t('setdesigner.details.required', 'Required for creation')}</summary>
          <section className="overflow-hidden border-t border-white/10 bg-[#17191d]">
            <div className="grid lg:grid-cols-[1.35fr_0.65fr]">
              <div className="relative min-h-[360px] border-b border-white/10 bg-[#0d0f12] lg:min-h-[520px] lg:border-b-0 lg:border-r">
                {heroImage ? (
                  <img src={heroImage} alt="Set hero reference" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
                    <div className="mb-5 flex h-16 w-16 items-center justify-center border border-[#23c7be]/30 bg-[#23c7be]/10 text-[#23c7be]"><Camera size={28} /></div>
                    <h3 className="text-2xl font-black">{t("setdesigner.editor.hero.headline","Build the world before the shot.")}</h3>
                    <p className="mt-2 max-w-md text-sm leading-6 text-white/45">{t("setdesigner.editor.hero.description","Start from scratch or use references, then define the visual language of the location so every shot belongs to the same world.")}</p>
                  </div>
                )}
                <div className="absolute left-4 top-4 border border-white/15 bg-black/70 px-3 py-2 backdrop-blur">
                  <p className="text-[9px] font-black uppercase tracking-[0.18em] text-[#23c7be]">{t("setdesigner.editor.hero.label","Hero Reference")}</p>
                  <p className="text-[11px] text-white/65">{heroImage ? t('setdesigner.editor.hero.anchor', 'Image 1 anchors the set') : t('setdesigner.editor.hero.none', 'No image selected yet')}</p>
                </div>
                <div className="absolute bottom-4 left-4 right-4 flex flex-wrap gap-2">
                  {referenceCount < 8 && <label className="flex cursor-pointer items-center gap-2 bg-[#23c7be] px-4 py-2.5 text-xs font-black text-[#071211] transition hover:bg-[#35d8cf]"><Upload size={14} />{t("setdesigner.editor.hero.import","Import reference")}<input type="file" accept="image/*" className="hidden" onChange={handleUpload} /></label>}
                  {referenceCount < 8 && <button type="button" onClick={() => setVaultPickerOpen(true)} className="flex items-center gap-2 border border-white/15 bg-black/65 px-4 py-2.5 text-xs font-bold text-white backdrop-blur hover:bg-black/80"><Bookmark size={14} />{t('setdesigner.walls.vault',{fr:'Voûte',en:'Vault'})}</button>}
                  <button type="button" onClick={() => setOloPickerOpen(true)} className="flex items-center gap-2 border border-[#23c7be]/35 bg-black/65 px-4 py-2.5 text-xs font-bold text-[#8ee9e4] backdrop-blur hover:bg-black/80"><ShoppingBag size={14} />{t("setdesigner.editor.hero.assets","Assets Shop")}</button>
                </div>
              </div>

              <div className="space-y-5 p-5 sm:p-6">
                <div>
                  <div className="mb-2 flex items-center gap-2 text-[#23c7be]"><Sparkles size={16} /><span className="text-[10px] font-black uppercase tracking-[0.18em]" >{t('setdesigner.editor.hero.brief', 'Creative brief')}</span></div>
                  <input value={name} onChange={e => setName(e.target.value)} placeholder={t("setdesigner.editor.hero.name_placeholder","Name this world — e.g. Glass House at Midnight")} className="w-full border-0 border-b border-white/15 bg-transparent px-0 py-3 text-2xl font-black text-white outline-none placeholder:text-white/25 focus:border-[#23c7be]" />
                  <textarea value={description} onChange={e => setDescription(e.target.value)} placeholder={t("setdesigner.editor.hero.description_placeholder","Describe the place as a director would: architecture, atmosphere, story, textures, what the camera should feel...")} rows={9} className="mt-4 w-full resize-none border border-white/10 bg-black/25 px-4 py-4 text-sm leading-6 text-white outline-none placeholder:text-white/25 focus:border-[#23c7be]" />
                </div>
                <div className="border-t border-white/10 pt-4">
                  <p className="text-[10px] font-black uppercase tracking-[0.14em] text-white/45">{t("setdesigner.editor.hero.tags","Production tags")}</p>
                  <form onSubmit={addTag} className="mt-2 flex gap-2">
                    <input value={tagInput} onChange={e => setTagInput(e.target.value)} placeholder={t("setdesigner.editor.hero.tag_placeholder","interior, palace, runway...")} className="min-w-0 flex-1 border border-white/10 bg-black/25 px-3 py-2.5 text-xs text-white outline-none placeholder:text-white/25 focus:border-[#23c7be]" />
                    <button type="submit" disabled={!tagInput.trim()} className="border border-white/10 bg-white/[0.05] px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10 disabled:text-white/25">{t("setdesigner.editor.hero.add","Add")}</button>
                  </form>
                  {tags.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{tags.map(tag => <span key={tag} className="flex items-center gap-1.5 border border-[#23c7be]/25 bg-[#23c7be]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#8ee9e4]">{tag}<button type="button" onClick={() => removeTag(tag)} className="hover:text-white"><X size={11} /></button></span>)}</div>}
                </div>
              </div>
            </div>
          </section>

          <section className="overflow-hidden border border-white/10 bg-[#111417] shadow-[0_28px_70px_rgba(0,0,0,.24)]">
            <div className="relative border-b border-white/10 px-5 py-6 sm:px-7 sm:py-7">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_35%,rgba(35,199,190,.12),transparent_28%),linear-gradient(120deg,rgba(255,255,255,.025),transparent_50%)]" />
              <div className="relative flex items-start gap-4">
                <div className="flex h-11 w-11 items-center justify-center border border-[#23c7be]/45 bg-[#071618] text-[#23c7be] shadow-[inset_0_0_24px_rgba(35,199,190,.08)]"><Eye size={19} /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-black uppercase tracking-[0.28em] text-[#23c7be]">{t("setdesigner.editor.creative.title","Creative Direction")}</p>
                  <h3 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-[28px]">{t("setdesigner.editor.creative.headline","Give the set a visual language")}</h3>
                  <p className="mt-1.5 max-w-2xl text-xs leading-5 text-white/42">{t("setdesigner.editor.creative.description","Every choice is written into the production brief above, so it stays attached to the set.")}</p>
                </div>
                <div className="hidden border-l border-white/10 pl-5 text-right lg:block">
                  <p className="text-[9px] font-bold uppercase tracking-[0.34em] text-white/25">Sckript</p>
                  <p className="mt-1 text-[10px] font-black uppercase tracking-[0.24em] text-white/55">{t('setdesigner.workspace.brand', 'Set Designer')}</p>
                  <span className="mt-3 ml-auto block h-px w-10 bg-[#b9a06a]/70" />
                </div>
              </div>
            </div>
            <div className="grid gap-x-8 gap-y-8 p-5 sm:p-7 xl:grid-cols-2">
              <ChoiceGroup label="Direction" options={CREATIVE_PRESETS} value={readBriefField(description, 'Direction')} onChange={value => setCreativeField('Direction', value)} />
              <ChoiceGroup label="Era" options={ERA_OPTIONS} value={readBriefField(description, 'Era')} onChange={value => setCreativeField('Era', value)} />
              <ChoiceGroup label="Lighting" options={LIGHTING_OPTIONS} value={readBriefField(description, 'Lighting')} onChange={value => setCreativeField('Lighting', value)} />
              <ChoiceGroup label="Time of day" options={TIME_OPTIONS} value={readBriefField(description, 'Time of day')} onChange={value => setCreativeField('Time of day', value)} />
              <ChoiceGroup label="Weather / Atmosphere" options={WEATHER_OPTIONS} value={readBriefField(description, 'Weather')} onChange={value => setCreativeField('Weather', value)} />
              <ChoiceGroup label="Image treatment" options={REALISM_OPTIONS} value={readBriefField(description, 'Image treatment')} onChange={value => setCreativeField('Image treatment', value)} />
            </div>
            <div className="grid gap-4 border-t border-white/10 bg-black/10 p-5 sm:grid-cols-2 sm:p-7">
              <div><label className="mb-2 block text-[10px] font-black uppercase tracking-[0.18em] text-white/45">{t("setdesigner.editor.creative.architecture","Architecture / spatial idea")}</label><input value={readBriefField(description, 'Architecture')} onChange={e => setCreativeField('Architecture', e.target.value)} placeholder={t("setdesigner.editor.creative.architecture_example","Brutalist atrium, narrow Paris apartment...")} className="w-full border border-white/10 bg-[#0c0f11] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#23c7be]" /></div>
              <div><label className="mb-2 block text-[10px] font-black uppercase tracking-[0.18em] text-white/45">{t("setdesigner.editor.creative.materials","Materials / palette")}</label><input value={readBriefField(description, 'Materials')} onChange={e => setCreativeField('Materials', e.target.value)} placeholder={t("setdesigner.editor.creative.materials_example","smoked glass, wet concrete, teal accents...")} className="w-full border border-white/10 bg-[#0c0f11] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#23c7be]" /></div>
            </div>
          </section>

          </details>

          <CompositionElementsPanel userEmail={userEmail} elements={compositionElements} setElements={setCompositionElements} />

          {!!archive.length&&<details className="rounded border border-white/15 bg-[#17191d] p-4">
            <summary className="cursor-pointer text-sm font-semibold text-white/75">
              {t('setdesigner.walls.archive',{fr:'Images complémentaires conservées',en:'Saved additional images'})} · {archive.length}
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {archive.map(({url,index,name:caption},i)=><div key={url+i} className="space-y-2 rounded bg-black/25 p-2">
                <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={caption||name} loading="lazy" className="aspect-video w-full object-contain"/></a>
                {caption&&<p className="text-sm">{caption}</p>}
                <div className="flex flex-wrap gap-3 text-xs text-teal-200">
                  <button type="button" onClick={()=>downloadImage(url,'archive-'+(i+1))}>{t('setdesigner.walls.download',{fr:'Télécharger',en:'Download'})}</button>
                  <button type="button" onClick={()=>setVaultSaveUrl(url)}>{t('setdesigner.walls.vault',{fr:'Voûte',en:'Vault'})}</button>
                  {index!=null&&<button type="button" onClick={()=>removeImage(index)}>{t('setdesigner.walls.remove',{fr:'Retirer',en:'Remove'})}</button>}
                </div>
              </div>)}
            </div>
          </details>}
          {uploading&&<p role="status">{t('setdesigner.editor.board.adding','Adding reference...')}</p>}

          <section ref={sheetRef} className="scroll-mt-20 border border-white/10 bg-[#17191d] p-4 sm:p-5">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#23c7be]">{t("setdesigner.editor.sheet.title",{fr:'Fiche de référence du décor',en:'Set Reference Sheet'})}</p>
            <h3 className="mt-1 text-lg font-bold text-white">{t("setdesigner.editor.sheet.headline",{fr:'Choisissez les éléments à extraire',en:'Select exactly what you want to extract'})}</h3>
            <p className="mt-1 text-xs text-white/50">{t("setdesigner.editor.sheet.help","Draw a rectangle on the Hero image to add a new element. Already saved references keep their edited images and can be changed separately below.")}</p>
            {!!referenceSheet?.extracted_elements?.length && <button type="button"
              className="mt-3 text-sm font-bold text-teal-200 underline" onClick={()=>savedSection.current?.scrollIntoView({block:'start'})}>
              {t('setdesigner.inventory.savedCount',{fr:'Voir les objets enregistrés',en:'View saved objects'})} · {referenceSheet.extracted_elements.length}
            </button>}
            <AnalyzeSet source={heroImage} existing={[...savedReferenceDraft,...detectedElements]}
              busy={analyzing} setBusy={setAnalyzing} disabled={extracting||saving||!!referenceUploadingId}
              onAdd={items=>{setDetectedElements(current=>[...current,...items]);setReferencesDirty(true);}}/>
            {images[0] ? (
              <div className="mt-4">
                {redraw && <div className="mb-2 flex items-center gap-3 text-sm text-teal-200" role="status">
                  <strong>{t('setdesigner.inventory.drawFor',{fr:'Tracez le cadre pour',en:'Draw a box for'})} {redraw.name}</strong>
                  <button type="button" className="underline" onClick={()=>setRedrawId(null)}>{t('setdesigner.inventory.cancel',{fr:'Annuler',en:'Cancel'})}</button>
                </div>}
                <div
                  role="group" aria-label={t('setdesigner.editor.shop.select_region', 'Select object regions on the set image')}
                  className="relative w-full max-w-5xl cursor-crosshair select-none overflow-hidden border border-white/20 bg-black"
                  style={{ touchAction: 'none' }}
                  onPointerDown={beginSelection}
                  onPointerMove={moveSelection}
                  onPointerUp={finishSelection}
                  onPointerCancel={() => { selectionStartRef.current=null; setSelectionPreview(null); }}
                >
                  <img src={images[0]} alt="Hero set reference: drag to select an object" className="block h-auto w-full pointer-events-none" draggable={false} />
                  {detectedElements.filter(item => item.included !== false && item.source_image_url === images[0]).map((item, i) => {
                    const [l,topCoord,r,b] = item.bbox || [0,0,0,0];
                    return <div key={item.id} className="pointer-events-none absolute border border-[#23c7be]/65 bg-[#23c7be]/10" style={{
                      left:`${l/10}%`,top:`${topCoord/10}%`,width:`${(r-l)/10}%`,height:`${(b-topCoord)/10}%`,
                    }}><span className="absolute left-0 top-0 bg-black/80 px-1 text-[10px] text-white">{item.name || `Selection ${i+1}`}</span></div>;
                  })}
                  {selectionPreview && <div className="pointer-events-none absolute border-2 border-[#23c7be] bg-[#23c7be]/20" style={{
                    left:`${selectionPreview[0]/10}%`,top:`${selectionPreview[1]/10}%`,
                    width:`${(selectionPreview[2]-selectionPreview[0])/10}%`,height:`${(selectionPreview[3]-selectionPreview[1])/10}%`,
                  }} />}
                </div>
                <p className="mt-2 text-xs text-white/45">{t("setdesigner.editor.sheet.new_only","Select only NEW objects here. Existing saved references and their edits are preserved below.")}</p>
              </div>
            ) : <p className="mt-3 text-xs text-white/45">{t("setdesigner.editor.sheet.no_hero","Add a Hero set image to begin selecting objects.")}</p>}
            {!!detectedElements.length && <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-white/65" >{detectedElements.length} {t("setdesigner.editor.sheet.selected","selected regions")}</p>
                <button type="button" onClick={() => {
                  if (window.confirm(t("setdesigner.editor.sheet.confirm_clear","Clear the current selections? The saved reference sheet will remain unchanged until you save."))) {
                    setDetectedElements([]); setReferencesDirty(true);
                  }
                }} className="border border-white/15 px-3 py-1.5 text-xs text-white/70 hover:text-white">{t("setdesigner.editor.sheet.clear","Clear selections")}</button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {detectedElements.map((item, index) => {

                  return <div key={item.id} className={`min-w-0 space-y-2 border border-white/15 p-3 ${item.bbox && item.included === false ? 'opacity-50' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs text-white"><input type="checkbox" disabled={!item.bbox} checked={item.included !== false} onChange={event => { setReferencesDirty(true); setDetectedElements(current => current.map(el => el.id === item.id ? { ...el, included: event.target.checked } : el)); }} / >{t("setdesigner.editor.sheet.include",{fr:'Inclure',en:'Include'})}</label>
                      <button type="button" onClick={() => { setReferencesDirty(true); setDetectedElements(current => current.filter(el => el.id !== item.id)); }} className="text-xs text-red-300/75 hover:text-red-300">{t("setdesigner.editor.sheet.remove","Remove")}</button>
                    </div>
                    <input value={item.name} placeholder={`${t("setdesigner.editor.sheet.name_selection","Name selection")} ${index+1}`} aria-label={`${t("setdesigner.editor.sheet.selection","Selection")} ${index+1} name`} onChange={event => { setReferencesDirty(true); setDetectedElements(current => current.map(el => el.id === item.id ? { ...el, name: event.target.value } : el)); }} className="w-full border border-white/15 bg-black px-2 py-2 text-xs text-white" />
                    {item.bbox && <SetObjectSheet item={item} source={item.source_image_url || images[0]}
                      disabled={saving||extracting||analyzing||!!referenceUploadingId||item.source_image_url!==images[0]}
                      prepareCrop={()=>prepareBoardCrop(item,index)} {...boardActions(item,true)}/>}
                    {clipboardFor(item,index,true)}
                    <ObjectPlacement item={item} onOpen={refreshReferences} onChange={patch=>{
                      setReferencesDirty(true);
                      setDetectedElements(current=>current.map(el=>el.id===item.id?{...el,...patch}:el));
                    }}/>
                    {item.source_image_url===images[0]&&<button type="button"
                      className="min-h-10 rounded border border-teal-300/40 px-3 text-sm text-teal-200"
                      onClick={()=>{setRedrawId(item.id);sheetRef.current?.scrollIntoView({block:'start'});}}>
                      {item.bbox?t('setdesigner.inventory.redraw',{fr:'Redessiner le cadre',en:'Redraw box'})
                        :t('setdesigner.inventory.draw',{fr:'Tracer le cadre manquant',en:'Draw missing box'})}
                    </button>}
                    {item.bbox&&<div className="grid grid-cols-4 gap-1">
                      {['L','T','R','B'].map((label, coordinate) => <label key={label} className="text-[10px] text-white/45">{label}<input type="number" min="0" max="1000" value={item.bbox?.[coordinate] ?? 0} onChange={event => { setReferencesDirty(true); setDetectedElements(current => current.map(el => el.id === item.id ? { ...el, bbox: el.bbox.map((v,i) => i===coordinate ? Math.max(0,Math.min(1000,Number(event.target.value))) : v), image_url:'', board:null, replacement:false } : el)); }} className="mt-1 w-full border border-white/15 bg-black px-1 py-1 text-xs text-white" /></label>)}
                    </div>}
                  </div>;
                })}
              </div>
              <button type="button" onClick={saveProject} disabled={analyzing || extracting || saving || Boolean(referenceUploadingId) || !detectedElements.some(item => item.included !== false)}
                className="inline-flex items-center gap-2 bg-[#23c7be] px-4 py-2.5 text-xs font-bold text-[#071211] disabled:opacity-40">
                {extracting ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                {t("setdesigner.editor.sheet.add_selected",{fr:'Ajouter les références sélectionnées',en:'Add Selected References'})}
              </button>
            </div>}
            {(referenceSheet||heroImage) && <div ref={savedSection} className="scroll-mt-20 mt-4 space-y-3 border-t border-white/10 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-white/70" >{t("setdesigner.editor.sheet.saved","Saved Reference Sheet")} · {savedReferenceDraft.length} {t("setdesigner.editor.sheet.objects","objects")}</p>
                  <p className="mt-1 text-xs text-white/40">{t("setdesigner.editor.sheet.edit_help","Edit each saved image here, not in the object selection above. Changes are saved only when you confirm.")}</p>
                </div>
                <button type="button" onClick={saveProject} disabled={analyzing || extracting || saving || Boolean(referenceUploadingId) || !referencesDirty}
                  className="bg-[#23c7be] px-3 py-2 text-xs font-bold text-black disabled:opacity-40">
                  {saving ? t("setdesigner.editor.sheet.saving","Saving…") : t("setdesigner.editor.sheet.save_changes","Save Reference Sheet Changes")}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                {wallLabel&&<button type="button" className="text-sm text-teal-200 underline" onClick={()=>showBuilder(wallLabel)}>
                  {t('setdesigner.walls.return',{fr:'Retour au plan du mur',en:'Back to wall plan'})}
                </button>}
                <span className="mr-2 text-xs font-semibold text-white/65">{t("setdesigner.editor.sheet.add_reference","Add Reference")}</span>
                <label className="cursor-pointer border border-white/20 px-3 py-2 text-xs text-white hover:bg-white/10">
                  {newReferenceUploading ? t("setdesigner.editor.sheet.uploading","Uploading…") : t("setdesigner.editor.sheet.upload","Upload")}
                  <input type="file" accept="image/*" disabled={newReferenceUploading || saving} className="hidden" onChange={uploadExternalReference} />
                </label>
                <button type="button" onClick={() => setReferenceSource('vault')} className="border border-white/20 px-3 py-2 text-xs text-white hover:bg-white/10">{t("setdesigner.editor.sheet.my_vault","My Vault")}</button>
                <button type="button" onClick={() => setReferenceSource('shop')} className="border border-white/20 px-3 py-2 text-xs text-white hover:bg-white/10" >{t('setdesigner.editor.shop.assets_label', 'Assets Shop')}</button>
                <button type="button" onClick={() => { setReferenceSource(current => current === 'prompt' ? null : 'prompt'); setNewReferenceModel(''); }} className="border border-[#23c7be]/50 px-3 py-2 text-xs text-[#8ee9e4] hover:bg-[#23c7be]/10">{t("setdesigner.editor.sheet.create_prompt","Create with Prompt")}</button>
              </div>
              {referenceSource === 'prompt' && <div className="space-y-3 border border-white/15 bg-black/25 p-4">
                <label className="block text-xs text-white/60" >{t("setdesigner.editor.sheet.describe","Describe the new object or reference")}
                  <textarea rows={3} value={newReferencePrompt} onChange={event => setNewReferencePrompt(event.target.value)} placeholder={t("setdesigner.editor.sheet.prompt_example","A white porcelain place setting, silver flatware, neutral grey backdrop…")} className="mt-2 w-full border border-white/20 bg-black p-3 text-sm text-white" />
                </label>
                <label className="block text-xs text-white/60" >{t("setdesigner.editor.sheet.image_model","Image model")}
                  <select value={chosenNewReferenceModel} onChange={event => setNewReferenceModel(event.target.value)} className="mt-2 w-full border border-white/20 bg-black p-3 text-sm text-white">
                    {newReferenceModelsLoading && <option value="">{t("setdesigner.editor.sheet.loading_models","Loading models…")}</option>}
                    {!newReferenceModelsLoading && !newReferenceModels.length && <option value="">{t("setdesigner.editor.sheet.no_models","No image model available")}</option>}
                    {newReferenceModels.map(model => <option key={model.model_key} value={model.model_key}>{model.name || model.model_key}</option>)}
                  </select>
                </label>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-white/50">{t("setdesigner.editor.sheet.cost","Generation cost")}: {newReferencePriceLoading ? t("setdesigner.editor.sheet.calculating","Calculating…") : newReferenceQuote?.credits ? `${newReferenceQuote.credits} ${t("setdesigner.editor.sheet.credits","credits")}` : t("setdesigner.editor.sheet.unavailable","Unavailable")}</span>
                  <button type="button" onClick={generateExternalReference} disabled={newReferenceGenerating || newReferencePriceLoading || !newReferenceQuote?.credits || !chosenNewReferenceModel || !newReferencePrompt.trim()} className="bg-[#23c7be] px-4 py-2.5 text-xs font-bold text-black disabled:opacity-40">
                    {newReferenceGenerating ? t("setdesigner.editor.sheet.generating","Generating…") : t("setdesigner.editor.sheet.generate","Generate Reference")}
                  </button>
                </div>
              </div>}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {savedReferenceDraft.map((item,index) => <div key={item.id || index} className="min-w-0 space-y-2 border border-white/15 bg-black/25 p-3">
                  {item.bbox && item.source_image_url
                    ? <SetObjectSheet item={item} source={item.source_image_url}
                        disabled={saving||extracting||analyzing||!!referenceUploadingId||!item.image_url}
                        {...boardActions(item)}/>
                    : <><div className="aspect-[4/3] bg-black">
                        <img src={item.image_url} alt={item.name} className="h-full w-full object-contain" />
                      </div>
                      {item.image_url&&<SetObjectBoard item={item} {...boardActions(item)} disabled={saving||extracting||analyzing||!!referenceUploadingId}
                        preview={<img src={item.image_url} alt={item.name} className="w-full object-contain"/>}/>}</>}
                  <input aria-label={`${t("setdesigner.editor.sheet.saved","Saved Reference Sheet")} ${index+1} name`} value={item.name || ''} onChange={event => updateSavedReference(item.id, { name: event.target.value })}
                    className="w-full border border-white/15 bg-black px-2 py-2 text-xs font-semibold text-white" />
                  {item.image_url && clipboardFor(item,index)}
                  {item.bbox && item.source_image_url===heroImage &&
                    <ObjectPlacement item={item} onOpen={refreshReferences} onChange={patch=>updateSavedReference(item.id,patch)}/>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={!item.image_url||compositionElements.some(el=>el.image_url===item.image_url)}
                      onClick={()=>{
                        const copy=copyToComposition(item);
                        setCompositionElements(current=>[...current,copy]);
                        toast.success(t('setdesigner.inventory.copied',{fr:'Référence copiée dans la composition. Enregistrez le décor pour la conserver.',en:'Reference copied to composition. Save the set to keep it.'}));
                      }}
                      className="border border-teal-300/40 px-2 py-1.5 text-xs text-teal-200 disabled:opacity-50">
                      {compositionElements.some(el=>el.image_url===item.image_url)
                        ? t('setdesigner.inventory.inComposition',{fr:'Dans la composition',en:'In composition'})
                        : t('setdesigner.inventory.copy',{fr:'Copier dans la composition',en:'Copy to composition'})}
                    </button>
                    <button type="button" onClick={() => setEditingSavedReferenceId(item.id)} className="border border-white/20 px-2 py-1.5 text-xs text-white hover:bg-white/10">{t("setdesigner.editor.sheet.crop","Crop / Reframe")}</button>
                    <button type="button" onClick={() => { setEnhanceReferenceId(item.id); setEnhancePrompt('Improve sharpness, clarity and fine detail without changing the actual object or its design.'); setEnhanceModelKey(''); }}
                      className="border border-[#23c7be]/50 px-2 py-1.5 text-xs text-[#8ee9e4] hover:bg-[#23c7be]/10">{t("setdesigner.editor.sheet.ai_edit","AI Edit / Enhance")}</button>
                    <button type="button" onClick={() => { if (window.confirm(`${t("setdesigner.editor.sheet.remove","Remove")} ${item.name || t("setdesigner.editor.sheet.this_reference","this reference")} ${t("setdesigner.editor.sheet.confirm_remove","Remove from the saved reference sheet?")}`)) { setSavedReferenceDraft(current => current.filter(el => el.id !== item.id)); setReferencesDirty(true); } }}
                      className="border border-red-400/20 px-2 py-1.5 text-xs text-red-300 hover:bg-red-500/10">{t("setdesigner.editor.sheet.remove","Remove")}</button>
                  </div>
                </div>)}
              </div>
              {referencesDirty && <p className="text-xs text-[#8ee9e4]">{t("setdesigner.editor.sheet.unsaved","You have unsaved changes to the reference sheet.")}</p>}
            </div>}
          </section>


        </div>

        <div className="sticky bottom-0 z-10 border-t border-white/10 bg-[#17191d]/95 px-5 py-3 backdrop-blur">
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4">
            <p className="hidden text-xs text-white/35 sm:block">{name.trim() ? `${name.trim()} · ${referenceCount} ${t('setdesigner.editor.board.references', 'references')} · ${compositionElements.length} ${t('setdesigner.editor.board.elements_count', 'composition elements')}` : t('setdesigner.editor.name_required', 'Name your set to create it.')}</p>
            {saveError&&<p role="alert" className="text-sm text-red-200">{saveError}</p>}
            <button onClick={saveProject} disabled={viewBusy || materialBusy || saving || analyzing || extracting || !!referenceUploadingId || !name.trim()} className="ml-auto min-w-[210px] border border-[#23c7be] bg-[#23c7be] px-5 py-3 text-sm font-black text-[#071211] transition hover:bg-[#35d8cf] disabled:border-white/10 disabled:bg-white/[0.05] disabled:text-white/30">
              {saving ? t('setdesigner.editor.saving', 'Saving...') : t('setdesigner.editor.save', 'Save Set')}
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {vaultPickerOpen && <VaultPickerModal userEmail={userEmail} onSelect={handleVaultSelect} onClose={() => setVaultPickerOpen(false)} />}
        {referenceSource === 'vault' && <VaultPickerModal userEmail={userEmail} onSelect={url => addExternalReference(url, 'Vault Reference')} onClose={() => setReferenceSource(null)} />}
        {referenceSource === 'shop' && <OloShopSetPicker onSelect={addExternalReference} onClose={() => setReferenceSource(null)} />}
        {oloPickerOpen && <OloShopSetPicker selectedImages={images.filter(Boolean)} onToggle={handleOloToggle} onClose={() => setOloPickerOpen(false)} />}
        {cropSource && <ImageCropModal imageUrl={cropSource} onConfirm={handleCropConfirm} onClose={() => setCropSource(null)} />}
        {editingSavedReferenceId && savedReferenceDraft.find(item => item.id === editingSavedReferenceId)?.image_url && (
          <ImageCropModal imageUrl={savedReferenceDraft.find(item => item.id === editingSavedReferenceId).image_url}
            onConfirm={cropSavedReference} onClose={() => setEditingSavedReferenceId(null)} />
        )}
        {enhanceReferenceId && (
          <div className="fixed inset-0 z-[260] flex items-center justify-center bg-black/85 p-4" onClick={() => !enhancingImage && setEnhanceReferenceId(null)}>
            <div className="w-full max-w-2xl space-y-4 border border-white/20 bg-[#17191d] p-5 text-white" onClick={event => event.stopPropagation()}>
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-lg font-bold">{t("setdesigner.editor.enhance.title","Edit saved reference with AI")}</h3>
                <button type="button" onClick={() => setEnhanceReferenceId(null)} disabled={enhancingImage} aria-label={t("setdesigner.editor.enhance.close","Close AI editor")}><X size={18}/></button>
              </div>
              {enhanceTarget?.image_url && <img src={enhanceTarget.image_url} alt={enhanceTarget.name} className="mx-auto max-h-48 w-full object-contain" />}
              <label className="block text-xs text-white/60" >{t("setdesigner.editor.enhance.direction","Editing direction")}
                <textarea rows={3} value={enhancePrompt} onChange={event => setEnhancePrompt(event.target.value)} className="mt-2 w-full border border-white/20 bg-black/30 p-3 text-sm text-white"/>
              </label>
              <label className="block text-xs text-white/60" >{t("setdesigner.editor.enhance.model","AI image model")}
                <select value={chosenEnhanceModel} onChange={event => setEnhanceModelKey(event.target.value)}
                  className="mt-2 w-full border border-white/20 bg-black/30 p-3 text-sm text-white">
                  {enhanceModelsLoading && <option value="">{t("setdesigner.editor.enhance.loading","Loading…")}</option>}
                  {!enhanceModelsLoading && !enhanceModels.length && <option value="">{t("setdesigner.editor.sheet.no_models","No image model available")}</option>}
                  {enhanceModels.map(model => <option key={model.model_key} value={model.model_key}>{model.name || model.model_key}</option>)}
                </select>
              </label>
              <p className="text-xs text-white/60">{t("setdesigner.editor.enhance.cost","Cost")}: {enhancePriceLoading ? t("setdesigner.editor.sheet.calculating","Calculating…") : enhanceQuote?.credits ? `${enhanceQuote.credits} ${t("setdesigner.editor.sheet.credits","credits")}` : t("setdesigner.editor.sheet.unavailable","Unavailable")}. {t("setdesigner.editor.enhance.original","The original remains saved until you approve the result.")}</p>
              <button type="button" onClick={enhanceSavedReference}
                disabled={enhancingImage || enhancePriceLoading || !enhanceQuote?.credits || !chosenEnhanceModel || !enhancePrompt.trim()}
                className="w-full bg-[#23c7be] px-4 py-3 text-sm font-bold text-black disabled:opacity-40">
                {enhancingImage ? t("setdesigner.editor.sheet.generating","Generating…") : t("setdesigner.editor.enhance.generate","Generate edited image")}
              </button>
            </div>
          </div>
        )}

        {vaultSaveUrl && <SaveToVaultModal userEmail={userEmail} imageUrl={vaultSaveUrl} mediaType="image" onSaved={() => { setVaultSaveUrl(null); qc.invalidateQueries({ queryKey: ['vaultAssets', userEmail] }); }} onClose={() => setVaultSaveUrl(null)} />}
      </AnimatePresence>
    </motion.div>
  );
}
