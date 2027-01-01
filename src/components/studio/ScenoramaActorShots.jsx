import ActorShotGallery from './ActorShotGallery.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAiPriceQuote } from '@/hooks/useAiPriceQuote';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { actorRefs, actorRequest, formats, angles } from './scenoramaActorShots.js';

const button='min-h-9 px-3 border border-white/20 text-sm font-semibold hover:border-[#23c7be] disabled:opacity-40';
const field='mt-1 block min-w-0 w-full bg-[#12171b] text-white p-2 border border-white/20 focus:border-[#23c7be]';
const backgrounds={
  grid:{background:'repeating-conic-gradient(#546067 0% 25%, #30383d 0% 50%) 0 0 / 24px 24px'},
  light:{background:'#fff'}, dark:{background:'#080808'},
};
const directions=[
  ['pose','Position','Pose'],['gaze','Regard','Eyeline'],['expression','Expression','Expression'],
  ['costume','Costume','Wardrobe'],['lighting','Éclairage','Lighting'],['action','Action','Action'],
];

function shotDirection(source){
  const values={
    shot:formats.some(([k])=>k===source?.shot)?source.shot:'dialogue',
    angle:angles.some(([k])=>k===source?.angle)?source.angle:'front',
  };
  for(const [key] of directions)values[key]=typeof source?.[key]==='string'?source[key]:'';
  return values;
}

