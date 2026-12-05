import React, { useState, useEffect, useRef } from 'react';
import WritersRoom from './WritersRoom';
import {readCreativeWorkspace,writeCreativeWorkspace} from '@/lib/creativeWorkspaceState';
import { useAiModelOptions } from '@/hooks/useAiModelOptions';
import { Send, Bot, Volume2, Square } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/api/supabaseClient';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { Plus, Save, RefreshCw, MessagesSquare, CalendarDays, BookOpen, Clapperboard, Lightbulb, LayoutDashboard, ChevronLeft, ChevronRight, Pencil, Eye, Heart, MessageCircle } from 'lucide-react';

const modes=['discussion','analysis','production','validation'];
const states=['proposed','approved','in_progress','done','verified','deferred'];
const owners=['creator','elio','both'];
const fields=['agenda','user_notes','elio_notes','summary'];
const fresh=()=>({title:'',mode:'discussion',agenda:'',user_notes:'',elio_notes:'',summary:'',decisions:[]});
const control='w-full rounded-md border border-white/15 bg-black/30 p-3 text-white';
export default function CreativeRoom({user}) {
  if(user?.role!=='admin') return null;
  return <DirectionWorkspace key={user.id} user={user}/>;
}
function Room({user}) {
  const tr=useStudioTranslation();
  const t=(key,en,fr)=>tr('creative_room.'+key,getPlatformLanguage()==='fr'?fr:en);
  const qc=useQueryClient();
  const queryKey=['creative-meetings',user.id];
  const [draft,setDraft]=useState(null);
  const [original,setOriginal]=useState(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [failed,setFailed]=useState(false);
  const {data:rows=[],isLoading,isError,refetch}=useQuery({queryKey,queryFn:async()=>{
    const {data,error}=await supabase.from('creative_meeting').select('*').eq('created_by_id',user.id).order('updated_date',{ascending:false});
    if(error)throw error;return data||[];
  },retry:false});
  const dirty=JSON.stringify(draft)!==JSON.stringify(original);
  const select=row=>{if(busy||(dirty&&!window.confirm(t('unsaved','Unsaved changes — discard?','Modifications non enregistrées — abandonner ?'))))return;setDraft(row?structuredClone(row):fresh());setOriginal(row?structuredClone(row):null);setNotice('');setFailed(false);};
  const patch=(key,value)=>setDraft(old=>({...old,[key]:value}));
  const editDecision=(id,key,value)=>setDraft(old=>({...old,decisions:old.decisions.map(d=>d.id===id?{...d,[key]:value}:d)}));
  const save=async()=>{
    if(!draft?.title.trim()||busy||draft.decisions.some(d=>!d.title.trim()))return;
    setBusy(true);setNotice('');setFailed(false);
    try{
      const payload=Object.fromEntries(['title','mode',...fields,'decisions'].map(k=>[k,draft[k]]));
      const q=supabase.from('creative_meeting');
      const result=await (draft.id?q.update(payload).eq('id',draft.id).eq('created_by_id',user.id).eq('updated_date',original.updated_date).select('*').maybeSingle():q.insert({...payload,created_by_id:user.id}).select('*').single());
      if(result.error)throw result.error;
      if(!result.data){setFailed(true);setNotice(t('conflict','Meeting changed elsewhere. Keep your notes and refresh.','La réunion a changé ailleurs. Conserve tes notes et actualise.'));return;}
      setDraft(result.data);setOriginal(structuredClone(result.data));setNotice(t('saved','Saved','Enregistré'));await qc.invalidateQueries({queryKey});
    }catch{setFailed(true);setNotice(t('error','Unable to complete this operation.','Impossible de terminer cette opération.'));}finally{setBusy(false);}
  };
  const labels={agenda:t('agenda','Agenda','Ordre du jour'),user_notes:t('user_notes','Your observations','Tes observations'),elio_notes:t('elio_notes',"Élio’s analysis and proposals","Analyses et propositions d’Élio"),summary:t('summary','Meeting summary','Compte rendu')};
  const modeLabels={discussion:t('discussion','Creative meeting','Réunion créative'),analysis:t('analysis','Analysis','Analyse'),production:t('production','Production','Production'),validation:t('validation','Validation','Validation')};
  const statusLabels={proposed:t('proposed','Proposed','Proposée'),approved:t('approved','Approved','Approuvée'),in_progress:t('in_progress','In progress','En cours'),done:t('done','Completed','Terminée'),verified:t('verified','Verified','Vérifiée'),deferred:t('deferred','Deferred','Reportée')};
  const ownerLabels={creator:t('creator','Creative director','Direction créative'),elio:'Élio',both:t('both','Together','Ensemble')};
  const button='inline-flex items-center gap-2 rounded-md border border-white/15 px-4 py-2 hover:bg-white/10 disabled:opacity-40';
  return <section className="min-h-screen bg-[#202328] text-white p-4 md:p-8 pb-24">
    <header className="mb-6 border-b border-white/10 pb-5"><p className="text-xs tracking-widest uppercase text-teal-300">{t('private','Private direction room','Espace privé de direction')}</p><h2 className="text-3xl font-bold flex items-center gap-3 mt-2"><MessagesSquare/>{t('title','Creative Room','Salle de création')}</h2><p className="text-white/65 mt-3 text-sm">{t('protocol','Discuss and analyse without changing projects. Execute only agreed decisions; validate verified results.','Discuter et analyser sans modifier les projets. Exécuter seulement les décisions approuvées et valider les résultats vérifiés.')}</p><p className="text-xs text-white/50 mt-2">{t('cost_notice','Meeting notes are free; AI replies use the displayed credit estimate.','Les notes de réunion sont gratuites ; les réponses IA utilisent les crédits selon l’estimation affichée.')}</p></header>
    <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
    <aside className="space-y-3"><div className="flex gap-2 flex-wrap"><button className={button} onClick={()=>select(null)} disabled={busy}><Plus size={16}/>{t('new','New meeting','Nouvelle réunion')}</button><button className={button} onClick={()=>refetch()} disabled={busy} aria-label={t('refresh','Refresh','Actualiser')}><RefreshCw size={16}/></button></div><h3 className="text-sm text-white/65">{t('history','Meeting history','Historique des réunions')}</h3>{isLoading&&<p>{t('loading','Loading…','Chargement…')}</p>}{isError&&<p role="alert">{t('error','Unable to complete this operation.','Impossible de terminer cette opération.')}</p>}{rows.map(row=><button key={row.id} className={'block w-full text-left p-3 border rounded-md '+(draft?.id===row.id?'border-teal-400 bg-teal-400/10':'border-white/10')} onClick={()=>select(row)} disabled={busy}><span className="block break-words">{row.title}</span><span className="text-xs text-white/50">{new Date(row.updated_date).toLocaleString(getPlatformLanguage())}</span></button>)}</aside>
    {!draft?<p className="text-white/60 p-6">{t('empty','Create a meeting to begin.','Crée une réunion pour commencer.')}</p>:<div className="space-y-5 min-w-0">{draft.id ? <MeetingDialogue key={draft.id} meeting={draft} t={t} onNote={text=>setDraft(old=>({...old,elio_notes:[old.elio_notes,text].filter(Boolean).join("\n\n").slice(0,20000)}))} /> : <p className="text-sm text-teal-300">{t("save_first","Save the meeting before starting the conversation.","Enregistre la réunion avant de commencer la conversation.")}</p>}<fieldset disabled={busy} className="space-y-5"><label className="block space-y-2"><span>{t('name','Meeting title','Titre de la réunion')}</span><input className={control} maxLength={200} value={draft.title} onChange={e=>patch('title',e.target.value)}/></label><label className="block space-y-2"><span>{t('mode','Working mode','Mode de travail')}</span><select className={control} value={draft.mode} onChange={e=>patch('mode',e.target.value)}>{modes.map(m=><option key={m} value={m}>{modeLabels[m]}</option>)}</select></label>
    <div className="grid md:grid-cols-2 gap-4">{fields.map(key=><label key={key} className="block space-y-2"><span>{labels[key]}</span><textarea className={control} rows={5} maxLength={20000} value={draft[key]} onChange={e=>patch(key,e.target.value)}/></label>)}</div>
    <div className="flex justify-between items-center flex-wrap gap-2"><h3 className="text-xl">{t('decisions','Decisions & actions','Décisions et actions')}</h3><button className={button} disabled={draft.decisions.length>=100} onClick={()=>patch('decisions',[...draft.decisions,{id:crypto.randomUUID(),title:'',owner:'both',status:'proposed',notes:''}])}><Plus size={16}/>{t('add','Add decision','Ajouter une décision')}</button></div>
    {draft.decisions.map(d=><article key={d.id} className="rounded-lg border border-white/10 p-4 space-y-3"><label className="block">{t('decision_title','Decision','Décision')}<input className={control} value={d.title} maxLength={500} onChange={e=>editDecision(d.id,'title',e.target.value)}/></label><div className="grid sm:grid-cols-2 gap-3"><label>{t('owner','Responsible','Responsable')}<select className={control} value={d.owner} onChange={e=>editDecision(d.id,'owner',e.target.value)}>{owners.map(o=><option key={o} value={o}>{ownerLabels[o]}</option>)}</select></label><label>{t('status','Status','État')}<select className={control} value={d.status} onChange={e=>editDecision(d.id,'status',e.target.value)}>{states.map(s=><option key={s} value={s}>{statusLabels[s]}</option>)}</select></label></div><label className="block">{t('notes','Notes / verification','Notes / vérification')}<textarea className={control} rows={2} maxLength={4000} value={d.notes} onChange={e=>editDecision(d.id,'notes',e.target.value)}/></label>{!original?.decisions?.some(x=>x.id===d.id)&&<button className={button} onClick={()=>patch('decisions',draft.decisions.filter(x=>x.id!==d.id))}>{t('remove','Remove unsaved decision','Retirer la décision non enregistrée')}</button>}</article>)}</fieldset>
    <div className="flex flex-wrap gap-3 items-center"><button className={button+' bg-teal-600'} onClick={save} disabled={busy||!dirty||!draft.title.trim()||draft.decisions.some(d=>!d.title.trim())}><Save size={16}/>{t('save','Save meeting','Enregistrer la réunion')}</button>{notice&&<p role={failed?'alert':'status'} className={failed?'text-red-300':'text-teal-300'}>{notice}</p>}</div></div>}</div></section>;
}

function MeetingDialogue({meeting,t,onNote}) {
  const qc=useQueryClient();
  const key=['creative-meeting-turns',meeting.id];
  const {data:turns=[],isLoading,isError,refetch}=useQuery({queryKey:key,queryFn:async()=>{
    const {data,error}=await supabase.from('creative_meeting_turn').select('id,prompt,reply,model_key,created_at').eq('meeting_id',meeting.id).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100);
    if(error)throw error;return (data||[]).reverse();
  },retry:false});
  const [input,setInput]=useState('');
  const [model,setModel]=useState('');
  const [sending,setSending]=useState(false);
  const [pending,setPending]=useState(null);
  const [error,setError]=useState('');
  const [speaking,setSpeaking]=useState(false);
  const lock=useRef(false);
  const alive=useRef(true);
  const last=useRef(null);
  const {options,loading}=useAiModelOptions({service:'studio-ai-assistant',kind:'text',input:{prompt:'Assistant Studio',max_tokens:4000,max_output_tokens:4000}});
  const available=options.filter(o=>o.credits!=null&&!o.unavailable_reason);
  useEffect(()=>{if(!available.some(o=>o.model_key===model))setModel(available[0]?.model_key||'');},[options,model]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;window.speechSynthesis?.cancel();};},[]);
  useEffect(()=>{last.current?.scrollIntoView({block:'nearest'});},[turns.length,pending,sending]);
  const persist=async turn=>{
    const {error:writeError}=await supabase.from('creative_meeting_turn').insert(turn);
    if(writeError){
      const {data:existing}=await supabase.from('creative_meeting_turn').select('id').eq('meeting_id',meeting.id).eq('id',turn.id).maybeSingle();
      if(!existing)throw writeError;
    }
    await qc.invalidateQueries({queryKey:key});
    if(alive.current)setPending(null);
  };
  const send=async()=>{
    const prompt=input.trim();
    if(!prompt||lock.current||pending||isError||isLoading||!available.some(o=>o.model_key===model))return;
    lock.current=true;setSending(true);setError('');
    let turn;
    try{
      const history=turns.slice(-8).flatMap(row=>[{role:'user',content:row.prompt},{role:'assistant',content:row.reply}]);
      const context={page:'My Studio',section:'Creative Room',detail:meeting.title,project_id:meeting.id,tool_key:'creative_room',assistant_mode:'hybrid',assistant_mode_guidance:'Your collaboration name is Élio. You are a critical, constructive creative partner. Be transparent that you are the studio AI, not the original ChatGPT session. Discuss alternatives, propose ideas and challenge assumptions. Do not claim access or actions not provided. Never execute project changes or approve decisions; offer proposals for the director to review. Reply in the language of the creator.',meeting:{title:meeting.title,mode:meeting.mode,agenda:meeting.agenda.slice(0,900),observations:meeting.user_notes.slice(0,900),analysis:meeting.elio_notes.slice(0,900),summary:meeting.summary.slice(0,900),decisions:meeting.decisions.slice(-10).map(d=>({title:d.title.slice(0,150),status:d.status,owner:d.owner}))}};
      const result=await supabase.functions.invoke('studio-ai-assistant',{body:{message:prompt,history,context,mode:'hybrid',model_key:model}});
      if(result.error||result.data?.ok===false||!result.data?.text)throw Error('assistant');
      turn={id:crypto.randomUUID(),meeting_id:meeting.id,prompt,reply:String(result.data.text),model_key:model};
      if(alive.current){setPending(turn);setInput('');}
      await persist(turn);
    }catch{
      if(alive.current)setError(turn?t('persist_error','The reply arrived but was not saved. Save it again without generating another reply.','La réponse est arrivée mais n’a pas été enregistrée. Enregistre-la sans générer une nouvelle réponse.'):t('chat_error','Unable to complete this request. Check the credit balance before trying again.','Impossible de terminer cette demande. Vérifie le solde de crédits avant de réessayer.'));
    }finally{lock.current=false;if(alive.current)setSending(false);}
  };
  const retrySave=async()=>{if(!pending||lock.current)return;lock.current=true;setSending(true);setError('');try{await persist(pending);}catch{setError(t('persist_error','Reply not saved.','Réponse non enregistrée.'));}finally{lock.current=false;if(alive.current)setSending(false);}};
  const speak=text=>{if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=getPlatformLanguage()==='fr'?'fr-CA':'en-US';u.onend=u.onerror=()=>{if(alive.current)setSpeaking(false);};setSpeaking(true);window.speechSynthesis.speak(u);};
  const selected=available.find(o=>o.model_key===model);
  const displayed=[...turns,...(pending&&!turns.some(x=>x.id===pending.id)?[pending]:[])];
  return <section className="rounded-xl border border-teal-500/30 bg-[#17191d] p-4 space-y-4">
    <header className="flex items-center gap-3"><div className="w-11 h-11 rounded-full bg-teal-500 text-black grid place-items-center"><Bot size={24}/></div><div><h3 className="text-lg">{t('dialogue','Meeting with Élio','Réunion avec Élio')}</h3><p className="text-xs text-teal-300">{t('partner','Creative partner · AI','Partenaire créatif · IA')}</p></div></header>
    <p className="text-xs text-white/60">{t('not_chatgpt','This is the studio AI partner; it does not automatically inherit your ChatGPT conversations.','Il s’agit du partenaire IA du Studio ; il ne récupère pas automatiquement tes conversations ChatGPT.')}</p>
    <div className="max-h-[500px] min-h-[120px] overflow-y-auto space-y-4" aria-live="polite">
      <p className="text-sm text-white/70">{t('chat_intro',"Let's discuss this meeting together. I can propose ideas, challenge assumptions and help refine decisions.","Discutons ensemble de cette réunion. Je peux proposer des idées, questionner nos choix et affiner nos décisions.")}</p>
      {isLoading&&<p>{t('loading','Loading…','Chargement…')}</p>}
      {isError&&<p role="alert">{t('history_error','Conversation history could not be loaded.','Impossible de charger l’historique des échanges.')} <button onClick={()=>refetch()}>{t('refresh','Refresh','Actualiser')}</button></p>}
      {displayed.map(turn=><div key={turn.id} className="space-y-2"><div className="ml-6 rounded-lg bg-white/10 p-3 whitespace-pre-wrap break-words">{turn.prompt}</div><div className="mr-6 rounded-lg border border-teal-500/30 bg-teal-500/5 p-3"><p className="text-xs text-teal-300 mb-2">Élio</p><div className="whitespace-pre-wrap break-words text-sm leading-relaxed">{turn.reply}</div><div className="flex flex-wrap gap-3 mt-3 text-xs text-teal-300">{window.speechSynthesis&&<button onClick={()=>speak(turn.reply)} className="inline-flex gap-1 items-center"><Volume2 size={14}/>{t('listen','Read aloud','Lire à voix haute')}</button>}<button onClick={()=>onNote(turn.reply)}>{t('copy_note','Add to Élio’s notes','Ajouter aux notes d’Élio')}</button></div></div></div>)}
      {sending&&<p className="text-teal-300 text-sm">{t('thinking','Élio is preparing a response…','Élio prépare sa réponse…')}</p>}<div ref={last}/>
    </div>
    {speaking&&<button onClick={()=>{window.speechSynthesis.cancel();setSpeaking(false);}} className="inline-flex gap-2 text-sm"><Square size={14}/>{t('stop','Stop reading','Arrêter la lecture')}</button>}
    <label className="block text-sm">{t('model','AI model','Modèle IA')}<select className={control} value={model} disabled={sending||loading} onChange={e=>setModel(e.target.value)}>{available.map(o=><option key={o.model_key} value={o.model_key}>{o.name} · {o.credits}</option>)}</select></label>
    {selected?<p className="text-xs text-white/70">{t('estimate','Estimated credits per reply','Crédits estimés par réponse')}: {selected.credits}</p>:<p className="text-xs text-white/70">{loading?t('loading','Loading…','Chargement…'):t('unavailable','No authorized priced model is available.','Aucun modèle autorisé et tarifé n’est disponible.')}</p>}
    <form className="space-y-2" onSubmit={e=>{e.preventDefault();void send();}}><textarea className={control} rows={3} maxLength={20000} value={input} disabled={sending||!!pending} onChange={e=>setInput(e.target.value)} placeholder={t('message','Share an idea or ask Élio…','Partage une idée ou parle à Élio…')} aria-label={t('message','Share an idea or ask Élio…','Partage une idée ou parle à Élio…')}/><button type="submit" disabled={sending||!!pending||isLoading||isError||!selected||!input.trim()} className="inline-flex gap-2 items-center bg-teal-500 text-black rounded-md px-4 py-2 disabled:opacity-40"><Send size={16}/>{t('send','Send','Envoyer')}</button></form>
    {error&&<p role="alert" className="text-red-300 text-sm">{error}</p>}{pending&&!sending&&<button className="text-teal-300 underline" onClick={retrySave}>{t('retry_save','Retry saving','Réessayer l’enregistrement')}</button>}
  </section>;
}

