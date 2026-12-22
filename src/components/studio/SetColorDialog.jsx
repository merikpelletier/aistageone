import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {X} from 'lucide-react';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {colorMatch,colorSource,gradePng,neutralGrade,renderGrade,sampleImage} from '@/lib/setColor';

const button='rounded border border-white/25 px-3 py-2 text-sm font-semibold hover:border-teal-300 disabled:opacity-40 aria-pressed:bg-teal-300/20 aria-pressed:text-teal-200';

export default function SetColorDialog({source,original,initial,viewTitle,referenceTitle,master=false,onClose,onApply,saveError}){
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('setdesigner.color.'+key,{fr,en});
  const dialog=useRef(null),canvas=useRef(null),lock=useRef(false);
  const [data,setData]=useState(null);
  const [settings,setSettings]=useState(initial||neutralGrade);
  const [compare,setCompare]=useState('after');
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [error,setError]=useState('');
  const [ratio,setRatio]=useState(50);
  const changed=Object.values(settings).some(v=>v!==0);
  const title=t('title','Corriger les couleurs','Correct colors');
  useLayoutEffect(()=>{
    const node=dialog.current;
    node.showModal();
    return ()=>node.close();
  },[]);
  useEffect(()=>{
    let active=true;
    (async()=>{
      const image=await colorSource(source);
      if(!active)return;
      const preview=sampleImage(image,1280);
      let match=null;
      if(original&&original!==source){
        try{
          const reference=await colorSource(original);
          if(!active)return;
          match=colorMatch(preview.data,sampleImage(reference,1280).data);
        }catch{/* Manual controls remain available without an accessible original. */}
      }
      if(active)setData({image,preview,match});
    })().catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[source,original]);
  useLayoutEffect(()=>{
    if(!data||!canvas.current)return;
    const id=requestAnimationFrame(()=>renderGrade(canvas.current,data.preview,settings,data.match));
    return ()=>cancelAnimationFrame(id);
  },[data,settings]);
  const controls=[
    ['temperature',t('temp','Température · froid / chaud','Temperature · cool / warm')],
    ['tint',t('tint','Teinte · vert / magenta','Tint · green / magenta')],
    ['exposure',t('exposure','Exposition','Exposure')],
    ['contrast',t('contrast','Contraste','Contrast')],
    ['saturation',t('saturation','Saturation','Saturation')],
    ['blacks',t('blacks','Noirs','Blacks')],
    ['highlights',t('highlights','Hautes lumières','Highlights')],
    ['haze',t('haze','Réduction du voile','Dehaze')]
  ];
  const slider=([key,label])=><label key={key} className="block text-sm">
    <span className="flex justify-between gap-2"><span>{label}</span><output className="tabular-nums text-teal-200">{settings[key]}{key==='match'?' %':''}</output></span>
    <input aria-label={label} className="block h-6 w-full cursor-pointer accent-teal-400" type="range" min={key==='match'||key==='haze'?0:-100}
      max="100" value={settings[key]} onChange={e=>{setSettings({...settings,[key]:Number(e.target.value)});if(compare==='original'||compare==='before')setCompare('after');}}/>
  </label>;
  async function apply(){
    if(lock.current||!data)return;
    lock.current=true;setBusy(true);setError('');
    try{
      const blob=await gradePng(data.image,settings,data.match);
      if(await onApply(blob,settings))onClose();
      else setError(t('confirm','Enregistrement non confirmé. Tes réglages sont conservés ici.','Save unconfirmed. Your settings are still available here.'));
    }catch(e){setError(t('saveFailed','Correction non enregistrée.','Correction not saved.')+' '+e.message);}
    finally{setBusy(false);lock.current=false;}
  }
  return createPortal(<dialog ref={dialog} aria-label={title} onCancel={e=>{e.preventDefault();if(!lock.current)onClose();}}
    className="m-auto max-h-[95dvh] w-[96vw] max-w-7xl overflow-y-auto overscroll-contain rounded-xl border border-white/20 bg-[#17191d] text-white backdrop:bg-black/85">
    <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-white/10 bg-[#17191d] px-4 py-3">
      <h2 className="flex-1 text-lg font-bold">{viewTitle||title}</h2>
      <span className="text-xs font-semibold text-teal-200">{t('free','Sans crédits','No credits')}</span>
      <button type="button" disabled={busy} onClick={onClose} aria-label={t('close','Fermer','Close')}><X/></button>
    </header>
    {!data?<p role="status" className="p-5">{failed?t('fail','Image inaccessible.','Image unavailable.'):t('load','Préparation de l’aperçu…','Preparing preview…')}</p>:
    <div className="grid items-start gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <section className="sticky top-14 z-10 min-w-0 space-y-2 bg-[#17191d] pb-2 lg:top-16">
        <div className="flex flex-wrap gap-1">
          {[[ 'after',t('after','Correction','Correction')],['split',t('split','Avant / après','Before / after')],['before',t('before','Avant','Before')],
            ...(data.match?[['original',referenceTitle||t('original','Original','Original')]]:[])].map(([key,label])=>
            <button key={key} type="button" className={button+' px-2'} aria-pressed={compare===key} onClick={()=>setCompare(key)}>{label}</button>)}
        </div>
        <div className="relative overflow-hidden rounded bg-black">
          <canvas ref={canvas} aria-label={title} className="block max-h-[32dvh] w-full object-contain lg:max-h-[68dvh]"/>
          {compare!=='after'&&<img src={compare==='original'?original:source} className="absolute inset-0 h-full w-full object-contain" alt=""
            style={compare==='split'?{clipPath:'inset(0 '+(100-ratio)+'% 0 0)'}:undefined}/>}
          {compare==='split'&&<div className="absolute inset-y-0 border-l border-white" style={{left:ratio+'%'}}/>}
        </div>
        {compare==='split'&&<input className="block w-full accent-teal-400" type="range" aria-label={t('divide','Séparation','Divider')} value={ratio} onChange={e=>setRatio(Number(e.target.value))}/>}
      </section>
      <fieldset disabled={busy} className="min-w-0 space-y-2">
        {data.match?<div className="space-y-2 rounded border border-teal-300/30 bg-teal-300/5 p-3">
          <button type="button" className={button+' w-full text-teal-200'} onClick={()=>{setSettings({...settings,match:85});setCompare('split');}}>
            {viewTitle?t('matchMain','Harmoniser avec le plan principal','Match main view colors'):t('auto','Harmoniser avec l’original','Match original colors')}
          </button>
          {slider(['match',t('strength','Intensité','Strength')])}
        </div>:<p className="text-xs text-white/70">{t('manual','Réglages manuels disponibles. Aucune image d’origine distincte accessible.','Manual controls available. No separate original available.')}</p>}
        {controls.map(slider)}
        <button type="button" className={button} onClick={()=>{setSettings(neutralGrade);setCompare('after');}}>{t('reset','Réinitialiser','Reset')}</button>
        <p className="text-xs text-white/70">{viewTitle?t('viewHelp','Enregistre le décor après application. La version précédente reste disponible.','Save the set after applying. The previous version remains available.'):master?t('keep','Le maître précédent reste dans l’historique.','The previous master stays in history.'):t('draft','Le résultat reste à valider dans la passe.','Approve the result separately in the pass.')}</p>
        <button type="button" className="w-full rounded bg-teal-300 px-3 py-3 font-bold text-black disabled:opacity-40"
          disabled={!changed||compare==='original'||compare==='before'} onClick={apply}>
          {busy?t('saving','Traitement…','Processing…'):viewTitle?t('applyView','Appliquer à cette vue','Apply to this view'):master?t('save','Enregistrer comme maître','Save as master'):t('apply','Appliquer à cet essai','Apply to this attempt')}
        </button>
        {(error||saveError)&&<p role="alert" className="text-sm text-red-200">{error} {saveError}</p>}
      </fieldset>
    </div>}
  </dialog>,document.body);
}
