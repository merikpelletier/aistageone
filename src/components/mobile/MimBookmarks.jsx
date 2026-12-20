import React,{useEffect,useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Bookmark,Trash2} from 'lucide-react';
import {copyRequest} from './MimCopy';

export function useReadingPosition(id,serial,location,onPosition) {
  const pending=useRef(null);
  const queue=useRef(Promise.resolve());
  const lastSent=useRef(0);
  const latest=useRef(null);
  const [failed,setFailed]=useState(false);
  const flush=()=>{
    const data=pending.current;
    if(!data)return;
    pending.current=null;
    lastSent.current=Date.now();
    queue.current=queue.current.then(()=>copyRequest(id,'tools',{serial,data}))
      .then(()=>setFailed(false)).catch(()=>{setFailed(true);if(latest.current===data)pending.current=data;});
  };
  useEffect(()=>{
    if(!location)return;
    const {chapter,sheet}=location;
    onPosition?.({chapter,sheet});
    latest.current=pending.current={op:'position',chapter,sheet};
    // Leave capacity for notes and discussions when a reader flips through pages.
    // Closing or hiding the reader always flushes the latest page immediately.
    const timer=setTimeout(flush,Math.max(650,lastSent.current+10000-Date.now()));
    return ()=>clearTimeout(timer);
  },[location?.key,id,serial]);
  useEffect(()=>{
    const hide=()=>{if(document.hidden)flush();};
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('pagehide',flush);
    window.addEventListener('online',flush);
    return ()=>{
      document.removeEventListener('visibilitychange',hide);
      window.removeEventListener('pagehide',flush);
      window.removeEventListener('online',flush);
      flush();
    };
  },[id,serial]);
  return failed;
}

export default function MimBookmarks({id,serial,t,location,locations,jump}) {
  const [name,setName]=useState('');
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const call=data=>copyRequest(id,'tools',{serial,data});
  const list=useQuery({queryKey:['mimBookmarks',id,serial],queryFn:()=>call({op:'bookmarks'}),gcTime:0,retry:false});
  const marks=list.data?.bookmarks||[];
  const here=marks.find(m=>m.chapter===location.chapter&&m.sheet===location.sheet);
  useEffect(()=>setName(here?.name||''),[here?.id,here?.name,location.key]);
  async function save(data){
    setBusy(true);setFailed(false);
    try {
      await call(data);
      await list.refetch({throwOnError:true});
    } catch {setFailed(true);}
    finally {setBusy(false);}
  }
  return <div className="space-y-4 p-5">
    <form className="space-y-3" onSubmit={e=>{
      e.preventDefault();
      if(name.trim()&&!busy)save({op:'bookmark',chapter:location.chapter,sheet:location.sheet,name:name.trim()});
    }}>
      <p className="text-sm text-teal-200">{location.label}</p>
      <label className="block text-sm">{t('markName','Nom du marque-page','Bookmark name')}
        <input className="mt-2 block w-full rounded-xl border border-white/25 bg-white/5 p-3 text-base" maxLength={100} value={name} onChange={e=>setName(e.target.value)} disabled={busy||!list.data}/>
      </label>
      <button disabled={busy||!list.data||!name.trim()||name.trim()===here?.name} className="min-h-11 w-full rounded-xl bg-teal-300 px-3 font-semibold text-black disabled:opacity-50">
        {here?t('renameMark','Renommer','Rename'):t('addMark','Ajouter un marque-page','Add bookmark')}
      </button>
      <p className="text-xs text-white/65">{t('privateMarks','Privés et liés à ton exemplaire.','Private to your copy.')}</p>
    </form>
    {(failed||list.isError)&&<button className="text-rose-200" onClick={()=>{setFailed(false);list.refetch();}}>{t('marksRetry','Erreur de synchronisation. Recharger la liste.','Sync failed. Reload list.')}</button>}
    {list.isLoading?'…':list.data&&!marks.length?<p className="text-white/70">{t('noMarks','Aucun marque-page pour le moment.','No bookmarks yet.')}</p>:null}
    {marks.map(mark=>{
      const dest=locations.find(l=>l.chapter===mark.chapter&&l.sheet===mark.sheet);
      return <div key={mark.id} className="flex items-center gap-2 border-t border-white/15 pt-3">
        <Bookmark size={17} className="shrink-0 text-teal-300"/>
        <button className="min-h-11 min-w-0 flex-1 break-words text-left" disabled={!dest||busy} onClick={()=>jump(dest)}>
          <strong>{mark.name}</strong>
          <span className="block text-sm text-white/65">{dest?.label||t('missingPage','Page indisponible','Page unavailable')}</span>
        </button>
        <button className="grid h-11 w-11 place-items-center rounded-full hover:bg-white/10" disabled={busy}
          aria-label={t('deleteMark','Supprimer','Delete')+' '+mark.name} onClick={()=>save({op:'unbookmark',id:mark.id})}><Trash2 size={17}/></button>
      </div>;
    })}
  </div>;
}
