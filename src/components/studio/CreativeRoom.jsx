import React, { useState, useEffect, useRef } from 'react';
import { useAiModelOptions } from '@/hooks/useAiModelOptions';
import { Send, Bot, Volume2, Square } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/api/supabaseClient';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { Plus, Save, RefreshCw, MessagesSquare } from 'lucide-react';

const modes=['discussion','analysis','production','validation'];
const states=['proposed','approved','in_progress','done','verified','deferred'];
const owners=['creator','elio','both'];
const fields=['agenda','user_notes','elio_notes','summary'];
const fresh=()=>({title:'',mode:'discussion',agenda:'',user_notes:'',elio_notes:'',summary:'',decisions:[]});
const control='w-full rounded-md border border-white/15 bg-black/30 p-3 text-white';
export default function CreativeRoom({user}) {
  if(user?.role!=='admin') return null;
  return <Room key={user.id} user={user}/>;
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
