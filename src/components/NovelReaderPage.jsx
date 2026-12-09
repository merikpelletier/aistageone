import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Pause, Play, AudioLines, Headphones, Square } from 'lucide-react';
import CloudflareStreamVideo, { isCloudflareStreamUrl } from '@/components/CloudflareStreamVideo';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { parseNovelBookContent } from '@/lib/novelBookContent';

function getNovelHeading(title = '') {
  const value = String(title).trim();
  const chapter = value.match(/^([IVXLCDM]+)\s*[—–-]\s*(.+)$/i);
  if (chapter) return { eyebrow: `CHAPITRE ${chapter[1].toUpperCase()}`, heading: chapter[2].replace(/\s*\(suite\)$/i, '') };
  if (/^épilogue$/i.test(value)) return { eyebrow: 'ÉPILOGUE', heading: value };
  const introduction = value.match(/^Introduction\s*[—–-]\s*(.+)$/i);
  if (introduction) return { eyebrow: 'INTRODUCTION', heading: introduction[1] };
  return { eyebrow: 'LECTURE', heading: value };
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
  const [audioExpanded, setAudioExpanded] = useState(false);
  const [audioTime, setAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const audioRef = React.useRef(null);
  const touchStart = React.useRef(null);
  const activePage = renderedPages[Math.min(currentPage, renderedPages.length - 1)] || { html: '', audioUrl: '' };
  const activeAudio = activePage.audioUrl || '';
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
    '--novel-bg': design.background || '#F4EFE6',
    '--novel-text': design.text || '#2B2723',
    '--novel-accent': design.accent || '#8B6148',
    '--novel-body-font': bodyFont,
    '--novel-title-font': titleFont,
    '--novel-font-size': `${design.readerFontSize || 19}px`,
    '--novel-line-height': design.readerLineHeight || 1.82,
    '--novel-paragraph-spacing': `${design.paragraphSpacing || 1.05}em`,
    '--novel-drop-cap-size': design.dropCaps === false ? '1em' : '3.2em',
  };

  useEffect(() => {
    setCurrentPage(0);
    setRenderedPages(sourcePages);
    setAudioExpanded(false);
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
  }, [sourcePages, design.readerFontSize, design.readerLineHeight, design.bodyFont, design.paragraphSpacing, mediaUrl, images.length, page?.id, onPageCountChange]);

  useEffect(() => {
    setAudioPlaying(false);
    setAudioTime(0);
    setAudioDuration(0);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.load();
    }
  }, [activeAudio]);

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
        .novel-reader { background: #101114; color: var(--novel-text); }
        .novel-book-frame {
          aspect-ratio: 2 / 3;
          width: min(100%, calc((100vh - 180px) * 2 / 3));
          max-height: calc(100% - 16px);
          overflow: hidden;
          position: relative;
          background-color: var(--novel-bg);
          background-image: var(--novel-paper-image, none);
          background-size: cover;
          box-shadow: 0 18px 55px rgba(0,0,0,.28), inset 0 0 0 1px rgba(70,50,30,.12);
        }
        .novel-book-page {
          height: 100%;
          overflow: hidden;
          padding: 9% 10% 8%;
          font-family: var(--novel-body-font);
          color: var(--novel-text);
          animation: novel-page-in .22s ease-out;
        }
        .novel-book-prose { font-size: var(--novel-font-size); line-height: var(--novel-line-height); font-weight: 400; overflow-wrap: anywhere; }
        .novel-book-prose p { margin: 0 0 var(--novel-paragraph-spacing); text-indent: 1.25em; }
        .novel-book-prose p:first-child { text-indent: 0; }
        .novel-book-prose img,.novel-book-prose video { display:block; max-width:100%; max-height:36%; object-fit:contain; margin:1.1em auto; }
        .novel-book-prose figure { margin:1.1em auto; text-align:center; }
        .novel-book-prose blockquote { margin:1.3em 1em; padding-left:1em; border-left:2px solid var(--novel-accent); font-style:italic; }
        @keyframes novel-page-in { from { opacity:.55; transform:translateX(8px); } to { opacity:1; transform:translateX(0); } }
        @media(max-width:640px) {
          .novel-book-frame { width:min(100%, calc((100dvh - 164px) * 2 / 3)); }
          .novel-book-page { padding:8% 8% 7%; }
          .novel-book-prose { font-size:clamp(14px, 4vw, var(--novel-font-size)); }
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
              <header className="mb-5 shrink-0 text-center">
                <p className="mb-3 text-[9px] uppercase tracking-[.28em]" style={{color:'var(--novel-accent)'}}>{dossier?.title || 'Novel'}</p>
                <p className="mb-2 text-[9px] uppercase tracking-[.24em]" style={{color:'var(--novel-accent)'}}>{heading.eyebrow}</p>
                <h1 className="text-2xl sm:text-3xl leading-tight font-normal" style={{fontFamily:'var(--novel-title-font)'}}>{heading.heading}</h1>
                <div className="mt-4 text-xs" style={{color:'var(--novel-accent)'}}>✦</div>
              </header>
            )}
            {currentPage === 0 && mediaUrl && (
              <figure className="mb-3 shrink-0">
                {isVideoUrl(mediaUrl)
                  ? (isCloudflareStreamUrl(mediaUrl) ? <CloudflareStreamVideo src={mediaUrl} controls className="mx-auto max-h-40 max-w-full" /> : <video src={mediaUrl} controls playsInline className="mx-auto max-h-40 max-w-full" />)
                  : <img src={mediaUrl} alt="" className="mx-auto max-h-40 max-w-full object-contain cursor-zoom-in" onClick={() => onImageClick?.(mediaUrl)} />}
              </figure>
            )}
            <div ref={proseRef} className="novel-book-prose min-h-0 flex-1 overflow-hidden" dangerouslySetInnerHTML={{__html:activePage.html}} />
            {currentPage === 0 && images.length > 0 && (
              <div className="mt-2 flex shrink-0 gap-2 overflow-hidden">
                {images.slice(0,2).map((url,index) => <img key={url+index} src={url} alt="" className="max-h-20 max-w-[48%] object-contain cursor-zoom-in" onClick={() => onImageClick?.(url)} />)}
              </div>
            )}
          </div>
        </div>
      </div>

      <footer className="relative z-30 shrink-0 border-t px-2 py-1.5" style={{borderColor:'color-mix(in srgb, var(--novel-accent) 28%, transparent)',backgroundColor:'var(--novel-bg)',paddingBottom:'env(safe-area-inset-bottom)'}}>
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
        {audioExpanded && activeAudio && (
          <div className="absolute bottom-full left-3 right-3 mb-2 rounded-lg border p-3 shadow-xl" style={{backgroundColor:'var(--novel-bg)',borderColor:'var(--novel-accent)',color:'var(--novel-text)'}}>
            <div className="mb-2 flex items-center justify-between text-xs"><span>{t('Narration de cette page','Narration for this page')}</span><button type="button" onClick={() => setAudioExpanded(false)}>✕</button></div>
            <div className="flex items-center gap-2 text-[10px] tabular-nums">
              <span>{Math.floor(audioTime/60)}:{String(Math.floor(audioTime%60)).padStart(2,'0')}</span>
              <input className="min-w-0 flex-1" type="range" min="0" max={audioDuration || 0} step=".1" value={Math.min(audioTime,audioDuration || 0)} onChange={event => {audioRef.current.currentTime=Number(event.target.value);setAudioTime(Number(event.target.value));}} />
              <span>{Math.floor(audioDuration/60)}:{String(Math.floor(audioDuration%60)).padStart(2,'0')}</span>
            </div>
          </div>
        )}
        <div className="mx-auto max-w-[900px]">
          <div className="mb-1 h-[2px] overflow-hidden" style={{background:'color-mix(in srgb, var(--novel-text) 15%, transparent)'}}>
            <div className="h-full" style={{width:`${progress}%`,background:'var(--novel-accent)'}} />
          </div>
          <div className="flex h-9 items-center justify-between gap-2">
            <button type="button" onClick={onOpenContents} className="flex items-center gap-1 text-xs"><BookOpen size={16}/><span>{t('Sommaire',{fr:'Sommaire',en:'Contents'})}</span></button>
            <div className="flex items-center gap-2">
              {onPlayAll && <button type="button" onClick={continuousAudioPlaying ? onStopAll : onPlayAll} className="flex items-center gap-1 text-[10px]" aria-label={continuousAudioPlaying ? t('Arrêter la lecture continue',{fr:'Arrêter la lecture continue',en:'Stop continuous playback'}) : t('Écouter tout le livre',{fr:'Écouter tout le livre',en:'Listen to the whole book'})}>{continuousAudioPlaying ? <Square size={14}/> : <Headphones size={15}/>}<span>{continuousAudioPlaying ? t('Arrêter',{fr:'Arrêter',en:'Stop'}) : t('Tout écouter',{fr:'Tout écouter',en:'Listen all'})}</span></button>}
              <button type="button" onClick={goPrevious} aria-label={t('Page précédente',{fr:'Page précédente',en:'Previous page'})}><ChevronLeft size={20}/></button>
              <button type="button" disabled={!activeAudio} onClick={toggleAudio} className="disabled:opacity-30" aria-label={audioPlaying ? 'Pause' : 'Play'}>{audioPlaying ? <Pause size={18}/> : <Play size={18}/>}</button>
              <button type="button" disabled={!activeAudio} onClick={() => setAudioExpanded(value => !value)} className="disabled:opacity-30" aria-label={t('Commandes audio',{fr:'Commandes audio',en:'Audio controls'})}><AudioLines size={17}/></button>
              <button type="button" onClick={goNext} aria-label={t('Page suivante',{fr:'Page suivante',en:'Next page'})}><ChevronRight size={20}/></button>
            </div>
            <span className="text-[10px] tabular-nums" style={{color:'var(--novel-accent)'}}>{displayedPageNumber}/{totalPages}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
