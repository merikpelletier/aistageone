import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {base44} from '@/api/base44Client';
import {supabase} from '@/api/supabaseClient';
import {wallName} from '../../lib/setWalls.js';
import {linkedSet,setViews,sameView} from './scenoramaSetViews.js';
import {formats,angles} from './scenoramaActorShots.js';
import {defaultPlacement,drawComposition,frameWidth,frameHeight,moveLayer} from './scenoramaComposition.js';

const pageSize=4;
const emptyFilters={format:'',angle:'',search:''};
const fold=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

async function loadPixels(url){
  const image=new Image();
  image.crossOrigin='anonymous';
  image.src=url;
  await image.decode();
  return image;
}

function projectViews(locations){
  return locations.flatMap(location=>{
    const urls=[...new Set([location.image_url,...(location.reference_images||[])]
      .map(v=>typeof v==='string'?v:v?.url).filter(v=>/^https?:\/\//i.test(v)))];
    const id='location:'+location.id;
    return urls.length?[{id,name:location.name,views:urls.map((url,i)=>({
      id,name:location.name,angle:'reference',index:i+1,url
    }))}]:[];
  });
}

export default function ShotComposition({project,scene,master,source,stage,ownerId,speaker,accept,busy,button,field,L,t}){
  const saved=source.composition;
  const actors=project.characters.filter(c=>c.actor_shots?.some(s=>s.transparent_background && s.image_url));
  const [actorId,selectActor]=useState(()=>[saved && source.character_ids?.[0],speaker,...(source.character_ids||[])]
    .find(id=>actors.some(c=>c.id===id)) || actors[0]?.id);
  const actor=actors.find(c=>c.id===actorId);
  const shots=actor?.actor_shots.filter(s=>s.transparent_background && s.image_url)||[];
  const [shotId,selectShot]=useState(saved?.actorShotId);
  const shot=shotId ? shots.find(s=>s.id===shotId) : shots[0];
  // Browsing the gallery must not change the active composition.
  const [filters,setFilters]=useState(emptyFilters);
  const [requestedPage,setPage]=useState(()=>Math.max(0,Math.floor(shots.indexOf(shot)/pageSize)));
  const [sets,list]=useState(null),[setId,selectSet]=useState(''),[url,selectUrl]=useState('');
  const [failed,fail]=useState(false),[attempt,retry]=useState(0);
  const [placement,place]=useState(saved?.placement||defaultPlacement);
  const [layer,focus]=useState('actor');
  const [images,load]=useState(null),[problem,report]=useState('');
  const [output,show]=useState(null),[working,work]=useState(false);
  const canvas=useRef(null),drag=useRef(null),lock=useRef(false),uploaded=useRef(null);
  const set=sets?.find(s=>s.id===setId);
  const view=url ? set?.views.find(v=>v.url===url) : set?.views[0];
  const label=(options,k)=>{const row=options.find(f=>f[0]===k);return row?t('scenorama.actorShots.'+k,{fr:row[1],en:row[2]}):k;};
  const shotName=s=>[label(formats,s.shot),label(angles,s.angle),s.expression].filter(Boolean).join(' · ');
  const query=fold(filters.search);
  const filtered=filters.format || filters.angle || query;
  const matches=filtered ? shots.filter(s=>
    (!filters.format || filters.format===s.shot) && (!filters.angle || filters.angle===s.angle) &&
    (!query || fold([shotName(s),s.pose,s.gaze,s.costume,s.lighting,s.action].join(' ')).includes(query))
  ) : shots;
  const pageCount=Math.ceil(matches.length/pageSize);
  const page=Math.max(0,Math.min(requestedPage,pageCount-1));
  const visible=matches.slice(page*pageSize,(page+1)*pageSize);
  function filterBy(key,value){
    setFilters(current=>({...current,[key]:value}));
    setPage(0);
  }
  function resetGallery(){
    setFilters(emptyFilters);
    setPage(Math.max(0,Math.floor(shots.indexOf(shot)/pageSize)));
  }
  const viewName=v=>v.angle==='reference'?L('referenceView','Référence','Reference')+' '+v.index:
    (v.angle==='Wide'?L('wideView','Vue large','Wide view'):wallName(v.angle,t))+' · '+
    (v.time==='day'?L('day','Jour','Day'):L('night','Nuit','Night'));
  useEffect(()=>{
    let live=true;
    async function fetchSets(){
      const local=projectViews(project.locations||[]);
      let catalog=[];
      try{
        if(!ownerId)throw Error();
        const {data,error}=await supabase.from('set_designer_project')
          .select('id,name,images,variants:reference_sheet->view_variants')
          .eq('created_by_id',ownerId).order('name');
        if(error)throw error;
        catalog=data.map(s=>({...s,views:setViews(s)})).filter(s=>s.views.length);
      }catch{if(live)fail(true)}
      if(!live)return;
      const choices=[...catalog,...local];
      // Reopen the exact saved background even if the set's active view changed.
      if(saved && source.set_view?.url && !choices.some(s=>s.views.some(v=>sameView(v,source.set_view)))){
        const old=source.set_view;
        const match=choices.find(s=>s.id===old.id);
        if(match)match.views=[{...old,previous:true},...match.views];
        else choices.push({id:old.id,name:old.name,views:[{...old,previous:true}]});
      }
      const linked=linkedSet(project,scene,master,source,catalog);
      const first=choices.find(s=>s.id===(source.set_view?.id||linked)) || local.find(s=>master.location_ids?.some(id=>'location:'+id===s.id));
      list(choices);
      selectSet(first?.id||'');
      selectUrl(first?.views.find(v=>sameView(v,source.set_view))?.url || '');
    }
    fetchSets();
    return ()=>{live=false};
  },[ownerId,scene.id,master.id,source.id,attempt]);
  useEffect(()=>{
    let live=true;
    load(null);report('');
    if(shot && view) Promise.all([loadPixels(shot.image_url),loadPixels(view.url)])
      .then(([actor,background])=>{if(live)load({actor,background,actorUrl:shot.image_url,setUrl:view.url})})
      .catch(()=>{if(live)report(L('pixels','Image inaccessible. Vérifie le plan et le décor.','Cannot read image. Check shot and set.'))});
    return ()=>{live=false};
  },[shot?.image_url,view?.url]);
  const ready=images && images.actorUrl===shot?.image_url && images.setUrl===view?.url && stage;
  useEffect(()=>{
    if(ready && canvas.current) drawComposition(canvas.current,images,placement);
  },[ready,images,placement,stage]);
  function resetLayer(k){
    place(p=>({...p,[k]:defaultPlacement[k]}));
    focus(k);
  }
  function generate(){
    if(!ready || lock.current)return;
    const c=canvas.current;
    drawComposition(c,images,placement);
    lock.current=true;work(true);busy(true);report('');
    const done=blob=>{
      if(blob)show(blob);
      else report(L('canvasFailed','Impossible de composer ces images.','Cannot compose these images.'));
      work(false);busy(false);lock.current=false;
    };
    try{c.toBlob(done,'image/png')}catch{done(null)}
  }
  async function commit(){
    if(!output || !ready || lock.current)return;
    lock.current=true;work(true);busy(true);report('');
    try{
      if(!uploaded.current){
        const result=await base44.integrations.Core.UploadFile({
          file:new File([output],'composition.png',{type:'image/png'}),saveToVault:false
        });
        if(!result?.file_url)throw Error();
        uploaded.current=result.file_url;
      }
      const ok=await accept({
        master_id:master.id,image_url:uploaded.current,character_ids:[actor.id],set_view:view,
        title:actor.name+' · '+shotName(shot)+' · '+set.name,
        composition:{actorShotId:shot.id,actorUrl:shot.image_url,placement}
      });
      if(!ok)report(L('notSaved','Plan non enregistré. Tu peux conserver cet aperçu.','Shot not saved. You can keep this preview.'));
    }catch{report(L('saveFailed','Enregistrement impossible. Réessaie sans générer de nouveau.','Save failed. Retry without regenerating.'))}
    finally{lock.current=false;busy(false);work(false)}
  }
  if(!actors.length)return <p>{L('noActors','Enregistre un PNG dans Personnages → Plans.','Save a PNG in Characters → Shots.')}</p>;
  const settings=placement[layer], foreground=layer==='actor';
  const control=field+' block w-full mt-1';
  const active=button+' flex-1 aria-pressed:bg-[#18534e]';
  return <section className="min-w-0 space-y-3 text-sm text-white">
    {stage && createPortal(<div className="mx-auto aspect-video max-w-[min(100%,96dvh)] bg-black">
      {ready?<canvas ref={canvas} width={frameWidth} height={frameHeight}
        aria-label={L('compositePreview','Composition 16:9','16:9 composition')}
        className={'block h-full w-full '+(output?'':'touch-none cursor-move')}
        onPointerDown={e=>{
          if(!e.isPrimary || output || working)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current={x:e.clientX,y:e.clientY,settings,layer};
        }}
        onLostPointerCapture={()=>{drag.current=null}}
        onPointerMove={e=>{
          const d=drag.current;
          if(!d || output || working || !e.currentTarget.hasPointerCapture(e.pointerId))return;
          const rect=e.currentTarget.getBoundingClientRect();
          const point=moveLayer(images[d.layer],d.layer,d.settings,(e.clientX-d.x)/rect.width,(e.clientY-d.y)/rect.height);
          place(p=>({...p,[d.layer]:point}));
        }}/>:
        <div className="flex h-full items-center justify-center p-4 text-teal-100">{problem || (view?'…':L('pickSet','Choisis un décor','Choose a set'))}</div>}
    </div>,stage)}
    {problem && <p role="alert" className="text-rose-200">{problem}</p>}
    {output ? <>
      <p>{actor.name} · {shotName(shot)}</p>
      <p>{set.name} · {viewName(view)}</p>
      <button type="button" className={button+' w-full bg-[#23c7be] text-black'} disabled={working} onClick={commit}>
        {L('applyComposition','Utiliser ce plan','Use this shot')}
      </button>
      <button type="button" className={button+' w-full'} disabled={working} onClick={()=>{show(null);uploaded.current=null;report('')}}>
        {L('adjustAgain','Reprendre les réglages','Adjust again')}
      </button>
    </> : <>
      <label className="block">{L('actor','Personnage','Character')}
        <select className={control} value={actorId} onChange={e=>{selectActor(e.target.value);selectShot('');setFilters(emptyFilters);setPage(0);resetLayer('actor')}}>
          {actors.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {shots.length>pageSize && <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          {[[formats,'format',L('allFramings','Cadrages','Framing')],[angles,'angle',L('allAngles','Angles','Angles')]].map(([options,key,title])=>
            <select key={key} aria-label={title} className={field+' w-full min-w-0 text-xs'} value={filters[key]}
              onChange={e=>filterBy(key,e.target.value)}>
              <option value="">{title}</option>
              {options.filter(([v])=>shots.some(s=>s[key==='format'?'shot':'angle']===v)).map(([v])=>
                <option key={v} value={v}>{label(options,v)}</option>)}
            </select>)}
        </div>
        <input type="search" className={field+' block w-full min-w-0 text-xs'} value={filters.search}
          aria-label={L('findActorShot','Chercher un plan','Find a shot')}
          placeholder={L('shotSearchHint','Expression, costume, action…','Expression, wardrobe, action…')}
          onChange={e=>filterBy('search',e.target.value)}/>
        <div className="flex items-center justify-between gap-1 text-xs">
          <span aria-live="polite">{matches.length} / {shots.length} {L('shotCount','plans','shots')}</span>
          {filtered && <button type="button" className="text-teal-200 underline" onClick={resetGallery}>
            {L('clearShotFilters','Tout voir','Show all')}
          </button>}
        </div>
      </div>}
      {!matches.length && <p className="text-xs text-white/75">{L('noShotMatches','Aucun plan ne correspond.','No matching shots.')}</p>}
      <div className="grid min-w-0 grid-cols-2 gap-1.5">
        {visible.map(s=>
          <button type="button" key={s.id} aria-pressed={s.id===shot?.id} title={shotName(s)}
            className="flex min-w-0 flex-col items-center border border-white/20 bg-[#303940] p-1 text-xs leading-tight aria-pressed:border-[#23c7be] aria-pressed:bg-[#154543]"
            onClick={()=>{selectShot(s.id);focus('actor')}}>
            <img alt="" src={s.image_url} className="h-20 w-full min-w-0 object-contain"/>
            <span className="w-full whitespace-normal break-words pt-1"><strong>{label(formats,s.shot)}</strong><br/>{label(angles,s.angle)}</span>
          </button>)}
      </div>
      {pageCount>1 && <div className="flex items-center justify-between gap-1">
        <button type="button" className={button} disabled={!page} onClick={()=>setPage(page-1)}
          aria-label={L('prevShots','Plans précédents','Previous shots')}>←</button>
        <select className={field+' min-w-0 text-xs'} value={page} onChange={e=>setPage(Number(e.target.value))}
          aria-label={L('shotsPage','Page de plans','Shot page')}>
          {Array.from({length:pageCount},(_,n)=><option key={n} value={n}>{n+1} / {pageCount}</option>)}
        </select>
        <button type="button" className={button} disabled={page===pageCount-1} onClick={()=>setPage(page+1)}
          aria-label={L('nextShots','Plans suivants','Next shots')}>→</button>
      </div>}
      {shot && !visible.includes(shot) && <button type="button" className="w-full break-words text-left text-xs text-teal-200 underline" onClick={resetGallery}>
        {L('selectedShot','Revoir le plan actif','Show active shot')} · {label(formats,shot.shot)} · {label(angles,shot.angle)}
      </button>}
      {!shot && <p role="alert">{L('missingActorShot','Choisis un plan disponible.','Choose an available shot.')}</p>}
      {visible.includes(shot) && shot?.expression && <p className="break-words text-xs text-teal-100">{shot.expression}</p>}
      {failed && <button type="button" className={button} onClick={()=>{fail(false);retry(v=>v+1)}}>{L('retrySets','Recharger les décors','Reload sets')}</button>}
      <label className="block">{L('set','Décor','Set')}
        <select className={control} value={setId} onChange={e=>{selectSet(e.target.value);selectUrl('');resetLayer('background')}}>
          <option value="">{!sets?'…':L('pickSet','Choisis un décor','Choose a set')}</option>
          {sets?.map(s=><option key={s.id} value={s.id}>{s.name}{s.id.startsWith('location:')?' · '+L('production','Production','Production'):''}</option>)}
        </select>
      </label>
      {set && view && <label className="block">{L('setView','Vue du décor','Set view')}
        <select className={control} value={view.url} onChange={e=>{selectUrl(e.target.value);resetLayer('background')}}>
          {set.views.map((v,i)=><option key={i} value={v.url}>{viewName(v)}{v.previous?' · '+L('prior','Enregistrée','Saved'):''}</option>)}
        </select>
      </label>}
      <div className="flex gap-1">{[['actor','Acteur','Actor'],['background','Décor','Set']].map(([k,fr,en])=>
        <button type="button" key={k} className={active} aria-pressed={layer===k} onClick={()=>focus(k)}>{L('move'+k,fr,en)}</button>)}</div>
      <p className="text-xs text-white/75">{L('dragLayer','Déplace la sélection dans l’image. Zoome pour recadrer le décor.','Drag the selection in the image. Zoom to crop the set.')}</p>
      {[['zoom',foreground?L('size','Taille','Size'):'Zoom',foreground?15:100,foreground?350:800],
        ['x',L('horizontal','Horizontal','Horizontal'),0,100],['y',L('vertical','Vertical','Vertical'),foreground?-65:0,foreground?80:100]].map(([k,name,min,max])=>
        <label key={k} className="flex items-center gap-2 text-xs"><span className="w-16">{name}</span>
          <input type="range" min={min} max={max} value={Math.round(settings[k])} className="min-w-0 flex-1 accent-[#23c7be]"
            onChange={e=>place({...placement,[layer]:{...settings,[k]:Number(e.target.value)}})}/>
          <span className="w-10 text-right">{Math.round(settings[k])}%</span>
        </label>)}
      <button type="button" className={button+' w-full'} onClick={()=>resetLayer(layer)}>{L('resetLayer','Réinitialiser la sélection','Reset selection')}</button>
      <button type="button" className={button+' w-full bg-[#23c7be] text-black'} disabled={!ready||working} onClick={generate}>
        {L('generateComposite','Générer le plan · 0 crédit','Generate shot · 0 credits')}
      </button>
    </>}
  </section>;
}
