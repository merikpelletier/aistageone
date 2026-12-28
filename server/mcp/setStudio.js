import { validGeometry } from '../../src/lib/setGeometry.js';
import { surfaces, editMaterial, splitOpenings } from '../../src/lib/setMaterials.js';
import { updateWall } from '../../src/lib/setWalls.js';
import { wallRows, wallStages, wallSlotsByLabel, approveWall } from '../../src/lib/setWallPass.js';
import { wallInventory, resolveWall } from '../../src/lib/setWallLayout.js';
import {
  boardViews,
  applyDesign,
  copyObjectReference,
  pasteObjectReference,
} from '../../src/lib/setObjectBoard.js';
import { viewCells } from '../../src/lib/setGroups.js';
import { validBox } from '../../src/lib/setInventory.js';
import { nextMaster } from '../../src/lib/setMasterPass.js';
import { cropConstruction } from '../../src/lib/setWallCrop.js';

const fail = (message) => {
  throw new Error(message);
};
export function studioSchemas({ obj, en, str, arr, num, id, bool, media, ratio }) {
  const wall = en(...Object.keys(wallSlotsByLabel)),
    view = en('Hero', ...wall.enum),
    stage = en(...wallStages);
  const axes = ['horizontal', 'vertical'];
  const profile = obj(
    {
      type: en('object', 'texture'),
      scale: str(90),
      direction: en('free', ...axes),
      repeat: en('both', 'none', ...axes),
    },
    ['type'],
  );
  const views = arr(en(...boardViews), 6);
  const box = arr(num(0, 1000), 4);
  const layerId = { type: 'string', pattern: '^(composition:)?[A-Za-z0-9_-]{1,128}$' };
  const layer = obj(
    {
      id: layerId,
      copy_of: layerId,
      kind: en('create', 'empty'),
      name: str(150),
      direction: str(600),
      boxes: arr(box, 30),
      views: arr(en('full', 'front', 'back', 'left', 'right', 'three', 'macro', 'pattern', 'detail'), 6),
      split: num(10, 90),
      threshold: num(0, 255),
      scale: num(5, 100),
    },
    ['id', 'boxes'],
  );
  const material = obj(
    {
      view: en('shared', ...view.enum),
      surface: en(...surfaces),
      id,
      url: media,
      description: str(1000),
      mode: en('set', 'inherit', 'off'),
    },
    ['view', 'surface'],
  );
  const geometry = obj(
    Object.fromEntries(
      ['Hero', 'Left', 'Right', 'Reverse', 'height', 'door', 'rail', 'crown', 'floor', 'ceiling'].map((k) => [
        k,
        num(0, 100000),
      ]),
    ),
  );
  const construction = obj(
    {
      wall,
      description: str(2000),
      base: str(4096),
      stage,
      notes: str(2000),
      layers: arr(layer, 100),
      layout: arr(obj({ key: str(512), layer: en('wall', 'below', 'front', 'surface') }, ['key', 'layer']), 100),
    },
    ['wall'],
  );
  const grade = obj(
    Object.fromEntries(
      ['match', 'temperature', 'tint', 'exposure', 'contrast', 'saturation', 'blacks', 'highlights', 'haze'].map(
        (k) => [k, num(k === 'match' ? 0 : -100, 100)],
      ),
    ),
  );
  const accept = obj(
    {
      view,
      stage,
      kind: en('group', 'color', 'wall', 'crop'),
      base: media,
      url: media,
      raw: media,
      group_id: id,
      settings: grade,
      crop: obj(
        {
          x: num(0, 50000),
          y: num(0, 50000),
          width: num(1, 50000),
          height: num(1, 50000),
          kept: num(1, 50000),
          keptHeight: num(1, 50000),
        },
        ['x', 'y', 'width', 'height', 'kept', 'keptHeight'],
      ),
    },
    ['view', 'kind', 'base', 'url'],
  );
  const copy = obj(
    {
      source_project: id,
      source_revision: str(64),
      source_id: id,
      variant_url: media,
      target_id: id,
      all_matching: bool,
    },
    ['target_id'],
  );
  const prepare = obj(
    {
      id,
      expected_updated_date: str(64),
      action: en(
        'inspect',
        'board',
        'look',
        'master_pass',
        'wall_pass',
        'crop',
        'color',
        'local',
        'edges',
        'view',
        'night',
        'inventory',
      ),
      view,
      stage,
      group_id: id,
      item_id: id,
      views,
      profile,
      notes: str(2000),
      aspect_ratio: ratio,
      visual: media,
      look: obj(
        Object.fromEntries(
          ['colors', 'materials', 'patterns', 'finish', 'ornaments', 'wear', 'custom'].map((k) => [k, str(600)]),
        ),
      ),
      source: media,
      result: media,
      settings: grade,
      boxes: arr(box, 100),
      language: en('fr', 'en'),
      crop: obj(Object.fromEntries(['left', 'top', 'right', 'bottom'].map((k) => [k, num(0, 45)]))),
    },
    ['id', 'expected_updated_date', 'action'],
  );
  return {
    profile,
    views,
    prepare,
    fields: {
      geometry,
      materials: arr(material, 30),
      walls: arr(construction, 12),
      copy_references: arr(copy, 100),
      accept_pass: accept,
    },
  };
}

