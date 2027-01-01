import {masterDetail} from './masterDetail.js';
import { performanceTrack, orderedLines } from '../../src/components/studio/scenoramaSync.js';
import { segmentEdits, saveMontage } from '../../src/components/studio/scenoramaMontageModel.js';
import { newEdit } from '../../src/components/studio/scenoramaProduction.js';
import { preparePlate } from './scenoramaPlates.js';
import { createHash } from 'node:crypto';
import { masterScenes, masterInput, saveMaster } from '../../src/components/studio/scenoramaMasterModel.js';
import { newProduction } from '../../src/components/studio/scenoramaProduction.js';

export function masterSchema({ obj, str, en, num, id, arr, paid }) {
  const image = obj(
    {
      source: en('chapter', 'vault', 'assets_shop', 'upload', 'set'),
      asset_id: id,
      image_index: num(0, 199),
      url: str(4096),
      set_id: id,
    },
    ['source'],
  );
  const selection = obj(
    {
      item_id: id,
      urls: arr(str(4096), 3),
      shop_images: arr(obj({ asset_id: id, image_index: num(0, 199) }, ['asset_id']), 3),
    },
    ['item_id'],
  );
  return obj(
    {
      action: en('preview', 'save', 'reuse', 'quote', 'generate'),
      chapter_id: id,
      scene_id: id,
      detail:obj({x:num(0,25000),y:num(0,25000),size:num(32,2048),
        polygon:arr(obj({x:num(0,2048),y:num(0,2048)},['x','y']),100),replacement:str(4096)},
        ['x','y','size','polygon']),
      script_number: num(1, 99999),
      scene_title: str(500),
      segment_ids: arr(id),
      master_id: id,
      image,
      title: str(500),
      direction: str(12000),
      position_x: num(0, 100),
      position_y: num(0, 100),
      character_ids: arr(id),
      location_ids: arr(id),
      references: arr(selection),
      ...paid,
      max_credits: num(0, 1000000),
      quote_id: str(64),
    },
    ['action', 'chapter_id'],
  );
}

function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}
const unique = (values) => [...new Set(values)];
const list = (value) => (Array.isArray(value) ? value : []);
function find(rows, id) {
  const matches = rows.filter((x) => x.id === id);
  requireValue(matches.length === 1, 'Unknown or ambiguous SCENORAMA ID');
  return matches[0];
}

function gallery(item, kind, segment, media, original, act) {
  const candidates = list(original?.[kind + 's']).filter((x) =>
    item.translation_source_id
      ? x.id === item.translation_source_id
      : item.name && x.name === item.name && (!item.image_source_id || item.image_source_id === x.image_source_id),
  );
  const source = candidates.length === 1 ? candidates[0] : null;
  const prior = source && segment && original.chapters?.[act.number - 1]?.segments?.[segment.number - 1];
  const originals = list(prior?.[kind + '_reference_images']?.[source?.id]);
  const explicit = list(segment?.[kind + '_reference_images']?.[item.id]);
  const generated = kind === 'character' ? list(segment?.character_generated_reference_images?.[item.id]) : [];
  const urls = unique(
    [
      item.active_look_reference_url,
      item.image_url,
      ...list(item.look_reference_images),
      ...list(item.reference_images),
      ...generated,
      ...explicit,
      ...originals,
      ...(kind === 'character' ? list(prior?.character_generated_reference_images?.[source?.id]) : []),
      source?.active_look_reference_url,
      source?.image_url,
      ...list(source?.look_reference_images),
      ...list(source?.reference_images),
    ]
      .map(media)
      .filter(Boolean),
  );
  const preferred = explicit.length
    ? explicit
    : originals.length
      ? originals
      : [item.active_look_reference_url || source?.active_look_reference_url || urls[0]];
  return {
    kind,
    id: item.id,
    name: item.name,
    catalog_id: item.image_source_id,
    urls,
    selected: unique(preferred.map(media).filter(Boolean)),
  };
}

