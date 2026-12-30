// Reuse editor geometry and renderers. Preparation never invokes a paid provider.
import { randomUUID } from 'node:crypto';
import { validBox, cropBounds, inventoryRequest } from '../../src/lib/setInventory.js';
import { boardGuides, designInput, profileOf, viewReferences } from '../../src/lib/setObjectBoard.js';
import { placementImage, referenceImage, localPass } from '../../src/lib/setGroupImages.js';
import { compileGroup, groupInstructions } from '../../src/lib/setGroups.js';
import { wallLayers, artSpec, loadArt, paintWall } from '../../src/lib/setWallArt.js';
import { wallRows, wallSource, wallSlotsByLabel, wallPassInput } from '../../src/lib/setWallPass.js';
import { wallInventory, resolveWall, wallInstructions } from '../../src/lib/setWallLayout.js';
import { wallCropRect } from '../../src/lib/setWallCrop.js';
import { colorMatch, gradePixels } from '../../src/lib/setColor.js';
import { passInput, masterRatio } from '../../src/lib/setMasterPass.js';
import { passDelivery } from '../../src/lib/setPassDelivery.js';
import { materialInventory, splitOpenings, resolveMaterials, materialPrompt } from '../../src/lib/setMaterials.js';
import { planSetInputs, prepareInputs, pageInstructions } from '../../src/lib/setReferenceLimit.js';
import { elevation, edgeInstruction, compositeEdges } from '../../src/lib/setGeometry.js';

const fail = (message) => {
  throw Error(message);
};
const list = (value) => (Array.isArray(value) ? value : []);
const path = (url) => decodeURIComponent(new URL(url).pathname.slice('/storage/v1/object/public/media/'.length));
export const previewPath = (url, user, id) => path(url).startsWith(user + '/set-previews/' + id + '/');
export function allowedMedia(row) {
  const s = row.reference_sheet || {};
  const variants = Object.values(s.view_variants || {});
  const passes = [...list(s.master_passes), ...variants.flatMap((v) => list(v?.passes))];
  const cards = [...list(row.composition_elements), ...list(s.extracted_elements), ...list(s.pending_elements)];
  return new Set(
    [
      ...list(row.images),
      ...cards
        .flatMap((r) => [r, ...list(r.variants)])
        .flatMap((r) => [r.image_url, r.source_image_url, r.board?.crop, r.board?.url]),
      ...[...list(s.zone_shots), ...variants].flatMap((r) => [
        r?.day,
        r?.night,
        ...list(r?.previous).map((p) => p.url),
      ]),
      ...passes.flatMap((p) => [p.url, p.base, p.raw, p.board, p.mockup, ...list(p.boards)]),
      ...Object.values(s.materials || {}).flatMap((m) => Object.values(m || {}).map((v) => v?.url)),
    ].filter(Boolean),
  );
}

export async function renderer(row, { db, user }, check) {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const bucket = db.storage.from('media');

  const surface = (w, h) => {
    const ctx = createCanvas(w, h).getContext('2d');
    ctx.fillStyle = '#f3f4f4';
    ctx.fillRect(0, 0, w, h);
    return ctx;
  };
  async function decode(url) {
    const { data, error } = await bucket.download(path(check(url)));
    if (error || !data || data.size > 32 * 1024 * 1024) fail('Set image unavailable or too large');
    const bytes = Buffer.from(await data.arrayBuffer());
    if (!(
      bytes.readUInt16BE(0) === 0xffd8 ||
      bytes.readUInt32BE(0) === 0x89504e47 ||
      bytes.toString('ascii', 8, 12) === 'WEBP'
    ))
      fail('Expected JPEG, PNG or WebP');
    const img = await loadImage(bytes);
    if (!img.width || !img.height || img.width * img.height > 25000000) fail('Invalid set image dimensions');
    return img;
  }
  async function png(ctx) {
    const key = user.id + '/set-previews/' + row.id + '/' + randomUUID() + '.png';
    const { error } = await bucket.upload(key, await ctx.canvas.encode('png'), {
      contentType: 'image/png',
      upsert: false,
    });
    if (error) fail('Preview upload failed');
    const url = bucket.getPublicUrl(key).data.publicUrl;

    return url;
  }
  return { surface, decode, png };
}

