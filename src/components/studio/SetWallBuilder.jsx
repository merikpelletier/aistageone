import React,{useState} from 'react';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {wallName} from '@/lib/setWalls';
import {blankWall,wallSource,wallStages,wallSlotsByLabel,wallRows,includeGroup} from '@/lib/setWallPass';
import SetWallCanvas from './SetWallCanvas';

const btn='rounded border border-white/20 px-3 py-2 text-sm aria-pressed:border-teal-300 aria-pressed:bg-teal-300/10 aria-pressed:text-teal-200 disabled:opacity-40';
export default function SetWallBuilder({colorTools,edges,geometry={},label,images,variant={},items,composition,groups,onChange,onPass,onSave,dirty,disabled,onLibrary,onClose}){
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('setdesigner.groups.'+key,{fr,en});
  const [stage,setStage]=useState('architecture');
  const names={
    architecture:t('architecture','Architecture','Architecture'),
    decor:t('decoration','Décoration','Decoration'),
    furniture:t('furniture','Ameublement','Furniture')
  };
  const title=wallName(label,translate);
  const current=images[wallSlotsByLabel[label]]||null;
  const config=variant.construction||{};
  const source=wallSource(variant,current);
  const fresh=!source;
  const description=config.description||'';
  const [history,setHistory]=useState({past:[],future:[]});
  React.useEffect(()=>{setHistory({past:[],future:[]});},[current]);
  function update(patch){
    setHistory({past:[...history.past.slice(-39),{stage,config}],future:[]});
    onChange({...config,...patch});
  }
  function travel(from,to){
    const entry=history[from].at(-1);
    if(!entry)return;
    setHistory({[from]:history[from].slice(0,-1),[to]:[...history[to],{stage,config}]});
    setStage(entry.stage);
    onChange(entry.config);
  }
  const plan=config[stage]||{ids:[],boxes:{},directions:{},views:{},splits:{},notes:''};
  const group={...plan,source:source||blankWall,wall:true,id:label+'-'+stage,name:title+' · '+names[stage]};
  const [visibility,setVisibility]=useState(null);
  const hideLayers=!!source&&(visibility?.url===source&&visibility.stage===stage
    ? visibility.hidden : source===current&&variant.passes?.some(pass=>pass.stage===stage)&&!!plan.ids.length);
  const rows=wallRows(items,composition);
  const selection=(variant.layout||[]).map(r=>r.key.replace(/^ref:/,''));
  function change(next){
    setVisibility({url:source,stage,hidden:false});
    update({[stage]:next});
  }
  function review(session){
    onPass({...session,instructions:[description,session.instructions].filter(Boolean).join('\n'),group:{...group,source:source||images[0]},
      wall:{geometry,label,stage,current,fresh,description,visual:session.visual}});
  }
  return <fieldset disabled={disabled} className="min-w-0 space-y-4 rounded-lg border border-teal-300/40 bg-[#17191d] p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-lg font-bold text-teal-200">{title} · {t('progressive','Construction par étapes','Build in stages')}</h3>
      <div className="flex gap-2">
        <button type="button" className={btn} disabled={!history.past.length} onClick={()=>travel('past','future')}>↶ {t('undo','Annuler','Undo')}</button>
        <button type="button" className={btn} disabled={!history.future.length} onClick={()=>travel('future','past')}>↷ {t('redo','Rétablir','Redo')}</button>
      </div>
      <button type="button" className={btn} onClick={onClose}>{t('closeWall','Fermer','Close')}</button>
    </div>
    <label className="block text-sm">{t('descriptionWall','Description du mur et des parties invisibles','Wall description and unseen areas')}
      <textarea className="mt-1 block w-full rounded border border-white/20 bg-black/30 p-2" value={description} maxLength={2000} onChange={e=>update({description:e.target.value})}/>
    </label>
    <div className="flex flex-wrap gap-2">
      {wallStages.map((key,i)=><button type="button" key={key} className={btn} aria-pressed={stage===key} onClick={()=>setStage(key)}>
        {i+1} · {names[key]} ({config[key]?.ids.length||0})
      </button>)}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={btn} aria-pressed={fresh} onClick={()=>update({base:'blank'})}>{t('blank','Plan vierge','Blank plan')}</button>
      <button type="button" className={btn} aria-pressed={!!current&&source===current} disabled={!current} onClick={()=>update({base:'current'})}>{t('existing','Mur actuel','Current wall')}</button>
      {!!variant.passes?.some(pass=>pass.url!==current)&&<select className="max-w-full rounded border border-white/20 bg-zinc-900 p-2 text-sm"
        aria-label={t('reuse','Repartir d’une étape validée','Start from an approved stage')}
        value={source&&source!==current?source:''} onChange={e=>update({base:e.target.value})}>
        <option disabled value="">{t('reuse','Repartir d’une étape validée','Start from an approved stage')}</option>
        {variant.passes.map((pass,i)=>pass.url!==current&&<option key={i} value={pass.url}>{i+1} · {names[pass.stage]}</option>)}
      </select>}
      <span className="text-sm text-white/70">{fresh?t('blankHint','Le maître guide les matériaux et la lumière.','The master guides materials and lighting.'):t('existingHint','Le mur affiché sert de base à la passe.','The displayed wall is the base for this pass.')}</span>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={btn+' text-teal-200'} onClick={onLibrary}>{t('library','Nouvelle référence · Importer, Voûte ou IA','New reference · Upload, Vault or AI')}</button>
      {!!selection.length&&<button className={btn} type="button" onClick={()=>change(includeGroup(plan,{ids:selection}))}>{t('fromWall','Ajouter la sélection du mur','Add wall selection')}</button>}
      {!!groups.length&&<select className="max-w-full rounded border border-white/20 bg-zinc-900 p-2 text-sm" value="" aria-label={t('addGroup','Ajouter un groupe','Add a group')}
        onChange={e=>{const source=groups.find(g=>g.id===e.target.value);if(source)change(includeGroup(plan,source));}}>
        <option value="">{t('addGroup','Ajouter un groupe','Add a group')}</option>
        {groups.map(g=><option key={g.id} value={g.id}>{g.name} ({g.ids.length})</option>)}
      </select>}
    </div>
    {source&&<div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={btn} aria-pressed={!hideLayers}
        onClick={()=>setVisibility({url:source,stage,hidden:!hideLayers})}>
        {hideLayers?t('showLayers','Afficher les calques','Show layers'):t('hideLayers','Masquer les calques','Hide layers')} ({plan.ids.length})
      </button>
      {source===current&&colorTools}
      </div>
      {hideLayers&&<div className="space-y-2">
        {source===current&&edges?edges:<img className="block w-full" src={source} alt={title}/>}
        {dirty&&<button type="button" className={btn} onClick={onSave}>{t('saveWall','Enregistrer le décor','Save set')}</button>}
      </div>}
    </div>}
    <div hidden={hideLayers}>
    <SetWallCanvas geometry={fresh?geometry:null} key={stage} {...{group,rows,t,dirty,onSave}} patch={delta=>change({...plan,...delta})} onPass={review}/>
    </div>
    {!!variant.passes?.length&&<details>
      <summary className="cursor-pointer text-teal-200">{t('passes','Étapes validées','Approved stages')} ({variant.passes.length})</summary>
      <div className="flex gap-3 overflow-auto py-2">{variant.passes.map((pass,i)=><a key={i} className="w-36 shrink-0 text-xs" href={pass.url} target="_blank" rel="noreferrer">
        <img className="aspect-video w-full object-contain" src={pass.url} alt={names[pass.stage]}/>{i+1} · {names[pass.stage]}
      </a>)}</div>
    </details>}
  </fieldset>;
}