export async function scenoramaMaster(ctx, a, helpers) {
  const { db, user } = ctx;
  const { checked, media, assets, setImages, invoke } = helpers;
  const m = a.fields?.master;
  requireValue(user?.id, 'Sign in to SCENORAMA');
  const owned = (q) => q.eq('id', a.id).eq('created_by_id', user.id);
  const table = () => db.from('author_story_project');
  const row = checked(
    await owned(
      table().select(
        'id,title,updated_date,status,published_dossier_id,characters,locations,chapters,production_settings',
      ),
    ).maybeSingle(),
  );
  requireValue(row, 'Check project ownership');
  const library = row.production_settings?.scenorama ?? newProduction();
  requireValue(library.version === 1, 'Unsupported SCENORAMA version');
  const origin = row.production_settings?.translation_source_project_id;
  const original =
    origin && origin !== row.id
      ? checked(
          await table()
            .select('characters,locations,chapters')
            .eq('created_by_id', user.id)
            .eq('id', origin)
            .maybeSingle(),
        )
      : null;
  const chapters = list(row.chapters);
  const people = list(row.characters),
    sets = list(row.locations);
  const items = [
    ...sets.map((item) => ({ item, kind: 'location' })),
    ...people.map((item) => ({ item, kind: 'character' })),
  ];
  const summary = {
    id: row.id,
    title: row.title,
    updated_date: row.updated_date,
    status: row.status,
    master_count: library.masters.length,
    plate_count: library.plates.length,
    edit_count: library.edits.length,
  };
  if (!m && !a.fields?.plate && !a.fields?.montage) {
    const act = a.chapter_id ? find(chapters, a.chapter_id) : null;
    const segment = a.segment_id && act ? find(act.segments, a.segment_id) : null;
    requireValue(!a.segment_id || segment, 'Select a chapter first');
    const records = [
      ...(act ? [act] : chapters).flatMap((c) => [
        {
          chapter: {
            id: c.id,
            title: c.title,
            master_reference_url: media(c.master_reference_url),
            segment_ids: c.segments.map((s) => s.id),
          },
        },
        ...masterScenes(c, library).map((s) => ({ scene: { chapter_id: c.id, ...s } })),
      ]),
      ...(segment
        ? performanceTrack([], segment).cues.map(({ box_id, start, end, pause_after, provisional }) => ({
            line_cue: { line_id: box_id, start, end, pause_after, provisional },
          }))
        : []),
      ...library.masters.map((master) => ({ master })),
      ...library.plates.map((plate) => ({ plate })),
      ...library.edits
        .filter((e) =>
          segment ? e.segment_id === segment.id : !act || act.segments.some((s) => s.id === e.segment_id),
        )
        .map((edit) => ({ edit })),
      ...items.map(({ item, kind }) => ({ gallery: gallery(item, kind, segment, media, original, act) })),
    ];
    // Append saved actor cutouts after the original entries to preserve existing offsets.
    const actor_shot_offset = records.length;
    for (const actor of people) {
      for (const shot of list(actor.actor_shots)) {
        if (!shot?.id) continue;
        const item = {
          role_id: actor.id, name: actor.name, id: shot.id,
          image_url: media(shot.image_url), transparent_background: shot.transparent_background === true,
        };
        for (const key of ['shot','angle','pose','gaze','expression','costume','lighting','action',
          'resolution','aspect_ratio','created_at','model_key']) {
          if (typeof shot[key] === 'string') item[key] = shot[key].slice(0, 300);
        }
        records.push({actor_shot:item});
      }
    }
    const start = Math.floor(a.content_offset ?? 0),
      limit = Math.min(200, Math.floor(a.content_length ?? 100));
    const entries = [];
    let size = 0;
    for (const entry of records.slice(start, start + limit)) {
      const length = JSON.stringify(entry).length;
      if (size + length > 90000) break;
      entries.push(entry);
      size += length;
    }
    requireValue(entries.length || start >= records.length, 'MASTER entry too large');
    return {
      ...summary,
      actor_shot_offset,
      actor_shot_count: records.length - actor_shot_offset,
      entries,
      next_offset: start + entries.length < records.length ? start + entries.length : null,
    };
  }
  requireValue(
    a.expected_revision &&
      row.updated_date === a.expected_revision &&
      (row.status === 'draft' || (row.status === 'published' && row.published_dossier_id)),
    'Check project revision and publication link',
  );
  if (a.fields?.montage) {
    const { action, chapter_id, segment_id, current_ids, shots } = a.fields.montage;
    const part = find(find(chapters, chapter_id).segments, segment_id);
    const prior = segmentEdits(library, segment_id);
    requireValue(
      prior.length === current_ids.length && prior.every((e, i) => e.id === current_ids[i]),
      'Read the exact montage before editing',
    );
    const trials = a.fields.montage.trials;
    requireValue(!trials || action === 'preview', 'Trials are only allowed in preview');
    const takes = new Map();
    for (const trial of trials ?? []) {
      find(orderedLines(part), trial.line_id);
      requireValue(!takes.has(trial.line_id), 'Duplicate trial');
      takes.set(trial.line_id, { ...trial, validated: true });
    }
    const edits = shots.map(({ id, scene_id, source_id, seconds, timing, ...options }) => {
      requireValue((seconds != null) != (timing != null), 'Choose either fixed or relative timing');
      const base = id ? find(prior, id) : {};
      return newEdit(scene_id, segment_id, source_id, timing ?? { seconds }, { ...base, ...options });
    });
    const next = saveMontage(row, chapter_id, segment_id, edits);
    const calculated = performanceTrack(edits, part, takes);
    const response = {
      segment_id,
      edit_ids: edits.map((e) => e.id),
      duration: calculated.clips.at(-1)?.end ?? 0,
    };
    if (action === 'preview')
      return {
        ...summary,
        ...response,
        preview: true,
        performance_duration: calculated.duration,
        starts: calculated.clips.map((c) => c.start),
        word_matches: calculated.clips.flatMap((c, i) => (c.aligned ? [i] : [])),
      };
    return persist({ next, montage: response });
  }
  if (a.fields?.plate) {
    const prepared = await preparePlate(row, a.fields.plate, user, helpers);
    if (prepared.response) return prepared.response;
    return persist(prepared, prepared.generated);
  }
  const act = find(chapters, m.chapter_id);
  const choices = masterScenes(act, library);
  const number = m.script_number;
  requireValue(
    number === undefined || (!m.scene_id && Number.isInteger(number)),
    'Choose scene_id or an integer script_number',
  );
  const matches = number ? choices.filter((s) => s.script_number === number) : [];
  requireValue(matches.length <= 1, 'Use scene_id to resolve duplicate scene numbers');
  const old = m.scene_id ? find(choices, m.scene_id) : matches[0];
  const scene = {
    ...old,
    chapter_id: act.id,
    ...(number ? { script_number: number } : {}),
    title: (m.scene_title ?? old?.title ?? '').trim(),
    segment_ids: unique(m.segment_ids ?? old?.segment_ids ?? []),
  };
  requireValue(scene.title, 'Supply scene_title for a new scene');
  for (const id of scene.segment_ids) find(act.segments, id);
  const linked = act.segments.find((s) => scene.segment_ids.includes(s.id));
  const base = m.master_id ? find(library.masters, m.master_id) : null;
  if(m.detail){
    requireValue(old?.master_ids.includes(base?.id),'Linked master required');
    return masterDetail(ctx,row,base,m,helpers);
  }
  const generating = ['quote', 'generate'].includes(m.action);
  if (m.action !== 'generate')
    requireValue(
      !['confirmed', 'request_id', 'max_credits', 'quote_id'].some((k) => Object.hasOwn(m, k)),
      'Payment fields only for generate',
    );
  let result, generated;
  if (m.action === 'reuse') {
    requireValue(
      base &&
        Object.keys(m).every((k) =>
          [
            'action',
            'chapter_id',
            'scene_id',
            'script_number',
            'scene_title',
            'segment_ids',
            'master_id',
          ].includes(k),
        ),
      'Reuse requires master_id without edits',
    );
    result = saveMaster(row, scene, base);
  } else {
    const draft = { ...base };
    delete draft.id;
    if (base) draft.parent_id = base.id;
    if (m.image) {
      const { source, asset_id, image_index, url, set_id } = m.image;
      const fields = {
        chapter: [],
        vault: ['asset_id'],
        assets_shop: ['asset_id', 'image_index'],
        upload: ['url'],
        set: ['set_id', 'url'],
      }[source];
      requireValue(
        Object.keys(m.image).every((k) => k === 'source' || fields.includes(k)),
        'Unexpected image field',
      );
      let image;
      if (source === 'chapter') image = media(act.master_reference_url);
      if (source === 'vault' && asset_id) [image] = await assets([asset_id], []);
      if (source === 'assets_shop' && asset_id) [image] = await assets([], [{ asset_id, image_index }]);
      if (source === 'set' && set_id && url) [image] = await setImages({ id: set_id, urls: [url] });
      if (source === 'upload' && media(url)) {
        const path = new URL(media(url)).pathname;
        const prefix = '/storage/v1/object/public/media/' + user.id + '/';
        if (path.startsWith(prefix) && /^[a-z0-9_-]+\.(jpg|jpeg|webp|png|avif)$/i.test(path.slice(prefix.length)))
          image = media(url);
      }
      requireValue(image, 'Choose an authorized image');
      if (image !== draft.image_url) delete draft.face_zones;
      Object.assign(draft, { source, image_url: image, source_prompt: '', position_x: 50, position_y: 50 });
    }
    const fallback = scene.title.split(/SC[ÈE]NE\s+\d+\s*[—:-]?\s*/i).at(-1) || scene.title;
    draft.title = (m.title ?? draft.title ?? fallback).trim();
    draft.direction = m.direction ?? draft.direction ?? '';
    for (const axis of ['position_x', 'position_y']) draft[axis] = m[axis] ?? draft[axis] ?? 50;
    for (const [key, rows] of [
      ['character_ids', people],
      ['location_ids', sets],
    ]) {
      draft[key] = unique(m[key] ?? draft[key] ?? linked?.[key] ?? []);
      for (const id of draft[key]) find(rows, id);
    }
    const selected = items.filter(({ item, kind }) => draft[kind + '_ids'].includes(item.id));
    const picks = new Map((m.references ?? []).map((p) => [p.item_id, p]));
    requireValue(picks.size === (m.references ?? []).length, 'Duplicate reference selection');
    const entries = [];
    for (const { item, kind } of selected) {
      const id = item.id;
      const g = gallery(item, kind, linked, media, original, act);
      const pick = picks.get(id);
      picks.delete(id);
      const previous = list(base?.references?.[id]);
      const urls = pick ? unique(pick.urls ?? []) : unique(base?.references?.[id] ?? g.selected);
      requireValue(
        urls.every((url) => media(url) && (g.urls.includes(url) || previous.includes(url))),
        'Reference outside gallery',
      );
      if (pick?.shop_images?.length) urls.push(...(await assets([], pick.shop_images)));
      requireValue(unique(urls).length <= 3, 'Select up to three images per item');
      const details =
        kind === 'character'
          ? { ...act.appearance_continuity?.[id], ...linked?.character_directions?.[id] }
          : { set: linked?.location_changes?.[id] };
      entries.push({
        id,
        label: (kind === 'character' ? 'Cast: ' : 'Set: ') + item.name,
        urls: unique(urls),
        details: Object.entries(details)
          .filter(([, v]) => typeof v === 'string' && v.trim())
          .map(([k, v]) => k + ': ' + v)
          .join('; '),
      });
    }
    requireValue(!picks.size, 'Reference item must be selected');
    draft.references = Object.fromEntries(entries.map((e) => [e.id, e.urls]));
    requireValue(!draft.image_url || media(draft.image_url), 'Unsupported MASTER image');
    const input = masterInput(draft, entries, draft.image_url);
    if (m.action === 'preview') return { ...summary, scene, draft, ...input };
    if (generating) {
      requireValue(
        input.references.length <= 14 && input.prompt.length <= 20000,
        'Limit MASTER to 14 images and 20000 prompt characters',
      );
      requireValue(draft.direction.trim() || entries.length, 'Add direction, cast or location');
      // Validate the entire proposed update before any provider request.
      saveMaster(row, scene, { ...draft, image_url: 'pending' });
      const price = await invoke('ai-price-quote', {
        service: 'generate-image',
        kind: 'image',
        input: { prompt: input.prompt, resolution: '2K', aspect_ratio: '16:9' },
      });
      const credits = Number(price?.credits);
      requireValue(Number.isFinite(credits) && credits > 0, 'No MASTER price available');
      const quote_id = createHash('sha256')
        .update(JSON.stringify([user.id, row.id, row.updated_date, scene, draft, input, price.model_key, credits]))
        .digest('hex');
      if (m.action === 'quote') return { ...summary, scene, draft, ...input, credits, quote_id };
      requireValue(
        m.confirmed === true && m.request_id && m.max_credits === credits && m.quote_id === quote_id,
        'Explicit approval and matching MASTER quote required',
      );
      generated = await invoke(
        'generate-image',
        { prompt: input.prompt, aspect_ratio: '16:9', model_key: price.model_key, max_credits: credits, resolution: '2K', reference_image_urls: input.references.map((r) => r.url) },
        m.request_id,
      );
      requireValue(media(generated?.file_url), 'Check generation in the studio before retrying');
      delete draft.face_zones;
      Object.assign(draft, {
        image_url: generated.file_url,
        source: 'generated',
        source_prompt: input.prompt,
        position_x: m.position_x ?? 50,
        position_y: m.position_y ?? 50,
      });
    }
    result = saveMaster(row, scene, draft);
  }
  return persist(result, generated);
  async function persist(result, generated) {
    const receipt = generated
      ? {
          file_url: generated.file_url,
          credit_cost: generated.credit_cost,
          balance_after: generated.balance_after,
        }
      : {};
    try {
      let q = owned(table().update({ production_settings: result.next.production_settings }))
        .eq('status', row.status)
        .eq('updated_date', a.expected_revision);
      if (row.status === 'published') q = q.eq('published_dossier_id', row.published_dossier_id);
      const saved = checked(await q.select('id,updated_date').maybeSingle());
      requireValue(saved, 'Project changed. Read again before saving.');
      if (result.montage) return { ...saved, saved: true, ...result.montage };
      const response = {
        ...saved,
        saved: true,
        scene: result.scene,
        ...(result.plate ? { plate: result.plate } : { master: result.master }),
        ...receipt,
      };
      if (JSON.stringify(response).length > 90000)
        return {
          ...saved,
          saved: true,
          scene_id: result.scene.id,
          ...(result.plate ? { plate_id: result.plate.id } : { master_id: result.master.id }),
          ...receipt,
        };
      return response;
    } catch (error) {
      if (!generated) throw error;
      return {
        ...receipt,
        id: row.id,
        saved: null,
        warning: 'Save unconfirmed. Read project and reuse file_url without regenerating.',
      };
    }
  }
}
