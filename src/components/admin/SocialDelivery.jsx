import React,{useEffect,useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/api/base44Client';

const key=['marketing-social-deliveries'];
const button='px-3 py-2 border border-white/30 text-sm disabled:opacity-40';
const messages={
 published:['Published','Publié'],sending:['Sending · check history','Envoi en cours · vérifier l’historique'],
 failed:['Submission failed','Échec de l’envoi'],unknown:['Unconfirmed · check the network before taking any action','Envoi incertain · vérifie directement sur le réseau avant toute action'],
 duplicate:['Already submitted · check history','Déjà envoyé · consulte l’historique'],
 account:['Reconnect this account in Social Accounts.','Reconnecte ce compte dans Comptes sociaux.'],
 stale:['The draft or account changed. Reopen the preview.','Le brouillon ou le compte a changé. Rouvre l’aperçu.'],
 check:['Check the connection and delivery history.','Vérifie la connexion et l’historique des envois.'],
 photo:['Unable to prepare the photo. Check image format and size.','Impossible de préparer la photo. Vérifie son format et sa taille.'],
 instagram:['Use a caption of up to 2,200 characters including the link and 1–10 authorized photos.','Utilise une légende de 2 200 caractères maximum, lien inclus, et 1 à 10 photos autorisées.'],
 linkedin:['Use up to 3,000 characters including the link and 0–10 authorized photos.','Utilise jusqu’à 3 000 caractères, lien inclus, et 0 à 10 photos autorisées.']
};
export function useSocialHistory(enabled,lang,t){
 const q=useQuery({queryKey:key,enabled,queryFn:async()=>{
   const {data,error}=await supabase.from('marketing_social_deliveries').select('id,draft_id,network,state,created_at,account_name,title,language,remote_id,error_code').order('created_at',{ascending:false});
   if(error)throw error;
   return data;
 },refetchInterval:query=>query.state.data?.some(x=>x.state==='sending'&&Date.now()-Date.parse(x.created_at)<180000)?5000:false});
 const label=(en,fr)=>lang==='fr'&&t(en)===en?fr:t(en);
 const msg=k=>label(...(messages[k]||messages.check));
 const status=r=>q.data?.find(x=>x.network===r.network&&x.draft_id===r.id&&x.state!=='failed');
 return {enabled,q,label,msg,status};
}
export function SocialHistory({h}){
 if(!h.enabled)return null;
 if(h.q.isError)return <p role="alert">{h.msg('check')} <button className={button} onClick={()=>h.q.refetch()}>{h.label('Refresh','Actualiser')}</button></p>;
 if(!h.q.data?.length)return null;
 return <details className="border border-white/20 p-3 text-sm">
   <summary className="cursor-pointer">{h.label('Delivery history','Historique des envois')} · Instagram / LinkedIn ({h.q.data.length})</summary>
   {h.q.data.map(x=><div key={x.id} className="border-t border-white/10 mt-2 pt-2 break-words">{new Date(x.created_at).toLocaleString()} · {x.network==='instagram'?'Instagram':'LinkedIn'} · {x.account_name} · {x.title} ({x.language.toUpperCase()}) · {h.msg(x.state)} {x.remote_id||x.error_code}</div>)}
 </details>;
}
async function invoke(body){
 const {data,error}=await supabase.functions.invoke('marketing-social-publish',{body});
 if(error||!data)throw Error('check');
 if(data.issue)throw Error(data.issue);
 return data;
}
// Preview and transmit the very same JPEG blobs. Letterbox instead of cropping.
async function prepare(images,ig){
 const photos=[];
 let ratio;
 for(const url of images){
   const res=await fetch(url,{signal:AbortSignal.timeout(20000)});
   if(!res.ok)throw Error('photo');
   const bitmap=await createImageBitmap(await res.blob());
   const canvas=document.createElement('canvas');
   try{
     const {width:w,height:h}=bitmap;
     if(ig)ratio??=Math.min(1.91,Math.max(.8,w/h));
     const scale=Math.min(1,2048/Math.max(w,h));
     canvas.width=ig?1080:Math.max(1,Math.round(w*scale));
     canvas.height=ig?Math.ceil(1080/ratio):Math.max(1,Math.round(h*scale));
     const fit=Math.min(canvas.width/w,canvas.height/h);
     const ctx=canvas.getContext('2d');
     ctx.fillStyle='white';
     ctx.fillRect(0,0,canvas.width,canvas.height);
     ctx.drawImage(bitmap,(canvas.width-w*fit)/2,(canvas.height-h*fit)/2,w*fit,h*fit);
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.92));
     if(!blob||blob.size>8000000)throw Error('photo');
     photos.push(blob);
   }finally{bitmap.close();canvas.width=0;}
 }
 return photos;
}
function Photo({blob}){
 const ref=useRef(null);
 useEffect(()=>{const url=URL.createObjectURL(blob);ref.current.src=url;return ()=>URL.revokeObjectURL(url);},[blob]);
 return <img ref={ref} className="max-h-80 max-w-full object-contain" alt=""/>;
}
export function SocialDelivery({row,h,disabled,copy}){
 const qc=useQueryClient(),dialog=useRef(null),lock=useRef(false);
 const [busy,setBusy]=useState(false),[preview,setPreview]=useState(null),[issue,setIssue]=useState('');
 const {label,msg}=h,ig=row.network==='instagram',network=ig?'Instagram':label('LinkedIn personal profile','Profil personnel LinkedIn');
 const submitted=h.status(row);
 async function run(send){
   if(lock.current||disabled||submitted||h.q.isError)return;
   lock.current=true;setBusy(true);setIssue('');
   try{
     if(!send){
       const base={id:row.id,revision:row.updated_at,network:row.network};
       const data=await invoke({...base,action:'preview'});
       const photos=await prepare(data.images,ig).catch(()=>{throw Error('photo');});
       setPreview({...data,photos,base});
       dialog.current?.showModal();
     }else{
       const {page,fingerprint,photos,base}=preview;
       const body=new FormData();
       body.set('payload',JSON.stringify({...base,page,fingerprint,action:'send',confirmed:true}));
       photos.forEach((p,i)=>body.append('photo',p,i+'.jpg'));
       const result=await invoke(body);
       setIssue(result.state==='published'?'':result.state||'check');
     }
   }catch(e){setIssue(e.message==='content'?row.network:e.message||'check');}
   finally{
     if(send){
       dialog.current?.close();setPreview(null);
       await qc.invalidateQueries({queryKey:key});
     }
     lock.current=false;setBusy(false);
   }
 }
 return <>
   {submitted?<span role="status">{msg(submitted.state)}</span>:<button className={button} disabled={disabled||busy||!h.q.data||h.q.isError} onClick={()=>run(false)}>{busy?'…':label('Preview','Aperçu')+' · '+network}</button>}
   {!ig&&<button className={button} disabled={busy||disabled} onClick={copy}>{label('Create Instagram draft','Créer un brouillon Instagram')}</button>}
   {issue&&!submitted&&<span role="alert" className="text-sm text-red-300">{msg(issue)}</span>}
   <dialog ref={dialog} aria-label={network} onCancel={e=>{if(busy)e.preventDefault();}} onClose={()=>setPreview(null)} className="m-auto w-[94vw] max-w-xl max-h-[90dvh] overflow-auto bg-neutral-950 text-white border border-white/30 p-5 backdrop:bg-black/80">
     {preview&&<div className="space-y-4">
       <h3 className="font-semibold">{network} · {preview.name} · {preview.lang.toUpperCase()} · Public</h3>
       <div className="flex flex-wrap gap-2">{preview.photos.map((p,i)=><Photo key={i} blob={p}/>)}</div>
       <p className="whitespace-pre-wrap break-words text-sm">{preview.message}</p>
       {!preview.ready&&<p role="alert">{msg('account')} {!ig&&label('Select Reconnect profile.','Choisis Reconnecter le profil.')}</p>}
       <div className="flex flex-wrap gap-3">
         <button autoFocus className={button} disabled={busy} onClick={()=>dialog.current.close()}>{label('Cancel','Annuler')}</button>
         <button className={button+' bg-white text-black'} disabled={disabled||busy||!preview.ready||!!submitted||h.q.isError} onClick={()=>run(true)}>{busy?msg('sending'):label('Confirm and publish now','Confirmer et publier maintenant')}</button>
       </div>
     </div>}
   </dialog>
 </>;
}
