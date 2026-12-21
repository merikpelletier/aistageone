import React,{useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Copy,ClipboardPaste} from 'lucide-react';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {pasteObjectReference} from '@/lib/setObjectBoard';
import {ObjectPlacement} from './SetInventory';

function PasteDialog({copy,item,onApply,close,t}) {
  const ref=useRef(null);
  const [patch,setPatch]=useState(()=>pasteObjectReference(copy,item));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useLayoutEffect(()=>{
    const el=ref.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  const apply=async()=>{
    setBusy(true);
    try{
      await onApply(patch);
      close();
    }catch(e){
      setError(e.message||t('failed','Impossible de coller la référence.','Unable to paste the reference.'));
      setBusy(false);
    }
  };
  const title=t('adjust','Ajuster la copie','Adjust copy');
  return createPortal(<dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)close();}}
    className="m-auto max-h-[92dvh] w-[94vw] max-w-3xl overflow-y-auto overscroll-contain rounded-xl border border-white/20 bg-[#16181b] text-white backdrop:bg-black/80">
    <h2 className="px-4 pt-4 text-lg font-bold">{title}</h2>
    <div className="grid items-start gap-4 p-4 md:grid-cols-2">
      <div className="min-w-0 space-y-3 md:sticky md:top-4">
        <p className="break-words font-semibold text-teal-200">{copy.name} → {item.name}</p>
        <img src={copy.image_url} alt={copy.name} className="max-h-56 w-full rounded bg-black object-contain"/>
        <p className="text-sm text-white/80">{t('help','Le nom, le cadrage et la position de la destination sont conservés. Les ajustements ne changent pas l’original.','The destination keeps its name, frame and position. Adjustments leave the original unchanged.')}</p>
      </div>
      <fieldset disabled={busy} className="min-w-0">
        <ObjectPlacement expanded item={{...item,...patch}} onChange={change=>setPatch(prev=>({...prev,...change}))}/>
      </fieldset>
    </div>
    <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t border-white/15 bg-[#16181b] p-3 text-sm">
      {error&&<p role="alert" className="w-full text-red-200">{error}</p>}
      <button type="button" disabled={busy} className="p-2" onClick={close}>{t('cancel','Annuler','Cancel')}</button>
      <button type="button" disabled={busy} className="rounded bg-[#23c7be] px-3 py-2 font-bold text-black disabled:opacity-50" onClick={apply}>
        {t('apply','Appliquer la copie','Apply copy')}
      </button>
    </div>
  </dialog>,document.body);
}

export default function SetReferenceClipboard({item,copy,onCopy,onApply,disabled}) {
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('setdesigner.clipboard.'+key,{fr,en});
  const [open,setOpen]=useState(false);
  const button='flex min-h-10 items-center gap-2 rounded border border-white/20 px-2 py-2 text-xs text-white hover:bg-white/10 disabled:opacity-50';
  const same=copy?.id===item.id;
  return <div className="flex flex-wrap gap-2">
    <button type="button" disabled={disabled} onClick={onCopy} className={button}>
      <Copy size={15}/>{same?t('again','Copier à nouveau','Copy again'):t('copy','Copier la référence','Copy reference')}
    </button>
    {copy&&!same&&<button type="button" aria-haspopup="dialog" disabled={disabled} onClick={()=>setOpen(true)}
      className={button+' border-teal-300/50'}>
      <ClipboardPaste size={15} className="shrink-0 text-teal-200"/>
      <span className="break-words">{t('paste','Coller sur cet objet','Paste onto this object')} · {copy.name}</span>
    </button>}
    {open&&<PasteDialog item={item} copy={copy} onApply={onApply} close={()=>setOpen(false)} t={t}/>}
  </div>;
}