const boards=[
  {kind:'schedule',icon:CalendarDays,key:'schedule',en:'Schedule',fr:'Horaire',desc:'Daily tasks and responsibilities',descFr:'Tâches et responsabilités quotidiennes',descKey:'schedule_desc',statuses:['planned','active','blocked','done','archived']},
  {kind:'journal',icon:BookOpen,key:'journal',en:'Performance journal',fr:'Journal de rendement',desc:'Daily accomplishments, results and blockers',descFr:'Bilan quotidien, résultats et difficultés',descKey:'journal_desc',statuses:['done','archived']},
  {kind:'production',icon:Clapperboard,key:'production_board',en:'Production',fr:'Production',desc:'Track ongoing productions and publication dates',descFr:'Suivi des productions et dates de publication',descKey:'production_desc',statuses:['planned','active','blocked','done','published','archived']},
  {kind:'projects',icon:Lightbulb,key:'projects',en:'Projects',fr:'Projets',desc:'Ideas and future development',descFr:'Idées et développements à venir',descKey:'projects_desc',statuses:['idea','planned','active','blocked','done','archived']}
];
const statusNames={planned:['Planned','Planifié'],active:['In progress','En cours'],blocked:['Blocked','Bloqué'],done:['Completed','Terminé'],published:['Published','Publié'],idea:['Idea','Idée'],archived:['Archived','Archivé']};
const priorityNames={low:['Low','Faible'],normal:['Normal','Normale'],high:['High','Élevée'],urgent:['Urgent','Urgente']};
const dayKey=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const entryFields=['title','entry_date','entry_time','owner','priority','status','progress','details','blockers','project_name'];
const editorialNames={up_to_date:['Up to date','À jour'],review:['To review','À réviser'],reedit:['To re-edit','À rééditer'],translate:['To translate','À traduire'],dub:['To dub','À doubler'],complete:['To complete','À compléter'],withdraw:['To withdraw','À retirer'],unassessed:['To assess','À évaluer']};
const editorialOptions=Object.keys(editorialNames).filter(v=>v!=='unassessed');
const editorialColors={up_to_date:'border-green-400/30 text-green-300',review:'border-amber-400/30 text-amber-300',reedit:'border-amber-400/30 text-amber-300',translate:'border-blue-400/30 text-blue-300',dub:'border-blue-400/30 text-blue-300',complete:'border-white/25 text-white/75',withdraw:'border-red-400/30 text-red-300',unassessed:'border-white/15 text-white/60'};
const editorialValues=row=>Array.isArray(row?.editorial_needs)?row.editorial_needs.filter(v=>editorialOptions.includes(v)):[];
const entryButton='inline-flex items-center gap-2 rounded-md border border-white/15 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-40';
function DirectionWorkspace({user}){
  const tr=useStudioTranslation();
  const t=(key,en,fr)=>tr('creative_room.'+key,getPlatformLanguage()==='fr'?fr:en);
  const [tab,changeTab]=useState(()=>{
    const saved=readCreativeWorkspace(user.id,'tab','dashboard');
    return ['dashboard','writer','meetings',...boards.map(b=>b.kind)].includes(saved)?saved:'dashboard';
  });
  const setTab=next=>{changeTab(next);writeCreativeWorkspace(user.id,'tab',next);};
  const [selectedDay,setSelectedDay]=useState(dayKey());
  return <section className="min-h-screen bg-[#202328] text-white p-4 md:p-7 pb-24">
    <header className="mb-5"><p className="text-xs tracking-widest uppercase text-teal-300">{t('private','Private direction room','Espace privé de direction')}</p><h2 className="text-3xl font-bold mt-2 flex items-center gap-2"><MessagesSquare/>{t('title','Creative Room','Salle de création')}</h2><p className="text-sm text-white/65 mt-2">{t('entry_free','Planning and documentation do not consume credits.','La planification et la documentation ne consomment aucun crédit.')}</p></header>
    <nav className="grid grid-cols-2 xl:grid-cols-7 gap-2 mb-6" aria-label={t('title','Creative Room','Salle de création')}>
      {[{kind:'dashboard',icon:LayoutDashboard,key:'dashboard',en:'Dashboard',fr:'Tableau de bord'},...boards,{kind:'writer',icon:Pencil,key:'writer',en:"Writer's Room",fr:'Atelier d’écriture'},{kind:'meetings',icon:MessagesSquare,key:'meetings',en:'Meetings',fr:'Réunions'}].map(b=><button type="button" key={b.kind} aria-pressed={tab===b.kind} onClick={()=>setTab(b.kind)} className={'flex items-center gap-2 p-3 text-sm text-left rounded-lg border '+(tab===b.kind?'bg-teal-500/15 border-teal-400 text-teal-200':'border-white/10 hover:bg-white/5')}><b.icon size={19} className="shrink-0"/><span>{t(b.key,b.en,b.fr)}</span></button>)}
    </nav>
    <div hidden={tab!=='dashboard'}><DirectionDashboard user={user} t={t} open={setTab}/></div>
    <div hidden={tab!=='schedule'}><WeeklyDirection user={user} t={t} selectedDay={selectedDay} selectDay={setSelectedDay}/></div>
    {boards.map(b=><div key={b.kind} hidden={tab!==b.kind}><DirectionBoard board={b} user={user} t={t} selectedDay={b.kind==='schedule'?selectedDay:undefined} selectDay={b.kind==='schedule'?setSelectedDay:undefined}/></div>)}
    <div hidden={tab!=='writer'}><WritersRoom user={user} t={t} active={tab==='writer'}/></div>
    <div hidden={tab!=='meetings'}><Room user={user}/></div>
  </section>;
}
function DirectionBoard({board,user,t,selectedDay,selectDay}){
  const daily=['schedule','journal'].includes(board.kind);
  const [localDate,setLocalDate]=useState(daily?dayKey():'');
  const date=selectedDay===undefined?localDate:selectedDay;
  const setDate=selectDay||setLocalDate;
  const [archived,setArchived]=useState(false);
  const [search,setSearch]=useState('');
  const [editorialFilter,setEditorialFilter]=useState('');
  const [page,setPage]=useState(0);
  useEffect(()=>setPage(0),[date]);
  const [draft,setDraft]=useState(null);
  const [original,setOriginal]=useState(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [failed,setFailed]=useState(false);
  const lock=useRef(false);
  const qc=useQueryClient();
  const prefix=['creative-direction',user.id,board.kind];
  const key=[...prefix,date,archived,search,editorialFilter,page];
  const statusLabel=v=>t('entry_'+v,...statusNames[v]);
  const ownerLabel=v=>v==='elio'?'Élio':v==='creator'?t('creator','Creative director','Direction créative'):t('both','Together','Ensemble');
  const priorityLabel=v=>t('entry_'+v,...priorityNames[v]);
  const editorialLabel=v=>t('editorial_'+v,...editorialNames[v]);
  const {data,isLoading,isError,refetch}=useQuery({queryKey:key,queryFn:async()=>{
    let q=supabase.from(board.kind==='production'?'creative_direction_production_live':'creative_direction_entry').select('*',{count:'exact'}).eq('created_by_id',user.id).eq('kind',board.kind);
    if(date)q=q.eq('entry_date',date);
    if(!archived)q=q.neq('status','archived');
    if(search.trim())q=q.ilike('title','%'+search.trim().replace(/[%_]/g,'')+'%');
    if(board.kind==='production'&&editorialFilter)q=editorialFilter==='unassessed'?q.eq('editorial_needs','{}'):q.contains('editorial_needs',[editorialFilter]);
    const {data:rows,error,count}=await q.order('entry_date',{ascending:daily,nullsFirst:false}).order('entry_time',{ascending:true,nullsFirst:false}).order('updated_date',{ascending:false}).order('id').range(page*50,page*50+49);
    if(error)throw error;return {rows:rows||[],count:count||0};
  },retry:false});
  const rows=data?.rows||[];
  const currentSource=draft?.dossier_id?(rows.find(r=>r.id===draft.id)||draft):null;
  const publicationLabel=v=>v==='published'?statusLabel('published'):t('source_'+(['unpublished','draft','pending','review','rejected','archived'].includes(v)?v:'unknown'),({unpublished:'Unpublished',draft:'Draft',pending:'Pending',review:'In review',rejected:'Rejected',archived:'Archived'})[v]||'Unavailable',({unpublished:'Non publié',draft:'Brouillon',pending:'En attente',review:'En révision',rejected:'Refusé',archived:'Archivé'})[v]||'Indisponible');
  const langText=values=>Array.isArray(values)?values.filter(Boolean).map(v=>String(v).toUpperCase()).join(', ')||'—':String(values||'—').toUpperCase();
  const renderSource=row=>row?.dossier_id&&<div className="flex gap-3 items-start text-xs text-white/70">{(row.dossier_cover_image||row.dossier_cover_image_landscape)&&<img src={row.dossier_cover_image||row.dossier_cover_image_landscape} alt="" loading="lazy" className="w-12 h-16 object-cover rounded shrink-0"/>}<div className="space-y-1 min-w-0"><p>{t('source_publication','Publication status','État de publication')}: <span className={row.dossier_status==='published'?'text-green-300':'text-white/70'}>{publicationLabel(row.dossier_status)}</span></p><p>{t('source_original','Original language','Langue originale')}: {langText(row.dossier_original_language)} · {t('source_default','Default language','Langue par défaut')}: {langText(row.dossier_default_language)}</p><p>{t('source_audio','Audio','Audio')}: {langText(row.dossier_audio_languages)} · {t('source_subtitles','Subtitles','Sous-titres')}: {langText(row.dossier_subtitle_languages)}</p></div></div>;
  const metricIds=rows.map(row=>row.id).sort();
  const metrics=useQuery({queryKey:[...prefix,'metrics',metricIds],enabled:board.kind==='production'&&metricIds.length>0,queryFn:async()=>{const {data,error}=await supabase.rpc('creative_direction_dossier_metrics',{p_entry_ids:metricIds});if(error)throw error;return Object.fromEntries((data||[]).map(m=>[m.entry_id,m]));},retry:false,staleTime:30000});
  const renderMetrics=row=>{const m=metrics.data?.[row.id];return <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/75 tabular-nums" title={t('metrics_since','Views and likes tracked from December 5, 2026; comments use existing records.','Vues et J’aime comptabilisés à partir du 5 décembre 2026 ; commentaires issus des données existantes.')}>{[[Eye,'views','Views','Vues'],[Heart,'likes','Likes','J’aime'],[MessageCircle,'comments','Comments','Commentaires']].map(([Icon,key,en,fr])=><span key={key} className="inline-flex items-center gap-1" title={t('metrics_'+key,en,fr)}><Icon size={14} aria-hidden="true"/><span className="sr-only">{t('metrics_'+key,en,fr)}: </span>{m?.[key]??'—'}</span>)}{!m&&<span className="text-white/50">{metrics.isError?t('metrics_unavailable','Metrics unavailable','Statistiques indisponibles'):metrics.isLoading?t('metrics_loading','Loading metrics…','Chargement des statistiques…'):t('metrics_unlinked','No linked dossier','Aucun Dossier associé')}</span>}</div>;};
  const dirty=JSON.stringify(draft)!==JSON.stringify(original);
  const choose=row=>{
    if(lock.current||(dirty&&!window.confirm(t('entry_unsaved','Discard unsaved changes?','Abandonner les modifications non enregistrées ?'))))return;
    setNotice('');setFailed(false);
    setOriginal(row?structuredClone(row):null);
    setDraft(row?structuredClone(row):{title:'',entry_date:date||(daily?dayKey():''),entry_time:'',owner:'both',priority:'normal',status:board.kind==='projects'?'idea':board.kind==='journal'?'done':'planned',progress:board.kind==='journal'?100:0,details:'',blockers:'',project_name:'',...(board.kind==='production'?{editorial_needs:[],editorial_notes:''}:{})});
  };
  const patch=(k,v)=>setDraft(old=>({...old,[k]:v}));
  const toggleEditorial=v=>setDraft(old=>{const values=editorialValues(old);return {...old,editorial_needs:values.includes(v)?values.filter(x=>x!==v):v==='up_to_date'?[v]:[...values.filter(x=>x!=='up_to_date'),v]};});
  const cancel=()=>{if(!dirty||window.confirm(t('entry_unsaved','Discard unsaved changes?','Abandonner les modifications non enregistrées ?'))){setDraft(null);setOriginal(null);setNotice('');}};
  const save=async()=>{
    if(lock.current||!draft?.title.trim()||(daily&&!draft.entry_date))return;
    lock.current=true;setBusy(true);setNotice('');setFailed(false);
    try{
      const payload=Object.fromEntries(entryFields.map(k=>[k,draft[k]]));payload.title=payload.title.trim();payload.entry_date=payload.entry_date||null;payload.entry_time=board.kind==='schedule'?(payload.entry_time||null):null;
      if(board.kind==='production'){payload.editorial_needs=editorialValues(draft);payload.editorial_notes=draft.editorial_notes||'';if(draft.dossier_id)delete payload.title;}
      const q=supabase.from('creative_direction_entry');
      const result=await (draft.id?q.update(payload).eq('id',draft.id).eq('created_by_id',user.id).eq('kind',board.kind).eq('updated_date',original.updated_date).select('*').maybeSingle():q.insert({...payload,kind:board.kind,created_by_id:user.id}).select('*').single());
      if(result.error)throw result.error;
      if(!result.data){setFailed(true);setNotice(t('entry_conflict','Entry changed elsewhere. Your changes have been retained.','La fiche a changé ailleurs. Tes modifications sont conservées.'));return;}
      const saved=draft.dossier_id?{...draft,...result.data,title:currentSource?.title||draft.title}:result.data;
      setOriginal(structuredClone(saved));setDraft(saved);setNotice(t('saved','Saved','Enregistré'));await qc.invalidateQueries({queryKey:['creative-direction',user.id]});
    }catch{setFailed(true);setNotice(t('entry_error','Unable to save. Refresh if the entry was changed elsewhere.','Impossible d’enregistrer. Actualise si la fiche a été modifiée ailleurs.'));}finally{lock.current=false;setBusy(false);}
  };
  const dateLabel=board.kind==='production'?t('release_date','Planned publication','Publication prévue'):board.kind==='projects'?t('target_date','Target date','Date cible'):t('entry_date','Date','Date');
  const label=(k,en,fr)=>t('entry_'+k,en,fr);
  return <div className="space-y-4">
    <div className="flex flex-wrap justify-between items-start gap-3"><div><h3 className="text-2xl font-bold">{t(board.key,board.en,board.fr)}</h3><p className="text-white/60 text-sm mt-1">{t(board.descKey,board.desc,board.descFr)}</p></div><div className="flex gap-2"><button className={entryButton+' bg-teal-600'} disabled={busy} onClick={()=>choose(null)}><Plus size={16}/>{label('new','New entry','Nouvelle fiche')}</button><button className={entryButton} onClick={()=>{void refetch();if(board.kind==='production'&&metricIds.length)void metrics.refetch();}} aria-label={t('refresh','Refresh','Actualiser')}><RefreshCw size={16}/></button></div></div>
    <div className="flex items-end gap-3 flex-wrap border border-white/10 rounded-lg p-3"><label className="text-xs space-y-1">{dateLabel}<input type="date" className={control} value={date} onChange={e=>{setDate(e.target.value);setPage(0);}}/></label>{daily&&<button className={entryButton} onClick={()=>{setDate(dayKey());setPage(0);}}>{label('today','Today',"Aujourd'hui")}</button>}<button className={entryButton} onClick={()=>{setDate('');setPage(0);}}>{label('all','All dates','Toutes les dates')}</button><label className="text-xs flex-1 min-w-[160px] space-y-1">{label('search','Search titles','Rechercher par titre')}<input className={control} maxLength={200} value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></label><label className="text-sm flex gap-2 items-center pb-2"><input type="checkbox" checked={archived} onChange={e=>{setArchived(e.target.checked);setPage(0);}}/>{label('show_archived','Show archived','Afficher les archives')}</label>{board.kind==='production'&&<label className="text-xs space-y-1">{t('editorial_needs','Editorial needs','Besoins éditoriaux')}<select className={control} value={editorialFilter} onChange={e=>{setEditorialFilter(e.target.value);setPage(0);}}><option value="">{t('editorial_filter','All editorial needs','Tous les besoins éditoriaux')}</option>{['unassessed',...editorialOptions].map(v=><option key={v} value={v}>{editorialLabel(v)}</option>)}</select></label>}</div>
    <div className={'grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 '+(board.kind==='production'?'lg:items-start':'')}>
      <div className={'space-y-2 min-w-0 '+(board.kind==='production'?'lg:max-h-[max(280px,calc(100dvh-280px))] lg:overflow-y-auto lg:overscroll-contain lg:pr-2':'')}><p className="text-sm text-white/60">{label('count','Entries','Fiches')}: {data?.count??'—'}</p>{isLoading&&<p>{t('loading','Loading…','Chargement…')}</p>}{isError&&<p role="alert" className="text-red-300">{t('error','Unable to complete this operation.','Impossible de terminer cette opération.')}</p>}{!isLoading&&!isError&&!rows.length&&<p className="text-white/55 p-4">{label('empty','No entries yet.','Aucune fiche pour le moment.')}</p>}
      {rows.map(row=><button key={row.id} type="button" disabled={busy} onClick={()=>choose(row)} className={'w-full text-left p-3 border rounded-lg space-y-2 '+(draft?.id===row.id?'border-teal-400 bg-teal-400/10':'border-white/10 bg-black/10 hover:bg-white/5')}><div className="flex gap-3 items-start justify-between"><span className="font-semibold break-words min-w-0">{row.title}</span><span className={'text-xs shrink-0 '+(row.status==='blocked'?'text-red-300':['done','published'].includes(row.status)?'text-green-300':'text-teal-200')}>{row.dossier_id&&row.status!=='archived'?publicationLabel(row.dossier_status):statusLabel(row.status)}</span></div><div className="text-xs text-white/60 flex flex-wrap gap-x-3 gap-y-1">{row.entry_date&&<span>{row.entry_date}{row.entry_time?' · '+row.entry_time.slice(0,5):''}</span>}<span>{ownerLabel(row.owner)}</span>{board.kind!=='journal'&&<span>{priorityLabel(row.priority)}</span>}{row.project_name&&<span>{row.project_name}</span>}</div>{board.kind==='production'&&<div className="flex items-center gap-2"><div className="flex-1 h-1.5 rounded bg-white/10"><div className="h-full rounded bg-teal-400" style={{width:row.progress+'%'}}/></div><span className="text-xs">{row.progress}%</span></div>}{board.kind==='production'&&<><div className="flex flex-wrap gap-1.5">{(editorialValues(row).length?editorialValues(row):['unassessed']).map(v=><span key={v} className={'text-xs rounded-full px-2 py-0.5 border '+editorialColors[v]}>{editorialLabel(v)}</span>)}</div>{renderSource(row)}{renderMetrics(row)}{row.editorial_notes&&<p className="text-xs text-white/75 line-clamp-2 whitespace-pre-wrap">{row.editorial_notes}</p>}</>}{row.details&&<p className="text-xs text-white/60 line-clamp-2 whitespace-pre-wrap">{row.details}</p>}</button>)}
      <div className="flex gap-2">{page>0&&<button className={entryButton} onClick={()=>setPage(p=>p-1)}>←</button>}{(page+1)*50<(data?.count||0)&&<button className={entryButton} onClick={()=>setPage(p=>p+1)}>{label('load_more','Load more','Charger la suite')}</button>}</div></div>
      {draft&&<form className="border border-white/10 rounded-lg p-4 space-y-3 min-w-0" onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy} className="space-y-3">{board.kind==='production'&&draft.id&&<div className="rounded-md border border-white/10 p-3">{renderSource(currentSource)}{renderMetrics(draft)}{currentSource&&<p className="text-xs text-white/60 mt-2">{t('source_sync','Title, cover, publication status and languages are read from the original dossier.','Le titre, la couverture, le statut de publication et les langues proviennent du Dossier original.')}</p>}</div>}<label className="block text-sm">{currentSource?t('source_title','Title from the dossier','Titre du Dossier'):label('title','Title','Titre')}<input required className={control} readOnly={!!currentSource} value={currentSource?.title||draft.title} maxLength={200} onChange={e=>patch('title',e.target.value)}/></label><div className="grid grid-cols-2 gap-2"><label className="text-sm">{dateLabel}<input type="date" required={daily} className={control} value={draft.entry_date||''} onChange={e=>patch('entry_date',e.target.value)}/></label>{board.kind==='schedule'&&<label className="text-sm">{label('time','Time','Heure')}<input type="time" className={control} value={draft.entry_time?.slice(0,5)||''} onChange={e=>patch('entry_time',e.target.value)}/></label>}<label className="text-sm">{label('owner','Assigned to','Responsable')}<select className={control} value={draft.owner} onChange={e=>patch('owner',e.target.value)}>{owners.map(o=><option key={o} value={o}>{ownerLabel(o)}</option>)}</select></label><label className="text-sm">{currentSource?t('source_tracking','Tracking status','État du suivi'):t('status','Status','État')}<select className={control} value={draft.status} onChange={e=>patch('status',e.target.value)}>{board.statuses.map(v=><option key={v} value={v}>{statusLabel(v)}</option>)}</select></label>{board.kind!=='journal'&&<label className="text-sm">{label('priority','Priority','Priorité')}<select className={control} value={draft.priority} onChange={e=>patch('priority',e.target.value)}>{Object.keys(priorityNames).map(v=><option key={v} value={v}>{priorityLabel(v)}</option>)}</select></label>}{board.kind==='production'&&<label className="text-sm">{label('progress','Progress (%)','Progression (%)')}<input type="number" min="0" max="100" required className={control} value={draft.progress} onChange={e=>patch('progress',Number(e.target.value))}/></label>}</div><label className="block text-sm">{label('project','Related project','Projet associé')}<input className={control} maxLength={200} value={draft.project_name} onChange={e=>patch('project_name',e.target.value)}/></label>{board.kind==='production'&&<section className="rounded-lg border border-white/10 p-3 space-y-3"><h4 className="font-semibold text-sm">{t('editorial_needs','Editorial needs','Besoins éditoriaux')}</h4><p className="text-xs text-white/60">{t('editorial_hint','Select one or more needs. This does not change publication status.','Choisis un ou plusieurs besoins. Cela ne modifie pas le statut de publication.')}</p><div role="group" aria-label={t('editorial_needs','Editorial needs','Besoins éditoriaux')} className="flex flex-wrap gap-2">{editorialOptions.map(v=><button type="button" key={v} aria-pressed={editorialValues(draft).includes(v)} onClick={()=>toggleEditorial(v)} className={'rounded-full border px-3 py-1 text-xs '+(editorialValues(draft).includes(v)?editorialColors[v]+' bg-white/10 ring-1 ring-current':'border-white/15 text-white/60 hover:bg-white/5')}>{editorialLabel(v)}</button>)}<button type="button" aria-pressed={!editorialValues(draft).length} onClick={()=>patch('editorial_needs',[])} className={'rounded-full border px-3 py-1 text-xs '+(!editorialValues(draft).length?'border-teal-400 text-teal-200 bg-teal-500/10':'border-white/15 text-white/60 hover:bg-white/5')}>{editorialLabel('unassessed')}</button></div><label className="block text-sm">{t('editorial_notes','Editorial notes','Notes éditoriales')}<textarea className={control} rows={3} maxLength={20000} value={draft.editorial_notes||''} onChange={e=>patch('editorial_notes',e.target.value)}/></label></section>}<label className="block text-sm">{label('details','Details / results','Détails / résultats')}<textarea rows={5} className={control} maxLength={20000} value={draft.details} onChange={e=>patch('details',e.target.value)}/></label><label className="block text-sm">{label('blockers','Blockers / next steps','Difficultés / prochaines étapes')}<textarea rows={3} className={control} maxLength={20000} value={draft.blockers} onChange={e=>patch('blockers',e.target.value)}/></label></fieldset><div className="flex flex-wrap gap-2"><button type="submit" className={entryButton+' bg-teal-600'} disabled={busy||!dirty||!draft.title.trim()||(daily&&!draft.entry_date)}><Save size={16}/>{label('save','Save','Enregistrer')}</button><button type="button" className={entryButton} disabled={busy} onClick={cancel}>{label('cancel','Cancel','Annuler')}</button></div>{notice&&<p role={failed?'alert':'status'} className={failed?'text-red-300':'text-teal-300'}>{notice}</p>}</form>}
    </div>
  </div>;
}

const weekThemes=[
 ['Programming and development','Programmation et développement'],
 ['Artistic production','Production artistique'],
 ['Social and marketing','Social et marketing'],
 ['Assets Shop and publications','Assets Shop et publications'],
 ['Direction and strategy','Direction et stratégie'],
 ['Creative exploration','Créativité libre'],
 ['Free day','Journée libre']
];
const weekDays=[['Monday','Lundi'],['Tuesday','Mardi'],['Wednesday','Mercredi'],['Thursday','Jeudi'],['Friday','Vendredi'],['Saturday','Samedi'],['Sunday','Dimanche']];
const weekResponsibilities=[
 [['Platform stability','Stabilité de la plateforme'],['Fixes and improvements','Corrections et améliorations'],['Regression tests','Tests de non-régression'],['New features','Nouvelles fonctionnalités']],
 [['AI Pilots','AI Pilots'],['Series and episodes','Séries et épisodes'],['Characters and sets','Personnages et décors'],['Audiovisual productions','Productions audiovisuelles']],
 [['Social networks','Réseaux sociaux'],['Promotional campaigns','Campagnes promotionnelles'],['Community development','Développement de la communauté'],['Performance analysis','Analyse du rendement']],
 [['Catalog enrichment','Enrichissement du catalogue'],['FR/EN descriptions','Descriptions FR/EN'],['Quality control','Contrôle de qualité'],['New publications','Nouvelles publications']],
 [['Finances and revenue','Finances et revenus'],['Platform statistics','Statistiques de la plateforme'],['Weekly review','Bilan hebdomadaire'],['Plan next week','Planification de la prochaine semaine']],[],[]
];
const weekColors=['#60a5fa','#c084fc','#f472b6','#fbbf24','#34d399','#94a3b8','#94a3b8'];
function shiftDate(date,days){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
function mondayOf(date){const d=new Date(date+'T12:00:00Z');return shiftDate(date,-((d.getUTCDay()+6)%7));}
function defaultWeekday(i,t){return {weekday:i+1,theme:t('week_default_theme_'+(i+1),...weekThemes[i]),department:'',responsibilities:weekResponsibilities[i].map((v,j)=>({id:'default-'+(i+1)+'-'+(j+1),title:t('week_resp_'+(i+1)+'_'+(j+1),...v),owner:'both'}))};}
function useWeekdays(user,t){
 const query=useQuery({queryKey:['creative-direction',user.id,'weekdays'],queryFn:async()=>{const {data,error}=await supabase.from('creative_direction_weekday').select('*').eq('created_by_id',user.id);if(error)throw error;return data||[];},retry:false});
 return {...query,days:weekDays.map((_,i)=>query.data?.find(d=>d.weekday===i+1)||defaultWeekday(i,t))};
}
async function countDirection(user,kind,filter){
 let q=supabase.from('creative_direction_entry').select('id',{head:true,count:'exact'}).eq('created_by_id',user.id).eq('kind',kind);
 q=filter(q);const {count,error}=await q;if(error)throw error;return count||0;
}
function useWeekStats(user,start){
 return useQuery({queryKey:['creative-direction',user.id,'weekly-stats',start],queryFn:async()=>Promise.all(Array.from({length:7},async(_,i)=>{
  const date=shiftDate(start,i);
  const [total,done]=await Promise.all([countDirection(user,'schedule',q=>q.eq('entry_date',date).neq('status','archived')),countDirection(user,'schedule',q=>q.eq('entry_date',date).eq('status','done'))]);
  return {date,total,done};
 })),retry:false});
}
function DirectionDashboard({user,t,open}){
 const today=dayKey(),start=mondayOf(today);
 const themes=useWeekdays(user,t),stats=useWeekStats(user,start);
 const cards=[
  {key:'week_today',en:"Today's tasks",fr:'Tâches du jour',kind:'schedule',icon:CalendarDays,filter:q=>q.eq('entry_date',today).neq('status','archived')},
  {key:'week_overdue',en:'Overdue tasks',fr:'Tâches en retard',kind:'schedule',icon:CalendarDays,filter:q=>q.lt('entry_date',today).in('status',['planned','active','blocked'])},
  {key:'week_active_productions',en:'Active productions',fr:'Productions actives',kind:'production',icon:Clapperboard,filter:q=>q.in('status',['planned','active','blocked'])},
  {key:'week_future_projects',en:'Upcoming projects',fr:'Projets à venir',kind:'projects',icon:Lightbulb,filter:q=>q.in('status',['idea','planned','active','blocked'])}
 ];
 const counts=useQuery({queryKey:['creative-direction',user.id,'dashboard',today],queryFn:()=>Promise.all(cards.map(c=>countDirection(user,c.kind,c.filter))),retry:false});
 return <div className="space-y-5"><div className="flex justify-between items-center"><h3 className="text-2xl font-bold">{t('pulse','Aistage one at a glance','Le pouls d’aistage one')}</h3><button className={entryButton} onClick={()=>{counts.refetch();stats.refetch();themes.refetch();}} aria-label={t('refresh','Refresh','Actualiser')}><RefreshCw size={16}/></button></div>
 <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">{cards.map((c,i)=><button key={c.key} onClick={()=>open(c.kind)} className="text-left border border-white/10 bg-black/15 hover:bg-white/5 rounded-lg p-4 space-y-2"><c.icon size={20} className="text-teal-300"/><div className="text-3xl font-bold">{counts.data?.[i]??'—'}</div><p className="text-sm text-white/70">{t(c.key,c.en,c.fr)}</p></button>)}</div>
 {(counts.isError||stats.isError||themes.isError)&&<p role="alert" className="text-red-300">{t('error','Unable to complete this operation.','Impossible de terminer cette opération.')}</p>}
 <section className="border border-white/10 rounded-lg p-4 space-y-3"><h4 className="font-semibold">{t('week_coverage','Weekly coverage','Couverture hebdomadaire')} · {start}</h4><p className="text-xs text-white/50">{t('week_coverage_note','Coverage reflects scheduled and completed tasks, not an automatic assessment of business performance.','La couverture reflète les tâches planifiées et terminées, et non une évaluation automatique du rendement de l’entreprise.')}</p>
 {themes.days.map((d,i)=>{const n=stats.data?.[i];return <div key={i} className="grid grid-cols-[minmax(0,1fr)_100px_72px] items-center gap-3"><div className="min-w-0 text-sm"><span style={{color:weekColors[i]}}>{weekDays[i][getPlatformLanguage()==='fr'?1:0]}</span><span className="block text-white/70 break-words">{d.theme}</span></div><div className="h-2 bg-white/10 rounded overflow-hidden"><div className="h-full bg-teal-400" style={{width:(n?.total?100*n.done/n.total:0)+'%'}}/></div><span className="text-xs text-right">{n?n.done+' / '+n.total:'—'}</span></div>})}</section>
 </div>;
}
function WeeklyDirection({user,t,selectedDay,selectDay}){
 const [start,setStart]=useState(()=>mondayOf(dayKey()));
 const [editing,setEditing]=useState(null);
 const [original,setOriginal]=useState(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const [failed,setFailed]=useState(false);
 const qc=useQueryClient(),lock=useRef(false);
 const themes=useWeekdays(user,t),stats=useWeekStats(user,start);
 const dates=Array.from({length:7},(_,i)=>shiftDate(start,i));
 const scheduled=useQuery({queryKey:['creative-direction',user.id,'recurring-keys',start],queryFn:async()=>{
  const keys=[];
  for(let offset=0;;offset+=500){const {data,error}=await supabase.from('creative_direction_entry').select('entry_date,recurring_key').eq('created_by_id',user.id).eq('kind','schedule').gte('entry_date',start).lte('entry_date',shiftDate(start,6)).not('recurring_key','is',null).order('id').range(offset,offset+499);if(error)throw error;keys.push(...(data||[]));if((data||[]).length<500)break;}
  return keys;
 },retry:false});
 const changeWeek=next=>{if(lock.current)return;setStart(next);selectDay(next);};
 const edit=day=>{if(lock.current)return; if(editing&&!window.confirm(t('entry_unsaved','Discard unsaved changes?','Abandonner les modifications non enregistrées ?')))return;setOriginal(day);setEditing(structuredClone(day));setNotice('');};
 const saveTheme=async()=>{
  if(lock.current||!editing?.theme.trim()||editing.responsibilities.some(r=>!r.title?.trim()))return;
  lock.current=true;setBusy(true);setFailed(false);setNotice('');
  try{
   const payload={theme:editing.theme.trim(),department:editing.department.trim(),responsibilities:editing.responsibilities.map(r=>({id:r.id,title:r.title.trim(),owner:r.owner}))};
   const q=supabase.from('creative_direction_weekday');
   const result=await (original.updated_date?q.update(payload).eq('created_by_id',user.id).eq('weekday',editing.weekday).eq('updated_date',original.updated_date).select('*').maybeSingle():q.insert({...payload,created_by_id:user.id,weekday:editing.weekday}).select('*').single());
   if(result.error||!result.data)throw Error('save');
   setEditing(null);setOriginal(null);setNotice(t('saved','Saved','Enregistré'));await qc.invalidateQueries({queryKey:['creative-direction',user.id]});
  }catch{setFailed(true);setNotice(t('entry_error','Unable to save. Refresh if the entry was changed elsewhere.','Impossible d’enregistrer. Actualise si la fiche a été modifiée ailleurs.'));}finally{lock.current=false;setBusy(false);}
 };
 const plan=async(day,resp,date)=>{
  if(lock.current||scheduled.isError||scheduled.isLoading)return;
  lock.current=true;setBusy(true);setFailed(false);setNotice('');
  try{
   const {error}=await supabase.from('creative_direction_entry').insert({created_by_id:user.id,kind:'schedule',entry_date:date,title:resp.title,owner:resp.owner,priority:'normal',status:'planned',project_name:day.department||day.theme,recurring_key:resp.id});
   if(error){if(error.code==='23505'){setNotice(t('week_duplicate','This responsibility is already scheduled for this date.','Cette responsabilité est déjà planifiée à cette date.'));}else throw error;}else{selectDay(date);setNotice(t('saved','Saved','Enregistré'));}
   await qc.invalidateQueries({queryKey:['creative-direction',user.id]});
  }catch{setFailed(true);setNotice(t('entry_error','Unable to save. Refresh if the entry was changed elsewhere.','Impossible d’enregistrer. Actualise si la fiche a été modifiée ailleurs.'));}finally{lock.current=false;setBusy(false);}
 };
 const updateResp=(id,k,v)=>setEditing(old=>({...old,responsibilities:old.responsibilities.map(r=>r.id===id?{...r,[k]:v}:r)}));
 return <section className="mb-6 border border-white/10 rounded-xl p-4 space-y-4">
 <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xl font-semibold">{t('weekly','Weekly schedule','Horaire hebdomadaire')}</h3><div className="flex items-center gap-2"><button className={entryButton} onClick={()=>changeWeek(shiftDate(start,-7))} aria-label={t('week_previous','Previous week','Semaine précédente')}><ChevronLeft size={18}/></button><span className="text-sm">{start} – {shiftDate(start,6)}</span><button className={entryButton} onClick={()=>changeWeek(shiftDate(start,7))} aria-label={t('week_next','Next week','Semaine suivante')}><ChevronRight size={18}/></button><button className={entryButton} onClick={()=>{setStart(mondayOf(dayKey()));selectDay(dayKey());}}>{t('week_current','Current week','Cette semaine')}</button></div></div>
 {(themes.isError||stats.isError||scheduled.isError)&&<p role="alert" className="text-red-300">{t('error','Unable to complete this operation.','Impossible de terminer cette opération.')} <button onClick={()=>{themes.refetch();stats.refetch();scheduled.refetch();}}>{t('refresh','Refresh','Actualiser')}</button></p>}
 <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2">{themes.days.map((day,i)=>{const date=dates[i],n=stats.data?.[i];return <article key={day.weekday} className={'min-w-0 rounded-lg border p-2 space-y-2 '+(selectedDay===date?'border-teal-400 bg-teal-400/5':'border-white/10 bg-black/10')}>
 <button className="text-left w-full" onClick={()=>selectDay(date)} title={t('week_select_day','View tasks for this day','Voir les tâches de cette journée')}><p className="text-xs font-semibold" style={{color:weekColors[i]}}>{weekDays[i][getPlatformLanguage()==='fr'?1:0]}</p><p className="text-xs text-white/50">{date}</p><p className="text-sm font-bold break-words mt-1">{day.theme}</p><p className="text-xs text-white/60">{n?n.done+' / '+n.total:'—'}</p></button>
 <button className="text-xs text-teal-300 flex gap-1 items-center" disabled={busy||themes.isError||themes.isLoading} onClick={()=>edit(day)}><Pencil size={12}/>{t('week_edit','Edit weekly theme','Modifier la thématique')}</button>
 <div className="space-y-1">{day.responsibilities.map(r=>{const exists=scheduled.data?.some(x=>x.entry_date===date&&x.recurring_key===r.id);return <button key={r.id} className="w-full text-left flex items-start gap-1 text-xs rounded p-1 hover:bg-white/10 disabled:opacity-50" title={exists?t('week_planned','Already scheduled','Déjà planifiée'):t('week_plan','Schedule this responsibility','Planifier cette responsabilité')} disabled={busy||exists||themes.isError||themes.isLoading||scheduled.isError||scheduled.isLoading} onClick={()=>plan(day,r,date)}><span className="text-teal-300 shrink-0">{exists?'✓':'+'}</span><span className="break-words min-w-0">{r.title}</span></button>})}</div>
 </article>})}</div>
 {editing&&<form onSubmit={e=>{e.preventDefault();void saveTheme();}} className="border border-teal-500/30 rounded-lg p-4 space-y-3"><fieldset disabled={busy} className="space-y-3"><h4 className="font-semibold">{weekDays[editing.weekday-1][getPlatformLanguage()==='fr'?1:0]} · {t('week_edit','Edit weekly theme','Modifier la thématique')}</h4><div className="grid md:grid-cols-2 gap-2"><label className="text-sm">{t('week_theme','Theme','Thématique')}<input className={control} required maxLength={200} value={editing.theme} onChange={e=>setEditing(o=>({...o,theme:e.target.value}))}/></label><label className="text-sm">{t('week_department','Department','Département')}<input className={control} maxLength={200} value={editing.department} onChange={e=>setEditing(o=>({...o,department:e.target.value}))}/></label></div>
 <p className="text-sm">{t('week_responsibilities','Recurring responsibilities','Responsabilités récurrentes')}</p>{editing.responsibilities.map(r=><div key={r.id} className="flex gap-2 items-center"><input className={control} required maxLength={200} value={r.title} onChange={e=>updateResp(r.id,'title',e.target.value)}/><select className="bg-black/30 border border-white/15 rounded p-2" value={r.owner} onChange={e=>updateResp(r.id,'owner',e.target.value)}>{owners.map(o=><option key={o} value={o}>{o==='elio'?'Élio':o==='creator'?t('creator','Creative director','Direction créative'):t('both','Together','Ensemble')}</option>)}</select><button type="button" className={entryButton} onClick={()=>setEditing(o=>({...o,responsibilities:o.responsibilities.filter(x=>x.id!==r.id)}))} aria-label={t('week_remove_responsibility','Remove responsibility','Retirer la responsabilité')}>×</button></div>)}
 <button type="button" className={entryButton} disabled={editing.responsibilities.length>=30} onClick={()=>setEditing(o=>({...o,responsibilities:[...o.responsibilities,{id:crypto.randomUUID(),title:'',owner:'both'}]}))}><Plus size={16}/>{t('week_add_responsibility','Add responsibility','Ajouter une responsabilité')}</button></fieldset>
 <div className="flex gap-2"><button type="submit" className={entryButton+' bg-teal-600'} disabled={busy}><Save size={16}/>{t('week_save','Save theme','Enregistrer la thématique')}</button><button type="button" className={entryButton} disabled={busy} onClick={()=>{setEditing(null);setOriginal(null);}}>{t('entry_cancel','Cancel','Annuler')}</button></div></form>}
 {notice&&<p role={failed?'alert':'status'} className={failed?'text-red-300':'text-teal-300'}>{notice}</p>}
 </section>;
}
