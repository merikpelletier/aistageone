import {WallGuides} from './SetGeometry';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Placement,Views} from './SetGroups';
import {duplicateWallLayer,wallLayers,artSpec,loadArt,paintWall,placeAt} from '@/lib/setWallArt';
import {transformBox} from '@/lib/setWallBoxes';
import {placementImage,referenceImage} from '@/lib/setGroupImages';

const btn='rounded border border-white/20 px-3 py-2 text-sm text-white hover:border-teal-300 disabled:opacity-40 aria-pressed:bg-teal-300/15';
const field='block w-full rounded border border-white/20 bg-black/30 p-2 text-sm';
function previewBoxes(group,drawing){
  if(!drawing?.handle)return group;
  const {id,index,handle,start,end}=drawing;
  return {...group,boxes:{...group.boxes,[id]:group.boxes[id].map((box,i)=>i===index?transformBox(box,handle,start,end):box)}};
}

function Scene({canvas,base,art,layers,group,drawing,label}){
  useLayoutEffect(()=>{
    if(base)paintWall(canvas.current,base,layers,previewBoxes(group,drawing),art);
  });
  return <canvas ref={canvas} aria-label={label} width={1920} height={base?Math.round(1920*base.height/base.width):1080}
    className="pointer-events-none block h-auto w-full"/>;
}

