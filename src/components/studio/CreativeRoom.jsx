import React, { useState } from 'react';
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
    <header className="mb-6 border-b border-white/10 pb-5"><p className="text-xs tracking-widest uppercase text-teal-300">{t('private','Private direction room','Espace privé de direction')}</p><h2 className="text-3xl font-bold flex items-center gap-3 mt-2"><MessagesSquare/>{t('title','Creative Room','Salle de création')}</h2><p className="text-white/65 mt-3 text-sm">{t('protocol','Discuss and analyse without changing projects. Execute only agreed decisions; validate verified results.','Discuter et analyser sans modifier les projets. Exécuter seulement les décisions approuvées et valider les résultats vérifiés.')}</p><p className="text-xs text-white/50 mt-2">{t('no_cost','No media generation or credit charge in this room.','Aucune génération média ni dépense de crédits dans cette salle.')}</p></header>
    <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
    <aside className="space-y-3"><div className="flex gap-2 flex-wrap"><button className={button} onClick={()=>select(null)} disabled={busy}><Plus size={16}/>{t('new','New meeting','Nouvelle réunion')}</button><button className={button} onClick={()=>refetch()} disabled={busy} aria-label={t('refresh','Refresh','Actualiser')}><RefreshCw size={16}/></button></div><h3 className="text-sm text-white/65">{t('history','Meeting history','Historique des réunions')}</h3>{isLoading&&<p>{t('loading','Loading…','Chargement…')}</p>}{isError&&<p role="alert">{t('error','Unable to complete this operation.','Impossible de terminer cette opération.')}</p>}{rows.map(row=><button key={row.id} className={'block w-full text-left p-3 border rounded-md '+(draft?.id===row.id?'border-teal-400 bg-teal-400/10':'border-white/10')} onClick={()=>select(row)} disabled={busy}><span className="block break-words">{row.title}</span><span className="text-xs text-white/50">{new Date(row.updated_date).toLocaleString(getPlatformLanguage())}</span></button>)}</aside>
    {!draft?<p className="text-white/60 p-6">{t('empty','Create a meeting to begin.','Crée une réunion pour commencer.')}</p>:<div className="space-y-5 min-w-0"><fieldset disabled={busy} className="space-y-5"><label className="block space-y-2"><span>{t('name','Meeting title','Titre de la réunion')}</span><input className={control} maxLength={200} value={draft.title} onChange={e=>patch('title',e.target.value)}/></label><label className="block space-y-2"><span>{t('mode','Working mode','Mode de travail')}</span><select className={control} value={draft.mode} onChange={e=>patch('mode',e.target.value)}>{modes.map(m=><option key={m} value={m}>{modeLabels[m]}</option>)}</select></label>
    <div className="grid md:grid-cols-2 gap-4">{fields.map(key=><label key={key} className="block space-y-2"><span>{labels[key]}</span><textarea className={control} rows={5} maxLength={20000} value={draft[key]} onChange={e=>patch(key,e.target.value)}/></label>)}</div>
    <div className="flex justify-between items-center flex-wrap gap-2"><h3 className="text-xl">{t('decisions','Decisions & actions','Décisions et actions')}</h3><button className={button} disabled={draft.decisions.length>=100} onClick={()=>patch('decisions',[...draft.decisions,{id:crypto.randomUUID(),title:'',owner:'both',status:'proposed',notes:''}])}><Plus size={16}/>{t('add','Add decision','Ajouter une décision')}</button></div>
    {draft.decisions.map(d=><article key={d.id} className="rounded-lg border border-white/10 p-4 space-y-3"><label className="block">{t('decision_title','Decision','Décision')}<input className={control} value={d.title} maxLength={500} onChange={e=>editDecision(d.id,'title',e.target.value)}/></label><div className="grid sm:grid-cols-2 gap-3"><label>{t('owner','Responsible','Responsable')}<select className={control} value={d.owner} onChange={e=>editDecision(d.id,'owner',e.target.value)}>{owners.map(o=><option key={o} value={o}>{ownerLabels[o]}</option>)}</select></label><label>{t('mode','Status','État')}<select className={control} value={d.status} onChange={e=>editDecision(d.id,'status',e.target.value)}>{states.map(s=><option key={s} value={s}>{statusLabels[s]}</option>)}</select></label></div><label className="block">{t('notes','Notes / verification','Notes / vérification')}<textarea className={control} rows={2} maxLength={4000} value={d.notes} onChange={e=>editDecision(d.id,'notes',e.target.value)}/></label>{!original?.decisions?.some(x=>x.id===d.id)&&<button className={button} onClick={()=>patch('decisions',draft.decisions.filter(x=>x.id!==d.id))}>{t('remove','Remove unsaved decision','Retirer la décision non enregistrée')}</button>}</article>)}</fieldset>
    <div className="flex flex-wrap gap-3 items-center"><button className={button+' bg-teal-600'} onClick={save} disabled={busy||!dirty||!draft.title.trim()||draft.decisions.some(d=>!d.title.trim())}><Save size={16}/>{t('save','Save meeting','Enregistrer la réunion')}</button>{notice&&<p role={failed?'alert':'status'} className={failed?'text-red-300':'text-teal-300'}>{notice}</p>}</div></div>}</div></section>;
}
