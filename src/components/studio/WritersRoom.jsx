import {TextReceipt} from '@/components/MimActions';
import React,{useState,useEffect,useRef} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Plus,Save,RefreshCw,BookOpen,History,Copy} from 'lucide-react';
import {supabase} from '@/api/supabaseClient';
import {getPlatformLanguage} from '@/lib/translationDictionary';
import {readCreativeWorkspace,writeCreativeWorkspace} from '@/lib/creativeWorkspaceState';
import {writerNotes,writerNoteStatuses,addWriterNote,editWriterNote} from '@/lib/writerNotes';

const formats={short_story:['Short story','Nouvelle'],novel:['Novel','Roman'],screenplay:['Screenplay','Scénario']};
const kinds={chapter:['Chapter','Chapitre'],scene:['Scene','Scène'],character:['Character','Personnage'],world:['World','Univers'],timeline:['Timeline','Chronologie'],research:['Research','Recherche'],note:['Notes','Notes']};
const control='w-full rounded-md border border-white/15 bg-black/25 p-2.5 text-white';
const button='inline-flex items-center gap-2 rounded-md border border-white/15 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-40';
const manuscriptFields=['title','format','language','synopsis','status'];
const sectionFields=['title','kind','position','content','author_notes','elio_notes','proposal','status'];
const freshManuscript=()=>({title:'',format:'short_story',language:getPlatformLanguage()==='fr'?'fr':'en',synopsis:'',status:'active'});
const freshSection=(format,position)=>({title:'',kind:format==='screenplay'?'scene':'chapter',position,content:'',author_notes:'',elio_notes:'',proposal:'',status:'active'});
const subset=(row,keys)=>Object.fromEntries(keys.map(k=>[k,row[k]]));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const checked=({data,error})=>{if(error)throw error;return data;};
function WriterLiteraryPage({content,title,language}){
 const paragraphs=(content||'').trim().split(/\r?\n\s*\r?\n/).filter(Boolean);
 return <article lang={language} className="writer-literary-page rounded-md bg-[#f7f3e8] text-[#292622]" tabIndex={0}>
  <div className="writer-literary-inner"><h2>{title}</h2>
   {paragraphs.map((p,i)=>/^\s*(?:\*\s*){3,}$/.test(p)?<div className="writer-scene-break" key={i} aria-hidden="true">❦</div>:<p key={i} className={/^\s*\*?—/.test(p)?'writer-dialogue':''}>{p.split(/(\*[^*\r\n]+\*)/g).map((part,j)=>/^\*[^*\r\n]+\*$/.test(part)?<em key={j}>{part.slice(1,-1)}</em>:part)}</p>)}
  </div>
 </article>;
}
function writerBibleSections(content){
 const headings=[...content.matchAll(/^(?:#{1,6}[ \t]+.+|(?=[^\r\n]*\p{Lu})(?![^\r\n]*\p{Ll})[^\r\n]{2,120})[ \t]*$/gmu)];
 return headings.map((heading,index)=>{
  const headerEnd=heading.index+heading[0].length,next=headings[index+1]?.index??content.length;
  const raw=content.slice(headerEnd,next),first=raw.search(/\S/u),empty=first<0;
  return {index,title:heading[0].replace(/^#{1,6}\s+/,'').trim(),start:empty?headerEnd:headerEnd+first,end:empty?headerEnd:next-raw.match(/\s*$/u)[0].length,empty};
 }).filter((section,index)=>!(index===0&&section.empty&&/\bbible\b/i.test(section.title)));
}
function WriterBible({content,onChange,l,disabled,language}){
 const [selection,setSelection]=useState(0),[full,setFull]=useState(false);
 const rubrics=writerBibleSections(content||'');
 const current=rubrics.find(r=>r.index===selection)||rubrics[0];
 const rawEditor=<textarea aria-label={l('bible_full','Full bible','Bible intégrale')} spellCheck lang={language} className={control+' writer-bible-input'} maxLength={100000} value={content} disabled={disabled} onChange={e=>onChange(e.target.value)}/>;
 return <div className="writer-bible-panel space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold">{l('bible_sections','Bible sections','Rubriques de la bible')} · {rubrics.length}</h4><button type="button" className={button} onClick={()=>setFull(v=>!v)} disabled={!rubrics.length}>{full?l('bible_sections','Bible sections','Rubriques de la bible'):l('bible_full','Full bible','Bible intégrale')}</button></div>
  {full||!current?rawEditor:<div className="writer-bible-grid">
   <nav className="writer-bible-nav" aria-label={l('bible_sections','Bible sections','Rubriques de la bible')}>
    {rubrics.map(r=><button key={r.index} type="button" aria-pressed={current.index===r.index} className={'writer-bible-tab '+(current.index===r.index?'writer-bible-tab-active':'')} onClick={()=>setSelection(r.index)}>{r.title}</button>)}
   </nav>
   <section className="writer-bible-detail"><h5>{current.title}</h5>
    <textarea key={current.index} aria-label={current.title} spellCheck lang={language} className={control+' writer-bible-input'} value={content.slice(current.start,current.end)} maxLength={Math.max(0,100000-content.length+current.end-current.start-(current.empty?1:0))} disabled={disabled} onChange={e=>onChange(content.slice(0,current.start)+(current.empty&&e.target.value?'\n':'')+e.target.value+content.slice(current.end))}/>
    <div className="flex justify-between gap-2"><button type="button" className={button} disabled={rubrics.indexOf(current)===0} onClick={()=>setSelection(rubrics[rubrics.indexOf(current)-1].index)}>← {l('previous','Previous','Précédent')}</button><button type="button" className={button} disabled={rubrics.indexOf(current)===rubrics.length-1} onClick={()=>setSelection(rubrics[rubrics.indexOf(current)+1].index)}>{l('next','Next','Suivant')} →</button></div>
   </section>
  </div>}
  <p className="text-xs text-white/50">{l('bible_save_hint','Edit one section or the full text. Save to retain your changes and history.','Modifie une rubrique ou le texte intégral. Enregistre pour conserver tes modifications et l’historique.')}</p>
 </div>;
}
function WriterNoteCard({note,l,disabled,change}){
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState(note.content);
 const labels={discussion:l('note_discussion','To discuss','À discuter'),validated:l('note_validated','Validated','Validée'),integrated:l('note_integrated','Integrated','Intégrée'),archived:l('archive','Archived','Archivée')};
 return <div className="border border-white/10 rounded-md p-2 space-y-2">
  <div className="text-xs text-white/50">{note.created_at?new Date(note.created_at).toLocaleString(getPlatformLanguage()):l('note_date_unknown','Original date unknown','Date originale inconnue')}</div>
  {editing?<><textarea className={control+' resize-y text-xs'} rows={4} value={draft} maxLength={20000} disabled={disabled} onChange={e=>setDraft(e.target.value)}/><div className="flex flex-wrap gap-1"><button type="button" className={button} disabled={disabled||!draft.trim()} onClick={()=>{if(change({content:draft}))setEditing(false);}}>{l('save','Save','Enregistrer')}</button><button type="button" className={button} onClick={()=>setEditing(false)}>{l('cancel','Cancel','Annuler')}</button></div></>:<><p className="whitespace-pre-wrap break-words text-xs text-white/90">{note.content}</p><button type="button" className={button} disabled={disabled} onClick={()=>{setDraft(note.content);setEditing(true);}}>{l('note_edit','Edit note','Modifier la note')}</button></>}
  <select aria-label={l('status','Status','État')} className={control+' text-xs'} value={note.status} disabled={disabled} onChange={e=>change({status:e.target.value})}>{writerNoteStatuses.map(status=><option key={status} value={status}>{labels[status]}</option>)}</select>
 </div>;
}
function WriterNotePanel({label,raw,l,disabled,onChange}){
 const [input,setInput]=useState(''),[showArchived,setShowArchived]=useState(false),[error,setError]=useState(false);
 const notes=writerNotes(raw);
 const apply=fn=>{try{onChange(fn());setError(false);return true;}catch{setError(true);return false;}};
 return <div className="space-y-2">
  <h5 className="text-xs text-white/75">{label} · {notes.filter(n=>n.status!=='archived').length}</h5>
  <label className="flex gap-2 items-center text-xs text-white/60"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/>{l('show_archived','Show archived','Afficher les archives')}</label>
  {notes.filter(n=>showArchived||n.status!=='archived').map(note=><WriterNoteCard key={note.id} note={note} l={l} disabled={disabled} change={changes=>apply(()=>editWriterNote(raw,note.id,changes,new Date().toISOString()))}/>)}
  <textarea className={control+' resize-y text-xs'} rows={3} maxLength={20000} placeholder={l('note_new','New note…','Nouvelle note…')} value={input} disabled={disabled} onChange={e=>setInput(e.target.value)}/>
  <button type="button" className={button+' w-full'} disabled={disabled||!input.trim()} onClick={()=>{if(apply(()=>addWriterNote(raw,{id:crypto.randomUUID(),content:input,now:new Date().toISOString()})))setInput('');}}><Plus size={14}/>{l('note_add','Add note','Ajouter une note')}</button>
  {error&&<p role="alert" className="text-xs text-red-300">{l('note_error','Note could not be saved. The note field may be full.','Impossible d’enregistrer cette note. Le champ de notes est peut-être plein.')}</p>}
 </div>;
}
export default function WritersRoom({user,t,active}){
 const qc=useQueryClient(),prefix=['creative-writer',user.id];
 const [m,setM]=useState(null),[mOriginal,setMOriginal]=useState(null),[s,setS]=useState(null),[sOriginal,setSOriginal]=useState(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failed,setFailed]=useState(false),[archived,setArchived]=useState(false),[version,setVersion]=useState(null),[historyPage,setHistoryPage]=useState(0);
 const [editingProse,setEditingProse]=useState(false);
 const lock=useRef(false),restoreAttempted=useRef(false);
 const rememberSelection=(manuscript,section)=>writeCreativeWorkspace(user.id,'writer-selection',{manuscript,section});
 const md=!same(m,mOriginal),sd=!same(s,sOriginal),dirty=md||sd;
 const l=(key,en,fr)=>t('writer_'+key,en,fr);
 const formatLabel=k=>l(k,...formats[k]),kindLabel=k=>l(k,...kinds[k]);
 const statusLabel=k=>k==='archived'?l('archive','Archived','Archivé'):l('active','Active','Actif');
 const query=useQuery({queryKey:[...prefix,'manuscripts',archived],enabled:active,queryFn:async()=>{let q=supabase.from('creative_manuscript').select('*').eq('created_by_id',user.id);if(!archived)q=q.eq('status','active');return checked(await q.order('updated_date',{ascending:false}).order('id'))||[];},retry:false});
 const sections=useQuery({queryKey:[...prefix,'sections',m?.id,archived],enabled:active&&!!m?.id,refetchInterval:5000,refetchOnWindowFocus:'always',refetchOnMount:'always',queryFn:async()=>{let q=supabase.from('creative_manuscript_section').select('id,manuscript_id,title,kind,position,status,updated_date').eq('created_by_id',user.id).eq('manuscript_id',m.id);if(!archived)q=q.eq('status','active');return checked(await q.order('position').order('id'))||[];},retry:false});
 const history=useQuery({queryKey:[...prefix,'history',s?.id,historyPage],enabled:active&&!!s?.id,queryFn:async()=>checked(await supabase.from('creative_manuscript_version').select('id,section_id,saved_at,revision,snapshot').eq('created_by_id',user.id).eq('section_id',s.id).order('saved_at',{ascending:false}).order('id').range(historyPage*10,historyPage*10+9))||[],retry:false});
 const errorText=l('error','Unable to complete this operation.','Impossible de terminer cette opération.');
 const conflictText=l('conflict','Changed elsewhere. Your draft is retained; copy it before reloading.','Modifié ailleurs. Ton brouillon est conservé ; copie-le avant d’actualiser.');
 const discard=()=>!dirty||window.confirm(l('discard','Discard unsaved changes?','Abandonner les modifications non enregistrées ?'));
 const clearNotice=()=>{setNotice('');setFailed(false);};
 const chooseM=row=>{if(lock.current||!discard())return;if(row?.id)rememberSelection(row.id,null);clearNotice();setM(row?structuredClone(row):freshManuscript());setMOriginal(row?structuredClone(row):null);setS(null);setSOriginal(null);setVersion(null);setHistoryPage(0);};
 const chooseS=async row=>{
  if(lock.current||md||(sd&&!window.confirm(l('discard','Discard unsaved changes?','Abandonner les modifications non enregistrées ?'))))return;
  clearNotice();setVersion(null);setHistoryPage(0);
  if(!row){rememberSelection(m.id,null);setS(freshSection(m.format,Math.min(1000000,Math.max(0,...(sections.data||[]).map(v=>v.position))+1)));setSOriginal(null);return;}
  lock.current=true;setBusy(true);
  try{const result=checked(await supabase.from('creative_manuscript_section').select('*').eq('created_by_id',user.id).eq('manuscript_id',m.id).eq('id',row.id).single());setS(result);setSOriginal(structuredClone(result));rememberSelection(m.id,result.id);}
  catch{setFailed(true);setNotice(errorText);}finally{lock.current=false;setBusy(false);}
 };
 useEffect(()=>{
  if(!active||restoreAttempted.current)return;
  restoreAttempted.current=true;
  const selection=readCreativeWorkspace(user.id,'writer-selection');
  if(!selection?.manuscript)return;
  lock.current=true;setBusy(true);
  (async()=>{
   try{
    const mr=checked(await supabase.from('creative_manuscript').select('*').eq('created_by_id',user.id).eq('id',selection.manuscript).maybeSingle());
    if(!mr)return;
    if(mr.status==='archived')setArchived(true);
    setM(mr);setMOriginal(structuredClone(mr));
    if(selection.section){
     const sr=checked(await supabase.from('creative_manuscript_section').select('*').eq('created_by_id',user.id).eq('manuscript_id',mr.id).eq('id',selection.section).maybeSingle());
     if(sr){if(sr.status==='archived')setArchived(true);setS(sr);setSOriginal(structuredClone(sr));}
    }
   }catch{setFailed(true);setNotice(errorText);}finally{lock.current=false;setBusy(false);}
  })();
 },[active,user.id,errorText]);
 const patchM=(k,v)=>setM(old=>({...old,[k]:v})),patchS=(k,v)=>setS(old=>({...old,[k]:v}));
 useEffect(()=>{if(!dirty)return;const fn=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',fn);return()=>window.removeEventListener('beforeunload',fn);},[dirty]);
 const save=async(isSection)=>{
  const draft=isSection?s:m,original=isSection?sOriginal:mOriginal,fields=isSection?sectionFields:manuscriptFields;
  if(lock.current||!draft?.title.trim()||(isSection&&(!m?.id||md)))return;
  lock.current=true;setBusy(true);clearNotice();
  try{
   const payload=subset(draft,fields);payload.title=payload.title.trim();
   const q=supabase.from(isSection?'creative_manuscript_section':'creative_manuscript');
   const res=checked(await(draft.id?q.update(payload).eq('id',draft.id).eq('created_by_id',user.id).eq('updated_date',original.updated_date).select('*').maybeSingle():q.insert({...payload,created_by_id:user.id,...(isSection?{manuscript_id:m.id}:{})}).select('*').single()));
   if(!res){setFailed(true);setNotice(conflictText);return;}
   if(isSection){setS(res);setSOriginal(structuredClone(res));setHistoryPage(0);setVersion(null);rememberSelection(m.id,res.id);}else{setM(res);setMOriginal(structuredClone(res));rememberSelection(res.id,s?.id||null);}
   setNotice(l('saved','Saved','Enregistré'));await qc.invalidateQueries({queryKey:prefix});
  }catch{setFailed(true);setNotice(errorText);}finally{lock.current=false;setBusy(false);}
 };
 const refresh=async()=>{if(lock.current||!discard())return;clearNotice();lock.current=true;setBusy(true);try{if(m?.id){const mr=checked(await supabase.from('creative_manuscript').select('*').eq('id',m.id).eq('created_by_id',user.id).single());setM(mr);setMOriginal(structuredClone(mr));if(s?.id){const sr=checked(await supabase.from('creative_manuscript_section').select('*').eq('id',s.id).eq('manuscript_id',m.id).eq('created_by_id',user.id).single());setS(sr);setSOriginal(structuredClone(sr));}else{setS(null);setSOriginal(null);}}else{setM(null);setMOriginal(null);setS(null);setSOriginal(null);}setVersion(null);setHistoryPage(0);await qc.invalidateQueries({queryKey:prefix});}catch{setFailed(true);setNotice(errorText);}finally{lock.current=false;setBusy(false);}};
 const copy=async value=>{try{await navigator.clipboard.writeText(value);setFailed(false);setNotice(l('copied','Copied','Copié'));}catch{setFailed(true);setNotice(errorText);}};
 const bible=!!s&&s.kind!=='chapter'&&s.kind!=='scene'&&(/\bbible\b/i.test(s.title)||/\bbible\b/i.test((s.content||'').split(/\r?\n/,1)[0]));
 const literary=!!s&&s.kind==='chapter'&&m?.format!=='screenplay';
 const readingProse=literary&&!!s.id&&!editingProse&&!!s.content?.trim();
 useEffect(()=>{setEditingProse(false);},[s?.id]);
 const wordCount=(s?.content||'').trim().split(/\s+/u).filter(Boolean).length;
 const textArea=(label,k,rows,max)=> <label className="block text-xs text-white/75">{label}<textarea className={control+' mt-1 resize-y'} rows={rows} maxLength={max} value={s?.[k]||''} onChange={e=>patchS(k,e.target.value)} disabled={busy}/></label>;
 return <div className="space-y-4 min-w-0 writer-workspace" style={{containerType:'inline-size'}}>
  <style>{`
   .writer-workspace .writer-layout {display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start;}
   .writer-workspace .writer-library,.writer-workspace .writer-inspector {min-width:0;}
   .writer-workspace .writer-outline-item {padding:6px 8px;line-height:1.25;}
   .writer-workspace .writer-outline-item span:last-child {font-size:13px;line-height:1.3;}
   .writer-workspace .writer-section-meta {display:grid;grid-template-columns:minmax(0,1fr);gap:8px;}
   .writer-workspace .writer-paper {display:block;width:100%;box-sizing:border-box;min-height:560px;height:calc(100dvh - 300px);max-height:none;font-size:14px;font-weight:400;line-height:1.4;padding:clamp(12px,2cqw,24px);letter-spacing:0;}
   .writer-workspace .writer-paper.font-mono {font-size:13px;line-height:1.4;}
   .writer-workspace .writer-literary-page {box-sizing:border-box;width:100%;min-height:440px;height:calc(100dvh - 300px);overflow-y:auto;overscroll-behavior:contain;padding:clamp(18px,4cqw,48px);font:400 16px/1.55 Georgia,'Times New Roman',serif;}
   .writer-workspace .writer-literary-inner {max-width:64ch;margin:0 auto;overflow-wrap:break-word;}
   .writer-workspace .writer-literary-inner h2 {font:normal 1.45em/1.3 Georgia,'Times New Roman',serif;text-align:center;margin:0 0 1.6em;}
   .writer-workspace .writer-literary-inner p {margin:0 0 .45em;white-space:pre-wrap;text-indent:1.15em;text-align:left;}
   .writer-workspace .writer-literary-inner p.writer-dialogue {text-indent:0;margin-bottom:.28em;}
   .writer-workspace .writer-literary-inner em {font-style:italic;}
   .writer-workspace .writer-scene-break {text-align:center;margin:1.15em 0;color:#786b56;}
   .writer-workspace .writer-bible-grid {display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start;}
   .writer-workspace .writer-bible-nav {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:4px;max-height:230px;overflow:auto;overscroll-behavior:contain;padding:3px;}
   .writer-workspace .writer-bible-tab {border:1px solid rgba(255,255,255,.12);border-radius:6px;padding:7px 9px;text-align:left;font-size:12px;line-height:1.35;color:rgba(255,255,255,.8);overflow-wrap:anywhere;}
   .writer-workspace .writer-bible-tab:hover,.writer-workspace .writer-bible-tab-active {background:rgba(20,184,166,.12);border-color:#2dd4bf;color:white;}
   .writer-workspace .writer-bible-detail {min-width:0;display:grid;gap:10px;border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:12px;}
   .writer-workspace .writer-bible-detail h5 {font-size:15px;font-weight:600;color:#99f6e4;line-height:1.4;}
   .writer-workspace .writer-bible-input {display:block;box-sizing:border-box;width:100%;min-height:300px;height:clamp(300px,48dvh,620px);resize:vertical;font:400 14px/1.6 system-ui,sans-serif;}
   @container (min-width:1050px) {
    .writer-workspace .writer-bible-grid {grid-template-columns:minmax(130px,170px) minmax(0,1fr);}
    .writer-workspace .writer-bible-nav {grid-template-columns:minmax(0,1fr);max-height:clamp(300px,58dvh,700px);}
   }
   @container (min-width:480px) {
    .writer-workspace .writer-section-meta {grid-template-columns:minmax(0,1fr) minmax(100px,130px) 76px;}
   }
   @container (min-width:680px) {
    .writer-workspace .writer-layout {grid-template-columns:190px minmax(0,1fr);}
    .writer-workspace .writer-library {max-height:max(320px,calc(100dvh - 220px));overflow-y:auto;overscroll-behavior:contain;padding-right:4px;}
    .writer-workspace .writer-inspector {grid-column:2;}
   }
   @container (min-width:1050px) {
    .writer-workspace .writer-layout {grid-template-columns:200px minmax(0,1fr) 250px;}
    .writer-workspace .writer-inspector {grid-column:auto;max-height:max(320px,calc(100dvh - 220px));overflow-y:auto;overscroll-behavior:contain;padding-right:4px;}
   }
   @container (min-width:1450px) {
    .writer-workspace .writer-layout {grid-template-columns:220px minmax(0,1fr) 280px;}
   }
  `}</style>
  <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-xl font-bold">{l('','Writer’s Room','Atelier d’écriture')}</h3><p className="text-xs text-white/60 mt-1">{l('desc','Private writing workspace — manuscripts, scripts and narrative continuity.','Espace privé d’écriture — manuscrits, scénarios et continuité narrative.')}</p><p className="text-xs text-white/50 mt-1">{l('private','Private drafts. Writing and annotations are free; nothing is generated or published automatically.','Brouillons privés. L’écriture et les annotations sont gratuites ; aucune génération ni publication automatique.')}</p></div><button className={button} disabled={busy} onClick={refresh}><RefreshCw size={16}/>{l('refresh','Refresh','Actualiser')}</button></div>
  {notice&&<p role={failed?'alert':'status'} className={failed?'text-red-300 text-sm':'text-teal-300 text-sm'}>{notice}</p>}
  <div className="writer-layout">
   <aside className="writer-library space-y-2">
    <button className={button+' w-full bg-teal-700/60 justify-center text-xs'} onClick={()=>chooseM(null)} disabled={busy}><Plus size={16}/>{l('new','New manuscript','Nouveau manuscrit')}</button>
    <label className="flex items-center gap-2 text-xs text-white/70"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/>{l('show_archived','Show archived','Afficher les archives')}</label>
    <h4 className="text-xs uppercase tracking-wider text-white/60">{l('library','Manuscripts','Manuscrits')}</h4>
    {query.isLoading&&active&&<p className="text-xs">{l('loading','Loading…','Chargement…')}</p>}{query.isError&&<p role="alert" className="text-red-300 text-xs">{errorText}</p>}
    {(query.data||[]).map(row=><button key={row.id} type="button" disabled={busy} onClick={()=>chooseM(row)} className={'w-full text-left border rounded-md p-2 '+(m?.id===row.id?'border-teal-400 bg-teal-500/10':'border-white/10 hover:bg-white/5')}><span className="block text-sm font-medium break-words">{row.title}</span><span className="text-xs text-white/60">{formatLabel(row.format)} · {row.language.toUpperCase()}{row.status==='archived'?' · '+statusLabel(row.status):''}</span></button>)}
    {m?.id&&<><div className="border-t border-white/10 pt-3 flex justify-between items-center gap-2"><h4 className="text-xs uppercase tracking-wider text-white/60">{l('outline','Outline & narrative bible','Structure et bible narrative')}{sections.data&&` · ${sections.data.length}`}</h4><button className={button+' px-2'} title={l('add','Add section','Ajouter une section')} disabled={busy||md} onClick={()=>chooseS(null)}><Plus size={16}/></button></div>{sections.isError&&<p role="alert" className="text-xs text-red-300">{errorText}</p>}{(sections.data||[]).map(row=><button type="button" key={row.id} disabled={busy||md} onClick={()=>chooseS(row)} className={'writer-outline-item w-full text-left rounded-md p-2 border '+(s?.id===row.id?'border-teal-400 bg-teal-500/10':'border-white/10 hover:bg-white/5')}><span className="text-[10px] uppercase tracking-wide text-white/50">{row.position} · {kindLabel(row.kind)}</span><span className="block text-sm break-words">{row.title}</span></button>)}</>}
   </aside>
   <main className="min-w-0 space-y-4">
    {!m?<div className="border border-white/10 rounded-lg p-8 text-center text-white/60"><BookOpen className="mx-auto mb-3"/>{l('empty','Create or select a manuscript.','Crée ou sélectionne un manuscrit.')}</div>:<><details open={!m.id||undefined} className="border border-white/10 rounded-lg p-3"><summary className="cursor-pointer font-semibold">{m.title||l('metadata','Manuscript details','Fiche du manuscrit')}{md?' *':''}</summary><fieldset disabled={busy} className="mt-3 space-y-3"><label className="block text-xs">{l('title','Title','Titre')}<input className={control} maxLength={200} value={m.title} onChange={e=>patchM('title',e.target.value)}/></label><div className="grid grid-cols-3 gap-2"><label className="text-xs">{l('format','Format','Format')}<select className={control} value={m.format} onChange={e=>patchM('format',e.target.value)}>{Object.keys(formats).map(k=><option key={k} value={k}>{formatLabel(k)}</option>)}</select></label><label className="text-xs">{l('language','Language','Langue')}<select className={control} value={m.language} onChange={e=>patchM('language',e.target.value)}><option value="fr">{l('fr','French','Français')}</option><option value="en">{l('en','English','Anglais')}</option></select></label><label className="text-xs">{l('status','Status','État')}<select className={control} value={m.status} onChange={e=>patchM('status',e.target.value)}>{['active','archived'].map(k=><option key={k} value={k}>{statusLabel(k)}</option>)}</select></label></div><label className="block text-xs">{l('synopsis','Synopsis','Synopsis')}<textarea className={control} rows={3} maxLength={20000} value={m.synopsis} onChange={e=>patchM('synopsis',e.target.value)}/></label><button className={button+' bg-teal-700/60'} disabled={busy||!md||!m.title.trim()} onClick={()=>save(false)}><Save size={16}/>{l('save','Save','Enregistrer')}</button>{m.id&&!md&&<TextReceipt row={m}/>}</fieldset></details>
    {!s?<p className="p-5 border border-white/10 rounded-md text-sm text-white/60">{m.id?l('section_empty','Add or select a section.','Ajoute ou sélectionne une section.'):l('save_first','Save the manuscript before adding sections.','Enregistre le manuscrit avant d’ajouter des sections.')}</p>:<fieldset disabled={busy||md} className="min-w-0 space-y-3 border border-white/10 rounded-lg p-3"><div className="writer-section-meta"><label className="text-xs">{l('title','Title','Titre')}<input className={control} maxLength={200} value={s.title} onChange={e=>patchS('title',e.target.value)}/></label><label className="text-xs">{l('format','Format','Format')}<select className={control} value={s.kind} onChange={e=>patchS('kind',e.target.value)}>{Object.keys(kinds).map(k=><option key={k} value={k}>{kindLabel(k)}</option>)}</select></label><label className="text-xs">{l('position','Order','Ordre')}<input type="number" min={0} max={1000000} className={control} value={s.position} onChange={e=>patchS('position',Math.min(1000000,Math.max(0,Math.trunc(Number(e.target.value)||0))))}/></label></div><div className="flex flex-wrap justify-between items-center gap-2"><label className="text-xs">{bible?l('bible','Narrative bible','Bible narrative'):l('text','Manuscript text','Texte du manuscrit')} · {wordCount} {l('words','Words','Mots').toLowerCase()}</label><div className="flex flex-wrap gap-2">{literary&&s.id&&!!s.content?.trim()&&<button type="button" className={button} onClick={()=>setEditingProse(!editingProse)}><BookOpen size={14}/>{readingProse?l('edit_prose','Edit text','Modifier le texte'):l('read_prose','Reading mode','Mode lecture')}</button>}<button className={button} onClick={()=>copy(s.content)} title={l('copy','Copy text','Copier le texte')}><Copy size={14}/></button><button className={button+' bg-teal-700/60'} disabled={!sd||!s.title.trim()} onClick={()=>save(true)}><Save size={16}/>{l('save','Save','Enregistrer')}{sd?' *':''}</button>{s.id&&!sd&&<TextReceipt row={s} section/>}</div></div>{m.format==='screenplay'&&s.kind==='scene'&&<p className="text-xs text-white/60">{l('screenplay_hint','Use scene headings (INT./EXT.), action and character names above dialogue. Text is preserved as written.','Utilise les en-têtes de scène (INT./EXT.), les actions et les noms des personnages au-dessus des dialogues. Le texte est conservé tel quel.')}</p>}{bible?<WriterBible key={s.id||'new'} content={s.content||''} onChange={v=>patchS('content',v)} l={l} disabled={busy||md} language={m.language}/>:readingProse?<WriterLiteraryPage key={s.id} content={s.content} title={s.title} language={m.language}/>:<textarea aria-label={l('text','Manuscript text','Texte du manuscrit')} spellCheck lang={m.language} className={'writer-paper rounded-md bg-[#f7f3e8] text-[#292622] resize-y '+(m.format==='screenplay'&&s.kind==='scene'?'font-mono text-sm':'font-serif text-base')} maxLength={100000} value={s.content} onChange={e=>patchS('content',e.target.value)}/>}<label className="block text-xs">{l('status','Status','État')}<select className={control} value={s.status} onChange={e=>patchS('status',e.target.value)}>{['active','archived'].map(k=><option key={k} value={k}>{statusLabel(k)}</option>)}</select></label></fieldset>}</>}
   </main>
   <aside className="writer-inspector space-y-3 min-w-0"><section className="rounded-lg border border-white/10 p-3 space-y-3"><h4 className="font-semibold text-teal-300">Élio</h4><p className="text-xs text-white/60">{l('connector','Write together through the aistage one connector. Suggestions stay separate until accepted.','Écris avec Élio via le connecteur aistage one. Les propositions restent séparées jusqu’à leur acceptation.')}</p>{s&&<><WriterNotePanel key={(s.id||'new')+':author'} label={l('author_notes','Author notes','Notes de l’auteur')} raw={s.author_notes} l={l} disabled={busy||md} onChange={v=>patchS('author_notes',v)}/><WriterNotePanel key={(s.id||'new')+':elio'} label={l('elio_notes','Élio’s annotations','Annotations d’Élio')} raw={s.elio_notes} l={l} disabled={busy||md} onChange={v=>patchS('elio_notes',v)}/><p className="text-xs text-white/60">{l('note_save_hint','Save the section to keep note changes.','Enregistre la section pour conserver les modifications des notes.')}</p>{textArea(l('proposal','Proposed rewrite','Proposition de réécriture'),'proposal',6,100000)}<button className={button} disabled={busy||md||!s.proposal.trim()} onClick={()=>{if(window.confirm(l('apply','Apply proposal to draft','Appliquer la proposition au brouillon')))patchS('content',s.proposal);}}>{l('apply','Apply proposal to draft','Appliquer la proposition au brouillon')}</button><button className={button+' bg-teal-700/60 w-full'} disabled={busy||md||!sd||!s.title.trim()} onClick={()=>save(true)}><Save size={15}/>{l('save','Save','Enregistrer')}</button></>}</section>
   {s?.id&&<section className="rounded-lg border border-white/10 p-3 space-y-2"><h4 className="font-semibold flex items-center gap-2"><History size={16}/>{l('versions','Saved versions','Versions enregistrées')}</h4>{history.isError&&<p role="alert" className="text-xs text-red-300">{errorText}</p>}{!history.isLoading&&!history.isError&&!history.data?.length&&<p className="text-xs text-white/50">{l('history_empty','No saved versions.','Aucune version enregistrée.')}</p>}{(history.data||[]).map(v=><button className={button+' w-full text-left justify-between'} key={v.id} onClick={()=>setVersion(v)}><span className="text-xs">{new Date(v.saved_at).toLocaleString(getPlatformLanguage())}</span><History size={13}/></button>)}<div className="flex gap-2">{historyPage>0&&<button className={button} onClick={()=>{setHistoryPage(v=>v-1);setVersion(null);}}>←</button>}{history.data?.length===10&&<button className={button} onClick={()=>{setHistoryPage(v=>v+1);setVersion(null);}}>{l('more','Load more','Charger la suite')}</button>}</div>{version&&<div className="space-y-2"><p className="text-xs text-white/70">{l('compare','Compare with current draft','Comparer au brouillon actuel')}</p><pre className="whitespace-pre-wrap break-words max-h-48 overflow-y-auto bg-black/25 p-2 text-xs">{version.snapshot.content}</pre><p className="text-xs text-white/60">{l('current','Current draft','Brouillon actuel')}</p><pre className="whitespace-pre-wrap break-words max-h-48 overflow-y-auto bg-black/25 p-2 text-xs">{s.content}</pre><button className={button} disabled={busy||md} onClick={()=>{if(window.confirm(l('restore','Use this version in draft','Utiliser cette version dans le brouillon')))setS(old=>({...old,...subset(version.snapshot,sectionFields)}));}}>{l('restore','Use this version in draft','Utiliser cette version dans le brouillon')}</button></div>}</section>}</aside>
  </div>
 </div>;
}
