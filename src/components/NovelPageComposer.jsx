import React, { useEffect, useRef, useState } from 'react';
import TextToSpeech from '@/components/studio/TextToSpeech';
import { Bold, Italic, Minus, FolderOpen, Upload, Plus, Trash2, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import CloudflareStreamVideo, { isCloudflareStreamUrl } from '@/components/CloudflareStreamVideo';
import VaultDrawer from '@/components/VaultDrawer';
import { toast } from 'sonner';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { escapeNovelHtml, readNovelCover, parseNovelBookContent, serializeNovelBookContent, setNovelPageNarration } from '@/lib/novelBookContent';

const EMPTY_PAGE = { html: '<p><br /></p>', audioUrl: '' };

export default function NovelPageComposer({ value = '', title = '', dossierTitle = '', dossierId = '', chapterId = '', userEmail = '', dossierVideos = [], pageOffset = 0, totalBookPages = 0, initialPageIndex = 0, canNavigatePreviousChapter = false, canNavigateNextChapter = false, onNavigateAcrossChapters, onChange }) {
  const t = useStudioTranslation();
  const [pages, setPages] = useState(() => {
    const initial = parseNovelBookContent(value);
    return initial.length ? initial : [{ ...EMPTY_PAGE }];
  });
  const [activeIndex, setActiveIndex] = useState(() => Math.min(Math.max(0, Number(initialPageIndex) || 0), Math.max(0, parseNovelBookContent(value).length - 1)));
  const [cover, setCover] = useState(() => readNovelCover(value));
  const coverRef = useRef(cover);
  const [showCover, setShowCover] = useState(false);
  const [vaultType, setVaultType] = useState(null);
  const [showTts, setShowTts] = useState(false);
  const [uploading, setUploading] = useState('');
  const editorRef = useRef(null);
  const ttsPanelRef = useRef(null);
  const pageFrameRef = useRef(null);
  const pageHeaderRef = useRef(null);
  const savedRangeRef = useRef(null);
  const insertingDividerRef = useRef(false);
  const reflowTimerRef = useRef(null);
  const reflowFrameRef = useRef(null);
  const pagesRef = useRef(pages);
  const activeIndexRef = useRef(activeIndex);
  const editorIndexRef = useRef(null);
  const mountedRef = useRef(true);
  const narrationOperationRef = useRef(false);
  const focusNextPageRef = useRef(false);
  const narrationBusy = showTts || vaultType === 'audio' || uploading === 'audio';

  const cancelPendingReflow = () => {
    window.clearTimeout(reflowTimerRef.current);
    window.cancelAnimationFrame(reflowFrameRef.current);
    reflowTimerRef.current = null;
    reflowFrameRef.current = null;
  };

  const changeActiveIndex = (index) => {
    cancelPendingReflow();
    activeIndexRef.current = index;
    setActiveIndex(index);
  };

  const activePage = pages[activeIndex] || EMPTY_PAGE;
  const activeAudio = activePage.audioUrl || '';
  const narrationText = (() => {
    if (typeof DOMParser === 'undefined') return String(activePage.html || '').replace(/<[^>]*>/g, ' ').replace(/\\s+/g, ' ').trim();
    const parsed = new DOMParser().parseFromString(activePage.html || '', 'text/html');
    return parsed.body.textContent?.replace(/\\s+/g, ' ').trim() || '';
  })();
  const ttsDraftKey = `studio-tts-draft:${dossierId || 'novel'}:${chapterId || 'chapter'}:${activeIndex}`;
  const serializedLength = serializeNovelBookContent(pages, cover).length;
  const displayedPageNumber = Math.max(0, Number(pageOffset) || 0) + activeIndex + 1;
  const displayedBookPageTotal = Math.max(displayedPageNumber, Number(totalBookPages) || 0, pages.length);

  const publishPages = (nextPages) => {
    if (!mountedRef.current) return;
    pagesRef.current = nextPages;
    setPages(nextPages);
    onChange?.(serializeNovelBookContent(nextPages, coverRef.current));
  };

  const captureCurrentPage = (sourcePages = pagesRef.current) => {
    const index = activeIndexRef.current;
    const html = editorRef.current?.innerHTML;
    if (editorIndexRef.current !== index || typeof html !== 'string') return sourcePages;
    return sourcePages.map((item, itemIndex) => itemIndex === index ? { ...item, html: html || '<p><br /></p>' } : item);
  };

  const changeCover = (url) => {
    if (!mountedRef.current) return;
    if (url && !/^https?:\/\//i.test(url)) {
      toast.error(t('Invalid video URL', { fr: 'Adresse vidéo invalide', en: 'Invalid video URL' }));
      return;
    }
    coverRef.current = url;
    setCover(url);
    publishPages(captureCurrentPage());
  };

  const getCaretTextOffset = (editor) => {
    const selection = window.getSelection();
    if (!editor || !selection?.rangeCount || !editor.contains(selection.anchorNode)) return null;
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.setEnd(selection.anchorNode, selection.anchorOffset);
    return range.toString().length;
  };

  const restoreCaretTextOffset = (editor, offset) => {
    if (!editor || offset === null || offset === undefined) return;
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let remaining = Math.max(0, offset);
    let node = walker.nextNode();
    let target = null;
    let targetOffset = 0;
    while (node) {
      const length = node.textContent?.length || 0;
      if (remaining <= length) {
        target = node;
        targetOffset = remaining;
        break;
      }
      remaining -= length;
      node = walker.nextNode();
    }
    if (!target) {
      const last = editor.lastChild;
      if (last?.nodeType === Node.TEXT_NODE) {
        target = last;
        targetOffset = last.textContent.length;
      } else {
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        return;
      }
    }
    const range = document.createRange();
    range.setStart(target, Math.min(targetOffset, target.textContent.length));
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  const blockHtml = (node) => {
    if (node.nodeType === Node.ELEMENT_NODE) return node.outerHTML;
    if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
      return `<p>${escapeNovelHtml(node.textContent)}</p>`;
    }
    return '';
  };

  const splitBlockAtWords = (node, fits) => {
    const root = node.nodeType === Node.ELEMENT_NODE ? node.cloneNode(true) : document.createElement('p');
    if (node.nodeType === Node.TEXT_NODE) root.textContent = node.textContent;
    if (root.querySelector?.('img,video,audio,figure,svg')) return [root.outerHTML];

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const words = [];
    let textNode = walker.nextNode();
    while (textNode) {
      const expression = /\S+/g;
      let match;
      while ((match = expression.exec(textNode.textContent || ''))) {
        words.push({ node: textNode, start: match.index, end: match.index + match[0].length });
      }
      textNode = walker.nextNode();
    }
    if (words.length < 2) return [root.outerHTML];

    const chunks = [];
    let startIndex = 0;
    while (startIndex < words.length) {
      let bestEnd = startIndex;
      let bestHtml = '';
      for (let endIndex = startIndex; endIndex < words.length; endIndex++) {
        const range = document.createRange();
        range.setStart(words[startIndex].node, words[startIndex].start);
        range.setEnd(words[endIndex].node, words[endIndex].end);
        const wrapper = root.cloneNode(false);
        wrapper.appendChild(range.cloneContents());
        const candidate = wrapper.outerHTML;
        if (!fits(candidate)) break;
        bestEnd = endIndex;
        bestHtml = candidate;
      }
      if (!bestHtml) {
        const range = document.createRange();
        range.setStart(words[startIndex].node, words[startIndex].start);
        range.setEnd(words[startIndex].node, words[startIndex].end);
        const wrapper = root.cloneNode(false);
        wrapper.appendChild(range.cloneContents());
        bestHtml = wrapper.outerHTML;
        bestEnd = startIndex;
      }
      chunks.push(bestHtml);
      startIndex = bestEnd + 1;
    }
    return chunks;
  };

  const autoPaginateCurrentPage = (sourcePages = pagesRef.current) => {
    if (!mountedRef.current || narrationOperationRef.current || activeIndexRef.current !== activeIndex || editorIndexRef.current !== activeIndex) return 0;
    const editor = editorRef.current;
    const frame = pageFrameRef.current;
    if (!editor || !frame || !editor.clientHeight || !editor.clientWidth) return 0;
    const nextBoundaryIndex = sourcePages.findIndex((item, index) => index > activeIndex && item.manualBreakBefore);
    const tailEnd = nextBoundaryIndex < 0 ? sourcePages.length : nextBoundaryIndex;
    const tail = sourcePages.slice(activeIndex, tailEnd);
    if (editor.scrollHeight <= editor.clientHeight + 2 && tail.length <= 1) return 0;

    const caretOffset = getCaretTextOffset(editor);
    const style = window.getComputedStyle(editor);
    const firstCapacity = editor.clientHeight;
    const laterCapacity = firstCapacity + (activeIndex === 0 ? (pageHeaderRef.current?.getBoundingClientRect().height || 0) : 0);
    const measure = document.createElement('div');
    measure.className = 'novel-composer-editable';
    measure.style.cssText = [
      'position:fixed','left:-100000px','top:0','visibility:hidden','pointer-events:none',
      'box-sizing:border-box',`width:${editor.clientWidth}px`,
      `font-family:${style.fontFamily}`,`font-size:${style.fontSize}`,
      `font-weight:${style.fontWeight}`,`line-height:${style.lineHeight}`,
      `letter-spacing:${style.letterSpacing}`,`overflow-wrap:${style.overflowWrap}`,
      `padding:${style.padding}`,'margin:0','overflow:hidden'
    ].join(';');
    document.body.appendChild(measure);


    const audioByPage = tail.map(item => item.audioUrl || '');
    const parsed = new DOMParser().parseFromString(editor.innerHTML || '<p><br /></p>', 'text/html');
    // Reflow all remaining chapter content, allowing both overflow and pull-up.
    tail.slice(1).forEach(sourcePage => {
      const continuation = new DOMParser().parseFromString(sourcePage.html || '', 'text/html');
      Array.from(continuation.body.childNodes).forEach(node => parsed.body.appendChild(node.cloneNode(true)));
    });
    const blocks = Array.from(parsed.body.childNodes).filter(node =>
      node.nodeType === Node.ELEMENT_NODE || (node.nodeType === Node.TEXT_NODE && node.textContent.trim())
    );
    const output = [];
    let current = [];

    const capacityFor = pageIndex => pageIndex === 0 ? firstCapacity : laterCapacity;
    const fits = (html, pageIndex = output.length) => {
      const capacity = capacityFor(pageIndex);
      measure.style.height = `${capacity}px`;
      measure.innerHTML = html || '<p><br /></p>';
      return measure.scrollHeight <= measure.clientHeight + 1;
    };
    const flush = () => {
      if (!current.length) return;
      output.push({ html: current.join(''), audioUrl: audioByPage[output.length] || '' });
      current = [];
    };

    blocks.forEach(node => {
      const html = blockHtml(node);
      if (!html) return;
      const combined = [...current, html].join('');
      if (fits(combined)) {
        current.push(html);
        return;
      }
      if (current.length) flush();
      if (fits(html)) {
        current.push(html);
        return;
      }
      const pieces = splitBlockAtWords(node, candidate => fits([...current, candidate].join('')));
      pieces.forEach(piece => {
        if (current.length && !fits([...current, piece].join(''))) flush();
        current.push(piece);
        if (!fits(current.join(''))) flush();
      });
    });
    flush();
    measure.remove();

    while (output.length < tail.length) {
      output.push({ html: '<p><br /></p>', audioUrl: audioByPage[output.length] || '' });
    }
    if (!output.length) output.push({ ...EMPTY_PAGE, audioUrl: audioByPage[0] || '' });
    if (sourcePages[activeIndex]?.manualBreakBefore && output[0]) {
      output[0] = { ...output[0], manualBreakBefore: true };
    }

    const nextPages = [...sourcePages.slice(0, activeIndex), ...output, ...sourcePages.slice(activeIndex + tail.length)];
    const insertedCount = Math.max(0, output.length - tail.length);
    const currentHtml = output[0]?.html || '<p><br /></p>';
    const changed = JSON.stringify(nextPages) !== JSON.stringify(sourcePages);

    if (changed) publishPages(nextPages);
    if (editor.innerHTML !== currentHtml) {
      editor.innerHTML = currentHtml;
      if (caretOffset !== null) restoreCaretTextOffset(editor, Math.min(caretOffset, editor.textContent.length));
    }

    if (caretOffset !== null && caretOffset > currentHtml.replace(/<[^>]*>/g, '').length && output.length > 1) {
      focusNextPageRef.current = true;
      changeActiveIndex(activeIndex + 1);
    }
    return insertedCount;
  };

  useEffect(() => {
    if (!editorRef.current) return;
    editorRef.current.innerHTML = pagesRef.current[activeIndex]?.html || '<p><br /></p>';
    editorIndexRef.current = activeIndex;
    editorRef.current.scrollTop = 0;
    savedRangeRef.current = null;
    if (focusNextPageRef.current) {
      focusNextPageRef.current = false;
      requestAnimationFrame(() => {
        editorRef.current?.focus();
        const range = document.createRange();
        range.selectNodeContents(editorRef.current);
        range.collapse(true);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      });
    }
    reflowFrameRef.current = requestAnimationFrame(() => {
      reflowFrameRef.current = null;
      if (activeIndexRef.current === activeIndex && editorRef.current?.scrollHeight > editorRef.current?.clientHeight + 2) autoPaginateCurrentPage(pagesRef.current);
    });
    return cancelPendingReflow;
  }, [activeIndex]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; cancelPendingReflow(); };
  }, []);

  const handleInput = () => {
    if (insertingDividerRef.current) return;
    const nextPages = captureCurrentPage();
    publishPages(nextPages);
    cancelPendingReflow();
    reflowTimerRef.current = window.setTimeout(() => {
      reflowTimerRef.current = null;
      if (activeIndexRef.current !== activeIndex) return;
      autoPaginateCurrentPage(captureCurrentPage());
    }, 250);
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

  const insertSectionLine = () => {
    const editor = editorRef.current;
    const range = restoreSelection();
    if (!range) return;

    // Replace a blank line or an old scene marker without deleting selected prose.
    const node = range.startContainer;
    const block = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest('p, div');
    if (block?.parentElement === editor && /^(?:\*{3})?$/.test(block.textContent.trim())
      && !block.querySelector('img, video, audio, hr')) {
      range.selectNode(block);
    } else {
      range.collapse(true);
    }
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);

    // Classes survive the book sanitizer. A single line box keeps the same
    // height as the paragraph it replaces, including in the mobile reader.
    const line = '<hr data-novel-divider="true" class="mx-auto w-[30%] h-[1lh] border-0 bg-[linear-gradient(currentColor,currentColor)] bg-center bg-no-repeat bg-[length:100%_1px] opacity-40">';
    // Native editing keeps undo available. Publish only the validated page.
    insertingDividerRef.current = true;
    try {
      if (!document.execCommand('insertHTML', false, line)) return;
      if (editor.scrollHeight > editor.clientHeight + 2) {
        document.execCommand('undo');
        toast.error(t('Not enough room for a divider', {
          fr: 'Espace insuffisant. Place le curseur sur une ligne vide pour la remplacer.',
          en: 'Not enough room. Place the cursor on an empty line to replace it.',
        }));
        rememberSelection();
        return;
      }
      cancelPendingReflow();
    } finally {
      insertingDividerRef.current = false;
    }
    rememberSelection();
    publishPages(captureCurrentPage());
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

  // Audio operations must never serialize an old chapter snapshot or reflow its text.
  const setActiveAudio = (url, targetIndex = activeIndex) => {
    if (!mountedRef.current || !pagesRef.current[targetIndex]) return false;
    if (targetIndex === activeIndexRef.current) cancelPendingReflow();
    publishPages(setNovelPageNarration(pagesRef.current, targetIndex, url));
    return true;
  };

  const beginNarrationOperation = () => {
    if (narrationOperationRef.current) return false;
    cancelPendingReflow();
    narrationOperationRef.current = true;
    return true;
  };

  const openTts = () => {
    if (uploading || vaultType) return;
    // Opening or focusing TTS must not depend on an old operation flag.
    cancelPendingReflow();
    narrationOperationRef.current = true;
    setShowTts(true);
    requestAnimationFrame(() => ttsPanelRef.current?.scrollIntoView({ block: 'start' }));
  };

  const endNarrationOperation = () => { narrationOperationRef.current = false; };
  const closeTts = () => { endNarrationOperation(); setShowTts(false); };
  const closeVault = () => { if (vaultType === 'audio') endNarrationOperation(); setVaultType(null); };

  const selectVaultAsset = (url, asset) => {
    if (!url || !vaultType) return;
    if (vaultType === 'cover') {
      changeCover(url);
    } else if (vaultType === 'audio') {
      if (setActiveAudio(url, activeIndex)) toast.success(t('Narration added to this page', { fr: 'Narration ajoutée à cette page', en: 'Narration added to this page' }));
    } else {
      const mediaType = vaultType;
      const name = escapeNovelHtml(asset?.name || '');
      const block = mediaType === 'video'
        ? `<figure data-novel-media="video"><video src="${escapeNovelHtml(url)}" controls playsinline></video></figure><p><br /></p>`
        : `<figure data-novel-media="image"><img src="${escapeNovelHtml(url)}" alt="${name}" /></figure><p><br /></p>`;
      insertHtmlAtCursor(block);
      toast.success(t('Media inserted at cursor', { fr: 'Média inséré à la position du curseur', en: 'Media inserted at cursor' }));
    }
    closeVault();
  };

  const uploadToVault = async (file, mediaType) => {
    if (!file || uploading) return;
    if (mediaType === 'audio' && !beginNarrationOperation()) return;
    const targetIndex = activeIndexRef.current;
    setUploading(mediaType);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      const user = await base44.auth.me();
      if (!user?.email) throw new Error(t('Sign in to add media to your Vault.', { fr: 'Connecte-toi pour ajouter un média à ta Voûte.', en: 'Sign in to add media to your Vault.' }));
      await base44.entities.VaultAsset.create({
        user_email: user.email,
        url: file_url,
        name: file.name.replace(/\\.[^.]+$/, ''),
        media_type: mediaType === 'cover' ? 'video' : mediaType,
        asset_category: 'reference',
        source_dossier_id: dossierId || '',
      });

      if (mediaType === 'cover') {
        changeCover(file_url);
      } else if (mediaType === 'audio') {
        setActiveAudio(file_url, targetIndex);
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
      if (mediaType === 'audio') endNarrationOperation();
      setUploading('');
    }
  };

  const handlePageChange = (index) => {
    if (index < 0 || index >= pagesRef.current.length || index === activeIndexRef.current) return;
    const nextPages = captureCurrentPage();
    publishPages(nextPages);
    if (vaultType) closeVault();
    changeActiveIndex(index);
  };

  const addPage = () => {
    if (narrationOperationRef.current) return;
    const nextPages = captureCurrentPage();
    const nextIndex = activeIndex + 1;
    if (nextPages[nextIndex]) {
      nextPages[nextIndex] = { ...nextPages[nextIndex], manualBreakBefore: true };
    }
    nextPages.splice(nextIndex, 0, { ...EMPTY_PAGE, manualBreakBefore: true });
    publishPages(nextPages);
    changeActiveIndex(nextIndex);
  };

  const deleteCurrentPage = () => {
    if (narrationOperationRef.current) return;
    const current = captureCurrentPage()[activeIndex] || EMPTY_PAGE;
    const document = new DOMParser().parseFromString(current.html || '', 'text/html');
    const hasVisibleContent = Boolean(
      document.body.textContent?.trim() ||
      document.body.querySelector('img,video,audio,figure,svg,hr')
    );
    if ((hasVisibleContent || current.audioUrl) && !window.confirm(t('This page contains content. Delete it anyway?', {
      fr: 'Cette page contient du contenu. Veux-tu vraiment la supprimer ?',
      en: 'This page contains content. Delete it anyway?'
    }))) return;

    if (pages.length === 1) {
      publishPages([{ ...EMPTY_PAGE }]);
      changeActiveIndex(0);
      return;
    }
    const nextPages = captureCurrentPage().filter((_, index) => index !== activeIndex);
    const nextIndex = Math.min(activeIndex, nextPages.length - 1);
    publishPages(nextPages);
    changeActiveIndex(nextIndex);
    toast.success(t('Page removed', { fr: 'Page supprimée', en: 'Page removed' }));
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
        <button type="button" aria-expanded={showCover} onClick={() => setShowCover(open => !open)}
          className="inline-flex items-center gap-2 border border-teal-500/40 px-3 py-2 text-xs text-teal-200">
          {cover ? <FolderOpen size={15}/> : <Plus size={15}/>}
          {t('Video cover', {fr:'Couverture vidéo',en:'Video cover'})}
        </button>
      </div>
      {showCover && (
        <fieldset disabled={!!uploading || narrationBusy} className="flex flex-wrap items-center gap-3 border border-white/15 bg-black/40 p-3 text-xs">
          <p className="w-full text-white/75">{t('Before the first page', {fr:'Avant la première page de ce texte, sans numéro. Enregistre la page pour conserver tes modifications.',en:'Before the first page of this text, unnumbered. Save the page to keep your changes.'})}</p>
          {cover && <div className="w-full">
            <CloudflareStreamVideo key={cover} src={cover} title={title} className="mx-auto h-60 w-full max-w-md bg-black object-contain" />
          </div>}
          {dossierVideos.length > 0 && <select value="" aria-label={t('Dossier videos',{fr:'Vidéos du dossier',en:'Dossier videos'})}
            className="max-w-full border border-white/20 bg-neutral-900 p-2" onChange={e => e.target.value && changeCover(e.target.value)}>
            <option value="">{t('Choose a dossier video',{fr:'Choisir une vidéo du dossier',en:'Choose a dossier video'})}</option>
            {dossierVideos.flatMap(item => [...new Set([item.media_url, item.media_url_landscape])].filter(url => url && (item.page_type === 'video' || isCloudflareStreamUrl(url) || /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(url))).map(url =>
              <option key={item.id + url} value={url}>{item.title || item.episode_title || url.split('/').pop()}{url === item.media_url_landscape && url !== item.media_url ? ' · '+t('Landscape',{fr:'Paysage',en:'Landscape'}) : ''}</option>))}
          </select>}
          <button type="button" onClick={() => setVaultType('cover')} className="border border-white/20 p-2">{t('Vault videos',{fr:'Vidéos de la Voûte',en:'Vault videos'})}</button>
          <label className="cursor-pointer border border-white/20 p-2">
            {uploading === 'cover' ? t('Uploading…',{fr:'Téléversement…',en:'Uploading…'}) : t('Upload video',{fr:'Téléverser une vidéo',en:'Upload video'})}
            <input type="file" accept="video/*" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value=''; uploadToVault(file,'cover'); }} />
          </label>
          {cover && <button type="button" onClick={() => changeCover('')} className="p-2 text-red-300">{t('Remove cover',{fr:'Retirer la couverture',en:'Remove cover'})}</button>}
        </fieldset>
      )}

      <div className="sticky top-0 z-20 flex min-h-12 items-center justify-between gap-2 border border-teal-500/30 bg-neutral-950 px-2 py-1.5 shadow-lg">
        <button type="button" onClick={() => activeIndex > 0 ? handlePageChange(activeIndex - 1) : onNavigateAcrossChapters?.(-1)} disabled={activeIndex === 0 && !canNavigatePreviousChapter} className="flex h-8 shrink-0 items-center gap-1 border border-white/20 px-2 text-xs text-white disabled:opacity-30"><ChevronLeft size={15}/>{t('Previous', { fr: 'Précédente', en: 'Previous' })}</button>
        <span className="min-w-0 text-center text-xs font-semibold tabular-nums text-teal-300">{t('Page', { fr: 'Page', en: 'Page' })} {displayedPageNumber} / {displayedBookPageTotal}</span>
        <button type="button" onClick={() => activeIndex < pages.length - 1 ? handlePageChange(activeIndex + 1) : onNavigateAcrossChapters?.(1)} disabled={activeIndex >= pages.length - 1 && !canNavigateNextChapter} className="flex h-8 shrink-0 items-center gap-1 border border-white/20 px-2 text-xs text-white disabled:opacity-30">{t('Next', { fr: 'Suivante', en: 'Next' })}<ChevronRight size={15}/></button>
        <label className="flex shrink-0 items-center gap-1 text-[10px] text-white/55">
          {t('Go to', { fr: 'Aller à', en: 'Go to' })}
          <select
            aria-label={t('Select a page', { fr: 'Choisir une page', en: 'Select a page' })}
            value={activeIndex}
            onChange={event => handlePageChange(Number(event.target.value))}
            className="h-8 max-w-[76px] border border-white/20 bg-neutral-900 px-1 text-xs text-white"
          >
            {pages.map((item, index) => <option key={index} value={index}>{(Number(pageOffset) || 0) + index + 1}</option>)}
          </select>
        </label>
        <button
          type="button"
          onClick={deleteCurrentPage}
          disabled={narrationBusy || pages.length === 1}
          title={t('Remove this page', { fr: 'Retirer cette page', en: 'Remove this page' })}
          aria-label={t('Remove this page', { fr: 'Retirer cette page', en: 'Remove this page' })}
          className="flex h-8 w-8 shrink-0 items-center justify-center border border-red-500/35 text-red-300 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-30"
        >
          <Trash2 size={15}/>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(260px,390px)_minmax(0,1fr)]">
        <div className="mx-auto w-full max-w-[390px]">
          <div ref={pageFrameRef} className="relative flex w-full flex-col overflow-hidden border border-[#b8a88f] shadow-2xl" style={{aspectRatio:'2 / 3',backgroundColor:'#F4EFE6',color:'#2B2723'}}>
            <div ref={pageHeaderRef} className={activeIndex === 0 ? "shrink-0 px-[9%] pt-[9%] text-center" : "hidden"}>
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
              contentEditable={!narrationBusy}
              suppressContentEditableWarning
              spellCheck
              onInput={handleInput}
              onKeyUp={rememberSelection}
              onMouseUp={rememberSelection}
              onBlur={rememberSelection}
              className="novel-composer-editable min-h-0 flex-1 overflow-hidden px-[10%] pb-[8%] pt-3 outline-none"
              style={{fontFamily:"Georgia, 'Times New Roman', serif",fontSize:'14px',lineHeight:1.72,overflowWrap:'anywhere'}}
            />
          </div>
          <p className="mt-2 text-[11px] text-teal-300/75">{t('Text automatically continues onto the following pages.', { fr: 'Le texte continue automatiquement sur les pages suivantes.', en: 'Text automatically continues onto the following pages.' })}</p>
        </div>

        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {toolbarButton(t('studio.novel.format.bold', { fr: 'Gras', en: 'Bold' }), <Bold size={14}/>, () => { editorRef.current?.focus(); document.execCommand('bold'); handleInput(); }, narrationBusy)}
            {toolbarButton(t('Italic', { fr: 'Italique', en: 'Italic' }), <Italic size={14}/>, () => { editorRef.current?.focus(); document.execCommand('italic'); handleInput(); }, narrationBusy)}
            {toolbarButton(t('Insert line', { fr: 'Insérer une ligne', en: 'Insert line' }), <Minus size={14}/>, insertSectionLine, narrationBusy)}
            {toolbarButton(t('New blank page', { fr: 'Nouvelle page vide', en: 'New blank page' }), <Plus size={14}/>, addPage, narrationBusy)}
          </div>

          <div className="space-y-2 border border-white/10 bg-black/25 p-3">
            <p className="text-xs font-medium text-white">{t('Insert at the cursor', { fr: 'Insérer à la position du curseur', en: 'Insert at the cursor' })}</p>
            <div className="flex flex-wrap gap-2">
              <label onPointerDown={rememberSelection} className="inline-flex h-9 cursor-pointer items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60">
                <Upload size={14}/>{uploading === 'image' ? t('Uploading…',{fr:'Téléversement…',en:'Uploading…'}) : t('Upload image',{fr:'Téléverser une image',en:'Upload image'})}
                <input type="file" accept="image/*" className="hidden" disabled={!!uploading || narrationBusy} onChange={event => { const file = event.target.files?.[0]; event.target.value=''; uploadToVault(file,'image'); }}/>
              </label>
              <button type="button" onPointerDown={rememberSelection} disabled={narrationBusy} onClick={() => setVaultType('image')} className="inline-flex h-9 items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60"><FolderOpen size={14}/>{t('Vault images',{fr:'Images de la Voûte',en:'Vault images'})}</button>
              <label onPointerDown={rememberSelection} className="inline-flex h-9 cursor-pointer items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60">
                <Upload size={14}/>{uploading === 'video' ? t('Uploading…',{fr:'Téléversement…',en:'Uploading…'}) : t('Upload video',{fr:'Téléverser une vidéo',en:'Upload video'})}
                <input type="file" accept="video/*" className="hidden" disabled={!!uploading || narrationBusy} onChange={event => { const file = event.target.files?.[0]; event.target.value=''; uploadToVault(file,'video'); }}/>
              </label>
              <button type="button" onPointerDown={rememberSelection} disabled={narrationBusy} onClick={() => setVaultType('video')} className="inline-flex h-9 items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60"><FolderOpen size={14}/>{t('Vault videos',{fr:'Vidéos de la Voûte',en:'Vault videos'})}</button>
            </div>
          </div>

          <div className="space-y-2 border border-white/10 bg-black/25 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-white">{t('Narration for this page', { fr: 'Narration de cette page', en: 'Narration for this page' })}</p>
              {activeAudio && <button type="button" disabled={narrationBusy} onClick={() => setActiveAudio('')} className="text-[11px] text-red-300 hover:text-red-200">{t('Remove', { fr: 'Retirer', en: 'Remove' })}</button>}
            </div>
            {activeAudio ? <audio key={`${chapterId}:${activeIndex}:${activeAudio}`} src={activeAudio} controls preload="metadata" className="w-full"/> : <p className="text-[11px] text-white/40">{t('No narration attached to this page yet.', { fr: 'Aucune narration associée à cette page.', en: 'No narration attached to this page yet.' })}</p>}
            <div className="flex flex-wrap gap-2">
              <label onPointerDown={rememberSelection} className="inline-flex h-9 cursor-pointer items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60">
                <Upload size={14}/>{uploading === 'audio' ? t('Uploading…',{fr:'Téléversement…',en:'Uploading…'}) : t('Upload narration',{fr:'Téléverser la narration',en:'Upload narration'})}
                <input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg" className="hidden" disabled={!!uploading || narrationBusy} onChange={event => { const file = event.target.files?.[0]; event.target.value=''; uploadToVault(file,'audio'); }}/>
              </label>
              <button type="button" disabled={narrationBusy || !!uploading} onClick={() => { if (beginNarrationOperation()) setVaultType('audio'); }} className="inline-flex h-9 items-center gap-1.5 border border-white/15 bg-neutral-900 px-2 text-xs hover:border-teal-400/60"><FolderOpen size={14}/>{t('Vault audio',{fr:'Audio de la Voûte',en:'Vault audio'})}</button>
              <button type="button" onClick={openTts} disabled={!narrationText || !!uploading || !!vaultType} className="inline-flex h-9 items-center gap-1.5 border border-teal-500/40 bg-teal-500/10 px-2 text-xs text-teal-200 hover:border-teal-300 disabled:opacity-40">{t('Create narration with TTS',{fr:'Créer la narration avec TTS',en:'Create narration with TTS'})}</button>
            </div>
          </div>

          <div className="text-[10px] text-white/35">
            {t('Chapter content', { fr: 'Contenu du chapitre', en: 'Chapter content' })} · {serializedLength.toLocaleString()}
          </div>
        </div>
      </div>

      {showTts && (
        <div ref={ttsPanelRef} className="mt-3 scroll-mt-16 border border-teal-500/30 bg-neutral-950 p-2">
          <div className="mb-2 flex items-center justify-between px-2">
            <p className="text-xs font-semibold text-teal-200">{t('Narration for this page', { fr: 'Narration de cette page', en: 'Narration for this page' })} · {displayedPageNumber}</p>
            <button type="button" onClick={closeTts} className="border border-white/15 px-2 py-1 text-xs text-white/70">{t('Back to chapter', { fr: 'Retour au chapitre', en: 'Back to chapter' })}</button>
          </div>
          <TextToSpeech
            key={ttsDraftKey}
            inline
            pageScopedDraft
            initialText={narrationText}
            initialLanguageCode="fr"
            draftKey={ttsDraftKey}
            user={userEmail ? { email: userEmail } : null}
            onComplete={(url) => { setActiveAudio(url, activeIndex); if (activeIndexRef.current === activeIndex) closeTts(); }}
            onClose={closeTts}
          />
        </div>
      )}

      {vaultType && (
        <VaultDrawer
          open={!!vaultType}
          onClose={closeVault}
          onSelect={selectVaultAsset}
          mediaType={vaultType === 'cover' ? 'video' : vaultType}
          title={t('Choose from Vault', { fr: 'Choisir dans la Voûte', en: 'Choose from Vault' })}
          selectLabel={t('Insert', { fr: 'Insérer', en: 'Insert' })}
        />
      )}
    </section>
  );
}
