import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Pause, Play, AudioLines, Headphones, Square } from 'lucide-react';
import CloudflareStreamVideo, { isCloudflareStreamUrl } from '@/components/CloudflareStreamVideo';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { parseNovelBookContent } from '@/lib/novelBookContent';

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
  if (/^épilogue$/i.test(value)) return { eyebrow: 'ÉPILOGUE', heading: value };
  const introduction = value.match(/^Introduction\s*[—–-]\s*(.+)$/i);
  if (introduction) return { eyebrow: 'INTRODUCTION', heading: introduction[1] };
  return { eyebrow: 'LECTURE', heading: value };
}

function formatNovelPageHtml(html = '', { showDropCap = false, sceneSeparator = 'ornament' } = {}) {
  const source = String(html || '');
  if (!source || typeof DOMParser === 'undefined') return source;
  const parsed = new DOMParser().parseFromString(source, 'text/html');
  const dividers = Array.from(parsed.body.querySelectorAll('div')).filter(element =>
    /my-8/.test(element.className || '') && /✦/.test(element.textContent || '')
  );

  dividers.forEach(element => {
    if (sceneSeparator === 'none') {
      element.remove();
      return;
    }
    const divider = parsed.createElement('div');
    divider.className = sceneSeparator === 'minimal'
      ? 'novel-scene-break novel-scene-break-minimal'
      : 'novel-scene-break';
    divider.setAttribute('aria-hidden', 'true');
    if (sceneSeparator === 'minimal') {
      divider.appendChild(parsed.createElement('span'));
    } else {
      ['✦', '✦', '✦'].forEach(symbol => {
        const ornament = parsed.createElement('span');
        ornament.textContent = symbol;
        divider.appendChild(ornament);
      });
    }
    element.replaceWith(divider);
  });

  if (showDropCap) {
    let markNextParagraph = true;
    Array.from(parsed.body.children).forEach(element => {
      if (element.classList?.contains('novel-scene-break')) {
        markNextParagraph = true;
        return;
      }
      if (!markNextParagraph || element.tagName !== 'P') return;
      const firstText = element.textContent?.trim() || '';
      if (firstText && !/^[—–-]/.test(firstText)) element.classList.add('novel-dropcap');
      markNextParagraph = false;
    });
  }
  return parsed.body.innerHTML;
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
  onPrevious, onNext, onOpenContents, mediaUrl = '', images = [], audioUrl = '',
  appearance: appearanceValue = null, onImageClick, onPageCountChange,
  onPlayAll, onStopAll, continuousAudioPlaying = false,
}) {
  const t = useStudioTranslation();
  const design = appearanceValue || {};
  const heading = getNovelHeading(page?.title || '');
  const sourcePages = useMemo(() => parseNovelBookContent(page?.content || ''), [page?.content]);
  const [renderedPages, setRenderedPages] = useState(sourcePages);
  const [currentPage, setCurrentPage] = useState(0);
  const bookFrameRef = useRef(null);
  const proseRef = useRef(null);
  const paginationRunRef = useRef(0);
  const [audioPlaying, setAudioPlaying] = useState(false);

  const [audioTime, setAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const audioRef = React.useRef(null);
  const touchStart = React.useRef(null);
  const activePage = renderedPages[Math.min(currentPage, renderedPages.length - 1)] || { html: '', audioUrl: '' };
  const activeAudio = activePage.audioUrl || '';
  const activeAudioKey = `${page?.id || ''}:${currentPage}:${activeAudio}`;
  const reserveNarrationSlot = sourcePages.some(sourcePage => Boolean(sourcePage.audioUrl));
  const formattedActiveHtml = useMemo(() => formatNovelPageHtml(activePage.html, {
    showDropCap: currentPage === 0 && design.dropCaps !== false,
    sceneSeparator: design.sceneSeparator || 'ornament',
  }), [activePage.html, currentPage, design.dropCaps, design.sceneSeparator]);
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
    setCurrentPage(0);
    setRenderedPages(sourcePages);
    setAudioPlaying(false);
    setAudioTime(0);
    setAudioDuration(0);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [page?.id, sourcePages]);

  useEffect(() => {
    const frame = bookFrameRef.current;
    const prose = proseRef.current;
    if (!frame || !prose) return;
    const run = ++paginationRunRef.current;
    let cancelled = false;

    const paginate = () => {
      if (cancelled || run !== paginationRunRef.current) return;
      const style = window.getComputedStyle(prose);
      const height = prose.clientHeight;
      const width = prose.clientWidth;
      if (!height || !width) return;

      const measure = document.createElement('div');
      measure.className = 'novel-book-prose';
      measure.style.cssText = [
        'position:fixed','left:-100000px','top:0','visibility:hidden','pointer-events:none',
        'box-sizing:border-box',`width:${width}px`,`font-family:${style.fontFamily}`,
        `font-size:${style.fontSize}`,`font-weight:${style.fontWeight}`,
        `line-height:${style.lineHeight}`,`letter-spacing:${style.letterSpacing}`,'overflow-wrap:anywhere'
      ].join(';');
      document.body.appendChild(measure);

      const output = [];
      sourcePages.forEach(sourcePage => {
        const parsed = new DOMParser().parseFromString(sourcePage.html || '<p><br></p>', 'text/html');
        const blocks = Array.from(parsed.body.childNodes).filter(node => node.nodeType === 1 || (node.nodeType === 3 && node.textContent.trim()));
        let current = [];
        let audioPending = sourcePage.audioUrl || '';
        const fits = html => {
          measure.innerHTML = html || '<p><br></p>';
          return measure.scrollHeight <= height;
        };
        const flush = () => {
          if (!current.length) return;
          output.push({ html: current.join(''), audioUrl: audioPending });
          audioPending = '';
          current = [];
        };

        blocks.forEach(node => {
          const html = node.nodeType === 1 ? node.outerHTML : `<p>${node.textContent}</p>`;
          if (fits([...current, html].join(''))) {
            current.push(html);
            return;
          }
          if (current.length) flush();
          if (fits(html)) {
            current.push(html);
            return;
          }

          const text = (node.textContent || '').trim();
          const words = text.split(/\s+/).filter(Boolean);
          const tag = node.nodeType === 1 && ['P','H2','H3','H4','BLOCKQUOTE'].includes(node.tagName) ? node.tagName.toLowerCase() : 'p';
          let chunk = '';
          words.forEach(word => {
            const candidate = chunk ? chunk + ' ' + word : word;
            const trial = `<${tag}>${candidate}</${tag}>`;
            if (chunk && !fits([...current, trial].join(''))) {
              current.push(`<${tag}>${chunk}</${tag}>`);
              flush();
              chunk = word;
            } else chunk = candidate;
          });
          if (chunk) current.push(`<${tag}>${chunk}</${tag}>`);
        });
        flush();
        if (!blocks.length) output.push({ html: '<p><br></p>', audioUrl: audioPending });
      });

      measure.remove();
      if (cancelled || run !== paginationRunRef.current) return;
      const nextRenderedPages = output.length ? output : [{ html: '<p><br></p>', audioUrl: '' }];
      setRenderedPages(nextRenderedPages);
      onPageCountChange?.(page?.id, nextRenderedPages.length);
      setCurrentPage(index => Math.min(index, Math.max(0, nextRenderedPages.length - 1)));
    };

    const timer = window.setTimeout(paginate, 80);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => paginate()) : null;
    observer?.observe(frame);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [sourcePages, design.readerFontSize, design.readerLineHeight, design.bodyFont, design.titleFont, design.paragraphSpacing, design.dropCaps, mediaUrl, images.length, page?.id, onPageCountChange]);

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

  const goNext = () => {
    if (currentPage < renderedPages.length - 1) setCurrentPage(value => value + 1);
    else onNext?.();
  };
  const goPrevious = () => {
    if (currentPage > 0) setCurrentPage(value => value - 1);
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
          background: radial-gradient(ellipse at 50% 34%, #111C25 0%, #080D13 68%, #05090E 100%);
          color: var(--novel-text);
        }
        .novel-book-frame {
          aspect-ratio: 2 / 3;
          width: min(100%, calc((100vh - 180px) * 2 / 3));
          max-height: calc(100% - 16px);
          overflow: hidden;
          position: relative;
          background-color: var(--novel-bg);
          background-image: none;
          border: 1px solid color-mix(in srgb, var(--novel-accent) 25%, transparent);
          box-shadow: 0 24px 70px rgba(0,0,0,.48), inset 0 0 0 1px rgba(255,255,255,.035);
        }
        .novel-book-page {
          height: 100%;
          overflow: hidden;
          padding: 8.5% 9% 7%;
          font-family: var(--novel-body-font);
          color: var(--novel-text);
          animation: novel-page-in .22s ease-out;
        }
        .novel-book-heading { color: var(--novel-text); text-align: center; margin-bottom: 2rem; }
        .novel-book-kicker {
          color: var(--novel-accent);
          font-size: 10px;
          text-transform: uppercase;
          letter-spacing: .34em;
          margin-bottom: 1.15rem;
        }
        .novel-book-eyebrow {
          color: color-mix(in srgb, var(--novel-text) 48%, transparent);
          font-size: 10px;
          text-transform: uppercase;
          letter-spacing: .28em;
          margin-bottom: 1rem;
        }
        .novel-book-title {
          color: var(--novel-text);
          font-family: var(--novel-title-font);
          font-size: clamp(2rem, 4vw, 2.65rem);
          font-weight: 400;
          line-height: 1.12;
          letter-spacing: -.025em;
          text-wrap: balance;
        }
        .novel-book-ornament {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: .75rem;
          margin-top: 1.65rem;
          color: var(--novel-accent);
        }
        .novel-book-ornament span:not(.novel-book-star) {
          width: 3rem;
          height: 1px;
          background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--novel-accent) 70%, transparent));
        }
        .novel-book-ornament span:last-child { transform: scaleX(-1); }
        .novel-book-prose {
          color: var(--novel-text);
          font-family: var(--novel-body-font);
          font-size: clamp(1rem, 1.18vw, var(--novel-font-size));
          font-weight: 400;
          line-height: var(--novel-line-height);
          letter-spacing: .006em;
          overflow-wrap: anywhere;
        }
        .novel-book-prose p {
          margin: 0 0 var(--novel-paragraph-spacing);
          text-indent: 1.35em;
          font-weight: 400;
        }
        .novel-book-prose p:first-child { text-indent: 0; }
        .novel-book-prose p.novel-dropcap::first-letter {
          float: left;
          color: var(--novel-accent);
          font-size: var(--novel-drop-cap-size);
          line-height: .82;
          padding: .09em .12em 0 0;
        }
        .novel-book-prose strong { color: var(--novel-text); font-weight: 700; }
        .novel-book-prose em { color: var(--novel-text); font-style: italic; }
        .novel-book-prose br { content: ''; display: block; margin-top: .35em; }
        .novel-book-prose .novel-scene-break {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 1rem;
          margin: 2.2rem auto;
          color: var(--novel-accent);
          font-family: Georgia, 'Times New Roman', serif;
          font-size: .9rem;
          letter-spacing: .5em;
        }
        .novel-book-prose .novel-scene-break-minimal span {
          display: block;
          width: 3.5rem;
          height: 1px;
          background: var(--novel-accent);
          opacity: .65;
        }
        .novel-book-media {
          margin: 0 0 1rem;
          flex-shrink: 0;
          overflow: hidden;
          border: 1px solid rgba(255,255,255,.10);
          background: rgba(0,0,0,.30);
          padding: .5rem;
        }
        .novel-book-gallery {
          margin-top: .8rem;
          display: grid;
          grid-template-columns: repeat(2,minmax(0,1fr));
          gap: .55rem;
          flex-shrink: 0;
          overflow: hidden;
        }
        .novel-book-gallery img {
          display: block;
          width: 100%;
          max-height: 5rem;
          object-fit: contain;
          border: 1px solid rgba(255,255,255,.10);
          background: rgba(0,0,0,.30);
        }
        .novel-book-end {
          flex-shrink: 0;
          margin-top: .8rem;
          padding-top: .7rem;
          border-top: 1px solid rgba(255,255,255,.10);
          color: rgba(255,255,255,.30);
          text-align: center;
          font-size: 9px;
          text-transform: uppercase;
          letter-spacing: .28em;
        }
        .novel-reader-footer {
          border-color: color-mix(in srgb, var(--novel-accent) 24%, transparent);
          background: color-mix(in srgb, var(--novel-bg) 94%, transparent);
          backdrop-filter: blur(18px);
        }
        .novel-reader-footer button {
          color: color-mix(in srgb, var(--novel-text) 78%, transparent);
          transition: color .18s ease, background .18s ease, border-color .18s ease;
        }
        .novel-reader-footer button:hover:not(:disabled) {
          color: var(--novel-text);
          background: rgba(255,255,255,.045);
        }
        .novel-reader-footer button:disabled { opacity: .25; cursor: not-allowed; }
        .novel-reader-footer input[type="range"] { accent-color: var(--novel-accent); }
        .novel-book-audio {
          flex: 0 0 42px;
          min-height: 42px;
          display: flex;
          align-items: center;
          gap: .65rem;
          margin-top: .35rem;
          padding: .3rem .55rem;
          border-top: 1px solid color-mix(in srgb, var(--novel-accent) 28%, transparent);
          border-bottom: 1px solid color-mix(in srgb, var(--novel-accent) 18%, transparent);
          background: color-mix(in srgb, var(--novel-accent) 5%, transparent);
        }
        .novel-book-audio-empty { visibility: hidden; }
        .novel-book-audio-play {
          width: 28px;
          height: 28px;
          flex: 0 0 28px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border: 1px solid color-mix(in srgb, var(--novel-accent) 42%, transparent);
          border-radius: 50%;
          color: var(--novel-accent);
          background: color-mix(in srgb, var(--novel-accent) 9%, transparent);
        }
        .novel-book-audio-main { min-width: 0; flex: 1; }
        .novel-book-audio-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: .5rem;
          color: color-mix(in srgb, var(--novel-text) 68%, transparent);
          font-size: 9px;
          line-height: 1.2;
          letter-spacing: .08em;
        }
        .novel-book-audio-heading span:first-child {
          display: inline-flex;
          align-items: center;
          gap: .3rem;
          text-transform: uppercase;
          letter-spacing: .12em;
        }
        .novel-book-audio input[type="range"] {
          display: block;
          width: 100%;
          height: 12px;
          margin: .12rem 0 0;
          accent-color: var(--novel-accent);
          cursor: pointer;
        }
        .novel-book-audio input[type="range"]:disabled { opacity: .35; cursor: default; }
        @media (max-width: 640px) {
          .novel-book-audio { flex-basis: 40px; min-height: 40px; padding-inline: .35rem; }
          .novel-book-audio-heading { font-size: 8px; }
        }
        @keyframes novel-page-in {
          from { opacity: .55; transform: translateX(8px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @media (max-width: 640px) {
          .novel-book-frame { width: min(100%, calc((100dvh - 164px) * 2 / 3)); }
          .novel-book-page { padding: 8% 8% 7%; }
          .novel-book-heading { margin-bottom: 1.35rem; }
          .novel-book-kicker { margin-bottom: .8rem; }
          .novel-book-eyebrow { margin-bottom: .7rem; }
          .novel-book-title { font-size: clamp(1.8rem, 7vw, 2.25rem); }
          .novel-book-ornament { margin-top: 1.1rem; }
          .novel-book-prose {
            font-size: max(1rem, var(--novel-font-size));
            line-height: var(--novel-line-height);
          }
          .novel-book-prose p { margin-bottom: 1.05em; }
        }
      `}</style>

      <div
        className="min-h-0 flex-1 flex items-center justify-center px-3 py-2"
        onTouchStart={event => { event.stopPropagation(); onTouchStart(event); }}
        onTouchMove={event => event.stopPropagation()}
        onTouchEnd={event => { event.stopPropagation(); onTouchEnd(event); }}
      >
        <div ref={bookFrameRef} className="novel-book-frame" style={{
          '--novel-paper-image': design.backgroundImage ? `url(${JSON.stringify(design.backgroundImage)})` : 'none',
        }}>
          <div className="novel-book-page flex flex-col">
            {currentPage === 0 && !page?.hide_title && (
              <header className="novel-book-heading shrink-0">
                <p className="novel-book-kicker">{dossier?.title || 'Dans ta tête'}</p>
                <p className="novel-book-eyebrow">{heading.eyebrow}</p>
                <h1 className="novel-book-title">{heading.heading}</h1>
                <div className="novel-book-ornament" aria-hidden="true">
                  <span />
                  <span className="novel-book-star text-xs">✦</span>
                  <span />
                </div>
              </header>
            )}
            {currentPage === 0 && mediaUrl && (
              <figure className="novel-book-media">
                {isVideoUrl(mediaUrl)
                  ? (isCloudflareStreamUrl(mediaUrl) ? <CloudflareStreamVideo src={mediaUrl} controls className="mx-auto max-h-36 max-w-full" /> : <video src={mediaUrl} controls playsInline className="mx-auto max-h-36 max-w-full object-contain" />)
                  : <img src={mediaUrl} alt={page?.title || ''} className="mx-auto max-h-36 max-w-full object-contain cursor-zoom-in" onClick={() => onImageClick?.(mediaUrl)} />}
              </figure>
            )}
            <div ref={proseRef} className="novel-book-prose min-h-0 flex-1 overflow-hidden" dangerouslySetInnerHTML={{__html:formattedActiveHtml}} />
            {reserveNarrationSlot && (
              <section
                className={`novel-book-audio ${activeAudio ? '' : 'novel-book-audio-empty'}`}
                aria-label={t('Narration de cette page', 'Narration for this page')}
                aria-hidden={!activeAudio}
              >
                {activeAudio && (
                  <>
                    <button
                      type="button"
                      className="novel-book-audio-play"
                      onClick={toggleAudio}
                      aria-label={audioPlaying ? t('Mettre en pause', 'Pause narration') : t('Écouter cette page', 'Play this page')}
                    >
                      {audioPlaying ? <Pause size={15}/> : <Play size={15}/>}
                    </button>
                    <div className="novel-book-audio-main">
                      <div className="novel-book-audio-heading">
                        <span><AudioLines size={12}/> {t('Narration de cette page', 'Page narration')}</span>
                        <span className="tabular-nums">{formatAudioTime(audioTime)} / {formatAudioTime(audioDuration)}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max={audioDuration || 0}
                        step="0.1"
                        value={Math.min(audioTime, audioDuration || 0)}
                        disabled={!audioDuration}
                        aria-label={t('Position dans la narration', 'Narration position')}
                        onChange={event => {
                          const nextTime = Number(event.target.value);
                          if (audioRef.current) audioRef.current.currentTime = nextTime;
                          setAudioTime(nextTime);
                        }}
                      />
                    </div>
                  </>
                )}
              </section>
            )}
            {currentPage === 0 && images.length > 0 && (
              <div className="novel-book-gallery">
                {images.slice(0,2).map((url,index) => <img key={url+index} src={url} alt="" className="cursor-zoom-in" onClick={() => onImageClick?.(url)} />)}
              </div>
            )}
          </div>
          <audio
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
        </div>
      </div>

      <footer className="novel-reader-footer relative z-30 shrink-0 border-t px-2 py-1.5" style={{borderColor:'color-mix(in srgb, var(--novel-accent) 28%, transparent)',backgroundColor:'var(--novel-bg)',paddingBottom:'env(safe-area-inset-bottom)'}}>
        <div className="mx-auto max-w-[900px] px-2 sm:px-5">
          <div className="mb-2 h-[2px] overflow-hidden" style={{background:'color-mix(in srgb, var(--novel-text) 15%, transparent)'}}>
            <div className="h-full" style={{width:`${progress}%`,background:'var(--novel-accent)'}} />
          </div>
          <div className="flex min-h-9 items-center justify-between gap-2 sm:gap-4">
            <button type="button" onClick={onOpenContents} className="inline-flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs sm:text-sm" aria-label={t('Ouvrir le sommaire',{fr:'Ouvrir le sommaire',en:'Open contents'})}>
              <BookOpen size={16}/><span>{t('Sommaire',{fr:'Sommaire',en:'Contents'})}</span>
            </button>
            <div className="flex min-w-0 items-center justify-center gap-1 sm:gap-2">
              <button type="button" onClick={goPrevious} title={previousTitle || t('Début',{fr:'Début',en:'Beginning'})} aria-label={t('Page précédente',{fr:'Page précédente',en:'Previous page'})} className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] sm:text-xs">
                <ChevronLeft size={16}/><span>{t('Précédent',{fr:'Précédent',en:'Previous'})}</span>
              </button>
              {onPlayAll && <button type="button" onClick={continuousAudioPlaying ? onStopAll : onPlayAll} className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[10px] sm:text-xs" aria-label={continuousAudioPlaying ? t('Arrêter la lecture continue',{fr:'Arrêter la lecture continue',en:'Stop continuous playback'}) : t('Écouter tout le livre',{fr:'Écouter tout le livre',en:'Listen to the whole book'})}>{continuousAudioPlaying ? <Square size={13}/> : <Headphones size={14}/>}<span>{continuousAudioPlaying ? t('Arrêter',{fr:'Arrêter',en:'Stop'}) : t('Tout écouter',{fr:'Tout écouter',en:'Listen all'})}</span></button>}
              <button type="button" onClick={goNext} title={nextTitle || t('Fin',{fr:'Fin',en:'End'})} aria-label={t('Page suivante',{fr:'Page suivante',en:'Next page'})} className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] sm:text-xs">
                <span>{t('Suivant',{fr:'Suivant',en:'Next'})}</span><ChevronRight size={16}/>
              </button>
            </div>
            <span className="shrink-0 text-[10px] sm:text-xs tabular-nums tracking-[.12em]" style={{color:'var(--novel-accent)'}}>{String(displayedPageNumber).padStart(2,'0')} / {String(totalPages).padStart(2,'0')}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
