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

export function readScene(text, cast, from = 0, to = text.length) {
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
  let offset = 0,
    hasCues = false;
  for (const raw of text.split('\n')) {
    const start = offset;
    offset += raw.length + 1;
    if (start >= to) break;
    const selected = raw.slice(Math.max(0, from - start), to - start);
    let value = clean(raw);
    if (directionEnd) {
      const end = value.indexOf(directionEnd);
      if (end < 0) continue;
      value = value.slice(end + 1).trim();
      directionEnd = '';
      if (!value) continue;
    }
    if (!value) {
      if (current?.text || offset <= from) flush();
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
      hasCues = true;
      if (narrator.test(cue)) current = { type: 'narration', text: '' };
      else if (names.get(cue)) current = { type: 'dialogue', speaker_id: names.get(cue), text: '' };
      else if (offset > from) unknown.add(cue);
      if (current && colon >= 0 && selected) {
        const content = raw.slice(Math.max(raw.indexOf(':') + 1, from - start), to - start);
        current.text = clean(content)
          .replace(/\([^()]*\)|\[[^\]]*\]/g, ' ')
          .trim();
      }
      continue;
    }
    if (!selected.trim()) continue;
    if (!current) {
      if (/^[\p{Lu}][\p{Lu}\d .’'_-]{0,60}$/u.test((colon < 0 ? value : value.slice(0, colon)).trim()))
        unknown.add(cue);
      continue;
    }
    if (selected !== raw)
      value = clean(selected)
        .replace(/\([^()]*\)|\[[^\]]*\]/g, ' ')
        .trim();
    current.text = [current.text, value].filter(Boolean).join(' ');
  }
  flush();
  return { lines, unknown: [...unknown], hasCues };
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
  // Older segments can contain only the narration field. Recognize it
  // without discarding any unrelated manual work.
  const flat = key(lines.map((line) => line.text).join(' '));
  const legacy = key(segment.narration_text);
  if (!prior.length && legacy && ![flat, key(section.text), key(narrationOnly(lines))].includes(legacy))
    return { reason: 'protected' };
  // Recover a pasted script or a flattened transcript only if the text
  // matches and no take, edit or manual cut depends on these boundaries.
  const canCorrect = (b) =>
    !b.audio_url &&
    !b.audio_versions?.length &&
    !b.shot_breaks?.length &&
    !b.has_audio &&
    !b.audio_duration &&
    !b.voice &&
    !segment.narration_url &&
    !segment.audio_sequence?.length &&
    !segment.narration_versions?.length &&
    !segment.audio_versions?.length &&
    !edits.some((e) => e.timing?.line_id === b.id);
  if (
    prior.length &&
    prior.length < lines.length &&
    prior.every(canCorrect) &&
    [flat, key(section.text)].includes(key(prior.map((b) => b.text).join(' '))) &&
    !prior.some((b) => lines.some((line) => key(line.text) === key(b.text)))
  ) {
    return {
      added: lines.length,
      kept: 0,
      lines: lines.map((line) => ({ ...line, id: crypto.randomUUID() })),
    };
  }
  const out = [];
  let i = 0,
    added = 0,
    corrected = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const target = key(line.text);
    const prev = prior[i];
    // Recover consecutive cues accidentally joined in a single editable
    // block. Match whole words, never infer a boundary inside a take.
    if (prev && canCorrect(prev) && key(prev.text).startsWith(target + ' ')) {
      let end = index + 1;
      let phrase = target;
      while (end < lines.length && phrase.length < key(prev.text).length) {
        phrase += ' ' + key(lines[end++].text);
      }
      if (phrase === key(prev.text)) {
        out.push({ ...prev, ...line, speaker_id: line.speaker_id || '' });
        for (const cue of lines.slice(index + 1, end)) out.push({ ...cue, id: crypto.randomUUID() });
        added += end - index - 1;
        corrected++;
        i++;
        index = end - 1;
        continue;
      }
    }
    if (
      prev &&
      key(prev.text) === target &&
      canCorrect(prev) &&
      (prev.type !== line.type || (line.type === 'dialogue' && prev.speaker_id !== line.speaker_id)) &&
      lines.filter((candidate) => key(candidate.text) === target).length === 1
    ) {
      out.push({ ...prev, type: line.type, speaker_id: line.speaker_id || '' });
      i++;
      corrected++;
      continue;
    }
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
  if (!added && !corrected) return { reason: 'duplicate' };
  return { added, corrected, kept: prior.length - corrected, lines: out };
}

// A selection may start after a cue. Parse its context before clipping the words.
export function scriptSelection(text, cast, start, end) {
  if (end <= start) return { lines: [], unknown: [] };
  const result = readScene(text, cast, start, end);
  if (!result.hasCues && !result.unknown.length) {
    result.lines = text
      .slice(start, end)
      .split(/\r?\n/)
      .map(clean)
      .filter((s) => s && !/^(?:INT\b|EXT\b|SC[ÈE]NE\s+\d|ACTE?\s+\d|[(\[])/i.test(s))
      .map((value) => ({ type: 'narration', text: value }));
  }
  return {
    ...result,
    lines: result.lines.map((line, i) => ({ ...line, id: crypto.randomUUID(), order: i + 1 })),
  };
}

export function narrationOnly(lines) {
  return lines
    .filter((line) => line.type === 'narration')
    .map((line) => line.text)
    .join('\n');
}
