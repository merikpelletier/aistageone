export const NOVEL_BOOK_FORMAT = Object.freeze({
  widthInches: 6,
  heightInches: 9,
  aspectRatio: 2 / 3,
});

const PAGE_ATTRIBUTE = 'data-novel-book-page';
const AUDIO_ATTRIBUTE = 'data-novel-audio-url';
const MANUAL_BREAK_ATTRIBUTE = 'data-novel-manual-break';
const AUDIO_MARKER_ATTRIBUTE = 'data-novel-page-audio';
const BLOCK_TAGS = new Set(['P', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'UL', 'OL', 'FIGURE', 'IMG', 'VIDEO', 'HR', 'DIV']);

export function escapeNovelHtml(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function safeMediaUrl(value = '') {
  const url = String(value || '').trim();
  return /^https?:\/\//i.test(url) ? url : '';
}

export function sanitizeNovelHtml(html = '') {
  if (typeof DOMParser === 'undefined') return String(html || '');
  const document = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const forbidden = document.body.querySelectorAll('script,style,iframe,object,embed,form,input,button,textarea,select,link,meta');
  forbidden.forEach(node => node.remove());

  document.body.querySelectorAll('*').forEach(element => {
    Array.from(element.attributes).forEach(attribute => {
      const name = attribute.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc' || name === 'contenteditable' || name === 'style') {
        element.removeAttribute(attribute.name);
        return;
      }
      if (name === 'src' || name === 'href' || name === 'poster') {
        if (!safeMediaUrl(attribute.value)) element.removeAttribute(attribute.name);
        return;
      }
      if (
        name === 'class' || name === 'alt' || name === 'title' ||
        name === 'controls' || name === 'muted' || name === 'playsinline' ||
        name === 'loading' || name === 'decoding' || name === 'width' || name === 'height' ||
        name.startsWith('data-novel-')
      ) return;
      element.removeAttribute(attribute.name);
    });
  });

  return document.body.innerHTML;
}

function textLength(html = '') {
  if (typeof DOMParser === 'undefined') return String(html).replace(/<[^>]*>/g, '').length;
  const document = new DOMParser().parseFromString(String(html), 'text/html');
  return (document.body.textContent || '').trim().length;
}

function splitLongParagraph(html, limit) {
  if (textLength(html) <= limit || typeof DOMParser === 'undefined') return [html];
  const document = new DOMParser().parseFromString(String(html), 'text/html');
  const element = document.body.firstElementChild;
  if (!element || !['P', 'DIV'].includes(element.tagName)) return [html];

  const text = (element.textContent || '').trim();
  const words = text.split(/\s+/);
  const chunks = [];
  let current = '';
  words.forEach(word => {
    const candidate = current ? current + ' ' + word : word;
    if (candidate.length > limit && current) {
      chunks.push(current);
      current = word;
    } else current = candidate;
  });
  if (current) chunks.push(current);
  return chunks.map(chunk => `<p>${escapeNovelHtml(chunk)}</p>`);
}

function collectLegacyBlocks(node, blocks) {
  if (node.nodeType === 3) {
    const text = node.textContent || '';
    if (text.trim()) {
      text.split(/\n\s*\n/).map(part => part.trim()).filter(Boolean)
        .forEach(part => blocks.push(`<p>${escapeNovelHtml(part).replace(/\n/g, '<br />')}</p>`));
    }
    return;
  }
  if (node.nodeType !== 1) return;

  if (node.tagName === 'DIV' && node.children.length > 0 && Array.from(node.children).every(child => BLOCK_TAGS.has(child.tagName))) {
    Array.from(node.childNodes).forEach(child => collectLegacyBlocks(child, blocks));
    return;
  }
  blocks.push(node.outerHTML);
}

function paginateLegacyBlocks(blocks) {
  const pages = [];
  let current = [];
  let used = 0;

  blocks.forEach(block => {
    const pieces = splitLongParagraph(block, 980);
    pieces.forEach(piece => {
      const limit = pages.length === 0 ? 760 : 980;
      const length = Math.max(1, textLength(piece));
      if (current.length && used + length > limit) {
        pages.push(current.join(''));
        current = [];
        used = 0;
      }
      current.push(piece);
      used += length;
    });
  });

  if (current.length) pages.push(current.join(''));
  return pages.length ? pages : ['<p><br /></p>'];
}

