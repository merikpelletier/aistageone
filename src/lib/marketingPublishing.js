export const brands = {aistage:'AISTAGE.ONE', leplateau:'LEPLATEAU.AI', sckript:'Sckript'};
export const networks = {facebook:'Facebook', instagram:'Instagram', youtube:'YouTube', linkedin:'LinkedIn'};
export const sectors = ['costumes','props','sets','locations','acting','makeup','photo','production','writing','art','music'];
export function publicationLanguage(row) {
  if (row.brand === 'sckript') return row.destination_path.split('/')[1];
  return row.brand === 'aistage' ? 'en' : 'fr';
}
export const mediaBrands = brand => brand === 'sckript' ? [brand] : [brand,'both'];
export function destination(row) {
  const path = row.destination_path;
  if (!/^\/(?!\/)[^?#\\]*$/.test(path)) return null;
  if (row.brand === 'sckript') {
    // Keep the stored route relative. Build the public fragment after query parameters.
    const [,lang,page,sector,...extra] = path.split('/');
    if (!['fr','en'].includes(lang) || page !== 'participate' || extra.length ||
        (sector !== undefined && !sectors.includes(sector))) return null;
    const url = new URL('https://sckript.com/');
    url.searchParams.set('lang',lang);
    url.hash = sector ? 'participate/'+sector : 'participate';
    return url;
  }
  const base = {aistage:'https://aistage.one',leplateau:'https://leplateau.ai'}[row.brand];
  const url = new URL(path,base);
  return url.origin === base ? url : null;
}
