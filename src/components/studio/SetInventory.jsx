import React,{useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Loader2,ScanSearch} from 'lucide-react';
import {base44} from '@/api/base44Client';
import {supabase} from '@/api/supabaseClient';
import {getPlatformLanguage} from '@/lib/translationDictionary';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {inventoryRequest,inventorySuggestions,objectRoles} from '@/lib/setInventory';

function useLabels(){
  const translate=useStudioTranslation();
  return (key,fr,en)=>translate('setdesigner.inventory.'+key,{fr,en});
}

export function AnalyzeSet({source,existing,onAdd,disabled,busy,setBusy}) {
  const t=useLabels();
  const [message,setMessage]=useState('');
  const current=useRef(null);
  current.current={source,existing};
  const price=useQuery({queryKey:['set-inventory','ai_text'],enabled:!!source,retry:1,
    queryFn:async()=>{
      const {data,error}=await supabase.from('tool_pricing').select('token_cost')
        .eq('tool_id','ai_text').eq('is_active',true).order('updated_date',{ascending:false}).limit(1).maybeSingle();
      if(error||data?.token_cost==null||!Number.isFinite(+data.token_cost)||+data.token_cost<0) throw Error();
      return +data.token_cost;
    }});
  if(!source)return null;
  const analyze=async()=>{
    if(busy||disabled||price.data==null)return;
    setBusy(true);setMessage('');
    try{
      const result=await base44.integrations.Core.InvokeLLM(inventoryRequest(source,getPlatformLanguage()));
      if(current.current.source!==source){
        setMessage(t('changed','Image modifiée. Analyse écartée.','Image changed. Analysis discarded.'));
        return;
      }
      const items=inventorySuggestions(result,source,current.current.existing);
      if(items.length){
        onAdd(items);
        setMessage(t('found','Éléments à vérifier ci-dessous','Items to review below')+' · '+items.length);
      }else setMessage(t('none','Aucun nouvel élément reconnu. Tracez un cadre manuellement.','No new items found. Draw a box manually.'));
    }catch(error){
      setMessage(error.status===402?t('creditsLow','Crédits insuffisants.','Insufficient credits.'):
        t('failed','Analyse indisponible. Vos sélections sont conservées.','Analysis unavailable. Your selections are preserved.'));
    }finally{setBusy(false);}
  };
  return <div className="mt-3 flex flex-wrap items-center gap-3">
    <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded bg-[#23c7be] px-4 py-2 text-sm font-bold text-black disabled:opacity-60"
      disabled={disabled||busy||price.data==null||price.isFetching} onClick={analyze}>
      {busy?<Loader2 size={16} className="animate-spin"/>:<ScanSearch size={17}/>}
      {busy?t('running','Analyse en cours…','Analyzing…'):t('action','Analyser le décor','Analyze set')}
      {price.data!=null&&' · '+price.data+' '+t('credits','crédits','credits')}
    </button>
    {price.isError&&<button className="text-sm underline" type="button" onClick={()=>price.refetch()}>{t('retry','Tarif indisponible · Réessayer','Price unavailable · Retry')}</button>}
    <p className="max-w-xl text-xs leading-5 text-white/75">{t('help','Vérifiez les cadres et les positions proposés avant d’ajouter les références. Les distances sont estimées.','Review suggested boxes and placements before adding references. Distances are estimates.')}</p>
    <p role="status" className="w-full text-sm text-teal-200">{message}</p>
  </div>;
}

export function ObjectPlacement({item,onChange}) {
  const t=useLabels();
  const roles=[
    t('furniture','Meuble','Furniture'),t('prop','Accessoire','Prop'),t('dressing','Décoration','Set dressing'),
    t('background','Arrière-plan','Background'),t('architecture','Architecture','Architecture'),t('lighting','Éclairage','Lighting')
  ];
  const input='mt-1 block w-full min-w-0 rounded border border-white/20 bg-black p-2 text-sm text-white';
  return <details className="rounded border border-white/10 p-2 text-xs text-white/80">
    <summary className="cursor-pointer py-1 font-semibold text-teal-200">{t('placement','Fiche et placement','Details and placement')}</summary>
    <div className="mt-2 grid gap-3">
      <label>{t('role','Type d’élément','Item type')}
        <select className={input} value={item.role} onChange={e=>onChange({role:e.target.value})}>
          {objectRoles.map((role,i)=><option key={role} value={role}>{roles[i]}</option>)}
        </select>
      </label>
      {[
        ['appearance','Quels matériaux et couleurs ?','Which materials and colors?'],
        ['anchor','Où se trouve cet élément ? Près de quel repère ?','Where is it relative to a landmark?'],
        ['distance','À quelle distance du repère ?','How far from the landmark?'],
        ['orientation','Vers quoi est-il orienté ?','Which way does it face?'],
        ['dimensions','Quelle taille ou quelles dimensions ?','What size or dimensions?']
      ].map(([key,fr,en])=><label key={key}>{t(key,fr,en)}
        <input className={input} maxLength={180} value={item[key]||''} onChange={e=>onChange({[key]:e.target.value})}/>
      </label>)}
      <label className="flex items-start gap-2 text-sm"><input className="mt-1 accent-teal-400" type="checkbox" checked={!!item.continuity}
        onChange={e=>onChange({continuity:e.target.checked})}/>{t('use','Guider les autres angles après enregistrement','Guide other camera angles after saving')}</label>
    </div>
  </details>;
}
