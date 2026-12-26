import {sharedLodge} from '@/lib/scenoramaLodge';
import MimAudience from '@/components/MimAudience';
import { mimUrl } from '@/lib/mimDistribution';
import { MimLink } from './mobile/MimDistribution';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { rightsContent } from '@/lib/mimRights';
import { MimCommunityTools } from './MimAuthorPanel';
import ScenoramaLodge from './ScenoramaLodge';
import MimMusicSettings from './MimMusicSettings';
import MimAuthorSettings from './MimAuthorSettings';
import { authorOptions, withAuthor } from '@/lib/mimAuthor';
import {mim,MimHistory} from '@/components/MimRegistry';
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload, Loader2 } from 'lucide-react';
import { base44, supabase } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import AtelierAssetPicker from '@/components/atelier/AtelierAssetPicker';
import { toast } from 'sonner';
import DossierAppearanceEditor from '@/components/DossierAppearanceEditor';
import { useStudioTranslation } from '@/lib/useStudioTranslation';

export default function MemberDossierEditor({ dossier = null, userEmail, onClose, onSaved, embedded = false }) {
  const qc = useQueryClient();
  const t = useStudioTranslation();
  const [lodgeBusy,setLodgeBusy] = useState(false);
  const [musicBusy,setMusicBusy] = useState(false);
  const [posterBusy,setPosterBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [decision, setDecision] = useState(null);
  const [missingRights, setMissingRights] = useState(false);
  const rightsInput = React.useRef(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [ratingReasonsInput, setRatingReasonsInput] = useState((dossier?.rating_reasons || []).join(', '));
  const [audioLanguagesInput, setAudioLanguagesInput] = useState((dossier?.audio_languages || []).join(', '));
  const [subtitleLanguagesInput, setSubtitleLanguagesInput] = useState((dossier?.subtitle_languages || []).join(', '));
  const [form, setForm] = useState(() => ({
    title: dossier?.title || '',
    subtitle: dossier?.subtitle || '',
    description: dossier?.description || '',
    author_name: dossier?.author_name || '',
    category: dossier?.category || '',
    class: dossier?.class || 'Videos',
    access_level: dossier?.access_level || 'public',
    status: dossier?.status || 'draft',
    cover_image: dossier?.cover_image || '',
    cover_image_landscape: dossier?.cover_image_landscape || '',
    cover_video: dossier?.cover_video || '',
    cover_video_landscape: dossier?.cover_video_landscape || '',
    audio_languages: dossier?.audio_languages || [],
    subtitle_languages: dossier?.subtitle_languages || [],
    first_publication_date: dossier?.first_publication_date || '',
    official_registration_reference: dossier?.official_registration_reference || '',
    rating_reasons: dossier?.rating_reasons || [],
    content_rating: dossier?.content_rating || null,
    access_model: dossier?.access_model || 'free',
    original_language: dossier?.original_language || '',
    default_language: dossier?.default_language || '',
    public_promo_confirmed: Boolean(dossier?.public_promo_confirmed),
    hide_text_on_cover: Boolean(dossier?.hide_text_on_cover),
    mobile_enabled: Boolean(dossier?.mobile_enabled),
    mobile_public_id: dossier?.mobile_public_id || null,
    appearance: dossier?.appearance || null,
    mobile_app_name: dossier?.mobile_app_name || '',
    mobile_icon_192: dossier?.mobile_icon_192 || '',
    mobile_icon_512: dossier?.mobile_icon_512 || '',
  }));

  const [author, setAuthor] = useState(() => authorOptions(dossier?.appearance?.mimAuthor,dossier?.mobile_public_id));
  const original = React.useRef({ form, ratingReasonsInput, audioLanguagesInput, subtitleLanguagesInput });
  const { data: categories = [] } = useQuery({
    queryKey: ['dossierCategories'],
    queryFn: () => base44.entities.DossierCategory.list('name'),
  });

  const { data: dossierClasses = [] } = useQuery({
    queryKey: ['dossierClasses'],
    queryFn: () => base44.entities.DossierClass.list('order'),
  });

  const classOptions = dossierClasses.length ? dossierClasses.map(item => item.name) : ['Videos', 'Story', 'Assets', 'Kits', 'Merchandise'];

  const [holder,setHolder]=useState(null);
  const [audit,setAudit]=useState(null);
  const registry=useQuery({
    queryKey:['mimRegistry',userEmail,dossier?.id],
    enabled:Boolean(dossier?.id && (form.mobile_enabled || dossier.mobile_public_id || showAdvanced)),
    queryFn:()=>mim('history',dossier.id),retry:1,refetchOnMount:'always',gcTime:0,
  });
  const review=useMutation({
    mutationFn:async data=>{

      try {
        const report=await mim('check',dossier?.id,{form:rightsContent(data)});
        setAudit(report);
        return report;
      } catch {
        setAudit(null);
        throw new Error(t('MIM unavailable',{fr:'Contrôle indisponible. Réessayez ou enregistrez en brouillon.',en:'Check unavailable. Retry or save a draft.'}));
      }
    }
  });

  const authorOnly = dossier?.id && dossier.updated_date && form.mobile_enabled && holder === null && !decision?.checked &&
    JSON.stringify(author) !== JSON.stringify(authorOptions(dossier.appearance?.mimAuthor,dossier.mobile_public_id)) &&
    JSON.stringify(original.current) === JSON.stringify({ form, ratingReasonsInput, audioLanguagesInput, subtitleLanguagesInput });
  const needsConfirmation = form.mobile_enabled && form.status === 'published' && !authorOnly;
  const contentKey = JSON.stringify(rightsContent(form));
  const revision = registry.data?.revision;
  const savedAt = !registry.isError && contentKey === JSON.stringify(rightsContent(original.current.form))
    ? registry.data?.confirmedAt : null;
  const currentDecision = decision?.revision === revision && decision?.contentKey === contentKey ? decision : null;
  const rightsConfirmed = currentDecision ? currentDecision.checked : Boolean(savedAt);
  const loadingRights = Boolean(dossier?.id && registry.isLoading);
  const rightsReminder = t('mim.rights.reminder',{fr:'Pour publier, confirmez que vous avez les autorisations nécessaires.',en:'To publish, confirm that you have the required permissions.'});
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (needsConfirmation && (loadingRights || !rightsConfirmed)) {
        setMissingRights(true);
        rightsInput.current?.focus();
        rightsInput.current?.scrollIntoView({block:'center'});
        return null;
      }
      let appearance;
      try { appearance = withAuthor(form.appearance, author); }
      catch { throw Error(t('mim.author.invalid',{fr:'Vérifiez les liens de la publication (http ou https).',en:'Check publication links (http or https).'})); }
      const prepareContact = async () => {
        if (form.mobile_enabled && author.enabled && (author.message || author.salon)) {
          try { await mim('author',dossier?.id,{operation:'prepare'}); }
          catch { throw Error(t('mim.author.contactError',{fr:'Impossible de connecter la messagerie privée. Réessayez.',en:'Could not connect private messaging. Please retry.'})); }
        }
      };
      // A profile-only edit must not publish, issue a certificate or replace a newer theme.
      if (authorOnly) {
        await prepareContact();
        const { data: saved, error } = await supabase.from('dossier').update({ appearance })
          .eq('id', dossier.id).eq('updated_date', dossier.updated_date).select('*').maybeSingle();
        if (error || !saved) throw Error(t('mim.author.reload',{fr:'Enregistrement impossible. Rouvrez le dossier et réessayez.',en:'Unable to save. Reopen the dossier and try again.'}));
        return { saved };
      }
      if (appearance?.scenoramaLodge) appearance = {...appearance, scenoramaLodge:sharedLodge(appearance.scenoramaLodge)};
      const now = new Date();
      const data = {
        ...form,
        appearance,
        rating_reasons: languageList(ratingReasonsInput),
        audio_languages: languageList(audioLanguagesInput),
        subtitle_languages: languageList(subtitleLanguagesInput),
        first_publication_date: form.first_publication_date || null,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        description: form.description.trim(),
        author_name: form.author_name.trim(),
        submitted_by_email: dossier?.submitted_by_email || userEmail,
        submitted_at: dossier?.submitted_at || now.toISOString(),
        order: dossier?.order ?? 999,
      };

      if (!data.title) throw new Error(t('Enter a title.','Enter a title.'));
      if (!data.cover_image) throw new Error(t('Choose a cover image.','Choose a cover image.'));

      if (data.status === 'published' && data.mobile_enabled && !data.mobile_public_id) {
        data.mobile_public_id = `MOB-${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`;
      }

      if (data.status === 'published') {
        if (!data.content_rating) throw new Error(t('Choose a content rating before publishing.','Choose a content rating before publishing.'));
        if (!data.original_language?.trim()) throw new Error(t('Choose an original language before publishing.','Choose an original language before publishing.'));
        data.original_language = data.original_language.trim();
        data.default_language = data.default_language?.trim() || data.original_language;
        data.public_promo_confirmed = true;
        if (data.content_rating === '18+') {
          data.adult_age_gate_required = true;
          data.adult_warning_page_required = true;
        }
        if (data.access_model === 'paid') data.commercial_access_required = true;
      }

      const publishMim=data.mobile_enabled && data.status==='published';
      let rightsScope;
      if(publishMim) {
        const report=await review.mutateAsync(data);
        if (dossier?.id && (report.revision !== revision || (!currentDecision && report.rightsScope !== registry.data?.rightsScope))) {
          setDecision(null);
          await registry.refetch();
          throw Error(t('mim.rights.changed',{fr:'Le contenu a changé. Vérifiez-le avant de confirmer vos droits.',en:'The content changed. Review it before confirming your rights.'}));
        }
        rightsScope=report.rightsScope;
        if (report.review || report.checks.some(c=>c.state==='inactive')) setShowAdvanced(true);
        if(report.checks.some(c=>c.state==='inactive')) throw new Error(t('MIM inactive',{fr:'Licence inactive. Vérifiez les sources indiquées avant de publier.',en:'Inactive license. Review the listed sources before publishing.'}));
        if(report.review && !window.confirm(report.review+' · '+t('mim.rights.review',{fr:'ressource(s) à vérifier vous-même. Si vous avez les autorisations nécessaires, vous pouvez poursuivre la publication.',en:'resource(s) to review yourself. If you have the necessary permissions, you can continue publishing.'}))) return null;
      }
      await prepareContact();
      const saved=dossier?.id ? await base44.entities.Dossier.update(dossier.id,data) : await base44.entities.Dossier.create(data);
      if(publishMim || holder!==null) {
        try {
          await mim(publishMim?'issue':'declare',saved.id,{holder,rightsScope,confirmRights:publishMim && currentDecision?.checked===true});
          qc.invalidateQueries({queryKey:['mimRegistry',userEmail,saved.id]});
        } catch {
          toast.error(t('MIM incomplete',{fr:'Dossier enregistré. Échec du registre MIM. Rouvrez le dossier et vérifiez le titulaire et le certificat.',en:'Dossier saved. MIM registration failed. Reopen to check the rights holder and certificate.'}),{duration:15000});
          return {saved,incomplete:true};
        }
      }
      return {saved};
    },
    onSuccess: (result) => {
      if(!result) return;
      const {saved,incomplete}=result;
      qc.invalidateQueries({ queryKey: ['desktopMemberDirectDossiers', userEmail] });
      qc.invalidateQueries({ queryKey: ['desktopMemberDossiers', userEmail] });
      qc.invalidateQueries({ queryKey: ['memberDossiers'] });
      if(!incomplete) toast.success(dossier?.id ? t('Dossier updated.','Dossier updated.') : t('Dossier created.','Dossier created.'));
      onSaved?.(saved);
      onClose?.();
    },
    onError: (error) => {
      toast.error(error?.response?.data?.message || error?.response?.data?.error || error?.message || t('Unable to save dossier.','Unable to save dossier.'));
    },
  });

  const changeTheme = value => {
    const {mimMusic,scenoramaLodge} = form.appearance || {};
    set('appearance', mimMusic || scenoramaLodge ? {...value, ...(mimMusic && {mimMusic}), ...(scenoramaLodge && {scenoramaLodge})} : value);
  };
  const changeLodge = scenoramaLodge => {
    setAudit(null);
    setForm(prev => ({...prev,appearance:{...prev.appearance,scenoramaLodge}}));
  };
  const changeMusic = mimMusic => {
    setAudit(null);
    setForm(prev=>({...prev,appearance:{...prev.appearance,mimMusic}}));
  };
  const set = (key, value) => {setAudit(null);setForm(prev => ({ ...prev, [key]: value }));};

  const handleCoverUpload = async (e, field = 'cover_image') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      set(field, file_url);
    } catch (error) {
      toast.error(error?.message || t('Unable to upload cover.','Unable to upload cover.'));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleIconUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const upload = async size => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        canvas.getContext('2d').drawImage(image, (image.naturalWidth-side)/2, (image.naturalHeight-side)/2, side, side, 0, 0, size, size);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('PNG');
        const { file_url } = await base44.integrations.Core.UploadFile({ file: new File([blob], 'app-icon-'+size+'.png', {type:'image/png'}) });
        if (!file_url) throw new Error('Upload');
        return file_url;
      };
      const [small,large] = await Promise.all([upload(192),upload(512)]);
      setForm(prev=>({...prev,mobile_icon_192:small,mobile_icon_512:large}));
    } catch {
      toast.error(t('Unable to upload application icon','Unable to upload application icon.'));
    } finally {
      URL.revokeObjectURL(url);
      event.target.value='';
      setUploading(false);
    }
  };
  const uploadAppearanceBackground = async event => {
    const file=event.target.files?.[0]; if(!file)return;
    setUploading(true);
    try {const {file_url}=await base44.integrations.Core.UploadFile({file});if(!file_url)throw Error('Upload');setForm(prev=>({...prev,appearance:{...prev.appearance,backgroundImage:file_url}}));}
    catch {toast.error(t('Unable to upload background','Unable to upload background'));}
    finally {setUploading(false);event.target.value='';}
  };
  const isPublishing = form.status === 'published';
  const fieldStyle = "h-10 border-white/15 bg-[#181a1e] text-white placeholder:text-white/35 focus-visible:ring-1 focus-visible:ring-teal-400";
  const selectStyle = "h-10 border-white/15 bg-[#181a1e] text-white";
  const sectionTitle = "mb-3 text-[11px] font-bold uppercase tracking-[0.13em] text-teal-300";
  const fieldLabel = "mb-1.5 block text-[11px] font-semibold text-white/65";
  const languageList = (text) => text.split(',').map(value => value.trim()).filter(Boolean);

  const publicationFields=<>
              <div className="mt-4 border-t border-white/10 pt-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={Boolean(form.mobile_enabled)}
                    onChange={event => set('mobile_enabled', event.target.checked)}
                    className="mt-1 h-4 w-4 accent-teal-400"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-white">{t('MIM create',{fr:'Créer un MIM',en:'Create a MIM'})}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-white/50">{t('MIM introduction',{fr:'Multiple Interactions Media · Un lecteur pour ordinateur et mobile qui reprend le contenu de ce dossier.',en:'Multiple Interactions Media · A desktop and mobile player linked to this dossier.'})}</span>
                    {form.mobile_public_id && (
                      <span className="mt-2 block text-[11px] text-teal-300">{t('MIM ID',{fr:'Identifiant MIM',en:'MIM ID'})}: {form.mobile_public_id}{dossier?.mobile_enabled && dossier?.status === 'published' && form.mobile_enabled && form.status === 'published' && <a href={mimUrl(form.mobile_public_id, dossier, window.location.origin)} target="_blank" rel="noopener noreferrer" className="ml-3 underline text-white">{t('MIM Open MIM',{fr:'Ouvrir le MIM',en:'Open MIM'})}</a>}</span>
                    )}
                  </span>
                </label>
              </div>
              {dossier?.mobile_enabled && dossier.status === 'published' && form.mobile_enabled && form.status === 'published' &&
                dossier.mobile_public_id && (!dossier.publish_until || Date.parse(dossier.publish_until)>Date.now()) &&
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <MimLink key={dossier.mobile_public_id} id={dossier.mobile_public_id} book={dossier}/>
                </div>}
              {form.mobile_enabled && <div className="mt-3 flex flex-wrap items-start gap-4 border border-white/10 p-3">
                <div className="w-16 h-16 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-black">
                  {form.mobile_icon_512 && <img src={form.mobile_icon_512} alt="" className="w-full h-full object-cover"/>}
                </div>
                <div className="flex-1 min-w-[180px] space-y-2">
                  <label className={fieldLabel}>{t('MIM name',{fr:'Nom du MIM',en:'MIM name'})}</label>
                  <Input value={form.mobile_app_name} placeholder={form.title} onChange={event=>set('mobile_app_name',event.target.value)} className={fieldStyle}/>
                  <label className="inline-flex cursor-pointer items-center gap-2 border border-white/25 px-3 py-2 text-xs">
                    <Upload size={14}/>{t('Upload application icon','Upload application icon')}
                    <input type="file" accept="image/*" onChange={handleIconUpload} disabled={uploading} className="hidden"/>
                  </label>
                  <p className="text-xs text-white/50">{t('Square icon recommended','Square 512 × 512 pixel image recommended.')}</p>
                </div>
              </div>}
              {form.mobile_enabled && dossier?.mobile_enabled && dossier.status==='published' && dossier.appearance?.mimAuthor?.enabled &&
                <MimCommunityTools dossier={dossier}/>}
              {form.mobile_enabled && dossier?.mobile_public_id && <MimAudience key={dossier.id} dossierId={dossier.id}/>}
              {form.mobile_enabled && <ScenoramaLodge dossierId={dossier?.id} userEmail={userEmail}
                value={form.appearance?.scenoramaLodge} onChange={changeLodge}
                busy={lodgeBusy || saveMutation.isPending} onBusy={setLodgeBusy}/>}
              {form.mobile_enabled && <MimMusicSettings value={form.appearance?.mimMusic} onChange={changeMusic}
                userEmail={userEmail} busy={musicBusy} onBusy={setMusicBusy} saving={saveMutation.isPending}/>}
              {form.mobile_enabled && <MimAuthorSettings dossierId={dossier?.id} onUploading={setPosterBusy} saving={saveMutation.isPending} value={author} onChange={setAuthor} userEmail={userEmail} />}
              {form.mobile_enabled && <section className="mt-4 space-y-3 rounded border border-white/15 bg-white/[0.025] p-4 text-sm leading-relaxed text-white/80">
                <h3 className="text-base font-semibold text-white">{t('mim.rights.title',{fr:'Protection de votre création',en:'Protecting your work'})}</h3>
                <p>{t('mim.rights.optional',{fr:'Vous pouvez publier votre création sans fournir de certificat officiel de droit d’auteur.',en:'You can publish your work without providing an official copyright certificate.'})}</p>
                <p>{t('mim.rights.automatic',{fr:'À la publication, Le Plateau IA enregistre automatiquement la provenance de votre création et vous délivre gratuitement un certificat numérique MIM.',en:'When you publish, AISTAGE.ONE automatically records the provenance of your work and issues a free digital MIM certificate.'})}</p>
                <p className="text-white/65">{t('mim.rights.scope',{fr:'Ce certificat documente votre publication. Il ne remplace pas un enregistrement gouvernemental du droit d’auteur.',en:'This certificate documents your publication. It does not replace government copyright registration.'})}</p>
                {needsConfirmation && loadingRights ? <p role="status">{t('mim.rights.loading',{fr:'Vérification de votre confirmation…',en:'Checking your confirmation…'})}</p> : needsConfirmation ? <div>
                  <label className="flex cursor-pointer items-start gap-3 text-white">
                    <input ref={rightsInput} type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-teal-400" checked={rightsConfirmed}
                      aria-required="true" aria-invalid={missingRights && !rightsConfirmed}
                      onChange={e=>{setDecision({contentKey,revision,checked:e.target.checked});setMissingRights(false);}}/>
                    {t('mim.rights.confirm',{fr:'Je confirme disposer des droits et autorisations nécessaires à cette publication.',en:'I confirm that I have the rights and permissions needed to publish this work.'})}
                  </label>
                  {savedAt && rightsConfirmed && <p className="mt-1 pl-7 text-sm text-teal-300">
                    {t('mim.rights.confirmed',{fr:'Droits confirmés le',en:'Rights confirmed on'})} <time dateTime={savedAt}>{new Date(savedAt).toLocaleString(getPlatformLanguage()==='fr'?'fr-CA':'en-CA',{dateStyle:'long',timeStyle:'short'})}</time>
                  </p>}
                  {!rightsConfirmed && registry.data?.latest && !missingRights && <p className="mt-1 pl-7 text-sm text-white/70">
                    {t('mim.rights.noRecord',{fr:'Votre certificat reste disponible. Confirmez vos droits pour ce contenu, puis enregistrez pour conserver votre réponse.',en:'Your certificate is still available. Confirm your rights for this content and save to keep your response.'})}
                  </p>}
                  {missingRights && !rightsConfirmed && <p className="mt-2 text-red-300" role="alert">{rightsReminder}</p>}
                </div> : !isPublishing && <p>{t('mim.rights.draft',{fr:'Au moment de publier, vous devrez confirmer que vous avez les droits nécessaires pour les contenus utilisés.',en:'When you publish, you’ll need to confirm that you have the necessary rights to use the content.'})}</p>}
                <MimHistory id={dossier?.id} query={registry}/>
              </section>}
              <button type="button" onClick={() => setShowAdvanced(value => !value)} className="mt-4 text-sm font-semibold text-teal-300 hover:text-teal-200" aria-expanded={showAdvanced}>
                {showAdvanced ? '−' : '+'} {t('mim.rights.more',{fr:'Informations complémentaires (facultatif)',en:'Additional information (optional)'})}
              </button>
              {showAdvanced && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div><label className={fieldLabel} htmlFor="dossier-first-publication">{t('mim.rights.date',{fr:'Date de première publication, si déjà publiée',en:'First publication date, if previously published'})}</label><Input id="dossier-first-publication" type="date" value={form.first_publication_date ? String(form.first_publication_date).slice(0,10) : ''} onChange={e => set('first_publication_date', e.target.value || null)} className={fieldStyle} /></div>
                  <div><label className={fieldLabel} htmlFor="dossier-registration">{t('mim.rights.reference',{fr:'Référence d’enregistrement officiel, si disponible',en:'Official registration reference, if available'})}</label><Input id="dossier-registration" value={form.official_registration_reference} onChange={e => set('official_registration_reference', e.target.value)} className={fieldStyle} /></div>
                  {(form.mobile_enabled || dossier?.mobile_public_id) && <div className="space-y-3 text-sm text-white/80 sm:col-span-2">
                    <label className="block">{t('MIM holder',{fr:'Titulaire des droits déclaré (privé)',en:'Declared rights holder (private)'})}
                      <Input className={fieldStyle} maxLength={200} value={holder??registry.data?.holder??''} onChange={e=>setHolder(e.target.value)}/>
                    </label>
                    <button type="button" className="text-teal-300 underline" disabled={review.isPending || saveMutation.isPending} onClick={()=>review.mutate(form)}>
                      {review.isPending?'…':t('mim.rights.resources',{fr:'Vérifier mes ressources',en:'Check my resources'})}
                    </button>
                    {review.isError && <p role="alert">{review.error.message}</p>}
                    {audit && <div aria-live="polite">
                      {audit.checks.map(c=><div className="break-all" key={c.id}>{c.id} · {t('MIM '+c.state,{fr:({active:'Licence active',inactive:'Licence inactive',unknown:'À vérifier',owner:'Propriétaire'})[c.state],en:c.state})}</div>)}
                      <p>{t('MIM pending',{fr:'Références à vérifier manuellement',en:'References for manual review'})} · {audit.review}</p>
                      <p>{t('MIM limits',{fr:'Contrôle limité aux sources reconnues. Vérifiez les droits de diffusion des autres contenus.',en:'Only recognized sources are checked. Review distribution rights for other content.'})}</p>
                    </div>}
                    {!form.mobile_enabled && <MimHistory id={dossier?.id} query={registry}/>}
                    {registry.data?.latest && <MimHistory id={dossier?.id} query={registry} privateFiles/>}
                    <a href="/api/mim" target="_blank" rel="noopener noreferrer" className="inline-block text-teal-300 underline">{t('mim.rights.verify',{fr:'Vérifier l’authenticité d’un certificat',en:'Verify a certificate’s authenticity'})}</a>
                  </div>}
                </div>
              )}
  </>;

  return (
    <>
      {embedded ? (
        <div className="w-full min-w-0 border border-white/10 bg-[#101214] text-white">

          <DialogHeader className="shrink-0 border-b border-white/10 px-5 py-4 pr-12 md:px-7">
            {embedded ? (
              <h2 className="text-lg font-semibold tracking-normal">{dossier?.id ? t('Edit dossier','Edit dossier') : t('Create new dossier','Create new dossier')}</h2>
            ) : (
              <DialogTitle className="text-lg font-semibold tracking-normal">{dossier?.id ? t('Edit dossier','Edit dossier') : t('Create new dossier','Create new dossier')}</DialogTitle>
            )}
            <p className="mt-1 text-xs text-white/50">{t('Dossier form introduction','Complete your dossier information before publishing.')}</p>
          </DialogHeader>

          <div className={embedded ? "px-5 py-5 md:px-7" : "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 md:px-7"}>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.8fr)]">
              <section className="min-w-0 space-y-3">
                <h3 className={sectionTitle}>{t('Dossier identity','Dossier identity')}</h3>
                <div>
                  <label className={fieldLabel} htmlFor="dossier-title">{t('Title *','Title *')}</label>
                  <Input id="dossier-title" value={form.title} onChange={e => set('title', e.target.value)} className={fieldStyle} />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="dossier-subtitle">{t('Subtitle','Subtitle')}</label>
                  <Input id="dossier-subtitle" value={form.subtitle} onChange={e => set('subtitle', e.target.value)} className={fieldStyle} />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="dossier-author">{t('Author','Author')}</label>
                  <Input id="dossier-author" value={form.author_name} onChange={e => set('author_name', e.target.value)} className={fieldStyle} />
                </div>
              </section>

              <section className="min-w-0 space-y-3">
                <h3 className={sectionTitle}>{t('Dossier cover media','Cover and presentation')}</h3>
                <div className="flex items-start gap-4">
                  <div className="flex h-44 w-30 shrink-0 items-center justify-center overflow-hidden border border-white/15 bg-[#181a1e] text-xs text-white/35" style={{ width: 118 }}>
                    {form.cover_image ? <img src={form.cover_image} alt="" className="h-full w-full object-cover" /> : t('COVER','COVER')}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className={fieldLabel}>{t('Portrait cover','Portrait cover')} *</p>
                    <input id="member-dossier-cover" type="file" accept="image/*" onChange={e => handleCoverUpload(e)} className="hidden" />
                    <label htmlFor="member-dossier-cover" className="inline-flex min-h-9 cursor-pointer items-center gap-2 border border-white/25 px-3 text-xs font-semibold hover:bg-white/10">
                      {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                      {form.cover_image ? t('Replace cover','Replace cover') : t('Upload cover','Upload cover')}
                    </label>
                    <button type="button" onClick={() => setVaultOpen(true)} className="block min-h-9 border border-white/25 px-3 text-xs font-semibold hover:bg-white/10">
                      {t('Choose from Vault','Choose from Vault')}
                    </button>
                    <label className="flex items-center gap-2 text-xs text-white/65">
                      <input type="checkbox" checked={form.hide_text_on_cover} onChange={e => set('hide_text_on_cover', e.target.checked)} className="h-4 w-4 accent-teal-400" />
                      {t('Hide title','Hide title')}
                    </label>
                  </div>
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="dossier-landscape-cover">{t('Landscape cover','Landscape cover')}</label>
                  <div className="flex gap-2">
                    <Input id="dossier-landscape-cover" value={form.cover_image_landscape} onChange={e => set('cover_image_landscape', e.target.value)} placeholder={t('Media URL','Media URL')} className={fieldStyle} />
                    <input id="member-dossier-landscape" type="file" accept="image/*" onChange={e => handleCoverUpload(e, 'cover_image_landscape')} className="hidden" />
                    <label htmlFor="member-dossier-landscape" className="flex shrink-0 cursor-pointer items-center justify-center gap-1 border border-white/25 px-3 text-xs hover:bg-white/10"><Upload size={13} />{t('Upload','Upload')}</label>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div><label className={fieldLabel} htmlFor="dossier-video-cover">{t('Portrait cover video','Portrait cover video')}</label><Input id="dossier-video-cover" value={form.cover_video} onChange={e => set('cover_video', e.target.value)} placeholder="URL" className={fieldStyle} /></div>
                  <div><label className={fieldLabel} htmlFor="dossier-video-landscape">{t('Landscape cover video','Landscape cover video')}</label><Input id="dossier-video-landscape" value={form.cover_video_landscape} onChange={e => set('cover_video_landscape', e.target.value)} placeholder="URL" className={fieldStyle} /></div>
                </div>
              </section>
            </div>

            <section className="mt-6 border-t border-white/10 pt-5">
              <h3 className={sectionTitle}>{t('Dossier classification','Classification and languages')}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className={fieldLabel}>{t('Category','Category')}</label>
                  <Select value={form.category || '__none__'} onValueChange={value => set('category', value === '__none__' ? '' : value)}>
                    <SelectTrigger className={selectStyle}><SelectValue placeholder={t('Category','Category')} /></SelectTrigger>
                    <SelectContent><SelectItem value="__none__">{t('— No category —','— No category —')}</SelectItem>{categories.map(cat => <SelectItem key={cat.id} value={cat.name}>{t(cat.name,cat.name,'category')}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={fieldLabel}>{t('Content type','Content type')}</label>
                  <Select value={form.class || 'Videos'} onValueChange={value => set('class', value)}>
                    <SelectTrigger className={selectStyle}><SelectValue /></SelectTrigger>
                    <SelectContent>{classOptions.map(name => <SelectItem key={name} value={name}>{t(name,name,'class')}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={fieldLabel}>{t('Rating','Rating')}</label>
                  <Select value={form.content_rating || '__none__'} onValueChange={value => set('content_rating', value === '__none__' ? null : value)}>
                    <SelectTrigger className={selectStyle}><SelectValue placeholder={t('Rating','Rating')} /></SelectTrigger>
                    <SelectContent><SelectItem value="__none__">{t('— Rating —','— Rating —')}</SelectItem><SelectItem value="all">{t('All audiences','All audiences')}</SelectItem><SelectItem value="13+">13+</SelectItem><SelectItem value="18+">18+</SelectItem></SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="dossier-reasons">{t('Rating reasons','Rating reasons')}</label>
                  <Input id="dossier-reasons" value={ratingReasonsInput} onChange={e => setRatingReasonsInput(e.target.value)} placeholder={t('Comma-separated values','Comma-separated values')} className={fieldStyle} />
                </div>
                <div><label className={fieldLabel} htmlFor="dossier-original-language">{t('Original language *','Original language *')}</label><Input id="dossier-original-language" value={form.original_language} onChange={e => set('original_language', e.target.value)} placeholder="fr" className={fieldStyle} /></div>
                <div><label className={fieldLabel} htmlFor="dossier-default-language">{t('Default language','Default language')}</label><Input id="dossier-default-language" value={form.default_language} onChange={e => set('default_language', e.target.value)} placeholder="fr" className={fieldStyle} /></div>
                <div><label className={fieldLabel} htmlFor="dossier-audio-languages">{t('Audio languages','Audio languages')}</label><Input id="dossier-audio-languages" value={audioLanguagesInput} onChange={e => setAudioLanguagesInput(e.target.value)} placeholder="fr, en" className={fieldStyle} /></div>
                <div><label className={fieldLabel} htmlFor="dossier-subtitle-languages">{t('Subtitle languages','Subtitle languages')}</label><Input id="dossier-subtitle-languages" value={subtitleLanguagesInput} onChange={e => setSubtitleLanguagesInput(e.target.value)} placeholder="fr, en" className={fieldStyle} /></div>
              </div>
            </section>

            <DossierAppearanceEditor value={form.appearance} onChange={changeTheme} title={form.title} uploading={uploading} onUpload={uploadAppearanceBackground}/>
            <section className="mt-6 border-t border-white/10 pt-5">
              <h3 className={sectionTitle}>{t('Dossier publication','Access and publication')}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className={fieldLabel}>{t('Visibility','Visibility')}</label>
                  <Select value={form.access_level} onValueChange={value => set('access_level', value)}>
                    <SelectTrigger className={selectStyle}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="public">{t('Public','Public')}</SelectItem><SelectItem value="subscribers">{t('Subscribers only','Subscribers only')}</SelectItem></SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={fieldLabel}>{t('Access model','Access model')}</label>
                  <Select value={form.access_model || 'free'} onValueChange={value => set('access_model', value)}>
                    <SelectTrigger className={selectStyle}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="free">{t('Free','Free')}</SelectItem><SelectItem value="paid">{t('Paid','Paid')}</SelectItem></SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={fieldLabel}>{t('Publication status','Publication status')}</label>
                  <Select value={form.status} onValueChange={value => set('status', value)}>
                    <SelectTrigger className={selectStyle}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="draft">{t('Draft','Draft')}</SelectItem><SelectItem value="published">{t('Published','Published')}</SelectItem><SelectItem value="unpublished">{t('Unpublished','Unpublished')}</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>
              {publicationFields}
            </section>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/15 bg-[#101214] px-5 py-3 md:px-7">
            <Button type="button" variant="ghost" disabled={lodgeBusy} onClick={onClose} className="text-white hover:bg-white/10">{t('Cancel','Cancel')}</Button>
            <Button type="button" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || lodgeBusy || musicBusy || posterBusy || uploading || (needsConfirmation && loadingRights)} className="bg-white px-5 text-black hover:bg-white/90">
              {saveMutation.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              {authorOnly ? t('mim.author.save',{fr:'Enregistrer les options de l’auteur',en:'Save author settings'}) : isPublishing ? t('Save & publish','Save & publish') : t('Save','Save')}
            </Button>
          </div>

        </div>
      ) : (
        <Dialog open onOpenChange={(open) => { if (!open && !vaultOpen && !lodgeBusy) onClose?.(); }} modal={!vaultOpen}>
          <DialogContent overlayClassName="z-[7999]" className="z-[8000] flex h-[min(90dvh,860px)] w-[min(96vw,1080px)] max-w-none flex-col gap-0 overflow-hidden border-white/15 bg-[#101214] p-0 text-white sm:max-w-none">

          <DialogHeader className="shrink-0 border-b border-white/10 px-5 py-4 pr-12 md:px-7">
            {embedded ? (
              <h2 className="text-lg font-semibold tracking-normal">{dossier?.id ? t('Edit dossier','Edit dossier') : t('Create new dossier','Create new dossier')}</h2>
            ) : (
              <DialogTitle className="text-lg font-semibold tracking-normal">{dossier?.id ? t('Edit dossier','Edit dossier') : t('Create new dossier','Create new dossier')}</DialogTitle>
            )}
            <p className="mt-1 text-xs text-white/50">{t('Dossier form introduction','Complete your dossier information before publishing.')}</p>
          </DialogHeader>

          <div className={embedded ? "px-5 py-5 md:px-7" : "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 md:px-7"}>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.8fr)]">
              <section className="min-w-0 space-y-3">
                <h3 className={sectionTitle}>{t('Dossier identity','Dossier identity')}</h3>
                <div>
                  <label className={fieldLabel} htmlFor="dossier-title">{t('Title *','Title *')}</label>
                  <Input id="dossier-title" value={form.title} onChange={e => set('title', e.target.value)} className={fieldStyle} />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="dossier-subtitle">{t('Subtitle','Subtitle')}</label>
                  <Input id="dossier-subtitle" value={form.subtitle} onChange={e => set('subtitle', e.target.value)} className={fieldStyle} />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="dossier-author">{t('Author','Author')}</label>
                  <Input id="dossier-author" value={form.author_name} onChange={e => set('author_name', e.target.value)} className={fieldStyle} />
                </div>
              </section>

              <section className="min-w-0 space-y-3">
                <h3 className={sectionTitle}>{t('Dossier cover media','Cover and presentation')}</h3>
                <div className="flex items-start gap-4">
                  <div className="flex h-44 w-30 shrink-0 items-center justify-center overflow-hidden border border-white/15 bg-[#181a1e] text-xs text-white/35" style={{ width: 118 }}>
                    {form.cover_image ? <img src={form.cover_image} alt="" className="h-full w-full object-cover" /> : t('COVER','COVER')}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className={fieldLabel}>{t('Portrait cover','Portrait cover')} *</p>
                    <input id="member-dossier-cover" type="file" accept="image/*" onChange={e => handleCoverUpload(e)} className="hidden" />
                    <label htmlFor="member-dossier-cover" className="inline-flex min-h-9 cursor-pointer items-center gap-2 border border-white/25 px-3 text-xs font-semibold hover:bg-white/10">
                      {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                      {form.cover_image ? t('Replace cover','Replace cover') : t('Upload cover','Upload cover')}
                    </label>
                    <button type="button" onClick={() => setVaultOpen(true)} className="block min-h-9 border border-white/25 px-3 text-xs font-semibold hover:bg-white/10">
                      {t('Choose from Vault','Choose from Vault')}
                    </button>
                    <label className="flex items-center gap-2 text-xs text-white/65">
                      <input type="checkbox" checked={form.hide_text_on_cover} onChange={e => set('hide_text_on_cover', e.target.checked)} className="h-4 w-4 accent-teal-400" />
                      {t('Hide title','Hide title')}
                    </label>
                  </div>
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="dossier-landscape-cover">{t('Landscape cover','Landscape cover')}</label>
                  <div className="flex gap-2">
                    <Input id="dossier-landscape-cover" value={form.cover_image_landscape} onChange={e => set('cover_image_landscape', e.target.value)} placeholder={t('Media URL','Media URL')} className={fieldStyle} />
                    <input id="member-dossier-landscape" type="file" accept="image/*" onChange={e => handleCoverUpload(e, 'cover_image_landscape')} className="hidden" />
                    <label htmlFor="member-dossier-landscape" className="flex shrink-0 cursor-pointer items-center justify-center gap-1 border border-white/25 px-3 text-xs hover:bg-white/10"><Upload size={13} />{t('Upload','Upload')}</label>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div><label className={fieldLabel} htmlFor="dossier-video-cover">{t('Portrait cover video','Portrait cover video')}</label><Input id="dossier-video-cover" value={form.cover_video} onChange={e => set('cover_video', e.target.value)} placeholder="URL" className={fieldStyle} /></div>
                  <div><label className={fieldLabel} htmlFor="dossier-video-landscape">{t('Landscape cover video','Landscape cover video')}</label><Input id="dossier-video-landscape" value={form.cover_video_landscape} onChange={e => set('cover_video_landscape', e.target.value)} placeholder="URL" className={fieldStyle} /></div>
                </div>
              </section>
            </div>

            <section className="mt-6 border-t border-white/10 pt-5">
              <h3 className={sectionTitle}>{t('Dossier classification','Classification and languages')}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className={fieldLabel}>{t('Category','Category')}</label>
                  <Select value={form.category || '__none__'} onValueChange={value => set('category', value === '__none__' ? '' : value)}>
                    <SelectTrigger className={selectStyle}><SelectValue placeholder={t('Category','Category')} /></SelectTrigger>
                    <SelectContent><SelectItem value="__none__">{t('— No category —','— No category —')}</SelectItem>{categories.map(cat => <SelectItem key={cat.id} value={cat.name}>{t(cat.name,cat.name,'category')}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={fieldLabel}>{t('Content type','Content type')}</label>
                  <Select value={form.class || 'Videos'} onValueChange={value => set('class', value)}>
                    <SelectTrigger className={selectStyle}><SelectValue /></SelectTrigger>
                    <SelectContent>{classOptions.map(name => <SelectItem key={name} value={name}>{t(name,name,'class')}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={fieldLabel}>{t('Rating','Rating')}</label>
                  <Select value={form.content_rating || '__none__'} onValueChange={value => set('content_rating', value === '__none__' ? null : value)}>
                    <SelectTrigger className={selectStyle}><SelectValue placeholder={t('Rating','Rating')} /></SelectTrigger>
                    <SelectContent><SelectItem value="__none__">{t('— Rating —','— Rating —')}</SelectItem><SelectItem value="all">{t('All audiences','All audiences')}</SelectItem><SelectItem value="13+">13+</SelectItem><SelectItem value="18+">18+</SelectItem></SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="dossier-reasons">{t('Rating reasons','Rating reasons')}</label>
                  <Input id="dossier-reasons" value={ratingReasonsInput} onChange={e => setRatingReasonsInput(e.target.value)} placeholder={t('Comma-separated values','Comma-separated values')} className={fieldStyle} />
                </div>
                <div><label className={fieldLabel} htmlFor="dossier-original-language">{t('Original language *','Original language *')}</label><Input id="dossier-original-language" value={form.original_language} onChange={e => set('original_language', e.target.value)} placeholder="fr" className={fieldStyle} /></div>
                <div><label className={fieldLabel} htmlFor="dossier-default-language">{t('Default language','Default language')}</label><Input id="dossier-default-language" value={form.default_language} onChange={e => set('default_language', e.target.value)} placeholder="fr" className={fieldStyle} /></div>
                <div><label className={fieldLabel} htmlFor="dossier-audio-languages">{t('Audio languages','Audio languages')}</label><Input id="dossier-audio-languages" value={audioLanguagesInput} onChange={e => setAudioLanguagesInput(e.target.value)} placeholder="fr, en" className={fieldStyle} /></div>
                <div><label className={fieldLabel} htmlFor="dossier-subtitle-languages">{t('Subtitle languages','Subtitle languages')}</label><Input id="dossier-subtitle-languages" value={subtitleLanguagesInput} onChange={e => setSubtitleLanguagesInput(e.target.value)} placeholder="fr, en" className={fieldStyle} /></div>
              </div>
            </section>

            <DossierAppearanceEditor value={form.appearance} onChange={changeTheme} title={form.title} uploading={uploading} onUpload={uploadAppearanceBackground}/>
            <section className="mt-6 border-t border-white/10 pt-5">
              <h3 className={sectionTitle}>{t('Dossier publication','Access and publication')}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className={fieldLabel}>{t('Visibility','Visibility')}</label>
                  <Select value={form.access_level} onValueChange={value => set('access_level', value)}>
                    <SelectTrigger className={selectStyle}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="public">{t('Public','Public')}</SelectItem><SelectItem value="subscribers">{t('Subscribers only','Subscribers only')}</SelectItem></SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={fieldLabel}>{t('Access model','Access model')}</label>
                  <Select value={form.access_model || 'free'} onValueChange={value => set('access_model', value)}>
                    <SelectTrigger className={selectStyle}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="free">{t('Free','Free')}</SelectItem><SelectItem value="paid">{t('Paid','Paid')}</SelectItem></SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={fieldLabel}>{t('Publication status','Publication status')}</label>
                  <Select value={form.status} onValueChange={value => set('status', value)}>
                    <SelectTrigger className={selectStyle}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="draft">{t('Draft','Draft')}</SelectItem><SelectItem value="published">{t('Published','Published')}</SelectItem><SelectItem value="unpublished">{t('Unpublished','Unpublished')}</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>
              {publicationFields}
            </section>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/15 bg-[#101214] px-5 py-3 md:px-7">
            <Button type="button" variant="ghost" disabled={lodgeBusy} onClick={onClose} className="text-white hover:bg-white/10">{t('Cancel','Cancel')}</Button>
            <Button type="button" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || lodgeBusy || musicBusy || posterBusy || uploading || (needsConfirmation && loadingRights)} className="bg-white px-5 text-black hover:bg-white/90">
              {saveMutation.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              {authorOnly ? t('mim.author.save',{fr:'Enregistrer les options de l’auteur',en:'Save author settings'}) : isPublishing ? t('Save & publish','Save & publish') : t('Save','Save')}
            </Button>
          </div>

          </DialogContent>
        </Dialog>
      )}

      {vaultOpen && (
        <AtelierAssetPicker
          userEmail={userEmail}
          onClose={() => setVaultOpen(false)}
          onSelect={(url) => {
            set('cover_image', url);
            setVaultOpen(false);
          }}
        />
      )}
    </>
  );
}
