import React,{useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Loader2,Sparkles,X} from 'lucide-react';
import {base44} from '@/api/base44Client';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {useAiPriceQuote} from '@/hooks/useAiPriceQuote';
import {boardInput} from '@/lib/setObjectBoard';

const primary='flex min-h-11 items-center justify-center gap-2 rounded bg-[#23c7be] px-4 py-2 text-sm font-bold text-black disabled:opacity-50';

// Remount for every changed request so an earlier price cannot authorize a new prompt.
function Generate({input,t,busy,run}) {
  const {quote,loading}=useAiPriceQuote({service:'generate-image',kind:'image',modelKey:'google/nano-banana-2',input});
  const price=Number(quote?.credits);
  const ready=Number.isFinite(price)&&price>0&&!loading;
  return <button type="button" disabled={busy||!ready} onClick={run} className={primary}>
    {busy?<><Loader2 size={16} className="animate-spin"/>{t('busy','Création en cours…','Creating…')}</>
      :ready?<>{t('generate','Générer la planche','Generate sheet')} · {price} {price===1?t('credit','crédit','credit'):t('credits','crédits','credits')}</>
      :loading?t('price','Calcul du prix…','Checking price…'):t('noPrice','Prix indisponible','Price unavailable')}
  </button>;
}

function BoardDialog({item,source,prepareCrop,accept,close,t,preview}) {
  const dialog=useRef(null);
  const lock=useRef(false);
  const [notes,setNotes]=useState(item.board?.notes||'');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState(null);
  const [size,setSize]=useState('');
  const [zoom,setZoom]=useState(false);
  const [failed,setFailed]=useState(false);
  const input=boardInput(item,notes);
  useLayoutEffect(()=>{
    const el=dialog.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  const run=async()=>{
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    setError('');
    try{
      const crop=item.board?.crop || item.image_url || await prepareCrop();
      if(!crop)throw Error(t('missing','Cadrage indisponible.','Crop unavailable.'));
      const refs=[...new Set([crop,source].filter(Boolean))];
      const data=await base44.integrations.Core.GenerateImage({...input,reference_image_urls:refs});
      const url=data?.file_url||data?.url;
      if(data?.error||!url)throw Error(data?.error||t('empty','Aucune planche reçue.','No sheet returned.'));
      setResult({url,crop,notes});
      dialog.current.scrollTop=0;
    }catch(e){
      setError(e.message||t('error','La génération a échoué.','Generation failed.'));
    }finally{
      lock.current=false;
      setBusy(false);
    }
  };
  const cancel=()=>{
    if(lock.current)return;
    if(result&&!window.confirm(t('discard','Fermer sans utiliser cette planche générée ?','Close without using this generated sheet?')))return;
    close();
  };
  const title=t('title','Planche multiangle','Multi-angle sheet');
  return createPortal(<dialog ref={dialog} aria-label={title} onCancel={e=>{e.preventDefault();cancel();}}
    className="m-auto max-h-[94dvh] w-[96vw] max-w-6xl overflow-y-auto overscroll-contain rounded-xl border border-white/20 bg-[#16181b] text-white backdrop:bg-black/80">
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/15 bg-[#16181b] p-4">
      <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-widest text-teal-300">{title} · 2K</p>
        <h2 className="break-words text-xl font-semibold">{item.name}</h2></div>
      <button type="button" disabled={busy} onClick={cancel} aria-label={t('close','Fermer','Close')} className="p-2 disabled:opacity-40"><X/></button>
    </header>
    <div className="grid items-start gap-5 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-3">
        {preview}
        <p className="whitespace-pre-wrap break-words text-sm text-white/80">{[item.appearance,item.dimensions].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="min-w-0 space-y-4">
        {result?<React.Fragment>
          <div className="max-h-[60dvh] overflow-auto rounded bg-black">
            <img src={result.url} alt={title} className={zoom?'max-w-none cursor-zoom-out':'w-full cursor-zoom-in'}
              onClick={()=>setZoom(!zoom)} onError={()=>setFailed(true)}
              onLoad={e=>{setFailed(false);setSize(e.target.naturalWidth+' × '+e.target.naturalHeight+' px');}}/>
          </div>
          {failed?<a href={result.url} target="_blank" rel="noreferrer" className="text-teal-200 underline">{t('open','Ouvrir l’image','Open image')}</a>:
            <button type="button" className="text-sm text-teal-200" onClick={()=>setZoom(!zoom)}>{size} · {zoom?t('fit','Ajuster','Fit'):t('zoom','Taille réelle','Actual size')}</button>}
          <p className="text-sm">{t('check','Vérifie les proportions, les détails et les faces reconstituées avant de valider.','Check proportions, details and reconstructed sides before accepting.')}</p>
          <button type="button" disabled={!size||failed} className={primary} onClick={()=>{accept(result);close();}}>
            {t('accept','Utiliser cette planche','Use this sheet')}
          </button>
        </React.Fragment>:<React.Fragment>
          <p className="text-sm">{t('info','Une seule image sur fond neutre. Les faces cachées seront interprétées.','One image on a neutral background. Hidden sides will be inferred.')}</p>
          <div className="grid grid-cols-3 gap-1 overflow-hidden rounded bg-black/30 p-1 text-center text-xs">
            {[t('front','Face','Front'),t('left','Profil gauche','Left side'),t('rear','Dos','Back'),t('right','Profil droit','Right side'),t('three','Trois quarts','Three-quarter'),t('macro','Détail de finition','Finish detail')].map(label=>
              <span key={label} className="flex min-h-14 items-center justify-center bg-white/10 p-1">{label}</span>)}
          </div>
          <label className="block text-sm">{t('notes','Précisions facultatives pour la reconstruction','Optional reconstruction notes')}
            <textarea className="mt-2 block w-full rounded border border-white/20 bg-black p-3" rows={3} maxLength={500} value={notes} disabled={busy}
              placeholder={t('hint','Ex. Dos en velours vert uni, quatre pieds en noyer, sans coussins décoratifs.','E.g. Plain green velvet back, four walnut legs, no throw pillows.')}
              onChange={e=>setNotes(e.target.value)}/>
          </label>
          <p className="text-sm text-white/75">{t('cost','La génération est facturée même si tu ne retiens pas la planche.','Generation is charged even if you discard the sheet.')}</p>
          {error&&<p role="alert" className="text-red-200">{error}</p>}
          <Generate key={input.prompt} input={input} t={t} busy={busy} run={run}/>
        </React.Fragment>}
      </div>
    </div>
  </dialog>,document.body);
}

export default function SetObjectBoard(props) {
  const [open,setOpen]=useState(false);
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('setdesigner.board.'+key,{fr,en});
  return <>
    <button type="button" aria-haspopup="dialog" disabled={props.disabled} className={primary+' w-full'} onClick={()=>setOpen(true)}>
      <Sparkles size={16}/>{t('title','Planche multiangle','Multi-angle sheet')} · 2K
    </button>
    {open&&<BoardDialog {...props} t={t} close={()=>setOpen(false)}/>}
  </>;
}
