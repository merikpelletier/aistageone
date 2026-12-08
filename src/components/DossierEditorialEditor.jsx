import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AudioLines, Bookmark, Images, Loader2, Plus, Save, Trash2, Upload } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { supabase } from '@/api/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { useAuth } from '@/lib/AuthContext';
import VaultDrawer from '@/components/VaultDrawer';
import { buildDossierEditorialContent, parseDossierEditorialContent } from '@/lib/dossierEditorial';

const emptyForm = {
  frText: '',
  enText: '',
  frAudioUrl: '',
  enAudioUrl: '',
  slideshowAudioUrl: '',
  slides: [],
};

export default function DossierEditorialEditor({ dossier }) {
  const t = useStudioTranslation();
  const isFrench = getPlatformLanguage() === 'fr';
  const tr = (fr, en) => t(fr, isFrench ? fr : en);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [vaultPicker, setVaultPicker] = useState(null);
  const refreshOpenKey = `studio-refresh-editor-open-${dossier?.id || 'new'}`;
  const [open, setOpen] = useState(() => {
    try { return sessionStorage.getItem(refreshOpenKey) === '1'; } catch { return false; }
  });
  const [uploading, setUploading] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [linkedGroup, setLinkedGroup] = useState(null);
  const [linkableDossiers, setLinkableDossiers] = useState([]);
  const [selectedDossiers, setSelectedDossiers] = useState([]);
  const [localizedNamesEnabled, setLocalizedNamesEnabled] = useState(false);
  const [localizedNames, setLocalizedNames] = useState([]);

  const { data: pages = [], isLoading } = useQuery({
    queryKey: ['dossierEditorialPage', dossier?.id],
    queryFn: () => base44.entities.DossierPage.filter({ dossier_id: dossier.id }),
    enabled: !!dossier?.id,
  });
  const editorialPage = pages.find((page) => page.page_type === 'editorial_presentation') || null;

  useEffect(() => {
    if (!dossier?.id || !open) return;
    let active = true;
    (async () => {
      const { data: membership, error: membershipError } = await supabase.from('dossier_editorial_group_member').select('group_id').eq('dossier_id', dossier.id).maybeSingle();
      if (membershipError) throw membershipError;
      if (!membership) { if (active) setLinkedGroup(null); return; }
      const [{ data: group, error: groupError }, { data: members, error: membersError }] = await Promise.all([
        supabase.from('dossier_editorial_group').select('*').eq('id', membership.group_id).single(),
        supabase.from('dossier_editorial_group_member').select('dossier_id').eq('group_id', membership.group_id),
      ]);
      if (groupError) throw groupError;
      if (membersError) throw membersError;
      if (active) { setLinkedGroup({ ...group, dossierIds: (members || []).map((item) => item.dossier_id) }); setLocalizedNamesEnabled(Boolean(group.localized_names_enabled)); setLocalizedNames(Array.isArray(group.localized_names) ? group.localized_names : []); }
    })().catch((error) => toast.error(error.message));
    return () => { active = false; };
  }, [dossier?.id, open]);

  useEffect(() => {
    if (!open || !dossier?.id) return;
    base44.auth.me().then(async (user) => {
      const [byEmail, byId] = await Promise.all([base44.entities.Dossier.filter({ created_by: user.email }), base44.entities.Dossier.filter({ created_by_id: user.id })]);
      setLinkableDossiers([...new Map([...byEmail, ...byId].filter((item) => item.id !== dossier.id).map((item) => [item.id, item])).values()]);
    }).catch((error) => toast.error(error.message));
  }, [open, dossier?.id]);

  useEffect(() => {
    if (!open) return;
    const payload = parseDossierEditorialContent(editorialPage?.content || '');
    const slides = Array.isArray(editorialPage?.images)
      ? editorialPage.images.map((slide, index) => typeof slide === 'string'
        ? { id: 'slide-' + index, url: slide, captionFr: '', captionEn: '' }
        : { ...slide, id: slide?.id || 'slide-' + index })
      : [];
    const legacyDescription = !editorialPage ? (dossier?.description || '') : '';
    setForm({
      ...emptyForm,
      ...payload,
      frText: payload.frText || (dossier?.original_language === 'fr' ? legacyDescription : ''),
      enText: payload.enText || (dossier?.original_language === 'en' ? legacyDescription : ''),
      slideshowAudioUrl: editorialPage?.media_url || '',
      slides,
    });
  }, [open, editorialPage?.id, editorialPage?.updated_date, dossier?.id]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const data = {
        dossier_id: dossier.id,
        page_type: 'editorial_presentation',
        title: dossier.title || 'Editorial presentation',
        content: buildDossierEditorialContent(form),
        media_url: form.slideshowAudioUrl || '',
        images: form.slides,
        order: 0,
      };
      const { data: savedCount, error } = await supabase.rpc('save_dossier_editorial_sheet', { p_dossier_id: dossier.id, p_content: data.content, p_media_url: data.media_url, p_images: data.images });
      if (error) throw error;
      return savedCount;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dossierEditorialPage'] }),
        queryClient.invalidateQueries({ queryKey: ['dossierPages'] }),
        queryClient.invalidateQueries({ queryKey: ['memberDossierPages'] }),
      ]);
      toast.success(tr('Fiche editoriale enregistree', 'Editorial sheet saved'));
      try { sessionStorage.removeItem(refreshOpenKey); } catch {}
      setOpen(false);
    },
    onError: (error) => toast.error(error?.message || tr('Enregistrement impossible', 'Unable to save editorial sheet')),
  });

  const uploadAudio = async (event, field) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(field);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      if (!file_url) throw new Error('Upload failed');
      setForm((current) => ({ ...current, [field]: file_url }));
      toast.success(tr('Fichier audio ajoute', 'Audio file added'));
    } catch (error) {
      toast.error(error?.message || tr('Televersement impossible', 'Unable to upload audio'));
    } finally {
      setUploading('');
      event.target.value = '';
    }
  };

  const uploadSlides = async (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    setUploading('slides');
    try {
      const uploaded = await Promise.all(files.map(async (file, index) => {
        const { file_url } = await base44.integrations.Core.UploadFile({ file });
        if (!file_url) throw new Error('Upload failed');
        return {
          id: 'slide-' + Date.now() + '-' + index,
          url: file_url,
          captionFr: '',
          captionEn: '',
        };
      }));
      setForm((current) => ({ ...current, slides: [...current.slides, ...uploaded] }));
      toast.success(tr('Images ajoutees au diaporama', 'Images added to slideshow'));
    } catch (error) {
      toast.error(error?.message || tr('Televersement impossible', 'Unable to upload slideshow images'));
    } finally {
      setUploading('');
      event.target.value = '';
    }
  };

  const updateSlide = (id, field, value) => {
    setForm((current) => ({
      ...current,
      slides: current.slides.map((slide) => slide.id === id ? { ...slide, [field]: value } : slide),
    }));
  };

  const openVaultAudioPicker = (field) => setVaultPicker({ mediaType: 'audio', field, multiple: false });
  const openVaultImagePicker = () => setVaultPicker({ mediaType: 'image', field: 'slides', multiple: true });

  const handleVaultSelection = (selection, assets) => {
    if (!vaultPicker) return;
    if (vaultPicker.field === 'slides') {
      const urls = Array.isArray(selection) ? selection : [selection];
      const selectedAssets = Array.isArray(assets) ? assets : [];
      const added = urls.filter(Boolean).map((url, index) => ({
        id: 'vault-slide-' + Date.now() + '-' + index,
        url,
        captionFr: '',
        captionEn: '',
        source: 'vault',
        sourceAssetId: selectedAssets[index]?.id || null,
      }));
      setForm((current) => ({ ...current, slides: [...current.slides, ...added] }));
      if (added.length) toast.success(tr('Images ajoutées depuis la Voûte', 'Images added from Vault'));
    } else {
      setForm((current) => ({ ...current, [vaultPicker.field]: selection || '' }));
      toast.success(tr('Audio sélectionné depuis la Voûte', 'Audio selected from Vault'));
    }
    setVaultPicker(null);
  };

  if (!dossier?.id) {
    return (
      <div className="mt-4 border border-white/10 bg-white/[0.03] p-4">
        <p className="text-sm font-semibold text-white">{tr('Fiche editoriale', 'Editorial sheet')}</p>
        <p className="mt-1 text-xs text-white/55">{tr('Enregistrez le Dossier avant de creer sa presentation.', 'Save the Dossier before creating its presentation.')}</p>
      </div>
    );
  }

  return (
    <div className="mt-5 border border-white/10 bg-white/[0.03] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-white">{tr('Fiche editoriale', 'Editorial sheet')}</h3>
          <p className="mt-1 text-xs text-white/55">{tr('Presentation publique et source commune pour les futurs contenus Marketing.', 'Public presentation and shared source for future Marketing content.')}</p>
        </div>
        <Button type="button" variant="outline" onClick={() => { try { sessionStorage.setItem(refreshOpenKey, '1'); } catch {} setOpen(true); }} disabled={isLoading} className="border-white/20 bg-transparent text-white hover:bg-white/10">
          {isLoading ? <Loader2 size={15} className="mr-2 animate-spin" /> : <Images size={15} className="mr-2" />}
          {tr('Modifier la fiche', 'Edit sheet')}
        </Button>
      </div>

      {open && (
        <section className="mt-5 w-full min-w-0 max-w-full border-t border-white/10 pt-5">
          <div className="mb-5 border-b border-white/10 pb-4">
            <h4 className="text-base font-semibold text-white">{tr('Presentation editoriale', 'Editorial presentation')} — {dossier.title}</h4>
            <p className="mt-1 text-xs text-white/55">{tr('Cette fiche fait partie de votre espace de travail Dossiers.', 'This sheet is part of your Dossiers workspace.')}</p>
          </div>

          <div className="w-full min-w-0 space-y-6">
            <section className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-white/70">{tr('Texte francais', 'French text')}</label>
                <Textarea rows={7} maxLength={20000} value={form.frText} onChange={(event) => setForm((current) => ({ ...current, frText: event.target.value }))} className="min-h-36 border-white/15 bg-neutral-900 text-white" placeholder={tr('Presentation du Dossier...', 'Describe this Dossier...')} />
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-white/75">
                    <AudioLines size={15} /> {tr('Importer un audio', 'Upload audio')}
                    <input type="file" accept="audio/*" className="hidden" onChange={(event) => uploadAudio(event, 'frAudioUrl')} disabled={!!uploading} />
                  </label>
                  <Button type="button" size="sm" variant="outline" onClick={() => openVaultAudioPicker('frAudioUrl')} disabled={!!uploading} className="border-teal-400/40 text-teal-200 hover:bg-teal-400/10">
                    <Bookmark size={14} className="mr-2" /> {tr('Choisir dans la Voûte', 'Choose from Vault')}
                  </Button>
                </div>
                {form.frAudioUrl && <audio controls preload="metadata" src={form.frAudioUrl} className="w-full" />}
              </div>
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-white/70">{tr('Texte anglais', 'English text')}</label>
                <Textarea rows={7} maxLength={20000} value={form.enText} onChange={(event) => setForm((current) => ({ ...current, enText: event.target.value }))} className="min-h-36 border-white/15 bg-neutral-900 text-white" placeholder={tr('Presentation du Dossier...', 'Describe this Dossier...')} />
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-white/75">
                    <AudioLines size={15} /> {tr('Importer un audio', 'Upload audio')}
                    <input type="file" accept="audio/*" className="hidden" onChange={(event) => uploadAudio(event, 'enAudioUrl')} disabled={!!uploading} />
                  </label>
                  <Button type="button" size="sm" variant="outline" onClick={() => openVaultAudioPicker('enAudioUrl')} disabled={!!uploading} className="border-teal-400/40 text-teal-200 hover:bg-teal-400/10">
                    <Bookmark size={14} className="mr-2" /> {tr('Choisir dans la Voûte', 'Choose from Vault')}
                  </Button>
                </div>
                {form.enAudioUrl && <audio controls preload="metadata" src={form.enAudioUrl} className="w-full" />}
              </div>
            </section>

            <section className="space-y-3 border-t border-white/10 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">{tr('Diaporama', 'Slideshow')}</h3>
                  <p className="text-xs text-white/55">{tr('Ajoutez les images dans l ordre de lecture et des legendes facultatives.', 'Add images in playback order with optional captions.')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-white/20 px-3 py-2 text-xs hover:bg-white/10">
                    {uploading === 'slides' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                    {tr('Importer des images', 'Upload images')}
                    <input type="file" accept="image/*" multiple className="hidden" onChange={uploadSlides} disabled={!!uploading} />
                  </label>
                  <Button type="button" size="sm" variant="outline" onClick={openVaultImagePicker} disabled={!!uploading} className="border-teal-400/40 text-teal-200 hover:bg-teal-400/10">
                    <Bookmark size={14} className="mr-2" /> {tr('Choisir dans la Voûte', 'Choose from Vault')}
                  </Button>
                </div>
              </div>

              {form.slides.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {form.slides.map((slide, index) => (
                    <div key={slide.id} className="flex gap-3 border border-white/10 p-3">
                      <img src={slide.url} alt="" className="h-24 w-20 shrink-0 object-cover" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-[10px] uppercase tracking-wide text-white/45">{tr('Image', 'Image')} {index + 1}</p>
                        <Input value={slide.captionFr || ''} onChange={(event) => updateSlide(slide.id, 'captionFr', event.target.value)} placeholder={tr('Legende FR', 'FR caption')} className="border-white/15 bg-neutral-900 text-white" />
                        <Input value={slide.captionEn || ''} onChange={(event) => updateSlide(slide.id, 'captionEn', event.target.value)} placeholder={tr('Legende EN', 'EN caption')} className="border-white/15 bg-neutral-900 text-white" />
                        <Button type="button" variant="ghost" size="sm" onClick={() => setForm((current) => ({ ...current, slides: current.slides.filter((item) => item.id !== slide.id) }))} className="h-8 px-2 text-red-300 hover:bg-red-950/30">
                          <Trash2 size={14} className="mr-2" /> {tr('Retirer', 'Remove')}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>


            <section className="space-y-3 border-t border-white/10 pt-5">
              <div><h3 className="text-sm font-semibold">{tr('Productions liées', 'Linked language editions')}</h3><p className="mt-1 text-xs text-white/55">{tr('Seule cette fiche éditoriale est synchronisée. Les scénarios, dialogues, médias et pages restent indépendants.', 'Only this editorial sheet is synchronized. Scripts, dialogue, media and pages remain independent.')}</p></div>
              {linkedGroup ? <div className="space-y-2">
                <div className="flex flex-wrap gap-2">{linkedGroup.dossierIds.map((id) => <span key={id} className="rounded border border-teal-400/40 px-2 py-1 text-xs text-teal-200">{id === dossier.id ? dossier.title : (linkableDossiers.find((item) => item.id === id)?.title || id)}</span>)}</div>
                <label className="flex items-center gap-2 text-xs text-white/80"><input type="checkbox" checked={localizedNamesEnabled} onChange={(event) => setLocalizedNamesEnabled(event.target.checked)} />{tr('Utiliser des noms localisés pour cette série', 'Use localized names for this series')}</label>
                {localizedNamesEnabled && <div className="space-y-2">{localizedNames.map((item, index) => <div key={index} className="grid grid-cols-4 gap-2">
                  <Input value={item.kind || 'character'} onChange={(event) => setLocalizedNames((current) => current.map((entry, i) => i === index ? { ...entry, kind: event.target.value } : entry))} placeholder={tr('Type', 'Type')} className="bg-neutral-900 text-white border-white/15" />
                  <Input value={item.source || ''} onChange={(event) => setLocalizedNames((current) => current.map((entry, i) => i === index ? { ...entry, source: event.target.value } : entry))} placeholder={tr('Nom de référence', 'Source name')} className="bg-neutral-900 text-white border-white/15" />
                  <Input value={item.translations?.fr || ''} onChange={(event) => setLocalizedNames((current) => current.map((entry, i) => i === index ? { ...entry, translations: { ...(entry.translations || {}), fr: event.target.value } } : entry))} placeholder={tr('Nom FR', 'FR name')} className="bg-neutral-900 text-white border-white/15" />
                  <Input value={item.translations?.en || ''} onChange={(event) => setLocalizedNames((current) => current.map((entry, i) => i === index ? { ...entry, translations: { ...(entry.translations || {}), en: event.target.value } } : entry))} placeholder={tr('Nom EN', 'EN name')} className="bg-neutral-900 text-white border-white/15" />
                </div>)}
                <Button type="button" variant="outline" size="sm" onClick={() => setLocalizedNames((current) => [...current, { kind: 'character', source: '', translations: {} }])}>{tr('Ajouter un nom', 'Add a name')}</Button></div>}
                <Button type="button" size="sm" variant="outline" onClick={async () => { const { error } = await supabase.from('dossier_editorial_group').update({ localized_names_enabled: localizedNamesEnabled, localized_names: localizedNames }).eq('id', linkedGroup.id); if (error) { toast.error(error.message); return; } toast.success(tr('Paramètres enregistrés', 'Settings saved')); }}>{tr('Enregistrer les paramètres de langue', 'Save language settings')}</Button>
                <Button type="button" size="sm" variant="ghost" onClick={async () => { const { error } = await supabase.rpc('remove_dossier_editorial_group_member', { p_group_id: linkedGroup.id, p_dossier_id: dossier.id }); if (error) { toast.error(error.message); return; } setLinkedGroup(null); toast.success(tr('Production dissociée', 'Production unlinked')); }}>{tr('Dissocier cette production', 'Unlink this production')}</Button>
              </div> : <div className="space-y-2"><p className="text-xs text-white/60">{tr('Choisis les autres productions à associer.', 'Select the other productions to link.')}</p><div className="max-h-36 space-y-1 overflow-y-auto">{linkableDossiers.map((item) => <label key={item.id} className="flex items-center gap-2 text-xs text-white/80"><input type="checkbox" checked={selectedDossiers.includes(item.id)} onChange={(event) => setSelectedDossiers((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} />{item.title} <span className="text-white/40">({item.original_language || '—'})</span></label>)}</div><Button type="button" size="sm" disabled={!selectedDossiers.length} onClick={async () => { const { data, error } = await supabase.rpc('create_dossier_editorial_group', { p_dossier_ids: [dossier.id, ...selectedDossiers] }); if (error) { toast.error(error.message); return; } setLinkedGroup({ id: data, dossierIds: [dossier.id, ...selectedDossiers], localized_names_enabled: false, localized_names: [] }); setSelectedDossiers([]); toast.success(tr('Productions liées', 'Productions linked')); }}>{tr('Lier les productions sélectionnées', 'Link selected productions')}</Button></div>}
            </section>

            <section className="space-y-2 border-t border-white/10 pt-5">
              <div>
                <label className="text-xs font-semibold uppercase tracking-wide text-white/70">{tr('Musique du diaporama (facultative)', 'Slideshow soundtrack (optional)')}</label>
                <p className="mt-1 text-xs text-white/50">{tr('La musique est indépendante des narrations française et anglaise.', 'Music is independent from the French and English narrations.')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-white/75">
                  <Upload size={14} /> {tr('Importer un audio', 'Upload audio')}
                  <input type="file" accept="audio/*" onChange={(event) => uploadAudio(event, 'slideshowAudioUrl')} disabled={!!uploading} className="hidden" />
                </label>
                <Button type="button" size="sm" variant="outline" onClick={() => openVaultAudioPicker('slideshowAudioUrl')} disabled={!!uploading} className="border-teal-400/40 text-teal-200 hover:bg-teal-400/10">
                  <Bookmark size={14} className="mr-2" /> {tr('Choisir dans la Voûte', 'Choose from Vault')}
                </Button>
                {form.slideshowAudioUrl && <Button type="button" size="sm" variant="ghost" onClick={() => setForm((current) => ({ ...current, slideshowAudioUrl: '' }))} className="text-red-300">{tr('Retirer la musique', 'Remove soundtrack')}</Button>}
              </div>
              {form.slideshowAudioUrl && <audio controls preload="metadata" src={form.slideshowAudioUrl} className="w-full" />}
            </section>

            <div className="flex justify-end gap-2 border-t border-white/10 pt-4">
              <Button type="button" variant="ghost" onClick={() => { try { sessionStorage.removeItem(refreshOpenKey); } catch {} setOpen(false); }} className="text-white/70">{tr('Annuler', 'Cancel')}</Button>
              <Button type="button" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !!uploading} className="bg-white text-black hover:bg-white/90">
                {saveMutation.isPending ? <Loader2 size={15} className="mr-2 animate-spin" /> : <Save size={15} className="mr-2" />}
                {tr('Enregistrer', 'Save')}
              </Button>
            </div>
          </div>
        </section>
      )}
      {vaultPicker && user?.email && (
        <VaultDrawer
          open={true}
          onClose={() => setVaultPicker(null)}
          onSelect={handleVaultSelection}
          mediaType={vaultPicker.mediaType}
          multiple={vaultPicker.multiple}
        />
      )}
    </div>
  );
}
