import {angles,linkKey} from './scenoramaSetViews.js';
import { newPlate, withProduction } from './scenoramaProduction.js';
import { planFaces } from './scenoramaFaceZones.js';

export const shots = {
  wide: ['Plan large', 'Wide shot'],
  medium: ['Plan moyen', 'Medium shot'],
  dialogue: ['Dialogue', 'Dialogue shot'],
  closeup: ['Gros plan', 'Close-up'],
  reaction: ['Réaction', 'Reaction shot'],
  action: ['Action', 'Action shot'],
  insert: ['Insert', 'Insert'],
};
const unique = (a) => [...new Set(a)];
function requirePlate(condition) {
  if (!condition) throw new Error('Invalid SCENORAMA plate or scene');
}
export function plateInput(project, sceneId, draft, cropUrl) {
  const lib = project.production_settings.scenorama;
  const scene = lib.scenes.find((s) => s.id === sceneId);
  const master = lib.masters.find((m) => m.id === draft.master_id);
  requirePlate(master?.image_url && scene?.master_ids.includes(master.id) && Object.hasOwn(shots, draft.shot));
  const b = draft.crop;
  requirePlate(
    b &&
      [b.x, b.y, b.w, b.h].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
      b.w > 0 &&
      b.h > 0 &&
      b.x + b.w <= 1.000001 &&
      b.y + b.h <= 1.000001,
  );
  const ids = unique(draft.character_ids ?? []);
  const cast = ids.map((id) => project.characters.find((c) => c.id === id));
  requirePlate(cast.every(Boolean));
  const view = draft.set_view;
  if (view) requirePlate(view.id && angles.includes(view.angle) && ['day','night'].includes(view.time)
    && /^https?:\/\//i.test(view.url) && ids.length===1);
  const refs = new Map();
  function add(url, label) {
    if (!url) return;
    refs.set(url, [...(refs.get(url) ?? []), label]);
  }
  if (view) add(view.url, 'Camera angle and lighting: '+view.name+' / '+view.angle+' / '+view.time);
  add(master.image_url, 'Full master for continuity');
  if (!view && cropUrl) add(cropUrl, 'Selected area for composition and subject');
  const references = {};
  for (const item of [...cast, ...(view ? [] : project.locations ?? []).filter((s) => master.location_ids?.includes(s.id))]) {
    const fallback = item.active_look_reference_url || item.image_url || item.reference_images?.[0];
    const available = view && !master.references?.[item.id]?.length && fallback
      ? [fallback] : master.references?.[item.id] ?? (fallback ? [fallback] : []);
    const urls = unique(draft.references?.[item.id] ?? available);
    requirePlate(urls.length <= 3 && urls.every((url) => url && available.includes(url)));
    references[item.id] = urls;
    for (const url of urls) add(url, item.name);
  }
  const images = Array.from(refs, ([url, labels]) => ({ url, labels }));
  const percent = (n) => Number((n * 100).toFixed(2)) + '%';
  const prompt = [
    'Produce one square 1:1 photorealistic cinematic ' +
      shots[draft.shot][1] +
      '. Compose for a centered 16:9 window with extra scene above and below. No borders, labels, captions or collage.',
    ...(view ? [
      'Use reference 1 as the exact camera direction, architectural background and lighting. Frame the subject against this view. Do not mirror it.',
      'Reference 2 is the scene master for continuity of wardrobe, blocking, period and spatial relationships only. Do not copy its camera angle. Recalculate the eyeline for this camera, respecting the line of action.',
      'Show only '+cast[0].name+' in the requested shot size. Use the supplied identity references. No other people.',
    ] : [
    'Derive a full-resolution shot from the selected area of reference 1. Preserve lighting, set geography, screen direction, gaze, costumes, identities and period.',
    'Selection from top left: x ' +
      percent(b.x) +
      ', y ' +
      percent(b.y) +
      ', width ' +
      percent(b.w) +
      ', height ' +
      percent(b.h) +
      '.',
    ]),
    ...images.map((r, i) => 'Reference ' + (i + 1) + ': ' + r.labels.join(' / ')),
    cast.length ? 'Subjects: ' + cast.map((c) => c.name).join(', ') : '',
    draft.expression && 'Expression: ' + draft.expression,
    draft.action_text && 'Action: ' + draft.action_text,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    prompt,
    references: images,
    fields: {
      ...(view && {set_view:{...view}}),
      master_id: master.id,
      shot: draft.shot,
      crop: { ...b },
      character_ids: ids,
      location_ids: master.location_ids ?? [],
      references,
      expression: draft.expression?.trim() || '',
      action_text: draft.action_text?.trim() || '',
      title:
        draft.title?.trim() ||
        [...cast.map((c) => c.name), draft.expression, draft.action_text].filter(Boolean).join(' · ') ||
        master.title,
    },
  };
}

export function savePlate(project, sceneId, draft) {
  const lib = project.production_settings.scenorama;
  const current = lib.scenes.find((s) => s.id === sceneId);
  requirePlate(current);
  let plate;
  if (draft.id) {
    plate = lib.plates.find((p) => p.id === draft.id);
    requirePlate(plate);
  } else {
    const { fields } = plateInput(project, sceneId, draft);
    requirePlate(draft.image_url);
    plate = newPlate(fields.master_id, {
      ...fields,
      image_url: draft.image_url,
      source_prompt: draft.source_prompt || '',
      source: draft.source,
      aspect_ratio: '1:1',
    });
  }
  const scene = { ...current, plate_ids: unique([...current.plate_ids, plate.id]) };
  if (!draft.id && plate.set_view) {
    const master=lib.masters.find(m=>m.id===plate.master_id);
    scene.set_links={...current.set_links,[linkKey(master)]:plate.set_view.id};
  }
  const next = withProduction(project, {
    ...lib,
    plates: draft.id ? lib.plates : [...lib.plates, plate],
    scenes: lib.scenes.map((s) => (s.id === sceneId ? scene : s)),
  });
  return { next, scene, plate };
}
export function plateFaces(project, id, zones) {
  const lib = project.production_settings.scenorama;
  const old = lib.plates.find((p) => p.id === id);
  requirePlate(old && zones.source === old.image_url && zones.scope === 'character');
  const plate = { ...old, face_zones: zones };
  const cast = project.characters.filter((c) => plate.character_ids.includes(c.id));
  requirePlate(
    planFaces(plate, cast).length === zones.roles.length &&
      unique(zones.roles.map((r) => r.id)).length === zones.roles.length,
  );
  return withProduction(project, { ...lib, plates: lib.plates.map((p) => (p.id === id ? plate : p)) });
}