export default function SetWallCanvas({geometry,group,rows,patch,t,onPass,dirty,onSave}){
  const {zones,layers,missing}=wallLayers(group,rows);
  const [target,select]=useState('');
  const [search,filter]=useState('');
  const [clean,showClean]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [retry,reload]=useState(0);
  const [loaded,setLoaded]=useState(null);
  const canvas=useRef(null),cache=useRef(new Map());
  const selected=layers.find(row=>row.id===target)||layers[0];
  const zone=zones.find(z=>z.rows.includes(selected));
  const specs=layers.filter(r=>!r.kind).map(r=>[r.id,artSpec(r,group)]);
  const key=JSON.stringify([group.source,specs]);
  useEffect(()=>{
    let live=true;
    const images=cache.current;
    const [source,list]=JSON.parse(key);
    const keep=new Set();
    function read(spec){
      const k=JSON.stringify(spec);
      keep.add(k);
      if(!images.has(k))images.set(k,loadArt(spec));
      return images.get(k);
    }
    setError('');
    (async()=>{
      try{
        const base=await read({url:source,rect:[0,0,1,1]});
        const art=new Map();
        for(const [id,spec] of list){
          if(!live)return;
          art.set(id,await read(spec));
        }
        if(live){
          for(const k of images.keys())if(!keep.has(k))images.delete(k);
          setLoaded({base,art,key});
        }
      }catch{if(live)setError(t('artError','Image inaccessible. Réessaie ou retire la fiche concernée.','Image unavailable. Retry or remove the affected card.'));}
    })();
    return ()=>{live=false;};
  },[key,retry]);
  const ready=loaded?.key===key;
  const revision=useRef(null);
  useLayoutEffect(()=>{
    revision.current=group;
    return ()=>{revision.current=null;};
  },[group]);
  const pick=id=>{select(id);showClean(false);};
  async function insert(id,x=500,y=500){
    const row=rows.find(r=>r.id===id);
    if(group.ids.includes(id)){pick(id);return;}
    if(!row||busy)return;
    let aspect;
    if(row.profile?.type!=='texture'){
      setBusy(true);
      try{
        const spec=artSpec(row,group);
        const image=await loadArt(spec);
        cache.current.set(JSON.stringify(spec),Promise.resolve(image));
        aspect=image.width/image.height;
      }catch{setError(t('artError','Image inaccessible. Réessaie ou retire la fiche concernée.','Image unavailable. Retry or remove the affected card.'));return;}
      finally{setBusy(false);}
    }
    if(revision.current!==group)return;
    pick(id);
    const ids=row.profile?.type==='texture'?[id,...group.ids]:[...group.ids,id];
    patch({ids,boxes:{...group.boxes,[id]:[placeAt(row,x,y,aspect)]}});
  }
  function freeZone(kind){
    const id='free-'+crypto.randomUUID();
    const name=kind==='empty'?t('emptyArea','Passage libre','Keep clear'):t('newArea','Zone à décrire','Describe zone');
    pick(id);
    patch({ids:[...group.ids,id],free:{...group.free,[id]:{name,kind}}});
  }
  function duplicate(){
    const id='copy-'+crypto.randomUUID();
    const next=duplicateWallLayer(group,selected.id,id);
    if(!next)return;
    patch(next);
    pick(id);
  }
  function remove(id){
    const delta={ids:group.ids.filter(key=>key!==id)};
    for(const k of ['free','art','directions','splits','boxes','views','copies']){
      delta[k]={...group[k]};
      delete delta[k][id];
    }
    patch(delta);
    if(target===id)pick('');
  }
  function move(i,delta){
    const ids=group.ids.slice();
    ids.splice(i+delta,0,...ids.splice(i,1));
    patch({ids});
  }
  const settings=group.art?.[selected?.id]||{};
  const adjust=opts=>patch({art:{...group.art,[selected.id]:{...settings,...opts}}});
  const needs=layers.filter(row=>!group.boxes[row.id]?.length);
  const unnamed=layers.filter(row=>row.kind==='create'&&!group.directions[row.id]?.trim());
  async function review(){
    if(busy||!ready)return;
    setBusy(true);setError('');
    try{
      const mock=await new Promise((resolve,reject)=>canvas.current.toBlob(b=>b?resolve(b):reject(Error()),'image/png'));
      const plan=await placementImage(group.source,zones);
      const refs=zones.filter(z=>!z.kind);
      const guides=[plan,mock];
      if(refs.length)guides.push(await referenceImage(refs,new AbortController().signal));
      const instructions=zones.map(z=>z.number+' · '+z.rows.map(r=>[r.name,group.directions[r.id]].filter(Boolean).join(' — ')).join(', ')).join('\n');
      if(revision.current!==group)return;
      onPass({group,zones,guides,instructions:[instructions,group.notes].filter(Boolean).join('\n'),visual:true});
    }catch{setError(t('previewFail','Impossible de préparer la maquette.','Could not prepare the mockup.'));}
    finally{setBusy(false);}
  }
  return <fieldset disabled={busy} className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={btn} onClick={()=>freeZone('create')}>+ {t('createArea','Zone à décrire','Describe a zone')}</button>
      <button type="button" className={btn} onClick={()=>freeZone('empty')}>+ {t('emptyArea','Passage libre','Keep clear')}</button>
      <button type="button" className={btn+' ml-auto'} aria-pressed={clean} onClick={()=>showClean(!clean)}>
        {clean?t('showBoxes','Afficher les cadres','Show boxes'):t('clean','Voir sans cadres','Hide boxes')}</button>
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-3">
        <Placement rows={layers} {...{group,zones,patch,t}} visual={{target,select,drop:insert,clean,
          render:drawing=><><Scene {...{layers,group,drawing,canvas}} key={group.source} base={ready?loaded.base:null} art={ready?loaded.art:null} label={t('mock','Maquette du mur','Wall mockup')}/>
            {!clean&&geometry&&<WallGuides geometry={geometry}/>}</>}}/>
        {!layers.length&&<p className="text-sm text-teal-100">{t('startWall','Choisis une fiche dans la bibliothèque ou crée une zone à décrire.','Choose a card from the library or describe a new zone.')}</p>}
        {!ready&&!error&&<p role="status">{t('loadingArt','Préparation des images…','Preparing images…')}</p>}
        {error&&<p role="alert">{error} <button type="button" className={btn} onClick={()=>{cache.current.clear();reload(retry+1);}}>{t('retry','Réessayer','Retry')}</button></p>}
        {selected&&<div className="space-y-2 rounded-lg bg-black/25 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="mr-auto break-words text-teal-200">{zone.number} · {selected.name}</strong>
            {!selected.kind&&(selected.profile?.type==='texture'?
              <label>{t('tileSize','Taille du motif','Pattern size')} <input type="range" min="5" max="100" value={settings.scale||20} onChange={e=>adjust({scale:Number(e.target.value)})}/></label>:
              <label>{t('cutout','Détourage','Cutout')} <select className="rounded bg-zinc-800 p-1" value={artSpec(selected,group).threshold} onChange={e=>adjust({threshold:Number(e.target.value)})}>
                <option value="0">{t('off','Aucun','Off')}</option><option value="225">{t('light','Léger','Light')}</option>
                <option value="185">Auto</option><option value="160">{t('strong','Fort','Strong')}</option>
              </select></label>)}
            {!selected.kind&&<button type="button" className={btn+' text-teal-200'} disabled={!group.boxes[selected.id]?.length}
              onClick={duplicate}>{t('duplicateLayer','Dupliquer','Duplicate')}</button>}
            <button type="button" className={btn+' text-red-200'} onClick={()=>remove(selected.id)}>{t('removeLayer','Retirer de l’étape','Remove from stage')}</button>
          </div>
          {selected.kind?<textarea className={field} rows={2} maxLength={600} value={group.directions[selected.id]||''}
            placeholder={selected.kind==='empty'?t('emptyHelp','Laisser cette surface dégagée. Précisions facultatives.','Keep this area clear. Optional notes.'):t('describeHelp','Décris ce que l’IA doit créer ici.','Describe what the AI should create here.')}
            onChange={e=>patch({directions:{...group.directions,[selected.id]:e.target.value}})}/>:
            <details><summary className="cursor-pointer text-teal-200">{t('viewSettings','Vue et consigne de l’objet','Object view and instructions')}</summary>
              <Views active={selected} {...{zone,group,patch,t}}/></details>}
        </div>}
        <details><summary className="cursor-pointer text-sm text-teal-200">{t('stageNotes','Consignes de cette étape','Stage instructions')}</summary>
          <textarea className={field} rows={2} value={group.notes} onChange={e=>patch({notes:e.target.value})}/></details>
        {missing.map(id=><button type="button" key={id} className={btn} onClick={()=>remove(id)}>{t('removeMissing','Retirer la fiche manquante','Remove missing card')} ×</button>)}
        {!!needs.length&&<p className="text-sm">{t('needs','Cadre à tracer pour','Draw a box for')} {needs.map(r=>r.name).join(', ')}</p>}
        {!!unnamed.length&&<p className="text-sm">{t('needsName','Décris chaque zone à créer.','Describe every zone to create.')}</p>}
        <button type="button" className="w-full rounded bg-[#23c7be] p-3 font-bold text-black disabled:opacity-40"
          disabled={!dirty&&(!ready||!layers.length||!!missing.length||!!needs.length||!!unnamed.length)}
          onClick={dirty?onSave:review}>{dirty?t('saveWall','Enregistrer le décor','Save set'):t('checkWall','Vérifier la maquette et le prix','Review mockup and price')}</button>
      </div>
      <aside className="min-w-0 space-y-2 rounded-lg border border-white/15 bg-black/20 p-3 text-sm">
        <strong>{t('layers','Calques','Layers')} · {layers.length}</strong>
        <div className="max-h-44 overflow-auto">{[...layers].reverse().map(row=>{
          const i=group.ids.indexOf(row.id);
          return <div className="flex items-center gap-1 border-b border-white/10 py-1" key={row.id}>
            <button type="button" className="min-w-0 flex-1 truncate py-1 text-left aria-pressed:text-teal-200" aria-pressed={selected===row} onClick={()=>pick(row.id)}>{row.name}</button>
            <button type="button" className="p-1 disabled:opacity-30" disabled={i===group.ids.length-1} aria-label={t('forward','Avancer','Bring forward')+' '+row.name} onClick={()=>move(i,1)}>↑</button>
            <button type="button" className="p-1 disabled:opacity-30" disabled={!i} aria-label={t('backward','Reculer','Send backward')+' '+row.name} onClick={()=>move(i,-1)}>↓</button>
            <button type="button" className="p-1 text-red-200" aria-label={t('removeLayer','Retirer de l’étape','Remove from stage')+' '+row.name} onClick={()=>remove(row.id)}>×</button>
          </div>;
        })}</div>
        <strong className="block">{t('shelf','Bibliothèque','Library')} · {rows.length}</strong>
        <p className="text-xs text-white/75">{t('drag','Glisse une fiche sur le mur ou clique pour l’ajouter.','Drag a card onto the wall or click to add it.')}</p>
        <input className={field} type="search" value={search} placeholder={t('find','Rechercher une fiche','Find a card')} onChange={e=>filter(e.target.value)}/>
        <div className="grid max-h-80 grid-cols-2 gap-2 overflow-auto">
          {rows.filter(r=>r.name.toLowerCase().includes(search.toLowerCase())).map(row=>{
            const used=group.ids.includes(row.id);
            return <button key={row.id} type="button" draggable={!used} aria-pressed={used}
              onDragStart={e=>e.dataTransfer.setData('application/x-set-row',row.id)}
              onClick={()=>used?pick(row.id):insert(row.id)}
              className="min-w-0 rounded border border-white/15 p-1 text-xs aria-pressed:border-teal-300">
              <img src={row.image_url} loading="lazy" draggable={false} alt="" className="h-16 w-full object-contain"/>
              {used?'✓ ':''}{row.name}
            </button>;
          })}
        </div>
      </aside>
    </div>
  </fieldset>;
}
