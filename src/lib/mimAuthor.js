// Only display preferences live in the dossier. Identity comes from its owner.
export const authorDefaults = {
  enabled: false, bio: true, posters: [], message: false, salon: false, group: false,
  gallery: true, support: true, follow: true, links: true, publicationLinks: [],
};

export function authorOptions(raw) {
  const options = { ...authorDefaults };
  for (const key of Object.keys(options)) {
    if (typeof options[key] === 'boolean' && typeof raw?.[key] === 'boolean') options[key] = raw[key];
  }
  if (raw?.group === undefined && raw?.salon === true) options.group = true;
  // Legacy "works" never opts the author into displaying a catalogue.
  const selected = new Set();
  options.posters = (Array.isArray(raw?.posters) ? raw.posters : []).flatMap(item=>{
    const id = item?.id;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) || selected.has(id)) return [];
    selected.add(id);
    return [{id, image:webUrl(item.image)}];
  });
  options.publicationLinks = Array.isArray(raw?.publicationLinks)
    ? raw.publicationLinks.map(item => ({ label: String(item?.label || ''), url: String(item?.url || '') })) : [];
  return options;
}

export function webUrl(input) {
  if (typeof input !== 'string' || !input.trim()) return '';
  try {
    const url = new URL(input.trim());
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

// Profile links may predate the MIM editor and omit the protocol.
function profileUrl(input) {
  if (typeof input !== 'string') return '';
  const text = input.trim();
  if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]|$)/i.test(text)) return webUrl('https://'+text);
  return webUrl(text);
}

export function publicLinks(items) {
  if (!Array.isArray(items)) return [];
  return items.flatMap(item => {
    const url = profileUrl(typeof item === 'string' ? item : item?.url);
    return url ? [{ url, label: String(item.label || '').trim() || new URL(url).hostname }] : [];
  });
}

export function withoutAuthor(value) {
  if (!value || !Object.hasOwn(value, 'mimAuthor')) return value;
  const rest = { ...value };
  delete rest.mimAuthor;
  return Object.keys(rest).length ? rest : null;
}

export function withAuthor(value, raw) {
  const options = authorOptions(raw);
  const theme = withoutAuthor(value);
  if (!options.enabled) return theme;
  const entries = options.publicationLinks.filter(item => item.label.trim() || item.url.trim());
  options.publicationLinks = publicLinks(entries);
  if (options.publicationLinks.length !== entries.length) throw Error('INVALID_LINK');
  return { ...theme, mimAuthor: options };
}
