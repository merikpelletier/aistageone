import {lodgeMedia} from './scenoramaLodge.js';
import {musicOptions} from './mimMusic.js';
// Keep this list identical for the editor, the pre-publication check and the
// saved record. Profile, presentation and administrative fields are independent.
export function rightsContent(row) {
  const text = value => typeof value === 'string' ? value.trim() : '';
  const urls = musicOptions(row.appearance?.mimMusic).tracks.map(track=>track.url);
  const lodgeUrls = lodgeMedia(row.appearance?.scenoramaLodge);
  return {
    ...(lodgeUrls.length ? {lodgeUrls} : {}),
    ...(urls.length ? {musicUrls:urls} : {}),
    description: text(row.description),
    cover_image: text(row.cover_image),
    cover_image_landscape: text(row.cover_image_landscape),
    cover_video: text(row.cover_video),
    cover_video_landscape: text(row.cover_video_landscape),
    mobile_icon_192: text(row.mobile_icon_192),
    mobile_icon_512: text(row.mobile_icon_512),
    backgroundImage: text(row.appearance?.backgroundImage),
  };
}
