import React from 'react';
import { BookOpen, ChevronLeft, ChevronRight } from 'lucide-react';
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

      <div className="novel-reader-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ WebkitOverflowScrolling: 'touch' }}>
        <article className="mx-auto w-full px-6 sm:px-10 lg:px-14 pb-16" style={{ maxWidth: 'var(--novel-column-width)', paddingTop: 'calc(112px + env(safe-area-inset-top))' }}>
          <header className="text-center mb-10 sm:mb-14">
            <p className="text-[10px] sm:text-xs uppercase tracking-[.34em] mb-5" style={{color:'var(--novel-accent)'}}>
              {dossier?.title || 'Dans ta tête'}
            </p>
            <p className="text-[10px] sm:text-xs uppercase tracking-[.28em] mb-4" style={{color:'var(--novel-accent)'}}>
              {heading.eyebrow}
            </p>
            <h1 className="text-[2.15rem] sm:text-5xl md:text-[3.5rem] leading-[1.12] font-normal tracking-[-.025em] text-balance" style={{fontFamily:'var(--novel-title-font)',color:'var(--novel-text)'}}>
              {heading.heading}
            </h1>
            <div className="flex items-center justify-center gap-3 mt-8" aria-hidden="true">
              <span className="h-px w-12 bg-gradient-to-r from-transparent to-[#6dbbc8]/70" />
              <span className="text-xs" style={{color:'var(--novel-accent)'}}>✦</span>
              <span className="h-px w-12 bg-gradient-to-l from-transparent to-[#6dbbc8]/70" />
            </div>
          </header>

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

          {audioUrl && (
            <section className="mb-8 border-y py-4" style={{borderColor:'color-mix(in srgb, var(--novel-accent) 28%, transparent)'}} aria-label={t('Narration audio','Narration audio')}>
              <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[.2em]" style={{color:'var(--novel-accent)'}}>
                <span aria-hidden="true">♫</span><span>{t('Narration audio','Narration audio')}</span>
              </div>
              <audio key={audioUrl} src={audioUrl} controls preload="metadata" className="w-full" />
            </section>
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

      <footer className="relative z-30 shrink-0 border-t backdrop-blur-xl" style={{borderColor:'color-mix(in srgb, var(--novel-accent) 28%, transparent)',backgroundColor:'var(--novel-bg)',paddingBottom:'env(safe-area-inset-bottom)',boxShadow:'0 -8px 22px rgba(0,0,0,.08)'}}>
        <div className="mx-auto max-w-[820px] px-3 sm:px-8 pt-3 pb-3">
          <div className="flex items-center justify-between gap-3 mb-3">
            <button
              type="button"
              onClick={onOpenContents}
              className="inline-flex items-center gap-2 text-xs sm:text-sm transition-colors"
              style={{color:'var(--novel-text)'}}
            >
              <BookOpen size={16} />
              <span>{t('Sommaire', 'Contents')}</span>
            </button>
            <span className="text-[10px] sm:text-xs tabular-nums tracking-[.16em]" style={{color:'var(--novel-accent)'}}>
              {String(pageNumber).padStart(2, '0')} / {String(totalPages).padStart(2, '0')}
            </span>
          </div>
          <div className="h-px w-full mb-3 overflow-hidden" style={{background:'color-mix(in srgb, var(--novel-text) 18%, transparent)'}}>
            <div className="h-full bg-[#78c6d1] transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onPrevious}
              disabled={!onPrevious}
              className="min-w-0 flex items-center gap-2 rounded-md border px-3 py-2.5 text-left disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
              style={{color:'var(--novel-text)',borderColor:'color-mix(in srgb, var(--novel-text) 20%, transparent)'}}
            >
              <ChevronLeft size={18} className="shrink-0" />
              <span className="min-w-0">
                <span className="block text-[9px] uppercase tracking-[.2em]" style={{color:'var(--novel-accent)'}}>{t('Précédent', 'Previous')}</span>
                <span className="block truncate text-xs sm:text-sm">{previousTitle || t('Début', 'Beginning')}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={!onNext}
              className="min-w-0 flex items-center justify-end gap-2 rounded-md border px-3 py-2.5 text-right disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
              style={{color:'var(--novel-text)',borderColor:'color-mix(in srgb, var(--novel-accent) 42%, transparent)',backgroundColor:'color-mix(in srgb, var(--novel-accent) 8%, transparent)'}}
            >
              <span className="min-w-0">
                <span className="block text-[9px] uppercase tracking-[.2em]" style={{color:'var(--novel-accent)'}}>{t('Suivant', 'Next')}</span>
                <span className="block truncate text-xs sm:text-sm">{nextTitle || t('Fin', 'End')}</span>
              </span>
              <ChevronRight size={18} className="shrink-0" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