export async function prepareOperation(row, a, ctx, media) {
  const s = row.reference_sheet || {},
    rows = list(s.extracted_elements),
    hero = row.images?.[0];
  const groups = list(s.reference_groups).filter((g) => g.source === hero && !g.wall);
  const version = { id: row.id, expected_updated_date: row.updated_date };
  const action = a.action,
    view = a.view || 'Hero',
    variant = s.view_variants?.[view] || {};
  const current = view === 'Hero' ? hero : row.images?.[wallSlotsByLabel[view]];
  const allowed = allowedMedia(row);
  function check(url) {
    if (!url) fail('Missing source image');
    const safe = media(url);
    if (!allowed.has(url) && !previewPath(safe, ctx.user.id, row.id)) fail('Image not in this set');
    return safe;
  }
  const config = splitOpenings(s.materials || {}, rows);
  const materials = resolveMaterials(config, view, rows);
  if (action === 'inspect') {
    const ids = groups.flatMap((g) => g.ids);
    return {
      ...version,
      geometry: s.geometry,
      materials,
      unassigned: rows.filter((r) => r.source_image_url === hero && !ids.includes(r.id)).map((r) => r.id),
      repeated: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))],
      groups: groups.map((g) => {
        const { zones, missing } = compileGroup(g, rows);
        return {
          id: g.id,
          name: g.name,
          missing,
          instances: g.ids.length,
          references: zones.length,
          unplaced: zones.flatMap((z) => z.entries.filter((e) => !e.boxes.length).map((e) => e.row.id)),
        };
      }),
    };
  }
  const notes = a.notes?.trim() || '';
  const source = a.source || current;
  if (
    a.item_id &&
    !rows.some((r) => r.id === a.item_id) &&
    !list(s.pending_elements).some((r) => r.id === a.item_id)
  )
    fail('Unknown item');
  if (action === 'inventory') return { ...version, request: inventoryRequest(check(source), a.language || 'fr') };
  const request = (input, urls, extra = {}) => {
    const refs = [...new Set(urls.map(check))];
    if (refs.length > 14 || input.prompt.length > 12000) fail('Split this pass into smaller groups');
    return {
      ...version,
      ...extra,
      service: 'generate-image',
      input: { ...input, reference_image_urls: refs },
      set_references: { ...version, urls: refs },
    };
  };
  if (action === 'night')
    return request(
      {
        aspect_ratio: a.aspect_ratio || '16:9',
        resolution: '2K',
        prompt:
          'Relight this exact set at night. Preserve camera, architecture, materials and every prop. ' + notes,
      },
      [source],
    );
  const item = rows.find((r) => r.id === a.item_id) || list(s.pending_elements).find((r) => r.id === a.item_id);
  if (action === 'board' || action === 'look') {
    if (!item) fail('Unknown reference');
    const profile = { ...profileOf(item), ...a.profile };
    if (notes.length > 500) fail('Board notes limited to 500 characters');
    const adjust = action === 'look';
    if (a.views && (!a.views.length || new Set(a.views).size !== a.views.length)) fail('Select distinct views');
    const input = designInput(item, notes, profile, a.look || {}, a.visual, adjust, a.views);
    const crop = item.board?.crop || item.image_url;
    const refs = [adjust ? item.image_url : crop];
    if (a.visual) refs.push(a.visual);
    else if (!adjust && profile.type !== 'texture' && item.source_image_url) refs.push(item.source_image_url);
    return request(input, refs, { crop, profile });
  }
  const render = await renderer(row, ctx, check);
  const { decode, png, surface } = render;
  const board = (zones) => referenceImage(zones, { aborted: false }, false, render);
  if (action === 'view') {
    const composition = list(row.composition_elements).filter((r) => r.image_url && r.included !== false);
    const guides = boardGuides(materialInventory(s, config, view), hero);
    const layout = variant.layout?.length ? resolveWall(wallInventory(rows, composition), variant.layout) : null;
    if (layout?.invalid) fail('Missing layout reference');
    const props = composition.map((c) => c.image_url);
    const urls = layout ? layout.rows.map((r) => r.item.image_url) : [...props, ...guides.map((r) => r.image_url)];
    const plan = planSetInputs([hero, ...urls, ...materials.map((m) => m.url)]);
    const refs = await prepareInputs(plan, (page) =>
      board(page.map((image_url) => ({ rows: [{ image_url }], views: [{ rect: [0, 0, 1, 1] }] }))),
    );
    const layoutText = layout
      ? wallInstructions(layout.rows, plan.locations)
      : viewReferences(hero, props, guides, plan.locations).instruction +
        ' Composition: ' +
        JSON.stringify(composition.map((c) => [c.name, c.placement, c.instruction]));
    const direction = {
      Hero: 'master wide shot',
      Left: 'left wall straight on, 90 degrees left',
      Right: 'right wall straight on, 90 degrees right',
      Reverse: 'opposite wall behind the camera, 180 degrees',
    }[view];
    return request(
      {
        aspect_ratio: a.aspect_ratio || '16:9',
        resolution: '2K',
        prompt: [
          'Create one photorealistic production still, ' +
            direction +
            '. Match scale, finishes and light. No grids, captions or extra copies.',
          row.name,
          row.description,
          elevation(s.geometry, view),
          layoutText,
          pageInstructions(plan, props),
          materialPrompt(materials, plan.locations),
          notes,
        ].join('\n'),
      },
      refs,
    );
  }
  if (action === 'edges') {
    const { left = 0, right = 0 } = a.crop || {};
    if (!left && !right) fail('Select a wall edge');
    const before = await decode(source);
    if (!a.result)
      return request(
        {
          resolution: '2K',
          aspect_ratio: masterRatio(before.width, before.height),
          prompt: edgeInstruction(left, right) + elevation(s.geometry, view, 'interior', true) + notes,
        },
        [source],
      );
    const out = surface(before.width, before.height);
    compositeEdges(out, before, await decode(a.result), left, right);
    return { ...version, base: source, url: await png(out) };
  }
  if (action === 'local') {
    const g = groups.find((g) => g.id === a.group_id) || variant.construction?.[a.stage];
    const boxes =
      a.boxes ||
      g?.ids?.flatMap((id) => {
        return g.boxes?.[id] || [rows.find((r) => r.id === id)?.bbox];
      });
    if (!boxes?.length || !boxes.every(validBox)) fail('Valid local boxes required');
    return { ...version, base: source, url: await localPass(source, a.result, boxes, render) };
  }
  if (action === 'crop' || action === 'color') {
    const img = await decode(source),
      { width, height } = img;
    if (action === 'crop') {
      const { left = 0, right = 0, top = 0, bottom = 0 } = a.crop || {};
      const box = a.boxes?.[0] || item?.bbox;
      if (a.boxes?.length > 1) fail('Choose a single crop');
      const [x, y, kept, keptHeight] = box ? cropBounds(box, width, height) : [];
      const crop = box
        ? { x, y, kept, keptHeight, width, height }
        : wallCropRect(width, height, left, right, top, bottom);
      const out = surface(crop.kept, crop.keptHeight);
      out.drawImage(img, -crop.x, -crop.y);
      return { ...version, base: source, url: await png(out), crop };
    }
    if (!a.settings || !Object.keys(a.settings).length) fail('Color settings required');
    const out = surface(width, height);
    out.drawImage(img, 0, 0);
    const pixels = out.getImageData(0, 0, width, height);
    let match;
    if (a.settings.match) {
      const ref = await decode(a.visual || hero),
        sample = surface(512, 512);
      sample.drawImage(ref, 0, 0, 512, 512);
      match = colorMatch(pixels.data, sample.getImageData(0, 0, 512, 512).data);
    }
    gradePixels(pixels.data, pixels.data, a.settings, match);
    out.putImageData(pixels, 0, 0);
    return { ...version, base: source, url: await png(out), settings: a.settings };
  }
  const wall = action === 'wall_pass';
  const plan = variant.construction?.[a.stage];
  const group = wall ? plan : groups.find((g) => g.id === a.group_id);
  if (!group?.ids?.length || wall === (view === 'Hero')) fail('Select a saved master group or wall stage');
  const base = wall ? wallSource(variant, current) : hero;
  const original = await decode(base || hero);
  const ratio = masterRatio(original.width, original.height);
  const { zones, layers, missing } = wall
    ? wallLayers(group, wallRows(rows, row.composition_elements))
    : compileGroup(group, rows);
  if (missing.length) fail('Missing pass references');
  const delivery = passDelivery(zones, materials, wall);
  const input = wall
    ? wallPassInput(
        {
          label: view,
          stage: a.stage,
          visual: true,
          geometry: s.geometry,
          fresh: !base,
          description: variant.construction.description || '',
        },
        group,
        zones,
        ratio,
        notes,
        delivery,
      )
    : passInput(
        group,
        zones,
        groupInstructions(group, zones, (_, fr, en) => en),
        ratio,
        notes,
        delivery,
      );
  const refs = [base || hero];
  let mockup;
  if (wall) {
    const art = new Map();
    for (const layer of layers)
      if (!layer.kind) art.set(layer.id, await loadArt(artSpec(layer, group), decode, () => surface(2, 2).canvas));
    const canvas = surface(1920, 1080);
    paintWall(canvas.canvas, base ? original : surface(1920, 1080).canvas, layers, group, art);
    mockup = await png(canvas);
    refs.push(mockup);
  }
  for (const page of delivery.pages) refs.push(await board(page));
  refs.push(...delivery.samples);
  const map = await placementImage(mockup || base, zones, render);
  return request(input, refs, { base: base || hero, map, mockup });
}
