import {directionFor,readyForOutput,hasDirectedShots} from './scenoramaPlayback.js';
import {saveMaster} from './scenoramaMasterModel.js';
import ScenoramaPlates from './ScenoramaPlates';
import ScenoramaMaster from './ScenoramaMaster';
import ScenoramaWriting from './ScenoramaWriting';
import ScenoramaFaces from './ScenoramaFaces';
import { countFaces, shotCast } from './scenoramaFaceZones.js';
import { webtoonVerticalFrame } from '../../lib/webtoonVerticalFraming.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { base44 } from '@/api/base44Client';
import { supabase } from '@/api/supabaseClient';
import { toast } from 'sonner';
import {
  ArrowLeft, Check, Clock3, Image as ImageIcon, Loader2, MapPin,
  MessageSquareText, Mic2, PanelLeft, Play, Save, Sparkles, Store, Type, Upload,
  UserRound, Users, Volume2, Wand2, X, Settings2,
  Film, SlidersHorizontal, Trash2, RotateCcw, Plus,
} from 'lucide-react';
import VoicePicker from './VoicePicker';
import FotoPlayAudioPanel from './FotoPlayAudioPanel';
import VaultPickerModal from './VaultPickerModal';
import StoryImageAdjustment from './StoryImageAdjustment';
import StoryImageFileActions from './StoryImageFileActions';
import FotoPlayWebtoonPanel from './FotoPlayWebtoonPanel';
import { IMAGE_RATIOS, IMAGE_TYPES, TIME_OPTIONS, prepareScenoramaPublication, normalizeSegment, selectedItems } from './authorStoryModel';
import { adjustmentFingerprint, adjustmentRecord } from './storyImageAdjustment';

const dark = 'w-full border border-white/15 bg-[#20242a] px-3 py-2.5 text-sm font-semibold text-white placeholder:text-white/35 focus:border-[#23c7be] focus:outline-none';
const action = 'inline-flex items-center justify-center gap-2 border border-white/10 px-3 py-2.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-35';
const uniqueImages = (values) => [...new Set(values.filter((value) => typeof value === 'string' && value.trim()))];
const assetGallery = (item, catalogGalleries) => uniqueImages([item?.active_look_reference_url, item?.image_url, ...(Array.isArray(item?.look_reference_images) ? item.look_reference_images : []), ...(Array.isArray(item?.reference_images) ? item.reference_images : []), ...(catalogGalleries[item?.image_source_id] || [])]);
const normalizedTextBoxes = (boxes) => (Array.isArray(boxes) ? boxes : []).map((box) => ({
  ...box,
  id: box.id || crypto.randomUUID(), type: box.type === 'dialogue' ? 'dialogue' : 'narration', text: box.text || '',
  x: Number.isFinite(Number(box.x)) ? Number(box.x) : 8, y: Number.isFinite(Number(box.y)) ? Number(box.y) : 8,
  width: Number.isFinite(Number(box.width)) ? Number(box.width) : 42, height: Number.isFinite(Number(box.height)) ? Number(box.height) : 16,
}));

function comicPageSignature(chapter, panels) {
  return JSON.stringify({ ratio: chapter.image_aspect_ratio || '16:9', panels: panels.map((panel) => panel.image_url || '') });
}

function flattenLeaves(panel) {
  if (!panel?.split) return [panel];
  return [...flattenLeaves(panel.split.a), ...flattenLeaves(panel.split.b)];
}

async function drawCoverImage(ctx, source, slot, posX = 50, posY = 50, zoom = 100) {
  const response = await fetch(source);
  if (!response.ok) throw new Error('Unable to load a panel image');
  const bitmap = await createImageBitmap(await response.blob());
  const scale = Math.max(slot.w / bitmap.width, slot.h / bitmap.height) * Math.max(0.5, Number(zoom) / 100);
  const dw = bitmap.width * scale; const dh = bitmap.height * scale;
  const x = slot.x + (slot.w - dw) * (Number(posX) / 100) + ((Number(posX) - 50) / 500) * dw;
  const y = slot.y + (slot.h - dh) * (Number(posY) / 100);
  ctx.drawImage(bitmap, x, y, dw, dh); bitmap.close();
}

async function drawPanelTree(ctx, panel, slot, gutter) {
  if (!panel?.split) {
    if (!panel?.image_url) return;
    ctx.save(); ctx.beginPath(); ctx.rect(slot.x, slot.y, slot.w, slot.h); ctx.clip();
    await drawCoverImage(ctx, panel.image_url, slot, panel.position_x ?? 50, panel.position_y ?? 50, panel.zoom ?? 100);
    ctx.restore();
    return;
  }
  const r = Math.max(0.08, Math.min(0.92, Number(panel.split.ratio) || 0.5));
  if (panel.split.direction === 'vertical') {
    const half = gutter / 2;
    await drawPanelTree(ctx, panel.split.a, { x: slot.x, y: slot.y, w: slot.w * r - half, h: slot.h }, gutter);
    await drawPanelTree(ctx, panel.split.b, { x: slot.x + slot.w * r + half, y: slot.y, w: slot.w * (1 - r) - half, h: slot.h }, gutter);
  } else {
    const half = gutter / 2;
    await drawPanelTree(ctx, panel.split.a, { x: slot.x, y: slot.y, w: slot.w, h: slot.h * r - half }, gutter);
    await drawPanelTree(ctx, panel.split.b, { x: slot.x, y: slot.y + slot.h * r + half, w: slot.w, h: slot.h * (1 - r) - half }, gutter);
  }
}

async function assembleComicPage(panels, ratio) {
  const [rw, rh] = String(ratio || '16:9').split(':').map(Number);
  const landscape = rw >= rh;
  const width = landscape ? 1800 : Math.round(1800 * rw / rh);
  const height = landscape ? Math.round(1800 * rh / rw) : 1800;
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#080a0c'; ctx.fillRect(0, 0, width, height);
  const gutter = 14;
  if (landscape) {
    const cell = (width - gutter * (panels.length + 1)) / panels.length;
    for (let i = 0; i < panels.length; i += 1) await drawPanelTree(ctx, panels[i], { x: gutter + i * (cell + gutter), y: gutter, w: cell, h: height - gutter * 2 }, gutter);
  } else {
    const cell = (height - gutter * (panels.length + 1)) / panels.length;
    for (let i = 0; i < panels.length; i += 1) await drawPanelTree(ctx, panels[i], { x: gutter, y: gutter + i * (cell + gutter), w: width - gutter * 2, h: cell }, gutter);
  }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(new File([blob], `fotoplay-page-${crypto.randomUUID()}.png`, { type: 'image/png' })) : reject(new Error('Unable to assemble page')), 'image/png', 0.95));
}

function PanelTreePreview({ panel }) {
  if (!panel?.split) return panel?.image_url ? <img src={panel.image_url} alt="" className="h-full w-full object-cover" style={{ objectPosition: `${panel.position_x ?? 50}% ${panel.position_y ?? 50}%`, transform: `translateX(${(Number(panel.position_x ?? 50) - 50) / 5}%) scale(${Math.max(0.5, Number(panel.zoom ?? 100) / 100)})`, transformOrigin: `${panel.position_x ?? 50}% ${panel.position_y ?? 50}%` }} /> : <div className="flex h-full w-full items-center justify-center text-white/25"><ImageIcon size={28} /></div>;
  const vertical = panel.split.direction === 'vertical'; const r = Math.max(8, Math.min(92, Number(panel.split.ratio || 0.5) * 100));
  return <div className={`flex h-full w-full ${vertical ? 'flex-row' : 'flex-col'}`}>
    <div className="min-h-0 min-w-0 overflow-hidden" style={vertical ? { width: `${r}%` } : { height: `${r}%` }}><PanelTreePreview panel={panel.split.a} /></div>
    <div className="min-h-0 min-w-0 flex-1 overflow-hidden border-l border-t border-black"><PanelTreePreview panel={panel.split.b} /></div>
  </div>;
}

function PageCanvas({ panels, ratio, selectedPanel, onSelectPanel, webtoonWidth, t = (_, fallback) => fallback }) {
  const [rw, rh] = String(ratio || '16:9').split(':').map(Number); const landscape = rw >= rh;
  const pageWidth = `min(100%, calc((100vh - 330px) * ${(rw || 16) / (rh || 9)}))`;
  return <div className="relative mx-auto overflow-hidden border border-white/15 bg-[#090b0d] shadow-[0_30px_80px_rgba(0,0,0,.45)]" style={{ aspectRatio: `${rw || 16} / ${rh || 9}`, width: webtoonWidth ? `${webtoonWidth}px` : pageWidth, maxHeight: webtoonWidth ? 'none' : 'calc(100vh - 330px)', flexShrink: 0 }}>
    <div className="absolute inset-0 grid gap-[6px] p-[6px]" style={landscape ? { gridTemplateColumns: `repeat(${panels.length},minmax(0,1fr))` } : { gridTemplateRows: `repeat(${panels.length},minmax(0,1fr))` }}>
      {panels.map((panel, index) => <button type="button" key={panel.id || index} onClick={(event) => { event.stopPropagation(); onSelectPanel(index); }} className={`relative min-h-0 min-w-0 overflow-hidden bg-black text-left transition ${selectedPanel === index ? 'ring-4 ring-[#23c7be] ring-inset' : 'ring-1 ring-white/10 ring-inset'}`}><PanelTreePreview panel={panel} /><span data-fotoplay-frame={index + 1} className={`absolute left-2 top-2 px-2 py-1 text-[10px] font-black ${selectedPanel === index ? 'bg-[#23c7be] text-black' : 'bg-black/70 text-white'}`}>{t('fotoplay.page.frame', 'Frame')} {index + 1}</span></button>)}
    </div>

  </div>;
}

