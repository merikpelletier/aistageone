import {musicOptions} from '@/lib/mimMusic';
import React,{useEffect,useRef,useState} from 'react';
import { Mic,Square,Play } from 'lucide-react';
import { ambience,recordings } from '@/lib/mimReaderAudio';

const btn='min-h-11 rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-sm font-medium hover:bg-white/10 disabled:opacity-50';
const primary='min-h-11 rounded-xl bg-teal-300 px-4 py-2 font-semibold text-black hover:bg-teal-200 disabled:opacity-50';
export function useListening(scope,locations,jump,stopOriginal,musicSettings) {
  const {tracks,builtins}=musicOptions(musicSettings);
  const pref='mim-listen-'+scope;
  const [stored,setMix]=useState(()=>{try{return JSON.parse(localStorage.getItem(pref))||{level:.45};}catch{return {level:.45};}});
  const valid=tracks.some(x=>x.url===stored.track)||(builtins&&[0,1,2].includes(stored.track));
  const mix={track:valid?stored.track:tracks[0]?.url??0,level:stored.level};
  const [music,setMusic]=useState(false),[busy,setBusy]=useState(false);
  const [takes,setTakes]=useState([]),[playing,setPlaying]=useState(false);
  const [recording,setRecording]=useState(null),[pending,setPending]=useState(null);
  const [error,setError]=useState('');
  const engine=useRef(null),rec=useRef(null),audio=useRef(null),alive=useRef(false),ticket=useRef(0);
  const refresh=()=>recordings(scope,'list').then(list=>setTakes(list)).catch(()=>setError('storage'));
  const stopPlay=()=>{
    ticket.current++;
    if(audio.current) {
      audio.current.onended=null;
      audio.current.pause();
      URL.revokeObjectURL(audio.current.src);
      audio.current=null;
    }
    setPlaying(false);
  };
  const silence=()=>{engine.current?.stop();engine.current=null;setMusic(false);};
  useEffect(()=>{
    alive.current=true;
    refresh();
    return ()=>{
      alive.current=false;
      stopPlay();silence();
      rec.current?.stream.getTracks().forEach(track=>track.stop());
    };
  },[scope]);
  useEffect(()=>{
    engine.current?.volume(mix.level);
    try{localStorage.setItem(pref,JSON.stringify(mix));}catch{}
  },[mix.level,mix.track,pref]);
  async function startMusic(track) {
    silence();setBusy(true);setError('');
    try {
      if(typeof track==='string') {
        if(!tracks.some(x=>x.url===track)) throw Error('Unknown track');
        const player=new Audio(track);
        player.loop=true;
        player.volume=mix.level;
        const handle={
          volume:level=>{player.volume=level;},
          stop:()=>{player.onerror=null;player.pause();player.removeAttribute('src');player.load();}
        };
        engine.current=handle;
        player.onerror=()=>{if(engine.current===handle){silence();setError('audio');}};
        await player.play();
        if(engine.current===handle) setMusic(true);
        return;
      }
      const next=await ambience(track,mix.level);
      if(!alive.current) return next.stop();
      engine.current=next;
      setMusic(true);
    } catch{silence();setError('audio');}
    finally{setBusy(false);}
  }
  async function record(location) {
    stopOriginal();stopPlay();silence();setError('');setBusy(true);
    let stream;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!alive.current) {stream.getTracks().forEach(t=>t.stop());return;}
      const recorder=new MediaRecorder(stream);
      const chunks=[];
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder.onstop=()=>{
        clearTimeout(recorder.timer);
        stream.getTracks().forEach(t=>t.stop());
        if(!alive.current) return;
        rec.current=null;setRecording(null);
        const blob=new Blob(chunks,{type:recorder.mimeType||chunks[0]?.type});
        if(blob.size)setPending({location,blob,url:URL.createObjectURL(blob)});
        else setError('mic');
      };
      recorder.onerror=()=>{stream.getTracks().forEach(t=>t.stop());setError('mic');};
      recorder.start(1000);rec.current=recorder;
      recorder.timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop();},600000);
      setRecording(location);
    }catch{stream?.getTracks().forEach(t=>t.stop());setError('mic');}
    finally{setBusy(false);}
  }
  useEffect(()=>()=>{if(pending)URL.revokeObjectURL(pending.url);},[pending]);
  async function persist(location,blob) {
    setBusy(true);setError('');stopPlay();
    try {
      await recordings(scope,blob?'save':'delete',location.key,blob);
      if(blob)setPending(null);
      await refresh();
    } catch{setError('storage');}
    finally{setBusy(false);}
  }
  async function play(queue) {
    stopPlay();stopOriginal();setError('');
    const run=ticket.current;
    setPlaying(true);
    const player=new Audio();
    audio.current=player;
    async function next(){
      if(run!==ticket.current)return;
      const location=queue.shift();
      if(!location) return stopPlay();
      try {
        const blob=await recordings(scope,'get',location.key);
        if(run!==ticket.current)return;
        if(!blob)throw Error();
        if(player.src)URL.revokeObjectURL(player.src);
        player.src=URL.createObjectURL(blob);
        player.onended=next;
        await player.play();
        if(run===ticket.current)jump(location,false);
      }catch{if(run===ticket.current){stopPlay();setError('audio');}}
    }
    await next();
  }
  return {tracks,builtins,music,busy,playing,stopPlay,mix,setMix,silence,startMusic,recording,record,finish:()=>{if(rec.current?.state==='recording')rec.current.stop();},
    pending,discard:()=>setPending(null),persist,play,takes,available:locations.filter(x=>takes.includes(x.key)),error};
}