export async function copyDesigns(sheet, requests, load, id) {
  let rows = sheet.extracted_elements || [];
  const sources = new Map();
  for (const req of requests) {
    const target = rows.find((r) => r.id === req.target_id);
    if (!target) fail('Target reference not found');
    let change;
    if (req.variant_url) {
      if (req.source_id || req.source_project) fail('Specify either a variant or a source card');
      change = target.variants?.find((v) => v.image_url === req.variant_url);
      if (!change) fail('Variant not found');
    } else {
      let inventory = rows;
      if (req.source_project && req.source_project !== id) {
        if (!sources.has(req.source_project)) sources.set(req.source_project, await load(req.source_project));
        const other = sources.get(req.source_project);
        if (!req.source_revision || req.source_revision !== other.updated_date)
          fail('Read the source project again');
        inventory = other.reference_sheet?.extracted_elements || [];
      }
      const source = inventory.find((r) => r.id === req.source_id);
      if (!source) fail('Source reference not found');
      const copy = copyObjectReference(source);
      if (inventory !== rows) copy.id = 'external:' + source.id;
      change = pasteObjectReference(copy, target);
    }
    rows = applyDesign(rows, target, change, req.all_matching);
  }
  sheet.extracted_elements = rows;
}

function stagePlan(prior, layers, rows, notes) {
  const plan = {
    ids: [],
    boxes: {},
    views: {},
    splits: {},
    free: {},
    copies: {},
    art: {},
    directions: {},
    notes: notes ?? prior?.notes ?? '',
  };
  const lookup = new Map(rows.map((r) => [r.id, r]));
  const copies = new Map();
  for (const layer of layers) {
    const { id, kind, boxes, copy_of, direction, views, split, threshold, scale } = layer;
    if (
      Object.hasOwn(Object.prototype, id) ||
      id === 'prototype' ||
      plan.ids.includes(id) ||
      !boxes.length ||
      !boxes.every(validBox)
    )
      fail('Invalid wall layer or boxes');
    if (kind) {
      if (copy_of || lookup.has(id) || (kind === 'create' && !direction?.trim())) fail('Invalid free zone');
      plan.free[id] = { kind, name: layer.name || kind };
    } else {
      const ref = lookup.get(copy_of || id);
      if (!ref || (copy_of && lookup.has(id))) fail('Unknown wall reference or duplicate ID');
      if (copy_of) {
        const number = (copies.get(copy_of) || 1) + 1;
        copies.set(copy_of, number);
        plan.copies[id] = { source: copy_of, number };
      }
      if (split != null) plan.splits[id] = split;
      const available = viewCells(ref, split).map((c) => c.key);
      if (
        views &&
        (!views.length ||
          views.some((k) => !available.includes(k)) ||
          new Set(views).size !== views.length ||
          (views.includes('full') && views.length > 1))
      )
        fail('Invalid wall views');
      plan.views[id] = views || [ref.board?.views?.length < 6 ? 'full' : available[0]];
      plan.art[id] = { ...(scale != null ? { scale } : {}), ...(threshold != null ? { threshold } : {}) };
    }
    plan.ids.push(id);
    plan.boxes[id] = boxes;
    if (direction) plan.directions[id] = direction;
  }
  return plan;
}

