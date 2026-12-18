import React from 'react';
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

export function MimHistory({query,id}) {
  const t=useStudioTranslation();
  if(!id) return null;
  if(query.isError) return <button type="button" className="text-amber-300" onClick={()=>query.refetch()}>
    {t('MIM retry',{fr:'Registre indisponible · Réessayer',en:'Registry unavailable · Retry'})}</button>;
  if(!query.data) return <p>{t('MIM loading',{fr:'Consultation du registre…',en:'Reading registry…'})}</p>;
  const {history,latest}=query.data;
  if(!latest) return <p>{t('MIM empty',{fr:'Aucune édition enregistrée. Le certificat sera créé à la publication du MIM.',en:'No recorded editions. A certificate will be created when you publish the MIM.'})}</p>;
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
  return <div className="space-y-2 border-t border-white/15 pt-3">
    <p className="text-teal-200">{t('MIM signed',{fr:'Registre MIM · Signature Ed25519',en:'MIM registry · Ed25519 signature'})}</p>
    <p className="break-all">SHA-256 · {latest.record.sha256}</p>
    <p>{t('MIM scope',{fr:'La signature couvre le relevé des pages et des références médias. Les droits restent à vérifier.',en:'The signature covers page records and media references. Rights require separate review.'})}</p>
    <div className="max-h-44 overflow-auto">{history.map(({edition,date})=>
      <div key={edition} className="flex flex-wrap items-center gap-3 border-t border-white/10 py-2">
        <strong>{t('MIM edition',{fr:'Édition',en:'Edition'})} {edition}</strong>
        <time>{new Date(edition===latest.record.edition?latest.record.recordedAt:date).toLocaleString()}</time>
        <button type="button" className="underline" onClick={()=>download(edition,false)}>{t('MIM certificate',{fr:'Certificat public',en:'Public certificate'})}</button>
        <button type="button" className="underline" onClick={()=>download(edition,true)}>{t('MIM private',{fr:'Provenance privée',en:'Private provenance'})}</button>
      </div>)}</div>
    <a href="/api/mim" target="_blank" rel="noreferrer" className="inline-block underline">{t('MIM verify',{fr:'Vérifier un certificat',en:'Verify a certificate'})}</a>
  </div>;
}
