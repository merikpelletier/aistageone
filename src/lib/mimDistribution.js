// Keep free publications outside the Studio's root installation scope.
export const readerOrigin = 'https://www.sckript.com';

export function isPublicMim(book) {
  return book?.access_level === 'public' && book.access_model === 'free'
    && book.content_rating !== '18+' && !book.commercial_access_required
    && !book.adult_age_gate_required && !book.adult_warning_page_required;
}

export function mimUrl(id, book, origin) {
  const independent = isPublicMim(book);
  const url = new URL('/mobile/' + encodeURIComponent(id), independent ? readerOrigin : origin);
  if (independent && /^fr(?:-|$)/i.test(book.default_language || book.original_language || ''))
    url.searchParams.set('lang', 'fr');
  return url.href;
}
