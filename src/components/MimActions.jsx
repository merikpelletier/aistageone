import React,{useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {toast} from 'sonner';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {mim} from './MimRegistry';
import {supabase} from '@/api/supabaseClient';
import {matchesListing} from '@/lib/mimEvents';

function download(data,filename){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(data instanceof Blob?data:new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export function MimWarnings(){
  const t=useStudioTranslation();
  useEffect(()=>{
    const warn=()=>toast.warning(t('mim.warning',{fr:'Enregistrement MIM incomplet. Vérifiez le reçu sans relancer la création ou l’achat.',en:'MIM registration incomplete. Check the receipt without repeating generation or purchase.'}),{id:'mim-warning'});
    window.addEventListener('mim-registration-error',warn);
    return ()=>window.removeEventListener('mim-registration-error',warn);
  },[t]);
  return null;
}

export function TextReceipt({row,section=false}){
  const t=useStudioTranslation();
  const [busy,setBusy]=useState(false);
  async function get(){
    setBusy(true);
    try{
      const entry=await mim('register',null,{event:{kind:'revision',table:section?'creative_manuscript_section':'creative_manuscript',id:row.id}});
      download({...entry.certificate,details:entry.details},'MIM-'+row.id+'.json');
    }catch{window.dispatchEvent(new Event('mim-registration-error'));}
    finally{setBusy(false);}
  }
  return <button type="button" disabled={busy} onClick={get} className="text-xs text-teal-200 underline">
    {section?t('mim.textSection',{fr:'Reçu MIM de la section',en:'Section receipt'}):t('mim.manuscript',{fr:'Reçu MIM du manuscrit',en:'Manuscript receipt'})}
  </button>;
}

export function ShopMim({asset,license}){
  const t=useStudioTranslation();
  const [comparison,setComparison]=useState(null);
  const entry=useQuery({queryKey:['mim-listing',asset.id,asset.updated_at],enabled:asset.status==='published',retry:1,
    queryFn:async()=>{
      const {data:{session}}=await supabase.auth.getSession();
      const headers={'Content-Type':'application/json'};
      if(session)headers.Authorization='Bearer '+session.access_token;
      const res=await fetch('/api/mim',{method:'POST',headers,body:JSON.stringify({action:'catalog',id:asset.id})});
      if(!res.ok)throw Error('MIM');
      return res.json();
    }});
  async function acquisition(){
    try{
      const data=await mim('register',null,{event:{kind:'acquisition',id:license.id}});
      download({...data.certificate,details:data.details},'MIM-'+asset.id+'-private.json');
    }catch{window.dispatchEvent(new Event('mim-registration-error'));}
  }
  const initial=entry.data?.record?.original;
  useEffect(()=>{
    let active=true;
    setComparison(null);
    matchesListing(asset,initial?.snapshot).then(value=>{if(active)setComparison(value);}).catch(()=>{});
    return ()=>{active=false;};
  },[asset,initial?.snapshot]);
  if(asset.status!=='published')return null;
  return <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-teal-200">
    {entry.data&&<button type="button" className="underline" onClick={()=>download(entry.data,'MIM-'+asset.id+'.json')}>
      {t('mim.listing',{fr:'Reçu MIM de la fiche',en:'MIM listing receipt'})}
    </button>}
    {initial&&<span>{t('mim.firstEntry',{fr:'Inscription initiale',en:'First registered'})} · {new Date(initial.registeredAt).toLocaleDateString()}</span>}
    {comparison!==null&&<span className="text-white/70">{comparison
      ?t('mim.sameListing',{fr:'Fiche conforme à l’inscription',en:'Listing matches the registered snapshot'})
      :t('mim.changedListing',{fr:'Fiche modifiée depuis l’inscription',en:'Listing changed since registration'})}</span>}
    {entry.isError&&<button type="button" className="underline" onClick={()=>entry.refetch()}>{t('mim.retry',{fr:'Registre MIM indisponible · Réessayer',en:'MIM unavailable · Retry'})}</button>}
    {license?.id&&<button type="button" className="underline" onClick={acquisition}>{t('mim.license',{fr:'Reçu privé de licence',en:'Private license receipt'})}</button>}
  </div>;
}

export async function vaultEntry(asset){
  const actor=asset.url?.match(/\/mim-actor\/([a-f0-9]{24})\.(?:jpeg|png|webp)$/);
  if(actor)return {certificate:await mim('actorReceipt',actor[1]),signedUrl:asset.url};
  const event=asset.url?.startsWith('https://')?{kind:'media',url:asset.url,id:asset.asset_category==='upload'?'Import':'Vault',sources:[asset.source_asset_id].filter(Boolean)}:
    {kind:'revision',table:'vault_asset',id:asset.id};
  return mim('register',null,{event});
}

export async function markDownload(blob,entry){
  if(entry.signedUrl)return blob; // Existing signed files remain usable.
  const moduleUrl='/mim-download.js';
  const {markedBlob}=await import(/* @vite-ignore */ moduleUrl);
  return markedBlob(blob,entry.certificate);
}

export function VaultMim({asset}){
  const t=useStudioTranslation();
  const [busy,setBusy]=useState(false);
  async function save(file){
    setBusy(true);
    try {
      const entry=await vaultEntry(asset);
      if(!file)return download(entry.certificate.record.schema==='MIM/Event/1'?{...entry.certificate,details:entry.details}:entry.certificate,'MIM-'+asset.id+'.json');
      if(!entry.signedUrl&&entry.certificate.record.schema==='MIM/Event/1')return toast.info(t('mim.detached',{fr:'Reçu séparé disponible pour cette ressource. Le fichier original reste inchangé.',en:'A separate receipt is available. The original is unchanged.'}));
      const res=await fetch(entry.signedUrl||asset.url);
      if(!res.ok)throw Error();
      download(await markDownload(await res.blob(),entry),'MIM-'+asset.id+'.'+entry.certificate.record.format);
    }catch{window.dispatchEvent(new Event('mim-registration-error'));}
    finally{setBusy(false);}
  }
  return <div className="flex flex-wrap gap-3 text-xs text-teal-200">
    <button type="button" disabled={busy} className="underline" onClick={()=>save(false)}>{t('mim.receipt',{fr:'Reçu MIM',en:'MIM receipt'})}</button>
    {asset.url?.startsWith('https://')&&<button type="button" disabled={busy} className="underline" onClick={()=>save(true)}>{t('mim.file',{fr:'Copie signée',en:'Signed copy'})}</button>}
    <a className="underline" href="/api/mim" target="_blank" rel="noreferrer">{t('mim.verify',{fr:'Vérifier',en:'Verify'})}</a>
  </div>;
}
