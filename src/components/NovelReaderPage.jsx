import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Menu, BookOpen, ChevronLeft, ChevronRight, Pause, Play, AudioLines, Headphones, Square } from 'lucide-react';
import CloudflareStreamVideo, { isCloudflareStreamUrl } from '@/components/CloudflareStreamVideo';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { parseNovelBookContent, readNovelCover } from '@/lib/novelBookContent';

function getNovelHeading(title = '') {
  const value = String(title).trim();
  const chapter = value.match(/^([IVXLCDM]+)\\s*[—–-]\\s*(.+)$/i);
  if (chapter) {
    const continuation = /\\s*\\(suite\\)$/i.test(chapter[2]);
    return {
      eyebrow: `CHAPITRE ${chapter[1].toUpperCase()}${continuation ? ' · SUITE' : ''}`,
      heading: chapter[2].replace(/\\s*\\(suite\\)$/i, ''),
    };
  }
  if (/^épilogue$/i.test(value)) return { eyebrow: 'ÉPILOGUE', heading: value };
  const introduction = value.match(/^Introduction\\s*[—–-]\\s*(.+)$/i);
  if (introduction) return { eyebrow: 'INTRODUCTION', heading: introduction[1] };
  return { eyebrow: 'LECTURE', heading: value };
}

function formatAudioTime(value = 0) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function isVideoUrl(url = '') {
  return /\.(mp4|webm|ogg)(\?|$)/i.test(url) || isCloudflareStreamUrl(url);
}