export function hasNovelBookPages(content = '') {
  return String(content || '').includes(PAGE_ATTRIBUTE);
}

export function parseNovelBookContent(content = '') {
  const source = String(content || '').trim();
  if (!source) return [{ html: '<p><br /></p>', audioUrl: '' }];
  if (typeof DOMParser === 'undefined') return [{ html: source, audioUrl: '' }];

  const document = new DOMParser().parseFromString(source, 'text/html');
  const storedPages = Array.from(document.body.children).filter(element =>
    element.hasAttribute(PAGE_ATTRIBUTE) ||
    (element.tagName === 'SECTION' && (
      element.hasAttribute(AUDIO_ATTRIBUTE) ||
      element.querySelector(`audio[${AUDIO_MARKER_ATTRIBUTE}="true"]`)
    ))
  );

  if (storedPages.length) {
    return storedPages.map(element => {
      const audioMarker = element.querySelector(`audio[${AUDIO_MARKER_ATTRIBUTE}="true"]`);
      const audioUrl = safeMediaUrl(element.getAttribute(AUDIO_ATTRIBUTE) || audioMarker?.getAttribute('src') || '');
      audioMarker?.remove();
      return {
        html: sanitizeNovelHtml(element.innerHTML || '<p><br /></p>'),
        audioUrl,
        manualBreakBefore: element.getAttribute(MANUAL_BREAK_ATTRIBUTE) === 'true',
      };
    });
  }

  const blocks = [];
  Array.from(document.body.childNodes).forEach(node => collectLegacyBlocks(node, blocks));
  const htmlPages = paginateLegacyBlocks(blocks);
  return htmlPages.map(html => ({ html: sanitizeNovelHtml(html), audioUrl: '' }));
}

// The cover belongs to the chapter, outside its numbered pages and narration queue.
export function readNovelCover(content = '') {
  if (!content?.includes('data-novel-cover') || typeof DOMParser === 'undefined') return '';
  const doc = new DOMParser().parseFromString(content, 'text/html');
  return safeMediaUrl(doc.body.firstElementChild?.getAttribute('data-novel-cover'));
}

export function serializeNovelBookContent(pages = [], cover = '') {
  const url = safeMediaUrl(cover);
  return (pages.length ? pages : [{ html: '<p><br /></p>', audioUrl: '' }]).map((page, index) => {
    const coverAttribute = index === 0 && url ? ` data-novel-cover="${escapeNovelHtml(url)}"` : '';
    const audioUrl = safeMediaUrl(page?.audioUrl || '');
    const audioAttribute = audioUrl ? ` ${AUDIO_ATTRIBUTE}="${escapeNovelHtml(audioUrl)}"` : '';
    const manualBreakAttribute = page?.manualBreakBefore ? ` ${MANUAL_BREAK_ATTRIBUTE}="true"` : '';
    const audioMarker = audioUrl ? `<audio ${AUDIO_MARKER_ATTRIBUTE}="true" class="novel-page-audio-marker" src="${escapeNovelHtml(audioUrl)}"></audio>` : '';
    const html = sanitizeNovelHtml(page?.html || '<p><br /></p>');
    return `<section ${PAGE_ATTRIBUTE}="true"${audioAttribute}${manualBreakAttribute}${coverAttribute}>${audioMarker}${html}</section>`;
  }).join('');
}

// Change a single narration without modifying page text, order, breaks, or other audio links.
export function setNovelPageNarration(pages, index, audioUrl) {
  if (!Number.isInteger(index) || index < 0 || index >= pages.length) return pages;
  return pages.map((page, pageIndex) => pageIndex === index ? { ...page, audioUrl } : page);
}

export function usesNovelReader(dossier) {
  return [dossier?.category, dossier?.class].some(value => /^(novels?|nouvelles?)$/i.test(String(value || '').trim()));
}