export function ListeningView({sound:s,t,music,location,close}) {
  const [confirm,setConfirm]=useState(false);
  const existing=s.takes.includes(location.key);
  const errors={
    audio:t('audioError','Lecture impossible sur cet appareil.','Cannot play audio on this device.'),
    mic:t('micError','Vérifiez le microphone et son autorisation dans le navigateur.','Check your microphone and browser permissions.'),
    storage:t('storageError','Stockage local indisponible ou plein.','Local storage is unavailable or full.'),
  };
  return <div className="space-y-4 p-5">
    {music ? <>
      {!s.builtins&&!s.tracks.length ? <p>{t('emptyMusic','Aucune pièce proposée pour ce MIM.','No tracks available for this MIM.')}</p> : <>
      {[...s.tracks,...(s.builtins?[t('dawn','Aube tranquille','Quiet dawn'),t('light','Éclats de lumière','Flecks of light'),t('night','Nuit profonde','Deep night')].map((title,id)=>({title,id})):[])].map(({title,composer,credits,url,id=url},i)=>
        <button key={id} type="button" disabled={s.busy||!!s.recording} aria-pressed={s.mix.track===id} className={btn+' flex w-full items-center gap-3 text-left aria-pressed:border-teal-300 aria-pressed:text-teal-200'}
          onClick={()=>{s.setMix({...s.mix,track:id});s.startMusic(id);}}><Play className="shrink-0" size={16}/>
          <span className="min-w-0 break-words"><span className="block">{title.trim()||t('track','Piste','Track')+' '+(i+1)}</span>
            {composer&&<span className="block text-sm">{composer}</span>}
            {credits&&<span className="block text-xs text-white/70">{credits}</span>}
          </span>
        </button>)}
      <label className="block">{t('volume','Volume','Volume')} · {Math.round(s.mix.level*100)} %
        <input type="range" min="0" max="1" step=".01" className="mt-3 w-full accent-teal-300" value={s.mix.level} onChange={e=>s.setMix({...s.mix,level:Number(e.target.value)})}/>
      </label>
      <button className={primary} disabled={s.busy||!!s.recording} onClick={()=>s.music?s.silence():s.startMusic(s.mix.track)}>{s.music?t('stopMusic','Arrêter la musique','Stop music'):t('startMusic','Écouter en boucle','Play on repeat')}</button>
      </>}
    </> : <>
      <p>{(s.pending?.location||s.recording||location).label}</p>
      <p className="text-sm text-white/70">{t('local','Enregistrements privés sur cet appareil uniquement. Maximum de 10 minutes par page.','Private recordings on this device only. Up to 10 minutes per page.')}</p>
      {s.recording ? <button className={primary} onClick={s.finish}>{t('finish','Terminer la prise','Finish recording')}</button> :
        s.pending ? <>
          <audio controls className="w-full" src={s.pending.url}/>
          <button disabled={s.busy} className={primary} onClick={()=>s.persist(s.pending.location,s.pending.blob)}>{s.takes.includes(s.pending.location.key)?t('replace','Remplacer la prise','Replace recording'):t('save','Sauvegarder','Save')}</button>
          <button disabled={s.busy} className={btn+' ml-2'} onClick={s.discard}>{t('discard','Annuler la prise','Discard take')}</button>
        </> : <>
          <button disabled={s.busy} className={primary+' flex items-center gap-2'} onClick={async()=>{await s.record(location);}}><Mic size={17}/>{t('record','Enregistrer cette page','Record this page')}</button>
          {existing && <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={()=>{s.play([location]);close();}}>{t('listenPage','Écouter ma page','Listen to my page')}</button>
            <button className={btn} onClick={()=>confirm?s.persist(location).then(()=>setConfirm(false)):setConfirm(true)}>{confirm?t('confirm','Confirmer la suppression','Confirm deletion'):t('delete','Supprimer','Delete')}</button>
          </div>}
          {s.available.length>0 && <button className={btn} onClick={()=>{s.play([...s.available]);close();}}>{t('listenAll','Écouter ma narration','Play my narration')} ({s.available.length})</button>}
        </>}
      {s.playing && <button className={btn} onClick={s.stopPlay}><Square size={15}/>{t('stop','Arrêter','Stop')}</button>}
    </>}
    {s.error && <p role="alert" className="text-amber-200">{errors[s.error]}</p>}
  </div>;
}
