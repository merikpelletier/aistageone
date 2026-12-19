import { authorOptions, publicLinks } from '../../supabase/functions/public-mim/options.js';
export { authorOptions, publicLinks, authorDefaults, webUrl } from '../../supabase/functions/public-mim/options.js';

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
