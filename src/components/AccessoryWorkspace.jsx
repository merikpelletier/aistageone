import {QuoteButton} from './LodgeVariantEditor';
import React, { useEffect, useState } from 'react';
import { Bookmark, Coins, ImagePlus, Loader2, Shirt, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { useAiModelOptions } from '@/hooks/useAiModelOptions';
import { useAiPriceQuote } from '@/hooks/useAiPriceQuote';
import ActorAccessoryTemplates, { ACCESSORY_ZONES } from '@/components/ActorAccessoryTemplates';
import SaveToVaultModal from '@/components/studio/SaveToVaultModal';
import { useAssetPublicationTaxonomy, catalogLabel } from '@/hooks/useAssetPublicationTaxonomy';
import { getPlatformLanguage } from '@/lib/translationDictionary';

import { fitAccessoryCanvas, accessoryCropRect } from '@/lib/accessoryCanvas.mjs';

async function loadAccessoryImage(url) {
  const image=new Image();
  image.crossOrigin='anonymous';
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('Unable to read accessory image'));image.src=url;});
  return image;
}
function accessoryCanvas(width,height) {
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas unavailable');return {canvas,ctx};
}
async function uploadAccessoryCanvas(canvas,name) {
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Image encoding failed')),'image/png'));
  const {file_url}=await base44.integrations.Core.UploadFile({file:new File([blob],name,{type:'image/png'}),saveToVault:false});
  if(!file_url)throw new Error('Image upload failed');return file_url;
}
async function prepareAccessoryBase(url,ratio) {
  const img=await loadAccessoryImage(url);
  const layout=fitAccessoryCanvas(img.naturalWidth,img.naturalHeight,ratio);
  if(layout.canvasWidth===layout.width && layout.canvasHeight===layout.height)return {url,layout};
  const {canvas,ctx}=accessoryCanvas(layout.canvasWidth,layout.canvasHeight);
  // Extend only the edge pixels into the new margins, matching the original background.
  if(layout.y>0)ctx.drawImage(img,0,0,layout.width,1,layout.x,0,layout.width,layout.y);
  const bottom=layout.canvasHeight-layout.y-layout.height;
  if(bottom>0)ctx.drawImage(img,0,layout.height-1,layout.width,1,layout.x,layout.y+layout.height,layout.width,bottom);
  if(layout.x>0)ctx.drawImage(img,0,0,1,layout.height,0,0,layout.x,layout.canvasHeight);
  const right=layout.canvasWidth-layout.x-layout.width;
  if(right>0)ctx.drawImage(img,layout.width-1,0,1,layout.height,layout.x+layout.width,0,right,layout.canvasHeight);
  ctx.drawImage(img,layout.x,layout.y);
  return {url:await uploadAccessoryCanvas(canvas,'accessory-generation-base.png'),layout};
}
async function cropAccessoryResult(url,layout) {
  if(layout.canvasWidth===layout.width && layout.canvasHeight===layout.height)return url;
  const img=await loadAccessoryImage(url);
  const rect=accessoryCropRect(layout,img.naturalWidth,img.naturalHeight);
  const {canvas,ctx}=accessoryCanvas(rect.width,rect.height);
  ctx.drawImage(img,rect.x,rect.y,rect.width,rect.height,0,0,rect.width,rect.height);
  return uploadAccessoryCanvas(canvas,'accessory-result.png');
}

