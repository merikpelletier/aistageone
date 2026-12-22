import React,{useState} from 'react';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {wallName} from '@/lib/setWalls';
import {blankWall,wallSource,wallStages,wallSlotsByLabel,wallRows,includeGroup} from '@/lib/setWallPass';
import {Editor} from './SetGroups';

const btn='rounded border border-white/20 px-3 py-2 text-sm aria-pressed:border-teal-300 aria-pressed:bg-teal-300/10 aria-pressed:text-teal-200 disabled:opacity-40';
export default function SetWallBuilder({label,images,variant={},items,composition,groups,onChange,onPass,onSave,dirty,disabled,onLibrary,onClose}){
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
  const update=patch=>onChange({...config,...patch});
  const plan=config[stage]||{ids:[],boxes:{},directions:{},views:{},splits:{},notes:''};
  const group={...plan,source:source||blankWall,wall:true,id:label+'-'+stage,name:title+' · '+names[stage]};
  const rows=wallRows(items,composition);
  const selection=(variant.layout||[]).map(r=>r.key.replace(/^ref:/,''));
  function change(next){
    const {ids,boxes,directions,views,splits,notes}=next;
    update({[stage]:{ids,boxes,directions,views,splits,notes}});
  }
  function review(session){
    onPass({...session,instructions:[description,session.instructions].filter(Boolean).join('\n'),group:{...group,source:source||images[0]},
      wall:{label,stage,current,fresh,description}});
  }
  return <fieldset disabled={disabled} className="min-w-0 space-y-4 rounded-lg border border-teal-300/40 bg-[#17191d] p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-lg font-bold text-teal-200">{title} · {t('progressive','Construction par étapes','Build in stages')}</h3>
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
    <p className="text-sm text-white/80">{t('trace','Coche les fiches utiles, choisis un objet au-dessus du plan et trace sa zone. Chaque étape possède ses propres cadres.','Check the cards you need, select an object above the plan and draw its zone. Each stage has its own boxes.')}</p>
    <Editor key={stage} group={group} groups={[group]} rows={rows} onChange={list=>change(list[0])} t={t} onPass={review} dirty={dirty} onSave={onSave}/>
    {!!variant.passes?.length&&<details>
      <summary className="cursor-pointer text-teal-200">{t('passes','Étapes validées','Approved stages')} ({variant.passes.length})</summary>
      <div className="flex gap-3 overflow-auto py-2">{variant.passes.map((pass,i)=><a key={i} className="w-36 shrink-0 text-xs" href={pass.url} target="_blank" rel="noreferrer">
        <img className="aspect-video w-full object-contain" src={pass.url} alt={names[pass.stage]}/>{i+1} · {names[pass.stage]}
      </a>)}</div>
    </details>}
  </fieldset>;
}
