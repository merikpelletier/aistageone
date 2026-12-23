import React,{useEffect,useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/api/base44Client';
import {useAuth} from '@/lib/AuthContext';

const owner='fd3ceec1-0d99-4d7e-9793-284e342efe90';
const labels={sending:'Sending to Facebook',published:'Published on Facebook',scheduled:'Scheduled on Facebook',unknown:'Check Facebook before retrying',failed:'Facebook rejected the submission',stale:'Reopen the preview. The draft has changed.',duplicate:'Already submitted. Check the history.',date:'Choose a time between 10 minutes and 30 days from now.',content:'Add a caption and use up to 10 authorized photos. Video is not supported here.',account:'Reconnect Facebook in Social Accounts',check:'Check the connection and history before retrying.'};
const button='border border-white/30 px-3 py-2 text-sm disabled:opacity-40';
const local=iso=>{if(!iso)return '';const d=new Date(iso);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
const key=['marketing-facebook-history'];
export function useFacebookHistory(){
 const {user}=useAuth();
 const enabled=user?.id===owner&&user.role==='admin';
 const q=useQuery({queryKey:[...key,user?.id],enabled,queryFn:async()=>{
   const {data,error}=await supabase.from('marketing_facebook_deliveries').select('id,draft_id,state,scheduled_at,created_at,remote_id,error_code,title,language').order('created_at',{ascending:false});
   if(error)throw error;return data;
 },refetchInterval:q=>q.state.data?.some(a=>a.state==='sending'&&Date.now()-Date.parse(a.created_at)<180000)?5000:false});
 return {enabled,ready:q.isSuccess,rows:q.data||[],error:q.isError};
}
export const deliveryStatus=(h,r)=>h.rows.find(a=>a.draft_id===r.id&&a.state!=='failed');
export const deliveryLabel=a=>labels[a.state==='sending'&&Date.now()-Date.parse(a.created_at)>180000?'unknown':a.state];
export function DeliveryReceipt({a,t}){
 return <p className="text-xs break-words text-white/80">{t(deliveryLabel(a))} · {new Date(a.scheduled_at||a.created_at).toLocaleString()} {a.error_code?' · Meta '+a.error_code:''} {a.remote_id&&<span> · ID {a.remote_id}</span>}</p>;
}
export function FacebookHistory({h,t}){
 if(!h.enabled)return null;
 if(h.error)return <p role="alert">{t(labels.check)}</p>;
 if(!h.rows.length)return null;
 return <details className="border border-white/20 p-3 text-sm"><summary className="cursor-pointer">{t('Facebook history')} ({h.rows.length})</summary>
 {h.rows.map(a=><div className="mt-2 border-t border-white/10 pt-2" key={a.id}>{a.language.toUpperCase()} · {a.title} · {new Date(a.created_at).toLocaleString()}<DeliveryReceipt a={a} t={t}/></div>)}</details>;
}
export function FacebookDelivery({row,h,t,disabled}){
 const qc=useQueryClient(),dialog=useRef(null),pending=useRef(false);
 const [preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[issue,setIssue]=useState('');
 const [mode,setMode]=useState('now'),[date,setDate]=useState(''),[loaded,setLoaded]=useState(0);
 const receipt=deliveryStatus(h,row);
 useEffect(()=>{if(preview&&dialog.current&&!dialog.current.open)dialog.current.showModal();},[preview]);
 if(!h.enabled||row.brand!=='sckript'||row.network!=='facebook')return null;
 if(receipt&&!busy)return <DeliveryReceipt a={receipt} t={t}/>;
 const invoke=async action=>{
   if(pending.current)return;
   pending.current=true;setBusy(true);setIssue('');
   try{
     const args=action==='preview'?{}:{confirmed:true,page:preview.page,fingerprint:preview.fingerprint,mode,at:mode==='schedule'?new Date(date).toISOString():null};
     const {data,error}=await supabase.functions.invoke('marketing-facebook-publish',{body:{action,id:row.id,revision:row.updated_at,...args}});
     if(error||!data)throw Error();
     if(data.issue){setIssue(data.issue);return;}
     if(action==='preview'){
       setDate(local(row.planned_at));setMode(row.planned_at?'schedule':'now');setLoaded(0);
       setPreview({...data,revision:row.updated_at});return;
     }
     if(data.state==='failed')setIssue('failed');
   }catch{setIssue('check');}
   finally{
       if(action==='send'){
         dialog.current?.close();setPreview(null);
         await qc.invalidateQueries({queryKey:key});
       }
     pending.current=false;setBusy(false);
   }
 };
 const validDate=mode==='now'||(date&&local(date)===date&&Number.isFinite(Date.parse(date))&&Date.parse(date)-Date.now()>=600000&&Date.parse(date)-Date.now()<=30*86400000);
 return <div className="min-w-0">
   <button type="button" className={button+' text-emerald-200'} disabled={!h.ready||disabled||busy} onClick={()=>invoke('preview')}>{t(busy?'Loading':'Facebook preview')}</button>
   {issue&&<p role="alert" className="text-xs text-red-300">{t(labels[issue]||labels.check)}</p>}
   {preview&&<dialog ref={dialog} onCancel={e=>{if(busy)e.preventDefault();else setPreview(null);}} className="m-auto w-[94vw] max-w-xl max-h-[90dvh] overflow-auto bg-neutral-950 text-white border border-white/20 p-4 backdrop:bg-black/80">
     <div className="flex justify-between items-center"><strong>Facebook · {preview.name} · {preview.lang.toUpperCase()}</strong><button type="button" disabled={busy} className={button} onClick={()=>setPreview(null)}>{t('Cancel')}</button></div>
     <div className="text-xs text-white/60">{preview.page}</div>
     <p className="my-3 whitespace-pre-wrap break-words text-sm">{preview.message}</p>
     <div className={preview.images.length>1?'grid grid-cols-2 gap-1':''}>{preview.images.map((src,i)=><img className="max-h-80 w-full object-contain" key={i} src={src} alt={row.title} onLoad={()=>setLoaded(n=>n+1)} onError={()=>setIssue('content')}/>)}</div>
     <div className="mt-4 space-y-3 text-sm">
       <select aria-label={t('Publication date and time')} disabled={busy} className="bg-neutral-900 border p-2 w-full" value={mode} onChange={e=>setMode(e.target.value)}><option value="now">{t('Publish now')}</option><option value="schedule">{t('Schedule on Facebook')}</option></select>
       {mode==='schedule'&&<div><input type="datetime-local" aria-label={t('Publication date and time')} disabled={busy} value={date} style={{colorScheme:'dark'}} className="bg-neutral-900 p-2 max-w-full" onChange={e=>setDate(e.target.value)}/> {Intl.DateTimeFormat().resolvedOptions().timeZone}
       {!validDate&&<p>{t(labels.date)}</p>}<p>{t('After confirmation, manage the schedule in Meta Business Suite.')}</p></div>}
       {issue&&<p role="alert">{t(labels[issue])}</p>}
       {preview.revision!==row.updated_at&&<p>{t(labels.stale)}</p>}
       <button type="button" className="w-full bg-emerald-200 text-black p-3 font-semibold disabled:opacity-40" disabled={busy||!validDate||loaded!==preview.images.length||preview.revision!==row.updated_at||!!issue} onClick={()=>invoke('send')}>{t(busy?'Sending to Facebook':mode==='now'?'Approve and publish now':'Approve and schedule on Facebook')}</button>
     </div>
   </dialog>}
 </div>;
}
