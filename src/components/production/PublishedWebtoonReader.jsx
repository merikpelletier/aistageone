import ScenoramaMix from '../studio/ScenoramaMix.jsx';
import { DirectedFrame } from '../studio/ScenoramaPlayback.jsx';
import { webtoonVerticalFrame } from '../../lib/webtoonVerticalFraming.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Maximize2 } from 'lucide-react';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number(n) || lo));
function FrameImage({ panel, camera = false }) {
  if (panel?.split) {
    const vertical = panel.split.direction === 'vertical';
    const percent = clamp(Number(panel.split.ratio || 0.5) * 100, 8, 92);
    return <div className={'flex h-full w-full ' + (vertical ? 'flex-row' : 'flex-col')}>
      <div className="min-h-0 min-w-0 overflow-hidden" style={vertical ? { width: percent + '%' } : { height: percent + '%' }}><FrameImage panel={panel.split.a} /></div>
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden"><FrameImage panel={panel.split.b} /></div>
    </div>;
  }
  return panel?.image_url
    ? <img src={panel.image_url} alt="" className="h-full w-full object-cover" style={{ objectPosition: (panel.position_x ?? 50) + '% ' + (panel.position_y ?? 50) + '%', transformOrigin: camera ? '50% ' + (panel.position_y ?? 50) + '%' : undefined, transform: 'scale(' + clamp(Number(panel.zoom ?? 100) / 100, 0.5, 2) + ')' }} />
    : <div className="h-full w-full bg-black/70" />;
}
function sequence(block) {
  const info = block.webtoon || {};
  if(info.direction?.clips?.length) return {frames:[],steps:info.direction.clips.map((c,i)=>({frameIndex:i,caption:''}))};
  const frames = Array.isArray(info.frames) && info.frames.length
    ? info.frames : [{ id: block.id, image_url: info.source_image_url || block.reference_media?.[0] || block.media_url }];
  const boxes = Array.isArray(info.text_boxes) ? info.text_boxes.filter(b => typeof b.text === 'string' && b.text.trim()) : [];
  const captions = boxes.length ? boxes : info.narration_text?.trim() ? [{ text: info.narration_text }] : [];
  const portrait = Boolean(info.portrait);
  const grouped = frames.map(() => []);
  captions.forEach((box) => {
    const center = portrait ? Number(box.y || 0) + Number(box.height || 0) / 2 : Number(box.x || 0) + Number(box.width || 0) / 2;
    const idx = boxes.length ? clamp(Math.floor(center / 100 * frames.length), 0, frames.length - 1) : 0;
    const words = box.text.trim().split(/\s+/);
    let part = '';
    for (const word of words) {
      if (part && (part + ' ' + word).length > 100) { grouped[idx].push(part); part = word; }
      else part = part ? part + ' ' + word : word;
    }
    if (part) grouped[idx].push(part);
  });
  const steps = grouped.flatMap((lines, frameIndex) => lines.length ? lines.map(caption => ({ frameIndex, caption })) : [{ frameIndex, caption: '' }]);
  // Supporting images follow the page's main frames without altering their order.
  (Array.isArray(info.supportImages) ? info.supportImages : []).forEach(img => {
    if (img?.url) steps.push({ frameIndex: 0, caption: '', supportUrl: img.url });
  });
  return { frames, steps };
}
function TypeCaption({ value, playing }) {
  const [length, setLength] = useState(0);
  useEffect(() => {
    setLength(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? value.length : 0);
  }, [value]);
  useEffect(() => {
    if (!playing || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const delay = Math.max(15, Math.min(40, Math.floor(3000 / Math.max(value.length, 1))));
    const timer = window.setInterval(() => setLength(n => {
      if (n >= value.length) { window.clearInterval(timer); return n; }
      return n + 1;
    }), delay);
    return () => window.clearInterval(timer);
  }, [value, playing]);
  return <span aria-label={value}>{value.slice(0, length)}</span>;
}
export default function PublishedWebtoonReader({ blocks = [], coverUrl = '', onClassic, embedded=false, t, renderControls }) {
  const scenorama = blocks.some(item => item.webtoon?.format === 'scenorama');
  const sorted = useMemo(() => [...blocks].sort((a,b) => (a.order || 0) - (b.order || 0)), [blocks]);
  const [blockIndex, setBlockIndex] = useState(0);
  const [stepIndex, setStepIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [audioFinished, setAudioFinished] = useState(false);
  const [audioDuration, setAudioDuration] = useState(0);
  const audio = useRef(null);
  const stepIndexRef = useRef(-1);
  const block = sorted[blockIndex];
  const config = block?.webtoon || {};
  const direction = config.direction?.clips?.length ? config.direction : null;
  const [clock,setClock]=useState(0);
  const position=useRef(0);
  const duration=direction?.duration || 0;
  function moveTo(seconds){
    const time=Math.max(0,seconds);
    position.current=time;
    setClock(time);
    if(direction){
      let i=0;
      while(i+1<direction.clips.length && direction.clips[i+1].start<=time)i++;
      if(stepIndexRef.current!==i){
        stepIndexRef.current=i;
        setStepIndex(i);
      }
    }
  }
  useEffect(()=>{
    position.current=0;
    setClock(0);
  },[blockIndex]);
  useEffect(()=>{
    if (!direction || !playing) return;
    let frame, previous=performance.now();
    function tick(now){
      const el=audio.current;
      const time=el ? el.currentTime : position.current+(now-previous)/1000;
      previous=now;
      if(!el && time>=duration){
        nextBlock();
        return;
      }
      moveTo(time);
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[direction,playing,blockIndex,duration]);
  const { frames, steps } = useMemo(() => block ? sequence(block) : { frames: [], steps: [] }, [block]);
  const step = stepIndex >= 0 ? steps[stepIndex] : null;
  const stepCamera = config.stepCamera?.[stepIndex] || {};
  const zoom = step ? clamp(stepCamera.zoom ?? config.frameZooms?.[step.frameIndex] ?? config.cameraZoom ?? 1.05, 1, 3.5) : 1;
  const count = Math.max(1, frames.length);
  const maskRatio = 16 / 9;
  const framePosition = { ...(config.framePositions?.[step?.frameIndex || 0] || { x: 50, y: 50 }), ...stepCamera };
  const panX = (50 - Math.max(0, Math.min(100, Number(framePosition.x ?? 50)))) * (zoom - 1);
  const panY = (50 - Math.max(0, Math.min(100, Number(framePosition.y ?? 50)))) * (zoom - 1);
  const transform = step && !step.supportUrl ? 'translate(' + panX + '%, ' + panY + '%) scale(' + zoom + ')' : 'none';
  // The saved narration is the master clock. Text-weighted cue positions are estimates
  // (the current production has no individual spoken-word timestamps).
  const audioCues = useMemo(() => {
    if(direction) return direction.clips.map(c=>c.start/(audioDuration||direction.duration||1));
    const weights = steps.map(item => Math.max(1, item.caption?.trim().length || 1));
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    let elapsed = 0;
    return weights.map(weight => { const start = elapsed / total; elapsed += weight; return start; });
  }, [steps,direction,audioDuration]);
  const seekToStep = (next) => {
    const selected = clamp(next, 0, Math.max(0, steps.length - 1));
    stepIndexRef.current = selected;
    setStepIndex(selected);
    const element = audio.current;
    const duration = element?.duration;
    if (block?.narration_audio && element && Number.isFinite(duration) && duration > 0) {
      element.currentTime = (audioCues[selected] || 0) * duration;
    }
  };
  const nextBlock = () => {
    if (blockIndex < sorted.length - 1) {
      stepIndexRef.current = 0;
      position.current=0;setClock(0);
      setBlockIndex(n => n + 1);
      setStepIndex(0);
      setAudioFinished(false);
      setAudioDuration(0);
    } else {
      setPlaying(false);
      position.current=0;setClock(0);
      stepIndexRef.current = -1;
      setStepIndex(-1);
    }
  };
  const advance = () => {
    if (stepIndexRef.current < steps.length - 1) seekToStep(stepIndexRef.current + 1);
    else if (!block?.narration_audio || audioFinished) nextBlock();
  };
  const updateAudioPosition = () => {
    const element = audio.current;
    if (!element || !steps.length || stepIndexRef.current < 0) return;
    const duration = element.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    if(direction) return moveTo(element.currentTime);
    const progress = Math.min(0.999999, Math.max(0, element.currentTime / duration));
    let next = 0;
    for (let i = 1; i < audioCues.length; i++) {
      if (progress < audioCues[i]) break;
      next = i;
    }
    if (next !== stepIndexRef.current) {
      stepIndexRef.current = next;
      setStepIndex(next);
    }
  };
  useEffect(() => {
    // Without narration, preserve the existing seconds-per-caption playback.
    if (direction || block?.narration_audio || !playing || stepIndex < 0) return undefined;
    const timer = window.setTimeout(advance, clamp(config.duration ?? 5, 2, 30) * 1000);
    return () => window.clearTimeout(timer);
  }, [direction, playing, blockIndex, stepIndex, config.duration, block?.narration_audio]);
  useEffect(() => {
    if (!audio.current) return;
    if (!playing) audio.current.pause();
    else audio.current.play().catch(() => setPlaying(false));
  }, [playing, blockIndex]);
  const start = () => {
    if (stepIndexRef.current < 0) {
      stepIndexRef.current = 0;
      setStepIndex(0);
      if(direction) moveTo(0);
      if (audio.current) audio.current.currentTime = 0;
    }
    setPlaying(true);
    audio.current?.play().catch(() => setPlaying(false));
  };
  const navigateBlock = (delta) => {
    const target = blockIndex + delta;
    if (target < 0 || target >= sorted.length) return;
    audio.current?.pause();
    setPlaying(false);
    stepIndexRef.current = -1;
    setStepIndex(-1);
    setAudioFinished(false);
    setAudioDuration(0);
    setBlockIndex(target);
  };
  useEffect(() => { setAudioFinished(false); }, [blockIndex]);
  if (!block) return null;
  const label=(key,fr,en)=>t?.('scenorama.webtoon.'+key,{fr,en}) || en;
  const length=audioDuration || duration;
  const readTime=direction ? clock : audio.current?.currentTime || 0;
  const seekPreview=e=>{
    const value=Number(e.target.value);
    if(audio.current) audio.current.currentTime=value;
    moveTo(value);
  };
  return <div className={embedded?'relative w-full min-w-0 overflow-hidden bg-black text-white':'fixed inset-0 z-[320] overflow-hidden bg-black text-white'} style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
    <ScenoramaMix mix={direction?.mix} time={clock} playing={playing}/>
    {coverUrl && <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true"><img src={coverUrl} alt="" className="h-full w-full object-cover object-center" /><div className="absolute inset-0 bg-black/75" /></div>}
    <div className={embedded?'flex flex-col items-center justify-center':'absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 pb-20 pt-16'}>
      {step?.caption && <div key={blockIndex + '-' + stepIndex} data-webtoon-caption-zone="true" className="max-h-[20dvh] w-[min(92vw,1000px,103dvh)] overflow-y-auto rounded-md bg-black/75 px-5 py-3 text-center font-semibold leading-snug shadow-lg" style={{ fontSize: clamp(config.captionSize ?? 17,14,24)+'px' }}>
        <TypeCaption value={step.caption} playing={playing}/>
      </div>}
      <div className={'relative isolate shrink-0 overflow-hidden bg-black shadow-2xl '+(embedded?'w-full':'w-[min(92vw,1000px,103dvh)]')} style={{ aspectRatio: maskRatio }}>
        <div className="absolute inset-0 overflow-hidden">
          {direction ? <DirectedFrame track={direction} time={stepIndex<0?0:clock}/> : <div className="absolute inset-0 transition-transform duration-700 ease-in-out" style={{ transform }}>
            {step?.supportUrl ? <img src={step.supportUrl} alt="" className="h-full w-full object-contain" />
              : step ? <div className="absolute inset-0 overflow-hidden"><FrameImage camera panel={webtoonVerticalFrame(frames[step.frameIndex || 0], framePosition.y)} /></div> : <div className="absolute inset-0 grid grid-cols-1 gap-[4px] p-[4px]" style={{ gridTemplateColumns: 'repeat(' + count + ',minmax(0,1fr))' }}>
                {frames.map((item,i) => <div key={item.id || i} className="min-h-0 min-w-0 overflow-hidden"><FrameImage panel={item}/></div>)}
              </div>}
          </div>}
        </div>
      </div>
    </div>
    {block.narration_audio && <audio ref={audio} key={block.id} src={block.narration_audio} preload="metadata" onLoadedMetadata={() => { setAudioDuration(Number.isFinite(audio.current?.duration) ? audio.current.duration : 0); updateAudioPosition(); }} onDurationChange={() => setAudioDuration(Number.isFinite(audio.current?.duration) ? audio.current.duration : 0)} onTimeUpdate={updateAudioPosition} onSeeking={updateAudioPosition} onEnded={() => { setAudioFinished(true); if (playing) nextBlock(); }} />}
    {embedded && renderControls ? renderControls({
      active:playing, count:steps.length, index:Math.max(0,stepIndex),
      toggle:()=>playing ? setPlaying(false) : start(),
      showStep:i=>{
        setPlaying(false);
        seekToStep(i);
        if(direction) moveTo(direction.clips[i].start);
      },
      reset:()=>{
        setPlaying(false);
        if(audio.current) audio.current.currentTime=0;
        moveTo(0);
        stepIndexRef.current=-1;
        setStepIndex(-1);
      },
      length,readTime,seek:e=>{
        if(stepIndexRef.current<0) seekToStep(0);
        seekPreview(e);
      }
    }) : embedded ? <div className="flex items-center gap-2 bg-black px-2 py-3 text-sm">
      <button type="button" aria-label={playing?'Pause':label('play','Lecture','Play')} className="rounded-full bg-white p-2 text-black" onClick={()=>playing?setPlaying(false):start()}>{playing?<Pause size={18}/>:<Play size={18}/>}</button>
      <strong>Webtoon</strong>
      {direction && <input className="min-w-0 flex-1 accent-teal-400" aria-label={label('position','Position','Position')} type="range" min="0" max={length} value={Math.min(length,readTime)} step=".01" onChange={seekPreview}/>}
      {direction && <span className="tabular-nums">{readTime.toFixed(1)} / {length.toFixed(1)} s</span>}
      <span>{Math.max(1,stepIndex+1)}/{steps.length}</span>
    </div> : <>
    <div className="absolute left-3 top-3 z-30 flex items-center gap-2" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="flex min-w-0 gap-2 rounded-full bg-black/70 p-1 text-xs font-bold">{!scenorama && <button onClick={onClassic} className="rounded-full px-3 py-2 text-white/70">Classic</button>}<span className="rounded-full bg-white px-3 py-2 text-black">{scenorama ? 'SCENORAMA' : 'Webtoon'}</span></div>
    </div>
    <div className="absolute bottom-3 left-1/2 z-30 flex max-w-[95vw] -translate-x-1/2 items-center gap-2 rounded-full bg-black/75 px-2 py-2" style={{ marginBottom:'env(safe-area-inset-bottom)' }}>
      <button onClick={() => navigateBlock(-1)} disabled={blockIndex === 0} aria-label="Previous section" className="rounded-full p-2 disabled:opacity-35"><ChevronLeft size={20}/></button>
      <button onClick={() => playing ? setPlaying(false) : start()} aria-label={playing ? 'Pause' : 'Play'} className="rounded-full bg-white p-2 text-black">{playing ? <Pause size={19}/> : <Play size={19}/>}</button>
      <button onClick={() => navigateBlock(1)} disabled={blockIndex >= sorted.length - 1} aria-label="Next section" className="rounded-full p-2 disabled:opacity-35"><ChevronRight size={20}/></button>
      <button onClick={() => { setPlaying(false); stepIndexRef.current = -1; setStepIndex(-1); if (audio.current) audio.current.currentTime = 0; }} aria-label="Show complete page" className="rounded-full p-2"><Maximize2 size={17}/></button>
      <span className="whitespace-nowrap pr-2 text-xs text-white/70">{blockIndex + 1}/{sorted.length} · {Math.max(0,stepIndex + 1)}/{steps.length}</span>
    </div>
    </>}
  </div>;
}
