import VaultPickerModal from './VaultPickerModal';
import SetColorDialog from './SetColorDialog';
import {wallCropRect,cropConstruction} from '@/lib/setWallCrop';
import {elevation,validGeometry,edgeInstruction,compositeEdges} from '@/lib/setGeometry';
import {materialPlan,materialPrompt} from '@/lib/setMaterials';
import SetWallLayout from './SetWallLayout';
import {wallInventory,resolveWall,wallInstructions} from '@/lib/setWallLayout';
import {maxSetInputs,pageInstructions,prepareInputs} from '@/lib/setReferenceLimit';
import {stackReferences} from '@/lib/setGroupImages';
import {wallName,updateWall} from '@/lib/setWalls';
import {viewReferences} from '@/lib/setObjectBoard';
import React, { useMemo, useState } from 'react';
import { Loader2, Sparkles, Camera } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAiModelOptions } from '@/hooks/useAiModelOptions';
import { useAiPriceQuote } from '@/hooks/useAiPriceQuote';
import { toast } from 'sonner';
import { useStudioTranslation } from '@/lib/useStudioTranslation';

const VIEW_SPECS = [
  [3, 'Left', `Generate a TRUE FLAT LEFT-SIDE VIEW of the SAME set, as a straight-on side elevation. Show the LEFT wall or side of the location DIRECTLY FROM THE FRONT, with the camera optical axis perpendicular (90 degrees) to that wall, level and centered. The wall plane must be parallel to the image plane, with horizontal and vertical architectural lines straight and squared. This is NOT a camera angle across the room: do not aim toward the center, do not show a corner or adjacent wall in three-quarter perspective, do not use diagonal framing, and do not create a cinematic oblique view. The output must clearly present the left side face-on. Preserve the established set identity, materials, fixtures and object positions where visible. Do not mirror, crop, or lightly reframe the Hero image.`],
  [4, 'Right', `Generate a TRUE FLAT RIGHT-SIDE VIEW of the SAME set, as a straight-on side elevation. Show the RIGHT wall or side of the location DIRECTLY FROM THE FRONT, with the camera optical axis perpendicular (90 degrees) to that wall, level and centered. The wall plane must be parallel to the image plane, with horizontal and vertical architectural lines straight and squared. This is NOT a camera angle across the room: do not aim toward the center, do not show a corner or adjacent wall in three-quarter perspective, do not use diagonal framing, and do not create a cinematic oblique view. The output must clearly present the right side face-on. Preserve the established set identity, materials, fixtures and object positions where visible. Do not mirror, crop, or lightly reframe the Hero image.`],
  [2, 'Reverse', `Relocate the camera to the OPPOSITE SIDE of the room, approximately 180 degrees around the set from the Hero camera position, and point it back toward the exact area where the Hero camera was standing. Show the opposite wall and reverse the spatial relationships. The result must be unmistakably different from the Hero composition. Do NOT reproduce, mirror, crop, zoom or lightly reframe the Hero image.`],
];

const humanize = value => String(value || '').replace(/_/g, ' ');
const buildCompositionPrompt = elements => {
  const valid = (elements || []).filter(item => item?.image_url);
  if (!valid.length) return '';
  const lines = valid.map((item, index) => {
    const required = item.priority === 'required' ? ' This object is mandatory. Do not omit or substitute it.' : '';
    return `${index + 1}. ${item.name || `Composition element ${index + 1}`} — role: ${humanize(item.role)}, priority: ${humanize(item.priority)}, visibility: ${humanize(item.visibility)}, placement: ${humanize(item.placement)}, scale: ${humanize(item.scale)}.${item.instruction ? ` Placement instruction: ${item.instruction}` : ''}${required}`;
  });
  return `\n\nCOMPOSITION ELEMENTS:\nThe additional supplied reference images after the set references are physical objects/products that must be integrated into the set, not used to redesign the architecture. Preserve each object's recognizable shape, materials, proportions, colors and identifying visual characteristics. Place them naturally according to the instructions below.\n${lines.join('\n')}`;
};

const buildHeroPrompt = (name, description, compositionElements = []) => `Create a production-ready cinematic set design image for a fictional film or series.\nSet name: ${name || 'Untitled set'}\nCreative brief:\n${description || 'No additional brief provided.'}\nRender the actual physical environment, not a mood board, not a collage, not a floor plan. Show a believable camera-ready location with coherent architecture, materials, lighting and depth. No people, no added text. High-end production design, realistic spatial continuity, 16:9 composition.${buildCompositionPrompt(compositionElements)}`;

const buildViewPrompt = (name, description, instruction, compositionElements = []) => `${buildHeroPrompt(name, description, compositionElements)}\n\nCAMERA CONTINUITY TASK:\nThe supplied Hero image defines a real three-dimensional set. Treat it as a spatial reference, not as a composition to copy. Infer the room geometry, architecture, furniture placement, windows, doors, stairs, fixtures, materials and proportions from it.\n\n${instruction}\n\nNON-NEGOTIABLE CONTINUITY RULES:\n- This must be the exact SAME location and production set, never a redesign.\n- Preserve architecture, dimensions, materials, furniture, fixtures, windows, doors, stairs and object placement.\n- Preserve the visual identity and palette.\n- Preserve the SAME physical placement of all composition elements within the set. Their apparent position, scale, occlusion and visibility must change naturally according to the new camera angle.\n- Required composition elements must not be omitted or substituted.\n- For camera-angle views, physically relocate the virtual camera in the inferred 3D space. Do not fake a new angle by mirroring, cropping, zooming or making a small framing change.\n- EXCEPTION FOR LEFT AND RIGHT: these are orthogonal, straight-on side elevations, NOT cinematic camera angles; obey the requested flat wall-facing composition and avoid all three-quarter framing.\n- The new viewpoint must show correct parallax and reveal/occlude elements according to the new camera position.\n- No people, no added text.\n- 16:9 cinematic production reference image.`;

const EditableImage = ({ editing, label, url, box, onStart, onMove, onEnd, onCancel, onClear, t }) => (
  <div className="relative overflow-hidden border border-white/15 bg-black select-none"
    style={{ aspectRatio:url?'auto':'16/9',touchAction: editing&&url?'none':'auto', cursor: editing&&url?'crosshair':'default' }}
    onPointerDown={event => editing && url && onStart(event, label)}
    onPointerMove={onMove}
    onPointerUp={onEnd}
    onPointerCancel={onCancel}
  >
    {url ? <img src={url} alt={wallName(label,t)} draggable={false} key={url} className="block h-auto w-full pointer-events-none" /> :
      <div className="flex h-full items-center justify-center text-xs text-white/35">{t('setdesigner.walls.empty',{fr:'Aucune image',en:'No image yet'})}</div>}
    {editing && box && <div className="pointer-events-none absolute border-2 border-[#23c7be] bg-[#23c7be]/15"
      style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }} />}
    {editing && box && <button type="button" onPointerDown={event => event.stopPropagation()}
      onClick={event => { event.stopPropagation(); onClear(label); }}
      aria-label={`Clear ${label} selection`}
      className="absolute right-2 top-2 z-10 border border-white/30 bg-black/85 px-3 py-2 text-xs font-bold text-white hover:bg-black">
      {t('setdesigner.generator.status.clear_selection','Clear selection')} ×
    </button>}
  </div>
);

