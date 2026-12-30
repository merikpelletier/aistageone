import { performanceTrack } from './scenoramaSync.js';

export function scopeRange(item, act) {
  const first = act.segments.findIndex((s) => s.id === item.segment);
  if (first < 0) return [];
  if (item.scope === 'act') return act.segments;
  const last = item.scope === 'range' ? act.segments.findIndex((s) => s.id === item.until) : first;
  return act.segments.slice(first, Math.max(first, last) + 1);
}

// Keep durable anchors in the project. Publish only resolved times and playback fields.
export function resolveMix(lib, act, sid, track, items = lib?.soundtrack) {
  if (!items?.length || !act) return undefined;
  const lengths = new Map([[sid, track.duration]]);
  function length(s) {
    if (!lengths.has(s.id)) {
      const cuts = lib.edits.filter((e) => e.segment_id === s.id);
      lengths.set(s.id, performanceTrack(cuts, s).duration);
    }
    return lengths.get(s.id);
  }
  const tracks = [];
  for (const item of items) {
    const span = scopeRange(item, act);
    const i = span.findIndex((s) => s.id === sid);
    if (i < 0 || !/^https:\/\//i.test(item.url)) continue;
    const clip = item.scope === 'shot' && track.clips.find((c) => c.edit.id === item.shot);
    if (item.scope === 'shot' && !clip) continue;
    const origin = clip ? clip.start : -span.slice(0, i).reduce((total, s) => total + length(s), 0);
    const limit = clip ? clip.end : origin + span.reduce((total, s) => total + length(s), 0);
    const start = origin + item.start;
    const end = item.end > 0 ? Math.min(limit, origin + item.end) : limit;
    if (end <= start || end <= 0 || start >= track.duration) continue;
    const { id, url, volume, fadeIn, fadeOut, loop, duck } = item;
    const { sourceIn, sourceOut } = item;
    tracks.push({
      id,
      url,
      start,
      end,
      volume,
      fadeIn,
      fadeOut,
      loop,
      duck,
      ...(sourceIn ? { sourceIn } : {}),
      ...(sourceOut ? { sourceOut } : {}),
    });
  }
  return tracks.length ? { tracks, speech: track.cues.map(({ start, end }) => [start, end]) } : undefined;
}

export function mixPosition(item, time, length, speech) {
  const first = Math.max(0, item.sourceIn || 0);
  length = Math.min(length, item.sourceOut || Infinity) - first;
  if (!(length > 0)) return null;
  const elapsed = time - item.start;
  if (elapsed < 0 || time >= item.end || (!item.loop && elapsed >= length)) return null;
  const left = Math.min(item.end - time, item.loop ? Infinity : length - elapsed);
  let gain = Math.min(1, item.fadeIn ? elapsed / item.fadeIn : 1, item.fadeOut ? left / item.fadeOut : 1);
  if (item.duck) {
    for (const [start, end] of speech) {
      const distance = Math.max(0, start - time, time - end);
      if (distance < 0.18) gain = Math.min(gain, 0.35 + (0.65 * distance) / 0.18);
    }
  }
  return {
    offset: first + (item.loop ? elapsed % length : elapsed),
    volume: Math.max(0, Math.min(1, gain * item.volume)),
  };
}

export function scopeClock(item, act, sid, clip, duration, edits) {
  if (item.scope === 'shot') return { origin: clip.start, span: clip.duration };
  let origin = 0,
    span = 0;
  for (const segment of scopeRange(item, act)) {
    if (segment.id === sid) origin = -span;
    span +=
      segment.id === sid
        ? duration
        : performanceTrack(
            edits.filter((e) => e.segment_id === segment.id),
            segment,
          ).duration;
  }
  return { origin, span };
}

export function moveSound(item, target, span) {
  const start = Math.round(Math.max(0, Math.min(target, span - 0.01)) * 100) / 100;
  const end = item.end > 0 ? Math.round((item.end - item.start + start) * 100) / 100 : 0;
  return { start, end };
}
