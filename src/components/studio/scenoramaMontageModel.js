import { newEdit, withProduction } from './scenoramaProduction.js';

export const transitions = ['cut', 'dissolve', 'black'];
export const movements = ['static', 'gentle', 'zoom-in', 'zoom-out', 'custom'];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (n) => Math.round(n * 10000) / 10000;
export const segmentEdits = (lib, id) => lib.edits.filter((e) => e.segment_id === id);
export function track(edits, segment) {
  let cursor = 0;
  return edits.map((edit) => {
    const { seconds, line_id, from, to } = edit.timing;
    const line = segment.audio_sequence?.find((item) => item.box_id === line_id);
    const length = seconds ?? (line ? line.end - line.start : 4) * (to - from);
    const start = cursor;
    cursor = round(start + Math.max(0.001, length));
    return { edit, start, end: cursor, duration: cursor - start };
  });
}
export function atTime(clips, time) {
  const i = clips.findIndex((c) => c.end > time);
  return i < 0 ? clips.length - 1 : i;
}
export function framing(point = {}, fallback = { x: 50, y: 50, zoom: 1 }) {
  return { x: point.x ?? fallback.x, y: point.y ?? fallback.y, zoom: point.zoom ?? fallback.zoom };
}
export function pose(edit, progress) {
  const start = framing(edit.camera.start),
    end = framing(edit.camera.end, start);
  const t = clamp(progress, 0, 1),
    u = t * t * (3 - 2 * t);
  return Object.fromEntries(Object.keys(start).map((k) => [k, start[k] + (end[k] - start[k]) * u]));
}
export function addShot(scene, segmentId, source, seconds = 3) {
  const start = framing({ x: source.position_x, y: source.position_y });
  return newEdit(
    scene.id,
    segmentId,
    source.id,
    { seconds },
    { movement: 'static', fade: 0.5, camera: { start, end: { ...start } } },
  );
}
export function splitAt(clips, time, incoming) {
  const i = atTime(clips, time),
    c = clips[i];
  if (!c || time >= c.end) return [...clips.map((v) => v.edit), incoming];
  const before = round(time - c.start),
    after = round(c.end - time);
  if (before < 0.05 || after < 0.05 || !c.edit.timing.seconds) return null;
  const left = {
    ...c.edit,
    timing: { seconds: before },
    camera: { ...c.edit.camera, end: pose(c.edit, before / c.duration) },
  };
  return [
    ...clips.slice(0, i).map((v) => v.edit),
    left,
    { ...incoming, timing: { seconds: after } },
    ...clips.slice(i + 1).map((v) => v.edit),
  ];
}
export function moveCut(clips, index, time) {
  const a = clips[index],
    b = clips[index + 1];
  if (!a?.edit.timing.seconds || !b?.edit.timing.seconds) return null;
  const left = round(time - a.start),
    right = round(b.end - time);
  if (left < 0.05 || right < 0.05) return null;
  return clips.map(({ edit }, i) =>
    i === index || i === index + 1 ? { ...edit, timing: { seconds: i === index ? left : right } } : edit,
  );
}
// Only the incoming layer changes opacity in a dissolve. The outgoing
// layer stays opaque so black never bleeds through the blend.
export function layers(clips, time) {
  const i = atTime(clips, time),
    c = clips[i];
  if (!c) return [];
  const prev = clips[i - 1],
    next = clips[i + 1];
  const fade = Math.min(c.duration, c.edit.fade ?? 0.5);
  const p = fade ? clamp((time - c.start) / fade, 0, 1) : 1;
  const black = c.edit.transition === 'black',
    blend = c.edit.transition === 'dissolve';
  const result = [];
  if (prev && p < 1 && (black || blend))
    result.push({ clip: prev, alpha: black ? Math.max(0, 1 - 2 * p) : 1, progress: 1 });
  result.push({
    clip: c,
    alpha: black ? (prev ? Math.max(0, 2 * p - 1) : p) : blend && prev ? p : 1,
    progress: (time - c.start) / c.duration,
  });
  if (next) result.push({ clip: next, alpha: 0, progress: 0 });
  return result;
}
export function saveMontage(project, chapterId, segmentId, edits) {
  const lib = project.production_settings?.scenorama;
  const chapter = project.chapters.find((c) => c.id === chapterId);
  if (!lib || !chapter?.segments.some((s) => s.id === segmentId)) throw new Error('Unknown segment');
  const used = new Set();
  for (const e of edits) {
    const scene = lib.scenes.find((s) => s.id === e.scene_id);
    const old = lib.edits.find((item) => item.id === e.id);
    if (
      e.segment_id !== segmentId ||
      !scene ||
      scene.chapter_id !== chapterId ||
      (old && old.segment_id !== segmentId) ||
      !transitions.includes(e.transition) ||
      !movements.includes(e.movement ?? 'custom') ||
      (e.fade != null && (!Number.isFinite(e.fade) || e.fade < 0.05 || e.fade > 10)) ||
      ![e.camera.start ?? {}, e.camera.end ?? {}].every(
        (point) =>
          point &&
          Object.entries(framing(point)).every(
            ([key, v]) => Number.isFinite(v) && (key === 'zoom' ? v >= 1 && v <= 3.5 : v >= 0 && v <= 100),
          ),
      )
    )
      throw new Error('Invalid montage');
    used.add(scene.id);
  }
  const scenes = lib.scenes.map((s) =>
    used.has(s.id) && !s.segment_ids.includes(segmentId)
      ? { ...s, segment_ids: [...s.segment_ids, segmentId] }
      : s,
  );
  return withProduction(project, {
    ...lib,
    scenes,
    edits: [...lib.edits.filter((e) => e.segment_id !== segmentId), ...edits],
  });
}
