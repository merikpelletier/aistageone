import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, BookOpen, ChevronLeft, ChevronRight, Pause, Play, Volume2, X } from 'lucide-react';
import CloudflareStreamVideo, { isCloudflareStreamUrl } from '@/components/CloudflareStreamVideo';
import { useStudioTranslation } from '@/lib/useStudioTranslation';

function getNovelHeading(title = '') {
  const value = String(title).trim();
  const chapter = value.match(/^([IVXLCDM]+)\s*[—–-]\s*(.+)$/i);
  if (chapter) {
    const continuation = /\s*\(suite\)$/i.test(chapter[2]);
    return {
      eyebrow: `CHAPITRE ${chapter[1].toUpperCase()}${continuation ? ' · SUITE' : ''}`,
      heading: chapter[2].replace(/\s*\(suite\)$/i, ''),
    };
  }
  const introduction = value.match(/^Introduction\s*[—–-]\s*(.+)$/i);
  if (introduction) return { eyebrow: 'INTRODUCTION', heading: introduction[1] };
  if (/^épilogue$/i.test(value)) return { eyebrow: 'ÉPILOGUE', heading: value };
  return { eyebrow: 'LECTURE', heading: value };
}

function formatNovelContent(content = '', designSeparator = 'ornament') {
  const source = String(content || '');
  if (!source) return '';

  const dividerPattern = /<div class="my-8 text-center text-white\/40 text-sm tracking-\[0\.35em\]">[\s\S]*?<\/div>/g;
  const dividers = source.match(dividerPattern) || [];
  const chunks = source.split(dividerPattern);

  if (/<p[\s>]/i.test(source)) return source;

  return chunks.map((chunk, index) => {
    const paragraphs = chunk.split(/\n\s*\n/g).map(part => part.trim()).filter(Boolean);
    const html = paragraphs.map((paragraph, paragraphIndex) => {
      const plainStart = paragraph.replace(/<[^>]*>/g, '').trim();
      const dropCap = paragraphIndex === 0 && plainStart && !/^[—–-]/.test(plainStart);
      return `<p${dropCap ? ' class="novel-dropcap"' : ''}>${paragraph.replace(/\n/g, '<br />')}</p>`;
    }).join('');
    const separator = designSeparator;
    const divider = dividers[index] && separator !== 'none'
      ? (separator === 'minimal'
        ? '<div class="novel-scene-break novel-scene-break-minimal" aria-hidden="true"><span></span></div>'
        : '<div class="novel-scene-break" aria-hidden="true"><span>✦</span><span>✦</span><span>✦</span></div>')
      : '';
    return html + divider;
  }).join('');
}

function isVideoUrl(url = '') {
  return /\.(mp4|webm|ogg)(\?|$)/i.test(url) || isCloudflareStreamUrl(url);
}

