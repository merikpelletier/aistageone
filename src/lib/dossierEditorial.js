export function parseDossierEditorialContent(value = '') {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (parsed && typeof parsed === 'object') {
      return {
        frText: typeof parsed.frText === 'string' ? parsed.frText : '',
        enText: typeof parsed.enText === 'string' ? parsed.enText : '',
        frAudioUrl: typeof parsed.frAudioUrl === 'string' ? parsed.frAudioUrl : '',
        enAudioUrl: typeof parsed.enAudioUrl === 'string' ? parsed.enAudioUrl : '',
      };
    }
  } catch {
    // Older plain-text descriptions remain readable as French fallback content.
  }
  return { frText: typeof value === 'string' ? value : '', enText: '', frAudioUrl: '', enAudioUrl: '' };
}

export function buildDossierEditorialContent(value = {}) {
  return JSON.stringify({
    version: 1,
    frText: String(value.frText || ''),
    enText: String(value.enText || ''),
    frAudioUrl: String(value.frAudioUrl || ''),
    enAudioUrl: String(value.enAudioUrl || ''),
  });
}

// The editorial sheet has its own bilingual presentation, never a reading position.
export function splitDossierPages(pages = []) {
  const visible = pages.filter(page => !page.is_hidden_from_public);
  return {
    editorial: visible.find(page => page.page_type === 'editorial_presentation'),
    pages: visible.filter(page => page.page_type !== 'editorial_presentation'),
  };
}
