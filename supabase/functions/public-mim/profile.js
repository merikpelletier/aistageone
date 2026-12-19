import { publicProfile } from './language.js';
import { publicLinks, webUrl } from './options.js';

export function readerProfile(row, options, language) {
  const profile = publicProfile(row, language === 'fr' ? 'fr' : 'en');
  return {
    name: profile.display_name || '', avatar: webUrl(profile.avatar_url),
    title: options.bio ? profile.title : undefined,
    images: options.gallery && Array.isArray(profile.images) ? profile.images.map(webUrl).filter(Boolean).slice(0,6) : [],
    bio: options.bio ? profile.bio : undefined,
    links: options.links ? publicLinks(profile.links) : [],
    publicationLinks: publicLinks(options.publicationLinks),
  };
}
