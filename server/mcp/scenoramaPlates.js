import { createHash } from 'node:crypto';
import { shots, plateInput, savePlate, plateFaces } from '../../src/components/studio/scenoramaPlateModel.js';

export function plateSchema({ obj, str, en, num, id, arr, paid, bool }) {
  const fraction = num(0, 1);
  const box = obj({ x: fraction, y: fraction, w: fraction, h: fraction }, ['x', 'y', 'w', 'h']);
  return obj(
    {
      action: en('preview', 'quote', 'generate', 'save', 'reuse', 'faces'),
      scene_id: id,
      master_id: id,
      plate_id: id,
      shot: en(...Object.keys(shots)),
      crop: box,
      title: str(500),
      character_ids: arr(id),
      expression: str(250),
      action_text: str(2000),
      roles: arr(obj({ id, box, hidden: bool }, ['id'])),
      references: arr(obj({ item_id: id, urls: arr(str(4096), 3) }, ['item_id', 'urls'])),
      image_url: str(4096),
      crop_url: str(4096),
      ...paid,
      quote_id: str(64),
      max_credits: num(0, 1000000),
    },
    ['action', 'scene_id'],
  );
}
function check(value) {
  if (!value) throw new Error('Check PLATES selection, source, scene or approved quote');
}
export async function preparePlate(row, p, user, { invoke, media }) {
  const lib = row.production_settings?.scenorama;
  const scene = lib?.scenes.find((s) => s.id === p.scene_id);
  check(scene);
  if (p.action === 'reuse' || p.action === 'faces') {
    const faces = p.action === 'faces';
    check(Object.keys(p).every((k) => ['action', 'scene_id', 'plate_id'].includes(k) || (faces && k === 'roles')));
    const plate = lib.plates.find((v) => v.id === p.plate_id);
    check(plate);
    if (!faces) return savePlate(row, scene.id, plate);
    check(scene.plate_ids.includes(plate.id) && p.roles?.every((r) => (r.hidden ? !r.box : r.box)));
    const next = plateFaces(row, plate.id, { scope: 'character', source: plate.image_url, roles: p.roles });
    return { next, scene, plate: next.production_settings.scenorama.plates.find((v) => v.id === plate.id) };
  }
  check(!p.plate_id && !p.roles);
  const generate = p.action === 'generate';
  check(generate || !['confirmed', 'request_id', 'quote_id', 'max_credits'].some((k) => Object.hasOwn(p, k)));
  function owned(url) {
    check(media(url));
    const path = new URL(media(url)).pathname;
    const prefix = '/storage/v1/object/public/media/' + user.id + '/';
    check(path.startsWith(prefix) && /^[a-z0-9_-]+\.(jpg|jpeg|webp|png|avif)$/i.test(path.slice(prefix.length)));
    return media(url);
  }
  const references = Object.fromEntries((p.references ?? []).map((r) => [r.item_id, r.urls]));
  const input = plateInput(row, scene.id, { ...p, references }, p.crop_url ? owned(p.crop_url) : null);
  check(
    Object.keys(input.fields.references).filter((k) => Object.hasOwn(references, k)).length ===
      (p.references ?? []).length,
  );
  check(input.references.every((r) => media(r.url)));
  const preview = { id: row.id, updated_date: row.updated_date, scene_id: scene.id, ...input };
  if (p.action === 'save')
    return savePlate(row, scene.id, { ...input.fields, image_url: owned(p.image_url), source: 'upload' });
  check(!p.image_url);
  if (p.action === 'preview') return { response: preview };
  check(input.references.length <= 14 && input.prompt.length <= 20000);
  savePlate(row, scene.id, { ...input.fields, image_url: 'pending' });
  const request = { prompt: input.prompt, aspect_ratio: '1:1' };
  const cost = await invoke('ai-price-quote', {
    service: 'generate-image',
    kind: 'image',
    input: { ...request, resolution: '2K' },
  });
  const credits = Number(cost?.credits);
  check(Number.isFinite(credits) && credits > 0);
  const quote_id = createHash('sha256')
    .update(JSON.stringify([user.id, preview, cost.model_key, credits]))
    .digest('hex');
  if (!generate) return { response: { ...preview, credits, quote_id } };
  check(p.confirmed && p.request_id && p.quote_id === quote_id && p.max_credits === credits);
  const generated = await invoke(
    'generate-image',
    { ...request, model_key: cost.model_key, max_credits: credits, resolution: '2K', reference_image_urls: input.references.map((r) => r.url) },
    p.request_id,
  );
  check(media(generated?.file_url));
  return {
    ...savePlate(row, scene.id, {
      ...input.fields,
      source_prompt: input.prompt,
      image_url: generated.file_url,
      source: 'generated',
    }),
    generated,
  };
}
