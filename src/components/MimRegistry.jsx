import React from 'react';
import { CheckCircle2, Download, History } from 'lucide-react';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import {supabase} from '@/api/supabaseClient';
import {toast} from 'sonner';
import {useStudioTranslation} from '@/lib/useStudioTranslation';

export async function mim(action,id,extra={}) {
  const {data:{session}}=await supabase.auth.getSession();
  const response=await fetch('/api/mim',{method:'POST',headers:{
    Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'
  },body:JSON.stringify({action,id,...extra})});
  if(!response.ok) throw Error('MIM');
  return response.json();
}

export function MimHistory({query,id,privateFiles=false}) {
  const t=useStudioTranslation();
  const [expanded,setExpanded]=React.useState(false);
  if (!id) return null;
  if (query.isError) return <button type="button" className="text-teal-300 underline" onClick={()=>query.refetch()}>
    {t('mim.history.retry',{fr:'Historique indisponible · Réessayer',en:'History unavailable · Try again'})}</button>;
  if (!query.data) return <p>{t('mim.history.loading',{fr:'Chargement de l’historique…',en:'Loading history…'})}</p>;
  const {history,latest}=query.data;
  if (!latest) return null;
  const {edition,recordedAt}=latest.record;
  const formatDate = value => new Intl.DateTimeFormat(getPlatformLanguage()==='fr'?'fr-CA':'en-CA',
    {dateStyle:'long',timeStyle:'short'}).format(new Date(value));
  async function download(edition,privateFile) {
    try {
      const result=await mim('download',id,{edition});
      const link=document.createElement('a');
      link.download=result.certificate.record.mim+'-'+edition+(privateFile?'-private':'-certificate')+'.json';
      link.href=URL.createObjectURL(new Blob([JSON.stringify(privateFile?result:result.certificate,null,2)],{type:'application/json'}));
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    } catch { toast.error(t('MIM download error',{fr:'Téléchargement impossible.',en:'Download failed.'})); }
  }
  const list = <div className="max-h-48 overflow-auto">
    {history.map(row => {
      const date = row.edition === edition ? recordedAt : row.date;
      return <div key={row.edition} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/10 py-2">
        <strong>{t('MIM edition',{fr:'Édition',en:'Edition'})} {row.edition}</strong>
        <time dateTime={date}>{formatDate(date)}</time>
        <button type="button" className="text-teal-300 underline" onClick={()=>download(row.edition,privateFiles)}>
          {privateFiles ? t('mim.history.private',{fr:'Télécharger le dossier privé',en:'Download private record'})
            : t('mim.history.get',{fr:'Télécharger le certificat',en:'Download certificate'})}
        </button>
      </div>;
    })}
  </div>;
  if (privateFiles) return <details className="border-t border-white/10 pt-3">
    <summary className="cursor-pointer font-medium text-white">{t('mim.history.provenance',{fr:'Dossier de provenance',en:'Provenance record'})}</summary>
    <p className="my-2 text-white/65">{t('mim.history.privacy',{fr:'Ces fichiers peuvent contenir votre identité et les sources de votre création. Gardez-les confidentiels.',en:'These files may include your identity and source materials. Keep them private.'})}</p>
    {list}
    <p className="mt-2 break-all text-xs text-white/60">{t('mim.history.signature',{fr:'Signature de la dernière édition',en:'Latest edition signature'})} · Ed25519 · SHA-256 · {latest.record.sha256}</p>
  </details>;
  return <div className="space-y-2 border-t border-white/10 pt-3">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <strong className="inline-flex items-center gap-2 text-teal-300"><CheckCircle2 size={17}/>
        {t('mim.history.recorded',{fr:'Publication enregistrée dans le registre MIM',en:'Publication recorded in the MIM registry'})}
      </strong>
      <span>{edition===1 ? t('mim.history.first',{fr:'Première édition',en:'First edition'}) : t('MIM edition',{fr:'Édition',en:'Edition'})+' '+edition} · <time dateTime={recordedAt}>{formatDate(recordedAt)}</time></span>
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="inline-flex items-center gap-2 rounded bg-teal-400 px-3 py-2 font-semibold text-black" onClick={()=>download(edition,false)}>
        <Download size={16}/>{t('mim.history.mine',{fr:'Télécharger mon certificat',en:'Download my certificate'})}
      </button>
      <button type="button" aria-expanded={expanded} className="inline-flex items-center gap-2 rounded border border-white/25 px-3 py-2 text-white" onClick={()=>setExpanded(!expanded)}>
        <History size={16}/>{t('mim.history.see',{fr:'Consulter mon historique',en:'View my history'})}
      </button>
    </div>
    {expanded && list}
  </div>;
}