function formatAudioTime(value = 0) {
  if (!Number.isFinite(value) || value < 0) return '0:00';
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export default function NovelReaderPage({
  dossier,
  page,
  pageNumber = 1,
  totalPages = 1,
  previousTitle = '',
  nextTitle = '',
  onPrevious,
  onNext,
  onOpenContents,
  mediaUrl = '',
  images = [],
  audioUrl = '',
  appearance: appearanceValue = null,
  onImageClick,
}) {
  const t = useStudioTranslation();
  const design = appearanceValue || {};
  const heading = getNovelHeading(page?.title || '');
  const formattedContent = formatNovelContent(page?.content || '', design.sceneSeparator || 'ornament');
  const progress = totalPages > 0 ? Math.min(100, Math.max(0, (pageNumber / totalPages) * 100)) : 0;
  const audioRef = useRef(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioExpanded, setAudioExpanded] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioVolume, setAudioVolume] = useState(0.85);
  const hasNarration = Boolean(audioUrl);

  useEffect(() => {
    const audio = audioRef.current;
    setAudioPlaying(false);
    setAudioExpanded(false);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    return () => audio?.pause();
  }, [audioUrl]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = audioVolume;
  }, [audioVolume, audioUrl]);

  const toggleAudio = async () => {
    const audio = audioRef.current;
    if (!audio || !hasNarration) return;
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        setAudioPlaying(false);
      }
    } else {
      audio.pause();
    }
  };

  const seekAudio = (value) => {
    const nextTime = Number(value);
    if (!audioRef.current || !Number.isFinite(nextTime)) return;
    audioRef.current.currentTime = nextTime;
    setAudioCurrentTime(nextTime);
  };

  const setVolume = (value) => {
    const nextVolume = Math.max(0, Math.min(1, Number(value)));
    setAudioVolume(nextVolume);
    if (audioRef.current) audioRef.current.volume = nextVolume;
  };

  const fontFamilies = {
    serif: "Georgia, 'Times New Roman', serif",
    sans: "Arial, Helvetica, sans-serif",
    rounded: "'Trebuchet MS', system-ui, sans-serif",
    mono: "'Courier New', monospace",
  };
  const bodyFont = fontFamilies[design.bodyFont] || fontFamilies.serif;
  const titleFont = fontFamilies[design.titleFont] || fontFamilies.serif;
  const readerStyle = {
    '--novel-bg': design.background || '#0B1015',
    '--novel-text': design.text || '#EEEAE2',
    '--novel-accent': design.accent || '#8ECBD4',
    '--novel-body-font': bodyFont,
    '--novel-title-font': titleFont,
    '--novel-font-size': `${design.readerFontSize || 19}px`,
    '--novel-line-height': design.readerLineHeight || 1.88,
    '--novel-paragraph-spacing': `${design.paragraphSpacing || 1.18}em`,
    '--novel-column-width': `${design.readerMaxWidth || 820}px`,
    '--novel-drop-cap-size': design.dropCaps === false ? '0' : '3.45em',
  };
  const readerBackgroundStyle = {
    backgroundColor: design.background || '#0B1015',
    ...(design.backgroundImage ? {
      backgroundImage: `url(${JSON.stringify(design.backgroundImage)})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center top',
      backgroundRepeat: 'no-repeat',
    } : {}),
  };

  return (
    <div className="novel-reader absolute inset-0 flex flex-col overflow-hidden pointer-events-auto" style={{...readerStyle,...readerBackgroundStyle}}>
      <style>{`
        .novel-reader {
          background-color: var(--novel-bg);
          color: var(--novel-text);
        }
        .novel-reader-header {
          flex: 0 0 clamp(300px, 44vh, 410px);
          padding: calc(112px + env(safe-area-inset-top)) 24px 26px;
        }
        .novel-reader-header-content {
          max-width: min(100%, var(--novel-column-width));
        }
        @media (max-width: 640px) {
          .novel-reader-header {
            flex-basis: clamp(230px, 36vh, 300px);
            padding: calc(86px + env(safe-area-inset-top)) 18px 18px;
          }
        }
        .novel-reader-scroll {
          scrollbar-width: thin;
          scrollbar-color: rgba(150, 190, 198, .28) transparent;
        }
        .novel-reader-prose {
          color: var(--novel-text);
          font-family: var(--novel-body-font);
          font-size: clamp(1rem, 1.18vw, var(--novel-font-size));
          font-weight: 400;
          line-height: var(--novel-line-height);
          letter-spacing: .006em;
          overflow-wrap: anywhere;
        }
        .novel-reader-prose p {
          margin: 0 0 var(--novel-paragraph-spacing);
          text-indent: 1.35em;
          font-weight: 400;
        }
        .novel-reader-prose p:first-child {
          text-indent: 0;
        }
        .novel-reader-prose p.novel-dropcap::first-letter {
          float: left;
          color: var(--novel-accent);
          font-size: var(--novel-drop-cap-size);
          line-height: .82;
          padding: .09em .12em 0 0;
        }
        .novel-reader-prose strong {
          color: var(--novel-text);
          font-weight: 700;
        }
        .novel-reader-prose em {
          color: var(--novel-text);
          font-style: italic;
        }
        .novel-reader-prose br {
          content: '';
          display: block;
          margin-top: .35em;
        }
        .novel-reader-prose .novel-scene-break {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 1rem;
          margin: 2.6rem auto;
          color: var(--novel-accent);
          font-family: Georgia, 'Times New Roman', serif;
          font-size: .9rem;
          letter-spacing: .5em;
        }
        .novel-reader-prose .novel-scene-break-minimal span {
          display: block;
          width: 3.5rem;
          height: 1px;
          background: var(--novel-accent);
          opacity: .65;
        }
        @media (max-width: 640px) {
          .novel-reader-prose {
            font-size: max(1rem, var(--novel-font-size));
            line-height: var(--novel-line-height);
          }
          .novel-reader-prose p {
            margin-bottom: 1.05em;
          }
        }
      `}</style>

      <header className="novel-reader-header relative z-10 shrink-0 flex flex-col items-center justify-end text-center">
        <div className="novel-reader-header-content mx-auto w-full">
          <p className="text-[10px] sm:text-xs uppercase tracking-[.34em] mb-5" style={{color:'var(--novel-accent)'}}>
            {dossier?.title || 'Dans ta tête'}
          </p>
          <p className="text-[10px] sm:text-xs uppercase tracking-[.28em] mb-4" style={{color:'var(--novel-accent)'}}>
            {heading.eyebrow}
          </p>
          <h1 className="text-[2.15rem] sm:text-5xl md:text-[3.5rem] leading-[1.12] font-normal tracking-[-.025em] text-balance" style={{fontFamily:'var(--novel-title-font)',color:'var(--novel-text)'}}>
            {heading.heading}
          </h1>
          <div className="flex items-center justify-center gap-3 mt-7" aria-hidden="true">
            <span className="h-px w-12 bg-gradient-to-r from-transparent to-[#6dbbc8]/70" />
            <span className="text-xs" style={{color:'var(--novel-accent)'}}>✦</span>
            <span className="h-px w-12 bg-gradient-to-l from-transparent to-[#6dbbc8]/70" />
          </div>
        </div>
      </header>

      <div className="novel-reader-scroll relative z-0 min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ WebkitOverflowScrolling: 'touch' }}>
        <article className="mx-auto w-full px-6 sm:px-10 lg:px-14 pt-6 sm:pt-8 pb-10" style={{ maxWidth: 'var(--novel-column-width)' }}>
          {mediaUrl && (
            <figure className="mb-10 sm:mb-12 overflow-hidden border border-white/10 bg-black/30">
              {isVideoUrl(mediaUrl) ? (
                isCloudflareStreamUrl(mediaUrl)
                  ? <CloudflareStreamVideo src={mediaUrl} controls className="w-full max-h-[480px]" />
                  : <video src={mediaUrl} controls playsInline className="w-full max-h-[480px] object-contain" />
              ) : (
                <img
                  src={mediaUrl}
                  alt={page?.title || ''}
                  className="w-full max-h-[480px] object-contain cursor-zoom-in"
                  onClick={() => onImageClick?.(mediaUrl)}
                />
              )}
            </figure>
          )}

          {formattedContent && (
            <div className="novel-reader-prose" dangerouslySetInnerHTML={{ __html: formattedContent }} />
          )}

          {(images || []).length > 0 && (
            <div className={`mt-12 grid gap-3 ${images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {images.map((url, index) => (
                <div key={`${url}-${index}`} className="overflow-hidden border border-white/10 bg-black/30">
                  {isVideoUrl(url) ? (
                    isCloudflareStreamUrl(url)
                      ? <CloudflareStreamVideo src={url} controls className="w-full max-h-[420px]" />
                      : <video src={url} controls playsInline className="w-full max-h-[420px] object-contain" />
                  ) : (
                    <img
                      src={url}
                      alt=""
                      className="w-full max-h-[420px] object-contain cursor-zoom-in"
                      onClick={() => onImageClick?.(url)}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-14 pt-6 border-t border-white/10 text-center">
            <span className="text-[10px] uppercase tracking-[.28em] text-white/30">
              {t('Fin de la page', 'End of page')}
            </span>
          </div>
        </article>
      </div>

      <footer className="relative z-40 shrink-0 border-t backdrop-blur-xl" style={{borderColor:'color-mix(in srgb, var(--novel-accent) 24%, transparent)',backgroundColor:'var(--novel-bg)',paddingBottom:'env(safe-area-inset-bottom)',minHeight:'58px'}}>
        <audio
          ref={audioRef}
          key={audioUrl || 'no-narration'}
          src={audioUrl || undefined}
          preload="metadata"
          className="hidden"
          onPlay={() => setAudioPlaying(true)}
          onPause={() => setAudioPlaying(false)}
          onEnded={() => setAudioPlaying(false)}
          onTimeUpdate={event => setAudioCurrentTime(event.currentTarget.currentTime || 0)}
          onLoadedMetadata={event => setAudioDuration(event.currentTarget.duration || 0)}
          onDurationChange={event => setAudioDuration(event.currentTarget.duration || 0)}
        />

        {audioExpanded && hasNarration && (
          <section
            className="absolute left-3 right-3 z-50 rounded-lg border p-3 shadow-2xl backdrop-blur-xl sm:left-1/2 sm:right-auto sm:w-[min(560px,calc(100%-32px))] sm:-translate-x-1/2"
            style={{bottom:'calc(100% + 8px)',backgroundColor:'var(--novel-bg)',borderColor:'color-mix(in srgb, var(--novel-accent) 38%, transparent)',color:'var(--novel-text)'}}
            aria-label={t('Narration controls','Narration controls')}
          >
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[9px] uppercase tracking-[.22em]" style={{color:'var(--novel-accent)'}}>{t('Narration du chapitre','Chapter narration')}</p>
                <p className="truncate text-sm">{page?.title || dossier?.title || t('Narration','Narration')}</p>
              </div>
              <button type="button" onClick={() => setAudioExpanded(false)} className="rounded p-1.5" aria-label={t('Fermer le lecteur audio','Close audio player')}>
                <X size={17}/>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-10 shrink-0 text-[10px] tabular-nums">{formatAudioTime(audioCurrentTime)}</span>
              <input
                type="range"
                min="0"
                max={audioDuration || 0}
                step="0.1"
                value={Math.min(audioCurrentTime, audioDuration || 0)}
                disabled={!audioDuration}
                onChange={event => seekAudio(event.target.value)}
                className="min-w-0 flex-1 accent-current"
                aria-label={t('Position dans la narration','Narration position')}
              />
              <span className="w-10 shrink-0 text-right text-[10px] tabular-nums">{formatAudioTime(audioDuration)}</span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <button type="button" onClick={toggleAudio} className="inline-flex items-center gap-2 rounded px-2 py-1 text-xs" style={{backgroundColor:'color-mix(in srgb, var(--novel-accent) 14%, transparent)'}}>
                {audioPlaying ? <Pause size={15}/> : <Play size={15}/>}
                {audioPlaying ? t('Pause','Pause') : t('Lecture','Play')}
              </button>
              <label className="flex items-center gap-2 text-xs" aria-label={t('Volume','Volume')}>
                <Volume2 size={15}/>
                <input type="range" min="0" max="1" step="0.05" value={audioVolume} onChange={event => setVolume(event.target.value)} className="w-20 accent-current"/>
              </label>
            </div>
          </section>
        )}

        <div className="mx-auto max-w-[900px] px-3 sm:px-8 py-1.5">
          <div className="h-[2px] w-full mb-1.5 overflow-hidden" style={{background:'color-mix(in srgb, var(--novel-text) 16%, transparent)'}}>
            <div className="h-full transition-all duration-300" style={{width:`${progress}%`,background:'var(--novel-accent)'}} />
          </div>
          <div className="flex h-9 items-center justify-between gap-1.5 sm:gap-4">
            <button
              type="button"
              onClick={onOpenContents}
              className="inline-flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs sm:text-sm transition-colors hover:bg-black/5"
              style={{color:'var(--novel-text)'}}
              aria-label={t('Ouvrir le sommaire','Open contents')}
              title={t('Sommaire','Contents')}
            >
              <BookOpen size={16}/>
              <span className="hidden xs:inline">{t('Sommaire','Contents')}</span>
            </button>

            <div className="flex min-w-0 items-center justify-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={onPrevious}
                disabled={!onPrevious}
                title={previousTitle || t('Début','Beginning')}
                aria-label={t('Chapitre précédent','Previous chapter')}
                className="rounded p-1.5 transition-colors hover:bg-black/5 disabled:opacity-25 disabled:cursor-not-allowed"
                style={{color:'var(--novel-text)'}}
              >
                <ChevronLeft size={18}/>
              </button>
              <button
                type="button"
                onClick={toggleAudio}
                disabled={!hasNarration}
                title={hasNarration ? t('Lire la narration','Play narration') : t('Aucune narration pour ce chapitre','No narration for this chapter')}
                aria-label={audioPlaying ? t('Mettre la narration en pause','Pause narration') : t('Lire la narration','Play narration')}
                className="rounded-full p-1.5 transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-30"
                style={{color:'var(--novel-accent)'}}
              >
                {audioPlaying ? <Pause size={19}/> : <Play size={19}/>}
              </button>
              <button
                type="button"
                onClick={() => setAudioExpanded(value => !value)}
                disabled={!hasNarration}
                title={t('Commandes de narration','Narration controls')}
                aria-label={t('Ouvrir les commandes de narration','Open narration controls')}
                aria-expanded={audioExpanded}
                className="rounded p-1.5 transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-30"
                style={{color:'var(--novel-text)'}}
              >
                <AudioLines size={17}/>
              </button>
              <button
                type="button"
                onClick={onNext}
                disabled={!onNext}
                title={nextTitle || t('Fin','End')}
                aria-label={t('Chapitre suivant','Next chapter')}
                className="rounded p-1.5 transition-colors hover:bg-black/5 disabled:opacity-25 disabled:cursor-not-allowed"
                style={{color:'var(--novel-text)'}}
              >
                <ChevronRight size={18}/>
              </button>
            </div>

            <span className="shrink-0 text-[10px] sm:text-xs tabular-nums tracking-[.12em]" style={{color:'var(--novel-accent)'}}>
              {String(pageNumber).padStart(2, '0')} / {String(totalPages).padStart(2, '0')}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
