import React, { useEffect, useRef, useState } from 'react';
import { Bold, Italic, ImagePlus, Video, FileAudio, FolderOpen, Upload, Plus, Trash2, ChevronLeft, ChevronRight, Scissors, Loader2, AlertTriangle } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import VaultDrawer from '@/components/VaultDrawer';
import { toast } from 'sonner';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { escapeNovelHtml, parseNovelBookContent, serializeNovelBookContent } from '@/lib/novelBookContent';

const EMPTY_PAGE = { html: '<p><br /></p>', audioUrl: '' };

export default function NovelPageComposer({ value = '', title = '', dossierTitle = '', dossierId = '', legacyAudioUrl = '', onChange }) {
  const t = useStudioTranslation();
  const [pages, setPages] = useState(() => {
    const initial = parseNovelBookContent(value);
    if (legacyAudioUrl && initial[0] && !initial[0].audioUrl) initial[0] = { ...initial[0], audioUrl: legacyAudioUrl };
    return initial.length ? initial : [{ ...EMPTY_PAGE }];
  });
  const [activeIndex, setActiveIndex] = useState(0);
  const [vaultType, setVaultType] = useState(null);
  const [uploading, setUploading] = useState('');
  const [overflow, setOverflow] = useState(false);
  const editorRef = useRef(null);
  const savedRangeRef = useRef(null);

  const activePage = pages[activeIndex] || EMPTY_PAGE;
  const activeAudio = activePage.audioUrl || '';
  const serializedLength = serializeNovelBookContent(pages).length;

  const publishPages = (nextPages) => {
    setPages(nextPages);
    onChange?.(serializeNovelBookContent(nextPages));
  };

  const captureCurrentPage = (sourcePages = pages) => {
    const html = editorRef.current?.innerHTML;
    if (typeof html !== 'string') return sourcePages;
    return sourcePages.map((item, index) => index === activeIndex ? { ...item, html: html || '<p><br /></p>' } : item);
  };

  const checkOverflow = () => {
    const editor = editorRef.current;
    if (editor) setOverflow(editor.scrollHeight > editor.clientHeight + 8);
  };

  useEffect(() => {
    if (!editorRef.current) return;
    editorRef.current.innerHTML = pages[activeIndex]?.html || '<p><br /></p>';
    editorRef.current.scrollTop = 0;
    savedRangeRef.current = null;
    requestAnimationFrame(checkOverflow);
  }, [activeIndex]);

  const handleInput = () => {
    const nextPages = captureCurrentPage();
    publishPages(nextPages);
    requestAnimationFrame(checkOverflow);
  };

  const rememberSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) savedRangeRef.current = range.cloneRange();
  };

  const restoreSelection = () => {
    const editor = editorRef.current;
    if (!editor) return null;
    editor.focus();
    const selection = window.getSelection();
    const saved = savedRangeRef.current;
    const range = saved && editor.contains(saved.commonAncestorContainer) ? saved : null;
    if (range && selection) {
      selection.removeAllRanges();
      selection.addRange(range);
      return range;
    }
    const fallback = document.createRange();
    fallback.selectNodeContents(editor);
    fallback.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(fallback);
    return fallback;
  };

  const insertHtmlAtCursor = (html) => {
    const editor = editorRef.current;
    if (!editor) return;
    const range = restoreSelection();
    if (!range) return;
    range.deleteContents();
    const fragment = range.createContextualFragment(html);
    const lastNode = fragment.lastChild;
    range.insertNode(fragment);
    if (lastNode) range.setStartAfter(lastNode);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    savedRangeRef.current = range.cloneRange();
    handleInput();
  };

  const setActiveAudio = (url) => {
    const nextPages = pages.map((item, index) => index === activeIndex ? { ...item, audioUrl: url } : item);
    publishPages(nextPages);
  };

  const selectVaultAsset = (url, asset) => {
    if (!url || !vaultType) return;
    if (vaultType === 'audio') {
      setActiveAudio(url);
      toast.success(t('Narration added to this page', { fr: 'Narration ajoutée à cette page', en: 'Narration added to this page' }));
    } else {
      const mediaType = vaultType;
      const name = escapeNovelHtml(asset?.name || '');
      const block = mediaType === 'video'
        ? `<figure data-novel-media="video"><video src="${escapeNovelHtml(url)}" controls playsinline></video></figure><p><br /></p>`
        : `<figure data-novel-media="image"><img src="${escapeNovelHtml(url)}" alt="${name}" /></figure><p><br /></p>`;
      insertHtmlAtCursor(block);
      toast.success(t('Media inserted at cursor', { fr: 'Média inséré à la position du curseur', en: 'Media inserted at cursor' }));
    }
    setVaultType(null);
  };

  const uploadToVault = async (file, mediaType) => {
    if (!file || uploading) return;
    setUploading(mediaType);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      const user = await base44.auth.me();
      if (!user?.email) throw new Error(t('Sign in to add media to your Vault.', { fr: 'Connecte-toi pour ajouter un média à ta Voûte.', en: 'Sign in to add media to your Vault.' }));
      await base44.entities.VaultAsset.create({
        user_email: user.email,
        url: file_url,
        name: file.name.replace(/\\.[^.]+$/, ''),
        media_type: mediaType,
        asset_category: 'reference',
        source_dossier_id: dossierId || '',
      });

      if (mediaType === 'audio') {
        setActiveAudio(file_url);
        toast.success(t('Audio uploaded and saved to Vault', { fr: 'Audio téléversé et enregistré dans la Voûte', en: 'Audio uploaded and saved to Vault' }));
      } else {
        const name = escapeNovelHtml(file.name.replace(/\\.[^.]+$/, ''));
        const block = mediaType === 'video'
          ? `<figure data-novel-media="video"><video src="${escapeNovelHtml(file_url)}" controls playsinline></video><figcaption>${name}</figcaption></figure><p><br /></p>`
          : `<figure data-novel-media="image"><img src="${escapeNovelHtml(file_url)}" alt="${name}" /><figcaption>${name}</figcaption></figure><p><br /></p>`;
        insertHtmlAtCursor(block);
        toast.success(t('Media uploaded, saved to Vault and inserted', { fr: 'Média téléversé, enregistré dans la Voûte et inséré', en: 'Media uploaded, saved to Vault and inserted' }));
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || t('Unable to upload media.', { fr: 'Impossible de téléverser le média.', en: 'Unable to upload media.' }));
    } finally {
      setUploading('');
    }
  };

  const handlePageChange = (index) => {
    if (index < 0 || index >= pages.length || index === activeIndex) return;
    const nextPages = captureCurrentPage();
    publishPages(nextPages);
    setActiveIndex(index);
  };

  const addPage = () => {
    const nextPages = captureCurrentPage();
    const nextIndex = activeIndex + 1;
    nextPages.splice(nextIndex, 0, { ...EMPTY_PAGE });
    publishPages(nextPages);
    setActiveIndex(nextIndex);
  };

  const splitAtCursor = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    const liveRange = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const savedRange = savedRangeRef.current;
    const candidate = liveRange && editor?.contains(liveRange.commonAncestorContainer)
      ? liveRange.cloneRange()
      : savedRange && editor?.contains(savedRange.commonAncestorContainer)
        ? savedRange.cloneRange()
        : null;

    if (!editor || !candidate) {
      toast.error(t('Place the cursor where the new page should begin.', { fr: 'Place le curseur à l’endroit où la nouvelle page doit commencer.', en: 'Place the cursor where the new page should begin.' }));
      return;
    }

    // A page break is a split at the start of a selection, never a deletion of selected text.
    if (!candidate.collapsed) candidate.collapse(true);
    const before = document.createRange();
    before.selectNodeContents(editor);
    before.setEnd(candidate.startContainer, candidate.startOffset);
    const after = document.createRange();
    after.selectNodeContents(editor);
    after.setStart(candidate.startContainer, candidate.startOffset);

    const beforeHolder = document.createElement('div');
    const afterHolder = document.createElement('div');
    beforeHolder.appendChild(before.cloneContents());
    afterHolder.appendChild(after.cloneContents());

    const hasContent = holder => Boolean(
      holder.textContent?.trim() ||
      holder.querySelector('img,video,audio,figure,svg,hr')
    );

    if (!hasContent(afterHolder)) {
      toast.error(t('There is no text after the cursor. Move the cursor before the passage that should start on the next page.', {
        fr: 'Il n’y a aucun texte après le curseur. Place-le avant le passage qui doit commencer sur la page suivante.',
        en: 'There is no text after the cursor. Move the cursor before the passage that should start on the next page.'
      }));
      return;
    }
    if (!hasContent(beforeHolder)) {
      toast.error(t('Place the cursor after some text on this page.', {
        fr: 'Place le curseur après une partie du texte de cette page.',
        en: 'Place the cursor after some text on this page.'
      }));
      return;
    }

    const nextPages = captureCurrentPage();
    nextPages[activeIndex] = { ...nextPages[activeIndex], html: beforeHolder.innerHTML || '<p><br /></p>' };
    nextPages.splice(activeIndex + 1, 0, { html: afterHolder.innerHTML || '<p><br /></p>', audioUrl: '' });
    publishPages(nextPages);
    setActiveIndex(activeIndex + 1);
    savedRangeRef.current = null;
  };

  const deleteCurrentPage = () => {
    if (pages.length === 1) {
      publishPages([{ ...EMPTY_PAGE }]);
      setActiveIndex(0);
      return;
    }
    const nextPages = captureCurrentPage().filter((_, index) => index !== activeIndex);
    const nextIndex = Math.min(activeIndex, nextPages.length - 1);
    publishPages(nextPages);
    setActiveIndex(nextIndex);
  };

  const toolbarButton = (label, icon, onClick, disabled = false) => (
    <button
      key={label}
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onPointerDown={rememberSelection}
      onMouseDown={event => event.preventDefault()}
      onClick={onClick}
      className="inline-flex h-9 items-center justify-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs text-white hover:border-teal-400/60 disabled:cursor-not-allowed disabled:opacity-35"
    >
      {icon}{label}
    </button>
  );

  return (
    <section className="space-y-3 border border-teal-500/25 bg-neutral-900/40 p-3" aria-label={t('Novel page editor', { fr: 'Éditeur de pages de nouvelle', en: 'Novel page editor' })}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-white">{t('Book page editor', { fr: 'Éditeur des pages du livre', en: 'Book page editor' })}</p>
          <p className="text-[11px] text-white/45">{t('Fixed 6 × 9 inch page · 2:3 proportions', { fr: 'Page fixe 6 × 9 pouces · proportions 2:3', en: 'Fixed 6 × 9 inch page · 2:3 proportions' })}</p>
        </div>
      </div>

      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border border-teal-500/30 bg-neutral-950 p-2 shadow-lg">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => handlePageChange(activeIndex - 1)} disabled={activeIndex === 0} className="flex h-9 items-center gap-1 border border-white/20 px-2 text-xs text-white disabled:opacity-30"><ChevronLeft size={15}/>{t('Previous', { fr: 'Précédente', en: 'Previous' })}</button>
          <span className="min-w-[76px] text-center text-xs font-semibold tabular-nums text-teal-300">{t('Page', { fr: 'Page', en: 'Page' })} {activeIndex + 1} / {pages.length}</span>
          <button type="button" onClick={() => handlePageChange(activeIndex + 1)} disabled={activeIndex >= pages.length - 1} className="flex h-9 items-center gap-1 border border-white/20 px-2 text-xs text-white disabled:opacity-30">{t('Next', { fr: 'Suivante', en: 'Next' })}<ChevronRight size={15}/></button>
        </div>
        <div className="flex max-w-full items-center gap-1 overflow-x-auto">
          {pages.map((item, index) => {
            const excerpt = String(item.html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
            return (
              <button key={index} type="button" onClick={() => handlePageChange(index)} aria-current={index === activeIndex ? 'page' : undefined} title={excerpt.slice(0, 90) || t('Empty page', { fr: 'Page vide', en: 'Empty page' })} className={`flex h-8 min-w-8 items-center justify-center border px-2 text-xs tabular-nums ${index === activeIndex ? 'border-teal-400 bg-teal-400/15 text-teal-200' : 'border-white/15 text-white/65 hover:border-white/40'}`}>
                {index + 1}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(260px,390px)_minmax(0,1fr)]">
        <div className="mx-auto w-full max-w-[390px]">
          <div className="relative flex w-full flex-col overflow-hidden border border-[#b8a88f] shadow-2xl" style={{aspectRatio:'2 / 3',backgroundColor:'#F4EFE6',color:'#2B2723'}}>
            <div className="shrink-0 px-[9%] pt-[9%] text-center">
              {activeIndex === 0 && (
                <>
                  <p className="mb-2 text-[9px] uppercase tracking-[.24em] text-[#8B6148]">{dossierTitle}</p>
                  <h4 className="text-xl font-normal leading-tight text-[#2B2723]" style={{fontFamily:"Georgia, 'Times New Roman', serif"}}>{title || t('Chapter title', { fr: 'Titre du chapitre', en: 'Chapter title' })}</h4>
                  <div className="mt-2 text-xs text-[#8B6148]">✦</div>
                </>
              )}
            </div>
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              spellCheck
              onInput={handleInput}
              onKeyUp={rememberSelection}
              onMouseUp={rememberSelection}
              onBlur={rememberSelection}
              className="novel-composer-editable min-h-0 flex-1 overflow-y-auto px-[10%] pb-[8%] pt-3 outline-none"
              style={{fontFamily:"Georgia, 'Times New Roman', serif",fontSize:'14px',lineHeight:1.72,overflowWrap:'anywhere'}}
            />
            <div className="shrink-0 pb-[5%] text-center text-[9px] tabular-nums text-[#8B6148]">{activeIndex + 1}</div>
          </div>
          {overflow && (
            <div className="mt-2 flex items-start gap-2 border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>{t('This text exceeds the visible page. Place the cursor where it should continue and insert a page break.', { fr: 'Le texte dépasse la page visible. Place le curseur où il doit continuer et insère un saut de page.', en: 'This text exceeds the visible page. Place the cursor where it should continue and insert a page break.' })}</span>
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {toolbarButton(t('Bold', { fr: 'Gras', en: 'Bold' }), <Bold size={14}/>, () => { editorRef.current?.focus(); document.execCommand('bold'); handleInput(); })}
            {toolbarButton(t('Italic', { fr: 'Italique', en: 'Italic' }), <Italic size={14}/>, () => { editorRef.current?.focus(); document.execCommand('italic'); handleInput(); })}
            {toolbarButton(t('Page break here', { fr: 'Saut de page ici', en: 'Page break here' }), <Scissors size={14}/>, splitAtCursor)}
            {toolbarButton(t('New blank page', { fr: 'Nouvelle page vide', en: 'New blank page' }), <Plus size={14}/>, addPage)}
          </div>

          <div className="space-y-2 border border-white/10 bg-black/25 p-3">
            <p className="text-xs font-medium text-white">{t('Insert at the cursor', { fr: 'Insérer à la position du curseur', en: 'Insert at the cursor' })}</p>
            <div className="flex flex-wrap gap-2">
              <label onPointerDown={rememberSelection} className="inline-flex h-9 cursor-pointer items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60">
                <Upload size={14}/>{uploading === 'image' ? t('Uploading…',{fr:'Téléversement…',en:'Uploading…'}) : t('Upload image',{fr:'Téléverser une image',en:'Upload image'})}
                <input type="file" accept="image/*" className="hidden" disabled={!!uploading} onChange={event => { const file = event.target.files?.[0]; event.target.value=''; uploadToVault(file,'image'); }}/>
              </label>
              <button type="button" onPointerDown={rememberSelection} onClick={() => setVaultType('image')} className="inline-flex h-9 items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60"><FolderOpen size={14}/>{t('Vault images',{fr:'Images de la Voûte',en:'Vault images'})}</button>
              <label onPointerDown={rememberSelection} className="inline-flex h-9 cursor-pointer items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60">
                <Upload size={14}/>{uploading === 'video' ? t('Uploading…',{fr:'Téléversement…',en:'Uploading…'}) : t('Upload video',{fr:'Téléverser une vidéo',en:'Upload video'})}
                <input type="file" accept="video/*" className="hidden" disabled={!!uploading} onChange={event => { const file = event.target.files?.[0]; event.target.value=''; uploadToVault(file,'video'); }}/>
              </label>
              <button type="button" onPointerDown={rememberSelection} onClick={() => setVaultType('video')} className="inline-flex h-9 items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60"><FolderOpen size={14}/>{t('Vault videos',{fr:'Vidéos de la Voûte',en:'Vault videos'})}</button>
            </div>
          </div>

          <div className="space-y-2 border border-white/10 bg-black/25 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-white">{t('Narration for this page', { fr: 'Narration de cette page', en: 'Narration for this page' })}</p>
              {activeAudio && <button type="button" onClick={() => setActiveAudio('')} className="text-[11px] text-red-300 hover:text-red-200">{t('Remove', { fr: 'Retirer', en: 'Remove' })}</button>}
            </div>
            {activeAudio ? <audio src={activeAudio} controls preload="metadata" className="w-full"/> : <p className="text-[11px] text-white/40">{t('No narration attached to this page yet.', { fr: 'Aucune narration associée à cette page.', en: 'No narration attached to this page yet.' })}</p>}
            <div className="flex flex-wrap gap-2">
              <label onPointerDown={rememberSelection} className="inline-flex h-9 cursor-pointer items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60">
                <Upload size={14}/>{uploading === 'audio' ? t('Uploading…',{fr:'Téléversement…',en:'Uploading…'}) : t('Upload narration',{fr:'Téléverser la narration',en:'Upload narration'})}
                <input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg" className="hidden" disabled={!!uploading} onChange={event => { const file = event.target.files?.[0]; event.target.value=''; uploadToVault(file,'audio'); }}/>
              </label>
              <button type="button" onClick={() => setVaultType('audio')} className="inline-flex h-9 items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60"><FolderOpen size={14}/>{t('Vault audio',{fr:'Audio de la Voûte',en:'Vault audio'})}</button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3">
            <button type="button" onClick={deleteCurrentPage} disabled={pages.length === 1} className="flex h-8 items-center gap-1 border border-red-500/25 px-2 text-xs text-red-300 disabled:opacity-30"><Trash2 size={13}/>{t('Delete page',{fr:'Supprimer la page',en:'Delete page'})}</button>
          </div>

          <div className="text-[10px] text-white/35">
            {t('Stored in this chapter', { fr: 'Enregistré dans ce chapitre', en: 'Stored in this chapter' })} · {serializedLength.toLocaleString()} / 20,000
          </div>
        </div>
      </div>

      {vaultType && (
        <VaultDrawer
          open={!!vaultType}
          onClose={() => setVaultType(null)}
          onSelect={selectVaultAsset}
          mediaType={vaultType}
          title={t('Choose from Vault', { fr: 'Choisir dans la Voûte', en: 'Choose from Vault' })}
          selectLabel={t('Insert', { fr: 'Insérer', en: 'Insert' })}
        />
      )}
    </section>
  );
}
