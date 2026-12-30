// Versioned project-wide library. A scene may span segments and a segment may
// contain several scenes. Existing text_boxes remain the sole source of lines.
export const newProduction = () => ({
  version: 1, masters: [], plates: [], scenes: [], edits: [],
});

const entity = fields => ({ ...fields, id: fields.id || crypto.randomUUID() });
export const newMaster = (fields = {}) => entity({ image_url: '', ...fields });
export const newPlate = (master_id, fields = {}) =>
  entity({ image_url: '', crop: null, shot: '', ...fields, master_id });
export const newScene = (chapter_id, fields = {}) =>
  entity({ segment_ids: [], master_ids: [], plate_ids: [], ...fields, chapter_id });

// Each use owns its camera. The source ID may also be a master.
// Timing is either { line_id, from, to } (fractions, optionally a word cue)
// or { seconds } for a fixed beat. Array order is the edit order per segment.
export function newEdit(scene_id, segment_id, source_id, timing, fields = {}) {
  return entity({
    transition: 'cut', ...fields, scene_id, segment_id, source_id,
    timing: { ...timing }, camera: structuredClone(fields.camera ?? { start: {}, end: {} }),
  });
}

function index(items) {
  const map = new Map();
  for (const item of items) {
    if (!item?.id || map.has(item.id)) throw new Error('Missing or duplicate production ID');
    map.set(item.id, item);
  }
  return map;
}

function requireRef(map, id) {
  if (!map.has(id)) throw new Error('Unknown production reference: ' + id);
  return map.get(id);
}

// Validate only intentional production writes. Loading an older or newer
// document must never rewrite its images, boxes, or unrecognized metadata.
export function withProduction(project, production) {
  const current = project.production_settings?.scenorama;
  if (production.version !== 1 || (current != null && current.version !== 1)) {
    throw new Error('Unsupported SCENORAMA version');
  }
  const chapters = index(project.chapters);
  const masters = index(production.masters);
  const plates = index(production.plates);
  const scenes = index(production.scenes);
  index([...production.masters, ...production.plates]);
  index(production.edits);
  for (const plate of plates.values()) requireRef(masters, plate.master_id);
  const segments = new Map();
  for (const scene of scenes.values()) {
    const chapter = requireRef(chapters, scene.chapter_id);
    if (!segments.has(chapter.id)) segments.set(chapter.id, index(chapter.segments));
    for (const id of scene.segment_ids) requireRef(segments.get(chapter.id), id);
    for (const id of scene.master_ids) requireRef(masters, id);
    for (const id of scene.plate_ids) requireRef(plates, id);
  }
  for (const edit of production.edits) {
    const scene = requireRef(scenes, edit.scene_id);
    if (!scene.segment_ids.includes(edit.segment_id) ||
        !(scene.plate_ids.includes(edit.source_id) || scene.master_ids.includes(edit.source_id))) {
      throw new Error('Edit outside scene');
    }
    const segment = segments.get(scene.chapter_id).get(edit.segment_id);
    const { seconds, line_id, from, to } = edit.timing;
    if (seconds !== undefined) {
      if (!Number.isFinite(seconds) || seconds <= 0 || line_id != null || from != null || to != null) {
        throw new Error('Invalid fixed timing');
      }
    } else {
      if (!line_id || segment.text_boxes.filter(box => box.id === line_id).length !== 1) {
        throw new Error('Unknown or ambiguous line');
      }
      if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || from >= to || to > 1) {
        throw new Error('Invalid relative timing');
      }
    }
  }
  return { ...project, production_settings: { ...project.production_settings, scenorama: production } };
}

// Translation creates new act, segment and cast IDs. Source and line IDs
// remain local to the copy, as do the camera and timing decisions.
export function translatedProduction(production, remap) {
  if (production?.version !== 1) return production;
  const copy = structuredClone(production);
  for (const scene of copy.scenes) {
    scene.chapter_id = remap(scene.chapter_id);
    scene.segment_ids = scene.segment_ids.map(remap);
  }
  for (const item of copy.soundtrack || []) {
    item.segment = remap(item.segment);
    if (item.until) item.until = remap(item.until);
  }
  for (const edit of copy.edits) edit.segment_id = remap(edit.segment_id);
  for (const source of [...copy.masters, ...copy.plates]) {
    if (source.character_ids) source.character_ids = source.character_ids.map(remap);
    if (source.references) source.references = Object.fromEntries(
      Object.entries(source.references).map(([id, urls]) => [remap(id), urls])
    );
    if (source.location_ids) source.location_ids = source.location_ids.map(remap);
    for (const role of source.face_zones?.roles || []) role.id = remap(role.id);
  }
  return copy;
}