export default function NovelReaderPage({
  dossier, page, pageNumber = 1, totalPages = 1, previousTitle = '', nextTitle = '',
  onPrevious, onNext, onOpenContents, readerMenuLabel, unread, onSheet, jumpTarget, mediaUrl = '', images = [], audioUrl = '',
  appearance: appearanceValue = null, onImageClick, onPageCountChange,
  onPlayAll, onStopAll, continuousAudioPlaying = false, audioFollowTarget = null,
}) {
  const t = useStudioTranslation();
  const design = appearanceValue || {};
  const heading = getNovelHeading(page?.title || '');
  const sourcePages = useMemo(() => parseNovelBookContent(page?.content || ''), [page?.content]);
  const cover = useMemo(() => readNovelCover(page?.content), [page?.content]);
  const [coverDismissed, setCoverDismissed] = useState(false);
  const showingCover = !!cover && !coverDismissed && !continuousAudioPlaying;
  const [currentPage, setCurrentPage] = useState(0);
  const [audioPlaying, setAudioPlaying] = useState(false);

  const [audioTime, setAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const audioRef = React.useRef(null);
  const touchStart = React.useRef(null);
  const activePage = sourcePages[Math.min(currentPage, sourcePages.length - 1)] || { html: '', audioUrl: '' };
  const frameRef = useRef(null);

  React.useLayoutEffect(() => {
    const frame = frameRef.current;
    if (showingCover) return;
    const sheet = frame.querySelector('.novel-book-page');
    const body = sheet.querySelector('.novel-composer-editable');
    const desktop = window.matchMedia('(min-width: 768px) and (not ((pointer: coarse) and (max-height: 500px)))');
    const shell = frame.closest('.novel-reader-shell');
    const nav = shell && document.querySelector('nav.bottom-nav-safe');

    // Keep page boundaries and narration indices exactly as authored.
    const breaks = Array.from(body.querySelectorAll('p')).filter(p =>
      p.textContent.trim() === '***' && !p.querySelector('img, video, audio')
    );
    const fit = () => {
      breaks.forEach(p => p.classList.toggle('novel-scene-break', desktop.matches));
      if (!desktop.matches) {
        shell?.style.removeProperty('--reader-nav-height');
        sheet.style.removeProperty('width');
        sheet.style.removeProperty('height');
        sheet.style.removeProperty('transform');
        return;
      }
      shell?.style.setProperty('--reader-nav-height', (nav?.offsetHeight || 0) + 'px');
      if (!frame.clientWidth || !frame.clientHeight) return;
      // Start at the editor's 390 x 585 paper size. Allow extra room for
      // legacy pages with different fonts or media, without repaginating.
      let width = 390;
      for (let attempt = 0; attempt < 8; attempt++) {
        sheet.style.width = width + 'px';
        sheet.style.height = width * 1.5 + 'px';
        if (body.scrollHeight <= body.clientHeight && body.scrollWidth <= body.clientWidth) break;
        if (attempt < 7) width = Math.ceil(width * 1.08);
      }
      const scale = Math.min(frame.clientWidth / width, frame.clientHeight / (width * 1.5));
      sheet.style.transform = 'scale(' + scale + ')';
    };

    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    if (nav) observer.observe(nav);
    desktop.addEventListener('change', fit);
    sheet.addEventListener('load', fit, true);
    sheet.addEventListener('loadedmetadata', fit, true);
    document.fonts.addEventListener('loadingdone', fit);
    fit();
    return () => {
      observer.disconnect();
      desktop.removeEventListener('change', fit);
      sheet.removeEventListener('load', fit, true);
      sheet.removeEventListener('loadedmetadata', fit, true);
      document.fonts.removeEventListener('loadingdone', fit);
      shell?.style.removeProperty('--reader-nav-height');
    };
  }, [currentPage, activePage.html, page?.id, mediaUrl, showingCover]);

  const activeAudio = showingCover ? '' : activePage.audioUrl || '';
  const activeAudioKey = `${page?.id || ''}:${currentPage}:${activeAudio}`;
  const fontFamilies = {
    serif: "Georgia, 'Times New Roman', serif",
    sans: "Arial, Helvetica, sans-serif",
    rounded: "'Trebuchet MS', system-ui, sans-serif",
    mono: "'Courier New', monospace",
  };
  const bodyFont = fontFamilies[design.bodyFont] || fontFamilies.serif;
  const titleFont = fontFamilies[design.titleFont] || fontFamilies.serif;
  const displayedPageNumber = pageNumber + currentPage;
  const progress = totalPages > 0 ? Math.min(100, Math.max(0, (displayedPageNumber / totalPages) * 100)) : 0;
  const readerStyle = {
    '--novel-bg': design.background || '#0B1015',
    '--novel-text': design.text || '#EEEAE2',
    '--novel-accent': design.accent || '#8ECBD4',
    '--novel-body-font': bodyFont,
    '--novel-title-font': titleFont,
    '--novel-font-size': `${design.readerFontSize || 19}px`,
    '--novel-line-height': design.readerLineHeight || 1.88,
    '--novel-paragraph-spacing': `${design.paragraphSpacing || 1.18}em`,
    '--novel-drop-cap-size': design.dropCaps === false ? '0' : '3.45em',
  };

  useEffect(() => {
    setCoverDismissed(false);
    setCurrentPage(0);
    setAudioPlaying(false);
    setAudioTime(0);
    setAudioDuration(0);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [page?.id, sourcePages]);

  useEffect(() => {
    onPageCountChange?.(page?.id, sourcePages.length);
    setCurrentPage(index => Math.min(index, Math.max(0, sourcePages.length - 1)));
  }, [page?.id, sourcePages.length, onPageCountChange]);

  useEffect(() => {
    setAudioPlaying(false);
    setAudioTime(0);
    setAudioDuration(0);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.load();
    }
  }, [activeAudioKey]);

  useEffect(() => {
    if (!continuousAudioPlaying || !audioFollowTarget || audioFollowTarget.chapterId !== page?.id) return;
    const targetPageIndex = Math.min(
      Math.max(0, Number(audioFollowTarget.pageIndex) || 0),
      Math.max(0, sourcePages.length - 1)
    );
    setCoverDismissed(true);
    setCurrentPage(targetPageIndex);
  }, [
    audioFollowTarget?.token,
    audioFollowTarget?.chapterId,
    audioFollowTarget?.pageIndex,
    continuousAudioPlaying,
    page?.id,
    sourcePages.length,
  ]);

  useEffect(()=>{
    if(!jumpTarget || jumpTarget.chapterId!==page.id)return;
    setCoverDismissed(true);
    setCurrentPage(Math.min(jumpTarget.pageIndex,Math.max(0,sourcePages.length-1)));
  },[jumpTarget]);
  useEffect(()=>{onSheet?.(page.id,currentPage);},[page.id,currentPage,onSheet]);

  const goNext = () => {
    if (showingCover) { setCoverDismissed(true); return; }
    if (currentPage < sourcePages.length - 1) setCurrentPage(value => value + 1);
    else onNext?.();
  };
  const goPrevious = () => {
    if (currentPage > 0) setCurrentPage(value => value - 1);
    else if (cover && !showingCover && !continuousAudioPlaying) setCoverDismissed(false);
    else onPrevious?.();
  };
  const toggleAudio = async () => {
    if (!audioRef.current || !activeAudio) return;
    if (audioRef.current.paused) {
      try { await audioRef.current.play(); } catch { setAudioPlaying(false); }
    } else audioRef.current.pause();
  };
  const onTouchStart = event => {
    if (event.target.closest('video, audio, button, input, a, [role="button"]')) {
      touchStart.current = null;
      return;
    }
    touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  };
  const onTouchEnd = event => {
    if (!touchStart.current) return;
    const dx = event.changedTouches[0].clientX - touchStart.current.x;
    const dy = event.changedTouches[0].clientY - touchStart.current.y;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy)) dx < 0 ? goNext() : goPrevious();
    touchStart.current = null;
  };
  const onReaderKeyDown = event => {
    if (showingCover && event.target.closest('video')) { event.stopPropagation(); return; }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      goNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      goPrevious();
    }
  };

  return (
    <div className="novel-reader absolute inset-0 flex flex-col overflow-hidden pointer-events-auto" style={readerStyle} onKeyDown={onReaderKeyDown}>
      <style>{`
        .novel-reader {
          background: #080D13;
          color: #EEEAE2;
        }
        .novel-book-frame {
          height: 100%;
          width: auto;
          max-height: 100%;
          max-width: 100%;
          aspect-ratio: 2 / 3;
          box-sizing: border-box;
          overflow: hidden;
          position: relative;
          border: 1px solid #b8a88f;
          background: #F4EFE6;
          color: #2B2723;
          box-shadow: 0 25px 65px rgba(0,0,0,.42);
        }
        .novel-book-page {
          display: flex;
          flex-direction: column;
          width: 100%;
          height: 100%;
          overflow: hidden;
          background: #F4EFE6;
          color: #2B2723;
        }
        .novel-book-page-header {
          flex-shrink: 0;
          padding: 9% 9% 0;
          text-align: center;
        }
        .novel-book-page-header-title {
          margin-bottom: .5rem;
          color: #8B6148;
          font-size: 9px;
          line-height: 1.35;
          text-transform: uppercase;
          letter-spacing: .24em;
        }
        .novel-book-page-header h1 {
          margin: 0;
          color: #2B2723;
          font-family: Georgia, 'Times New Roman', serif;
          font-size: 20px;
          font-weight: 400;
          line-height: 1.25;
        }
        .novel-book-page-header-ornament {
          margin-top: .5rem;
          color: #8B6148;
          font-size: 12px;
          line-height: 1.4;
        }
        .novel-composer-editable {
          min-width: 0;
          min-height: 0;
          flex: 1 1 auto;
          overflow: hidden;
          padding: 12px 10% 8%;
          outline: none;
          color: #2B2723;
          background: transparent;
          font-family: Georgia, 'Times New Roman', serif;
          font-size: 14px;
          font-weight: 400;
          line-height: 1.72;
          overflow-wrap: anywhere;
        }
        /* Match the authored sheet after a video cover. Keep legacy books unchanged. */
        .novel-book-page[data-video-intro] .novel-composer-editable { font-weight: 700; }
        @media (min-width: 768px) and (not ((pointer: coarse) and (max-height: 500px))) {
          .novel-book-page[data-video-intro] { border: 1px solid transparent; }
          .novel-book-page[data-video-intro] .novel-book-page-header-title { line-height: 1.5; }
          .novel-book-page[data-video-intro] .novel-book-page-header-ornament { line-height: 1rem; }
        }
        .novel-composer-editable img,
        .novel-composer-editable video {
          max-width: 100%;
          height: auto;
          object-fit: contain;
        }
        .novel-composer-editable figure {
          max-width: 100%;
          margin: 1em 0;
        }
        .novel-composer-editable audio {
          display: block;
          width: 100%;
          max-width: 100%;
        }
        .novel-reader-footer {
          border-color: color-mix(in srgb, #8ECBD4 24%, transparent);
          background: #080D13;
          backdrop-filter: blur(18px);
        }
        .novel-reader-footer button {
          color: #EEEAE2;
          transition: color .18s ease, background .18s ease;
        }
        .novel-reader-footer button:hover:not(:disabled) {
          color: #8ECBD4;
          background: rgba(255,255,255,.045);
        }
        .novel-reader-footer button:disabled { opacity: .25; cursor: not-allowed; }
        .novel-reader-footer input[type="range"] { accent-color: #8ECBD4; }
        .novel-reader-page-audio {
          display: inline-flex;
          align-items: center;
          gap: .4rem;
          min-width: 0;
          color: #EEEAE2;
          font-size: 10px;
          white-space: nowrap;
        }
        .novel-reader-page-audio input[type="range"] {
          width: 76px;
          accent-color: #8ECBD4;
        }
        .novel-reader-page-audio button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          border: 1px solid rgba(142,203,212,.42);
          border-radius: 50%;
          color: #8ECBD4;
        }
        .novel-reader-controls button svg { width: 20px; height: 20px; }
        @media (min-width: 768px) and (not ((pointer: coarse) and (max-height: 500px))) {
          .novel-reader-shell:has(.novel-reader) {
            bottom: var(--reader-nav-height, 0px) !important;
          }
          .novel-book-frame { display: grid; place-items: center; }
          .novel-book-page { position: absolute; transform-origin: center; }
          .novel-book-page .novel-composer-editable { overflow: auto; scrollbar-width: thin; }
          .novel-scene-break { position: relative; visibility: hidden; }
          .novel-scene-break::after {
            content: ''; position: absolute; visibility: visible;
            top: 50%; left: 35%; width: 30%;
            border-top: 1px solid currentColor; opacity: .4;
          }
        }
        @media (max-width: 767px), (pointer: coarse) and (max-height: 500px) {
          .dossier-nav.novel-floating-menu { display: none; }
          .dossier-navigation-panel .novel-close-contents { display: flex; }
          .novel-reader-stage { padding: env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left); }
          .novel-book-frame { width: 100%; aspect-ratio: auto; border: none; }
          .novel-book-page { overflow-y: auto; overscroll-behavior: contain; }
          .novel-book-page-header { padding: 20px 5% 0; }
          .novel-book-page-header-title { font-size: 12px; }
          .novel-book-page-header h1 { font-size: 24px; }
          .novel-reader .novel-composer-editable {
            flex: 0 0 auto;
            overflow: visible;
            padding: 14px 5% 20px;
            font-size: 18px;
            line-height: 1.5;
          }
          .novel-reader-footer { padding-inline: max(6px, env(safe-area-inset-left)) max(6px, env(safe-area-inset-right)); }
          .novel-reader-controls {
            display: grid;
            grid-template-columns: auto 1fr auto 1fr auto;
            gap: 0;
            justify-items: center;
          }
          .novel-reader-actions { display: contents; }
          .novel-reader-controls button { min-width: 44px; min-height: 44px; justify-content: center; }
          .novel-reader-controls button svg { width: 21px; height: 21px; }
          .novel-reader-footer > div { padding-inline: 0; }
          .novel-reader-counter { grid-column: 3; grid-row: 1; font-size: 13px; letter-spacing: normal; }
          .novel-reader-page-audio { grid-row: 2; grid-column: 1 / -1; width: 100%; font-size: 13px; gap: 10px; }
          .novel-reader-page-audio input[type="range"] { flex: 1; min-width: 0; height: 40px; }
        }
      `}</style>

      <div
        className="novel-reader-stage min-h-0 flex-1 flex items-center justify-center px-3 py-2"
        onTouchStart={event => { event.stopPropagation(); onTouchStart(event); }}
        onTouchMove={event => event.stopPropagation()}
        onTouchEnd={event => { event.stopPropagation(); onTouchEnd(event); }}
      >
        <div ref={frameRef} className="novel-book-frame">
          {showingCover ? (
            <div className="flex h-full w-full min-h-0 flex-col items-center bg-black text-white">
              {!page?.hide_title && <h1 className="shrink-0 px-3 py-3 text-center font-serif text-lg">{page?.title}</h1>}
              {isCloudflareStreamUrl(cover)
                ? <CloudflareStreamVideo key={cover} src={cover} title={page?.title} className="min-h-0 w-full flex-1" />
                : <video key={cover} src={cover} controls playsInline preload="metadata" className="min-h-0 w-full flex-1 object-contain" />}
              <button type="button" onClick={goNext} className="my-3 inline-flex shrink-0 items-center gap-2 border border-white/40 px-5 py-2 text-sm">
                {t('Start reading',{fr:'Commencer la lecture',en:'Start reading'})}<ChevronRight size={16}/>
              </button>
            </div>
          ) : (
          <div key={currentPage} className="novel-book-page" data-video-intro={cover ? 'true' : undefined}>
            {/* With a video intro, hide_title controls the overlay, not the printed heading. */}
            {currentPage === 0 && (cover || !page?.hide_title) && (
              <div className="novel-book-page-header">
                <p className="novel-book-page-header-title">{dossier?.title || ''}</p>
                <h1>{page?.title || t('Chapter title', { fr: 'Titre du chapitre', en: 'Chapter title' })}</h1>
                <div className="novel-book-page-header-ornament" aria-hidden="true">✦</div>
              </div>
            )}
            {currentPage === 0 && mediaUrl && (
              <figure className="mx-[10%] mt-3 mb-0 shrink-0">
                {isVideoUrl(mediaUrl)
                  ? (isCloudflareStreamUrl(mediaUrl) ? <CloudflareStreamVideo src={mediaUrl} controls className="w-full max-h-32 object-contain" /> : <video src={mediaUrl} controls playsInline className="w-full max-h-32 object-contain" />)
                  : <img src={mediaUrl} alt={page?.title || ''} className="mx-auto max-h-32 max-w-full object-contain cursor-zoom-in" onClick={() => onImageClick?.(mediaUrl)} />}
              </figure>
            )}
            <div
              className="novel-composer-editable"
              dangerouslySetInnerHTML={{__html:activePage.html}}
            />
            {currentPage === 0 && images.length > 0 && (
              <div className="mx-[10%] mt-2 mb-[8%] flex shrink-0 gap-2 overflow-hidden">
                {images.slice(0,2).map((url,index) => <img key={url+index} src={url} alt="" className="max-h-20 max-w-[48%] object-contain cursor-zoom-in" onClick={() => onImageClick?.(url)} />)}
              </div>
            )}
          </div>
          )}
        </div>
      </div>

      <footer className="novel-reader-footer relative z-30 shrink-0 border-t px-2 py-1.5" style={{borderColor:'color-mix(in srgb, var(--novel-accent) 28%, transparent)',backgroundColor:'var(--novel-bg)',paddingBottom:'env(safe-area-inset-bottom)'}}>
        <audio
          key={activeAudioKey}
          ref={audioRef}
          src={activeAudio || undefined}
          preload="metadata"
          className="hidden"
          onPlay={() => setAudioPlaying(true)}
          onPause={() => setAudioPlaying(false)}
          onEnded={() => setAudioPlaying(false)}
          onTimeUpdate={event => setAudioTime(event.currentTarget.currentTime || 0)}
          onLoadedMetadata={event => setAudioDuration(event.currentTarget.duration || 0)}
        />
        <div className="mx-auto max-w-[900px] px-2 sm:px-5">
          <div className="mb-2 h-[2px] overflow-hidden" style={{background:'color-mix(in srgb, var(--novel-text) 15%, transparent)'}}>
            <div className="h-full" style={{width:`${showingCover ? 0 : progress}%`,background:'var(--novel-accent)'}} />
          </div>
          <div className="novel-reader-controls flex min-h-9 items-center justify-between gap-2 sm:gap-4">
            <button type="button" onClick={onOpenContents} title={readerMenuLabel || undefined} className="relative inline-flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs sm:text-sm" aria-label={readerMenuLabel || t('Ouvrir le sommaire',{fr:'Ouvrir le sommaire',en:'Open contents'})}>
              {readerMenuLabel ? <Menu size={18}/> : <BookOpen size={16}/>}
              {readerMenuLabel && unread>0 && <span className="absolute right-0 top-0 rounded-full bg-teal-200 px-1 text-xs text-black">{unread}</span>}
            </button>
            <div className="novel-reader-actions flex min-w-0 items-center justify-center gap-1 sm:gap-2">
              <button type="button" onClick={goPrevious} title={previousTitle || t('Début',{fr:'Début',en:'Beginning'})} aria-label={t('Page précédente',{fr:'Page précédente',en:'Previous page'})} className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] sm:text-xs">
                <ChevronLeft size={16}/>
              </button>
              {activeAudio && (
                <div className="novel-reader-page-audio">
                  <button type="button" onClick={toggleAudio} aria-label={audioPlaying ? t('Pause narration', 'Pause narration') : t('Écouter la page', 'Play page narration')}>
                    {audioPlaying ? <Pause size={14}/> : <Play size={14}/>}
                  </button>
                  <span className="tabular-nums">{formatAudioTime(audioTime)}/{formatAudioTime(audioDuration)}</span>
                  <input type="range" min="0" max={audioDuration || 0} step="0.1" value={Math.min(audioTime,audioDuration || 0)} disabled={!audioDuration} aria-label={t('Narration position', 'Narration position')} onChange={event => {const nextTime=Number(event.target.value); if(audioRef.current) audioRef.current.currentTime=nextTime; setAudioTime(nextTime);}} />
                </div>
              )}
              {onPlayAll && <button type="button" onClick={continuousAudioPlaying ? onStopAll : onPlayAll} className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[10px] sm:text-xs" aria-label={continuousAudioPlaying ? t('Arrêter la lecture continue',{fr:'Arrêter la lecture continue',en:'Stop continuous playback'}) : t('Écouter tout le livre',{fr:'Écouter tout le livre',en:'Listen to the whole book'})}>{continuousAudioPlaying ? <Square size={13}/> : <Headphones size={14}/>}</button>}
              <button type="button" onClick={goNext} title={nextTitle || t('Fin',{fr:'Fin',en:'End'})} aria-label={t('Page suivante',{fr:'Page suivante',en:'Next page'})} className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] sm:text-xs">
                <ChevronRight size={16}/>
              </button>
            </div>
            <span className="novel-reader-counter shrink-0 text-[10px] sm:text-xs tabular-nums tracking-[.12em]" style={{color:'var(--novel-accent)'}}>{showingCover ? t('Cover',{fr:'Couverture',en:'Cover'}) : <>{String(displayedPageNumber).padStart(2,'0')} / {String(totalPages).padStart(2,'0')}</>}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