export default function ScenoramaActorShots({actor,projectId,save,saving,available,setGenerating}) {
  const t=useStudioTranslation();
  const L=(key,fr,en)=>t('scenorama.actorShots.'+key,{fr,en});
  const refs=actorRefs(actor);
  const [mode,setMode]=useState(!actor.actor_shot_draft && actor.actor_shots?.length ? 'gallery' : 'new');
  const [selected,setSelected]=useState('');
  const look=selected ? refs.find(url=>url===selected) : refs[0];
  const [direction,setDirection]=useState(()=>shotDirection(actor.actor_shot_draft));
  const [background,setBackground]=useState('grid');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [view,setView]=useState('');
  const lock=useRef(false);
  const key='scenorama.actorDraft.'+projectId+'.'+actor.id;
  const [candidate,setCandidate]=useState(()=>{
    try { return JSON.parse(sessionStorage.getItem(key)) || null; } catch { return null; }
  });
  const shots=actor.actor_shots || [];
  const pending=candidate && !shots.some(s=>s.id===candidate.id) ? candidate : null;
  const active=shots.find(s=>s.id===view) || shots.at(-1);
  const editing=!pending && (mode!=='gallery' || !active);
  const preview=pending || (!editing && active);
  function begin(source, nextMode){
    if(lock.current || saving)return;
    setDirection(shotDirection(source || actor.actor_shot_draft));
    setSelected((source || active)?.reference_image_urls?.at(-1) || look || refs[0] || '');
    setMode(nextMode);
    setError('');
  }
  const request=editing && look ? actorRequest(actor,direction,look) : null;
  const {quote,loading}=useAiPriceQuote({
    service:'generate-image',kind:'image',enabled:!!request && available && !pending,
    input:request && {prompt:request.prompt,aspect_ratio:request.aspect_ratio,resolution:'2K',output_format:'png',transparent_background:true},
  });
  const cost=Number(quote?.credits);
  const ready=available && request && !loading && quote?.model_key==='google/nano-banana-3' &&
    Number.isFinite(cost) && cost>0 && quote.provider_input?.transparent_background===true &&
    quote.provider_input?.aspect_ratio===request.aspect_ratio && quote.provider_input?.output_format==='png';
  useEffect(()=>{
    if(!busy) return;
    const warn=e=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[busy]);
  function remember(value){
    try { if(value) sessionStorage.setItem(key,JSON.stringify(value)); else sessionStorage.removeItem(key); } catch { /* Keep in memory. */ }
    setCandidate(value);
  }
  async function run(accept){
    if(lock.current || saving || (accept ? !pending : !ready || pending)) return;
    lock.current=true;
    setBusy(true);
    if(!accept) setGenerating(true);
    setError('');
    try {
      if(accept){
        await save(actor.id,pending);
        setView(pending.id);
        setMode('gallery');
        remember(null);
      } else {
        const result=await base44.integrations.Core.GenerateImage({...request,model_key:quote.model_key,max_credits:cost});
        if(!result?.file_url || result.transparent_background!==true)
          throw Error(L('invalid','Transparence non confirmée.','Transparency unconfirmed.'));
        remember({id:crypto.randomUUID(),image_url:result.file_url,transparent_background:true,
          ...direction,reference_image_urls:request.reference_image_urls,model_key:quote.model_key,
          resolution:request.resolution,aspect_ratio:request.aspect_ratio,created_at:new Date().toISOString()});
      }
    } catch(e) {
      setError(accept?L('retry','Enregistrement non confirmé. La proposition reste disponible sans régénérer.','Save unconfirmed. Keep this proposal and retry without regenerating.'):e.message);
    } finally {lock.current=false;setBusy(false);if(!accept) setGenerating(false);}
  }
  const label=(options,k)=>{const row=options.find(r=>r[0]===k);return row?L(k,row[1],row[2]):k;};
  const name=s=>[label(formats,s.shot),label(angles,s.angle),s.expression,s.action].filter(Boolean).join(' · ');
  const change=k=>e=>setDirection({...direction,[k]:e.target.value});
  return <section className="mt-2 min-w-0 space-y-3 border-l-2 border-[#23c7be] bg-[#171d22] p-3 text-sm text-white">
    <h5 className="font-bold">{actor.name} · {L('title','Plans sur fond transparent','Transparent shots')}</h5>
    {!pending && !editing && <div className="flex flex-wrap gap-2">
      <button type="button" className={button+' bg-[#23c7be] text-black'} disabled={busy||saving}
        onClick={()=>begin(null,'new')}>{L('newShot','＋ Nouveau plan','＋ New shot')}</button>
      <button type="button" className={button} disabled={busy||saving}
        onClick={()=>begin(active,'copy')}>{L('duplicateShot','Dupliquer ce plan','Duplicate this shot')}</button>
    </div>}
    {shots.length > 0 && <ActorShotGallery key={shots.length} {...{shots,label,L,button,field}}
      shot={active} shotName={name} checkerboard={backgrounds.grid} onSelect={setView}/>}
    {preview && <figure className="space-y-2">
      <img className="w-full h-72 object-contain" style={backgrounds[background]} src={preview.image_url} alt={name(preview)}/>
      <figcaption className="break-words">{name(preview)}
        <span className="block break-words text-xs text-white/75">{[preview.pose,preview.gaze,preview.costume,preview.lighting].filter(Boolean).join(' · ')}</span>
      </figcaption>
      <div className="flex flex-wrap gap-1">{[['grid','Damier','Grid'],['light','Clair','Light'],['dark','Sombre','Dark']].map(([k,fr,en])=>
        <button type="button" key={k} className={button+' aria-pressed:bg-[#18534e]'} aria-pressed={background===k} onClick={()=>setBackground(k)}>{L(k,fr,en)}</button>)}
        <a className={button+' inline-flex items-center'} href={preview.image_url} target="_blank" rel="noopener noreferrer">{L('open','Voir le PNG','View PNG')}</a>
      </div>
    </figure>}
    {pending ? <div className="flex flex-wrap gap-2">
      <button type="button" className={button+' bg-[#23c7be] text-black'} disabled={busy||saving||!available} onClick={()=>run(true)}>{L('accept','Enregistrer ce plan','Save this shot')}</button>
      <button type="button" className={button} disabled={busy||saving} onClick={()=>{begin(pending,mode==='copy'?'copy':'new');remember(null)}}>{L('discard','Écarter','Discard')}</button>
    </div> : editing && <fieldset disabled={busy||saving} className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-teal-200">{mode==='copy' ? L('draftCopy','Copie du plan','Shot copy') : L('draftNew','Nouveau plan','New shot')}</strong>
        {active && <button type="button" className={button} onClick={()=>{setMode('gallery');setError('')}}>
          {L('cancelDraft','Annuler','Cancel')}
        </button>}
      </div>
      {refs.length>0 && <p>{L('choose','Référence de costume et de coiffure','Wardrobe and hair reference')}</p>}
      {refs.length>0 && <div className="flex gap-2 overflow-x-auto">{refs.map((url,i)=>
        <button type="button" key={url} className="shrink-0 border-2 border-transparent aria-pressed:border-[#23c7be]" aria-pressed={look===url} onClick={()=>setSelected(url)}>
          <img src={url} className="h-20 w-16 object-cover" alt={L('ref','Référence de costume','Wardrobe reference')+' '+(i+1)}/>
        </button>)}</div>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {['shot','angle'].map((k,i)=><label key={k}>{i?L('angle','Angle','Angle'):L('shot','Cadrage','Framing')}
          <select className={field} value={direction[k]} onChange={change(k)}>{(i?angles:formats).map(([v,fr,en])=><option key={v} value={v}>{L(v,fr,en)}</option>)}</select>
        </label>)}
        {directions.map(([k,fr,en])=><label key={k}>{L(k,fr,en)}<input className={field} maxLength={300} value={direction[k]||''} onChange={change(k)}/></label>)}
      </div>
      {!available ? <p>{L('saveFirst','Enregistre la fiche dans la production avant de générer.','Save the character in this production before generating.')}</p> :
        !request && refs.length ? <p role="alert">{L('chooseAgain','Référence indisponible. Choisis une autre image.','Reference unavailable. Choose another image.')}</p> :
        !request ? <p>{L('missing','Ajoute une photo de référence à la fiche.','Add a reference image to this character.')}</p> :
        <button type="button" className={button+' bg-[#23c7be] text-black'} disabled={!ready || busy || saving} onClick={()=>run(false)}>
          {busy ? L('busy','Génération…','Generating…') : loading ? '…' : ready ?
            L('generate','Générer un PNG 2K','Generate 2K PNG')+' · '+cost+' '+L('credits','crédits','credits') :
            L('noQuote','Tarif PNG indisponible','PNG price unavailable')}
        </button>}
    </fieldset>}
    {error && <p role="alert" className="text-rose-200">{error}</p>}
  </section>;
}
