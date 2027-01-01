import React,{useEffect,useState} from 'react';
import {supabase} from '@/api/supabaseClient';
import {wallName} from '../../lib/setWalls.js';
import {angles,linkedSet,setViews,sameView} from './scenoramaSetViews.js';
import {plateInput,shots} from './scenoramaPlateModel.js';

async function readSet(owner,id) {
  const {data,error}=await supabase.from('set_designer_project')
    .select('id,name,images,variants:reference_sheet->view_variants')
    .eq('created_by_id',owner).eq('id',id).single();
  if(error || !data) throw Error('set');
  return data;
}

export default function ScenoramaAngle({project,master,inline,L,t,Price,produce,task,field}) {
  const {ownerId,scene,source}=inline;
  const [sets,list]=useState(null),[id,select]=useState(''),[set,load]=useState(null);
  const [failed,fail]=useState(false),[retry,reload]=useState(0);
  const [angle,turn]=useState('Reverse'),[time,light]=useState('night');
  const [actor,cast]=useState(''),[shot,frame]=useState('closeup'),[action,direct]=useState('');
  const [ready,preview]=useState(''),[broken,unavailable]=useState('');
  useEffect(()=>{
    let live=true;
    async function fetchSets(){
      if(!ownerId) throw Error('owner');
      const {data,error}=await supabase.from('set_designer_project').select('id,name,images')
        .eq('created_by_id',ownerId).order('name');
      if(error) throw error;
      if(live){
        list(data);
        select(linkedSet(project,scene,master,source,data));
      }
    }
    fetchSets().catch(()=>{if(live) fail(true)});
    return ()=>{live=false};
  },[ownerId,master.id,scene.id,source.id,retry]);
  useEffect(()=>{
    let live=true;
    if(id) readSet(ownerId,id).then(data=>{if(live) load(data)}).catch(()=>{if(live) fail(true)});
    return ()=>{live=false};
  },[ownerId,id,retry]);
  const views=set?.id===id ? setViews(set) : [];
  const view=views.find(v=>v.angle===angle && v.time===time);
  const actorInfo=project.characters.find(c=>c.id===actor);
  const label=k=>k==='Wide'?L('wideAngle','Vue large','Wide view'):wallName(k,t);
  const period=k=>k==='night'?L('night','Nuit','Night'):L('day','Jour','Day');
  const error=L('setError','Impossible de lire le décor. Réessaie avant de générer.','Cannot load set. Retry before generating.');
  if(failed) return <div role="alert">{error} <button type="button" className={field} onClick={()=>{
    fail(false);list(null);select('');load(null);preview('');reload(n=>n+1);
  }}>{L('retry','Réessayer','Retry')}</button></div>;
  if(!sets) return <p>{L('loadSets','Chargement des décors…','Loading sets…')}</p>;
  if(!sets.length) return <p>{L('emptySets','Aucun décor enregistré dans Décors.','No saved sets in Set Designer.')}</p>;
  const input=view && actorInfo && ready===view.url && broken!==view.url && plateInput(project,scene.id,{
    master_id:master.id,set_view:view,character_ids:[actor],shot,crop:{x:0,y:0,w:1,h:1},
    title:[actorInfo.name,label(angle),period(time),L(shot,...shots[shot])].join(' · '),action_text:action
  });
  async function generate(quote){
    let latest;
    try { latest=await readSet(ownerId,id); } catch {throw Error(error)}
    if(!setViews(latest).some(v=>sameView(v,view))){
      load(latest);preview('');
      throw Error(L('changedSet','Vue modifiée. Vérifie la nouvelle image avant de générer.','View changed. Review the updated image before generating.'));
    }
    await produce(true,input,quote);
  }
  return <div className="space-y-2 text-xs text-teal-100">
    <label className="block">{L('set','Décor','Set')}
      <select className={field} value={id} onChange={e=>{select(e.target.value);load(null);preview('');unavailable('')}}>
        <option value="">{L('chooseSet','Choisir le décor de la scène','Choose scene set')}</option>
        {sets.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </label>
    {id && !set && <p>{L('loadingView','Chargement…','Loading…')}</p>}
    {set?.id===id && <>
      <div className="grid grid-cols-2 gap-1">
        <label>{L('camera','Angle','Angle')}
          <select className={field} value={angle} onChange={e=>{turn(e.target.value);preview('');unavailable('')}}>
            {angles.map(k=><option key={k} value={k} disabled={!views.some(v=>v.angle===k)}>{label(k)}</option>)}
          </select>
        </label>
        <label>{L('light','Ambiance','Lighting')}
          <select className={field} value={time} onChange={e=>{light(e.target.value);preview('');unavailable('')}}>
            {['day','night'].map(k=><option key={k} value={k}>{period(k)}</option>)}
          </select>
        </label>
      </div>
      {view && <img key={angle+time+view.url} src={view.url} alt={label(angle)+' · '+period(time)}
        className="w-full max-h-40 object-contain bg-black" onLoad={()=>preview(view.url)} onError={()=>unavailable(view.url)}/>}
      {(!view || broken===view.url) && <p role="alert">{L('missingAngle','Vue indisponible. Choisis un autre angle ou une autre ambiance.','View unavailable. Choose another angle or lighting.')}</p>}
      <div className="grid grid-cols-2 gap-1">
        <label>{L('subject','Personnage','Character')}
          <select className={field} value={actor} onChange={e=>cast(e.target.value)}>
            <option value="">{L('selectActor','Choisir…','Choose…')}</option>
            {project.characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>{L('shot','Type de plan','Shot type')}
          <select className={field} value={shot} onChange={e=>frame(e.target.value)}>
            {Object.keys(shots).map(k=><option key={k} value={k}>{L(k,...shots[k])}</option>)}
          </select>
        </label>
      </div>
      <label className="block">{L('actionText','Action ou indication de jeu','Action or direction')}
        <textarea className={field} rows={2} maxLength={2000} value={action} onChange={e=>direct(e.target.value)}/>
      </label>
      {input && (input.fields.references[actor]?.length ?
        <Price key={input.prompt} input={input} L={L} run={quote=>task(()=>generate(quote))}/> :
        <p role="alert">{L('noActorRef','Ajoute une référence au personnage avant de générer.','Add a character reference before generating.')}</p>)}
    </>}
  </div>;
}
