import SetWallBoxes from './SetWallBoxes';
import {transformBox} from '@/lib/setWallBoxes';
import React,{useEffect,useState} from 'react';
import {Layers,Plus,Download} from 'lucide-react';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {passChain} from '@/lib/setMasterPass';
import {validBox} from '@/lib/setInventory';
import {boxesFor,compileGroup,createGroup,groupBox,groupInstructions,inside,suggestGroups} from '@/lib/setGroups';
import {placementImage,referenceImage} from '@/lib/setGroupImages';

const btn='inline-flex min-h-10 items-center justify-center gap-2 rounded border border-white/20 px-3 py-2 text-sm hover:border-teal-300 disabled:opacity-40 aria-pressed:border-teal-300 aria-pressed:bg-teal-300/15 aria-pressed:text-teal-200';
const primary='inline-flex min-h-10 items-center justify-center gap-2 rounded bg-[#23c7be] px-4 py-2 text-sm font-bold text-black disabled:opacity-40';
const field='block w-full min-w-0 rounded border border-white/20 bg-black/40 p-2 text-sm text-white';

export function Placement({group,rows,zones,patch,t,visual}){
  const [tool,setTool]=useState(group.wall?'edit':'pick');
  const [localTarget,localSetTarget]=useState('');
  const target=visual?.target??localTarget,setTarget=visual?.select||localSetTarget;
  const [drawing,draw]=useState(null);
  const [zoom,setZoom]=useState(1);
  const [hint,setHint]=useState('');
  const selected=rows.filter(r=>group.ids.includes(r.id));
  const current=selected.find(r=>r.id===target)||selected[0];
  const [boxIndex,setBoxIndex]=useState(0);
  const frames=current?boxesFor(group,current):[];
  const activeIndex=Math.min(boxIndex,Math.max(0,frames.length-1));
  const mode=!current&&group.wall?'pan':tool==='edit'&&!frames.length?'replace':current||tool==='pan'?tool:'pick';
  const previousIds=React.useRef(group.ids);
  useEffect(()=>{
    const added=group.ids.filter(id=>!previousIds.current.includes(id));
    previousIds.current=group.ids;
    if(group.wall&&added.length){
      setTarget(added[0]);setBoxIndex(0);setTool('edit');
    }
  },[group.ids,group.wall]);
  useEffect(()=>{
    if(visual){setBoxIndex(0);setTool('edit');}
  },[visual?.target]);
  const positions=new Map(zones.flatMap(z=>z.rows.map(row=>[row.id,z.number])));
  const point=e=>{
    const rect=e.currentTarget.getBoundingClientRect();
    return [(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height].map(n=>Math.round(1000*Math.max(0,Math.min(1,n))));
  };
  function updateBoxes(value){
    const boxes={...group.boxes};
    if(value)boxes[current.id]=value;
    else delete boxes[current.id];
    patch({boxes});
  }
  function removeFrame(index){
    const next=frames.filter((_,i)=>i!==index);
    updateBoxes(next.length?next:null);
    setBoxIndex(Math.max(0,index-1));
    setTool('edit');
  }
  function start(e){
    if(visual?.clean||mode==='pan'||!e.isPrimary||e.button!==0||e.currentTarget.closest('fieldset:disabled'))return;
    const pos=point(e);
    if(mode==='edit'){
      const hit=e.target.closest('[data-item]');
      if(!hit)return;
      const row=selected.find(r=>String(r.id)===hit.dataset.item);
      if(!row)return;
      const index=Number(hit.dataset.index);
      setTarget(row.id);setBoxIndex(index);
      draw({start:pos,end:pos,handle:e.target.closest('[data-handle]')?.dataset.handle||'move',id:row.id,index});
    }else draw({start:pos,end:pos});
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function finish(e){
    if(!drawing||mode==='pan')return;
    draw(null);
    if(drawing.handle){
      const {id,index,handle,start}=drawing;
      if(current?.id!==id||!frames[index])return;
      const end=point(e);
      if(end[0]!==start[0]||end[1]!==start[1])
        updateBoxes(frames.map((box,i)=>i===index?transformBox(box,handle,start,end):box));
      return;
    }
    const rect=groupBox(drawing.start,point(e));
    if(mode!=='pick'){
      if(validBox(rect)){
        updateBoxes([...(mode==='add'?frames:[]),rect]);
        if(group.wall){setBoxIndex(mode==='add'?frames.length:0);setTool('edit');}
      }
      return;
    }
    const hits=rows.filter(r=>boxesFor(group,r).some(b=>inside(rect,b)));
    if(rect[2]-rect[0]<5&&rect[3]-rect[1]<5){
      const [x,y]=point(e);
      const hit=rows.flatMap(row=>boxesFor(group,row).flatMap(([l,t,r,b])=>
        l<=x&&r>=x&&t<=y&&b>=y?[{row,area:(r-l)*(b-t)}]:[])).sort((a,b)=>a.area-b.area)[0]?.row;
      if(hit){
        patch({ids:group.ids.includes(hit.id)?group.ids.filter(id=>id!==hit.id):[...group.ids,hit.id]});
        setHint(hit.name);
        return;
      }
    }else if(hits.length){
      patch({ids:[...new Set([...group.ids,...hits.map(row=>row.id)])]});
      setHint(hits.length+' '+t('hit','élément(s) repéré(s)','item(s) found'));
      return;
    }
    setHint(t('empty','Aucun centre de cadre dans cette sélection.','No frame center in this selection.'));
  }
  const frame=([l,y,r,b])=>({left:l/10+'%',top:y/10+'%',width:(r-l)/10+'%',height:(b-y)/10+'%'});
  return <div className="min-w-0 space-y-2">
    {!visual?.clean&&<><div className="flex flex-wrap items-center gap-2">
      {[...(group.wall?[['edit',t('editBox','Modifier','Edit')]]:[]),['pan',group.wall?t('scrollPlan','Déplacer le plan','Pan plan'):t('pan','Déplacer','Pan')],['pick',t('pick','Sélectionner','Select')],['replace',t('replace','Redessiner','Redraw')],['add',t('add','Ajouter un cadre','Add box')]].filter(([key])=>!group.wall||key!=='pick').map(([key,label])=>
        <button key={key} type="button" className={btn} disabled={key!=='pick'&&key!=='pan'&&(!current||(key==='edit'&&!frames.length))} aria-pressed={mode===key} onClick={()=>{setTool(key);setHint('');}}>{label}</button>)}
      <button type="button" className={btn+' ml-auto'} onClick={()=>setZoom(zoom===3?1:zoom+1)}>{t('zoom','Zoom','Zoom')} ×{zoom}</button>
    </div>
    {mode==='pan'&&visual&&!current?null:mode==='pan'?<p className="text-xs text-white/75">{t('panHelp','Fais défiler le plan agrandi.','Scroll the enlarged plan.')}</p>:mode==='pick'?<p className="text-xs text-white/75">{t('pickHelp','Clique sur un objet ou encadre les centres de plusieurs objets pour les ajouter.','Click an object or drag around several object centers to add them.')}</p>:
      <div className="flex flex-wrap gap-2">
        <select className={field+' flex-1'} value={current.id} aria-label={t('target','Élément à cadrer','Target item')} onChange={e=>{setTarget(e.target.value);setBoxIndex(0);if(group.wall)setTool('edit');}}>
          {selected.map(row=><option key={row.id} value={row.id} className="bg-zinc-900">{positions.get(row.id)} · {row.name}</option>)}
        </select>
        {group.wall?<button className={btn+' text-red-200'} type="button" disabled={!frames.length} onClick={()=>removeFrame(activeIndex)}>{t('eraseBox','Effacer le cadre','Delete box')}</button>:
        <button className={btn} type="button" disabled={!group.boxes[current.id]} onClick={()=>updateBoxes(null)}>{t('reset','Cadre initial','Original box')}</button>}
        {!group.wall&&frames.length>1&&<button type="button" className={btn} onClick={()=>updateBoxes(boxesFor(group,current).slice(0,-1))}>{t('undoBox','Retirer le dernier cadre','Remove last box')}</button>}
      </div>}
    {group.wall&&current&&mode!=='pan'&&<p className="text-sm text-teal-100">
      {mode==='edit'?t('moveHint','Glisse un cadre pour le déplacer ou tire un coin pour changer sa taille. Le × efface uniquement ce cadre.','Drag a box to move it or pull a corner to resize it. × removes only that box.'):
        t('drawHint','Trace le cadre sur le plan pour','Draw a box on the plan for')+' '+current.name}
    </p>}
    </>}
    <div className="max-h-[60vh] overflow-auto rounded bg-black">
      <div className={'relative select-none '+(mode==='pan'?'touch-auto':mode==='edit'?'touch-none':'cursor-crosshair touch-none')} style={{width:zoom*100+'%'}}
        onDragOver={visual?e=>e.preventDefault():undefined}
        onDrop={visual?e=>{e.preventDefault();if(!e.currentTarget.closest('fieldset:disabled'))visual.drop(e.dataTransfer.getData('application/x-set-row'),...point(e));}:undefined}
        onPointerDown={start}
        onPointerMove={e=>{if(drawing&&e.isPrimary)draw({...drawing,end:point(e)});}}
        onPointerCancel={()=>draw(null)} onPointerUp={e=>{if(e.isPrimary)finish(e);}}>
        {visual?visual.render(drawing):<img src={group.source} alt={t('map','Plan de placement','Placement plan')} draggable={false} className="pointer-events-none block h-auto w-full"/>}
        {visual?.clean?null:group.wall?<SetWallBoxes rows={selected} boxes={group.boxes} active={current?.id} index={activeIndex}
          remove={removeFrame} {...{positions,mode,drawing,frame,t}}/>:rows.map(row=>boxesFor(group,row).map((box,i)=>{
          const number=positions.get(row.id);
          return <div key={row.id+i} style={frame(box)} className={'pointer-events-none absolute border '+(number?'border-teal-300 bg-teal-300/10':'border-white/35')+(mode!=='pick'&&row===current?' ring-2 ring-white':'')}>
            {number&&<span className="absolute left-0 top-0 rounded-sm bg-[#092d32] px-1 text-xs font-bold text-white">{number}</span>}
          </div>;
        }))}
        {drawing&&!drawing.handle&&<div className="pointer-events-none absolute border-2 border-white bg-white/15" style={frame(groupBox(drawing.start,drawing.end))}/>}
      </div>
    </div>
    {hint&&<p role="status" className="text-xs text-teal-200">{hint}</p>}
  </div>;
}

function Outputs({group,zones,t,onPass,dirty,onSave}){
  const [output,setOutput]=useState(null);
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const signature=JSON.stringify([group.source,zones.map(z=>[z.rows[0].image_url,z.entries.map(e=>e.boxes),z.views])]);
  useEffect(()=>{
    const controller=new AbortController();
    const blobs=[];
    setFailed(false);setOutput(null);
    (async()=>{
      try{
        const plan=await placementImage(group.source,zones);
        if(controller.signal.aborted)return;
        const sheet=await referenceImage(zones,controller.signal);
        if(controller.signal.aborted)return;
        blobs.push(URL.createObjectURL(plan),URL.createObjectURL(sheet));
        setOutput({urls:blobs,guides:[plan,sheet],signature});
      }catch{if(!controller.signal.aborted)setFailed(true);}
    })();
    return ()=>{controller.abort();blobs.forEach(url=>URL.revokeObjectURL(url));};
  },[signature,retry]);
  if(failed)return <p role="alert">{t('fail','Une image ne peut pas être lue. Vérifie les références.','Unable to read an image. Check the references.')} <button className={btn} type="button" onClick={()=>setRetry(retry+1)}>{t('retry','Réessayer','Retry')}</button></p>;
  if(output?.signature!==signature)return <p role="status">{t('working','Assemblage en cours…','Assembling…')}</p>;
  return <><div className="grid gap-3 sm:grid-cols-2">{output.urls.map((url,i)=>{
    const label=i?t('board','Planche de références','Reference board'):t('map','Plan de placement','Placement plan');
    return <figure key={url} className="min-w-0 rounded border border-white/15 p-2">
      <figcaption className="mb-2 flex items-center justify-between gap-2 text-sm">{label}
        <a download={(group.name||'set')+(i?'-refs':'-plan')+'.png'} className={btn} href={url}><Download size={16}/> PNG</a>
      </figcaption>
      <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={label} className="max-h-[45vh] w-full object-contain"/></a>
    </figure>;
  })}</div>
    <div className="flex flex-wrap items-center gap-3">
      {dirty?<button type="button" className={btn} onClick={onSave}>{t('saveFirst','Enregistrer le décor avant la passe','Save set before the pass')}</button>:
        <button type="button" className={primary} onClick={()=>onPass({group,zones,guides:output.guides,instructions:groupInstructions(group,zones,t)})}>
          {group.wall?t('reviewWall','Vérifier la passe du mur','Review wall pass'):t('apply','Appliquer au décor maître','Apply to master set')}
        </button>}
      <span className="text-xs text-white/70">{t('priceHint','Le prix sera affiché avant toute génération.','The price will be shown before generation.')}</span>
    </div>
  </>;
}

export function Views({zone,group,patch,t,active}){
  const labels={front:t('front','Face','Front'),left:t('left','Gauche','Left'),back:t('back','Dos','Back'),right:t('right','Droite','Right'),
    three:t('three','Trois quarts','Three-quarter'),macro:t('macro','Détail','Detail'),pattern:t('pattern','Motif','Pattern'),
    detail:t('surface','Surface','Surface'),full:t('full','Image entière','Full image')};
  const first=active||zone.rows[0];
  const update=(key,value)=>patch({[key]:{...group[key],...Object.fromEntries((active&&key==='directions'?[active]:zone.rows).map(row=>[row.id,value]))}});
  const keys=zone.views.map(cell=>cell.key);
  const texture=zone.cells[0].key==='pattern';
  const split=group.splits?.[first.id]??(texture?66.67:50);
  function toggle(key){
    const next=key==='full'?['full']:keys.includes(key)?keys.filter(k=>k!==key):[...keys.filter(k=>k!=='full'),key];
    if(next.length)update('views',next);
  }
  return <div className="space-y-2 rounded border border-white/15 bg-black/20 p-3">
    <div className="flex items-start gap-2 text-sm">
      <strong className="shrink-0 rounded bg-teal-300/15 px-2 py-1 text-teal-200">{zone.number} → {zone.code}</strong>
      <span className="break-words">{zone.rows.map(row=>row.name).join(' · ')}</span>
    </div>
    <div className="grid grid-cols-3 gap-1 sm:grid-cols-4 xl:grid-cols-7">
      {zone.cells.map(({key,rect:[x,y,w,h]})=>
        <button type="button" key={key} aria-pressed={keys.includes(key)} className="overflow-hidden rounded border border-white/15 bg-black text-xs aria-pressed:border-teal-300 aria-pressed:bg-teal-300/20" onClick={()=>toggle(key)}>
          <span className="relative block overflow-hidden" style={{aspectRatio:(1.5*w/h)}}>
            <img loading="lazy" alt="" src={first.image_url} className="absolute max-w-none" style={{width:100/w+'%',height:100/h+'%',left:-100*x/w+'%',top:-100*y/h+'%',objectFit:key==='full'?'contain':'fill'}}/>
          </span>
          <span className="block py-1">{keys.includes(key)?'✓ ':''}{labels[key]}</span>
        </button>)}
    </div>
    {zone.cells.length>1&&<details className="text-xs text-white/80">
      <summary className="cursor-pointer">{t('split','Ajuster la découpe des vues','Adjust view crops')}</summary>
      <div className="relative mx-auto my-2 max-w-sm">
        <img src={first.image_url} loading="lazy" className="w-full" alt={first.name}/>
        <div className="pointer-events-none absolute border-teal-400" style={texture?
          {left:split+'%',top:0,bottom:0,borderLeftWidth:2}:{top:split+'%',left:0,right:0,borderTopWidth:2}}/>
      </div>
      <label className="flex items-center gap-2">{texture?t('vertical','Limite verticale','Vertical boundary'):t('horizontal','Limite horizontale','Horizontal boundary')}
        <input className="min-w-0 flex-1 accent-teal-400" type="range" min="10" max="90" step="0.1" value={split} onChange={e=>update('splits',Number(e.target.value))}/>
        {split} %
      </label>
    </details>}
    <input className={field} value={group.directions[first.id]||''} maxLength={600} aria-label={'Zone '+zone.number} placeholder={t('instructions','Consigne pour cette zone (facultatif)','Zone instruction (optional)')} onChange={e=>update('directions',e.target.value)}/>
  </div>;
}

export function Editor({group,groups,rows,onChange,t,onPass,dirty,onSave}){
  const [preview,setPreview]=useState(false);
  const [filter,setFilter]=useState('');
  const patch=values=>{
    setPreview(false);
    onChange(groups.map(g=>g.id===group.id?{...g,...values}:g));
  };
  const {zones,missing}=compileGroup(group,rows);
  const needs=zones.flatMap(z=>z.entries.filter(e=>!e.boxes.length).map(e=>e.row.name));
  const visible=rows.filter(row=>row.name?.toLowerCase().includes(filter.trim().toLowerCase()));
  const prompt=groupInstructions(group,zones,t);
  const position=groups.indexOf(group);
  function reorder(step){
    const next=groups.slice();
    next.splice(position,1);
    next.splice(position+step,0,group);
    onChange(next);
  }
  return <div className="space-y-4">
    {!group.wall&&<div className="flex flex-wrap items-center gap-2">
      <input className={field+' flex-1 basis-48'} aria-label={t('name','Nom du groupe','Group name')} maxLength={100} value={group.name} onChange={e=>patch({name:e.target.value})}/>
      <button type="button" className={btn} disabled={!position} onClick={()=>reorder(-1)}>{t('earlier','← Avant','← Earlier')}</button>
      <button type="button" className={btn} disabled={position===groups.length-1} onClick={()=>reorder(1)}>{t('later','Après →','Later →')}</button>
      <button type="button" className={btn+' text-red-200'} onClick={()=>{if(window.confirm(t('confirm','Supprimer ce groupe en conservant toutes les fiches ?','Delete this group and keep all cards?')))onChange(groups.filter(g=>g.id!==group.id));}}>{t('delete','Supprimer le groupe','Delete group')}</button>
    </div>}
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]">
      <Placement {...{group,rows,zones,patch,t}}/>
      <div className="min-w-0 space-y-2">
        <input className={field} type="search" placeholder={t('find','Rechercher une fiche','Find a card')} value={filter} onChange={e=>setFilter(e.target.value)}/>
        <div className="flex flex-wrap gap-2">
          <button className={btn} type="button" onClick={()=>patch({ids:[...new Set([...group.ids,...visible.map(r=>r.id)])]})}>{t('all','Tout sélectionner','Select all')}</button>
          <button className={btn} type="button" onClick={()=>patch({ids:group.ids.filter(id=>!visible.some(r=>r.id===id))})}>{t('clear','Désélectionner','Deselect')}</button>
        </div>
        <div className="max-h-72 divide-y divide-white/10 overflow-y-auto lg:max-h-[43vh]">
          {visible.map(row=><label key={row.id} className="flex cursor-pointer items-center gap-2 py-1.5 text-sm">
            <input type="checkbox" checked={group.ids.includes(row.id)} className="h-4 w-4 shrink-0 accent-teal-400"
              onChange={e=>patch({ids:e.target.checked?[...group.ids,row.id]:group.ids.filter(id=>id!==row.id)})}/>
            <img src={row.image_url} loading="lazy" alt="" className="h-9 w-14 rounded bg-black object-contain"/>
            <span className="min-w-0 break-words">{row.name}</span>
          </label>)}
        </div>
      </div>
    </div>
    {!!missing.length&&<p role="alert">{missing.length} {t('missing','fiche(s) manquante(s).','missing card(s).')} <button type="button" className={btn} onClick={()=>patch({ids:group.ids.filter(id=>!missing.includes(id))})}>{t('unlink','Retirer du groupe','Unlink from group')}</button></p>}
    {!!needs.length&&<p role="alert" className="text-orange-200">{t('needs','Cadre à tracer pour','Draw a box for')} {needs.join(', ')}</p>}
    <h4 className="text-sm font-semibold text-teal-200">{group.ids.length} {t('items','éléments','items')} · {zones.length} {t('refs','références','references')}</h4>
    {!!zones.length&&<>
      <p className="text-sm text-white/75">{group.wall?t('wallViews','Choisis les vues à montrer pour cette étape.','Choose the views for this stage.'):t('views','Choisis les vues utiles à ce groupe. Vérifie les découpes et les numéros avant l’assemblage.','Choose views for this group. Check the crops and numbers before assembly.')}</p>
      <div className="grid items-start gap-3 lg:grid-cols-2">{zones.map(z=><Views key={z.rows[0].id} zone={z} {...{group,patch,t}}/>)}</div>
      <label className="block text-sm">{group.wall?t('stageNotes','Consignes de cette étape','Stage instructions'):t('notes','Consignes du groupe','Group instructions')}
        <textarea rows={2} className={field+' mt-1'} value={group.notes} onChange={e=>patch({notes:e.target.value})}/>
      </label>
      <details className="rounded bg-black/30 p-3 text-sm">
        <summary className="cursor-pointer text-teal-200">{t('text','Instructions de placement','Placement instructions')}</summary>
        <textarea readOnly onFocus={e=>e.target.select()} rows={6} value={prompt} className={field+' mt-2'}/>
        <a className={btn+' mt-2'} href={'data:text/plain;charset=utf-8,'+encodeURIComponent(prompt)} download={(group.name||'set')+'.txt'}><Download size={16}/> TXT</a>
      </details>
      <button type="button" className={primary} disabled={!!missing.length||!!needs.length} onClick={()=>setPreview(!preview)}>
        {preview?t('hide','Masquer les aperçus','Hide previews'):t('build','Assembler le plan et la planche','Assemble plan and board')}
      </button>
      {preview&&!missing.length&&!needs.length&&<Outputs {...{group,zones,t,onPass,dirty,onSave}}/>}
    </>}
  </div>;
}

export default function SetGroups({source,items,groups,onChange,disabled,onSave,dirty,onPass,history=[]}){
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('setdesigner.groups.'+key,{fr,en});
  const [active,setActive]=useState('');
  const [open,setOpen]=useState(false);
  const rows=items.filter(row=>row.id&&row.image_url&&(row.source_image_url===source||!validBox(row.bbox)));
  const local=groups.filter(g=>g.source===source);
  const chain=passChain(history,source);
  const completed=new Set(chain.map(pass=>pass.groupId));
  const current=local.find(g=>g.id===active)||local[0];
  const update=list=>onChange([...groups.filter(g=>g.source!==source),...list]);
  function add(list){
    if(!list.length)return;
    update([...local,...list]);
    setActive(list[0].id);
  }
  const labels=[t('surfaces','Surfaces','Surfaces'),t('openings','Portes et fenêtres','Doors and windows'),t('fire','Foyer','Fireplace'),t('furniture','Mobilier et tapis','Furniture and rugs'),t('decor','Éclairage et décorations','Lighting and decorations')];
  return <details onToggle={e=>setOpen(e.currentTarget.open)} className="rounded-lg border border-teal-300/30 bg-[#17191d]">
    <summary className="cursor-pointer p-4 font-bold text-teal-200">
      <Layers className="mr-2 inline-block" size={18}/>{t('title','Groupes de références et zones','Reference groups and zones')} · {local.length}
    </summary>
    {open&&<fieldset disabled={disabled} className="min-w-0 space-y-4 border-t border-white/10 p-4">
      <p className="text-sm text-white/75">{t('intro','Un numéro par zone, une lettre par référence. Les objets partageant la même image sont regroupés. Assemblage sans frais, sans modifier le décor maître.','One number per zone, one letter per reference. Items sharing an image are grouped. Assembly is free and leaves the master unchanged.')}</p>
      {!!chain.length&&<details className="rounded border border-white/15 p-3">
        <summary className="cursor-pointer text-sm text-teal-200">{t('history','Historique du maître','Master history')} · {chain.length}</summary>
        <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
          {[{url:chain[0].base,name:t('original','Original','Original')},...chain].map((entry,i)=>
            <a key={i} href={entry.url} target="_blank" rel="noreferrer" className="w-44 shrink-0 text-sm">
              <img className="mb-1 aspect-video w-full rounded bg-black object-contain" loading="lazy" src={entry.url} alt={entry.name}/>
              {i>0?i+' · ':''}{entry.name}
            </a>)}
        </div>
      </details>}
      {!rows.length&&<p>{t('start','Ajoute des fiches de référence à cette vue pour commencer.','Add reference cards to this view to start.')}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={!rows.length} onClick={()=>add([createGroup(t('default','Groupe','Group')+' '+(local.length+1),source)])}><Plus size={16}/>{t('new','Créer un groupe','Create group')}</button>
        {!local.length&&rows.some(r=>validBox(r.bbox))&&<button type="button" className={btn} onClick={()=>add(suggestGroups(rows,source,labels))}>{t('suggest','Proposer des groupes','Suggest groups')}</button>}
        <button type="button" className={btn+' ml-auto'} disabled={!dirty} onClick={onSave}>{t('save','Enregistrer le décor','Save set')}</button>
      </div>
      {current&&<>
        <div className="flex flex-wrap gap-2">{local.map((g,i)=><button type="button" key={g.id} aria-pressed={g===current} className={btn+' max-w-full break-all'} onClick={()=>setActive(g.id)}>{i+1} · {g.name} ({g.ids.length}){completed.has(g.id)?' ✓':''}</button>)}</div>
        <Editor key={current.id} group={current} groups={local} rows={rows} onChange={update} t={t} {...{onPass,dirty,onSave}}/>
      </>}
    </fieldset>}
  </details>;
}
