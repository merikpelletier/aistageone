import { supabase } from '@/api/base44Client';

export const normalizeLocale = value => {
  const normalized = String(value || '').trim().toLowerCase();
  if (['fr','french','français','francais','fr-ca','fr-fr'].includes(normalized)) return 'fr';
  if (['en','english','en-ca','en-us','en-gb'].includes(normalized)) return 'en';
  return normalized.split('-')[0] || 'en';
};

// Match the edition, independent of translated descriptions and subtitles.
export function dossiersForLanguage(rows, language) {
  return rows.filter(row => {
    const edition = String(row.default_language || '').trim() || String(row.original_language || '').trim();
    return edition && normalizeLocale(edition) === language;
  });
}

export const getPlatformLanguage = () => {
  if (typeof window === 'undefined') return 'en';
  const param = new URLSearchParams(window.location.search).get('lang');
  if (param === 'fr' || param === 'en') return param;
  const domainDefault = ['plateau-ia.ca', 'www.plateau-ia.ca'].includes(window.location.hostname.toLowerCase()) ? 'fr' : 'en';
  try {
    const saved = window.localStorage.getItem('aistage-landing-language');
    return saved === 'fr' || saved === 'en' ? saved : domainDefault;
  } catch { return domainDefault; }
};

export const fetchTranslationDictionary = async () => {
  const rows = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('translation_dictionary')
      .select('namespace,source_key,translations,synonyms')
      .order('namespace', { ascending: true })
      .order('source_key', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
};

export const translationLookup = rows => new Map((rows || []).map(row => {
  const key = `${row.namespace}:${row.source_key}`;
  if (key !== 'ui:studio.brand.name' && key !== 'ui:studio.shell.title') return [key, row];
  const rebrand = text => typeof text === 'string'
    ? text.replace(/\b(AISTAGE[.]ONE|AI STAGE ONE|LE PLATEAU IA|AISTAGE)\b/gi, 'Sckript')
    : text;
  return [key, { ...row, translations: Object.fromEntries(
    Object.entries(row.translations || {}).map(([lang, label]) => [lang, rebrand(label)])
  ) }];
}));

export function translatedLabel(dictionary, namespace, key, language = 'en') {
  if (!key) return key || '';
  if (key === 'All' && namespace === 'ui') return language === 'fr' ? 'Tout' : 'All';
  const entry = dictionary.get(`${namespace}:${key}`);
  return entry?.translations?.[language] || entry?.translations?.en || key;
}

export const normalizeSearchText = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();

export function searchTerms(dictionary, namespace, key, language) {
  const entry = dictionary.get(`${namespace}:${key}`);
  return [key, ...(entry ? Object.values(entry.translations || {}) : []), ...(entry ? Object.values(entry.synonyms || {}).flat() : [])]
    .filter(v => typeof v === 'string' && v.trim());
}

export const matchesContentLanguage = (dossier, locale) => {
  const current = dossier.default_language || dossier.original_language;
  if (!current) return locale === 'en';
  return normalizeLocale(current) === locale;
};
