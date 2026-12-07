const PURPOSES = [
  { id: 'cover', label: 'Cover' },
  { id: 'page', label: 'Page' },
  { id: 'spread', label: 'Double page' },
  { id: 'image', label: 'Image' },
];

export function buildLayoutPrompt({
  purpose,
  format,
  exactText,
  direction,
  hasSource,
  imageMode,
  imageCount,
  revision,
  coverTitle,
  coverSubtitle,
  titlePosition,
  subtitlePosition,
  coverStyle,
  coverTreatment,
  coverAlignment,
  coverEmphasis,
}) {
  if (purpose === 'image') {
    return [
      imageMode === 'combine'
        ? `Create one coherent standalone image in ${format} format by combining the ${imageCount} supplied reference images.`
        : `Create one finished standalone image in ${format} format entirely from the image prompt.`,
      imageMode === 'combine'
        ? 'Use the important subjects and visual elements from every supplied reference. Blend them into one natural, unified composition; do not make a collage, contact sheet, split screen or grid unless the image prompt explicitly requests it.'
        : 'Do not rely on a source image. Create the complete visual from the image prompt.',
      direction.trim() ? `Image prompt: ${direction.trim()}` : '',
      revision.trim() ? `Revision requested from the previous version: ${revision.trim()}` : '',
      'Do not add any words, letters, numbers, captions, speech bubbles, signs, logos, watermarks or typographic marks anywhere in the image.',
      'Deliver one complete publication-ready image without mockup borders, editor controls, guides or margins.',
    ].filter(Boolean).join('\n');
  }

  if (purpose === 'cover') {
    return [
      `Create a finished cover layout in ${format} format.`,
      hasSource
        ? 'Use the supplied source image as the primary visual. Preserve its essential subject and identity while recomposing it professionally.'
        : 'Create the complete primary visual from the cover direction and selected style.',
      coverTitle.trim()
        ? `Use this exact cover title with identical spelling: ${coverTitle.trim()}. Place the title in the ${titlePosition} area of the cover.`
        : 'Do not invent a title.',
      coverSubtitle.trim()
        ? `Use this exact subtitle with identical spelling: ${coverSubtitle.trim()}. Place the subtitle in the ${subtitlePosition} area of the cover.`
        : 'Do not invent a subtitle.',
      `Cover style: ${coverStyle}.`,
      `Title treatment: ${coverTreatment}.`,
      `Text alignment: ${coverAlignment}.`,
      `Visual emphasis: ${coverEmphasis}.`,
      coverTitle.trim() || coverSubtitle.trim()
        ? 'Integrate the title and subtitle into the visual composition as designed typography, matching the mood, lighting, depth, scale and style of the cover. Avoid generic default-font overlays or plain text boxes. Keep every supplied word readable and correctly spelled. Do not add any other words, captions, logos or typographic marks.'
        : 'Do not add any words, letters, logos or typographic marks.',
      direction.trim() ? `Art direction: ${direction.trim()}` : '',
      revision.trim() ? `Revision requested from the previous version: ${revision.trim()}` : '',
      'Deliver one complete publication-ready flattened cover without mockup borders, editor controls, guides or margins.',
    ].filter(Boolean).join('\n');
  }

  const purposeLabel = PURPOSES.find((item) => item.id === purpose)?.label || 'editorial';
  return [
    `Create a finished ${purposeLabel} layout in ${format} format.`,
    hasSource
      ? 'Use the supplied source image as the primary visual. Preserve its essential subject and identity while recomposing it professionally.'
      : 'Create the complete primary visual from the art direction.',
    exactText.trim()
      ? `Integrate this exact text with identical spelling and line breaks: ${exactText.trim()}.`
      : 'Do not add any words, letters, logos or typographic marks.',
    exactText.trim()
      ? 'Design the lettering as an original graphic element inside the artwork, integrated with its lighting, depth, material and composition. Do not use a conventional font overlay, generic caption, plain white text, interface typography or a text box. Keep every character readable and correctly spelled.'
      : '',
    direction.trim() ? `Art direction: ${direction.trim()}` : '',
    revision.trim() ? `Revision requested from the previous version: ${revision.trim()}` : '',
    'Deliver one complete publication-ready flattened image without mockup borders, editor controls, guides or margins.',
  ].filter(Boolean).join('\n');
}

