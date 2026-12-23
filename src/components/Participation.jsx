import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import defaults from '@/lib/participation.json';
import { localizeLandingRecord } from '@/lib/landingFrench';
import './participation.css';

const key = row => row.section_key;
const slug = row => key(row).replace('participate_', '');
const imageIndex = new Map([...defaults.slice(6), defaults[1]].map((row,i)=>[key(row),i]));
const isSector = row => imageIndex.has(key(row)) && slug(row) !== 'founder';

export function campaignRows(byKey, language) {
  if (byKey.participation_config) return defaults.map(row=>byKey[key(row)]).filter(Boolean);
  return defaults.map(row=>localizeLandingRecord(row, language));
}

function Copy({body}) {
  return body.split(/\n{2,}/).map((part,i) => {
    if (part.startsWith('•')) return <ul key={i} className="list-disc space-y-1 pl-5">{part.split('\n').map((s,n)=><li key={n}>{s.replace(/^• /,'')}</li>)}</ul>;
    if (part.length<85 && !/[.!?…:]/.test(part) && !part.includes('\n')) return <h3 key={i} className="pt-3 text-xl font-bold text-white">{part}</h3>;
    return <p key={i} className="whitespace-pre-line">{part}</p>;
  });
}

function Invitation({sectors, selected, fr, submit, busy, message}) {
  const [choices,setChoices] = useState(selected ? [selected] : []);
  const [sent,setSent] = useState(false);
  const [error,setError] = useState('');
  async function send(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!choices.length) return setError(fr?'Choisissez au moins un secteur.':'Select at least one field.');
    setError('');
    const success = await submit({
      name:data.get('name').trim(), email:data.get('email').trim(),
      language:fr?'Français':'English', interest:choices.join(', '),
      source:'landing-invitation',
      notes:[data.has('consult')?'Protection / consultations: opt-in':'', data.get('feedback').trim()].filter(Boolean).join('\n')
    });
    if (success) setSent(true);
  }
  return <form onSubmit={send} className="space-y-5">
    {!sent && <fieldset disabled={busy} className="space-y-4">
      <legend className="mb-3">{fr?'Choisissez un ou plusieurs secteurs. Aucune photo requise.':'Select one or more fields. No photos required.'}</legend>
      <div className="grid gap-2 sm:grid-cols-2">{sectors.map(row=>
        <label key={key(row)}><input type="checkbox" checked={choices.includes(slug(row))} onChange={e=>setChoices(e.target.checked?[...choices,slug(row)]:choices.filter(c=>c!==slug(row)))}/>{row.eyebrow}</label>
      )}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>{fr?'Prénom':'First name'}<input name="name" autoComplete="given-name" required pattern=".*\S.*" maxLength={100}/></label>
        <label>{fr?'Courriel':'Email'}<input name="email" type="email" autoComplete="email" required maxLength={254}/></label>
      </div>
      <label>{fr?'Quelle difficulté aimeriez-vous nous voir résoudre ? (facultatif)':'What challenge should we address? (optional)'}<textarea name="feedback" maxLength={800} rows={2}/></label>
      <label><input type="checkbox" name="consult"/>{fr?'Je souhaite participer aux consultations et essais sur la protection des créations.':'Invite me to discussions and trials about protecting creative work.'}</label>
      <label><input type="checkbox" required/>{fr?'Je souhaite recevoir les courriels concernant ma demande et la préouverture.':'Send me emails about my request and the prelaunch.'}</label>
      <button className="participate-button">{busy?'…':fr?'Envoyer ma demande':'Send my request'}</button>
    </fieldset>}
    <p role="status">{error || message}</p>
  </form>;
}

