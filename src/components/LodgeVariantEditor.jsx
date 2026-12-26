import React, {useRef,useState} from 'react';
import {ArrowLeft,Loader2,WandSparkles} from 'lucide-react';
import {useAiPriceQuote} from '@/hooks/useAiPriceQuote';
import {useStudioTranslation} from '@/lib/useStudioTranslation';

const field='mt-1 w-full rounded-lg border border-white/20 bg-[#181a1e] p-2 text-sm text-white';

export function QuoteButton({input,model,run,busy,t,disabled=false}) {
  const {quote,loading}=useAiPriceQuote({service:'generateCharacterSheet',kind:'image',input,modelKey:model});
  const locked=useRef(false);
  return <button type="button" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal-300 px-3 py-2 font-bold text-black disabled:opacity-60"
    disabled={disabled || busy || loading || !quote?.credits} onClick={async()=>{
      if(locked.current || !quote?.credits) return;
      locked.current=true;
      try {await run();} finally {locked.current=false;}
    }}>
    {busy?<Loader2 size={16} className="animate-spin"/>:<WandSparkles size={16}/>}
    {busy?t('working','Création en cours…','Creating…'):quote?.credits?
      t('generate','Générer et ajouter à la loge','Generate and add to dressing room')+' · '+quote.credits+' '+t('credits','crédits','credits'):
      loading?t('pricing','Calcul du prix…','Getting price…'):t('waiting','En attente du tarif','Waiting for price')}
  </button>;
}

// Only the current role is available in this view of the studio tools.
export default function LodgeVariantEditor({variant,description,setDescription,options,model,setModel,input,loading,generate}) {
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('scenorama.variant.'+key,{fr,en});
  const [name,setName]=useState(variant.label+' '+variant.number);
  const [ready,setReady]=useState(null);
  const [busy,setBusy]=useState(false);
  async function run() {
    if(busy || !ready || !description.trim() || !name.trim()) return;
    setBusy(true);
    variant.onBusy(true);
    try {await generate(name.trim());}
    finally {variant.onBusy(false);setBusy(false);}
  }
  return <div className="space-y-3 rounded-xl border border-teal-300/40 bg-[#101619] p-3 text-sm text-white">
    <button type="button" className="flex items-center gap-2 text-teal-200" disabled={busy} onClick={variant.cancel}>
      <ArrowLeft size={16}/>{t('back','Retour à la loge','Back to dressing room')}</button>
    <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(140px,1fr)_2fr]">
      <div className="min-w-0">
        <h3 className="mb-2 font-bold">{variant.roleName} · {variant.label}</h3>
        <img className="max-h-72 w-full rounded-lg bg-black object-contain" alt={variant.roleName} src={variant.portrait}
          onLoad={()=>setReady(true)} onError={()=>setReady(false)}/>
        {ready===false && <p role="alert">{t('invalid','Portrait inaccessible. Remplacez-le dans la loge.','Portrait unavailable. Replace it in the dressing room.')}</p>}
      </div>
      <div className="min-w-0 space-y-3">
        <strong className="text-teal-200">{variant.toolName}</strong>
        <label className="block">{t('name','Nom de la variante','Variant name')}
          <input autoFocus disabled={busy} className={field} maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
        <label className="block">{t('direction','Décrivez le changement souhaité','Describe the change')}
          <textarea disabled={busy} rows={4} maxLength={2000} className={field} value={description} onChange={e=>setDescription(e.target.value)}/></label>
        <label className="block">{t('model','Modèle IA','AI model')}
          <select disabled={busy || loading || !options.length} className={field} value={model||''} onChange={e=>setModel(e.target.value)}>
            {!options.length && <option value="">{loading?t('loading','Chargement…','Loading…'):t('none','Aucun modèle disponible','No available model')}</option>}
            {options.map(o=><option key={o.model_key} value={o.model_key}>{o.name||o.model_key}</option>)}
          </select>
        </label>
        {ready && name.trim() && description.trim() && model && !loading &&
          <QuoteButton key={JSON.stringify([model,input])} input={input} model={model} run={run} busy={busy} t={t}/>}
      </div>
    </div>
  </div>;
}
