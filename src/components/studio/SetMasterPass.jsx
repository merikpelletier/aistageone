import {passDelivery} from '@/lib/setPassDelivery';
import {wallPassInput} from '@/lib/setWallPass';
import SetColorDialog from './SetColorDialog';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {X} from 'lucide-react';
import {base44} from '@/api/base44Client';
import {useAiPriceQuote} from '@/hooks/useAiPriceQuote';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {masterRatio,passInput,runPass} from '@/lib/setMasterPass';
import {localPass} from '@/lib/setGroupImages';

const primary='rounded bg-[#23c7be] px-4 py-3 text-sm font-bold text-black disabled:opacity-40';
const button='rounded border border-white/25 px-3 py-2 text-sm disabled:opacity-40 aria-pressed:border-teal-300 aria-pressed:text-teal-200';

function Quote({input,t,busy,run,retry}){
  const {quote,loading}=useAiPriceQuote({service:'generate-image',kind:'image',modelKey:'google/nano-banana-2',input});
  const price=Number(quote?.credits);
  const ready=!loading&&Number.isFinite(price)&&price>0;
  return <button type="button" className={primary} disabled={busy||!ready} onClick={()=>run(input)}>
    {ready?(retry?t('retry','Régénérer cette passe','Retry this pass'):t('generate','Générer cette passe','Generate this pass'))+' · '+price+' '+t('credits','crédits','credits')
      :loading?t('pricing','Calcul du prix…','Checking price…'):t('noPrice','Prix indisponible','Price unavailable')}
  </button>;
}

function Photo({url,label,onLoad,onError}){
  return <figure className="min-w-0">
    <figcaption className="mb-2 text-sm text-teal-200">{label}</figcaption>
    <a href={url} target="_blank" rel="noreferrer">
      <img src={url} alt={label} onLoad={onLoad} onError={onError} className="max-h-[48vh] w-full rounded bg-black object-contain"/>
    </a>
  </figure>;
}

