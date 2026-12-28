import React,{useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Loader2,Sparkles,X} from 'lucide-react';
import {base44} from '@/api/base44Client';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {useAiPriceQuote} from '@/hooks/useAiPriceQuote';
import SetLookFields,{lookLabels} from './SetLookFields';
import {boardViews,designInput,profileOf} from '@/lib/setObjectBoard';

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

function BoardDialog({item,source,prepareCrop,onBoard,matches,adjust,close,t,preview}) {
  const dialog=useRef(null);
  const lock=useRef(false);
  const [notes,setNotes]=useState(item.board?.notes||'');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState(null);
  const [size,setSize]=useState('');
  const [zoom,setZoom]=useState(false);
  const [failed,setFailed]=useState(false);
  const [profile,setProfile]=useState(()=>profileOf(item));
  const [all,setAll]=useState(false);
  const [look,setLook]=useState({});
  const [visual,setVisual]=useState('');
  const [appearance,setAppearance]=useState('');
  const texture=profile.type==='texture';
  const [views,setViews]=useState(()=>{
    const saved=boardViews.filter(id=>item.board?.views?.includes(id));
    return saved.length?saved:boardViews;
  });
  const input=designInput(item,notes,profile,look,visual,adjust,views);
  const changed=JSON.stringify(profile)!==JSON.stringify(profileOf(item));
  const share=matches>1&&<label className="flex items-center gap-2 text-sm">
    <input type="checkbox" className="h-4 w-4 accent-teal-400" disabled={busy} checked={all} onChange={e=>setAll(e.target.checked)}/>
    {t('share','Appliquer à tous les éléments partageant cette référence','Apply to all items sharing this reference')} ({matches})
  </label>;
  const upload=async file=>{
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    setError('');
    try{
      const response=await base44.integrations.Core.UploadFile({file});
      if(!response?.file_url)throw Error(t('uploadFailed','Échec du téléversement.','Upload failed.'));
      setVisual(response.file_url);
    }catch(e){setError(e.message);}
    finally{lock.current=false;setBusy(false);}
  };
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
      const identity=adjust&&item.image_url?item.image_url:crop;
      const refs=adjust||texture?[identity,...(visual?[visual]:[])]:[...new Set([crop,source].filter(Boolean))];
      const data=await base44.integrations.Core.GenerateImage({...input,reference_image_urls:refs});
      const url=data?.file_url||data?.url;
      if(data?.error||!url)throw Error(data?.error||t('empty','Aucune planche reçue.','No sheet returned.'));
      const labels=lookLabels(t);
      const edits=Object.entries(look).filter(([,v])=>v.trim()).map(([k,v])=>labels[k]+' — '+v.trim());
      setAppearance(edits.join(', ')||item.appearance||'');
      setResult({url,crop,notes,type:profile.type,...(!texture && {views:adjust?item.board?.views:views})});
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
  const title=adjust?t('look','Ajuster le look','Adjust look'):texture?t('texture','Texture et revêtement','Texture and covering'):t('title','Planche multiangle','Multi-angle sheet');
  return createPortal(<dialog ref={dialog} aria-label={title} onCancel={e=>{e.preventDefault();cancel();}}
    className="m-auto max-h-[94dvh] w-[96vw] max-w-6xl overflow-y-auto overscroll-contain rounded-xl border border-white/20 bg-[#16181b] text-white backdrop:bg-black/80">
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/15 bg-[#16181b] p-4">
      <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-widest text-teal-300">{title} · 2K</p>
        <h2 className="break-words text-xl font-semibold">{item.name}</h2></div>
      <button type="button" disabled={busy} onClick={cancel} aria-label={t('close','Fermer','Close')} className="p-2 disabled:opacity-40"><X/></button>
    </header>
    <div className="grid items-start gap-5 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-3">
        {result&&<p className="text-sm font-bold text-teal-200">{t('before','Avant','Before')}</p>}
        {(adjust||result)&&item.image_url?<img className="w-full rounded bg-black object-contain" alt={item.name} src={item.image_url}/>:preview}
        {!result&&!!item.variants?.length&&<details>
          <summary className="cursor-pointer text-sm text-teal-200">{t('history','Variantes conservées','Saved variants')} ({item.variants.length})</summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {item.variants.map(v=><button type="button" key={v.image_url} disabled={busy}
              className="rounded border border-white/20 p-2 text-xs" onClick={()=>{onBoard(v,false);close();}}>
              <img src={v.image_url} className="mb-1 h-24 w-full object-contain" alt={v.appearance||item.name}/>
              {t('restore','Utiliser ici','Use here')}
            </button>)}
          </div>
        </details>}
        <p className="whitespace-pre-wrap break-words text-sm text-white/80">{[item.appearance,item.dimensions].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="min-w-0 space-y-4">
        {result?<React.Fragment>
          <p className="text-sm font-bold text-teal-200">{t('after','Après','After')}</p>
          <div className="max-h-[60dvh] overflow-auto rounded bg-black">
            <img src={result.url} alt={title} className={zoom?'max-w-none cursor-zoom-out':'w-full cursor-zoom-in'}
              onClick={()=>setZoom(!zoom)} onError={()=>setFailed(true)}
              onLoad={e=>{setFailed(false);setSize(e.target.naturalWidth+' × '+e.target.naturalHeight+' px');}}/>
          </div>
          {failed?<a href={result.url} target="_blank" rel="noreferrer" className="text-teal-200 underline">{t('open','Ouvrir l’image','Open image')}</a>:
            <button type="button" className="text-sm text-teal-200" onClick={()=>setZoom(!zoom)}>{size} · {zoom?t('fit','Ajuster','Fit'):t('zoom','Taille réelle','Actual size')}</button>}
          <p className="text-sm">{texture?t('checkTexture','Vérifie le motif, son échelle et les raccords.','Check pattern, scale and seams.'):t('check','Vérifie les proportions, les détails et les faces reconstituées avant de valider.','Check proportions, details and reconstructed sides before accepting.')}</p>
          <label className="block text-sm">{t('describe','Apparence à conserver pour la continuité','Appearance to keep for continuity')}
            <textarea rows={2} className="mt-1 w-full rounded bg-black p-2" value={appearance} onChange={e=>setAppearance(e.target.value)}/>
          </label>
          {share}
          {item.image_url&&<p className="text-xs text-white/70">{t('keep','La référence précédente restera disponible dans les variantes.','The previous reference will remain available in variants.')}</p>}
          <button type="button" disabled={!size||failed} className={primary} onClick={()=>{onBoard({board:result,image_url:result.url,profile,appearance},all);close();}}>
            {t('accept','Utiliser cette planche','Use this sheet')}
          </button>
        </React.Fragment>:<React.Fragment>
          <SetLookFields {...{t,profile,setProfile,adjust,look,setLook,visual,setVisual,upload,busy}}/>
          {!texture&&!adjust&&<>
          <p className="text-sm">{t('selectViews','Coche les vues à générer sur une seule planche. Garde au moins une vue.','Select the views for one sheet. Keep at least one view selected.')}</p>
          <div className="grid grid-cols-3 gap-1 overflow-hidden rounded bg-black/30 p-1 text-center text-xs">
            {boardViews.map(id=>{
              const checked=views.includes(id);
              const labels={
                front:t('front','Face','Front'),left:t('left','Profil gauche','Left side'),rear:t('rear','Dos','Back'),
                right:t('right','Profil droit','Right side'),three:t('three','Trois quarts','Three-quarter'),macro:t('macro','Détail de finition','Finish detail')
              };
              return <label key={id} className={'flex min-h-14 cursor-pointer flex-col items-center justify-center gap-2 border p-1 sm:flex-row '+(checked?'border-teal-300/50 bg-teal-400/10':'border-transparent bg-white/5 text-white/65')}>
                <input type="checkbox" className="h-4 w-4 shrink-0 accent-teal-400" checked={checked} disabled={busy||(checked&&views.length===1)}
                  onChange={()=>setViews(current=>boardViews.filter(key=>key===id?!current.includes(key):current.includes(key)))}/>
                {labels[id]}
              </label>;
            })}
          </div>
          </>}
          {share}
          {changed&&<div className="space-y-1 rounded border border-teal-300/30 p-3">
            <button type="button" disabled={busy} className="font-semibold text-teal-200" onClick={()=>{onBoard({profile},all);close();}}>
              {t('convert','Appliquer le format sans générer','Apply format without generating')}
            </button>
            <p className="text-xs text-white/75">{t('metadata','Seuls le type et les réglages de surface seront conservés. L’image reste intacte.','Only type and surface settings will be kept. The image stays unchanged.')}</p>
          </div>}
          <label className="block text-sm">{texture?t('surfaceNotes','Précisions sur la surface','Surface notes'):t('notes','Précisions facultatives pour la reconstruction','Optional reconstruction notes')}
            <textarea className="mt-2 block w-full rounded border border-white/20 bg-black p-3" rows={3} maxLength={500} value={notes} disabled={busy}
              placeholder={texture?t('sampleHint','Ex. Damassé vert forêt, relief satiné.','E.g. Forest green damask with satin relief.'):t('hint','Ex. Dos en velours vert uni, quatre pieds en noyer, sans coussins décoratifs.','E.g. Plain green velvet back, four walnut legs, no throw pillows.')}
              onChange={e=>setNotes(e.target.value)}/>
          </label>
          <p className="text-sm text-white/75">{t('cost','La génération est facturée même si tu ne retiens pas la planche.','Generation is charged even if you discard the sheet.')}</p>
          {error&&<p role="alert" className="text-red-200">{error}</p>}
          <Generate key={input.prompt+visual} input={input} t={t} busy={busy} run={run}/>
        </React.Fragment>}
      </div>
    </div>
  </dialog>,document.body);
}

export default function SetObjectBoard(props) {
  const [open,setOpen]=useState(null);
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('setdesigner.board.'+key,{fr,en});
  return <>
    <button type="button" aria-haspopup="dialog" disabled={props.disabled} className={primary+' w-full'} onClick={()=>setOpen("sheet")}>
      <Sparkles size={16}/>{profileOf(props.item).type==='texture'?t('texture','Texture et revêtement','Texture and covering'):t('title','Planche multiangle','Multi-angle sheet')} · 2K
    </button>
    <button type="button" aria-haspopup="dialog" disabled={props.disabled} className="w-full rounded border border-teal-300/40 py-2 text-sm font-semibold text-teal-200 disabled:opacity-50" onClick={()=>setOpen('look')}>
      {t('look','Ajuster le look','Adjust look')}
    </button>
    {open&&<BoardDialog {...props} adjust={open==='look'} t={t} close={()=>setOpen(false)}/>}
  </>;
}
