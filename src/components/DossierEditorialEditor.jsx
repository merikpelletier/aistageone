import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AudioLines, Images, Loader2, Plus, Save, Trash2, Upload } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { getPlatformLanguage } from '@/lib/translationDictionary';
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
  const refreshOpenKey = `studio-refresh-editor-open-${dossier?.id || 'new'}`;
  const [open, setOpen] = useState(() => {
    try { return sessionStorage.getItem(refreshOpenKey) === '1'; } catch { return false; }
  });
  const [uploading, setUploading] = useState('');
  const [form, setForm] = useState(emptyForm);

  const { data: pages = [], isLoading } = useQuery({
    queryKey: ['dossierEditorialPage', dossier?.id],
    queryFn: () => base44.entities.DossierPage.filter({ dossier_id: dossier.id }),
    enabled: !!dossier?.id,
  });
  const editorialPage = pages.find((page) => page.page_type === 'editorial_presentation') || null;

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
      if (editorialPage?.id) return base44.entities.DossierPage.update(editorialPage.id, data);
      return base44.entities.DossierPage.create(data);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dossierEditorialPage', dossier.id] }),
        queryClient.invalidateQueries({ queryKey: ['dossierPages'] }),
        queryClient.invalidateQueries({ queryKey: ['memberDossierPages', dossier.id] }),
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
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-white/75">
                  <AudioLines size={15} /> {tr('Audio francais', 'French narration')}
                  <input type="file" accept="audio/*" className="hidden" onChange={(event) => uploadAudio(event, 'frAudioUrl')} disabled={!!uploading} />
                </label>
                {form.frAudioUrl && <audio controls preload="metadata" src={form.frAudioUrl} className="w-full" />}
              </div>
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-white/70">{tr('Texte anglais', 'English text')}</label>
                <Textarea rows={7} maxLength={20000} value={form.enText} onChange={(event) => setForm((current) => ({ ...current, enText: event.target.value }))} className="min-h-36 border-white/15 bg-neutral-900 text-white" placeholder={tr('Presentation du Dossier...', 'Describe this Dossier...')} />
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-white/75">
                  <AudioLines size={15} /> {tr('Audio anglais', 'English narration')}
                  <input type="file" accept="audio/*" className="hidden" onChange={(event) => uploadAudio(event, 'enAudioUrl')} disabled={!!uploading} />
                </label>
                {form.enAudioUrl && <audio controls preload="metadata" src={form.enAudioUrl} className="w-full" />}
              </div>
            </section>

            <section className="space-y-3 border-t border-white/10 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">{tr('Diaporama', 'Slideshow')}</h3>
                  <p className="text-xs text-white/55">{tr('Ajoutez les images dans l ordre de lecture et des legendes facultatives.', 'Add images in playback order with optional captions.')}</p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-white/20 px-3 py-2 text-xs hover:bg-white/10">
                  {uploading === 'slides' ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  {tr('Ajouter des images', 'Add images')}
                  <input type="file" accept="image/*" multiple className="hidden" onChange={uploadSlides} disabled={!!uploading} />
                </label>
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

            <section className="space-y-2 border-t border-white/10 pt-5">
              <label className="text-xs font-semibold uppercase tracking-wide text-white/70">{tr('Audio du diaporama', 'Slideshow soundtrack')}</label>
              <input type="file" accept="audio/*" onChange={(event) => uploadAudio(event, 'slideshowAudioUrl')} disabled={!!uploading} className="block w-full text-xs text-white/70 file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white" />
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
    </div>
  );
}
