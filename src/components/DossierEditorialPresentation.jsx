import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { parseDossierEditorialContent } from '@/lib/dossierEditorial';

export default function DossierEditorialPresentation({ open, onOpenChange, dossier, page }) {
  const t = useStudioTranslation();
  const isFrench = getPlatformLanguage() === 'fr';
  const tr = (fr, en) => t(fr, isFrench ? fr : en);
  const payload = useMemo(() => parseDossierEditorialContent(page?.content || ''), [page?.content]);
  const slides = useMemo(() => Array.isArray(page?.images) ? page.images.map((slide, index) => typeof slide === 'string' ? { id: 'slide-' + index, url: slide } : slide) : [], [page?.images]);
  const defaultLanguage = (dossier?.default_language || dossier?.original_language || 'fr').toLowerCase().startsWith('en') ? 'en' : 'fr';
  const [language, setLanguage] = useState(defaultLanguage);
  const [slideIndex, setSlideIndex] = useState(0);
  const [slideshowPlaying, setSlideshowPlaying] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLanguage(defaultLanguage);
    setSlideIndex(0);
    setSlideshowPlaying(false);
  }, [open, defaultLanguage]);

  useEffect(() => {
    if (!slideshowPlaying || slides.length < 2) return undefined;
    const timer = window.setInterval(() => setSlideIndex((current) => (current + 1) % slides.length), 4500);
    return () => window.clearInterval(timer);
  }, [slideshowPlaying, slides.length]);

  const text = language === 'fr'
    ? (payload.frText || (dossier?.original_language === 'fr' ? dossier?.description : ''))
    : (payload.enText || (dossier?.original_language === 'en' ? dossier?.description : ''));
  const narration = language === 'fr' ? payload.frAudioUrl : payload.enAudioUrl;
  const slide = slides[slideIndex];
  const caption = language === 'fr' ? slide?.captionFr : slide?.captionEn;
  const hasFrench = Boolean(payload.frText || payload.frAudioUrl || dossier?.original_language === 'fr' && dossier?.description);
  const hasEnglish = Boolean(payload.enText || payload.enAudioUrl || dossier?.original_language === 'en' && dossier?.description);
  const slideshowAudio = page?.media_url || '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto border-white/15 bg-neutral-950 text-white">
        <DialogHeader>
          <DialogTitle className="pr-8 text-xl font-semibold">{dossier?.title || tr('Presentation', 'Presentation')}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {(hasFrench && hasEnglish) && (
            <div className="flex gap-2">
              <Button type="button" size="sm" variant={language === 'fr' ? 'default' : 'outline'} onClick={() => setLanguage('fr')}>FR</Button>
              <Button type="button" size="sm" variant={language === 'en' ? 'default' : 'outline'} onClick={() => setLanguage('en')}>EN</Button>
            </div>
          )}

          {text && <div className="whitespace-pre-wrap text-sm leading-7 text-white/85">{text}</div>}

          {narration && (
            <section className="space-y-2 border-t border-white/10 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-white/60">{tr('Narration', 'Narration')}</h3>
              <audio controls preload="metadata" src={narration} className="w-full" />
            </section>
          )}

          {slides.length > 0 && (
            <section className="space-y-3 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-white/60">{tr('Diaporama', 'Slideshow')}</h3>
                {slides.length > 1 && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setSlideshowPlaying((value) => !value)}>
                    {slideshowPlaying ? <Pause size={14} className="mr-2" /> : <Play size={14} className="mr-2" />}
                    {slideshowPlaying ? tr('Pause', 'Pause') : tr('Lecture', 'Play')}
                  </Button>
                )}
              </div>
              <div className="relative overflow-hidden bg-black">
                <img src={slide?.url || slide?.image_url || ''} alt={caption || ''} className="max-h-[52vh] w-full object-contain" />
              </div>
              {caption && <p className="text-center text-sm text-white/75">{caption}</p>}
              {slides.length > 1 && (
                <div className="flex items-center justify-between">
                  <Button type="button" size="icon" variant="outline" onClick={() => setSlideIndex((value) => (value - 1 + slides.length) % slides.length)} aria-label={tr('Image precedente', 'Previous image')}><ChevronLeft size={18} /></Button>
                  <span className="text-xs text-white/55">{slideIndex + 1} / {slides.length}</span>
                  <Button type="button" size="icon" variant="outline" onClick={() => setSlideIndex((value) => (value + 1) % slides.length)} aria-label={tr('Image suivante', 'Next image')}><ChevronRight size={18} /></Button>
                </div>
              )}
              {slideshowAudio && <audio controls preload="metadata" src={slideshowAudio} className="w-full" />}
            </section>
          )}

          {!text && !narration && slides.length === 0 && <p className="text-sm text-white/60">{tr('Aucune presentation disponible.', 'No presentation is available yet.')}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