export default function AccessoryWorkspace({ active, userEmail, references, setReferences, onPick, onBusy, variant }) {
  const t = useStudioTranslation();
  const qc = useQueryClient();
  const [base, setBase] = useState(null);
  const [zone,setZone]=useState('head');
  const [type,setType]=useState('');
  const zoneInfo=ACCESSORY_ZONES.find(item=>item.key===zone);
  const taxonomy=useAssetPublicationTaxonomy(active);
  const accessoryCategory=taxonomy.data?.categories.find(item=>item.key==='accessories');
  const accessoryTypes=(taxonomy.data?.subcategories||[]).filter(item=>item.category_id===accessoryCategory?.id);
  const typeInfo=accessoryTypes.find(item=>item.id===type);
  useEffect(()=>{if(taxonomy.isSuccess&&!typeInfo)setType('');},[taxonomy.data,type]);
  const [name, setName] = useState(variant ? variant.label+' '+variant.number : '');
  const [description, setDescription] = useState('');
  const [result, setResult] = useState(null);
  const [ratio, setRatio] = useState('4:3');
  const [model, setModel] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const busy = generating || uploading || saveOpen;
  useEffect(() => { onBusy(busy); }, [busy, onBusy]);
  useEffect(() => {
    if (!base?.url) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled || !img.naturalHeight) return;
      const value = img.naturalWidth / img.naturalHeight;
      const choices = [['4:3',4/3],['3:4',3/4],['16:9',16/9],['9:16',9/16],['1:1',1]];
      setRatio(choices.reduce((best,item) => Math.abs(Math.log(value/item[1])) < Math.abs(Math.log(value/best[1])) ? item : best)[0]);
    };
    img.src = base.url;
    return () => { cancelled = true; };
  }, [base?.url]);
  const prompt = 'IMAGE 1 IS THE EXACT OUTPUT COMPOSITION. Perform a localized image edit of Image 1, not a new character sheet. Output exactly one image containing exactly the same number of mannequin views, in exactly the same positions, rows, columns, order, crop and relative sizes as Image 1. Every source view must appear exactly once. Never create a second row, duplicate views, add close-ups, panels, portraits, labels, borders or extra objects. If the reference has a single row, keep a single row even when the output canvas has a different aspect ratio: use empty matching background above and below rather than filling the space with more views. Preserve the gray mannequin, its silhouette, pose, background and lighting outside the requested edit. Additional images are accessory design references only, never layout references. Apply only the requested '+(typeInfo?.label_en||typeInfo?.label_fr||'accessory')+' to the '+zoneInfo.label+' region, consistently in every applicable existing view. User design (appearance only; never changes the layout): ' + description.trim() + '. FINAL REQUIREMENT: one-to-one edit of Image 1; no extra views, no repeated row, no new layout.';
  const refUrls = references.map(ref => ref.url);
  const input = { aspect_ratio: ratio, prompt, image_urls: base ? [base.url, ...refUrls] : [], angle_urls: [], reference_sheet_url: base?.url || null, costume_url: refUrls[0] || null, look_reference_urls: refUrls };
  const { options, loading: modelsLoading } = useAiModelOptions({ service:'generateCharacterSheet', kind:'image', input, enabled:active && Boolean(base) });
  const effectiveModel = options.some(item => item.model_key === model) ? model : options.find(item => item.recommended)?.model_key || options[0]?.model_key || null;
  const { quote, loading: priceLoading } = useAiPriceQuote({ service:'generateCharacterSheet', kind:'image', input, modelKey:effectiveModel, enabled:!variant && active && Boolean(base && effectiveModel) });
  const upload = async event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length || busy) return;
    setUploading(true);
    try {
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        const { file_url: url } = await base44.integrations.Core.UploadFile({file, saveToVault:false});
        if (url) setReferences(current => [...current, {url,title:file.name}]);
      }
    } catch (error) { toast.error(t('actor.costume.upload_error','Image upload failed') + ': ' + error.message); }
    finally { setUploading(false); }
  };
  const generate = async () => {
    if (!base || !effectiveModel || (!typeInfo || taxonomy.isError) || busy || (!description.trim() && !references.length)) return;
    setGenerating(true);
    try {
      const prepared=await prepareAccessoryBase(base.url,ratio);
      const layoutPrompt=prompt+' The input already has the requested canvas ratio. Any added outer margins are background only; keep the mannequin views inside their existing central region and never fill the margins with new views.';
      const { data } = await base44.functions.invoke('generateCharacterSheet', { ...input, image_urls:[prepared.url,...refUrls], reference_sheet_url:prepared.url, prompt:layoutPrompt, source_mode:'sheet', prompt_override:layoutPrompt, replace_preset:true, model_key:effectiveModel });
      if (!data?.file_url) throw new Error(data?.error || t('actor.accessory.generate_error','Accessory generation failed'));
      // Retain the paid output if post-processing fails, so it is never lost.
      setResult(data.file_url);
      const cropped=await cropAccessoryResult(data.file_url,prepared.layout).catch(error=>{
        if (!variant) throw error;
        return data.file_url;
      });
      if (variant) return variant.complete(name,cropped || data.file_url);
      setResult(cropped);
    } catch (error) { toast.error(error.message || t('actor.accessory.generate_error','Accessory generation failed')); }
    finally { setGenerating(false); }
  };
  const control = 'rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white';
  return <div className="mx-auto grid w-full max-w-7xl gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:p-6">
    <div className="min-w-0 space-y-4">
      <section className="space-y-2 rounded-xl border border-white/10 bg-[#121214] p-4">
        <label className="block text-sm font-bold">{t('actor.accessory.zone','Body zone')}<select style={{colorScheme:"dark",backgroundColor:"#15181c",color:"#f4f4f5"}} className={control+' mt-2 block w-full'} value={zone} disabled={busy} onChange={e=>{const next=ACCESSORY_ZONES.find(item=>item.key===e.target.value);setZone(next.key);setType('');setBase(null);setResult(null);}}>{ACCESSORY_ZONES.map(item=><option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} key={item.key} value={item.key}>{t('actor.accessory.zone.'+item.key,item.label)}</option>)}</select></label>
        <label className="block text-sm font-bold">{t('actor.accessory.type','Accessory type')}<select style={{colorScheme:"dark",backgroundColor:"#15181c",color:"#f4f4f5"}} className={control+' mt-2 block w-full'} value={type} disabled={busy} onChange={e=>{setType(e.target.value);setResult(null);}}><option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} value="">{t('shop.selectsubcategory','Choose a subcategory')}</option>{accessoryTypes.map(item=><option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} key={item.id} value={item.id}>{catalogLabel(item,getPlatformLanguage())}</option>)}</select></label>
      </section>
      <ActorAccessoryTemplates zone={zone} selectedUrl={base?.url} disabled={busy} onSelect={asset => {setBase(asset);setResult(null);}} />
      <section className="space-y-3 rounded-xl border border-white/10 bg-[#121214] p-4">
        <label className="block text-sm font-bold">{t('actor.accessory.name','Accessory name')}<input className={control+' mt-2 block w-full'} value={name} onChange={e=>setName(e.target.value)} /></label>
        <label className="block text-sm font-bold">{t('actor.accessory.description','Describe the accessory, materials, colors and details')}<textarea className={control+' mt-2 block w-full'} rows={4} value={description} disabled={busy} onChange={e=>setDescription(e.target.value)} /></label>
        <h3 className="text-sm font-bold">{t('actor.accessory.references','Accessory references')}</h3>
        <div className="flex flex-wrap gap-2">
          <label className={control+' flex cursor-pointer items-center gap-2'}><Upload size={15}/>{t('actor.costume.upload','Upload image')}<input type="file" multiple accept="image/*" className="hidden" disabled={busy} onChange={upload}/></label>
          <button type="button" className={control} disabled={busy} onClick={()=>onPick('vault')}>{t('actor.costume.vault','My Vault')}</button>
          <button type="button" className={control} disabled={busy} onClick={()=>onPick('shop')}>{t('actor.costume.shop','Assets Shop')}</button>
        </div>
        <div className="grid grid-cols-3 gap-2">{references.map((ref,i)=><div key={ref.url+':'+i} className="relative aspect-[4/3] overflow-hidden rounded-lg border border-white/10 bg-black"><img src={ref.url} alt={ref.title || ''} className="h-full w-full object-contain"/><button type="button" disabled={busy} aria-label={t('actor.costume.remove','Remove reference')} className="absolute right-1 top-1 rounded bg-black/80 p-1" onClick={()=>setReferences(current=>current.filter((_,j)=>j!==i))}><X size={15}/></button></div>)}</div>
        <label className="block text-sm font-bold">{t('AI Model','AI Model')}<select style={{colorScheme:"dark",backgroundColor:"#15181c",color:"#f4f4f5"}} className={control+' mt-2 block w-full'} value={effectiveModel || ''} disabled={busy || modelsLoading || !options.length} onChange={e=>setModel(e.target.value)}>{!options.length && <option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} value="">{modelsLoading ? t('Loading models…','Loading models…') : t('No model configured','No model configured')}</option>}{options.map(item=><option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} key={item.model_key} value={item.model_key}>{item.name || item.model_key}</option>)}</select></label>
        {variant ? (base && effectiveModel && <QuoteButton key={JSON.stringify([effectiveModel,input])}
          input={input} model={effectiveModel} run={generate} busy={generating}
          disabled={busy || modelsLoading || !typeInfo || taxonomy.isError || !name.trim() || (!description.trim() && !references.length)}
          t={(key,fr,en)=>t('scenorama.variant.'+key,{fr,en})}/>) :
          <button type="button" onClick={generate} disabled={busy || !base || !typeInfo || taxonomy.isError || !effectiveModel || modelsLoading || priceLoading || !quote || (!description.trim() && !references.length)} className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-300 px-4 py-3 font-bold text-black disabled:opacity-35">{generating ? <Loader2 size={17} className="animate-spin"/> : <Shirt size={17}/>} {generating ? t('Generating…','Generating…') : t('actor.accessory.generate','Generate accessory')} <span className="flex items-center gap-1 text-xs"><Coins size={13}/>{priceLoading ? '…' : quote?.credits || '—'}</span></button>}
      </section>
    </div>
    <section className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-[#121214] p-4 lg:self-start">
      <h3 className="font-bold">{t('actor.accessory.preview','Accessory preview')}</h3>
      <div className="flex min-h-48 items-center justify-center rounded-lg bg-black/40">{result || base ? <img src={result || base.url} alt={name || t('actor.accessory.preview','Accessory preview')} className="max-h-[65vh] w-full object-contain"/> : <ImagePlus size={36} className="text-white/25"/>}</div>
      {!variant && <button type="button" disabled={!result || busy || !userEmail} onClick={()=>setSaveOpen(true)} className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/20 px-3 py-3 font-bold disabled:opacity-35"><Bookmark size={17}/>{t('Save to Vault','Save to Vault')}</button>}
    </section>
    {saveOpen && result && <SaveToVaultModal userEmail={userEmail} imageUrl={result} mediaType="image" assetCategory="accessories" initialSubcategoryId={type} suggestedName={name.trim() || t('actor.accessory.title','Accessory')} onClose={()=>setSaveOpen(false)} onSaved={()=>{setSaveOpen(false);qc.invalidateQueries({queryKey:['vaultAssetsForCharacterDesigner',userEmail]});toast.success(t('actor.accessory.vault_saved','Accessory saved to Vault'));}}/>}
  </div>;
}
