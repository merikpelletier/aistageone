import { useAiPriceQuote } from '@/hooks/useAiPriceQuote';
import ShotExpression,{renderExpression} from './ShotExpression.jsx';
import { createPortal } from 'react-dom';
import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { adjustmentFingerprint, adjustmentPrompt, adjustmentTarget } from './storyImageAdjustment.js';

import StoryImageFileActions from './StoryImageFileActions.jsx';
import { useStudioTranslation } from '@/lib/useStudioTranslation';

const button = 'border border-white/10 px-3 py-2.5 text-xs font-black transition-colors disabled:opacity-40';

export default function StoryImageAdjustment({ expressions, review, userEmail, imageName = 'FotoPlay', segment, ratio, panelRatio, price: fallbackPrice, shotPricing = false, busy, setBusy, onApply, referenceImages = [] }) {
  const t = useStudioTranslation();
  const [targetIndex, setTargetIndex] = useState(review ? null : undefined);
  const actors=expressions?.actors||[];
  const [actorId,setActorId]=useState(review?.candidate?.face?.id || expressions?.selected || (actors.length===1 ? actors[0].id : null));
  const actor=actors.find(a=>a.id===actorId);
  const [box,setBox]=useState(review?.candidate?.face?.box || actor?.box);
  const [instruction, setInstruction] = useState(review?.candidate?.instruction || actor?.text || '');
  const [reference, setReference] = useState(review?.candidate?.reference || '');
  const [local,setLocal]=useState(null);
  const candidate=review ? review.candidate : local;
  const setCandidate=review ? review.update : setLocal;
  const L=(key,fr,en)=>t('scenorama.compare.'+key,{fr,en});
  useEffect(()=>{
    if(review?.bar && candidate) review.bar.scrollIntoView({block:'nearest'});
  },[review?.bar,candidate]);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const alive = useRef(true);
  const latest = useRef({ segment, ratio, onApply });
  latest.current = { segment, ratio, onApply };
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const target = targetIndex === undefined ? null : adjustmentTarget(segment, targetIndex);
  const { quote, loading } = useAiPriceQuote({
    service: 'generate-image', kind: 'image', enabled: shotPricing && !!target,
    input: { prompt: instruction.trim(), resolution: '2K', aspect_ratio: expressions ? '1:1' : ratio },
  });
  const price = shotPricing
    ? (!loading && quote?.model_key && Number(quote.credits) > 0 ? Number(quote.credits) : null)
    : fallbackPrice;
  const unavailable = shotPricing && price == null;
  const original = target && segment.image_adjustments?.[target.key]?.original;
  const open = (index) => { setTargetIndex(index); setInstruction(''); setReference(''); setCandidate(null); setError(''); };
  const close = () => { if (!pending.current) setTargetIndex(undefined); };
  useEffect(() => {
    if (!target || review) return undefined;
    const escape = (event) => { if (event.key === 'Escape' && !pending.current) setTargetIndex(undefined); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [targetIndex]);

  const generate = async () => {
    if (unavailable || pending.current || busy || !target || !instruction.trim()) return;
    pending.current = true; setError(''); setBusy(`${segment.id}-adjust`);
    const fingerprint = adjustmentFingerprint(segment, ratio);
    try {
      const face=expressions ? {...actor,box} : null;
      const response = face ? await renderExpression(target.url,face,instruction.trim(),expressions.prepare,t,quote) :
        await base44.integrations.Core.GenerateImage({
        ...(shotPricing && {model_key: quote.model_key, max_credits: price, resolution: '2K'}),
        prompt: adjustmentPrompt(instruction, Boolean(reference)),
        reference_image_urls: [target.url, ...(reference && reference !== target.url ? [reference] : [])],
        aspect_ratio: targetIndex === null ? ratio : panelRatio,
      });
      if (!response?.file_url) throw new Error(t('fotoplay.adjust.error_no_image', 'No adjusted image was returned.'));
      if (!alive.current && !review) return;
      setCandidate({ url: response.file_url, fingerprint, target, instruction: instruction.trim(), reference:face?.reference||reference, face });
    } catch (failure) { if (alive.current) setError(failure.message || t('fotoplay.adjust.error_generate', 'Image adjustment failed.')); }
    finally { pending.current = false; setBusy(''); }
  };

  const apply = async (restore = false) => {
    if (pending.current || busy || (!restore && !candidate)) return;
    pending.current = true; setError(''); setBusy(`${segment.id}-adjust-save`);
    try {
      const fingerprint = restore ? adjustmentFingerprint(segment, ratio) : candidate.fingerprint;
      if (adjustmentFingerprint(latest.current.segment, latest.current.ratio) !== fingerprint) throw new Error(t('fotoplay.adjust.error_changed', 'The image or its settings changed. Close this window and adjust the current image.'));
      await latest.current.onApply({ ...(candidate || {}), target, restore, fingerprint });
      if (review) setCandidate(null);
      else if (alive.current) { setTargetIndex(undefined); setCandidate(null); }
    } catch (failure) { if (alive.current) setError(failure.message || t('fotoplay.adjust.error_save', 'Unable to save the adjustment. Your candidate is still available here.')); }
    finally { pending.current = false; setBusy(''); }
  };

  const applyManualUpload = async (uploadedUrl, uploadTarget) => {
    if (pending.current) return;
    pending.current = true; setError(''); setBusy(`${segment.id}-adjust-save`);
    try {
      const fingerprint = adjustmentFingerprint(latest.current.segment, latest.current.ratio);
      if (adjustmentFingerprint(segment, ratio) !== fingerprint) throw new Error(t('fotoplay.adjust.error_changed', 'The image or its settings changed. Close this window and adjust the current image.'));
      await latest.current.onApply({ url: uploadedUrl, target: uploadTarget, instruction: 'Manual upload replacement', reference: '', restore: false, fingerprint });
    } catch (failure) { if (alive.current) setError(failure.message || t('fotoplay.adjust.error_upload', 'Unable to save the uploaded image. The original image was kept.')); throw failure; }
    finally { pending.current = false; setBusy(''); }
  };

  const panels = segment.visual_format === 'comic' ? (segment.comic_panels || []).slice(0, segment.comic_panel_count || 3) : [];
  if (!segment.image_url && !panels.some((panel) => panel.image_url)) return null;

  if(expressions && !candidate) return <ShotExpression {...{review,actors,actor,box,setBox,instruction,setInstruction,generate,busy,error,price,L,button}}
    choose={a=>{setActorId(a.id);setBox(a.box);setInstruction(a.text);setError('')}}/>;
  if (review && candidate) {
    const mode=button+' rounded px-3 py-1.5 aria-pressed:bg-[#23c7be] aria-pressed:text-black hover:border-teal-300';
    return <section className="space-y-3 text-sm" data-shot-review="">
      {candidate.face && <p className="text-teal-100">{candidate.face.name} · {candidate.instruction}</p>}
      {review.bar && createPortal(
        <div className="my-2 flex flex-wrap items-center justify-center gap-2 text-white" data-shot-compare="">
          <button type="button" aria-pressed={!review.after} className={mode} onClick={()=>review.showAfter(false)}>{L('before','Avant','Before')}</button>
          <button type="button" aria-pressed={review.after} className={mode} onClick={()=>review.showAfter(true)}>{L('after','Après','After')}</button>
          <span className="text-xs text-teal-100" role="status">{!review.after ? L('current','Image actuelle','Current image') :
            review.broken ? L('failed','Image inaccessible','Image unavailable') : review.ready ?
            L('pending','Proposition non appliquée','Not applied yet') : L('loading','Chargement…','Loading…')}</span>
        </div>,review.bar)}
      <div className="grid gap-2">
        <button type="button" className={button+' rounded bg-[#23c7be] text-black'} disabled={!!busy || !review.ready || !review.after}
          onClick={()=>apply()}>{t('fotoplay.adjust.accept',{fr:'Accepter cette image',en:'Accept this image'})}</button>
        <button type="button" className={button+' rounded bg-white/5'} disabled={!!busy} onClick={()=>{setCandidate(null);setError('')}}>
          {t('fotoplay.adjust.discard',{fr:'Écarter l’image proposée',en:'Discard candidate'})}</button>
      </div>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      <a href={candidate.url} target="_blank" rel="noreferrer" className="block text-xs text-teal-200 underline">{L('open','Ouvrir la proposition en pleine taille','Open full-size proposal')}</a>
      <StoryImageFileActions url={candidate.url} userEmail={userEmail} name={imageName} ratio={ratio}/>
      <p className="text-xs text-white/70">{L('free','Comparer et accepter ne coûte aucun crédit.','Comparing and accepting use no credits.')}</p>
      <details><summary className="cursor-pointer text-xs text-teal-200">{L('new','Autre correction','Another adjustment')}</summary>
        <textarea className="my-2 w-full bg-black/40 p-2 text-sm" rows={4} value={instruction} maxLength={4000}
          onChange={e=>setInstruction(e.target.value)} aria-label={L('instruction','Consigne','Instruction')}/>
        <button type="button" className={button} disabled={unavailable||!!busy||!instruction.trim()} onClick={generate}>
          {L('generate','Générer une autre proposition','Generate another proposal')} · {price??'—'} {L('credits','crédits','credits')}
        </button>
      </details>
    </section>;
  }
  if (target) return <section className="bg-[#111418] text-white" aria-labelledby="adjust-image-title">
    {!review && <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-white/10 bg-[#111418] px-4 py-3">
      <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[.16em] text-[#23c7be]">{t('fotoplay.page.tool', 'FotoPlay tool')}</p><h3 id="adjust-image-title" className="mt-1 truncate text-lg font-black">{targetIndex === null ? t('fotoplay.adjust.image', 'Adjust image') : `${t('fotoplay.adjust.panel', 'Adjust panel')} ${targetIndex + 1}`}</h3></div>
      <button type="button" onClick={close} disabled={Boolean(busy)} className={`${button} shrink-0 bg-[#1c2025] text-white hover:border-[#23c7be]`}>{t('fotoplay.adjust.back', 'Back')}</button>
    </div>}
    <div className={review?"space-y-3":"space-y-4 p-4"}>
      {review ? <details>
        <summary className="cursor-pointer text-xs text-teal-200">{L('files','Fichier de l’image actuelle','Current image file')}</summary>
        <StoryImageFileActions url={target.url} userEmail={userEmail} name={`${imageName} - Current image`} ratio={targetIndex === null ? ratio : panelRatio} onUploaded={(uploadedUrl) => applyManualUpload(uploadedUrl, target)} />
      </details> : <figure>
        <figcaption className="mb-2 text-xs font-semibold text-white/65">{t('fotoplay.adjust.current', 'Current image')}</figcaption>
        <div className="flex max-h-[260px] min-h-[180px] w-full items-center justify-center overflow-hidden border border-white/10 bg-black"><img src={target.url} alt={t('fotoplay.adjust.current', 'Current image')} className="max-h-[260px] max-w-full object-contain" /></div>
        <StoryImageFileActions url={target.url} userEmail={userEmail} name={`${imageName} - Current image`} ratio={targetIndex === null ? ratio : panelRatio} onUploaded={(uploadedUrl) => applyManualUpload(uploadedUrl, target)} />
      </figure>}
      {candidate && <figure>
        <figcaption className="mb-2 text-xs font-black text-[#23c7be]">{t('fotoplay.adjust.candidate', 'Adjusted candidate · not yet applied')}</figcaption>
        <div className="flex max-h-[260px] min-h-[180px] w-full items-center justify-center overflow-hidden border border-[#23c7be]/45 bg-black"><img src={candidate.url} alt={t('fotoplay.adjust.candidate', 'Adjusted candidate · not yet applied')} className="max-h-[260px] max-w-full object-contain" /></div>
        <StoryImageFileActions url={candidate.url} userEmail={userEmail} name={`${imageName} - Adjusted image`} ratio={targetIndex === null ? ratio : panelRatio} />
        <a href={candidate.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#23c7be] underline">{t('fotoplay.adjust.open_candidate', 'Open candidate')}</a>
      </figure>}

      <div>
        <label htmlFor="image-adjustment-instruction" className="text-xs font-black uppercase tracking-[.08em] text-white/75">{t('fotoplay.adjust.what_change', {fr:'Que veux-tu modifier ?',en:'What should change?'})}</label>
        <textarea autoFocus id="image-adjustment-instruction" disabled={Boolean(busy)} value={instruction} onChange={(event) => setInstruction(event.target.value)} rows={4} maxLength={4000} placeholder={t('fotoplay.adjust.placeholder', {fr:'Décris le détail à modifier et ce qui doit rester identique.',en:'Describe the change and what should stay the same.'})} className="mt-2 w-full resize-y border border-white/15 bg-[#20242a] p-3 text-sm text-white placeholder:text-white/35 focus:border-[#23c7be] focus:outline-none" />
      </div>

      {referenceImages.length > 0 && <div><p className="text-xs text-white/55">{t('fotoplay.adjust.reference', {fr:'Référence facultative',en:'Optional detail reference'})}</p><div className="mt-2 flex gap-2 overflow-x-auto pb-1"><button type="button" disabled={Boolean(busy)} onClick={() => setReference('')} className={`${button} shrink-0 ${!reference ? 'border-[#23c7be] bg-[#23c7be] text-black' : 'bg-[#1c2025] text-white hover:border-[#23c7be]'}`}>{t('fotoplay.adjust.none', {fr:'Aucune',en:'None'})}</button>{referenceImages.filter((url) => url !== target.url).map((url, index) => <button type="button" key={url} disabled={Boolean(busy)} aria-label={`${t('fotoplay.adjust.use_detail', 'Use detail reference')} ${index + 1}`} aria-pressed={reference === url} onClick={() => setReference(url)} className={`shrink-0 border-2 ${reference === url ? 'border-[#23c7be]' : 'border-white/10'}`}><img src={url} alt={`${t('fotoplay.adjust.detail', 'Detail reference')} ${index + 1}`} className="h-16 w-20 object-contain" /></button>)}</div></div>}

      <p className="text-[11px] leading-relaxed text-white/45">{t('fotoplay.adjust.price_intro', {fr:'Chaque proposition coûte',en:'Each generated candidate uses'})} {price ?? t('fotoplay.adjust.price_fallback', {fr:'le tarif de génération configuré',en:'the configured image-generation price'})}{price != null ? ' ' + t('fotoplay.adjust.credits', {fr:'crédits',en:'credits'}) : ''}. {t('fotoplay.adjust.price_outro', {fr:'Accepter ou restaurer ne coûte aucun crédit.',en:'Accepting or restoring does not generate another image.'})}</p>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      <div className="grid gap-2"><button type="button" disabled={unavailable || Boolean(busy) || !instruction.trim()} onClick={generate} className={`${button} w-full border-[#23c7be] bg-[#23c7be] text-black hover:bg-[#39d7ce]`}>{busy === `${segment.id}-adjust` ? t('fotoplay.adjust.generating', {fr:'Génération…',en:'Generating adjustment…'}) : t('fotoplay.adjust.generate', {fr:'Générer la correction',en:'Generate adjustment'})}</button>{candidate && <><button type="button" disabled={Boolean(busy)} onClick={() => apply()} className={`${button} w-full border-white/15 bg-white text-black hover:bg-white/90`}>{t('fotoplay.adjust.accept', 'Accept this image')}</button><button type="button" disabled={Boolean(busy)} onClick={() => setCandidate(null)} className={`${button} w-full bg-[#1c2025] text-white hover:border-[#23c7be]`}>{t('fotoplay.adjust.discard', 'Discard candidate')}</button></>}{original && <button type="button" disabled={Boolean(busy)} onClick={() => apply(true)} className={`${button} w-full bg-[#1c2025] text-white hover:border-[#23c7be]`}>{t('fotoplay.adjust.restore', 'Restore original')}</button>}</div>
    </div>
  </section>;

  return <section className="border border-white/10 bg-[#111418] p-4 text-white">
    <h4 className="font-black text-[#23c7be]">{t('fotoplay.adjust.title', 'Adjust an existing image')}</h4>
    <p className="mt-1 text-xs text-white/55">{t('fotoplay.adjust.description', 'Choose an image, describe a correction, then review it before replacing the original.')}</p>
    <div className="mt-3 flex flex-wrap gap-3">
      {segment.visual_format !== 'comic' && segment.image_url && <button type="button" disabled={Boolean(busy)} onClick={() => open(null)} className={`${button} border-[#23c7be] bg-[#23c7be] text-black hover:bg-[#39d7ce]`}>{t('fotoplay.adjust.image', 'Adjust image')}</button>}
      {panels.map((panel, index) => panel.image_url && <button key={panel.id || index} type="button" disabled={Boolean(busy)} onClick={() => open(index)} className={`${button} flex items-center gap-3 bg-[#1c2025] text-white hover:border-[#23c7be]`}><img src={panel.image_url} alt="" className="h-14 w-20 object-cover object-center" />{t('fotoplay.adjust.panel', 'Adjust panel')} {index + 1}</button>)}
    </div>
  </section>;
}
