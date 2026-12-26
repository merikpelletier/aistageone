import MimBuild from './MimBuild';
import {useMimAudience} from './useMimAudience';
import MimBookmarks,{useReadingPosition} from './MimBookmarks';
import React,{useEffect,useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import * as Dialog from '@radix-ui/react-dialog';
import { SlidersHorizontal, ArrowLeft, Bell, Bookmark, BookOpen, ChevronRight, CircleHelp, Contact, Library, Mic, Music, NotebookPen, UserRound, Users, X, Square } from 'lucide-react';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { copyRequest } from './MimCopy';
import MimDiscussion from './MimDiscussion';
import {ListeningView,useListening} from './MimListening';

export default function MimReaderMenu({lodgeProject,musicSettings,title,open,setOpen,onCover,onAuthor,onGroup,onCopy,children,
  id,serial,locations,location,activeLocation,onPosition,navigate,stopOriginal,onCount}) {
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('mim.reader.'+key,{fr,en});
  const [view,setView]=useState('home');
  const [focus,setFocus]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const back=useRef(null),first=useRef(null);
  const community=['notes','questions','alerts'].includes(view);
  const call=data=>copyRequest(id,'tools',{serial,data});
  const count=useQuery({queryKey:['mimUnread',id,serial],queryFn:()=>call({op:'count'}),refetchInterval:45000,retry:false,gcTime:0});
  const feed=useQuery({queryKey:['mimTools',id,serial],enabled:open && community,gcTime:0,retry:false,
    refetchInterval:15000,queryFn:async()=>{
      const entries=[];
      for(;;){
        const result=await call({op:'list',offset:entries.length});
        entries.push(...result.entries);
        if(result.entries.length<100)return {entries,groupOpen:result.groupOpen};
      }
    }});
  const unread=(open && community && feed.data)?feed.data.entries.filter(e=>e.notified&&!e.seen).length:count.data?.count||0;
  useEffect(()=>{onCount(unread);},[unread,onCount]);
  async function send(data){
    setBusy(true);setError('');
    try {
      const result=await call(data);
      await Promise.all([feed.refetch(),count.refetch()]);
      return result;
    } catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  const close=()=>{setOpen(false);setView('home');setFocus(null);setError('');};
  function jump(item,hide=true){
    navigate(item);
    if(hide)close();
  }
  useMimAudience(id,serial,locations,activeLocation);
  const positionFailed=useReadingPosition(id,serial,activeLocation,onPosition);
  const sound=useListening(id+':'+serial,locations,jump,stopOriginal,musicSettings);
  const recording=sound.recording;
  const recordingBefore=useRef(false);
  useEffect(()=>{
    if(recording) close();
    else if(recordingBefore.current){setView('mic');setOpen(true);}
    recordingBefore.current=!!recording;
  },[recording]);
  useEffect(()=>{
    if(!open){setView('home');setFocus(null);setError('');}
  },[open]);
  useEffect(()=>{
    if(recording && recording.key!==location.key) sound.finish();
  },[location.key,recording]);
  const switchView=next=>{
    setView(next);setError('');setFocus(null);
    requestAnimationFrame(()=> (next==='home'?first:back).current?.focus());
  };
  const labels={
    build:t('build','Ma morphologie','My build'),
    home:t('menu','Menu du lecteur','Reader menu'),toc:t('contents','Sommaire','Contents'),
    bookmarks:t('bookmarks','Mes marque-pages','My bookmarks'),
    notes:t('notes','Mes notes','My notes'),music:t('music','Musique d’ambiance','Background music'),
    mic:t('narration','Ma narration','My narration'),questions:t('questions','Questions et réponses','Questions and answers'),
    group:t('community','Microcommunauté','Microcommunity'),alerts:t('notifications','Notifications','Notifications'),
    copy:t('copy','Mon exemplaire','My copy'),author:t('about','À propos de l’auteur','About the author'),
    cover:t('cover','Retour à la couverture','Back to cover'),
  };
  const actions=[
    [BookOpen,'toc'],...(lodgeProject?[[SlidersHorizontal,'build']]:[]),[Bookmark,'bookmarks'],[NotebookPen,'notes'],[Music,'music'],[Mic,'mic'],
    [CircleHelp,'questions'],[Users,'group',onGroup],[Bell,'alerts'],[Contact,'copy',onCopy],
    [UserRound,'author',onAuthor],[Library,'cover',onCover],
  ];
  const fallback=t('unavailable','Chargement impossible. Vérifiez votre connexion et votre exemplaire.','Unable to load. Check your connection and your copy.');
  const errors={recipient:t('recipient','Vérifiez les pseudonymes. Choisissez de 1 à 20 autres lecteurs de ce MIM.','Check the nicknames. Choose 1 to 20 other readers of this MIM.'),
    denied:t('denied','Cette action est indisponible pour cette page ou ce groupe.','This action is unavailable for this page or group.'),
    limit:t('limit','Trop de demandes. Réessayez plus tard.','Too many requests. Try again later.')};
  return <>
    {(recording||sound.playing) && <button type="button" onClick={recording?sound.finish:sound.stopPlay}
      className="fixed right-3 top-[calc(env(safe-area-inset-top)+12px)] z-[1800] flex min-h-11 max-w-[85vw] items-center gap-2 rounded-full border border-white/40 bg-black px-4 text-sm text-white shadow-lg">
      <Square className="fill-red-400 text-red-400" size={15}/>{recording?t('stopRecord','Terminer la prise','Finish recording'):t('stopPlayback','Arrêter ma narration','Stop my narration')}
    </button>}
    <Dialog.Root open={open} onOpenChange={value=>{if(!value)close();}}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1900] bg-black/45"/>
        <Dialog.Content onEscapeKeyDown={e=>{if(view!=='home'){e.preventDefault();switchView('home');}}}
          onKeyDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()}
          onTouchMove={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()}
          className="fixed inset-y-0 left-0 z-[1901] flex w-[min(94vw,24rem)] flex-col border-r border-white/15 bg-[#0c1214] font-sans text-white shadow-2xl"
          style={{paddingTop:'env(safe-area-inset-top)',paddingLeft:'env(safe-area-inset-left)',paddingBottom:'env(safe-area-inset-bottom)'}}>
          <header className="flex shrink-0 items-center gap-2 border-b border-white/10 py-3 pl-4 pr-2">
            {view!=='home' && <button type="button" ref={back} aria-label={labels.home} onClick={()=>switchView('home')} className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-white/10"><ArrowLeft size={20}/></button>}
            <div className="min-w-0 flex-1">
              <Dialog.Description className="truncate text-sm text-teal-200">{title}</Dialog.Description>
              <Dialog.Title className="text-xl font-semibold">{labels[view]}</Dialog.Title>
            </div>
            <Dialog.Close aria-label={t('close','Fermer le menu','Close menu')} className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-white/10"><X size={21}/></Dialog.Close>
          </header>
          {error && <p role="alert" className="p-3 text-sm text-amber-200">{errors[error]||fallback}</p>}
          {view==='toc'?children:<div key={view} data-panel="" className="min-h-0 overflow-y-auto overscroll-contain">
            {view==='home'? <div className="p-3">
              {positionFailed&&<p role="alert" className="p-3 text-sm text-rose-200">{t('positionFailed','Position de lecture non synchronisée.','Reading position not synced.')}</p>}
              {actions.map(([Icon,key,action],i)=>{
                if(['group','author','copy'].includes(key)&&!action)return null;
                const badge=key==='alerts'?unread:key==='music'&&sound.music?'♫':key==='mic'?sound.available.length:0;
                return <React.Fragment key={key}>
                  {(key==='questions'||key==='copy') && <hr className="mx-3 my-2 border-white/10"/>}
                  <button type="button" ref={i===0?first:null}
                    onClick={()=>{if(action){close();action();}else switchView(key);}}
                    className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-3 text-left font-medium hover:bg-white/10 focus-visible:bg-white/10">
                    <Icon size={20} className="shrink-0 text-teal-300"/><span className="flex-1">{labels[key]}</span>
                    {!!badge && <span className="rounded-full bg-teal-200 px-2 text-xs leading-5 text-black">{badge}</span>}
                    <ChevronRight size={16} className="shrink-0 text-white/50"/>
                  </button>
                </React.Fragment>;
              })}
            </div> : view==='build' && lodgeProject ?
              <MimBuild key={JSON.stringify([id,serial,lodgeProject])} storageKey={JSON.stringify(['mim-build-v1',id,serial,lodgeProject])} t={t}/>
              : view==='bookmarks' ? <MimBookmarks {...{id,serial,t,location,locations,jump}}/> : community ? feed.isError ? <p role="alert" className="p-5">{fallback}</p> : !feed.data ? <p className="p-5">…</p> :
              <MimDiscussion {...{view,setView,t,locations,location,jump,send,busy,focus,setFocus}} {...feed.data}/>
              : <ListeningView sound={sound} t={t} music={view==='music'} location={location} close={close}/>}
          </div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
