// A written scene can span several segments. Only explicit numbers or text
// matches locate it in the script; segment numbers are never scene numbers.
export const sceneHeading = /^(?:(?:INT|EXT)\b.*?\s+)?SC[ÈE]NE\s+(\d+)\b/i;
const heading = line => line.trim().replace(/^#{1,6}\s+/, '');
const clean = s => s.trim().replace(/\s+/g, ' ').replace(/[’‘]/g, "'").toLowerCase();

export function scriptSections(text) {
  const lines = text.split(/\r?\n/);
  const starts = [];
  lines.forEach((line, index) => {
    const match = heading(line).match(sceneHeading);
    if (match) starts.push({ number: Number(match[1]), index });
  });
  return starts.map(({ number, index }, i) => ({
    number, text: lines.slice(index, starts[i + 1]?.index).join('\n').trim(),
  }));
}

function segmentLines(segment) {
  const lines = (segment.text_boxes || []).filter(b => b.text?.trim())
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (lines.length) return lines;
  return segment.narration_text?.trim() ? [{ text: segment.narration_text }] : [];
}

export function lineStyle(line) {
  const value = heading(line);
  if (/^(INT|EXT)\b[. /]|^SC[ÈE]NE\s+\d+|^ACT[E]?\s+\d+/i.test(value)) return 'heading';
  if (/^[([]/.test(value)) return 'direction';
  if (/^(NARRATION|NARRAT(EUR|RICE|OR)|VOIX (OFF|HORS CHAMP))\b/i.test(value)) return 'narration';
  if (/^\p{Lu}[^\p{Ll}]{0,90}$/u.test(value)) return 'speaker';
  return 'text';
}

// Recover the original cues and stage directions for unnumbered writing.
// Advance through the act in order so repeated short lines stay in context.
function excerpts(text, segments, selected) {
  const blocks = text.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  const normalized = blocks.map(clean);
  let cursor = 0;
  const parts = [];
  for (const segment of segments) {
    const lines = segmentLines(segment);
    const wanted = selected.includes(segment);
    if (!lines.length && wanted) return '';
    let first;
    for (const line of lines) {
      const needle = clean(line.text);
      const at = normalized.findIndex((s, i) => i >= cursor && (s === needle || s.endsWith(' ' + needle)));
      if (at < 0) {
        if (wanted) return '';
        continue;
      }
      first ??= at;
      cursor = at + 1;
    }
    if (!wanted) continue;
    while (first > 0 && (lineStyle(blocks[first - 1]) === 'direction' ||
      (!blocks[first - 1].includes('\n') && lineStyle(blocks[first - 1]) !== 'text'))) first--;
    let end = cursor;
    while (end < blocks.length && lineStyle(blocks[end]) === 'direction') end++;
    parts.push({ first, end });
  }
  const result = [];
  let last = 0;
  for (const { first, end } of parts) {
    result.push(...blocks.slice(Math.max(first, last), end));
    last = end;
  }
  return result.join('\n\n');
}

export function sceneScript(act, scene, fallbackId, cast, dialogue = 'Dialogue') {
  const text = (act.source_excerpt || '').replace(/\r\n?/g, '\n').trim();
  const sections = scriptSections(text);
  const numbered = sections.find(s => s.number === Number(scene?.script_number));
  const segments = act.segments || [];
  const ids = scene?.segment_ids?.length ? scene.segment_ids : [fallbackId];
  const selected = segments.filter(s => ids.includes(s.id));
  const names = new Map(cast.map(c => [c.id, c.name]));
  const render = items => items.flatMap(segment => segmentLines(segment).map(line => {
    const cue = line.type === 'dialogue' ? names.get(line.speaker_id) || dialogue : 'NARRATION';
    return cue.toUpperCase() + '\n' + line.text.trim();
  })).join('\n\n');
  const full = text || render(segments);
  if (numbered) return { current: numbered.text, full, sections, mode: 'scene' };
  const linked = selected.flatMap(segmentLines);
  if (linked.length && sections.length) {
    const matches = sections.filter(s => {
      const body = clean(s.text);
      return linked.every(line => body.includes(clean(line.text)));
    });
    if (matches.length === 1) return { current: matches[0].text, full, sections, mode: 'scene' };
  }
  const current = (text && selected.length && excerpts(text, segments, selected)) || render(selected);
  return { current: current || full, full, sections, mode: current ? 'segments' : 'act' };
}
