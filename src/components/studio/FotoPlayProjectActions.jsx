import { directionFor, hasDirectedShots } from './scenoramaPlayback.js';
import PublishedWebtoonReader from '../production/PublishedWebtoonReader.jsx';
import { PageCameraControls } from './FotoPlayWebtoonPanel.jsx';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, Image as ImageIcon, Loader2, Rocket, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import VaultPickerModal from './VaultPickerModal';
import { toast } from 'sonner';
import { completedExportChapters, exportAnimatedVideo, exportSlideshowZip, supportedMp4Type } from './storyExport';

const input = 'w-full border border-white/15 bg-[#20242a] px-3 py-2.5 text-sm font-semibold text-white placeholder:text-white/35 focus:border-[#23c7be] focus:outline-none';
const action = 'inline-flex items-center justify-center gap-2 border border-white/10 px-3 py-2.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-35';

export function FotoPlayPreviewModal({ project, activeChapterId, initialIndex=0, live, onClose }) {
  const t = useStudioTranslation();
  const chapters = project.chapters || [];
  const initial = chapters.find((chapter) => chapter.id === activeChapterId) || chapters[0];
  const [chapterId, setChapterId] = useState(initial?.id || '');
  const chapter = chapters.find((item) => item.id === chapterId) || initial;
  const [index, setIndex] = useState(initialIndex);
  const segment = chapter?.segments?.[Math.min(index, Math.max(0, (chapter?.segments?.length || 1) - 1))];
  const current = live?.sid && live.sid===segment?.id ? live : null;
  const direction = current || (segment && directionFor(project,segment));
  const blocks=useMemo(()=>segment ? [{id:segment.id,webtoon:{...segment.webtoon,format:'scenorama',direction},
    narration_audio:current ? current.url : segment.audio_stale ? null : segment.narration_url,
    media_url:segment.image_url,comic_panels:segment.comic_panels,text_boxes:segment.text_boxes}] : [],[segment,current,project]);
  const directed=hasDirectedShots(project,chapter);
  const dialog=React.useRef(null);
  useEffect(()=>{
    const node=dialog.current;
    node.showModal();
    return ()=>node.close();
  },[]);
  const label=(key,fr,en)=>t('scenorama.preview.'+key,{fr,en});
  const actLabel=label('act','Acte','Act');
  const pick='min-w-0 border border-white/20 bg-[#161b20] px-2 py-1.5 text-sm';
  return createPortal(<dialog ref={dialog} data-webtoon-preview="" aria-label="Webtoon"
    onCancel={e=>{e.preventDefault();onClose()}}
    className="fixed inset-0 m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-auto bg-black p-0 text-white">
    <div className="flex min-h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/15 bg-[#101519] px-3 py-2">
        <strong className="mr-auto text-sm text-teal-300">Webtoon</strong>
        <span className="mr-auto hidden min-w-0 truncate text-sm sm:block">{project.title}</span>
        <select aria-label={actLabel} className={pick} value={chapterId} onChange={e=>{setChapterId(e.target.value);setIndex(0)}}>
          {chapters.map(c=><option key={c.id} value={c.id}>{actLabel} {c.number}</option>)}
        </select>
        <select aria-label="Segment" className={pick} value={index} onChange={e=>setIndex(Number(e.target.value))}>
          {chapter?.segments.map((part,i)=><option key={part.id} value={i}>Segment {part.number??i+1}</option>)}
        </select>
        <button type="button" autoFocus aria-label={label('close','Fermer','Close')} className="p-2 hover:bg-white/15" onClick={onClose}><X size={19}/></button>
      </div>
      <div className="flex flex-1 items-center justify-center">
        {direction?.clips.length || (!directed && segment?.image_url) ?
          <div style={{width:'min(100%, max(160px, calc((100dvh - 158px) * 16 / 9)))'}}>
            <PublishedWebtoonReader key={segment.id} blocks={blocks} embedded t={t}
              renderControls={({length,readTime,seek,...controls})=><div className="space-y-2 px-2 py-2">
                {direction && <div className="flex items-center gap-3 text-xs tabular-nums">
                  <input className="min-w-0 flex-1 accent-[#23c7be]" aria-label="Position" type="range" step="0.01"
                    min="0" max={length} value={Math.min(readTime,length)} onChange={seek}/>
                  <span>{readTime.toFixed(1)} / {length.toFixed(1)} s</span>
                </div>}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <PageCameraControls compact {...controls}/>
                </div>
              </div>}/>
          </div> : <p>{label('empty','Aucun plan dans ce segment','No shot in this segment')}</p>}
      </div>
    </div>
  </dialog>,document.body);
}

