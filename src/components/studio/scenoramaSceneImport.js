import { scriptSections } from './scenoramaScript.js';

const key = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
const clean = (s) =>
  s
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*/g, '')
    .trim();

// Respect explicit production links. Only infer a number for a one-to-one act.
export function importTarget(act, segment, scenes = []) {
  const source = (act.source_excerpt || '').replace(/\r\n?/g, '\n').trim();
  const sections = scriptSections(source);
  const links = scenes.filter(
    (s) => s.chapter_id === act.id && s.segment_ids?.includes(segment.id) && Number(s.script_number) > 0,
  );
  const numbers = new Set(links.map((s) => Number(s.script_number)));
  const index = act.segments.findIndex((s) => s.id === segment.id);
  if (index < 0 || numbers.size > 1 || links.some((s) => s.segment_ids.length > 1)) return null;
  if (!sections.length) return source && act.segments.length === 1 ? { text: source, number: 1 } : null;
  if (
    !numbers.size &&
    (sections.length !== act.segments.length || sections.some((s, i) => s.number !== i + 1))
  )
    return null;
  const number = numbers.size ? [...numbers][0] : index + 1;
  const candidates = sections.filter((s) => s.number === number);
  return candidates.length === 1 ? candidates[0] : null;
}

export function readScene(text, cast) {
  const names = new Map();
  for (const c of cast) {
    const name = key(c.name);
    if (name) names.set(name, names.has(name) ? null : c.id);
  }
  const narrator = /^(NARRATION|NARRATEUR|NARRATRICE|NARRATOR|VOIX OFF|VOIX HORS CHAMP|VOICE OVER)$/;
  const lines = [],
    unknown = new Set();
  let current,
    directionEnd = '';
  const flush = () => {
    if (current?.text) lines.push(current);
    current = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    let value = clean(raw);
    if (directionEnd) {
      const end = value.indexOf(directionEnd);
      if (end < 0) continue;
      value = value.slice(end + 1).trim();
      directionEnd = '';
      if (!value) continue;
    }
    if (!value) {
      if (current?.text) flush();
      continue;
    }
    if (/^(?:INT\b|EXT\b|SC[ÈE]NE\s+\d|ACTE?\s+\d|FIN DE L.ACTE|NOIR\.|FADE OUT|CUT TO:)/i.test(value)) {
      flush();
      continue;
    }
    // Parenthetical performance notes stay in the original script only.
    value = value
      .replace(/\([^()]*\)|\[[^\]]*\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (/^[([]/.test(value)) {
      directionEnd = value[0] === '(' ? ')' : ']';
      continue;
    }
    if (!value) continue;
    const colon = value.indexOf(':');
    const cue = key(colon < 0 ? value : value.slice(0, colon));
    if (narrator.test(cue) || names.has(cue)) {
      flush();
      if (narrator.test(cue)) current = { type: 'narration', text: '' };
      else if (names.get(cue)) current = { type: 'dialogue', speaker_id: names.get(cue), text: '' };
      else unknown.add(cue);
      if (current && colon >= 0) current.text = value.slice(colon + 1).trim();
      continue;
    }
    if (!current) {
      if (/^[\p{Lu}][\p{Lu}\d .’'_-]{0,60}$/u.test((colon < 0 ? value : value.slice(0, colon)).trim()))
        unknown.add(cue);
      continue;
    }
    current.text = [current.text, value].filter(Boolean).join(' ');
  }
  flush();
  return { lines, unknown: [...unknown] };
}

// Reuse the original objects' IDs and all take/shot metadata. An uncertain
// match is a no-op, never an invitation to replace or append the whole script.
export function prepareSceneImport(section, cast, segment, edits = []) {
  if (!section) return { reason: 'choose' };
  const { lines, unknown } = readScene(section.text, cast);
  if (unknown.length) return { reason: 'unknown', unknown };
  if (!lines.length) return { reason: 'empty' };
  const boxes = segment.text_boxes || [];
  const prior = boxes
    .filter(
      (b) =>
        b.text?.trim() ||
        b.audio_url ||
        b.audio_versions?.length ||
        edits.some((e) => e.timing?.line_id === b.id),
    )
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (
    !prior.length &&
    (segment.narration_url || segment.audio_versions?.length || segment.narration_versions?.length)
  )
    return { reason: 'protected' };
  if (
    !prior.length &&
    segment.narration_text?.trim() &&
    key(segment.narration_text) !== key(lines.map((b) => b.text).join(' '))
  )
    return { reason: 'protected' };
  const out = [];
  let i = 0,
    added = 0;
  for (const line of lines) {
    const target = key(line.text);
    let joined = '',
      j = i;
    while (j < prior.length) {
      const b = prior[j];
      if (
        !b.text?.trim() ||
        b.type !== line.type ||
        (line.type === 'dialogue' && b.speaker_id !== line.speaker_id)
      )
        break;
      joined = key(joined + ' ' + b.text);
      if (!target.startsWith(joined)) break;
      j++;
      if (joined === target) break;
    }
    if (joined === target) {
      out.push(...prior.slice(i, j));
      i = j;
    } else {
      out.push({ ...line, id: crypto.randomUUID() });
      added++;
    }
  }
  if (i !== prior.length) return { reason: 'protected' };
  if (!added) return { reason: 'duplicate' };
  return { added, kept: prior.length, lines: out };
}
