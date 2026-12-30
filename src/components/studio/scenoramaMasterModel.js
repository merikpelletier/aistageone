import { newMaster, newProduction, newScene, withProduction } from './scenoramaProduction.js';

// A heading suggests a scene, never a segment mapping. Keep saved scenes even
// when the author subsequently removes or renumbers a heading.
export function masterScenes(chapter, library) {
  const scenes = library.scenes.filter((s) => s.chapter_id === chapter.id);
  const numbers = new Set(scenes.map((s) => s.script_number));
  const suggestions = [];
  for (const line of (chapter.source_excerpt || '').split(/\r?\n/)) {
    const match = line.match(/^(?:(?:INT|EXT)\b.*?\s+)?SC[ÈE]NE\s+(\d+)\b/i);
    if (!match || numbers.has(+match[1])) continue;
    numbers.add(+match[1]);
    suggestions.push({ script_number: +match[1], title: line.trim() });
  }
  return [...scenes, ...suggestions].sort((a, b) => (a.script_number ?? Infinity) - (b.script_number ?? Infinity));
}

// The active selection belongs to the scene, never to the shared image.
// Reused images stay immutable unless the editor requests a scene-local text correction.
export function saveMaster(project, scene, draft, {updateText=false}={}) {
  const library = project.production_settings?.scenorama ?? newProduction();
  const previous = library.scenes.find((s) => s.id === scene.id);
  const base = library.masters.find((m) => m.id === draft.id);
  if (!scene.title?.trim() || !draft.image_url || !draft.title?.trim()) throw new Error('Incomplete master');
  if (draft.id && !base) throw new Error('Missing master');
  const local = updateText && base && previous?.master_ids.includes(base.id)
    && !library.scenes.some(s=>s.id!==scene.id && s.master_ids.includes(base.id));
  const master = local ? {...base, title:draft.title.trim(), direction:draft.direction ?? base.direction}
    : base ?? newMaster(draft);
  const selected = newScene(scene.chapter_id, {
    ...previous,
    ...scene,
    title: scene.title.trim(),
    master_ids: [...new Set([...(previous?.master_ids ?? []), master.id])],
    active_master_id: master.id,
  });
  const next = withProduction(project, {
    ...library,
    masters: local ? library.masters.map(m=>m===base ? master : m) : base ? library.masters : [...library.masters, master],
    scenes: previous
      ? library.scenes.map((s) => (s.id === selected.id ? selected : s))
      : [...library.scenes, selected],
  });
  return { next, master, scene: selected };
}

export function masterInput(draft, entries, baseUrl) {
  const images = new Map();
  function add(url, label) {
    if (!url) return;
    if (!images.has(url)) images.set(url, []);
    images.get(url).push(label);
  }
  add(baseUrl, 'Master to revise, preserve unchanged details');
  for (const item of entries) {
    for (const url of item.urls) add(url, item.label);
  }
  const references = Array.from(images, ([url, labels]) => ({ url, labels }));
  const prompt = [
    'Create one photorealistic cinematic wide master shot, landscape 16:9. No captions, labels, collage or borders.',
    'Keep the entire cast visible. Preserve set geography, lighting, wardrobe, identity and eyelines. Only show the listed cast.',
    ...references.map((r, i) => 'Reference ' + (i + 1) + ': ' + r.labels.join(' / ')),
    ...entries.map((item) => [item.label, item.details].filter(Boolean).join(' — ')),
    draft.direction,
  ]
    .filter(Boolean)
    .join('\n');
  return { prompt, references };
}