export function FotoPlayExportModal({ project, activeChapterId, onClose }) {
  const t = useStudioTranslation();
  const readyChapters = useMemo(() => completedExportChapters(project), [project]);
  const [selectedIds, setSelectedIds] = useState(() => readyChapters.some((chapter) => chapter.id === activeChapterId) ? [activeChapterId] : readyChapters.map((chapter) => chapter.id));
  const [task, setTask] = useState(''); const [progress, setProgress] = useState(0); const [label, setLabel] = useState('');
  const chapters = readyChapters.filter((chapter) => selectedIds.includes(chapter.id));
  const toggle = (id) => setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const run = async (kind) => {
    if (!chapters.length) return toast.error('Select at least one completed act');
    setTask(kind); setProgress(0); setLabel(kind === 'video' ? 'Preparing animated video' : 'Preparing slideshow');
    try {
      const report = (text, value) => { setLabel(text); setProgress(Math.max(0, Math.min(1, value))); };
      if (kind === 'video') await exportAnimatedVideo(project, chapters, report); else await exportSlideshowZip(project, chapters, report);
      toast.success(kind === 'video' ? 'Animated video downloaded' : 'Slideshow ZIP downloaded');
    } catch (error) { toast.error(error.message || 'Export failed'); }
    finally { setTask(''); }
  };
  return <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/90 p-4 text-white"><div className="w-full max-w-2xl border border-white/15 bg-[#111418] p-5 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-[10px] font-black uppercase tracking-[.16em] text-[#23c7be]">{t('scenorama.export', { en: 'SCENORAMA export', fr: 'Export SCENORAMA' })}</p><h3 className="text-xl font-black">Export project</h3></div><button disabled={Boolean(task)} onClick={onClose}><X /></button></div><div className="mt-5 space-y-2">{readyChapters.map((chapter) => <button key={chapter.id} onClick={() => toggle(chapter.id)} className={`flex w-full items-center gap-3 border p-3 text-left text-sm font-black ${selectedIds.includes(chapter.id) ? 'border-[#23c7be] bg-[#23c7be]/15' : 'border-white/10 bg-white/5'}`}><span className="flex h-5 w-5 items-center justify-center border border-white/25">{selectedIds.includes(chapter.id) && <Check size={13} />}</span>{t('scenorama.act', { en: 'Act', fr: 'Acte' })} {chapter.number}{chapter.title && chapter.title !== `Chapter ${chapter.number}` && ` · ${chapter.title}`}</button>)}{!readyChapters.length && <p className="border border-white/10 bg-white/5 p-4 text-sm text-white/55">{t('scenorama.complete', { en: 'Complete an act before exporting it.', fr: 'Terminez un acte avant de l’exporter.' })}</p>}</div>{task && <div className="mt-5"><p className="mb-2 text-xs font-bold text-white/55">{label}</p><div className="h-2 bg-white/10"><div className="h-full bg-[#23c7be]" style={{ width: `${Math.round(progress * 100)}%` }} /></div></div>}<div className="mt-5 grid gap-2 sm:grid-cols-2"><button disabled={Boolean(task) || !selectedIds.length || !supportedMp4Type()} onClick={() => run('video')} className={`${action} bg-[#23c7be] text-black`}>{task === 'video' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Animated video</button><button disabled={Boolean(task) || !selectedIds.length} onClick={() => run('slideshow')} className={`${action} bg-white text-black`}>{task === 'slideshow' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Slideshow ZIP</button></div></div></div>;
}

export function FotoPlayPublishModal({ user, project, publishing, onClose, onPublish }) {
  const t = useStudioTranslation();
  const [studioArea, setStudioArea] = useState({ left: 0, top: 0 });
  useEffect(() => {
    const main = document.querySelector('.studio-shell main');
    const update = () => {
      if (!main) return;
      const bounds = main.getBoundingClientRect();
      setStudioArea(current => current.left === bounds.left && current.top === bounds.top ? current : { left: bounds.left, top: bounds.top });
    };
    update();
    const observer = main && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (observer) observer.observe(main);
    window.addEventListener('resize', update);
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); };
  }, []);
  const readyChapters = useMemo(()=>completedExportChapters(project),[project]);
  const [selectedIds, setSelectedIds] = useState(() => readyChapters.map((chapter) => chapter.id));
  const [title, setTitle] = useState(project.title || '');
  const [description, setDescription] = useState(project.story_description || '');
  const [authorName, setAuthorName] = useState(project.author_name || user?.full_name || user?.email || project.created_by || '');
  const [category, setCategory] = useState(project.genre || '');
  const [rating, setRating] = useState(project.production_settings?.content_rating || 'all');
  const [language, setLanguage] = useState(project.production_settings?.original_language || 'en');
  const [coverImage, setCoverImage] = useState(project.cover_image || readyChapters.flatMap((chapter) => chapter.segments || []).map((segment) => segment.image_url).find(Boolean) || '');
  const [confirmed, setConfirmed] = useState(false); const [uploading, setUploading] = useState(false);
  const [showCoverVault, setShowCoverVault] = useState(false);
  const coverOptions = useMemo(() => [...new Set([project.cover_image, ...readyChapters.flatMap((chapter) => (chapter.segments || []).map((segment) => segment.image_url))].filter(Boolean))], [project, readyChapters]);
  const toggle = (id) => setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const uploadCover = async (event) => {
    const fileInput = event.currentTarget;
    const file = fileInput.files?.[0];
    if (!file) return;
    if (!file.type?.startsWith('image/')) { toast.error('Choose an image file'); fileInput.value = ''; return; }
    setUploading(true);
    try {
      const result = await base44.integrations.Core.UploadFile({ file });
      const url = result?.file_url || result?.data?.file_url;
      if (!url) throw new Error('The upload finished but no image URL was returned');
      setCoverImage(url);
      toast.success('Cover uploaded');
    } catch (error) {
      toast.error(error.message || 'Cover upload failed');
    } finally {
      setUploading(false);
      fileInput.value = '';
    }
  };
  const canPublish = selectedIds.length && title.trim() && authorName.trim() && rating && language && confirmed;
  const submit = () => onPublish({ chapter_ids: selectedIds, title: title.trim(), description: description.trim(), author_name: authorName.trim(), contributors: Array.isArray(project.contributors) ? project.contributors : [], dossier_class: 'Story', category: category.trim(), cover_image: coverImage, content_rating: rating, original_language: language, public_promo_confirmed: confirmed });
  return createPortal(<><div className="fixed bottom-0 right-0 z-[4000] flex min-h-0 items-center justify-center overflow-hidden bg-black/90 p-3 text-white sm:p-4" style={{ left: studioArea.left, top: studioArea.top }} role="dialog" aria-modal="true" aria-label="Publication details"><div className="max-h-full w-full max-w-3xl overflow-y-auto overscroll-contain border border-white/15 bg-[#111418] p-5 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-[10px] font-black uppercase tracking-[.16em] text-[#23c7be]">{t('scenorama.publish', { en: 'Publish from SCENORAMA', fr: 'Publier depuis SCENORAMA' })}</p><h3 className="text-xl font-black">Publication details</h3></div><button onClick={onClose}><X /></button></div><div className="mt-5 space-y-4"><div><p className="mb-2 text-xs font-black uppercase text-white/55">{t('scenorama.acts', { en: 'Acts', fr: 'Actes' })}</p><div className="space-y-2">{readyChapters.map((chapter) => <button key={chapter.id} onClick={() => toggle(chapter.id)} className={`flex w-full items-center gap-3 border p-3 text-left font-black ${selectedIds.includes(chapter.id) ? 'border-[#23c7be] bg-[#23c7be]/15' : 'border-white/10 bg-white/5'}`}><span className="flex h-5 w-5 items-center justify-center border">{selectedIds.includes(chapter.id) && <Check size={13} />}</span><span className="flex-1">{t('scenorama.act', { en: 'Act', fr: 'Acte' })} {chapter.number}{chapter.title && chapter.title !== `Chapter ${chapter.number}` && ` · ${chapter.title}`}</span></button>)}</div>{!readyChapters.length && <p className="border border-red-400/30 bg-red-500/10 p-3 text-sm font-bold text-red-200">{t('scenorama.approve', { en: 'Complete and approve all 9 segments of an act first.', fr: 'Terminez et approuvez les 9 segments d’un acte.' })}</p>}</div><div className="grid gap-3 sm:grid-cols-2"><label><span className="mb-1 block text-[10px] font-black uppercase text-white/55">Public title</span><input value={title} onChange={(e) => setTitle(e.target.value)} className={input} /></label><label><span className="mb-1 block text-[10px] font-black uppercase text-white/55">Author</span><input value={authorName} onChange={(e) => setAuthorName(e.target.value)} className={input} /></label></div><label><span className="mb-1 block text-[10px] font-black uppercase text-white/55">Description</span><textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} className={input} /></label><div className="grid gap-3 sm:grid-cols-3"><label><span className="mb-1 block text-[10px] font-black uppercase text-white/55">Category</span><input value={category} onChange={(e) => setCategory(e.target.value)} className={input} /></label><label><span className="mb-1 block text-[10px] font-black uppercase text-white/55">Rating</span><select value={rating} onChange={(e) => setRating(e.target.value)} className={input}><option className="text-black" value="all">All audiences</option><option className="text-black" value="13+">13+</option><option className="text-black" value="18+">18+</option></select></label><label><span className="mb-1 block text-[10px] font-black uppercase text-white/55">Language</span><select value={language} onChange={(e) => setLanguage(e.target.value)} className={input}><option className="text-black" value="en">English</option><option className="text-black" value="fr">French</option><option className="text-black" value="es">Spanish</option></select></label></div><div><div className="mb-2 flex items-center justify-between"><p className="text-[10px] font-black uppercase text-white/55">Cover</p><div className="flex gap-2"><button type="button" onClick={() => setShowCoverVault(true)} className={`${action} bg-[#23c7be] text-black`}><ImageIcon size={14} /> Vault</button><label className={`${action} cursor-pointer bg-white text-black ${uploading ? 'pointer-events-none opacity-50' : ''}`}>{uploading ? <Loader2 size={14} className="animate-spin" /> : <ImageIcon size={14} />} {uploading ? 'Uploading…' : 'Upload'}<input type="file" accept="image/*" onChange={uploadCover} className="sr-only" /></label></div></div><div className="grid grid-cols-4 gap-2 md:grid-cols-6">{coverOptions.slice(0, 12).map((url) => <button key={url} onClick={() => setCoverImage(url)} className={`aspect-[3/4] overflow-hidden border-2 ${coverImage === url ? 'border-[#23c7be]' : 'border-transparent opacity-60'}`}><img src={url} alt="" className="h-full w-full object-cover" /></button>)}</div>{coverImage && !coverOptions.includes(coverImage) && <div className="mt-3"><p className="mb-2 text-[10px] font-black uppercase text-[#23c7be]">Uploaded cover selected</p><img src={coverImage} alt="Uploaded cover" className="h-40 max-w-[120px] border-2 border-[#23c7be] object-cover" /></div>}</div><label className="flex items-start gap-3 border border-white/10 bg-white/5 p-4"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" /><span className="text-sm font-bold">{t('scenorama.confirm', { en: 'I confirm this SCENORAMA may be published publicly on AISTAGE.ONE.', fr: 'Je confirme que ce SCENORAMA peut être publié sur AISTAGE.ONE.' })}</span></label><div className="flex justify-end gap-2"><button onClick={onClose} className={`${action} bg-white/10`}>Cancel</button><button disabled={!canPublish || publishing} onClick={submit} className={`${action} bg-[#23c7be] text-black`}>{publishing ? <Loader2 size={14} className="animate-spin" /> : <Rocket size={14} />} {project.published_dossier_id ? 'Republish' : 'Publish'}</button></div></div></div></div>{showCoverVault && <VaultPickerModal userEmail={user?.email || project.created_by} mediaType="image" onSelect={(url) => { setCoverImage(url); setShowCoverVault(false); }} onClose={() => setShowCoverVault(false)} />}</>, document.body);
}
