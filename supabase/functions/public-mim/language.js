export const otherLanguage = language => language === 'fr' ? 'en' : 'fr';
export const text = value => typeof value === 'string' ? value : '';
export const fields = row => ({ title: text(row?.title), bio: text(row?.bio) });

export function publicProfile(profile, language) {
  const versions = profile?.profile_translations;
  if (!versions) return profile;
  const alternate = fields(versions[otherLanguage(versions.source)]);
  const primary = fields(profile);
  const [preferred, fallback] = language === versions.source ? [primary, alternate] : [alternate, primary];
  return {
    ...profile,
    title: preferred.title.trim() ? preferred.title : fallback.title,
    bio: preferred.bio.trim() ? preferred.bio : fallback.bio,
  };
}