export default function SetMasterPass({session,onApprove,onClose,saveError}){
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('setdesigner.pass.'+key,{fr,en});
  const {group,zones,guides,instructions,original,wall}=session;
  const dialog=useRef(null),lock=useRef(false);
  const [ratio,setRatio]=useState('');
  const [extra,setExtra]=useState('');
  const [results,setResults]=useState([]);
  const [index,setIndex]=useState(0);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [loaded,setLoaded]=useState('');
  const [colorOpen,setColorOpen]=useState(false);
  const [grade,setGrade]=useState(null);
  const [local,setLocal]=useState(null);
  const [showOriginal,setShowOriginal]=useState(false);
  const [previews,setPreviews]=useState([]);
  const result=results[index];
  const after=local?.url||grade?.url||result?.url;
  useEffect(()=>()=>{if(grade)URL.revokeObjectURL(grade.url);},[grade]);
  const delivery=passDelivery(zones,session.materials,wall?.visual);
  const input=!ratio?null:wall?wallPassInput(wall,group,zones,ratio,extra,delivery):passInput(group,zones,group.notes||'',ratio,extra,delivery);
  const core=base44.integrations.Core;
  const failLoad=()=>setError(t('unreadable','Image indisponible. Vérifie le lien avant de continuer.','Image unavailable. Check the link before continuing.'));
  useLayoutEffect(()=>{
    const el=dialog.current;
    const urls=guides.map(blob=>URL.createObjectURL(blob));
    setPreviews(urls);
    el.showModal();
    return ()=>{el.close();urls.forEach(url=>URL.revokeObjectURL(url));};
  },[guides]);
  useEffect(()=>()=>{if(local)URL.revokeObjectURL(local.url);},[local]);
  useEffect(()=>{
    const warn=e=>{e.preventDefault();e.returnValue='';};
    if(busy||results.length)window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[busy,results.length]);
  const close=()=>{
    if(!lock.current&&(!results.length||window.confirm(wall?t('leaveWall','Fermer sans appliquer ce résultat au mur ?','Close without applying this result to the wall?'):t('leave','Fermer sans appliquer de résultat au décor maître ?','Close without applying a result to the master?'))))onClose();
  };
  async function perform(label,fn,message){
    if(lock.current)return;
    lock.current=true;
    setBusy(label);setError('');
    try{await fn();}
    catch(e){setError(message+(e.message?' · '+e.message:''));}
    finally{lock.current=false;setBusy('');}
  }
  const generate=request=>perform(t('progress','Génération en cours…','Generating…'),async()=>{
    const next=await runPass(request,group.source,wall?.visual?guides[1]:null,delivery,core);
    setLocal(null);setLoaded('');setShowOriginal(false);
    setGrade(null);setResults([...results,next]);setIndex(results.length);
    dialog.current.scrollTop=0;
  },t('failed','Échec de la passe. Le maître reste intact.','Pass failed. Master unchanged.'));
  const boxes=zones.flatMap(z=>z.entries.flatMap(e=>e.boxes));
  const applyColor=async(blob,settings)=>{
    const url=URL.createObjectURL(blob);
    try{
      if(local){
        const merged=await localPass(group.source,url,boxes);
        setLocal({blob:merged,url:URL.createObjectURL(merged)});
      }
      setLoaded('');
      setGrade({blob,url,settings});
      return true;
    }catch(e){URL.revokeObjectURL(url);throw e;}
  };
  const restrict=()=>perform(t('merging','Assemblage…','Compositing…'),async()=>{
    const blob=await localPass(group.source,grade?.url||result.url,boxes);
    setLoaded('');setLocal({blob,url:URL.createObjectURL(blob)});
  },t('mergeError','Impossible de limiter le résultat aux cadres.','Unable to restrict output to the boxes.'));
  const approve=()=>perform(t('saving','Enregistrement…','Saving…'),async()=>{
    let url=result.url;
    if(local||grade){
      const file=new File([(local||grade).blob],'master.png',{type:'image/png'});
      const stored=await core.UploadFile({file,saveToVault:false});
      if(!stored?.file_url||stored.error)throw Error('PNG');
      url=stored.file_url;
    }
    const saved=await onApprove({...result,url,raw:result.url,settings:grade?.settings,local:!!local,base:group.source,
      groupId:group.id,name:group.name,at:new Date().toISOString()});
    if(saved)onClose();
    else setError(t('saveFailed','Validation non confirmée. Le résultat reste disponible ici.','Save unconfirmed. The result is still available here.'));
  },t('saveError','Erreur de sauvegarde','Save error'));
  return createPortal(<dialog ref={dialog} aria-label={group.name} onCancel={e=>{e.preventDefault();close();}}
    className="m-auto max-h-[94dvh] w-[96vw] max-w-6xl overflow-y-auto overscroll-contain rounded-xl border border-white/20 bg-[#17191d] text-white backdrop:bg-black/80">
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/15 bg-[#17191d] p-4">
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-wide text-teal-200">{wall?t('wallTitle','Mur · Passe progressive','Wall · Progressive pass'):t('title','Décor maître · Passe progressive','Master set · Progressive pass')}</p>
        <h2 className="break-words text-xl font-semibold">{group.name}</h2>
      </div>
      <button type="button" disabled={!!busy} onClick={close} aria-label={t('close','Fermer','Close')}><X/></button>
    </header>
    <div className="space-y-4 p-4">
      <div className={'grid items-start gap-3 '+(result||guides.length===3?'md:grid-cols-2':'md:grid-cols-3')}>
        <Photo label={showOriginal?t('original','Original','Original'):wall?wall.fresh?t('style','Maître de référence','Reference master'):t('wallBefore','Mur actuel','Current wall'):t('before','Maître actuel','Current master')}
          url={showOriginal?original:group.source} onError={failLoad}
          onLoad={e=>{if(!showOriginal)setRatio(masterRatio(e.target.naturalWidth,e.target.naturalHeight));}}/>
        {result?<Photo key={after} label={t('after','Résultat','Result')+' '+(index+1)} url={after}
          onLoad={()=>setLoaded(after)} onError={()=>{setLoaded('');failLoad();}}/>:
          previews.map((url,i)=><Photo key={url} url={url} label={wall?.visual&&i===1?t('mock','Maquette du mur','Wall mockup'):i?t('refs','Références','References'):t('map','Plan de placement','Placement plan')}/>)}
      </div>
      {!result&&<p className="text-sm text-teal-200">{t('internal','Les cadres, lettres et numéros sont réservés à cet aperçu. Les images envoyées à l’IA sont sans repères ajoutés.','Boxes, letters and numbers are for preview only. No added markers are sent to the AI.')}</p>}
      {!result&&!!session.materials?.length&&<div className="flex flex-wrap items-center gap-2 text-sm">
        {t('materials','Finitions appliquées','Applied finishes')} · {session.materials.length}
        {delivery.samples.map(url=><a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt={t('sample','Échantillon','Sample')} className="h-12 w-14 rounded object-cover"/></a>)}
      </div>}
      {!result&&wall?.visual&&<div className="flex flex-wrap gap-2">
        {previews.map((url,i)=><a key={url} href={url} className={button} download={group.name+'-'+['plan','mockup','references'][i]+'.png'}>
          ↓ {[t('map','Plan de placement','Placement plan'),t('mock','Maquette du mur','Wall mockup'),t('refs','Références','References')][i]} · PNG
        </a>)}
      </div>}
      {result&&<>
        <div className="flex flex-wrap items-center gap-2">
          {original!==group.source&&<button type="button" className={button} disabled={!!busy} aria-pressed={showOriginal} onClick={()=>setShowOriginal(!showOriginal)}>
            {t('compare','Comparer à l’original','Compare with original')}</button>}
          {results.length>1&&results.map((r,i)=><button key={i} className={button} type="button" disabled={!!busy} aria-pressed={index===i}
            onClick={()=>{setIndex(i);setGrade(null);setLocal(null);setError('');}}>{t('result','Essai','Attempt')} {i+1}</button>)}
          <a className={button} href={result.url} target="_blank" rel="noreferrer">{t('open','Ouvrir le résultat brut','Open raw result')}</a>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button+' text-teal-200'} disabled={!!busy||loaded!==after} onClick={()=>setColorOpen(true)}>
            {translate('setdesigner.color.title',{fr:'Corriger les couleurs',en:'Correct colors'})}
          </button>
          {grade&&<button type="button" className={button} disabled={!!busy}
            onClick={()=>perform(t('merging','Assemblage…','Compositing…'),async()=>{
              if(local){
                const blob=await localPass(group.source,result.url,boxes);
                setLocal({blob,url:URL.createObjectURL(blob)});
              }
              setGrade(null);
            },t('mergeError','Impossible de limiter le résultat aux cadres.','Unable to restrict output to the boxes.'))}>
            {t('undoColor','Retirer la correction','Remove correction')}
          </button>}
        </div>
        {colorOpen&&<SetColorDialog source={result.url} original={original} initial={grade?.settings}
          onApply={applyColor} onClose={()=>setColorOpen(false)}/>}
        {!wall?.fresh&&<label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 accent-teal-400" checked={!!local} disabled={!!busy||loaded!==after}
            onChange={()=>local?setLocal(null):restrict()}/>
          {wall?t('limitWall','Conserver les pixels du mur hors des cadres. Vérifie les raccords.','Keep wall pixels outside the boxes. Check seams.'):t('limit','Conserver les pixels du maître hors des cadres. Vérifie les raccords et les objets qui dépassent.','Keep the master pixels outside the boxes. Check seams and objects extending beyond them.')}
        </label>}
        <button type="button" className={primary} disabled={!!busy||loaded!==after} onClick={approve}>
          {wall?t('approveWall','Valider et enregistrer ce mur','Approve and save this wall'):t('approve','Valider et enregistrer comme maître','Approve and save as master')}
        </button>
        <p className="text-xs text-white/70">{t('next','Le résultat validé deviendra la base de la passe suivante. Les autres angles resteront inchangés.','The approved result becomes the base for the next pass. Other camera angles remain unchanged.')}</p>
      </>}
      <details className="rounded bg-black/25 p-3 text-sm">
        <summary className="cursor-pointer text-teal-200">{t('instructions','Instructions de placement','Placement instructions')}</summary>
        <p className="mt-2 whitespace-pre-wrap break-words">{instructions}</p>
      </details>
      <label className="block text-sm">{t('extra','Précisions pour le prochain essai','Notes for the next attempt')}
        <textarea className="mt-1 block w-full rounded border border-white/20 bg-black/40 p-2" disabled={!!busy} rows={2} maxLength={1200} value={extra} onChange={e=>setExtra(e.target.value)}/>
      </label>
      <p className="text-sm text-white/80">{wall?t('costWall','Chaque génération réussie est facturée. Les essais utilisent la même base jusqu’à validation.','Each successful generation is billed. Attempts use the same base until approval.'):t('cost','Chaque génération réussie est facturée, même si tu ne la valides pas. Chaque essai repart du maître actuel.','Each successful generation is billed even if you discard it. Each attempt starts from the current master.')}</p>
      {input&&<Quote key={input.prompt+ratio} input={input} t={t} retry={!!result} busy={!!busy} run={generate}/>}
      {busy&&<p role="status" className="text-teal-200">{busy}</p>}
      {(error||saveError)&&<p role="alert" className="break-words text-red-200">{error} {saveError}</p>}
    </div>
  </dialog>,document.body);
}