export default function SetGeneratorPanel({ userEmail,onReplaceView,replaceBusy,saveFirst,onMasterColor,savedProject,onSaveView,builderLabel,children,geometry={}, materialsFor=()=>[], materialBusy, onBuildWall, library, onBusy, onLayoutChange, saving, inventoryFor=()=>({guides:[],continuity:''}), name, description, setDescription, images, setImages, viewVariants = {}, setViewVariants, onDownload, onVault, onRemove, compositionElements = [] }) {
  const t = useStudioTranslation();
  const tx=(key,fr,en)=>t('setdesigner.walls.'+key,{fr,en});
  const [mode, setMode] = useState(images?.filter(Boolean).length ? 'reference' : 'scratch');
  const [masterOpen, setMasterOpen] = useState(!images?.[0]);
  const [generating, setGenerating] = useState('');
  React.useEffect(()=>{onBusy?.(!!generating);},[generating,onBusy]);
  const [selectedModel, setSelectedModel] = useState(null);
  const [reverseDirection, setReverseDirection] = useState('');
  const [reverseType, setReverseType] = useState('auto');
  const [viewAdjustments, setViewAdjustments] = useState({});
  const [editing,setEditing]=useState({});
  const [editRegions, setEditRegions] = useState({});
  const clearRegion = label => {
    setEditRegions(current => ({ ...current, [label]: null }));
    setDrawingRegion(current => current?.label === label ? null : current);
  };
  const [drawingRegion, setDrawingRegion] = useState(null);
  const [grade,setGrade]=useState(null);
  const [reviews,setReviews]=useState([]);
  const editPreview=reviews[0];
  const setEditPreview=entry=>setReviews(current=>entry?[...current,entry]:current.slice(1));
  const fileInputs=React.useRef({});
  const [vaultTarget,setVaultTarget]=useState(null);
  const [activeTimes, setActiveTimes] = useState({});
  const timeFor = label => activeTimes[label] || 'day';
  const viewUrl = (label, index) => {
    return timeFor(label) === 'night' ? viewVariants?.[label]?.night || null : images?.[index] || null;
  };
  const chooseTime = (label, time) => {
    setActiveTimes(current => ({ ...current, [label]: time }));
    setEditRegions(current => ({ ...current, [label]: null }));
  };
  const timeSwitcher = label => (
    <div className="mt-2 flex items-center gap-2">
      {['day', 'night'].map(time => (
        <button key={time} type="button" onClick={() => chooseTime(label, time)} disabled={Boolean(generating)}
          aria-pressed={timeFor(label) === time}
          className={`border px-3 py-1.5 text-xs font-bold ${timeFor(label) === time ? 'border-[#23c7be] bg-[#23c7be]/20 text-[#8ee9e4]' : 'border-white/15 text-white/60'}`}>
          {time === 'day' ? tx('dayLabel','Jour','Day') : tx('nightLabel','Nuit','Night')}{time === 'night' && (viewVariants?.[label]?.night) ? ' ✓' : ''}
        </button>
      ))}
      {timeFor(label) === 'night' && !(viewVariants?.[label]?.night) && <span className="text-[11px] text-white/45">{tx('missingNight','Nuit à créer','No night image yet')}</span>}
    </div>
  );
  const nightPrompt = label => `Transform the supplied existing ${label} production view of the exact same set into a believable nighttime photograph. This is an image-to-image LIGHTING AND TIME-OF-DAY conversion, NOT a new view. Keep the camera in the EXACT same position, with identical framing, perspective, architecture, floor plan, doors, windows, furniture, props, textures, and object positions. Do not add, remove, move, replace, or redesign any object. The entire scene must read as NIGHT: dark outdoor sky and grounds seen through all windows, credible illuminated outdoor entrances where relevant, realistic interior practical lights, sconces and fixtures, atmospheric contrast and accurate reflections. Preserve geometry and all non-lighting details; no new people, logos or text. No cropping, mirroring or camera movement. 16:9.`;
  const generateNight = async (label, index) => {
    const source = images?.[index];
    if (!source || !effectiveModel) return;
    setGenerating(label);
    try {
      const url = await withMaterials(label,nightPrompt(label),source);
      setViewVariants(current=>updateWall(current,label,'night',url,current[label]?.night));
      chooseTime(label, 'night');
      toast.success(`${wallName(label,t)} ${t('setdesigner.generator.status.night_ready','Night version ready. Save the set to keep it.')}`);
    } catch (error) {
      console.error(`Night variant generation failed for ${label}`, error);
      toast.error(error.message || t("setdesigner.generator.status.night_failed","Night conversion failed. The Day view is unchanged."));
    } finally {
      setGenerating('');
    }
  };
  const adjustView = (label, value) => setViewAdjustments(current => ({ ...current, [label]: value }));
  const adjustmentInstruction = label => viewAdjustments[label]?.trim() ? `\n\nHIGHEST PRIORITY — USER ADJUSTMENT FOR ${label.toUpperCase()} VIEW:\n${viewAdjustments[label].trim()}\nMake this requested change visibly and precisely in the generated image. For features the user explicitly changes (including windows, doors or walls), the instruction OVERRIDES the reference image and the general continuity/preservation rules above. Preserve only the other, unaffected parts of the same set. Do not reintroduce a feature the user asked to remove.` : '';
  const heroImage = images?.[0] || null;
  React.useEffect(() => { if (heroImage) setMasterOpen(false); }, [heroImage]);
  const setReferences = (images || []).filter(Boolean).slice(0, 3);
  const compositionRefs = (compositionElements || []).map(item => item?.image_url).filter(Boolean);
  const inventory=wallInventory(library||[],compositionElements);
  const walls=Object.fromEntries(VIEW_SPECS.map(([,label])=>{
    const layout=viewVariants[label]?.layout;
    const {rows,invalid}=resolveWall(inventory,layout||[]);
    const materials=materialsFor(label);
    const {guides,continuity}=inventoryFor(label);
    const urls=layout?[heroImage,...rows.map(r=>r.item?.image_url)]:[heroImage,...compositionRefs,...guides.map(item=>item.image_url)];
    const plan=materialPlan(urls,materials);
    return [label,{layout,rows,invalid,plan,materials,guides,continuity}];
  }));
  const prepared=React.useRef(null);
  const limitError=tx('limitError','Impossible de préparer les références. Aucune génération lancée pour cette vue.','Unable to prepare references. No generation started for this view.');
  const prepare=async plan=>{
    const key=JSON.stringify(plan.pages);
    if(prepared.current?.key===key)return prepared.current.refs;
    try{
      const refs=await prepareInputs(plan,async(page,index)=>{
        const blob=await stackReferences(page,index);
        const file=new File([blob],'set-references-'+index+'.jpg',{type:'image/jpeg'});
        const result=await base44.integrations.Core.UploadFile({file,saveToVault:false});
        if(result?.error)throw Error(limitError);
        return result?.file_url;
      });
      prepared.current={key,refs};
      return refs;
    }catch{throw Error(limitError);}
  };
  async function withMaterials(label,prompt,source,ratio){
    const materials=materialsFor(label);
    const plan=materialPlan([source],materials);
    return runGeneration(prompt+materialPrompt(materials,plan.locations),await prepare(plan),ratio);
  }
  const referenceCount = mode === 'reference' ? setReferences.length : 0;
  const canGenerateHero = useMemo(() => Boolean(name?.trim() || description?.trim()), [name, description]);
  const heroPrompt = useMemo(() => buildHeroPrompt(name, description, compositionElements) + adjustmentInstruction('Hero'), [name, description, compositionElements, viewAdjustments.Hero]);
  const heroRefs = useMemo(() => [...(mode === 'reference' ? setReferences : []), ...compositionRefs], [mode, setReferences.join('|'), compositionRefs.join('|')]);
  const pricingInput = useMemo(() => ({
    prompt: heroPrompt,
    aspect_ratio: '16:9',
    reference_image_urls: heroRefs,
  }), [heroPrompt, heroRefs.join('|')]);
  const { options: modelOptions, loading: modelsLoading } = useAiModelOptions({
    service: 'replicateGenerate:compose_scene',
    kind: 'image',
    input: pricingInput,
  });
  const effectiveModel = selectedModel || modelOptions.find(model => model.recommended)?.model_key || modelOptions[0]?.model_key || null;
  const { quote: priceQuote, loading: priceLoading } = useAiPriceQuote({
    service: 'replicateGenerate:compose_scene',
    kind: 'image',
    input: pricingInput,
    modelKey: effectiveModel,
  });
  const creditsPerImage = priceQuote?.credits || null;

  const runGeneration = async (prompt, refs = [], ratio = '16:9') => {
    if(materialBusy)throw Error(tx('importWait','Importation en cours.','Upload in progress.'));
    if (!effectiveModel) throw new Error(t("setdesigner.generator.status.no_model","No AI model available for Set Designer"));
    if(refs.length>maxSetInputs||refs.some(url=>!url))throw Error(limitError);
    const res = await base44.functions.invoke('replicateGenerate', {
      method: 'compose_scene',
      prompt,
      reference_image_urls: refs,
      aspect_ratio: ratio,
      model_key: effectiveModel,
    });
    if (res.data?.error) throw new Error(res.data.error);
    if (!res.data?.file_url) throw new Error(t("setdesigner.generator.status.no_image","Generation returned no image"));
    return res.data.file_url;
  };


  // Local image edit: work on a selected crop, then composite its result back into
  // the untouched source pixels. This is NOT a new full-frame camera generation.
  const loadImage = url => new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The image could not be loaded for local editing.'));
    img.src = url;
  });
  const toBlob = canvas => new Promise((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image export failed.')), 'image/png')
  );
  const uploadPng = async (blob, name) => {
    const { file_url } = await base44.integrations.Core.UploadFile({
      file: new File([blob], name, { type: 'image/png' }),
    });
    if (!file_url) throw new Error('Edited image upload failed.');
    return file_url;
  };
  const pointOnImage = event => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  };
  const beginRegion = (event, label) => {
    if (generating) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointOnImage(event);
    setDrawingRegion({ label, start: point, end: point });
  };
  const moveRegion = event => {
    if (!drawingRegion) return;
    const end = pointOnImage(event);
    setDrawingRegion(current => current ? { ...current, end } : null);
  };
  const finishRegion = event => {
    if (!drawingRegion) return;
    const end = pointOnImage(event);
    const { start, label } = drawingRegion;
    const region = {
      x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y),
    };
    if (region.width >= 0.015 && region.height >= 0.015) {
      setEditRegions(current => ({ ...current, [label]: region }));
    }
    setDrawingRegion(null);
  };
  const editBox = label => {
    if (drawingRegion?.label === label) {
      const { start, end } = drawingRegion;
      return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) };
    }
    return editRegions[label];
  };
  const cutEdges=async(label,index,left,right,top,bottom)=>{
    const before=images[index];
    if(!before||saving||generating||(!left&&!right&&!top&&!bottom))return;
    setGenerating(label);
    try{
      const original=await loadImage(before);
      const crop=wallCropRect(original.naturalWidth,original.naturalHeight,left,right,top,bottom);
      const canvas=document.createElement('canvas');
      canvas.width=crop.kept;
      canvas.height=crop.keptHeight;
      canvas.getContext('2d').drawImage(original,-crop.x,-crop.y);
      const file=new File([await toBlob(canvas)],'wall-crop.png',{type:'image/png'});
      const {file_url:after}=await base44.integrations.Core.UploadFile({file,saveToVault:false});
      if(!after||after===before)throw Error();
      setEditPreview({label,index,time:'day',before,after,crop});
    }catch{
      toast.error(tx('cropFailed','Coupe impossible. Le mur reste intact.','Crop failed. The wall is unchanged.'));
    }finally{setGenerating('');}
  };
  const fixEdges=async(label,index,left,right)=>{
    const before=images[index];
    if(!before||!ready||(!left&&!right))return;
    setGenerating(label);
    try{
      const original=await loadImage(before);
      const canvas=document.createElement('canvas');
      canvas.width=original.naturalWidth;
      canvas.height=original.naturalHeight;
      const ctx=canvas.getContext('2d');
      const prompt=edgeInstruction(left,right)+elevation(geometry,label,reverseType,true);
      const changed=await loadImage(await withMaterials(label,prompt,before,'16:9'));
      compositeEdges(ctx,original,changed,left,right);
      const after=await uploadPng(await toBlob(canvas),'wall-edges.png');
      setEditPreview({label,index,time:'day',before,after});
    }catch(e){
      toast.error(e.message||tx('edgeError','Retouche impossible. Le mur reste intact.','Edit failed. The wall is unchanged.'));
    }finally{setGenerating('');}
  };
  const localEdit = async (label, index) => {
    const originalUrl = viewUrl(label, index);
    const region = editRegions[label];
    const adjustment = viewAdjustments[label]?.trim();
    if (!originalUrl || !region || !adjustment || !effectiveModel) {
      toast.error(t("setdesigner.generator.status.select_adjustment","Select an area on the image and describe the adjustment first."));
      return;
    }
    setGenerating(label);
    try {
      const original = await loadImage(originalUrl);
      const x = Math.round(region.x * original.naturalWidth);
      const y = Math.round(region.y * original.naturalHeight);
      const width = Math.min(original.naturalWidth - x, Math.max(1, Math.round(region.width * original.naturalWidth)));
      const height = Math.min(original.naturalHeight - y, Math.max(1, Math.round(region.height * original.naturalHeight)));
      const crop = document.createElement('canvas');
      crop.width = width;
      crop.height = height;
      crop.getContext('2d').drawImage(original, x, y, width, height, 0, 0, width, height);
      const cropUrl = await uploadPng(await toBlob(crop), 'set-edit-source.png');
      const ratio = width / height >= 1.55 ? '16:9' : width / height >= 1.15 ? '4:3' : width / height >= 0.85 ? '1:1' : width / height >= 0.65 ? '3:4' : '9:16';
      const prompt = `Edit the supplied image crop, not an entire scene. Preserve the framing, lighting, existing structures, and everything not mentioned. Apply exactly this change to the supplied image crop: ${adjustment}. This image is a portion of a larger approved production set. No new camera angle, no restaging, no additional people, no text.`;
      const changedUrl = await withMaterials(label,prompt,cropUrl,ratio);
      const changed = await loadImage(changedUrl);
      const composite = document.createElement('canvas');
      composite.width = original.naturalWidth;
      composite.height = original.naturalHeight;
      const ctx = composite.getContext('2d');
      ctx.drawImage(original, 0, 0);
      // Only selected pixels are replaced. All other original pixels are preserved.
      ctx.drawImage(changed, x, y, width, height);
      const mergedUrl = await uploadPng(await toBlob(composite), 'set-local-adjustment.png');
      setEditPreview({ label, index, time: timeFor(label), before: originalUrl, after: mergedUrl });
      toast.success(t("setdesigner.generator.status.adjustment_ready","Adjustment ready for review. The original view has not been replaced."));
    } catch (error) {
      console.error('Set local adjustment failed', error);
      toast.error(error.message || t("setdesigner.generator.status.adjustment_failed","Local adjustment failed. Your original image is unchanged."));
    } finally {
      setGenerating('');
    }
  };
  const applyEdit = editPreview => {
    const {label,index,before,time}=editPreview;
    if((time==='night'?viewVariants[label]?.night:images[index])!==before){
      toast.error(tx('staleView','La vue a changé. Aperçu abandonné.','The view changed. Preview discarded.'));
      return false;
    }
    chooseTime(label,time);
    if (editPreview.time === 'night') {
      setViewVariants(current=>updateWall(current,editPreview.label,'night',editPreview.after,editPreview.before));
    } else {
      if(index!==0)setViewVariants(current=>{
        const next=updateWall(current,label,'day',editPreview.after,before);
        const construction=current[label]?.construction;
        const wall=next[label];
        if(construction&&before){
          wall.previous=wall.previous.map(entry=>entry.url===before?{...entry,construction}:entry);
        }
        if(editPreview.crop)wall.construction=cropConstruction(construction,editPreview.crop);
        else if(editPreview.restore)wall.construction={...editPreview.restore,base:'current'};
        else if(construction&&!editPreview.color)wall.construction={...construction,base:'current'};
        return next;
      });
      setImages(current => {
        const next = [...current];
        next[editPreview.index] = editPreview.after;
        return next;
      });
    }
    setEditRegions(current => ({ ...current, [editPreview.label]: null }));
    toast.success(t("setdesigner.generator.status.adjustment_applied","Adjustment applied to the view. Save your set to keep this change."));
  };

  const importLabel=before=>before?tx('replace','Remplacer l’image','Replace image'):tx('importEmpty','Importer une image','Import image');
  const previewReplacement=async (target,file,vaultUrl)=>{
    setVaultTarget(null);
    if(!file&&!vaultUrl)return;
    setGenerating('import');
    const local=file?URL.createObjectURL(file):null;
    try{
      if(file?.type&&!file.type.startsWith('image/'))throw Error();
      const after=local||vaultUrl;
      if(after===target.before){
        toast.error(tx('sameImage','Cette image est déjà utilisée pour cette vue.','This image is already in use for this view.'));
        return;
      }
      await loadImage(after);
      setEditPreview({...target,after,file,replacement:true});
    }catch{
      if(local)URL.revokeObjectURL(local);
      toast.error(tx('invalidImage','Impossible de lire cette image.','Unable to read this image.'));
    }finally{setGenerating('');}
  };
  React.useEffect(()=>{
    const local=editPreview?.file&&editPreview.after;
    return ()=>{if(local)URL.revokeObjectURL(local);};
  },[editPreview]);

  const acceptEdit=async()=>{
    if(editPreview.replacement){
      const {label,index,time,before,file}=editPreview;
      if(viewUrl(label,index)!==before||timeFor(label)!==time){
        toast.error(tx('staleView','La vue a changé. Aperçu abandonné.','The view changed. Preview discarded.'));
        setEditPreview(null);
        return;
      }
      setGenerating('import');
      try{
        const after=file?(await base44.integrations.Core.UploadFile({file,saveToVault:false})).file_url:editPreview.after;
        if(!after)throw Error();
        if(file)await loadImage(after);
        if(await onReplaceView({label,index,time,before,after})){
          clearRegion(label);
          setEditPreview(null);
        }
      }catch{
        toast.error(tx('importFailed','Échec de l’importation. Réessaie.','Image import failed. Try again.'));
      }finally{setGenerating('');}
      return;
    }
    applyEdit(editPreview);
    setEditPreview(null);
  };
  const generateHero = async () => {
    if (!canGenerateHero) {
      toast.error(t("setdesigner.generator.status.name_brief","Add a set name or creative brief first."));
      return;
    }
    if (!effectiveModel) {
      toast.error(t("setdesigner.generator.status.no_model_enabled","No AI image model is enabled for Set Designer."));
      return;
    }
    if (mode === 'reference' && !setReferences.length) {
      toast.error(t("setdesigner.generator.status.need_ref","Add at least one set reference image, or choose From Scratch."));
      return;
    }

    setGenerating('Hero');
    try {
      const materials=materialsFor('Hero');
      const plan=materialPlan(heroRefs,materials);
      const url=await runGeneration(heroPrompt+materialPrompt(materials,plan.locations)+pageInstructions(plan,compositionRefs,mode==='reference'?setReferences:[]),await prepare(plan));
      setImages(current => {
        const next = [...current];
        next[0] = url;
        return next.slice(0, 8);
      });
      chooseTime('Hero', 'day');
      toast.success(t("setdesigner.generator.status.hero_generated","Hero set generated"));
    } catch (error) {
      console.error('Set Hero generation failed', error);
      toast.error(error.message?.includes('Insufficient') || error.message?.includes('credits') ? t("setdesigner.generator.status.no_credits","Not enough credits for this generation.") : (error.message || t("setdesigner.generator.status.generation_failed","Set generation failed. Try again.")));
    } finally {
      setGenerating('');
    }
  };

  const REVERSE_DIRECTIONS = {
    auto: `First identify from the supplied Hero image whether this is an interior room, an exterior building entrance, or another type of space. Generate the natural camera reverse for THAT actual location: for a room, face the opposite side of the room from the other end; for a building entrance, position the camera by the entrance facing back toward the camera's original approach, showing the arrival area rather than copying the façade; for other locations, reverse the original camera's line of sight. Keep the known scene coherent; when the opposite side is not visible in the Hero, infer a plausible continuation rather than claiming its layout is known.`,
    interior: `INTERIOR REVERSE. Place the camera across the same room, point it toward the original Hero camera's side and show the opposite direction of the space. Maintain room dimensions, furniture identity, doors and windows that are visible in both angles. Surfaces not shown in the Hero must be plausible extrapolations, NOT mirrored copies of the visible wall.`,
    entrance: `EXTERIOR ENTRANCE REVERSE. Position the camera near the building entrance, looking outward toward the approach and grounds where the original Hero camera was located. The main façade is behind the camera and must NOT appear as a repeated background. Show a plausible arrival area while preserving all visible entrance features, steps, canopy and landscaping that would naturally remain in frame. Maintain the same light and weather.`,
    rear: `REAR EXTERIOR VIEW, not a 180-degree camera reverse. Show the other physical side of this same building, retaining its design vocabulary, scale, materials, roofline and landscape. Because the Hero does not reveal the rear elevation, depict a plausible continuation and do not copy, mirror or repeat the front façade.`,
  };
  const viewInstruction = (label, instruction) => {
    if (label !== 'Reverse') return instruction;
    return `${reverseType === 'interior' ? instruction : ''}\n\nREVERSE VIEW DIRECTION:\n${REVERSE_DIRECTIONS[reverseType] || REVERSE_DIRECTIONS.auto}\n${reverseDirection.trim() ? `ADDITIONAL USER DETAILS (take precedence for unseen areas): ${reverseDirection.trim()}` : ''}\nThis is a distinct viewpoint, not a mirror, crop or zoom of the Hero image. Do not imply that unseen architecture is known with certainty.`;
  };

  const renderWall=async (index,label,instruction)=>{
    const {layout,rows,plan,materials,guides,continuity}=walls[label];
    const viewInput=viewReferences(heroImage,compositionRefs,guides,plan.locations);
    const direction=viewInstruction(label,instruction);
    const prompt=(layout
      ? buildHeroPrompt(name,'Use input 1 for set identity and lighting.')+'\n'+direction
        +pageInstructions(plan)+wallInstructions(rows,plan.locations)
      : buildViewPrompt(name,description,direction,compositionElements)
        +continuity+pageInstructions(plan,compositionRefs)+viewInput.instruction)
      +materialPrompt(materials,plan.locations)+elevation(geometry,label,reverseType)+adjustmentInstruction(label);
    const url=await runGeneration(prompt,await prepare(plan));
    if(images[index]){
      setEditPreview({index,label,before:images[index],after:url,time:'day',whole:true});
      return;
    }
    setViewVariants(current=>updateWall(current,label,'day',url,images[index]));
    setImages(current=>{
      const next=[...current];
      while(next.length<=index)next.push(null);
      next[index]=url;
      return next;
    });
    chooseTime(label,'day');
  };

  const generateView = async (index, label, instruction) => {
    if (!heroImage || !effectiveModel) return;
    setGenerating(label);
    try {
      await renderWall(index,label,instruction);
      toast.success(`${wallName(label,t)} ${t('setdesigner.generator.status.view_generated','view generated')}`);
    } catch (error) {
      console.error(`Set ${label} generation failed`, error);
      toast.error(error.message?.includes('Insufficient') || error.message?.includes('credits') ? t("setdesigner.generator.status.no_credits","Not enough credits for this generation.") : (error.message || `${wallName(label,t)} ${t('setdesigner.generator.status.view_failed','generation failed.')}`));
    } finally {
      setGenerating('');
    }
  };

  const generateAllViews = async () => {
    if (!heroImage || !effectiveModel) return;
    try {
      for(const [index,label,instruction] of VIEW_SPECS){
        setGenerating(label);
        await renderWall(index,label,instruction);
      }
      toast.success(tx('viewsReady','Vérifie les nouvelles vues avant d’enregistrer.','Review new views before saving.'));
    } catch (error) {
      console.error('Set continuity generation failed', error);
      toast.error(error.message?.includes('Insufficient') || error.message?.includes('credits') ? t("setdesigner.generator.status.not_enough_all","Not enough credits to finish all views.") : (error.message || t("setdesigner.generator.status.continuity_failed","Continuity generation failed.")));
    } finally {
      setGenerating('');
    }
  };


  const ready=validGeometry(geometry)&&!materialBusy&&!!effectiveModel&&!modelsLoading&&!priceLoading&&Number(creditsPerImage)>0&&!generating;
  const cost=n=>creditsPerImage?` · ${Number(creditsPerImage)*n} ${tx('credits','crédits','credits')}`:'';
  const reverseOptions = <div className="mb-4 space-y-3 border border-white/15 bg-black/20 p-4">
            <p className="text-xs font-bold text-white/80">{tx('reverseType','Type de contrechamp','Reverse type')}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ['auto', t('setdesigner.generator.reverse.auto', 'Automatic reverse'), t('setdesigner.generator.reverse.auto_help', 'Let Set choose according to the Hero')],
                ['interior', t('setdesigner.generator.reverse.interior', 'Opposite side of the room'), t('setdesigner.generator.reverse.interior_help', 'Interior reverse angle')],
                ['entrance', t('setdesigner.generator.reverse.entrance', 'Looking away from the building'), t('setdesigner.generator.reverse.entrance_help', 'View outward from its entrance')],
                ['rear', t('setdesigner.generator.reverse.rear', 'Back of the building'), t('setdesigner.generator.reverse.rear_help', 'Rear exterior, not a camera reverse')],
              ].map(([value, label, detail]) => (
                <button key={value} type="button" disabled={Boolean(generating)}
                  aria-pressed={reverseType === value}
                  onClick={() => setReverseType(value)}
                  className={`border px-3 py-2.5 text-left transition disabled:opacity-40 ${reverseType === value ? 'border-[#23c7be] bg-[#23c7be]/10' : 'border-white/15 bg-black/20 hover:border-white/40'}`}>
                  <span className="block text-xs font-bold text-white">{label}</span>
                  <span className="mt-1 block text-[11px] text-white/50">{detail}</span>
                </button>
              ))}
            </div>
            <details>
              <summary className="cursor-pointer text-xs text-white/60 hover:text-white">{t("setdesigner.generator.reverse.optional","Optional: add details for the unseen area")}</summary>
              <textarea id="reverse-direction" value={reverseDirection} onChange={(event) => setReverseDirection(event.target.value)}
                disabled={Boolean(generating)} rows={3}
                aria-label={t("setdesigner.generator.reverse.aria","Additional reverse view details")}
                placeholder={t("setdesigner.generator.reverse.placeholder","For example: a circular driveway and palm-lined approach")}
                className="mt-2 w-full border border-white/15 bg-[#101215] px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-[#23c7be] focus:outline-none" />
            </details>
            <p className="text-[11px] text-white/40">{t("setdesigner.generator.reverse.warning","Unseen areas are inferred by AI and may not exactly match the real architecture.")}</p>
          </div>;
  const colorTools=(label,index,time,source,inline=false)=>{
    const main=label==='Hero'&&time==='day';
    const previous=time==='night'?savedProject?.reference_sheet?.view_variants?.[label]?.night:savedProject?.images?.[index];
    const disabled=saving||!!generating||materialBusy;
    return <>
      <button type="button" disabled={disabled} className="rounded border border-teal-300/40 px-3 py-2 text-sm font-bold text-teal-200 disabled:opacity-40"
        onClick={main?onMasterColor:()=>setGrade({label,index,time,before:source,
          original:label==='Hero'?null:time==='night'?viewVariants.Hero?.night:heroImage})}>
        {t('setdesigner.color.title',{fr:'Corriger les couleurs',en:'Correct colors'})}
      </button>
      {!inline&&previous!==source&&onSaveView&&<button type="button" disabled={disabled}
        className="rounded bg-teal-300 px-3 py-2 text-sm font-bold text-black disabled:opacity-40"
        onClick={onSaveView}>{tx('saveView','Enregistrer le décor','Save set')}</button>}
    </>;
  };
  const applyGrade=async blob=>{
    const file=new File([blob],'wall-color.png',{type:'image/png'});
    const stored=await base44.integrations.Core.UploadFile({file,saveToVault:false});
    if(stored?.error||!stored?.file_url||stored.file_url===grade.before)throw Error('PNG');
    return applyEdit({...grade,after:stored.file_url,color:true})!==false;
  };
  const edgeEditor=(label,index,inline=false,tools=null)=>(
    <EdgeEditor key={images[index]} src={images[index]} tools={tools} tx={tx} cost={cost(1)} inline={inline}
      ready={ready&&!saving} busy={!!generating||saving} cut={(l,r,t,b)=>cutEdges(label,index,l,r,t,b)} apply={(l,r)=>fixEdges(label,index,l,r)}/>
  );
  const builderIndex=VIEW_SPECS.find(([,name])=>name===builderLabel)?.[0];
  const allowEdges=label=>label!=='Reverse'||!['entrance','rear'].includes(reverseType);
  return (<>
    <section className="set-generator-panel border border-white/10 bg-[#17191d] p-5 sm:p-6">
      <button type="button" onClick={() => setMasterOpen(open => !open)} aria-expanded={masterOpen}
        className="flex w-full items-center justify-between gap-3 border-b border-white/10 pb-3 text-left">
        <span className="text-sm font-black uppercase tracking-widest text-[#23c7be]">{tx('master','Création du plan principal','Create main view')}</span>
        <span className="text-xs text-white/65">{masterOpen ? t('setdesigner.generator.collapse', 'Collapse ▲') : t('setdesigner.generator.expand', 'Expand ▼')}</span>
      </button>
      {masterOpen && <>
      <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[#23c7be]"><Sparkles size={16} /><span className="text-[10px] font-black uppercase tracking-[0.18em]">{t('setdesigner.generator.generate', 'Generate the set')}</span></div>
          <h3 className="mt-1 text-xl font-black text-white">{t('setdesigner.generator.creation', 'Create from scratch or build from references')}</h3>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-white/45">{tx('intro','Le plan principal sert de référence aux deux murs et au contrechamp. Chaque génération est facturée séparément.','The main view guides both walls and the reverse. Each generation is billed separately.')}</p>
        </div>
        <div className="grid min-w-0 lg:min-w-[280px] grid-cols-2 border border-white/10 bg-black/25 p-1">
          <button type="button" onClick={() => setMode('scratch')} disabled={Boolean(generating)} className={`px-4 py-2.5 text-xs font-black ${mode === 'scratch' ? 'bg-[#23c7be] text-black' : 'text-white/65 hover:text-white'} disabled:opacity-40`}>{t('setdesigner.generator.scratch', 'From scratch')}</button>
          <button type="button" onClick={() => setMode('reference')} disabled={Boolean(generating)} className={`px-4 py-2.5 text-xs font-black ${mode === 'reference' ? 'bg-[#23c7be] text-black' : 'text-white/65 hover:text-white'} disabled:opacity-40`}>{t('setdesigner.generator.reference', 'From reference')}</button>
        </div>
      </div>

      {mode === 'scratch' && !heroImage && (
        <div className="mt-5">
          <label htmlFor="set-from-scratch-prompt" className="mb-2 block text-xs font-bold text-white/70">{t('setdesigner.editor.hero.brief', 'Creative brief')}</label>
          <textarea
            id="set-from-scratch-prompt"
            value={description || ''}
            onChange={event => setDescription(event.target.value)}
            disabled={Boolean(generating)}
            rows={5}
            placeholder={t('setdesigner.editor.hero.description_placeholder', 'Describe the place as a director would: architecture, atmosphere, story, textures, what the camera should feel...')}
            className="w-full resize-y border border-white/15 bg-black/25 px-3 py-3 text-sm leading-6 text-white placeholder:text-white/35 focus:border-[#23c7be] focus:outline-none"
          />
        </div>
      )}

      <div className="mt-5 grid gap-4 border-t border-white/10 pt-5 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <label className="mb-2 block text-[10px] font-black uppercase tracking-[0.18em] text-white/45">{t('setdesigner.generator.model', 'AI Model')}</label>
          <select
            value={effectiveModel || ''}
            onChange={event => setSelectedModel(event.target.value || null)}
            disabled={modelsLoading || modelOptions.length === 0 || Boolean(generating)}
            className="w-full border border-white/15 bg-black/25 px-3 py-3 text-sm font-bold text-white outline-none focus:border-[#23c7be] disabled:opacity-50"
          >
            {modelsLoading && <option value="">{t('setdesigner.generator.loading', 'Loading models…')}</option>}
            {!modelsLoading && modelOptions.length === 0 && <option value="">{t('setdesigner.generator.no_model', 'No model enabled for Set Designer')}</option>}
            {modelOptions.map(model => (
              <option key={model.model_key} value={model.model_key}>
                {model.name || model.model_key}{model.recommended ? ' — ' + t('setdesigner.generator.recommended', 'Recommended') : ''}{model.credits ? ` — ${model.credits} ${t('setdesigner.generator.credits', 'credits')}` : ''}
              </option>
            ))}
          </select>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/45">
            <span>{mode === 'scratch' ? t('setdesigner.generator.no_ref', 'No set reference required.') : `${referenceCount} ${t('setdesigner.generator.refs', 'set references will guide the Hero generation.')}`}</span>
            {compositionElements.length > 0 && <span>{compositionElements.length} {t('setdesigner.generator.elements', 'composition elements will be included.')}</span>}
            <span>{t('setdesigner.generator.cost', 'AI cost per image')}: {priceLoading ? t('setdesigner.generator.calculating', 'Calculating…') : creditsPerImage ? `${creditsPerImage} ${t('setdesigner.generator.credits', 'credits')}` : effectiveModel ? t('setdesigner.generator.unavailable', 'Unable to calculate') : t('setdesigner.generator.select_model', 'Select a model')}</span>
          </div>
        </div>
        <button type="button" onClick={generateHero} disabled={Boolean(generating) || !canGenerateHero || !effectiveModel || modelsLoading} className="flex min-w-[220px] items-center justify-center gap-2 bg-[#23c7be] px-5 py-3 text-sm font-black text-[#071211] hover:bg-[#35d8cf] disabled:bg-white/[0.06] disabled:text-white/30">
          {generating === 'Hero' ? <><Loader2 size={16} className="animate-spin" />{t('setdesigner.generator.generating_hero', 'Generating Hero...')}</> : <><Camera size={16} />{t('setdesigner.generator.generate_hero', 'Generate Hero Set')}{creditsPerImage ? ` · ${creditsPerImage}` : ''}</>}
        </button>
      </div>

      </>}
      {heroImage&&<div className="mt-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold">{tx('views','Les quatre vues du décor','Four set views')}</h3>
          <button type="button" disabled={!ready||Object.values(walls).some(w=>w.invalid)} onClick={generateAllViews}
            className="rounded bg-[#23c7be] px-4 py-2.5 text-sm font-bold text-black disabled:opacity-40">
            {tx('complete','Générer les deux murs et le contrechamp','Generate both walls and reverse')}{cost(3)}
          </button>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {[[0,'Hero',''],...VIEW_SPECS].map(([index,label,instruction])=>{
            const day=images[index],url=viewUrl(label,index);
            const busy=generating===label;
            const title=wallName(label,t);
            const night=timeFor(label)==='night';
            const previous=viewVariants[label]?.previous||[];
            const target={label,index,time:timeFor(label),before:url};
            return <article key={label} className="min-w-0 space-y-3 rounded-lg border border-white/15 bg-black/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-base font-semibold text-teal-200">{title}</h4>
                {timeSwitcher(label)}
              </div>
              <EditableImage editing={editing[label]} t={t} label={label} url={url} box={editBox(label)} onStart={beginRegion} onMove={moveRegion} onEnd={finishRegion} onCancel={()=>setDrawingRegion(null)} onClear={clearRegion}/>
              {url&&(index!==0&&!night&&allowEdges(label)
                ?edgeEditor(label,index,false,colorTools(label,index,'day',url))
                :<div className="flex flex-wrap gap-2">{colorTools(label,index,timeFor(label),url)}</div>)}
              {(url||onReplaceView)&&<div className="flex flex-wrap items-center gap-3 text-xs text-white/80">
                {onReplaceView&&<details className="rounded border border-teal-300/40 px-3 py-2 text-sm font-bold text-teal-200">
                  <summary className="cursor-pointer">{importLabel(url)}</summary>
                  {saveFirst?<p className="mt-2 max-w-xs text-xs font-normal">{url?tx('saveFirst','Enregistre tes modifications avant de remplacer une image.','Save your changes before replacing an image.'):tx('saveBeforeImport','Enregistre le décor avant d’importer une image.','Save the set before importing an image.')}</p>:
                  <div className="mt-2 flex flex-wrap gap-3">
                    <button type="button" className="underline disabled:opacity-40" disabled={saving||!!generating||materialBusy||replaceBusy}
                      onClick={()=>fileInputs.current[label]?.click()}>
                      {tx('device','Cet appareil','This device')}
                    </button>
                    <input ref={element=>{fileInputs.current[label]=element;}} type="file" className="hidden" accept="image/*" onChange={event=>{
                      const file=event.target.files?.[0];
                      event.target.value='';
                      if(file)previewReplacement(target,file);
                    }}/>
                    <button type="button" className="underline disabled:opacity-40" disabled={saving||!!generating||materialBusy||replaceBusy}
                      onClick={()=>setVaultTarget(target)}>{tx('fromVault','Depuis la Voûte','From Vault')}</button>
                  </div>}
                </details>}
                {url&&<>
                <a href={url} target="_blank" rel="noreferrer" className="text-teal-200 underline">{tx('open','Agrandir','Enlarge')}</a>
                <button type="button" onClick={()=>onDownload(url,label+(night?'-night':''))}>{tx('download','Télécharger','Download')}</button>
                <button type="button" onClick={()=>onVault(url)}>{tx('vault','Voûte','Vault')}</button>
                {!night&&<button type="button" disabled={!!generating} className="ml-auto text-red-200" onClick={()=>onRemove(index)}>{tx('remove','Retirer','Remove')}</button>}
                </>}
              </div>}
              {!night&&index!==0&&onBuildWall&&<button type="button" disabled={saving||!!generating} onClick={()=>onBuildWall(label)}
                className="w-full rounded border border-teal-300/40 px-3 py-2 text-sm font-semibold text-teal-200 disabled:opacity-40">
                {tx('buildStages','Construire par étapes','Build in stages')}
              </button>}
              {!night&&index!==0&&(inventory.size>0||walls[label].layout)&&<>
                <SetWallLayout tx={tx} label={label} inventory={inventory} {...walls[label]}
                  disabled={saving||!!generating} onChange={layout=>onLayoutChange(label,layout)}/>
                {walls[label].plan.packed&&<p className="text-xs text-teal-200">
                  {tx('packed','Références assemblées sans frais','References grouped at no charge')} · {walls[label].plan.locations.size} → {walls[label].plan.pages.length} {tx('inputs','images, maître inclus','images including the master')}
                </p>}
              </>}
              {label==='Reverse'&&<details>
                <summary className="cursor-pointer text-sm text-teal-200">{tx('reverseOptions','Configurer le contrechamp','Reverse settings')}</summary>
                {reverseOptions}
              </details>}
              <details onToggle={event=>{
                if(event.target!==event.currentTarget)return;
                const open=event.currentTarget.open;
                setEditing(current=>({...current,[label]:open}));
              }}>
                <summary className="cursor-pointer text-sm text-white/80">{tx('change','Précisions et retouche locale','Instructions and local edits')}</summary>
                <textarea aria-label={title} value={viewAdjustments[label]||''} onChange={event=>adjustView(label,event.target.value)} disabled={!!generating}
                  rows={2} placeholder={t('setdesigner.generator.change_placeholder','Describe only the change you want')} className="mt-2 w-full rounded border border-white/20 bg-black/25 p-2 text-sm"/>
                {url&&<>
                  <p className="my-2 text-xs text-white/65">{tx('local','Trace un rectangle sur la partie du décor à retoucher.','Draw a rectangle on the area of the set to edit.')}</p>
                  <button type="button" onClick={()=>localEdit(label,index)} disabled={!ready||!editRegions[label]||!viewAdjustments[label]?.trim()}
                    className="rounded border border-white/25 px-3 py-2 text-sm disabled:opacity-40">{tx('apply','Appliquer la retouche','Apply edit')}{cost(1)}</button>
                </>}
              </details>
              {night?<button type="button" onClick={()=>generateNight(label,index)} disabled={!ready||!day}
                className="w-full rounded border border-white/20 px-2 py-2 text-sm disabled:opacity-40">
                {busy?tx('busy','Création…','Creating…'):!day?tx('dayFirst','Créer la vue de jour en premier','Create the day view first'):url?tx('redoNight','Régénérer la nuit','Regenerate night'):tx('night','Générer la nuit','Generate night')}{day&&cost(1)}
              </button>:index!==0&&<button type="button" onClick={()=>generateView(index,label,instruction)} disabled={!ready||walls[label].invalid}
                className="w-full rounded border border-teal-300/40 bg-teal-300/10 px-2 py-2 text-sm font-semibold text-teal-200 disabled:opacity-40">
                {busy?tx('busy','Création…','Creating…'):day?tx('redoWhole','Régénérer le mur entier','Regenerate entire wall'):tx('make','Générer','Generate')} · {title}{cost(1)}
              </button>}
              {!!previous.length&&<details><summary className="cursor-pointer text-xs text-white/65">{tx('previous','Versions précédentes','Previous versions')} ({previous.length})</summary>
                <div className="mt-2 flex gap-2 overflow-auto">{previous.map(entry=><div className="w-28 shrink-0" key={entry.time+entry.url}><a href={entry.url} target="_blank" rel="noreferrer" className="w-28 shrink-0 text-xs">
                  <img className="aspect-video w-full object-contain" src={entry.url} loading="lazy" alt={title}/>{entry.time==='night'?tx('nightLabel','Nuit','Night'):tx('dayLabel','Jour','Day')}
                </a>
                  {(index!==0||night)&&entry.time===timeFor(label)&&url&&entry.url!==url&&
                    <button type="button" disabled={!!generating||saving}
                      className="text-xs text-teal-200 underline" onClick={()=>setEditPreview({label,index,time:entry.time,before:url,after:entry.url,restore:entry.construction,whole:true})}>
                      {tx('restoreWall','Comparer et reprendre','Compare and restore')}
                    </button>}
                </div>)}</div>
              </details>}
            </article>;
          })}
        </div>
      </div>}
      {vaultTarget&&<VaultPickerModal userEmail={userEmail} mediaType="image"
        onClose={()=>setVaultTarget(null)} onSelect={url=>previewReplacement(vaultTarget,null,url)}/>}
      {editPreview && (!generating||editPreview.replacement) && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[210] flex items-center justify-center bg-black/90 p-4">
          <div className="max-h-[90vh] w-full max-w-5xl space-y-4 overflow-auto bg-[#17191d] p-5">
            <h3 className="text-lg font-black text-white">{editPreview.replacement?importLabel(editPreview.before)+' · '+(editPreview.time==='night'?tx('nightLabel','Nuit','Night'):tx('dayLabel','Jour','Day')):editPreview.crop?tx('cutReview','Vérifier la coupe','Review crop'):editPreview.whole?tx('wholeReview','Remplacer le mur entier ?','Replace the entire wall?'):tx('reviewLocal','Vérifier la retouche','Review edit')} · {wallName(editPreview.label,t)}</h3>
            <div className={editPreview.before?"grid gap-3 md:grid-cols-2":"mx-auto max-w-2xl"}>
              {editPreview.before&&<div><p className="mb-2 text-xs text-white/60">{t("setdesigner.generator.original","Original")}</p><img src={editPreview.before} alt="Unchanged original view" className="w-full" /></div>}
              <div><p className="mb-2 text-xs text-white/60">{t("setdesigner.generator.preview","Adjusted preview")}</p><img src={editPreview.after} alt="Locally adjusted view" className="w-full" /></div>
            </div>
            <p className="text-xs text-white/55">{!editPreview.before?tx('importHint','Importation sans génération ni frais.','Import without generation or charges.'):editPreview.replacement?tx('replaceHint','La version actuelle restera dans les versions précédentes.','The current image will remain in Previous versions.'):editPreview.crop?tx('cropSize','Dimensions après la coupe','Cropped dimensions')+' · '+editPreview.crop.kept+' × '+editPreview.crop.keptHeight+' px':editPreview.whole?tx('wholeWarning','Cette version peut modifier tous les meubles. Le mur actuel reste en place jusqu’à ton accord.','This version can change all furniture. Your current wall stays in place until you accept.'):tx('editWarning','Seule la zone sélectionnée sera remplacée après acceptation.','Only the selected area will change after acceptance.')}</p>
            <div className="flex flex-wrap justify-end gap-3">
              <button type="button" disabled={!!generating||saving} onClick={() => setEditPreview(null)} className="border border-white/20 px-5 py-2 text-sm text-white">{editPreview.before?tx('keepCurrent','Garder la version actuelle','Keep current version'):tx('cancelImport','Annuler','Cancel')}</button>
              <button type="button" disabled={!!generating||saving||replaceBusy} onClick={acceptEdit} className="bg-[#23c7be] px-5 py-2 text-sm font-black text-black">{editPreview.replacement?(generating||saving?tx('savingImage','Enregistrement…','Saving…'):editPreview.before?tx('saveImage','Remplacer et enregistrer','Replace and save'):tx('saveImport','Importer et enregistrer','Import and save')):tx('acceptView','Utiliser cette version','Use this version')}</button>
            </div>
          </div>
        </div>
      )}
    </section>
    {grade&&<SetColorDialog source={grade.before} original={grade.original}
      viewTitle={wallName(grade.label,t)+' · '+(grade.time==='night'?tx('nightLabel','Nuit','Night'):tx('dayLabel','Jour','Day'))}
      referenceTitle={wallName('Hero',t)} onClose={()=>setGrade(null)} onApply={applyGrade}/>}
    {children?.(builderIndex&&images[builderIndex]&&allowEdges(builderLabel)?edgeEditor(builderLabel,builderIndex,true):null,
      builderIndex&&images[builderIndex]?colorTools(builderLabel,builderIndex,'day',images[builderIndex],true):null)}
    </>
  );
}


