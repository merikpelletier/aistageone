import React,{useState} from 'react';
import { ArrowUpRight, CheckCheck } from 'lucide-react';

const button='min-h-10 rounded-lg border border-white/20 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-50';
const primary=button+' bg-teal-300 font-semibold text-black hover:bg-teal-200';
const input='w-full rounded-lg border border-white/25 bg-[#111c1f] p-3 text-base text-white placeholder:text-white/55 focus:border-teal-300';
export default function MimDiscussion({view,setView,t,entries,location,locations,jump,send,busy,groupOpen,focus,setFocus}) {
  const [draft,setDraft]=useState('');
  const [visibility,setVisibility]=useState('private');
  const [names,setNames]=useState('');
  const [editing,setEditing]=useState(null);
  const [reply,setReply]=useState({});
  const [confirm,setConfirm]=useState('');
  const [all,setAll]=useState(false);
  const [notice,setNotice]=useState('');
  const notes=view==='notes';
  const labels={private:t('private','Privée','Private'),public:t('public','Publique','Public'),selected:t('selected','Sélective','Selected readers')};
  const address=e=>locations.find(l=>l.chapter===e.chapter && l.sheet===e.sheet);
  const here=e=>e.chapter===location.chapter && e.sheet===location.sheet;
  const reset=()=>{setDraft('');setNames('');setEditing(null);setVisibility('private');};
  const save=async(e)=>{
    e.preventDefault();
    const {chapter,sheet}=editing||location;
    const result=await send({op:notes?'note':'question',chapter,sheet,body:draft.trim(),
      id:editing?.id,visibility,names:names.split(',').map(x=>x.trim()).filter(Boolean)});
    if(result){
      reset();setFocus(result.id);setNotice(notes?t('saved','Note enregistrée','Note saved'):t('posted','Question publiée','Question posted'));
    }
  };
  const pageLink=e=>{
    const loc=address(e);
    return loc && <button type="button" className="flex min-h-10 items-center gap-1 text-left text-xs text-teal-200" onClick={()=>jump(loc)}>
      {loc.label}<ArrowUpRight size={14} className="shrink-0"/>
    </button>;
  };
  const remove=e=>e.mine && <button className={button} disabled={busy} onClick={async()=>{
    if(confirm!==e.id)return setConfirm(e.id);
    if(await send({op:'remove',id:e.id})){setConfirm('');if(editing?.id===e.id)reset();setFocus(null);}
  }}>{confirm===e.id?t('confirm','Confirmer la suppression','Confirm deletion'):t('delete','Supprimer','Delete')}</button>;
  const cards=entries.filter(e=>e.kind===(notes?'note':'question')&&(all||here(e)||focus===e.id))
    .sort((a,b)=>Number(b.id===focus)-Number(a.id===focus));
  const alerts=entries.filter(e=>e.notified);
  const empty=<p className="p-4 text-sm text-white/60">{t('empty','Aucun élément pour le moment.','Nothing here yet.')}</p>;
  const copy=e=><><span className="text-sm font-semibold text-teal-200">{e.nickname}</span>
    <p className="my-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{e.body}</p></>;
  if(view==='alerts') return <div className="space-y-3 p-4">
    {alerts.some(e=>!e.seen) && <button className={button+' flex items-center gap-2'} disabled={busy} onClick={()=>send({op:'seen'})}>
      <CheckCheck size={16}/>{t('seen','Tout marquer comme lu','Mark all as read')}</button>}
    {!alerts.length && empty}
    {alerts.map(e=><button key={e.id} disabled={busy} className={'w-full rounded-xl border p-4 text-left '+(e.seen?'border-white/10':'border-teal-300 bg-teal-300/5')}
      onClick={async()=>{if(!e.seen && !await send({op:'seen',id:e.id}))return;
        setFocus(e.parent||e.id);setView(e.kind==='reply'?'questions':'notes');}}>
      <span className="mb-2 block text-xs text-white/75">{e.kind==='reply'?t('newReply','Réponse à une question','Question answered'):t('newShare','Note partagée avec vous','Note shared with you')}</span>{copy(e)}
    </button>)}
  </div>;
  if(!notes && !groupOpen)return <p className="p-5">{t('closed','Les questions sont réservées aux participants autorisés du groupe.','Questions are available to authorized group participants only.')}</p>;
  return <div className="space-y-4 p-4">
    {focus && !here(entries.find(e=>e.id===focus)||{}) && <button className={button} onClick={()=>setFocus(null)}>{t('current','Revenir à la page en cours','Back to current page')}</button>}
    {(!focus||editing||here(entries.find(e=>e.id===focus)||{})) && <form onSubmit={save} className="space-y-2">
      <p className="text-sm text-teal-200">{editing?address(editing)?.label:location.label}</p>
      <textarea required className={input} rows={3} maxLength={3000} value={draft} onChange={e=>{setDraft(e.target.value);setNotice('');}}
        aria-label={notes?t('note','Ma note','My note'):t('question','Ma question','My question')}
        placeholder={notes?t('write','Écrire une note…','Write a note…'):t('ask','Poser une question au groupe…','Ask the group a question…')}/>
      {notes ? <>
        <select className={input} aria-label={t('sharing','Visibilité','Visibility')} value={visibility} onChange={e=>setVisibility(e.target.value)}>
          {Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </select>
        {visibility==='selected' && <label className="block text-sm">{t('recipients','Pseudonymes de ce MIM, séparés par des virgules','Nicknames in this MIM, separated by commas')}
          <input required className={input} value={names} maxLength={640} onChange={e=>setNames(e.target.value)}/></label>}
        {visibility==='public' && <p className="text-sm text-white/75">{t('allReaders','Visible par tous les lecteurs de ce MIM.','Visible to all readers of this MIM.')}</p>}
      </> : <p className="text-sm text-white/70">{t('groupVisible','Visible par le groupe de ce MIM.','Visible to this MIM’s group.')}</p>}
      <button disabled={busy||!draft.trim()} className={primary}>{notes?t('save','Sauvegarder','Save'):t('post','Publier ma question','Post question')}</button>
      {editing && <button className={button+' ml-2'} type="button" onClick={reset}>{t('cancel','Annuler','Cancel')}</button>}
      {notice && <p role="status" className="text-sm text-teal-200">{notice}</p>}
    </form>}
    <div className="flex gap-2">{[false,true].map(flag=><button key={String(flag)} className={button+' flex-1 aria-pressed:border-teal-300 aria-pressed:text-teal-200'}
      aria-pressed={all===flag} onClick={()=>{setAll(flag);setFocus(null);}}>{flag?t('book','Tout le MIM','Entire MIM'):t('page','Cette page','This page')}</button>)}</div>
    {!cards.length && empty}
    {cards.map(e=><article key={e.id} className={'rounded-xl border p-3 '+(focus===e.id?'border-teal-300':'border-white/15')}>
      {pageLink(e)}
      {notes && <span className="float-right text-xs text-white/70">{labels[e.visibility]}</span>}
      {copy(e)}
      {e.mine && e.names && <p className="mb-2 text-sm text-white/70">{e.names.join(', ')}</p>}
      <div className="flex flex-wrap gap-2">
        {notes && e.mine && <button className={button} onClick={event=>{
          setEditing(e);setDraft(e.body);setNames((e.names||[]).join(', '));setVisibility(e.visibility);setNotice('');
          event.currentTarget.closest('[data-panel]').scrollTop=0;
        }}>{t('edit','Modifier','Edit')}</button>}
        {!notes && !e.mine && <button className={button} disabled={busy} onClick={()=>send({op:'follow',id:e.id,active:!e.following})}>
          {e.following?t('unfollow','Ne plus suivre','Unfollow'):t('follow','Suivre','Follow')}</button>}
        {remove(e)}
      </div>
      {!notes && <>
        {entries.filter(a=>a.parent===e.id).reverse().map(a=><div className="mt-3 border-l border-teal-300/50 pl-3" key={a.id}>{copy(a)}{remove(a)}</div>)}
        <form className="mt-3 space-y-2" onSubmit={async ev=>{ev.preventDefault();if(await send({op:'reply',id:e.id,body:reply[e.id].trim()}))setReply(v=>({...v,[e.id]:''}));}}>
          <textarea className={input} rows={2} maxLength={3000} placeholder={t('answer','Votre réponse…','Your answer…')} value={reply[e.id]||''} onChange={ev=>setReply({...reply,[e.id]:ev.target.value})}/>
          <button disabled={busy||!reply[e.id]?.trim()} className={button}>{t('respond','Répondre','Reply')}</button>
        </form>
      </>}
    </article>)}
  </div>;
}
