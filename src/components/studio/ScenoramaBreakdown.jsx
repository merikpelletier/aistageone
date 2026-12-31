import React, {useRef,useState} from 'react';
import {Scissors, Trash2} from 'lucide-react';
import {sceneRows,passages,boundary,qualify,reviseLine} from './scenoramaBreakdown.js';
import {selectedWords} from './scenoramaLineShots.js';
import {scriptSelection,narrationOnly} from './scenoramaSceneImport.js';
import {importTarget,prepareSceneImport,readScene} from './scenoramaSceneImport.js';
import {scriptSections} from './scenoramaScript.js';

const button='rounded border border-white/20 px-2 py-1.5 text-xs font-semibold hover:border-teal-300 disabled:opacity-40';
const area='block w-full resize-y rounded border border-white/20 bg-[#0e1216] p-3 text-sm leading-6 text-white focus:border-teal-300';
export default function ScenoramaBreakdown({segment,boxes,act,project,t,change,choose,dialogue,saving}) {
  const L=(k,fr,en)=>t('scenorama.breakdown.'+k,{fr,en});
  const input=useRef(), script=useRef();
  const [previewRow,inspect]=useState(-1);
  const [expanded,expand]=useState(false);
  const [legacy]=useState(()=>({id:crypto.randomUUID(),type:'narration',text:segment.narration_text||''}));
  const [message,say]=useState(''),[position,focus]=useState(0),[importing,show]=useState(false),[section,pick]=useState('');
  const lines=boxes.length?boxes.map((b,i)=>({...b,order:b.order??i+1})).sort((a,b)=>a.order-b.order):[legacy];
  const rows=sceneRows(lines), value=lines.map(b=>b.text).join('\n\n');
  const edits=(project.production_settings?.scenorama?.edits??[]).filter(e=>e.segment_id===segment.id);
  const parts=passages(rows,edits);
  const rowAt=pos=>rows.find(r=>pos<=r.end)??rows.at(-1);
  const active=rowAt(position);

  const linked=box=>edits.some(e=>e.timing.line_id===box.id);
  const source=act.source_excerpt||'',sections=scriptSections(source);
  const narration=L('narration','Narration','Narration'), speech=L('dialogue','Dialogue','Dialogue');
  const role=box=>box.type==='dialogue'?project.characters.find(c=>c.id===box.speaker_id)?.name||speech:narration;
  const single=L('single','Modifie une prise à la fois. Les paragraphes séparent les prises.','Edit one take at a time. Paragraphs separate takes.');
  const protectedLine=L('linked','Ce bloc est lié au montage. Utilise Diviser pour préparer un autre plan sans couper la voix.','This block is linked to the edit. Use Split to plan another shot without cutting the voice.');
  function write(next){
    say('');
    change({text_boxes:next.map((b,i)=>({...b,order:i+1})),narration_text:narrationOnly(next),audio_stale:true});
  }
  function select(start,end=start){
    expand(true);
    focus(start);
    requestAnimationFrame(()=>{
      const el=input.current;
      if(!el?.isConnected)return;
      const origin=Number(el.dataset.origin);
      el.focus(); el.setSelectionRange(start-origin,end-origin);
      el.scrollIntoView({block:"nearest"});
    });
  }
  function edit(e){
    const text=e.target.value;
    if(!text.trim() && linked(active.box))return say(protectedLine);
    write(lines.map((b,i)=>i===active.index?reviseLine(b,text):b));
    focus(active.start+e.target.selectionStart);
  }
  function cut(row,i,remove=false){
    const cuts=new Set(row.box.shot_breaks||[]);
    if(remove)cuts.delete(i);
    else {
      if(!i)return say(L('between','Place le curseur entre deux mots.','Place the cursor between two words.'));
      if(parts.some(p=>p.row===row&&p.first===i))return say(L('exists','Séparation déjà présente.','Already split here.'));
      cuts.add(i);
    }
    say('');
    focus(row.start+row.words[i].start);
    change({text_boxes:lines.map((b,k)=>k===row.index?{...b,shot_breaks:[...cuts].sort((a,b)=>a-b)}:b)});
  }
  function split(){
    const at=active.start+input.current.selectionStart,row=active;
    cut(row,boundary(row,at));
  }
  function classify(type){
    const row=active,a=row.start+input.current.selectionStart,b=row.start+input.current.selectionEnd;
    if(a===b){
      if(!row.box.text.trim()){
        write(lines.map((item,i)=>i===row.index?{...item,type}:item));select(row.start);return;
      }
      write([...lines,{id:crypto.randomUUID(),type,text:''}]);select(value.length+2);return;
    }
    if(b>row.end||!value.slice(a,b).trim())return say(single);
    const [first,last]=selectedWords(row.box.text,a-row.start,b-row.start);
    const chunks=qualify(row,first,last,type);
    if(chunks.length>1&&linked(row.box))return say(protectedLine);
    if(chunks.length>1&&row.box.audio_url&&!window.confirm(L('recut','Changer de voix séparera cette prise. Il faudra réenregistrer les passages modifiés. Continuer ?','Changing speakers splits this take. Changed passages will need new audio. Continue?')))return;
    if(chunks[0]===row.box)return;
    const next=lines.slice();
    next.splice(row.index,1,...chunks);
    write(next);
    const selected=sceneRows(next)[row.index+(first>0?1:0)];
    select(selected.start,selected.end);
  }
  function remove(){
    if(linked(active.box))return say(protectedLine);
    if(active.box.text && !window.confirm(L('delete','Supprimer ce bloc et sa prise ?','Delete this block and its take?')))return;
    const next=lines.filter((_,i)=>i!==active.index);
    write(next.length?next:[{id:crypto.randomUUID(),type:'narration',text:''}]);focus(0);
  }
  const target=importTarget(act,segment,project.production_settings?.scenorama?.scenes);
  const scene=importing&&sections[section]||target;
  const preview=React.useMemo(()=>scene?readScene(scene.text,project.characters):null,[scene?.text,project.characters]);
  const blank=!boxes.length&&!legacy.text.trim();
  const previewing=blank&&!expanded&&!!preview?.lines.length&&!preview.unknown.length;
  const display=previewing?preview.lines:lines.filter(b=>b.text.trim());
  const count=display.filter(b=>b.type==='narration').length;
  const stats=count+' '+L('narrCount','narration','narration')+' · '+(display.length-count)+' '+L('speechCount','dialogues','dialogue lines');
  const summary=(box,index,full=false)=><>
    <span className="flex min-w-0 gap-1 items-center">
      <span className="text-white/60 tabular-nums">{index+1}</span>
      <strong className={'truncate '+(box.type==='dialogue'?'text-teal-200':'text-sky-200')}>{role(box)}</strong>
    </span>
    <span className={full?"min-w-0 whitespace-pre-wrap break-words":"min-w-0 truncate"}>{box.text||L('blankLine','Bloc vide','Empty block')}</span>
  </>;
  const compact='grid w-full grid-cols-[7rem_minmax(0,1fr)] gap-2 text-left text-sm leading-5 py-1.5 px-1';
  function importScene(scene){
    const result=prepareSceneImport(scene,project.characters,segment,edits);
    if(result.reason==='choose'){
      show(true);
      return say(source.trim()
        ? L('chooseScene','Choisis la scène dans la liste du scénario.','Choose a scene from the script list.')
        : L('noScript','Aucun scénario enregistré pour cet acte.','No script saved for this act.'));
    }
    if(result.reason==='unknown')return say(L('unknownCue','Personnage à vérifier dans le scénario','Check this character in the script')+' · '+result.unknown.join(', '));
    if(result.reason==='empty')return say(L('noLines','Aucune narration ou réplique identifiée dans cette scène.','No narration or dialogue identified in this scene.'));
    if(result.reason==='duplicate')return say(L('alreadyImported','Scène déjà en place. Aucun doublon ajouté.','Scene already imported. No duplicates added.'));
    if(result.reason==='protected')return say(L('preserved','Le texte ou les prises existantes ne correspondent pas exactement. Rien n’a été modifié.','Existing text or takes do not match exactly. No changes made.'));
    write(result.lines);
    show(false);pick('');focus(0);expand(false);
    if(input.current){input.current.scrollTop=0;input.current.setSelectionRange(0,0);}
    say(L('readyToSave','Import terminé · À enregistrer','Imported · Save changes'));
  }
  function importText(){
    const el=script.current;
    const selected=el.value.slice(el.selectionStart,el.selectionEnd).trim();
    if(!selected&&section==='')return say(L('pick','Sélectionne un passage ou choisis une scène.','Select a passage or choose a scene.'));
    if(!selected)return importScene(sections[section]);
    const {lines:added,unknown}=scriptSelection(el.value,project.characters,el.selectionStart,el.selectionEnd);
    if(unknown.length)return say(L('checkCast','Personnage à vérifier','Check character')+' · '+unknown.join(', '));
    if(!added.length)return say(L('empty','Aucune réplique ou narration trouvée.','No dialogue or narration found.'));
    const current=lines.filter(b=>b.text.trim()||b.audio_url);
    if(current.some((_,i)=>added.every((b,j)=>current[i+j]?.text.trim()===b.text.trim())))
      return say(L('duplicate','Ce passage est déjà présent.','This passage already exists.'));
    if(current.length&&!window.confirm(L('append','Ajouter le passage après le texte existant ?','Append the passage after the existing text?')))return;
    write([...current,...added]);show(false);select(sceneRows([...current,...added])[current.length].start);
  }
  return <fieldset data-breakdown="" disabled={saving} className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs font-bold text-teal-200">{display.length?stats:L('title','Texte de la scène','Scene text')}</span>
      <button type="button" className={button+' bg-teal-300 text-black'} onClick={()=>importScene(scene)}>
        {L('importScene','Importer la scène','Import scene')}
      </button>
    </div>
    {message&&<p role="status" className="text-sm text-teal-200">{message}</p>}
    <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-white/75">
      <span>{previewing&&L('beforeImport','Aperçu · ','Preview · ')}{scene&&L('sceneNumber','Scène','Scene')+' '+scene.number}</span>
      {source&&<button type="button" className={button} onClick={()=>{show(!importing);say('')}}>{importing?L('close','Fermer','Close'):L('manualImport','Autre scène ou extrait','Other scene or excerpt')}</button>}
    </div>
    {importing&&<div className="space-y-2">
      {sections.length>0&&<select className={area} value={section} onChange={e=>pick(e.target.value)}>
        <option value="">{L('act','Acte complet','Full act')}</option>
        {sections.map((s,i)=><option key={i} value={i}>{s.text.split('\n')[0]}</option>)}
      </select>}
      <textarea ref={script} key={section} readOnly className={area} rows={7} aria-label={L('source','Scénario','Script')} value={sections[section]?.text??source}/>
      <button type="button" className={button} onClick={importText}>{L('insert','Importer la sélection ou la scène','Import selection or scene')}</button>
    </div>}

    {previewing?<div className="divide-y divide-white/15">
      {preview.lines.map((box,i)=><button type="button" key={i} className={compact} title={box.text} onClick={()=>inspect(previewRow===i?-1:i)}>{summary(box,i,previewRow===i)}</button>)}
      <button type="button" className={button} onClick={()=>select(0)}>{L('manualText','Écrire manuellement','Write manually')}</button>
    </div>:<div className="divide-y divide-white/15">
      {rows.map(row=>{
        const {box,index,start}=row;
        const selected=(expanded||!display.length)&&index===active.index;
        const label=role(box);
        const segments=parts.filter(p=>p.row===row);
        return <div key={box.id} className={selected?'border-l-2 border-teal-300 bg-white/5 px-2 pb-2':''}>
          <button type="button" className={compact+' hover:bg-white/10'} aria-expanded={selected}
            title={box.text} onClick={()=>selected?expand(false):select(start)}>
            {summary(box,index)}
          </button>
          {selected&&<div className="mt-2 space-y-2">
            <textarea id="scene-text" aria-label={label} ref={input} data-origin={start}
              rows={Math.max(2,Math.min(5,Math.ceil(box.text.length/40)+1))}
              className={area} value={box.text} onChange={edit}
              onSelect={e=>focus(start+e.currentTarget.selectionStart)}
              placeholder={L('scenePlaceholder','Importe la scène ou écris ici…','Import the scene or write here…')}/>
    <div className="flex flex-wrap gap-1">
      <button type="button" className={button+' bg-teal-300 text-black'} onClick={split}><Scissors className="mr-1 inline" size={14}/>{L('divide','Diviser','Split')}</button>
      <button type="button" className={button} onClick={()=>classify('narration')}>{narration}</button>
      <button type="button" className={button} onClick={()=>classify('dialogue')}>{speech}</button>
      <button type="button" className={button+' ml-auto'} aria-label={L('remove','Supprimer le bloc','Delete block')} onClick={remove}><Trash2 size={14}/></button>
    </div>

            {box.type==='dialogue'&&dialogue(box)}
            <p className="text-xs text-white/70">{L('lineHint','Sélectionne des mots pour changer leur rôle. Sans sélection, ajoute un bloc.','Select words to change their role. With no selection, add a block.')}</p>
          </div>}
          {selected&&segments.map(part=><div key={part.first} className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {segments.length>1&&<button type="button" className="w-full text-left text-teal-100" onClick={()=>select(part.start,part.end)}>{part.text}</button>}
            <button type="button" className={button} onClick={()=>{if(!choose(box,part.first,part.last))say(L('missing','Prépare une image de scène avant de cadrer ce passage.','Prepare a scene image before framing this passage.'))}}>
              {part.edit?L('assigned','Plan attribué · Modifier','Assigned shot · Edit'):L('choose','Choisir le plan','Choose shot')}
            </button>
            {part.merge&&<button type="button" className="text-white/75 underline" onClick={()=>cut(row,part.first,true)}>{L('merge','Fusionner avec le précédent','Merge with previous')}</button>}
          </div>)}
        </div>;
      })}
    </div>}
  </fieldset>;
}