function EdgeEditor({inline,src,tools,tx,cost,ready,busy,apply,cut}){
  const [left,setLeft]=useState(0);
  const [right,setRight]=useState(0);
  const [top,setTop]=useState(0);
  const [bottom,setBottom]=useState(0);
  const [size,setSize]=useState(null);
  const rect=size&&wallCropRect(size.width,size.height,left,right,top,bottom);
  const [open,setOpen]=useState(false);
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
    {tools}
    <button type="button" className="rounded border border-teal-300/40 px-3 py-2 text-sm font-bold text-teal-200" aria-expanded={open} onClick={()=>setOpen(!open)}>{tx('cut','Couper les bords','Crop edges')}</button>
    </div>
    {!open&&inline&&<img src={src} className="block w-full" alt={tx('dayWall','Mur de jour','Day wall')}/>}
    {open&&<>
    <p className="my-2 text-sm">{tx('trimHelp','Ajuste les quatre bords. Les pixels conservés gardent leur taille.','Adjust all four edges. Retained pixels stay at their original size.')}</p>
    <div className="mx-auto overflow-hidden" style={rect?{width:100*rect.kept/rect.width+'%',aspectRatio:rect.kept+'/'+rect.keptHeight}:undefined}>
      <img className="block h-auto max-w-none" src={src} alt={tx('cropPreview','Aperçu de la coupe','Crop preview')}
        onLoad={({currentTarget:img})=>setSize({width:img.naturalWidth,height:img.naturalHeight})}
        style={rect?{width:100*rect.width/rect.kept+'%',transform:'translate('+(-100*rect.x/rect.width)+'%,'+(-100*rect.y/rect.height)+'%)'}:{width:'100%'}}/>
    </div>
    {[[tx('topEdge','Haut','Top'),top,setTop],[tx('bottomEdge','Bas','Bottom'),bottom,setBottom],
      [tx('leftEdge','Bord gauche','Left edge'),left,setLeft],[tx('rightEdge','Bord droit','Right edge'),right,setRight]].map(([title,n,set])=>
      <label key={title} className="my-2 flex items-center gap-2 text-sm">
        {title}<input className="min-w-0 flex-1 accent-teal-300" type="range" min="0" max="45" step="0.5" aria-label={title}
          value={n} disabled={busy} onChange={e=>set(e.target.valueAsNumber)}/>{n} %
      </label>)}
    <button type="button" className="rounded bg-teal-300 px-3 py-2 text-sm font-bold text-black disabled:opacity-40"
      disabled={busy||!rect||!(left||right||top||bottom)} onClick={()=>cut(left,right,top,bottom)}>{tx('cutFree','Vérifier la coupe · Gratuit','Review crop · Free')}</button>
    {!top&&!bottom&&<details>
      <summary className="cursor-pointer text-sm text-white/70">{tx('paint','Retoucher avec l’IA en conservant la largeur','Retouch with AI and keep the width')}</summary>
      <p className="text-sm">{tx('paintHelp','Les bandes retirées dans l’aperçu seront repeintes.','The strips removed in the preview will be repainted.')}</p>
      <button type="button" className="rounded border border-white/25 px-3 py-2 text-sm disabled:opacity-40"
        disabled={!ready||!(left||right)} onClick={()=>apply(left,right)}>{tx('repaint','Repeindre les bords','Repaint edges')}{cost}</button>
    </details>}
    </>}
  </div>;
}