function WebtoonTypeOnCaption({ text, playbackIndex, fontSize, x, y }) {
  const content = String(text || '');
  const [visibleCount, setVisibleCount] = useState(0);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setVisibleCount(content.length);
      return undefined;
    }
    setVisibleCount(0);
    if (!content.length) return undefined;
    // Reveal the entire caption within a readable interval; do not change existing text or audio.
    const intervalMs = Math.max(15, Math.min(40, Math.floor(3000 / content.length)));
    const timer = window.setInterval(() => {
      setVisibleCount(current => {
        if (current >= content.length) { window.clearInterval(timer); return current; }
        return current + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [content, playbackIndex]);
  return <span className="block whitespace-pre-wrap break-words text-center font-semibold leading-snug text-white" style={{ fontSize: `${fontSize}px` }} aria-label={content}>
    {content.slice(0, visibleCount)}
  </span>;
}

function webtoonBackdropImage(panel) {
  if (!panel) return '';
  if (panel.image_url) return panel.image_url;
  if (panel.split) return webtoonBackdropImage(panel.split.a) || webtoonBackdropImage(panel.split.b);
  return '';
}

async function singleImageInput(prompt, entries, ratio, t) {
  const urls = entries.map(entry => String(entry.url || '').trim());
  const checks = await Promise.all(urls.map(async url => {
    if (!/^(https?:\/\/|data:image\/)/i.test(url)) return false;
    const image = new Image();
    let timer;
    try {
      image.src = url;
      // A slow resource is inconclusive. Leave it to the provider.
      return await Promise.race([
        image.decode().then(() => image.naturalWidth > 0 && image.naturalHeight > 0),
        new Promise(resolve => { timer = setTimeout(() => resolve(true), 10000); }),
      ]);
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }));
  const invalid = checks.findIndex(ok => !ok);
  if (invalid !== -1) {
    const label = entries[invalid].labels.join(' / ');
    throw new Error(t('fotoplay.page.unreadable_reference', {
      fr: 'Référence illisible. Vérifie cette image avant de relancer la génération',
      en: 'Unreadable reference. Check this image before generating again',
    }) + ' (' + (invalid + 1) + ') ' + label);
  }
  return { prompt, reference_image_urls: urls, aspect_ratio: IMAGE_RATIOS.includes(ratio) ? ratio : '16:9' };
}

// The approved classic page can already contain rasterized balloons.
function singleFrameSource(segment, original) {
  if (segment.visual_format !== 'single') return '';
  const panel = segment.comic_panels?.[0];
  if (panel?.split) return '';
  if (panel?.image_url && panel.image_url !== segment.image_url) return panel.image_url;
  const clean = segment.text_overlay_source_url || segment.webtoon?.source_image_url;
  if (clean && clean !== segment.image_url) return clean;
  const signature = segment.text_overlay_applied_signature;
  if (typeof signature === 'string' && signature.startsWith('{')) {
    try {
      const source = JSON.parse(signature).source;
      if (typeof source === 'string' && source.startsWith('https://') && source !== segment.image_url) return source;
    } catch { /* Some older pages have no recoverable signature. */ }
  }
  if (original && segment.image_url && original.image_url === segment.image_url) {
    return singleFrameSource({ ...original, visual_format: 'single' });
  }
  return '';
}

function keepSingleFrame(values, segment, panels) {
  if (segment.visual_format !== 'single' || !values.image_url ||
      panels.length !== 1 || panels[0].split || !panels[0].image_url) return values;
  return { ...values, text_overlay_source_url: panels[0].image_url };
}

function WebtoonPageCamera({ panels, ratio, selectedPanel, onSelectPanel, playback, coverUrl }) {
  const viewportRef = useRef(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      setViewport(current => current.width === width && current.height === height ? current : { width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const count = Math.max(1, panels.length);
  const step = playback?.step;
  const frameIndex = Math.max(0, Math.min(count - 1, step?.frameIndex ?? selectedPanel ?? 0));
  const settings = playback?.settings || {};
  const cameraOn = Boolean(step);
  const maskRatio = 16 / 9;
  const pageWidth = viewport.width > 0 && viewport.height > 0
    ? Math.max(1, Math.floor(Math.min(viewport.width * .92, Math.max(1, viewport.height * .72 - (cameraOn && step?.caption ? 84 : 0)) * maskRatio))) : 0;
  const stepCamera = settings.stepCamera?.[playback?.index] || {};
  const baseZoom = Math.max(1, Math.min(3.5, Number(stepCamera.zoom ?? settings.frameZooms?.[frameIndex] ?? settings.cameraZoom ?? 1.05) || 1.05));
  const movement = settings.movement || 'gentle';
  const motionScale = movement === 'zoom-in' ? 1.015 : movement === 'zoom-out' ? 0.985 : movement === 'gentle' && playback?.index % 2 ? 1.01 : 1;
  const scale = cameraOn ? Math.max(1, Math.min(3.5, baseZoom * motionScale)) : 1;
  const framePosition = { ...(settings.framePositions?.[frameIndex] || { x: 50, y: 50 }), ...stepCamera };
  const panX = (50 - Math.max(0, Math.min(100, Number(framePosition.x ?? 50)))) * (scale - 1);
  const panY = (50 - Math.max(0, Math.min(100, Number(framePosition.y ?? 50)))) * (scale - 1);
  return <div ref={viewportRef} data-fotoplay-webtoon-camera="true" className="relative flex min-h-0 w-full min-w-0 flex-1 self-stretch items-center justify-center overflow-hidden bg-black">
    {coverUrl && <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true"><img src={coverUrl} alt="" className="h-full w-full object-cover object-center" /><div className="absolute inset-0 bg-black/75" /></div>}
    {pageWidth > 0 && <div className="relative z-10 flex shrink-0 flex-col items-stretch gap-3" style={{ width: pageWidth }}>
      {cameraOn && step?.caption && <div data-webtoon-caption-zone="true" className="max-h-[20dvh] overflow-y-auto rounded-md bg-black/75 px-5 py-3 shadow-lg">
        <WebtoonTypeOnCaption key={`${playback.index}-${step.caption}`} text={step.caption} playbackIndex={playback.index} fontSize={Math.max(14, Math.min(24, Number(settings.captionSize ?? 17) || 17))} />
      </div>}
      <div data-webtoon-fixed-mask="true" className="relative isolate aspect-video w-full shrink-0 overflow-hidden bg-black shadow-2xl">
        <div className="absolute inset-0 overflow-hidden">
          {cameraOn
            ? <div className="absolute inset-0 overflow-hidden"><div className="absolute inset-0 transition-transform duration-700 ease-in-out" style={{ transform: `translate(${panX}%, ${panY}%) scale(${scale})`, transformOrigin: 'center center' }}><PanelTreePreview panel={webtoonVerticalFrame(panels[frameIndex], framePosition.y)} /></div></div>
            : <div className="absolute inset-0 grid grid-cols-1 gap-[6px] p-[6px]" style={{ gridTemplateColumns: `repeat(${count},minmax(0,1fr))` }}>
                {panels.map((panel, index) => <div key={panel.id || index} className="min-h-0 min-w-0 overflow-hidden"><PanelTreePreview panel={panel} /></div>)}
              </div>}
        </div>
      </div>
    </div>}
  </div>;
}

function ToolButton({ tool, active, onClick }) {
  const Icon = tool.icon;
  return <button type="button" onClick={onClick} title={tool.label} aria-label={tool.label} aria-pressed={active} className={`flex h-9 w-9 shrink-0 items-center justify-center border transition ${active ? 'border-[#23c7be] bg-[#23c7be] text-black' : 'border-white/10 bg-[#16191d] text-white/70 hover:border-white/30 hover:text-white'}`}><Icon size={18} /></button>;
}

function ChoiceGrid({ title, icon: Icon, items, selected, onToggle }) {
  return <div><div className="mb-2 flex items-center gap-2 text-[#23c7be]"><Icon size={14} /><p className="text-xs font-black uppercase">{title}</p></div><div className="grid grid-cols-2 gap-2">{items.map((item) => <button key={item.id} type="button" onClick={() => onToggle(item.id)} className={`flex items-center gap-2 border p-2 text-left ${selected.includes(item.id) ? 'border-[#23c7be] bg-[#23c7be]/15' : 'border-white/10 bg-white/5'}`}><div className="flex h-9 w-9 items-center justify-center overflow-hidden bg-white/10">{item.image_url ? <img src={item.image_url} alt="" className="h-full w-full object-cover" /> : <Icon size={15} />}</div><span className="min-w-0 flex-1 truncate text-xs font-black">{item.name}</span>{selected.includes(item.id) && <Check size={13} className="text-[#23c7be]" />}</button>)}</div></div>;
}

function referenceSelection(item, field, segment, catalogs, unavailable, sourceItem, sourceSegment) {
  const readList = value => Array.isArray(value) ? value : [];
  const explicit = readList(segment[field]?.[item.id]);
  const generated = field === 'character_reference_images' ? readList(segment.character_generated_reference_images?.[item.id]) : [];
  const originals = sourceItem ? readList(sourceSegment?.[field]?.[sourceItem.id]) : [];
  const originalLooks = sourceItem && field === 'character_reference_images' ? readList(sourceSegment?.character_generated_reference_images?.[sourceItem.id]) : [];
  const local = assetGallery(item, catalogs);
  const sourceGallery = sourceItem ? assetGallery(sourceItem, catalogs) : [];
  const all = uniqueImages([...local, ...generated, ...explicit, ...originals, ...originalLooks, ...sourceGallery]);
  const preferred = explicit.length ? explicit : originals.length ? originals : [item.active_look_reference_url || sourceItem?.active_look_reference_url || all[0]].filter(Boolean);
  const gallery = all.filter(url => !unavailable.has(url));
  const selected = uniqueImages(preferred).filter(url => gallery.includes(url));
  return { gallery, selected, missing: preferred.some(url => unavailable.has(url)) };
}

function sourceAsset(item, list = []) {
  if (item.translation_source_id) return list.find(entry => entry.id === item.translation_source_id);
  const matches = list.filter(entry => item.name && entry.name === item.name && (!item.image_source_id || item.image_source_id === entry.image_source_id));
  return matches.length === 1 ? matches[0] : undefined;
}

function useUnavailableReferences(segment, project, catalogs) {
  const [failed, setFailed] = useState(() => new Set());
  const urls = new Set();
  if (segment) {
    for (const [items, ids, field] of [[project.characters, segment.character_ids, 'character_reference_images'], [project.locations, segment.location_ids, 'location_reference_images']]) {
      for (const item of selectedItems(ids, items)) {
        const choice = referenceSelection(item, field, segment, catalogs, failed);
        for (const url of choice.selected) urls.add(url);
      }
    }
  }
  const key = JSON.stringify([...urls]);
  useEffect(() => {
    let disposed = false;
    const probes = JSON.parse(key).map(url => {
      const image = new Image();
      image.onerror = () => {
        if (!disposed) setFailed(previous => new Set([...previous, url]));
      };
      image.src = url;
      return image;
    });
    return () => { disposed = true; probes.forEach(image => { image.onerror = null; }); };
  }, [key]);
  return [failed, url => setFailed(previous => new Set([...previous, url]))];
}

function ReferencePicker({ title, images, selected, onChange, onBroken }) {
  const t = useStudioTranslation();
  const toggle = (url) => { if (selected.includes(url)) onChange(selected.filter((item) => item !== url)); else if (selected.length < 3) onChange([...selected, url]); else toast.error(t('fotoplay.references.limit', 'Select up to 3 reference images')); };
  return <div className="border border-white/10 bg-[#181c21] p-3"><div className="mb-2 flex justify-between gap-2"><p className="text-[11px] font-black uppercase text-[#23c7be]">{title}</p><span className="text-[10px] text-white/45">{selected.length}/3</span></div><div className="grid grid-cols-3 gap-2">{images.map((url, index) => <button type="button" key={`${url}-${index}`} onClick={() => toggle(url)} className={`relative aspect-square overflow-hidden border-2 ${selected.includes(url) ? 'border-[#23c7be]' : 'border-transparent opacity-60'}`}><img src={url} alt="" onError={() => onBroken?.(url)} className="h-full w-full object-cover" />{selected.includes(url) && <span className="absolute right-1 top-1 bg-[#23c7be] p-1 text-black"><Check size={10} /></span>}</button>)}</div></div>;
}

function OloShopPicker({ onSelect, onClose }) {
  const [assets, setAssets] = useState([]); const [loading, setLoading] = useState(true);
  useEffect(() => { supabase.from('catalog_asset').select('id,title,featured_image,preview_images').eq('status', 'published').order('title').limit(300).then(({ data, error }) => { if (error) throw error; setAssets(data || []); }).catch((error) => toast.error(error.message || 'Unable to load Assets Shop')).finally(() => setLoading(false)); }, []);
  const images = assets.flatMap((asset) => uniqueImages([asset.featured_image, ...(Array.isArray(asset.preview_images) ? asset.preview_images : [])]).map((url, index) => ({ id: `${asset.id}-${index}`, url, label: asset.title || 'Assets Shop image' })));
  return <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/90 p-4"><div className="max-h-[86vh] w-full max-w-5xl overflow-y-auto border border-white/15 bg-[#111418] p-4 text-white"><div className="mb-4 flex items-center justify-between"><h3 className="font-black">Assets Shop images</h3><button onClick={onClose}><X /></button></div>{loading ? <Loader2 className="mx-auto my-20 animate-spin text-[#23c7be]" /> : <div className="grid grid-cols-3 gap-3 md:grid-cols-5">{images.map((item) => <button key={item.id} onClick={() => onSelect(item.url, item.label)} className="overflow-hidden border border-white/10 bg-[#1a1e23]"><img src={item.url} alt="" className="aspect-square w-full object-cover" /><p className="truncate p-2 text-xs font-bold">{item.label}</p></button>)}</div>}</div></div>;
}

export default function AuthorProductionWorkspacePage(props) {
  const active = props.project.chapters.find(act => act.id === props.activeChapterId) || props.project.chapters[0];
  if (!active) return null;
  return <ComicPageWorkspace {...props} activeChapterId={active.id} />;
}

function ComicPageWorkspace({ user, project, translationSource, setProject, activeChapterId, setActiveChapterId, saving, onBack, onEditSetup, onSave }) {
  const t = useStudioTranslation();
  const [selectedId, setSelectedId] = useState(''); const [tool, setTool] = useState(() => window.innerWidth < 768 || project.production_settings?.scenorama?.edits?.length ? '' : 'panel'); const [selectedPanel, setSelectedPanel] = useState(0);
  const [webtoonPlayback, setWebtoonPlayback] = useState({ playing: false, index: 0, step: null, settings: null });
  const [busy, setBusy] = useState(''); const [notice, setNotice] = useState(''); const [pricing, setPricing] = useState({}); const [catalogGalleries, setCatalogGalleries] = useState({});
  const [showMasterVault, setShowMasterVault] = useState(false); const [showMasterShop, setShowMasterShop] = useState(false); const masterUploadRef = useRef(null);
  const [montageOpen,setMontageOpen]=useState(()=>!!project.production_settings?.scenorama?.edits?.length);
  const editorRef=useRef(null);
  const openPlans=()=>{setTool('');setMontageOpen(true)};
  const [platesOpen,setPlatesOpen]=useState(false);
  const [masterOpen, setMasterOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [voiceVaultCharacter, setVoiceVaultCharacter] = useState(null);
  const active = useMemo(() => project.chapters.find((chapter) => chapter.id === activeChapterId), [project.chapters, activeChapterId]);
  const firstOpen = active?.segments.findIndex((segment) => segment.status !== 'approved') ?? 0;
  const firstEdited = active?.segments.findIndex(part=>project.production_settings?.scenorama?.edits?.some(e=>e.segment_id===part.id));
  const currentIndex = firstEdited>=0 ? firstEdited : Math.max(0,firstOpen);
  useEffect(() => { if (!active) return; const selected = active.segments.find((item) => item.id === selectedId); if (!selected) setSelectedId(active.segments[currentIndex].id); }, [active, currentIndex, selectedId]);
  const selectedIndex = Math.max(0, selectedId && active.segments.some(s=>s.id===selectedId) ? active.segments.findIndex(s=>s.id===selectedId) : currentIndex); const segment = active?.segments[selectedIndex];
  useEffect(() => { setSelectedPanel((value) => Math.min(value, Math.max(0, Number(segment?.comic_panel_count || 3) - 1))); setWebtoonPlayback({ playing: false, index: 0, step: null, settings: null }); }, [segment?.id, segment?.comic_panel_count]);
  useEffect(() => { base44.entities.ToolPricing.filter({ is_active: true }).then((rows) => setPricing(Object.fromEntries(rows.map((row) => [row.tool_id, row.token_cost])))).catch(() => {}); }, []);
  useEffect(() => { const ids = [...new Set([...project.characters, ...project.locations].map((item) => item.image_source_id).filter(Boolean))]; if (!ids.length) return setCatalogGalleries({}); supabase.from('catalog_asset').select('id,featured_image,preview_images').in('id', ids).then(({ data }) => setCatalogGalleries(Object.fromEntries((data || []).map((item) => [item.id, uniqueImages([item.featured_image, ...(item.preview_images || [])])])))); }, [project.characters, project.locations]);
  const [unavailable, markBroken] = useUnavailableReferences(segment, project, catalogGalleries);
  if (!active || !segment) return null;
  const withSegment = (values, chapterValues = {}) => ({ ...project, chapters: project.chapters.map((chapter) => chapter.id === activeChapterId ? { ...chapter, ...chapterValues, segments: chapter.segments.map((item, index) => item.id === segment.id ? normalizeSegment({ ...item, ...values }, index) : item) } : chapter) });
  const change = (values) => setProject(withSegment({ ...values, status: values.status || 'draft' }));
  const persist = async (values, chapterValues = {}) => { const next = withSegment(keepSingleFrame(values, segment, panels), chapterValues); setProject(next); return onSave(next, { silent: true }); };
  const panelCount = Number(segment.comic_panel_count || 3); const panels = Array.from({ length: panelCount }, (_, index) => ({ id: `panel-${index + 1}`, beat: '', shot: IMAGE_TYPES[Math.min(index, IMAGE_TYPES.length - 1)], prompt: '', image_url: '', source_prompt: '', ...(segment.comic_panels?.[index] || {}) }));
  const originalSegment = translationSource?.chapters?.[active.number - 1]?.segments?.[segment.number - 1];
  const source = singleFrameSource(segment, originalSegment);
  if (source && panels.length === 1) panels[0] = { ...panels[0], image_url: source };
  const boxes = normalizedTextBoxes(segment.text_boxes); const characters = selectedItems(segment.character_ids, project.characters); const locations = selectedItems(segment.location_ids, project.locations);
  const choiceFor = (item, field) => referenceSelection(item, field, segment, catalogGalleries, unavailable,
    sourceAsset(item, field === 'character_reference_images' ? translationSource?.characters : translationSource?.locations), originalSegment);
  const selectedRefs = (item, field) => choiceFor(item, field).selected;
  const missingRefs = [];
  for (const [items, field] of [[characters, 'character_reference_images'], [locations, 'location_reference_images']]) {
    for (const item of items) {
      if (choiceFor(item, field).missing) missingRefs.push({ name: item.name, field });
    }
  }
  const missingMessage = t('fotoplay.references.none_readable', { fr: 'Référence sélectionnée inaccessible pour', en: 'Selected reference unavailable for' });
  const rawReferenceEntries = [
    ...(active.master_reference_url ? [{ url: active.master_reference_url, label: 'Sequence master' }] : []),
    ...locations.flatMap((item) => selectedRefs(item, 'location_reference_images').map((url) => ({ url, label: `Location: ${item.name}` }))),
    ...characters.flatMap((item) => selectedRefs(item, 'character_reference_images').map((url) => ({ url, label: `Character identity: ${item.name}` }))),
  ];
  const referenceEntries = rawReferenceEntries.reduce((items, entry) => {
    const existing = items.find((item) => item.url === entry.url);
    if (existing) existing.labels.push(entry.label);
    else items.push({ url: entry.url, labels: [entry.label] });
    return items;
  }, []).slice(0, 14);
  const refs = referenceEntries.map((item) => item.url);
  const referenceEntriesForPanel = (panel) => panel?.frame_type === 'establishing' ? referenceEntries.filter((item) => !item.labels.some((label) => label.startsWith('Character identity:'))) : referenceEntries;
  const frameCharacterDirections = (panel) => {
    if (panel?.frame_type === 'establishing') return '';
    return characters.map((character) => {
      const value = { ...(active.appearance_continuity?.[character.id] || {}), ...(segment.character_directions?.[character.id] || {}) };
      const details = [value.look && `Appearance: ${value.look}`, value.action && `Action: ${value.action}`, value.position && `Position: ${value.position}`, value.expression && `Expression: ${value.expression}`, (value.gaze || value.interaction) && `Gaze/interaction: ${value.gaze || value.interaction}`].filter(Boolean);
      return details.length ? `${character.name}: ${details.join('; ')}` : character.name;
    }).join('\n');
  };
  const toggle = (field, id) => change({ [field]: segment[field].includes(id) ? segment[field].filter((item) => item !== id) : [...segment[field], id] });
  const updatePanel = (index, values) => change({ comic_panels: panels.map((panel, panelIndex) => panelIndex === index ? { ...panel, ...values } : panel), comic_page_source: '' });
  const selected = panels[selectedPanel] || panels[0];
  const direction = directionFor(project,segment);
  const directedAct = hasDirectedShots(project,active);
  const allLeavesReady = direction ? direction.complete : panels.every((panel) => flattenLeaves(panel).every((leaf) => leaf?.image_url));
  const shotTypes = [...IMAGE_TYPES.filter((type) => type !== 'Other'), "Extreme wide shot", "Medium wide shot", "Cowboy shot", "Medium close-up", "Extreme close-up", "Over the shoulder", "Two shot", "Group shot", "Point of view (POV)", "High angle", "Low angle", "Dutch angle", "Top-down shot", "Profile shot", 'Other'];
  const shotLabel = (type) => t('fotoplay.page.' + type.toLowerCase().replace(/ \(pov\)$/, '').replace(/[^a-z0-9]+/g, '_'), type);
  const shotCharacter = (id) => characters.find((character) => character.id === id);
  const shotError = (panel) => {
    if (panel.shot === 'Over the shoulder' && (panel.frame_type === 'establishing' || !shotCharacter(panel.shoulder_character_id) || !shotCharacter(panel.shot_subject_id) || panel.shoulder_character_id === panel.shot_subject_id)) return t('fotoplay.page.ots_required', 'Choose two different characters for the over-the-shoulder shot in a character frame.');
    if (panel.shot === 'Other' && !panel.custom_shot?.trim()) return t('fotoplay.page.custom_shot_required', 'Specify the custom shot before generating.');
    return '';
  };
  const shotInstruction = (panel) => {
    if (panel.shot === 'Other') return panel.custom_shot?.trim() || panel.shot;
    if (panel.shot !== 'Over the shoulder') return panel.shot;
    const shoulder = shotCharacter(panel.shoulder_character_id);
    const subject = shotCharacter(panel.shot_subject_id);
    if (!shoulder || !subject || shoulder.id === subject.id) return panel.shot;
    return `Over-the-shoulder shot from behind ${shoulder.name}, looking toward ${subject.name}. Keep ${shoulder.name}'s back of head and shoulder in the near foreground and frame ${subject.name} as the main subject. Preserve established physical positions and individual identities; do not swap or duplicate characters.`;
  };
  const framePrompt = (panel, index) => {
    const entries = referenceEntriesForPanel(panel);
    const manifest = entries.map((item, refIndex) => `Reference ${refIndex + 1}: ${item.labels.join(' | ')}`).join('\n');
    const frameType = panel?.frame_type === 'establishing' ? 'Establishing' : 'Characters';
    const characterDirections = frameCharacterDirections(panel);
    const locationChanges = locations.map((location) => { const value = segment.location_changes?.[location.id]?.trim(); return value ? `${location.name}: ${value}` : ''; }).filter(Boolean).join('\n');
    const environment = [segment.exact_area && `Exact set area: ${segment.exact_area}`, locationChanges && `Location additions / changes:\n${locationChanges}`, segment.environment_direction && `Environment: ${segment.environment_direction}`, segment.fixed_set_elements && `Fixed set elements: ${segment.fixed_set_elements}`, segment.image_instruction && `Shared visual direction: ${segment.image_instruction}`].filter(Boolean).join('\n');
    const storyBeat = panel?.beat || segment.summary || '';
    return `Create one photorealistic live-action cinematic production still. Frame type: ${frameType}.\n${panel?.frame_type === 'establishing' ? 'Build the image around the location, environment and atmosphere. Do not use character identity references and do not introduce identifiable principal cast members unless the story beat explicitly requires them.' : 'Preserve each named character only from that character\'s own identity references. Do not transfer facial features, age, clothing or identity between characters.'}\nUse the supplied reference images according to this exact mapping:\n${manifest || 'No reference images supplied.'}\n${environment}${environment ? '\n' : ''}${characterDirections}${characterDirections ? '\n' : ''}${storyBeat ? `Story beat: ${storyBeat}\n` : ''}FRAME ${index + 1}/${panelCount}. Shot: ${shotInstruction(panel)}. Do not add text, captions, borders, speech bubbles, illustration or graphic-novel styling.`;
  };
  const generatePanel = async (index) => {
    const panel = panels[index];
    const missing = missingRefs.filter(item => panel.frame_type !== 'establishing' || item.field === 'location_reference_images');
    if (missing.length) return toast.error(missingMessage + ' ' + missing.map(item => item.name).join(', '));
    const error = shotError(panel);
    if (error) return toast.error(error);
    const prompt = framePrompt(panel, index);
    const entries = referenceEntriesForPanel(panel);
    setBusy(`panel-${index}`);
    try {
      const input = panelCount === 1
        ? await singleImageInput(prompt, entries, '1:1', t)
        : { prompt, reference_image_urls: entries.map(item => item.url), aspect_ratio: '1:1' };
      const response = await base44.integrations.Core.GenerateImage(input);
      if (!response?.file_url) throw new Error('No image returned');
      const next = panels.map((item, i) => i === index ? { ...item, image_url: response.file_url, source_prompt: prompt } : item);
      await persist({ comic_panels: next, comic_page_source: '', status: 'draft' });
      setNotice(`Frame ${index + 1} generated.`);
    } catch (error) {
      if (panelCount === 1 && /\bE006\b/.test(error.message || '')) {
        const message = t('fotoplay.page.invalid_prediction_input', {
          fr: 'Replicate a refusé la demande (E006). Vérifie les consignes et les références. Image conservée.',
          en: 'Replicate rejected the request (E006). Check the prompt and references. Image preserved.',
        });
        const trace = error.message.match(/E006\)\s*\(([\w-]+)\)/)?.[1];
        toast.error(trace ? message + ' (' + trace + ')' : message);
      } else toast.error(error.message || 'Frame generation failed');
    } finally { setBusy(''); }
  };
  const uploadPanel = async (index, file) => { if (!file) return; setBusy(`upload-${index}`); try { const uploaded = await base44.integrations.Core.UploadFile({ file }); const next = panels.map((item, i) => i === index ? { ...item, image_url: uploaded.file_url, source_prompt: item.prompt } : item); await persist({ comic_panels: next, comic_page_source: '', status: 'draft' }); } catch (error) { toast.error(error.message || 'Upload failed'); } finally { setBusy(''); } };
  const planPanels = async () => {
    const context = [
      segment.image_instruction?.trim(),
      segment.summary?.trim(),
      segment.narration_text?.trim(),
      ...boxes.map(line => line.text.trim()),
      ...panels.map(panel => panel.prompt?.trim()),
    ].filter(Boolean).join('\n');
    if (!context) return toast.error(t('scenorama.plan_context', {
      fr: 'Ajoutez un résumé, une réplique ou une consigne de plan avant de lancer la planification.',
      en: 'Add a summary, a line or a shot instruction before planning.',
    }));
    setBusy('plan');
    try {
      const response = await base44.integrations.Core.InvokeLLM({
        prompt: `Plan exactly ${panelCount} distinct cinematic frames for this one segment. Segment context and shot instructions:\n${context}\nReturn JSON with panels, each containing beat, shot and prompt.`,
        response_json_schema: { type: 'object', properties: { panels: { type: 'array', minItems: panelCount, maxItems: panelCount, items: { type: 'object', properties: { beat: { type: 'string' }, shot: { type: 'string' }, prompt: { type: 'string' } }, required: ['beat', 'shot', 'prompt'] } } }, required: ['panels'] } }); const value = typeof response === 'string' ? JSON.parse(response) : response; const result = value?.panels ? value : value?.response?.panels ? value.response : value; if (!result?.panels?.length) throw new Error('No frame plan returned'); await persist({ comic_panels: result.panels.map((item, index) => ({ ...panels[index], ...item, image_url: panels[index]?.prompt === item.prompt ? panels[index]?.image_url : '', source_prompt: panels[index]?.prompt === item.prompt ? panels[index]?.source_prompt : '' })), comic_page_source: '', status: 'draft' }); setNotice('Frame plan updated.'); } catch (error) { toast.error(error.message || 'Unable to plan frames'); } finally { setBusy(''); } };
  const composePage = async () => {
    if (!allLeavesReady) throw new Error('Every current frame needs an image');
    const ratio = active.image_aspect_ratio || '16:9';
    const file = await assembleComicPage(panels, ratio);
    const uploaded = await base44.integrations.Core.UploadFile({ file });
    if (!uploaded?.file_url) throw new Error('Unable to save the synchronized page');
    return {
      image_url: uploaded.file_url, comic_page_source: comicPageSignature(active, panels),
      image_source_aspect_ratio: ratio, text_overlay_source_url: '', text_overlay_applied_signature: '',
    };
  };
  const syncPage = async () => {
    if (direction) {
      if (!direction.complete) throw new Error(t('scenorama.missingCuts',{fr:'Il reste du texte sans plan dans ce segment.',en:'Some text in this segment still has no shot.'}));
      if (!segment.narration_url || segment.audio_stale) throw new Error(t('scenorama.audio_first',{fr:'Assemblez d’abord l’audio final',en:'Build final audio first'}));
      return {image_url: segment.image_url || direction.clips[0].url};
    }
    const page = await composePage();
    if (!boxes.length && (!segment.narration_url || segment.audio_stale || segment.audio_source_text !== segment.narration_text || segment.audio_voice !== segment.narrator_voice)) {
      Object.assign(page, await generateAudio());
    }
    return page;
  };
  const generateAudio = async () => {
    if (!segment.narrator_voice) throw new Error('Choose a voice first');
    if (!segment.narration_text?.trim()) throw new Error('Add narration first');
    const response = await base44.functions.invoke('generateSpeech', {
      text: segment.narration_text, voice: segment.narrator_voice,
      language_code: segment.narrator_language || project.production_settings?.narrator_language || 'en',
    });
    if (!response?.data?.file_url) throw new Error('No audio returned');
    return { narration_url: response.data.file_url, audio_source_text: segment.narration_text, audio_voice: segment.narrator_voice, audio_stale: false };
  };
  const generateCurrent = async () => {
    if(direction && !direction.complete) {
      openPlans();
      return toast.error(t('scenorama.missingCuts',{fr:'Il reste du texte sans plan dans ce segment.',en:'Some text in this segment still has no shot.'}));
    }
    if (!allLeavesReady) {
      const missing = panels.findIndex(panel => !flattenLeaves(panel).every(leaf => leaf?.image_url));
      setSelectedPanel(Math.max(0, missing));
      setTool('panel');
      return toast.error(`Frame ${missing + 1} still needs an image`);
    }
    if (boxes.length && (!segment.narration_url || segment.audio_stale)) {
      setTool('voice');
      return toast.error(t('scenorama.audio_first', { en: 'Build final audio first', fr: 'Assemblez d’abord l’audio final' }));
    }
    setBusy('sync');
    try {
      const page = await syncPage();
      if (await persist({ ...page, status: 'draft' })) setNotice('The current page and audio are synchronized.');
    } catch (error) { toast.error(error.message || 'Unable to synchronize the page'); }
    finally { setBusy(''); }
  };
  const approve = async () => {
    if (boxes.length && (!segment.narration_url || segment.audio_stale)) return toast.error(t('scenorama.audio_first', { en: 'Build final audio first', fr: 'Assemblez d’abord l’audio final' }));
    if (!direction && !boxes.length && !segment.narrator_voice) return toast.error('Choose a voice first');
    setBusy('approve');
    try {
      const page = await syncPage();
      const continuity = { ...active.appearance_continuity };
      for (const id of segment.character_ids) {
        const value = segment.character_directions?.[id];
        if (value?.continuity_scope === 'carry') continuity[id] = value;
      }
      const saved = await persist({ ...page, status: 'approved' }, { appearance_continuity: continuity });
      if (!saved) return;
      if (segment.number < 9) setSelectedId(active.segments[segment.number].id);
      setNotice(`Segment ${segment.number} ${t('scenorama.approved', { en: 'approved', fr: 'approuvé' })}`);
    } catch (error) { toast.error(error.message || 'Approval failed'); }
    finally { setBusy(''); }
  };
  const selectMaster = async (url, source, label) => { if (!url) return; await persist({}, { master_reference_url: url, master_reference_source: source, master_reference_label: label }); setShowMasterVault(false); setShowMasterShop(false); };
  const clearSequenceMaster = async () => {
    if (!active.master_reference_url || busy || saving) return;
    const previousMaster = { master_reference_url: active.master_reference_url, master_reference_source: active.master_reference_source, master_reference_label: active.master_reference_label };
    setBusy('clear-master');
    try {
      const saved = await persist({}, { master_reference_url: '', master_reference_source: '', master_reference_label: '' });
      if (!saved) setProject((current) => ({ ...current, chapters: current.chapters.map((chapter) => chapter.id === active.id && !chapter.master_reference_url ? { ...chapter, ...previousMaster } : chapter) }));
    } finally { setBusy(''); }
  };
  const uploadMaster = async (event) => { const file = event.target.files?.[0]; if (!file) return; const result = await base44.integrations.Core.UploadFile({ file }); await selectMaster(result.file_url, 'upload', file.name || 'Uploaded image'); event.target.value = ''; };
  const applyAdjustment = async ({ target, url, instruction, reference, restore, fingerprint }) => { const currentFingerprint = adjustmentFingerprint(segment, active.image_aspect_ratio || '16:9'); if (fingerprint !== currentFingerprint) throw new Error('The image changed while the adjustment was prepared'); const original = segment.image_adjustments?.[target.key]?.original; if (restore && !original) throw new Error('No original is available'); const values = { status: 'draft' }; if (target.panelIndex !== null) { const panel = panels[target.panelIndex]; const next = panels.map((item, index) => index === target.panelIndex ? { ...panel, ...(restore ? { image_url: original.image_url, source_prompt: original.source_prompt } : { image_url: url }) } : item); values.comic_panels = next; values.comic_page_source = ''; } else values.image_url = restore ? original.image_url : url; if (!restore) values.image_adjustments = adjustmentRecord(segment, target, url, instruction, reference); await persist(values); };
  const publishProject = async publication => {
    if (!project.id || publishing || saving || busy) return;
    if(publication.chapter_ids.some(id=>!project.chapters.find(a=>a.id===id)?.segments.every(s=>readyForOutput(project,s)))) {
      return toast.error(t('scenorama.notReady',{fr:'Termine et approuve chaque segment avant de publier.',en:'Complete and approve each segment before publishing.'}));
    }
    setPublishing(true);
    try {
      const prepared = prepareScenoramaPublication(project, publication.chapter_ids);
      if (!await onSave(prepared, { silent: true })) return;
      const response = await base44.functions.invoke('publishAuthorStory', { project_id: project.id, ...publication });
      const published = { ...prepared, status: 'published', published_dossier_id: response.data.dossier_id };
      setProject(published);
      setShowPublish(false);
      if (await onSave(published, { silent: true })) toast.success(t('scenorama.published', { en: 'SCENORAMA published', fr: 'SCENORAMA publié' }));
    } catch (error) { toast.error(error.message || 'Publication failed'); }
    finally { setPublishing(false); }
  };
  const createLook = async (character) => { const current = { ...(active.appearance_continuity?.[character.id] || {}), ...(segment.character_directions?.[character.id] || {}) }; const description = [current.look, current.costume, current.injuries, current.hair_makeup_accessories, current.physical_state].filter(Boolean).join('; '); if (!description) return toast.error('Describe the look first'); const identity = selectedRefs(character, 'character_reference_images'); if (!identity.length) return toast.error('Choose an identity reference'); setBusy(`look-${character.id}`); try { const response = await base44.integrations.Core.GenerateImage({ prompt: `Preserve exactly the same person in the supplied identity references. Create a clean photorealistic production reference with these look changes only: ${description}. Neutral background, no text.`, reference_image_urls: identity, aspect_ratio: '3:4' }); const next = withSegment({ character_reference_images: { ...segment.character_reference_images, [character.id]: [response.file_url] }, character_generated_reference_images: { ...segment.character_generated_reference_images, [character.id]: uniqueImages([...(segment.character_generated_reference_images?.[character.id] || []), response.file_url]) } }); next.characters = next.characters.map((item) => item.id === character.id ? { ...item, active_look_reference_url: response.file_url, look_reference_images: uniqueImages([...(item.look_reference_images || []), response.file_url]) } : item); setProject(next); await onSave(next, { silent: true }); } catch (error) { toast.error(error.message || 'Unable to create look'); } finally { setBusy(''); } };

  const tools = [{ key: 'story', label: 'Story & narration', icon: Type }, { key: 'cast', label: 'Set & cast', icon: Users }, { key: 'references', label: 'References & looks', icon: UserRound }, { key: 'direction', label: 'Visual direction', icon: SlidersHorizontal }, { key: 'adjust', label: 'Adjust image', icon: Wand2 },
    { key: 'panel', label: 'Selected frame', icon: PanelLeft }, { key: 'text', label: 'Script', icon: MessageSquareText }, { key: 'voice', label: 'Voice & audio', icon: Mic2 }, { key: 'approve', label: 'Generate & approve', icon: Check }, { key: 'webtoon', label: 'Webtoon · Mobile', icon: Film }];
  const translateTool = (item) => item.key==='webtoon' ? t('scenorama.plans',{fr:'Plans du segment',en:'Segment shots'}) : item.key === 'text' ? t('scenorama.script', { en: 'Script', fr: 'Texte' }) : t('fotoplay.page.' + ({story: 'story_narration', cast: 'set_cast', references: 'references_looks', direction: 'visual_direction', adjust: 'adjust_image', panel: 'selected_frame', voice: 'voice_audio', master: 'sequence_master', files: 'files', approve: 'generate_approve', webtoon: 'webtoon'}[item.key] || item.key), item.label);
  function setToolOpen(key){
    if(key==='webtoon') return openPlans();
    if(['panel','adjust','files','direction','references','cast'].includes(key)) setMontageOpen(false);
    setTool(current=>current===key?'':key);
  }
  async function useImage(){
    if(!selected?.image_url||saving||busy)return;
    const lib=project.production_settings?.scenorama;
    const current=lib?.scenes.find(s=>s.segment_ids.includes(segment.id));
    const existing=lib?.masters.find(m=>m.image_url===selected.image_url);
    const title=t('scenorama.segmentImage',{fr:'Image',en:'Image'})+' '+(selectedPanel+1);
    const result=saveMaster(project,current??{chapter_id:active.id,segment_ids:[segment.id],title:'Segment '+segment.number},
      existing??{title,image_url:selected.image_url,character_ids:segment.character_ids,location_ids:segment.location_ids,
        position_x:selected.position_x??50,position_y:selected.position_y??50});
    if(await onSave(result.next,{silent:true}))openPlans();
  }
  function protectWork(event){
    if(!editorRef.current || event.target.closest('[data-scenorama-montage]'))return;
    if(event.target.closest('header button:last-child') && editorRef.current.saveChanges()) {
      event.preventDefault();event.stopPropagation();return;
    }
    if(!event.target.closest('button,select,a'))return;
    if(editorRef.current.blocked()){
      event.preventDefault();event.stopPropagation();
    }
  }
  // The camera reader associates a line with the frame containing its center.
  // Keep that metadata even though the composed image no longer shows text.
  const [rw, rh] = (active.image_aspect_ratio || '16:9').split(':').map(Number);
  const framePosition = index => {
    const center = (index + 0.5) * 100 / panelCount;
    return { x: rw >= rh ? center - 1 : 49, y: rw < rh ? center - 1 : 49, width: 2, height: 2 };
  };
  const lineFrame = box => {
    const center = rw >= rh ? box.x + box.width / 2 : box.y + box.height / 2;
    return Math.max(0, Math.min(panelCount - 1, Math.floor(center * panelCount / 100)));
  };
  const updateTextBox = (id, values) => change({ text_boxes: boxes.map((box) => box.id === id ? { ...box, ...values } : box) });
  const deleteTextBox = (id) => change({ text_boxes: boxes.filter((box) => box.id !== id) });
  const saveCharacterVoice = async (characterId, values) => {
    const next = {
      ...project,
      characters: project.characters.map((character) => character.id === characterId ? { ...character, ...(character.shopVoices ? {shopVoices:null} : {}), ...values } : character),
      chapters: project.chapters.map((chapter) => ({
        ...chapter,
        segments: (chapter.segments || []).map((item) => ({
          ...item,
          text_boxes: (item.text_boxes || []).map((box) => box.speaker_id === characterId && box.audio_url
            ? { ...box, audio_stale: true }
            : box),
        })),
      })),
    };
    setProject(next);
    await onSave(next, { silent: true });
  };
  const characterVoiceSample = (character, language) => {
    const pilot = character?.pilot_character_data || {};
    const french = /^fr(?:[-_]|$)/i.test(String(language || ''));
    return french
      ? (pilot.voice_sample_url_fr || character?.voice_sample_url_fr || '')
      : (character?.voice_sample_url || pilot.voice_sample_url || '');
  };
  const generateDialogueAudio = async (box) => {
    const character = project.characters.find((item) => item.id === box.speaker_id);
    if (!character) return toast.error(t('fotoplay.voice.choose_character_first', 'Choose a character first.'));
    if (!box.text?.trim()) return toast.error(t('fotoplay.voice.dialogue_required', 'Add dialogue text first.'));
    const language = segment.narrator_language || project.production_settings?.narrator_language || 'en';
    const isPilot = character.source === 'ai_pilot' && Boolean(character.source_id || character.pilot_character_data?.id);
    const referenceAudio = characterVoiceSample(character, language);
    const referenceText = /^fr(?:[-_]|$)/i.test(language)
      ? (character.pilot_character_data?.voice_sample_text_fr || character.voice_sample_text_fr || '')
      : (character.voice_sample_text || character.pilot_character_data?.voice_sample_text || '');
    if (!referenceAudio) return toast.error(t('fotoplay.voice.sample_required', 'Assign a voice sample to this character first.'));
    if (!isPilot && !referenceText.trim()) return toast.error(t('fotoplay.voice.reference_text_required', 'Enter the exact text spoken in the voice sample first.'));
    setBusy(`dialogue-${box.id}`);
    try {
      const payload = { text: box.text.trim(), language_code: language, model_key: 'qwen/qwen3-tts' };
      if (isPilot) payload.character_id = character.source_id || character.pilot_character_data.id;
      else { payload.voice_mode = 'voice_clone'; payload.reference_audio = referenceAudio; payload.reference_text = referenceText.trim(); }
      const response = await base44.functions.invoke('generateSpeech', payload);
      const audioUrl = response?.data?.file_url;
      if (!audioUrl) throw new Error(response?.data?.error || t('fotoplay.voice.no_audio', 'No dialogue audio was returned.'));
      const nextBoxes = boxes.map((item) => item.id === box.id ? { ...item, audio_url: audioUrl, audio_source_text: item.text, audio_voice_sample_url: referenceAudio, audio_reference_text: referenceText.trim(), audio_language: language, audio_model_key: response.data.model_key || 'qwen/qwen3-tts', audio_stale: false } : item);
      await persist({ text_boxes: nextBoxes, status: 'draft' });
      toast.success(t('fotoplay.voice.dialogue_generated', 'Character dialogue generated with Qwen.'));
    } catch (error) { toast.error(error.message || t('fotoplay.voice.dialogue_failed', 'Dialogue voice generation failed.')); }
    finally { setBusy(''); }
  };

  const faceCounts = tool === 'approve' ? countFaces(project) : null;
  const drawer = tool ? <div className="absolute top-0 right-[44px] z-40 h-full w-[430px] max-w-[calc(100%-44px)] overflow-y-auto border-l border-white/10 shadow-2xl" style={{ backgroundColor: '#111418' }}><div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 px-4 py-3" style={{ backgroundColor: '#111418' }}><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#23c7be]">{t('scenorama.page.tool', { en: 'SCENORAMA', fr: 'SCENORAMA' })}</p><p className="font-black">{translateTool(tools.find((item) => item.key === tool) || {key: tool, label: tool})}</p>{tool === 'webtoon' && <p className="mt-1 text-sm font-bold text-[#23c7be]">{t('fotoplay.approve.segment', 'Segment')} {segment.number ?? selectedIndex + 1} / {active.segments.length}</p>}</div><button onClick={() => setTool('')} aria-label={t('scenorama.close', { en: 'Close', fr: 'Fermer' })} className="p-2 text-white/70"><X size={18} /></button></div><div className="space-y-5 p-4" style={{ backgroundColor: '#111418' }}>
    {tool === 'story' && <><textarea value={segment.summary || ''} onChange={(event) => change({ summary: event.target.value })} rows={3} className={dark} placeholder={t('fotoplay.story.summary_placeholder', 'What happens in this segment?')} /><textarea value={segment.narration_text || ''} onChange={(event) => change({ narration_text: event.target.value, audio_stale: Boolean(segment.narration_url) })} rows={8} className={dark} placeholder={t('fotoplay.story.narration_placeholder', 'Narration and dialogue')} /></>}
    {tool === 'cast' && <><ChoiceGrid title={t('fotoplay.cast.set', 'Set')} icon={MapPin} items={project.locations} selected={segment.location_ids} onToggle={(id) => toggle('location_ids', id)} /><ChoiceGrid title={t('fotoplay.page.characters', 'Characters')} icon={Users} items={project.characters} selected={segment.character_ids} onToggle={(id) => toggle('character_ids', id)} /><div className="flex flex-wrap gap-2">{TIME_OPTIONS.map((time) => <button type="button" key={time} onClick={() => toggle('time_periods', time)} className={`border px-3 py-2 text-xs font-black ${segment.time_periods.includes(time) ? 'border-[#23c7be] bg-[#23c7be] text-black' : 'border-white/10 bg-[#1b1f24]'}`}><Clock3 size={12} className="mr-1 inline" />{t(`fotoplay.cast.time.${time.toLowerCase().replaceAll(' ', '_')}`, time)}</button>)}</div></>}
    {tool === 'references' && <>{missingRefs.length > 0 && <p role="alert" className="mb-2 text-amber-300">{missingMessage} {missingRefs.map(item=>item.name).join(', ')}</p>}<div className="space-y-3">{locations.map((location) => <div key={location.id} className="space-y-2"><ReferencePicker title={`${location.name} · ${t('fotoplay.references.set', 'set references')}`} onBroken={markBroken} images={choiceFor(location, 'location_reference_images').gallery} selected={selectedRefs(location, 'location_reference_images')} onChange={(images) => change({ location_reference_images: { ...segment.location_reference_images, [location.id]: images }, comic_page_source: '' })} /><input className={dark} value={segment.location_changes?.[location.id] || ''} onChange={(e) => change({ location_changes: { ...(segment.location_changes || {}), [location.id]: e.target.value }, comic_page_source: '' })} placeholder={t('fotoplay.references.additions', 'Set additions / changes (clients, props, temporary elements)')} /></div>)}</div>{characters.map((character) => { const value = { ...(active.appearance_continuity?.[character.id] || {}), ...(segment.character_directions?.[character.id] || {}) }; const set = (field, next) => change({ character_directions: { ...segment.character_directions, [character.id]: { ...(segment.character_directions?.[character.id] || {}), [field]: next } } }); return <div key={character.id} className="border border-white/10 bg-[#181c21] p-3"><div className="mb-3 flex items-center gap-3">{selectedRefs(character, 'character_reference_images')[0] && <img src={selectedRefs(character, 'character_reference_images')[0]} alt="" className="h-12 w-12 object-cover" />}<div><p className="font-black">{character.name}</p><p className="text-[10px] text-white/40">{t('fotoplay.references.active', 'Active reference')}</p></div></div><ReferencePicker title={t('fotoplay.references.identity', 'Identity references')} onBroken={markBroken} images={choiceFor(character, 'character_reference_images').gallery} selected={selectedRefs(character, 'character_reference_images')} onChange={(images) => change({ character_reference_images: { ...segment.character_reference_images, [character.id]: images }, comic_page_source: '' })} /><div className="mt-3 grid grid-cols-2 gap-2"><input className={dark} value={value.look || ''} onChange={(e) => set('look', e.target.value)} placeholder={t('fotoplay.references.appearance', 'Appearance')} /><input className={dark} value={value.position || ''} onChange={(e) => set('position', e.target.value)} placeholder={t('fotoplay.references.position', 'Position')} /><input className={dark} value={value.expression || ''} onChange={(e) => set('expression', e.target.value)} placeholder={t('fotoplay.references.expression', 'Expression')} /></div><button onClick={() => createLook(character)} disabled={busy === `look-${character.id}`} className={`${action} mt-3 w-full bg-[#23c7be] text-black`}>{busy === `look-${character.id}` ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {t('fotoplay.references.create', 'Create & use look')} · {pricing.compose_scene ?? '—'}</button></div>; })}</>}
    {tool === 'direction' && <>
      <label className="block text-[10px] font-black uppercase text-white/45">
        {t('scenorama.direction.shot_count', { fr: 'Nombre de plans', en: 'Number of shots' })}
        <select value={panelCount} onChange={(event) => change({ comic_panel_count: Number(event.target.value), comic_page_source: '' })} className={`${dark} mt-1`}>{[2,3,4].map((count) => <option key={count} className="text-black" value={count}>{count}</option>)}</select>
      </label>
    </>}
    {tool === 'adjust' && <StoryImageAdjustment userEmail={user?.email || ''} imageName={`${project.title} - Segment ${segment.number}`} segment={segment} ratio={active.image_aspect_ratio || '16:9'} panelRatio="1:1" price={pricing.compose_scene} busy={busy} setBusy={setBusy} onApply={applyAdjustment} referenceImages={refs} />}
    {tool === 'panel' && selected && <>
      {selected.image_url && <button className={action+' w-full bg-[#23c7be] text-black'} disabled={saving||!!busy} onClick={useImage}>
        {t('scenorama.useImage',{fr:'Utiliser cette image pour un plan',en:'Use this image for a shot'})}
      </button>}<div className="flex items-center justify-between"><p className="font-black text-[#23c7be]">{t('fotoplay.page.frame', 'Frame')} {selectedPanel + 1}</p><button onClick={planPanels} disabled={busy === 'plan'} className={`${action} bg-[#1b1f24]`}>{busy === 'plan' ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {t('fotoplay.page.plan_all', 'Plan all')} · {pricing.ai_text ?? '—'}</button></div>
      <ScenoramaFaces key={JSON.stringify([segment.id, selectedPanel, selected.image_url, segment.character_ids])}
        panel={selected} cast={shotCast(selected, characters, project.characters)} t={t} disabled={!!busy || saving || publishing}
        onSave={async face_zones => {
          const next = [...panels, ...(segment.comic_panels || []).slice(panelCount)];
          next[selectedPanel] = { ...selected, face_zones };
          const saved = await onSave(withSegment({ comic_panels: next }), { silent: true });
          const stored = saved?.chapters?.find(act => act.id === active.id)?.segments
            ?.find(item => item.id === segment.id)?.comic_panels?.[selectedPanel]?.face_zones;
          return stored?.source === face_zones.source && stored.roles?.length === face_zones.roles.length &&
            face_zones.roles.every(role => {
              const match = stored.roles.find(item => item.id === role.id);
              return role.hidden ? match?.hidden : ['x', 'y', 'w', 'h'].every(k => match?.box?.[k] === role.box[k]);
            });
        }} />
      <select value={selected.frame_type || 'characters'} onChange={(e) => updatePanel(selectedPanel, { frame_type: e.target.value })} className={dark}><option value="characters" className="text-black">{t('fotoplay.page.characters', 'Characters')}</option><option value="establishing" className="text-black">{t('fotoplay.page.establishing', 'Establishing')}</option></select><select value={selected.shot || 'Medium shot'} onChange={(e) => updatePanel(selectedPanel, { shot: e.target.value, ...(e.target.value === 'Over the shoulder' ? { frame_type: 'characters' } : {}) })} className={dark}>{[...shotTypes, ...(selected.shot && !shotTypes.includes(selected.shot) ? [selected.shot] : [])].map((type) => <option key={type} value={type} className="text-black">{shotLabel(type)}</option>)}</select>{selected.shot === 'Over the shoulder' && <div className="space-y-3 border border-white/10 bg-[#181c21] p-3"><label className="block text-xs font-bold text-white/70">{t('fotoplay.page.shoulder_character', 'Over the shoulder of')}<select value={selected.shoulder_character_id || ''} onChange={(e) => updatePanel(selectedPanel, { shoulder_character_id: e.target.value, ...(e.target.value === selected.shot_subject_id ? { shot_subject_id: '' } : {}) })} className={`${dark} mt-1`}><option value="" className="text-black">{t('fotoplay.page.choose_shot_character', 'Choose a character')}</option>{characters.map((character) => <option key={character.id} value={character.id} className="text-black">{character.name}</option>)}</select></label><label className="block text-xs font-bold text-white/70">{t('fotoplay.page.shot_subject', 'Looking toward')}<select value={selected.shot_subject_id || ''} onChange={(e) => updatePanel(selectedPanel, { shot_subject_id: e.target.value })} className={`${dark} mt-1`}><option value="" className="text-black">{t('fotoplay.page.choose_shot_character', 'Choose a character')}</option>{characters.filter((character) => character.id !== selected.shoulder_character_id).map((character) => <option key={character.id} value={character.id} className="text-black">{character.name}</option>)}</select></label></div>}{selected.shot === 'Other' && <label className="block text-xs font-bold text-white/70">{t('fotoplay.page.custom_shot', 'Specify the shot')}<textarea rows={3} value={selected.custom_shot || ''} onChange={(e) => updatePanel(selectedPanel, { custom_shot: e.target.value })} placeholder={t('fotoplay.page.custom_shot_placeholder', 'Describe the camera angle and framing…')} className={`${dark} mt-1`} /></label>}{shotError(selected) && <p className="text-xs text-white/65">{shotError(selected)}</p>}<div className="space-y-3 border border-white/10 bg-[#181c21] p-3"><label className="block text-[10px] font-black uppercase text-white/50">{t('fotoplay.page.zoom', 'Zoom')} · {selected.zoom ?? 100}%<input type="range" min="50" max="200" value={selected.zoom ?? 100} onChange={(e) => updatePanel(selectedPanel, { zoom: Number(e.target.value) })} className="mt-2 w-full accent-[#23c7be]" /></label><label className="block text-[10px] font-black uppercase text-white/50">{t('fotoplay.page.horizontal', 'Horizontal position')} · {selected.position_x ?? 50}<input type="range" min="0" max="100" value={selected.position_x ?? 50} onChange={(e) => updatePanel(selectedPanel, { position_x: Number(e.target.value) })} className="mt-2 w-full accent-[#23c7be]" /></label><label className="block text-[10px] font-black uppercase text-white/50">{t('fotoplay.page.vertical', 'Vertical position')} · {selected.position_y ?? 50}<input type="range" min="0" max="100" value={selected.position_y ?? 50} onChange={(e) => updatePanel(selectedPanel, { position_y: Number(e.target.value) })} className="mt-2 w-full accent-[#23c7be]" /></label></div><div><p className="mb-1 text-[10px] font-black uppercase text-white/45">{t('fotoplay.page.generated_prompt', 'Generated frame prompt')}</p><textarea value={framePrompt(selected, selectedPanel)} readOnly rows={10} className={`${dark} opacity-80`} /></div><button onClick={() => generatePanel(selectedPanel)} disabled={busy === `panel-${selectedPanel}`} className={`${action} w-full bg-[#23c7be] text-black`}>{busy === `panel-${selectedPanel}` ? <Loader2 size={14} className="animate-spin" /> : selected.image_url ? <RotateCcw size={14} /> : <ImageIcon size={14} />} {selected.image_url ? t('fotoplay.page.regenerate', 'Regenerate frame') : t('fotoplay.page.generate', 'Generate frame')} · {pricing.compose_scene ?? '—'}</button><label className={`${action} w-full cursor-pointer bg-[#1b1f24]`}><Upload size={14} /> {t('fotoplay.page.upload', 'Upload frame')}<input type="file" className="hidden" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; uploadPanel(selectedPanel, file); }} /></label>{selected.image_url && <button onClick={() => selectMaster(selected.image_url, 'panel', `Segment ${segment.number} · frame ${selectedPanel + 1}`)} className={`${action} w-full bg-[#1b1f24]`}>{t('fotoplay.page.use_master', 'Use selected frame as sequence master')}</button>}{active.master_reference_url && <div className="flex items-center gap-3 border border-[#23c7be]/40 bg-[#181c21] p-3"><img src={active.master_reference_url} alt={t('fotoplay.page.sequence_master', 'Sequence master')} className="h-14 w-14 shrink-0 object-cover" /><div className="min-w-0 flex-1"><p className="text-xs font-black text-[#23c7be]">{t('fotoplay.page.sequence_master', 'Sequence master')}</p><p className="truncate text-xs text-white/60">{active.master_reference_label}</p></div><button type="button" disabled={Boolean(busy) || saving} onClick={clearSequenceMaster} className={`${action} shrink-0 bg-red-500/20 text-red-200`}><X size={14} /> {t('fotoplay.page.clear', 'Clear')}</button></div>}</>}
    {tool === 'text' && <>
      {active.source_excerpt && <details className="border border-white/15 bg-[#181c21] p-3">
        <summary className="cursor-pointer text-sm font-bold text-[#23c7be]">{t('scenorama.writing.script', { fr: 'Scénario du chapitre', en: 'Chapter script' })}</summary>
        <div className="mt-3 max-h-72 overflow-y-auto whitespace-pre-wrap break-words font-mono text-sm leading-relaxed text-white">{active.source_excerpt}</div>
      </details>}
      <div className="border border-white/10 bg-[#181c21] p-3"><p className="text-xs text-white/65">{t('scenorama.lines', { en: 'Add narration or dialogue. Choose a speaker for each line.', fr: 'Ajoutez une narration ou un dialogue. Choisissez qui prononce chaque réplique.' })}</p><div className="mt-3 flex gap-2"><button onClick={() => change({ text_boxes: [...boxes, { id: crypto.randomUUID(), type: 'narration', text: segment.narration_text || '', ...framePosition(selectedPanel) }] })} className={`${action} flex-1 bg-white text-black`}><Type size={14} /> {t('fotoplay.text.narration', 'Narration')}</button><button onClick={() => change({ text_boxes: [...boxes, { id: crypto.randomUUID(), type: 'dialogue', text: '', ...framePosition(selectedPanel) }] })} className={`${action} flex-1 bg-white text-black`}><MessageSquareText size={14} /> {t('fotoplay.text.dialogue', 'Dialogue')}</button></div></div>{boxes.map((box, index) => <div key={box.id} className="space-y-3 border border-white/10 bg-[#181c21] p-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-black uppercase text-[#23c7be]">{box.type === 'dialogue' ? t('fotoplay.text.dialogue', 'Dialogue') : t('fotoplay.text.narration', 'Narration')} {index + 1}</p><button onClick={() => deleteTextBox(box.id)} className="flex items-center gap-1 bg-red-500/20 px-2 py-1 text-[10px] font-black text-red-200"><Trash2 size={12} /> {t('fotoplay.text.delete', 'Delete block')}</button></div><div className="grid grid-cols-[130px_1fr] gap-2"><select value={box.type} onChange={(e) => updateTextBox(box.id, { type: e.target.value })} className={dark}><option className="text-black" value="narration">{t('fotoplay.text.narration', 'Narration')}</option><option className="text-black" value="dialogue">{t('fotoplay.text.dialogue', 'Dialogue')}</option></select><textarea value={box.text} onChange={(e) => updateTextBox(box.id, { text: e.target.value })} rows={3} className={dark} /></div>
      {panelCount > 1 && <label className="block text-xs text-white/70">
        {t('scenorama.frame', { en: 'Linked frame', fr: 'Cadre associé' })}
        <select className={dark} value={lineFrame(box)} onChange={event => updateTextBox(box.id, framePosition(Number(event.target.value)))}>
          {panels.map((panel, i) => <option key={panel.id} value={i}>{i + 1}</option>)}
        </select>
      </label>}
      {box.type === 'dialogue' && <div className="space-y-3 border-t border-white/10 pt-3"><label className="block text-[10px] font-black uppercase text-white/50">{t('fotoplay.text.speaker', 'Character / speaker')}<select value={box.speaker_id || ''} onChange={(e) => updateTextBox(box.id, { speaker_id: e.target.value, voice: '' })} className={`${dark} mt-1`}><option className="text-black" value="">{t('fotoplay.text.choose_character', 'Choose character')}</option>{project.characters.map((character) => <option key={character.id} value={character.id} className="text-black">{character.name}{character.voice ? ` · ${character.voice}` : ` · ${t('fotoplay.text.no_voice', 'no voice assigned')}`}</option>)}</select></label>{box.speaker_id && (() => { const speaker = project.characters.find((character) => character.id === box.speaker_id); const sample = characterVoiceSample(speaker, segment.narrator_language || project.production_settings?.narrator_language || 'en'); return <div className="space-y-2"><p className="text-[10px] font-semibold text-[#23c7be]">{t('fotoplay.text.inherited', 'Voice inherited')}: {speaker?.voice || (sample ? t('fotoplay.voice.custom_sample_linked', 'Custom voice sample linked') : t('fotoplay.text.no_character_voice', 'No character voice assigned yet'))}</p>{sample && <><button type="button" onClick={() => generateDialogueAudio(box)} disabled={Boolean(busy) || !box.text?.trim()} className={`${action} w-full bg-[#23c7be] text-black`}>{busy === `dialogue-${box.id}` ? <Loader2 size={13} className="animate-spin" /> : <Volume2 size={13} />}{box.audio_url ? t('fotoplay.voice.regenerate_dialogue', 'Regenerate dialogue with character voice') : t('fotoplay.voice.generate_dialogue', 'Generate dialogue with character voice')}</button>{box.audio_url && <audio controls src={box.audio_url} className="w-full" />}</>}</div>; })()}</div>}</div>)}</>}
    {tool === 'voice' && <><FotoPlayAudioPanel boxes={boxes} characters={project.characters} segment={segment} project={project} pricing={pricing} busy={busy} setBusy={setBusy} onBoxesChange={(nextBoxes) => change({ text_boxes: nextBoxes, audio_stale: true, status: 'draft' })} onPersist={persist} /><details className="border border-white/10 bg-[#181c21] p-3"><summary className="cursor-pointer text-xs font-black text-white/65">{t('fotoplay.voice.character_voices', 'Character voices')}</summary><div className="space-y-3 border-t border-white/10 pt-4"><div><p className="text-xs font-black uppercase tracking-wider text-[#23c7be]">{t('fotoplay.voice.character_voices', 'Character voices')}</p><p className="mt-1 text-[11px] text-white/50">{t('scenorama.voice.character_voices_help', { en: 'Link a Vault sample to a character for Qwen voice cloning.', fr: 'Associez un échantillon de la Voûte au personnage pour le clonage vocal avec Qwen.' })}</p></div>{project.characters.map((character) => { const sample = characterVoiceSample(character, segment.narrator_language || project.production_settings?.narrator_language || 'en'); const isPilot = character.source === 'ai_pilot'; return <div key={character.id} className="space-y-2 border border-white/10 bg-[#181c21] p-3"><div className="flex items-center justify-between gap-2"><p className="truncate text-xs font-black">{character.name}</p>{isPilot && <span className="shrink-0 text-[9px] font-black uppercase tracking-wider text-[#23c7be]">AI Pilot</span>}</div>{sample ? <><audio controls src={sample} className="w-full" /><p className="text-[10px] text-white/45">{isPilot ? t('fotoplay.voice.pilot_voice_preserved', 'Existing AI Pilot voice connection is preserved.') : t('fotoplay.voice.sample_selected', 'Vault voice sample selected.')}</p></> : <p className="text-[10px] text-white/40">{t('fotoplay.voice.no_sample', 'No voice sample assigned yet.')}</p>}{!isPilot && ['en', 'fr'].map((voiceLanguage) => { const isFrench = voiceLanguage === 'fr'; const sampleUrl = isFrench ? (character.voice_sample_url_fr || '') : (character.voice_sample_url || ''); const sampleText = isFrench ? (character.voice_sample_text_fr || '') : (character.voice_sample_text || ''); const urlKey = isFrench ? 'voice_sample_url_fr' : 'voice_sample_url'; const textKey = isFrench ? 'voice_sample_text_fr' : 'voice_sample_text'; return <div key={voiceLanguage} className="space-y-2 border-t border-white/10 pt-3"><p className="text-[10px] font-black uppercase tracking-wider text-white/55">{isFrench ? t('fotoplay.voice.french_sample', 'French voice sample') : t('fotoplay.voice.english_sample', 'English voice sample')}</p>{sampleUrl ? <audio controls src={sampleUrl} className="w-full" /> : <p className="text-[10px] text-white/40">{t('fotoplay.voice.no_sample', 'No voice sample assigned yet.')}</p>}<button type="button" onClick={() => setVoiceVaultCharacter({ id: character.id, language: voiceLanguage })} className={`${action} w-full bg-white text-black`}>{t('fotoplay.voice.choose_vault_sample', 'Choose audio sample from Vault')}</button><label className="block text-[10px] font-black uppercase text-white/50">{t('fotoplay.voice.reference_text', 'Exact reference text spoken in the sample')}<textarea defaultValue={sampleText} key={`${character.id}-${voiceLanguage}-${sampleText}`} onBlur={(event) => { const value = event.currentTarget.value.trim(); if (value !== sampleText) saveCharacterVoice(character.id, { [textKey]: value }).catch(error => toast.error(error.message || 'Unable to save reference text')); }} rows={2} className={`${dark} mt-1`} placeholder={t('fotoplay.voice.reference_text_placeholder', 'Enter the exact words spoken in this audio sample…')} /></label><button type="button" disabled={!sampleUrl} onClick={() => saveCharacterVoice(character.id, { [urlKey]: '', [textKey]: '' }).catch(error => toast.error(error.message || 'Unable to remove voice sample'))} className={`${action} w-full bg-red-500/15 text-red-200`}>{t('fotoplay.voice.remove_sample', 'Remove sample')}</button></div>; })}</div>; })}{!project.characters.length && <p className="text-xs text-white/40">{t('scenorama.voice.no_characters', { en: 'Add characters to this project first.', fr: 'Ajoutez d’abord des personnages au projet.' })}</p>}</div></details></>}
    {tool === 'panel' && selected && <details className="border border-white/10 bg-[#181c21] p-3">
      <summary className="cursor-pointer text-xs font-bold text-white/75">{t('scenorama.reference_import', { fr: 'Importer une référence pour l’acte', en: 'Import an act reference' })}</summary>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button onClick={() => setShowMasterVault(true)} className={`${action} bg-white text-black`}>{t('scenorama.vault', { fr: 'Voûte', en: 'Vault' })}</button>
        <label className={`${action} cursor-pointer bg-[#1b1f24]`}><Upload size={14} /> {t('scenorama.upload', { fr: 'Téléverser', en: 'Upload' })}<input ref={masterUploadRef} type="file" accept="image/*" className="hidden" onChange={uploadMaster} /></label>
        <button onClick={() => setShowMasterShop(true)} className={`${action} bg-[#1b1f24]`}><Store size={14} /> Assets Shop</button>
      </div>
    </details>}
    {tool === 'files' && <><p className="text-xs font-black uppercase text-white/45">{t('fotoplay.files.selected', 'Selected frame')}</p><StoryImageFileActions url={selected?.image_url} userEmail={user?.email || ''} name={`${project.title} - Segment ${segment.number} - Frame ${selectedPanel + 1}`} ratio="1:1" /><p className="pt-2 text-xs font-black uppercase text-white/45">{t('fotoplay.files.final', 'Final page')}</p><StoryImageFileActions url={segment.image_url} userEmail={user?.email || ''} name={`${project.title} - Segment ${segment.number}`} ratio={active.image_aspect_ratio || '16:9'} /></>}
    {tool === 'webtoon' && <FotoPlayWebtoonPanel key={segment.id} segment={segment} frameCount={panelCount} portrait={Number((active.image_aspect_ratio || '16:9').split(':')[0]) < Number((active.image_aspect_ratio || '16:9').split(':')[1])} playback={webtoonPlayback} onPlaybackChange={setWebtoonPlayback} onPersist={(values) => persist(values)} />}
    {tool === 'approve' && directedAct && !direction ?
      <button className={action+' w-full bg-teal-400 text-black'} onClick={openPlans}>{t('scenorama.firstShot',{fr:'Créer le premier plan',en:'Create first shot'})}</button>
      : tool === 'approve' && direction ? <section className="space-y-3">
      <strong>{direction.clips.length} {t('scenorama.shots',{fr:'plans',en:'shots'})}</strong>
      <p>{!direction.complete?t('scenorama.missingCuts',{fr:'Il reste du texte sans plan dans ce segment.',en:'Some text in this segment still has no shot.'}):
        (!segment.narration_url||segment.audio_stale)?t('scenorama.audio_first',{fr:'Assemblez d’abord l’audio final',en:'Build final audio first'}):
        t('scenorama.ready',{fr:'Montage et audio prêts',en:'Edit and audio ready'})}</p>
      <button className={action+' w-full bg-teal-400 text-black'} disabled={saving||!!busy}
        onClick={!direction.complete?openPlans:(!segment.narration_url||segment.audio_stale)?()=>setTool('voice'):segment.status==='approved'?()=>change({status:'draft'}):approve}>
        {!direction.complete?t('scenorama.continue',{fr:'Compléter les plans',en:'Complete shots'}):
        (!segment.narration_url||segment.audio_stale)?t('scenorama.openAudio',{fr:'Ouvrir l’audio',en:'Open audio'}):
        segment.status==='approved'?t('fotoplay.approve.unlock','Unlock segment'):t('fotoplay.approve.approve','Approve segment')}
      </button></section> : tool === 'approve' && <>
      <section className="border border-white/10 p-3 text-sm">
        <h3 className="mb-2 font-bold">{t('scenorama.characters.counts', { fr: 'Apparitions encadrées dans l’épisode', en: 'Marked character appearances in this episode' })} · {[...faceCounts.values()].reduce((a,b) => a+b, 0)}</h3>
        {project.characters.map(c => <div key={c.id} className="flex justify-between"><span>{c.name}</span><strong>{faceCounts.get(c.id) || 0}</strong></div>)}
      </section><div className="border border-white/10 bg-[#181c21] p-3"><p className="font-black">{t('fotoplay.approve.segment', 'Segment')} {segment.number}</p><p className="mt-1 text-xs text-white/50">{allLeavesReady ? t('fotoplay.approve.frames_ready', 'All current frames have images.') : t('fotoplay.approve.frames_missing', 'One or more frames still need images.')}</p><p className="mt-1 text-xs text-white/50">{boxes.length ? (segment.narration_url && !segment.audio_stale ? t('scenorama.audio_ready', { en: 'Final audio ready', fr: 'Audio final prêt' }) : t('scenorama.audio_first', { en: 'Build final audio first', fr: 'Assemblez d’abord l’audio final' })) : segment.narrator_voice ? `${t('fotoplay.approve.voice', 'Voice')}: ${segment.narrator_voice}` : t('fotoplay.approve.voice_missing', 'Voice not selected.')}</p></div><button onClick={generateCurrent} disabled={Boolean(busy)} className={`${action} w-full bg-[#23c7be] text-black`}><Play size={14} /> {t('fotoplay.approve.synchronize', 'Synchronize current segment')}</button>{segment.status === 'approved' ? <button onClick={() => change({ status: 'draft' })} className={`${action} w-full bg-[#1b1f24]`}>{t('fotoplay.approve.unlock', 'Unlock segment')}</button> : <button onClick={approve} disabled={Boolean(busy)} className={`${action} w-full bg-emerald-400 text-black`}><Check size={14} /> {t('fotoplay.approve.approve', 'Approve segment')} {segment.number}</button>}</>}
  </div></div> : null;

  const masterEditor = (chapter, part, close) => <ScenoramaMaster project={project} chapter={chapter} segment={part}
    onSave={onSave} saving={saving} t={t} onClose={close}
    email={user?.email || ''} Shop={OloShopPicker} Picker={ReferencePicker} prepareInput={singleImageInput}
    getReferences={(item, kind, act, linked) => referenceSelection(item, kind + '_reference_images',
      linked || {}, catalogGalleries, unavailable,
      sourceAsset(item, kind === 'character' ? translationSource?.characters : translationSource?.locations),
      linked && translationSource?.chapters?.[act.number - 1]?.segments?.[linked.number - 1])} />;
  const montage = <FotoPlayWebtoonPanel key={segment.id} montage={{project,prepareInput:singleImageInput,chapter:active,segment,
    onSave:(next,options)=>onSave({...next,chapters:next.chapters.map(a=>a.id!==active.id?a:{...a,segments:a.segments.map(
      s=>s.id!==segment.id?s:{...s,status:'draft'})})},options),saving,t,editorRef,
    onClose:()=>{setMontageOpen(false);setTool('')},masterEditor}} />;
  if (platesOpen) return <ScenoramaPlates project={project} chapter={active} segment={segment}
    onSave={onSave} saving={saving} t={t} prepareInput={singleImageInput} onClose={()=>setPlatesOpen(false)}
    openMaster={id=>{setActiveChapterId(id);setSelectedPanel(0);setPlatesOpen(false);setMasterOpen(true)}} />;
  if (masterOpen) return masterEditor(active,segment,()=>setMasterOpen(false));
  if (writing) return <ScenoramaWriting project={project} setProject={setProject} chapter={active}
    onChapter={setActiveChapterId} saving={saving} onSave={onSave} t={t}
    onClose={(id) => {setWriting(false);if(id)setSelectedId(id);openPlans()}} />;

  return <div onClickCapture={protectWork} className="mx-auto w-full max-w-[1900px] px-3 pb-6 lg:px-4">
    <header className="mb-3 flex items-center gap-3 border-b border-black/10 bg-white px-2 py-2 text-black"><button onClick={onBack} className="flex h-10 w-10 items-center justify-center bg-black text-white"><ArrowLeft size={18} /></button><div className="min-w-0 flex-1"><p className="text-[10px] font-black uppercase tracking-[.16em] text-black/45" >{'SCENORAMA'}</p><h2 className="truncate text-lg font-black">{project.title} · {t('scenorama.act', { en: 'Act', fr: 'Acte' })} {active.number} · Segment {segment.number}</h2></div><button onClick={onEditSetup} className="border border-black/15 px-3 py-2 text-xs font-black" >{t('fotoplay.editor.story_cast', 'Story / cast')}</button><button onClick={onClassic} title={t('fotoplay.editor.project', 'Project')} className="flex items-center gap-2 border border-black/15 px-3 py-2 text-xs font-black"><Settings2 size={15} /> {t('fotoplay.editor.project', 'Project')}</button><button onClick={() => onSave(project)} disabled={saving} className="flex items-center gap-2 bg-black px-3 py-2 text-xs font-black text-white">{saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} {t('fotoplay.editor.save', 'Save')}</button></header>
    <div className="mb-3 flex gap-2 overflow-x-auto bg-black/5 p-2" data-scenorama-acts>
      <button type="button" disabled={Boolean(busy) || saving || publishing}
        onClick={() => setWriting(true)}
        className="flex shrink-0 items-center gap-2 bg-[#23c7be] px-4 py-2 text-sm font-black text-black disabled:opacity-50">
        <Type size={16} />{t('scenorama.writing.open', { fr: 'Écriture', en: 'Writing' })}
      </button>
      <button type="button" disabled={Boolean(busy) || saving || publishing} onClick={openPlans} aria-pressed={montageOpen}
        className="flex shrink-0 items-center gap-2 bg-black px-4 py-2 text-sm font-black text-white disabled:opacity-50">
        <Film size={16} />{t('scenorama.plans',{fr:'Plans du segment',en:'Segment shots'})}
      </button>
      <select className="shrink-0 bg-white px-2 text-sm font-bold text-black" value=""
        aria-label={t('scenorama.direct.tools',{fr:'Outils avancés',en:'Advanced tools'})}
        disabled={Boolean(busy) || saving || publishing}
        onChange={e=>{if(!editorRef.current?.blocked())e.target.value==='master'?setMasterOpen(true):setPlatesOpen(true)}}>
        <option value="" disabled>{t('scenorama.direct.tools',{fr:'Outils avancés',en:'Advanced tools'})}</option>
        <option value="master">{t('scenorama.sceneImg',{fr:'Images de scène',en:'Scene images'})}</option><option value="plates">{t('scenorama.variants',{fr:'Variantes',en:'Variations'})}</option>
      </select>
      {project.chapters.map(act => <button key={act.id} type="button"
        aria-pressed={act.id === activeChapterId} disabled={Boolean(busy) || saving || publishing}
        onClick={() => { setActiveChapterId(act.id); setSelectedId('');setSelectedPanel(0); setNotice(''); }}
        className={`flex shrink-0 items-center gap-2 border px-3 py-2 text-xs font-black disabled:opacity-50 ${act.id === activeChapterId ? 'border-black bg-black text-white' : 'border-black/10 bg-white text-black'}`}>
        {t('scenorama.act', { en: 'Act', fr: 'Acte' })} {act.number}
        <span className="text-[10px] opacity-75">{act.segments.filter(item => readyForOutput(project,item)).length}/9</span>
      </button>)}
    </div>
    <div className="mb-3 grid grid-cols-9 gap-1 bg-[#111418] p-2">{active.segments.map((item, index) => <button key={item.id} disabled={saving||!!busy} aria-current={item.id===segment.id?'step':undefined} style={item.id===segment.id?{outline:'2px solid white'}:undefined} onClick={() => {setSelectedId(item.id);if(directedAct||montageOpen)openPlans()}} className={`h-8 border text-xs font-black ${readyForOutput(project,item) ? 'border-emerald-400 bg-emerald-400 text-black' : item.id === segment.id ? 'border-[#23c7be] bg-[#23c7be] text-black' : 'border-white/15 text-white/70'}`}><span className="inline-flex items-center justify-center gap-1.5">{item.number ?? index + 1}{readyForOutput(project,item) && <Check size={13} />}</span></button>)}</div>
    {notice && <div className="mb-3 flex items-center justify-between border border-[#23c7be]/30 bg-[#102826] px-3 py-2 text-xs font-bold text-[#bffaf5]"><span>{notice}</span><button onClick={() => setNotice('')}><X size={14} /></button></div>}
    <div className="relative h-[calc(100vh-230px)] min-h-[520px] overflow-hidden border border-white/10 bg-[#0d1013] text-white">
      <div data-scenorama-stage className="grid h-full grid-cols-[minmax(0,1fr)_44px]">
        {montageOpen?<main key="shots" className="min-h-0 min-w-0 overflow-auto">{montage}</main>:
        <main key="images" className="flex min-w-0 flex-col items-center justify-center overflow-hidden p-4"><div className="mb-3 flex w-full max-w-[1100px] items-center justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#23c7be]">{t('fotoplay.page.working', 'Working page')}</p><p className="text-xs text-white/45">{t('fotoplay.page.instruction', 'Click a frame, then choose a tool. The whole page stays visible while you work.')}</p></div><span className="border border-white/10 bg-[#16191d] px-2 py-1 text-[10px] font-black text-white/50">{active.image_aspect_ratio || '16:9'} · {panelCount} {t('fotoplay.page.frames', 'frames')}</span></div>{tool === 'webtoon' ? <WebtoonPageCamera panels={panels} ratio={active.image_aspect_ratio || '16:9'} selectedPanel={selectedPanel} onSelectPanel={setSelectedPanel} playback={webtoonPlayback} coverUrl={project.cover_image || ""} /> : <PageCanvas key={segment.id} panels={panels} ratio={active.image_aspect_ratio || '16:9'} selectedPanel={selectedPanel} onSelectPanel={(index) => { setSelectedPanel(index); if (!tool) setTool('panel'); }} t={t} />}</main>}
        <aside data-scenorama-tools aria-label={t('scenorama.tools', { en: 'Tools', fr: 'Outils' })} className="z-30 flex min-h-0 flex-col items-center gap-1 overflow-y-auto border-l border-white/10 bg-[#0b0d10] py-1">{tools.map((item) => <ToolButton key={item.key} tool={{ ...item, label: translateTool(item) }} active={tool === item.key || (montageOpen && item.key==='webtoon')} onClick={() => setToolOpen(item.key)} />)}</aside>
      </div>{drawer}
    </div>
    {showMasterVault && <VaultPickerModal userEmail={user?.email || ''} allowUpload onSelect={(url) => selectMaster(url, 'vault', 'Vault image')} onClose={() => setShowMasterVault(false)} />}
    {voiceVaultCharacter && <VaultPickerModal userEmail={user?.email || ''} mediaType="audio" onSelect={(url, name) => { const selected = voiceVaultCharacter; setVoiceVaultCharacter(null); const french = selected.language === 'fr'; saveCharacterVoice(selected.id, french ? { voice_sample_url_fr: url, voice_sample_name_fr: name || '', voice_sample_text_fr: '' } : { voice_sample_url: url, voice_sample_name: name || '', voice_sample_text: '' }).then(() => toast.success(t('fotoplay.voice.sample_assigned', 'Voice sample assigned to character.'))).catch(error => toast.error(error.message || 'Unable to assign voice sample')); }} onClose={() => setVoiceVaultCharacter(null)} />}
    {showMasterShop && <OloShopPicker onSelect={(url, label) => selectMaster(url, 'assets_shop', label)} onClose={() => setShowMasterShop(false)} />}
  </div>;
}
