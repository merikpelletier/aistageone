// Performance data is derived. Takes and resolved seconds never enter the authored montage.
const positive = (n) => Number.isFinite(n) && n > 0;
const normal = (s) =>
  String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const round = (n) => Math.round(n * 1e8) / 1e8;
export function orderedLines(segment) {
  return (segment.text_boxes ?? [])
    .filter((b) => b.id && b.text?.trim())
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
export function wordTime(phrase, words, duration) {
  const key = normal(phrase);
  if (!key || !Array.isArray(words)) return null;
  const manual = words.find((w) => w?.manual && normal(w.word) === key);
  if (manual && positive(manual.start) && manual.start < duration) return manual.start;
  const tokens = words
    .filter((w) => !w?.manual)
    .flatMap((w) =>
      normal(w?.word ?? w?.text)
        .split(' ')
        .filter(Boolean)
        .map((token) => ({ ...w, token })),
    );
  const parts = key.split(' ');
  const matches = tokens.filter((_, i) => parts.every((token, k) => tokens[i + k]?.token === token));
  if (matches.length !== 1) return null;
  const first = matches[0],
    i = tokens.indexOf(first);
  if (
    tokens
      .slice(i, i + parts.length)
      .some(
        (v, k) =>
          !Number.isFinite(v.start) ||
          v.start < 0 ||
          v.start >= duration ||
          (k && v.start < tokens[i + k - 1].start) ||
          !(Number(v.confidence ?? v.probability ?? 1) >= 0.75),
      )
  )
    return null;
  return first.start;
}
export function assertLinks(edits, segment) {
  const lines = orderedLines(segment);
  let previous = -1;
  for (let i = 0; i < edits.length; i++) {
    const t = edits[i].timing;
    if (t.seconds != null) {
      if (t.word != null) throw new Error('Unexpected fixed word');
      continue;
    }
    const j = lines.findIndex((b) => b.id === t.line_id);
    const before = edits[i - 1]?.timing;
    if (
      j < 0 ||
      j < previous ||
      (j === previous && before?.line_id !== t.line_id) ||
      !Number.isFinite(t.from) || !Number.isFinite(t.to) || t.from < 0 || t.to > 1 ||
      (before?.line_id === t.line_id && t.from < before.to) ||
      !(t.to > t.from && t.to <= 1) ||
      (t.word != null && (typeof t.word !== 'string' || !t.from || !normal(t.word) || t.word.length > 150))
    )
      throw new Error('Invalid line order or cut');
    previous = j;
  }
}
export function bindLine(edits, first, last, lineId) {
  const selected = edits.slice(first, last + 1);
  if (first < 0 || !selected.length || !lineId || selected.some((e) => !positive(e.timing.seconds)))
    throw new Error('Select fixed shots');
  const total = selected.reduce((sum, e) => sum + e.timing.seconds, 0);
  let n = 0;
  return edits.map((e, i) => {
    if (i < first || i > last) return e;
    const from = n / total;
    n += e.timing.seconds;
    return { ...e, timing: { line_id: lineId, from, to: n / total } };
  });
}
export function unbindLine(clips, id) {
  return clips.map((c) =>
    c.edit.timing.line_id === id ? { ...c.edit, timing: { seconds: Math.max(0.05, round(c.duration)) } } : c.edit,
  );
}
function cuesFor(segment, takes) {
  const rows = segment.audio_stale
    ? []
    : (segment.audio_sequence ?? []).filter(
        (c) => Number.isFinite(c.start) && c.start >= 0 && positive(c.end - c.start),
      );
  const lines = orderedLines(segment);
  const exact = lines.length === rows.length && lines.every((b, i) => b.id === rows[i]?.box_id);
  let cursor = exact ? (rows[0]?.start ?? 0) : 0;
  return lines.map((b, i) => {
    const original = rows.find((c) => c.box_id === b.id);
    const take = takes.get(b.id);
    const real = take?.validated === true && positive(take.duration) ? take : null;
    const estimate = Math.max(1, b.text.trim().split(/\s+/).length / 2.5);
    const length =
      real?.duration ??
      (original ? original.end - original.start : positive(b.audio_duration) ? b.audio_duration : estimate);
    const gap =
      exact && rows[i + 1]
        ? rows[i + 1].start - original.end
        : (original?.pause_after ?? b.pause_after ?? (i < lines.length - 1 ? 0.35 : 0));
    // Silence already present at the tail of a validated voice counts toward the authored pause.
    const tail = positive(real?.trailing_silence) ? Math.min(length, real.trailing_silence) : 0;
    const pause = Number.isFinite(gap) ? Math.max(0, gap - tail) : 0;
    const start = cursor,
      end = start + length;
    cursor = end + pause;
    return {
      box_id: b.id,
      start,
      end,
      duration: length,
      pause_after: pause,
      original,
      take: real,
      provisional: !original && !real,
      words: real ? real.words : (original?.words ?? b.words),
    };
  });
}
function boundaries(group, cue) {
  const fallback = group.map((e) => e.timing.from * cue.duration);
  const anchors = group.map((e) => wordTime(e.timing.word, cue.words, cue.duration));
  if (anchors.every((v) => v == null)) return { points: [...fallback, cue.duration], used: new Set() };
  // Reject ambiguous/crossing cues. Interpolate the remaining cuts between reliable anchors.
  const points = [0];
  const used = new Set();
  const min = Math.min(0.05, cue.duration / (group.length * 2));
  let last = 0;
  for (let i = 1; i <= group.length; i++) {
    const value = i === group.length ? cue.duration : anchors[i];
    if (
      i < group.length &&
      (value == null || value < points[last] + min * (i - last) || cue.duration - value < min * (group.length - i))
    )
      continue;
    if (i < group.length) used.add(i);
    for (let k = last + 1; k < i; k++) {
      const fraction = (fallback[k] - fallback[last]) / ((fallback[i] ?? cue.duration) - fallback[last]);
      const target = points[last] + fraction * (value - points[last]);
      // Keep the exact fallback percentage whenever it fits the neighbouring word anchors.
      const low = points[k - 1] + min,
        high = value - min * (i - k);
      points[k] = fallback[k] >= low && fallback[k] <= high ? fallback[k] : Math.max(low, Math.min(high, target));
    }
    points[i] = value;
    last = i;
  }
  return { points, used };
}
export function performanceTrack(edits, segment, takes = new Map()) {
  const cues = cuesFor(segment, takes);
  const clips = [];
  let cursor = 0,
    delay = 0;
  for (let i = 0; i < edits.length;) {
    const edit = edits[i],
      t = edit.timing;
    const cue = t.line_id && cues.find((c) => c.box_id === t.line_id);
    if (!cue) {
      const duration = t.seconds ?? 4 * (t.to - t.from);
      const end = round(cursor + duration);
      clips.push({ edit, start: cursor, end, duration: end - cursor });
      cursor = end;
      i++;
      continue;
    }
    let j = i + 1;
    while (j < edits.length && edits[j].timing.line_id === t.line_id) j++;
    const group = edits.slice(i, j);
    // A fixed beat can cover the existing pause. Only its excess delays subsequent audio.
    if (cursor > cue.start + 1e-7) {
      const extra = cursor - cue.start;
      for (const later of cues.slice(cues.indexOf(cue))) {
        later.start += extra;
        later.end += extra;
      }
      delay += extra;
    }
    // Include both edges of unassigned passages in word alignment, without
    // creating any visual clips for them. Keep the original audio timeline.
    const cuts = [];
    const indices = group.map(({timing}, k) => {
      const previous = k ? group[k - 1].timing.to : 0;
      if (previous < timing.from) cuts.push({timing:{from:previous}});
      return cuts.push({timing}) - 1;
    });
    const last = group.at(-1).timing.to;
    if (last < 1) cuts.push({timing:{from:last}});
    const { points, used } = boundaries(cuts, cue);
    group.forEach((e, index) => {
      const k = indices[index];
      const start = round(cue.start + points[k]),
        end = round(cue.start + points[k + 1]);
      clips.push({ edit: e, start, end, duration: end - start, aligned: used.has(k) });
    });
    cursor = clips.at(-1).end;
    i = j;
  }
  const tail = cues.at(-1);
  const duration = Math.max(cursor, tail ? tail.end + tail.pause_after : 0);
  return { clips, cues, duration, delay };
}
export function relativeCut(edits, index, ratio) {
  const a = edits[index - 1]?.timing,
    b = edits[index]?.timing;
  if (!b?.line_id || a?.line_id !== b.line_id || a.to !== b.from || !(a.from < ratio && ratio < b.to)) return null;
  return edits.map((e, i) =>
    i === index - 1
      ? { ...e, timing: { ...a, to: ratio } }
      : i === index
        ? { ...e, timing: { ...b, from: ratio } }
        : e,
  );
}
