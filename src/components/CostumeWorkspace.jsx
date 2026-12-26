import LodgeVariantEditor from './LodgeVariantEditor';
import {variantPrompt} from '@/lib/lodgeVariant';
import React, { useEffect, useState } from 'react';
import { Bookmark, Coins, ImagePlus, Loader2, Shirt, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { useAiModelOptions } from '@/hooks/useAiModelOptions';
import { useAiPriceQuote } from '@/hooks/useAiPriceQuote';
import { useAssistantTool } from '@/lib/AppContext';
import ActorCostumeTemplates from '@/components/ActorCostumeTemplates';
import SaveToVaultModal from '@/components/studio/SaveToVaultModal';

export default function CostumeWorkspace({ active, userEmail, references, setReferences, onPick, onBusy, variant }) {
  const t = useStudioTranslation();
  const qc = useQueryClient();
  const [base, setBase] = useState(variant ? {url:variant.portrait,title:variant.roleName} : null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [result, setResult] = useState(null);
  const [ratio, setRatio] = useState('4:3');
  const [model, setModel] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const busy = generating || uploading || saveOpen;
  useEffect(() => { if (!variant) onBusy(busy); }, [busy, onBusy, variant]);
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
  const prompt = variant ? variantPrompt(variant.kind,description) : 'Create a reusable wardrobe design on the supplied neutral mannequin. Preserve exactly the four full-body views, their order, scale, pose, proportions and framing from the base sheet. The same clothing, footwear, accessories, colors, materials and construction must be consistent across every view. Do not add a portrait, extra panels, text, borders, or a new identity. Clothing design: ' + description.trim();
  const refUrls = references.map(ref => ref.url);
  const input = { aspect_ratio: ratio, prompt, image_urls: base ? [base.url, ...refUrls] : [], angle_urls: [], reference_sheet_url: base?.url || null, costume_url: refUrls[0] || null, look_reference_urls: refUrls };
  const { options, loading: modelsLoading } = useAiModelOptions({ service:'generateCharacterSheet', kind:'image', input, enabled:active && Boolean(base) });
  const effectiveModel = options.some(item => item.model_key === model) ? model : options.find(item => item.recommended)?.model_key || options[0]?.model_key || null;
  useAssistantTool({
    active: active && !variant,
    snapshot: { tool_key: 'costume', section: 'Costume Creator', field: 'costume_description', value: description, busy, project_name: name, details: { mannequin_title: base?.title || base?.name || null, has_mannequin: Boolean(base), reference_titles: references.map(ref => ref.title || '').slice(0, 12), aspect_ratio: ratio, selected_model: effectiveModel, preserve_base_views: true } },
    apply: (text, mode) => setDescription(current => mode === 'replace' ? text : [current.trim(), text].filter(Boolean).join('\n\n')),
  });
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
  const generate = async variantName => {
    if (!base || !effectiveModel || busy || (!description.trim() && !references.length)) return;
    setGenerating(true);
    try {
      const { data } = await base44.functions.invoke('generateCharacterSheet', { ...input, source_mode:'sheet', prompt_override:prompt, replace_preset:true, model_key:effectiveModel });
      if (!data?.file_url) throw new Error(data?.error || t('actor.costume.generate_error','Costume generation failed'));
      if (variant) return variant.complete(variantName,data.file_url);
      setResult(data.file_url);
    } catch (error) { toast.error(error.message || t('actor.costume.generate_error','Costume generation failed')); }
    finally { setGenerating(false); }
  };
  if (variant) return <LodgeVariantEditor variant={variant} description={description} setDescription={setDescription}
    options={options} model={effectiveModel} setModel={setModel} input={input} loading={modelsLoading} generate={generate}/>;
  const control = 'rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white';
  return <div className="mx-auto grid w-full max-w-7xl gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:p-6">
    <div className="min-w-0 space-y-4">
      <ActorCostumeTemplates selectedUrl={base?.url} disabled={busy} onSelect={asset => {setBase(asset);setResult(null);}} />
      <section className="space-y-3 rounded-xl border border-white/10 bg-[#121214] p-4">
        <label className="block text-sm font-bold">{t('actor.costume.name','Costume name')}<input className={control+' mt-2 block w-full'} value={name} onChange={e=>setName(e.target.value)} /></label>
        <label className="block text-sm font-bold">{t('actor.costume.description','Describe clothing, materials, colors and accessories')}<textarea className={control+' mt-2 block w-full'} rows={4} value={description} disabled={busy} onChange={e=>setDescription(e.target.value)} /></label>
        <h3 className="text-sm font-bold">{t('actor.costume.references','Wardrobe references')}</h3>
        <div className="flex flex-wrap gap-2">
          <label className={control+' flex cursor-pointer items-center gap-2'}><Upload size={15}/>{t('actor.costume.upload','Upload image')}<input type="file" multiple accept="image/*" className="hidden" disabled={busy} onChange={upload}/></label>
          <button type="button" className={control} disabled={busy} onClick={()=>onPick('vault')}>{t('actor.costume.vault','My Vault')}</button>
          <button type="button" className={control} disabled={busy} onClick={()=>onPick('shop')}>{t('actor.costume.shop','Assets Shop')}</button>
        </div>
        <div className="grid grid-cols-3 gap-2">{references.map((ref,i)=><div key={ref.url+':'+i} className="relative aspect-[4/3] overflow-hidden rounded-lg border border-white/10 bg-black"><img src={ref.url} alt={ref.title || ''} className="h-full w-full object-contain"/><button type="button" disabled={busy} aria-label={t('actor.costume.remove','Remove reference')} className="absolute right-1 top-1 rounded bg-black/80 p-1" onClick={()=>setReferences(current=>current.filter((_,j)=>j!==i))}><X size={15}/></button></div>)}</div>
        <label className="block text-sm font-bold">{t('AI Model','AI Model')}<select className={control+' mt-2 block w-full'} value={effectiveModel || ''} disabled={busy || modelsLoading || !options.length} onChange={e=>setModel(e.target.value)}>{!options.length && <option value="">{modelsLoading ? t('Loading models…','Loading models…') : t('No model configured','No model configured')}</option>}{options.map(item=><option key={item.model_key} value={item.model_key}>{item.name || item.model_key}</option>)}</select></label>
        <button type="button" onClick={generate} disabled={busy || !base || !effectiveModel || modelsLoading || priceLoading || !quote || (!description.trim() && !references.length)} className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-300 px-4 py-3 font-bold text-black disabled:opacity-35">{generating ? <Loader2 size={17} className="animate-spin"/> : <Shirt size={17}/>} {generating ? t('Generating…','Generating…') : t('actor.costume.generate','Generate costume')} <span className="flex items-center gap-1 text-xs"><Coins size={13}/>{priceLoading ? '…' : quote?.credits || '—'}</span></button>
      </section>
    </div>
    <section className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-[#121214] p-4 lg:self-start">
      <h3 className="font-bold">{t('actor.costume.preview','Costume preview')}</h3>
      <div className="flex min-h-48 items-center justify-center rounded-lg bg-black/40">{result || base ? <img src={result || base.url} alt={name || t('actor.costume.preview','Costume preview')} className="max-h-[65vh] w-full object-contain"/> : <ImagePlus size={36} className="text-white/25"/>}</div>
      <button type="button" disabled={!result || busy || !userEmail} onClick={()=>setSaveOpen(true)} className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/20 px-3 py-3 font-bold disabled:opacity-35"><Bookmark size={17}/>{t('Save to Vault','Save to Vault')}</button>
    </section>
    {saveOpen && result && <SaveToVaultModal userEmail={userEmail} imageUrl={result} mediaType="image" assetCategory="costume" suggestedName={name.trim() || t('actor.costume.title','Costume')} onClose={()=>setSaveOpen(false)} onSaved={()=>{setSaveOpen(false);qc.invalidateQueries({queryKey:['vaultAssetsForCharacterDesigner',userEmail]});toast.success(t('actor.costume.vault_saved','Costume saved to Vault'));}}/>}
  </div>;
}