export default function Participation({rows, fr, canJoin, submit}) {
  const [intro,...pages] = rows;
  const cards = pages.filter(row=>imageIndex.has(key(row))).sort((a,b)=>a.sort_order-b.sort_order);
  const sectors = cards.filter(isSector);
  const info = pages.filter(row=>!imageIndex.has(key(row)));
  const dialog = useRef(null);
  const [hash,setHash] = useState(window.location.hash);
  const [selected,setSelected] = useState('');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const url = id => {
    const query=new URLSearchParams(window.location.search);
    query.set('lang',fr?'fr':'en');
    return '?' + query + '#participate/' + id;
  };
  const request = fr?'Demander une invitation':'Request an invitation';
  const entry = pages.find(row=>hash==='#participate/'+slug(row));
  const inviting = canJoin && sectors.length>0 && hash==='#participate/invitation';
  const open = Boolean(entry || inviting);
  function navigate(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button!==0) return;
    event.preventDefault();
    const link=event.currentTarget;
    window.history[open?'replaceState':'pushState'](window.history.state,'',link.href);
    setHash(link.hash);
  }
  const close = () => {
    window.history.replaceState(window.history.state,'','#participate');
    setHash('#participate');
  };

  useEffect(()=>{
    const sync=()=>setHash(window.location.hash);
    window.addEventListener('hashchange',sync);
    if (window.location.hash.startsWith('#participate') || window.location.hash==='#pre-register') {
      document.getElementById(window.location.hash.split('/')[0].slice(1))?.scrollIntoView();
    }
    return ()=>window.removeEventListener('hashchange',sync);
  },[]);
  useEffect(()=>{
    const el=dialog.current;
    if (!open) return;
    el.showModal();
    const old=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{el.close();document.body.style.overflow=old;};
  },[open]);
  useEffect(()=>{
    if (open) {
      dialog.current.scrollTop=0;
      dialog.current.querySelector('button')?.focus({preventScroll:true});
    }
    if (!inviting) setMessage('');
  },[hash,open,inviting]);
  async function send(values) {
    setBusy(true);
    try {
      const result=await submit(values);
      setMessage(result);
      return result.ok;
    } finally { setBusy(false); }
  }
  const invite=canJoin && sectors.length>0 && <a className="participate-button" href={url("invitation")} onClick={e=>{setSelected(entry && isSector(entry)?slug(entry):''); navigate(e);}}>{request} <ArrowUpRight size={18}/></a>;

  return <section id="participate" className="scroll-mt-16 border-b border-white/10 bg-[#0b1114]">
    <div className="mx-auto max-w-[1500px] px-5 py-14 md:px-8 lg:py-20">
      <div className="mb-9 grid items-end gap-6 lg:grid-cols-[3fr_2fr]">
        <div><p className="text-xs font-black uppercase tracking-[.24em] text-[#7ec7c1]">{intro.eyebrow}</p>
          <h2 className="mt-4 max-w-3xl text-4xl font-black uppercase leading-[.98] sm:text-5xl lg:text-6xl">{intro.title}</h2></div>
        <div><p className="text-xl font-bold">{intro.subtitle}</p><p className="my-4 max-w-lg leading-6 text-white/75">{intro.body}</p>{invite}</div>
      </div>
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map(row=>{
          const i=imageIndex.get(key(row));
          return <a key={key(row)} onClick={navigate} href={url(slug(row))} className="craft-card" aria-label={row.title}>
            <span aria-hidden="true" className="craft-photo" style={{backgroundPosition:(i%3)*50+'% '+Math.floor(i/3)*100/3+'%'}}/>
            <span className="relative flex w-full items-end justify-between gap-1">{row.eyebrow || row.title}<ArrowUpRight className="shrink-0" size={17}/></span>
          </a>;
        })}
      </div>
      <div className="mt-5 grid gap-x-8 md:grid-cols-2">{info.map(row=><a className="flex items-center justify-between gap-3 border-b border-white/20 py-4 font-semibold hover:text-[#7ec7c1]" key={key(row)} onClick={navigate} href={url(slug(row))}>{row.title}<ArrowUpRight size={18}/></a>)}</div>
    </div>
    <dialog ref={dialog} aria-labelledby="participate-heading" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===dialog.current)close();}}>
      <div>
        <div className="sticky top-0 flex items-center justify-between border-b border-white/15 bg-[#0b1114] px-5 py-2">
          <span className="text-xs font-bold uppercase tracking-widest text-[#7ec7c1]">Sckript · {intro.eyebrow}</span>
          <button type="button" className="p-2" onClick={close} aria-label={fr?'Fermer':'Close'}><X/></button>
        </div>
        <article className="space-y-5 p-5 leading-7 text-white/85 sm:p-9">
          <h2 id="participate-heading" className="text-3xl font-black leading-tight text-white sm:text-4xl">{entry?.title || request}</h2>
          {entry && <><Copy body={entry.body}/>{invite}</>}
          {inviting && <Invitation sectors={sectors} selected={selected} fr={fr} submit={send} busy={busy} message={message.text}/>}
        </article>
      </div>
    </dialog>
  </section>;
}
