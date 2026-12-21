import SetObjectBoard from './SetObjectBoard';
import React,{useRef,useState,useLayoutEffect} from 'react';
import {createPortal} from 'react-dom';
import {Maximize2,Printer,X} from 'lucide-react';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {cropBounds,objectRoles,validBox} from '@/lib/setInventory';
import {useObjectRoles} from './SetInventory';

function Images({item,source,t,large=false}) {
  const canvas=useRef(null);
  const [photo,setPhoto]=useState(null);
  const [size,setSize]=useState('');
  const [failed,setFailed]=useState(false);
  const [l,y,r,b]=item.bbox;
  useLayoutEffect(()=>{
    if(!canvas.current || !photo || failed)return;
    const bounds=cropBounds(item.bbox,photo.naturalWidth,photo.naturalHeight);
    const [,,w,h]=bounds;
    const scale=Math.min(1,(large?1800:640)/Math.max(w,h));
    const el=canvas.current;
    el.width=Math.max(1,Math.round(w*scale));
    el.height=Math.max(1,Math.round(h*scale));
    el.getContext('2d').drawImage(photo,...bounds,0,0,el.width,el.height);
    setSize(w+' × '+h+' px');
  },[photo,l,y,r,b,large,item.image_url,failed]);
  const unavailable=t('error','Image indisponible','Image unavailable');
  const description=item.name||t('detail','Détail','Detail');
  return <div className={large?'grid items-start gap-5 md:grid-cols-[3fr_2fr]':'space-y-2'}>
    <figure>
      <div className={'flex items-center justify-center overflow-hidden rounded bg-black/60 '+(large?'h-64 md:h-80':'h-44')}>
        {item.image_url
          ? <img src={item.image_url} alt={description} className="h-full w-full object-contain"
              onLoad={({target})=>setSize(target.naturalWidth+' × '+target.naturalHeight+' px')}/>
          : failed ? unavailable : <canvas ref={canvas} role="img" aria-label={description} className="h-full w-full object-contain"/>}
      </div>
      <figcaption className="mt-1 flex flex-wrap justify-between gap-1 text-xs text-white/75">
        <span>{item.image_url?t('reference','Référence','Reference'):t('crop','Détail du cadrage','Crop detail')}</span>
        <span className="tabular-nums">{size}</span>
      </figcaption>
    </figure>
    <figure className={large?'':'mx-auto max-w-[15rem]'}>
      <div className="relative overflow-hidden rounded">
        <img src={source} alt={t('scene','Décor original','Original set')} className="block h-auto w-full"
          onLoad={e=>setPhoto(e.currentTarget)} onError={()=>setFailed(true)}/>
        {!failed && <div className="pointer-events-none absolute border-2 border-teal-300"
          style={{left:l/10+'%',top:y/10+'%',width:(r-l)/10+'%',height:(b-y)/10+'%',boxShadow:'0 0 0 100vw #0006'}}/>}
      </div>
      <figcaption className="mt-1 text-center text-xs text-white/75">{failed?unavailable:t('location','Position dans le décor','Location in set')}</figcaption>
    </figure>
  </div>;
}

function SheetDialog({item,source,t,title,onClose}) {
  const ref=useRef(null);
  const roles=useObjectRoles();
  useLayoutEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const profile=item.profile;
  const axes={
    free:t('free','Libre','Free'),horizontal:t('horizontal','Horizontal','Horizontal'),
    vertical:t('vertical','Vertical','Vertical'),both:t('both','Deux axes','Both axes'),none:t('none','Aucun','None')
  };
  const fields=[
    [t('type','Type','Type'),roles[objectRoles.indexOf(item.role)]],
    ...(profile?.type==='texture'?[
      [t('format','Format','Format'),t('texture','Texture et revêtement','Texture and covering')],
      [t('scale','Échelle du motif','Pattern scale'),profile.scale],
      [t('directionSurface','Sens de pose','Application direction'),axes[profile.direction]],
      [t('repeat','Raccords','Repeat axes'),axes[profile.repeat]]
    ]:[]),
    [t('appearance','Matériaux et couleurs','Materials and colors'),item.appearance],
    [t('size','Dimensions','Dimensions'),item.dimensions],
    [t('anchor','Emplacement et repère','Position and landmark'),item.anchor||item.placement],
    [t('direction','Orientation','Orientation'),item.orientation],
    [t('distance','Distance estimée','Estimated distance'),item.distance]
  ];
  return createPortal(<dialog ref={ref} aria-label={title} onCancel={onClose}
    className="set-object-sheet m-auto max-h-[92dvh] w-[94vw] max-w-5xl overflow-y-auto overscroll-contain rounded-xl border border-white/20 bg-[#16181b] text-white backdrop:bg-black/80">
    <style>{`@media print {
      body:has(>dialog.set-object-sheet[open]) > :not(.set-object-sheet),.set-object-sheet button { display:none!important }
      dialog.set-object-sheet[open] { position:static; width:100%; max-height:none; overflow:visible; border:none; }
      .set-object-sheet,.set-object-sheet * { color:black!important; background:white!important; border-color:#ccc!important; }
      .set-object-sheet header {position:static}
      .set-object-sheet figure,.set-object-sheet dl div {break-inside:avoid}
      .set-object-sheet section > div {grid-template-columns:3fr 2fr}
      .set-object-sheet dl {grid-template-columns:1fr 1fr}
      .set-object-sheet figure div[style] {border-color:#00867d!important; background:transparent!important}
      .set-object-sheet::backdrop {background:white}
    }`}</style>
    <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-white/10 bg-[#16181b] p-4">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold uppercase tracking-widest text-teal-300">{title}</p>
        <h2 className="break-words text-xl font-semibold">{item.name}</h2>
      </div>
      <button type="button" className="flex items-center gap-2 rounded border border-white/30 p-2" onClick={()=>window.print()}>
        <Printer size={18}/>{t('print','Imprimer','Print')}
      </button>
      <button type="button" className="p-2" onClick={onClose} aria-label={t('close','Fermer','Close')}><X/></button>
    </header>
    <section className="space-y-5 p-4">
      <Images item={item} source={source} t={t} large/>
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {fields.map(([label,value])=><div key={label} className="min-w-0 border-t border-white/15 pt-2">
          <dt className="text-sm font-semibold text-teal-200">{label}</dt>
          <dd className="whitespace-pre-wrap break-words">{value||'—'}</dd>
        </div>)}
      </dl>
    </section>
  </dialog>,document.body);
}

export default function SetObjectSheet({item,source,prepareCrop,onBoard,matches,disabled}) {
  const [open,setOpen]=useState(false);
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('setdesigner.objectSheet.'+key,{fr,en});
  const title=t('title','Fiche technique','Technical sheet');
  if(!validBox(item.bbox))return <p className="text-sm text-red-200">{t('invalid','Vérifiez les limites du cadre.','Check the crop bounds.')}</p>;
  return <>
    <button type="button" aria-haspopup="dialog" onClick={()=>setOpen(true)}
      className="flex w-full items-center justify-between rounded border border-teal-300/40 px-3 py-2 text-sm font-semibold text-teal-200">
      {title}<Maximize2 size={16}/>
    </button>
    <Images key={source} item={item} source={source} t={t}/>
    <SetObjectBoard item={item} source={source} prepareCrop={prepareCrop} onBoard={onBoard} matches={matches} disabled={disabled}
      preview={<Images item={item.board?{...item,image_url:item.board.crop}:item} source={source} t={t}/>}/>
    {open&&<SheetDialog item={item} source={source} t={t} title={title} onClose={()=>setOpen(false)}/>}
  </>;
}