export function configureSet(sheet, composition, images, f, media, confirmed) {
  const rows = sheet.extracted_elements || [];
  if (f.geometry) {
    if (!validGeometry(f.geometry)) fail('Invalid set geometry');
    sheet.geometry = f.geometry;
  }
  if (f.materials) {
    let config = splitOpenings(sheet.materials, rows);
    for (const m of f.materials) {
      if (m.id && !rows.some((row) => row.id === m.id && row.image_url)) fail('Unknown material reference');
      if (m.id && m.url) fail('Select one material source');
      const { view, surface, mode = 'set', ...value } = m;
      if (mode === 'set' && !m.url && !m.id && !m.description?.trim()) fail('Missing finish');
      if (m.url) value.url = media(m.url);
      config = editMaterial(config, view, surface, mode === 'inherit' ? undefined : mode === 'off' ? {} : value);
    }
    sheet.materials = config;
  }
  for (const w of f.walls || []) {
    const variant = { ...sheet.view_variants?.[w.wall] };
    const c = { ...variant.construction };
    if (w.description !== undefined) c.description = w.description;
    if (w.base !== undefined) {
      if (
        w.base === 'current'
          ? !images[wallSlotsByLabel[w.wall]]
          : w.base !== 'blank' && !variant.passes?.some((p) => p.url === w.base)
      )
        fail('Invalid wall base');
      c.base = w.base;
    }
    if (w.layout) {
      if (resolveWall(wallInventory(rows, composition), w.layout).invalid) fail('Invalid wall layout');
      variant.layout = w.layout;
    }
    if (w.layers || w.notes !== undefined) {
      if (!w.stage) fail('Wall stage required');
      const old = c[w.stage];
      if (w.layers) {
        const plan = stagePlan(old, w.layers, wallRows(rows, composition), w.notes);
        if (!confirmed && old?.ids?.some((k) => !plan.ids.includes(k)))
          fail('Removing layers requires confirmation');
        c[w.stage] = plan;
      } else {
        if (!old) fail('Create the stage first');
        c[w.stage] = { ...old, notes: w.notes };
      }
    }
    variant.construction = c;
    sheet.view_variants = { ...sheet.view_variants, [w.wall]: variant };
  }
}

export function acceptPass(sheet, images, accept, media, at) {
  const { view, stage, kind, base, group_id: groupId, crop } = accept;
  const url = media(accept.url);
  if (base === url) fail('Unchanged pass');
  const pass = {
    base,
    url,
    kind,
    at,
    raw: accept.raw ? media(accept.raw) : url,
    ...(accept.settings ? { settings: accept.settings } : {}),
  };
  if (view === 'Hero') {
    if (!['group', 'color'].includes(kind)) fail('Invalid master pass');
    const group = sheet.reference_groups?.find((g) => g.id === groupId && g.source === base);
    const result = nextMaster(images, sheet, {
      ...pass,
      ...(kind === 'group' ? { groupId } : {}),
      name: kind === 'color' ? 'Color' : group?.name || groupId,
    });
    if (!result) fail('Master source or group changed');
    Object.assign(sheet, result.sheet);
    return result.images;
  }
  const variants = sheet.view_variants || {},
    index = wallSlotsByLabel[view];
  const current = images[index] || null;
  if (kind === 'wall') {
    if (!stage || !variants[view]?.construction?.[stage]?.ids?.length) fail('Missing wall stage');
    const result = approveWall(images, variants, { label: view, stage, current, fresh: base === images[0] }, pass);
    if (!result) fail('Wall source changed');
    sheet.view_variants = result.variants;
    return result.images;
  }
  if (current !== base || !['color', 'crop'].includes(kind)) fail('Invalid wall edit');
  const updated = updateWall(variants, view, 'day', url, current);
  if (kind === 'crop') {
    if (!crop || crop.x + crop.kept > crop.width || crop.y + crop.keptHeight > crop.height) fail('Invalid crop');
    updated[view].construction = cropConstruction(updated[view].construction, crop);
  }
  sheet.view_variants = updated;
  const next = images.slice();
  next[index] = url;
  return next;
}
