import { lineStyle } from './scenoramaScript.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { saveMontage, segmentEdits } from './scenoramaMontageModel.js';
import { assignLineShot, scriptRows, selectedWords, wordsOf } from './scenoramaLineShots.js';

const button = 'border border-white/25 px-3 py-2 text-sm font-bold hover:border-teal-300 disabled:opacity-50';
const tag = 'text-xs font-bold text-teal-200';
function readSelection(node) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  if (!node.contains(range.commonAncestorContainer)) return;
  const prefix = range.cloneRange();
  prefix.selectNodeContents(node);
  prefix.setEnd(range.startContainer, range.startOffset);
  return selectedWords(node.textContent, prefix.toString().length, prefix.toString().length + range.toString().length);
}

function ShotDialog({ row, scene, sources, master, edits, onApply, close, L, inMontage }) {
  const dialog = useRef(null);
  const [source, pick] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, fail] = useState(false);
  const words = wordsOf(row.line.text);
  const [[first,last], select] = useState(row.range || [0,words.length]);
  const partial = first > 0 || last < words.length;
  const linked = edits.filter(e => e.timing.line_id === row.line.id);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  async function apply() {
    if (saving || !source) return;
    setSaving(true);
    try {
      const result = assignLineShot({ edits, segment:row.segment, line:row.line, scene, source, master, first, last });
      await onApply(result);
    } catch {
      setSaving(false);
      fail(true);
    }
  }
  return createPortal(
    <dialog ref={dialog} aria-label={L('choose','Choisir un plan','Choose a shot')}
      onCancel={e=>{e.preventDefault(); if(!saving)close();}}
      className="m-auto max-h-[92dvh] w-[min(94vw,760px)] overflow-y-auto border border-white/25 bg-[#101518] p-4 text-white backdrop:bg-black/75">
      <fieldset disabled={saving} className="min-w-0 space-y-3">
        <h3 className="font-bold text-teal-200">{L('choose','Choisir un plan','Choose a shot')} · {scene.title}</h3>
        <p className="text-sm text-white/80">{L('mark','Sélectionne un passage ou garde le texte entier.','Select a passage or keep the whole line.')}</p>
        <p className="max-h-40 select-text overflow-y-auto whitespace-pre-wrap break-words text-base leading-6"
          onMouseUp={e=>{const range=readSelection(e.currentTarget); if(range)select(range);}}>
          {row.line.text.slice(0,words[first].start)}<mark className="bg-teal-900 text-white">{row.line.text.slice(words[first].start,words[last-1].end)}</mark>{row.line.text.slice(words[last-1].end)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {[true,false].map(start=><label key={String(start)} className="text-sm">
            {start?L('from','Du mot','From word'):L('to','Au mot','To word')}{' '}
            <select className="max-w-36 bg-[#20292d] p-2" value={start?first:last-1}
              onChange={e=>select(start?[+e.target.value,last]:[first,+e.target.value+1])}>
              {words.map(({word},i)=><option key={i} value={i} disabled={start?i>=last:i<first}>{i+1} · {word}</option>)}
            </select>
          </label>)}
          <button type="button" className={button} onClick={()=>select([0,words.length])}>{L('whole','Texte entier','Whole line')}</button>
        </div>
        {linked.length>0 && <p className="text-sm">{L('replace','Les coupes du passage sélectionné seront remplacées.','Cuts in the selected passage will be replaced.')}</p>}
        {!linked.length && partial && <p className="text-sm">{L('unassigned','Le reste du texte reste libre.','The remaining text stays unassigned.')}</p>}
        {['MASTER','PLATE'].map(kind=><div key={kind}>
          <h4 className={tag}>{kind==='MASTER'?L('wide','MASTER · Plan d’ensemble','MASTER · Establishing shot'):L('derived','PLATES · Plans dérivés','PLATES · Derived shots')}</h4>
          <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {sources.filter(s=>s.kind===kind).map(s=><button type="button" key={s.id}
              aria-pressed={source?.id===s.id} onClick={()=>pick(s)}
              className="min-w-0 border-2 border-white/10 p-1 text-left text-sm aria-pressed:border-teal-300 aria-pressed:bg-teal-950">
              <img src={s.image_url} alt="" className="aspect-video w-full object-cover" loading="lazy" />
              <span className="block break-words">{s.code} · {s.title}</span>
            </button>)}
          </div>
          {!sources.some(s=>s.kind===kind)&&<p className="text-sm text-white/70">{L('noPlates','Aucune PLATE enregistrée. Tu peux utiliser le MASTER directement.','No saved plates. You can use the master directly.')}</p>}
        </div>)}
        {error&&<p role="alert">{L('failed','Association non confirmée. Vérifie le montage.','Link not confirmed. Check the edit.')}</p>}
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-[#101518] py-2">
          <button type="button" className={button} onClick={close}>{L('cancel','Annuler','Cancel')}</button>
          <button type="button" className={button+' bg-[#23c7be] text-black'} disabled={!source} onClick={apply}>
            {inMontage?L('apply','Appliquer au montage','Apply to edit'):L('saveLink','Enregistrer dans le montage','Save to edit')}
          </button>
        </div>
      </fieldset>
    </dialog>,document.body);
}

export default function ScenoramaLineShots({ value, styles, act, scene, project, onSave, montage, L }) {
  const [selected, select] = useState(null);
  const [notice, say] = useState('');
  const lib = project.production_settings?.scenorama;
  const saved = montage?.direct ? scene : lib?.scenes.find(s=>s.id===scene?.id);
  const rows = useMemo(()=>scriptRows(value,act.segments.filter(s=>saved?.segment_ids.includes(s.id) &&
    (!montage || montage.sid===s.id))),[value, act, saved, montage?.sid]);
  const catalog = [
    ...(lib?.masters||[]).map((m,i)=>({...m,kind:'MASTER',code:'M'+(i+1)})),
    ...(lib?.plates||[]).map((p,i)=>({...p,kind:'PLATE',code:'P'+(i+1)})),
  ];
  const sources = catalog.filter(s=>s.image_url && (saved?.master_ids.includes(s.id)||saved?.plate_ids.includes(s.id)));
  const master = sources.find(s=>s.id===saved?.active_master_id) || sources.find(s=>s.kind==='MASTER');
  const editsFor = row => montage?.edits ?? segmentEdits(lib,row.segment.id);
  const linked = Boolean(master && rows.some(row=>row.line));
  const open = (row,range) => {say(''); if(montage?.direct) return montage.direct(row,range); select({...row,range});};
  async function apply({next,id}) {
    const sid = selected.segment.id;
    const updated = saveMontage(project,act.id,sid,next);
    if(montage) montage.apply(next,id);
    else {
      const result = (await onSave(updated,{silent:true}))?.production_settings?.scenorama;
      const stored = result && segmentEdits(result,sid);
      if(!stored || stored.length!==next.length || stored.some((e,i)=>e.id!==next[i].id ||
        e.source_id!==next[i].source_id || ['line_id','from','to','word','seconds'].some(k=>e.timing[k]!==next[i].timing[k])))
        throw Error('Unconfirmed edit');
    }
    select(null);
    say(montage?L('pending','Plan associé. Enregistre le montage.','Shot linked. Save the edit.'):L('linked','Montage enregistré.','Edit saved.'));
  }
  return <>
    <p className="mb-3 text-sm text-white/75">{linked ?
      L('click','Clique sur une réplique ou sélectionne un passage pour choisir un plan.','Click a line or select a passage to choose a shot.') :
      !master ? L('chooseImage','Choisis une image de scène pour commencer.','Choose a scene image to start.') :
      L('needLines','Aucune réplique ou narration associée à ce texte dans le segment.','No linked dialogue or narration for this text in the segment.')}</p>
    {notice && <p role="status" className={tag}>{notice}</p>}
    {rows.map((row,i)=>{
      if (!row.value.trim()) return <div key={i} className="h-3"/>;
      if (!row.line || !master) return <p key={i} className={'whitespace-pre-wrap break-words '+styles[lineStyle(row.value)]}>{row.value}</p>;
      const linkedShots = editsFor(row).filter(e=>e.timing.line_id===row.line.id);
      if(montage?.direct){
        const words=wordsOf(row.value);
        const ranges=[];
        let cursor=0;
        function add(first,last,shot){
          if(last<=first || !words[first])return;
          const text=row.value.slice(words[first].start,words[last-1].end);
          const label=shot?L('shot','Plan','Shot')+' '+(montage.edits.indexOf(shot)+1):L('free','Sans plan','No shot');
          ranges.push(<div key={first} className={'mb-3 border-l-2 pl-2 '+(shot?'border-teal-300 bg-teal-900/25':'border-white/30')}>
            <button type="button" className={tag+' text-left underline'} onClick={()=>open(row,[first,last])}>
              {label} · {shot?L('frame','Recadrer','Reframe'):L('create','Créer le plan','Create shot')}
            </button>
            <p className="cursor-text select-text whitespace-pre-wrap break-words" onClick={e=>{
              const partial=readSelection(e.currentTarget);
              open(row,partial?partial.map(n=>n+first):[first,last]);
            }}>{text}</p>
          </div>);
        }
        for(const shot of linkedShots){
          const start=Math.round(shot.timing.from*words.length),end=Math.round(shot.timing.to*words.length);
          add(cursor,start);add(start,end,shot);cursor=end;
        }
        add(cursor,words.length);
        return <React.Fragment key={row.line.id}>{ranges}</React.Fragment>;
      }
      return <div key={row.line.id} className={'mb-2 border-l-2 pl-2 hover:bg-teal-900/25 '+(montage?.lineId===row.line.id?'border-teal-300 bg-teal-900/50':'border-teal-400/50')}>
        <p className="cursor-text select-text whitespace-pre-wrap break-words" onClick={e=>open(row,readSelection(e.currentTarget))}>{row.value}</p>
        <button type="button" className={tag+' block py-1 text-left underline'} onClick={e=>open(row,readSelection(e.currentTarget.previousElementSibling))}>
          {linkedShots.length ? linkedShots.map(e=>catalog.find(s=>s.id===e.source_id)?.code).join(' → ')+' · '+L('change','Modifier','Change') :
            L('choose','Choisir un plan','Choose a shot')}
        </button>
      </div>;
    })}
    {selected && master && <ShotDialog row={selected} scene={saved} sources={sources} master={master}
      edits={editsFor(selected)} onApply={apply} close={()=>select(null)} L={L} inMontage={!!montage}/>}
  </>;
}
