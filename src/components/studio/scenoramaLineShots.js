import { addShot } from './scenoramaMontageModel.js';
import { assertLinks, orderedLines } from './scenoramaSync.js';

const normalize = text => text.trim().replace(/\s+/g, ' ').replace(/[’‘]/g, "'").toLowerCase();
export const wordsOf = text => Array.from(text.matchAll(/\S+/gu), m => ({ word: m[0], start: m.index, end: m.index + m[0].length }));

// A scene can cover more than one segment. A speaker may repeat the same words.
// Only match lines in the linked segments, in reading order, without editing them.
export function scriptRows(text, segments) {
  const rows = text.split('\n').map(value => ({ value }));
  const lines = segments.flatMap(segment => orderedLines(segment).map(line => ({ segment, line })));
  let cursor = 0;
  for (const item of lines) {
    const needle = normalize(item.line.text);
    const start = rows.findIndex((row,i) => i >= cursor && (normalize(row.value) === needle ||
      (normalize(row.value) && needle.startsWith(normalize(row.value) + ' '))));
    if (start < 0) continue;
    let value = rows[start].value;
    let end = start;
    while (normalize(value) !== needle && needle.startsWith(normalize(value) + ' ') && end+1 < rows.length)
      value += '\n' + rows[++end].value;
    if (normalize(value) !== needle) continue;
    rows.splice(start, end-start+1, { value, ...item });
    cursor = start+1;
  }
  return rows;
}

export function selectedWords(text, start, end) {
  const words = wordsOf(text);
  const first = words.findIndex(w => w.end > start);
  const last = words.filter(w => w.start < end).length;
  return first >= 0 && first < last ? [first,last] : [0,words.length];
}

// Use relative timings as a fallback for takes without word timestamps.
function cue(words, i) {
  if (!i) return {};
  const word = words.slice(i,i+3).map(w => w.word).join(' ');
  return word.length <= 150 && /[\p{L}\p{N}]/u.test(word) ? { word } : {};
}

export function assignLineShot({ edits, segment, line, scene, source, master, first, last }) {
  const lines = orderedLines(segment);
  const index = lines.findIndex(b => b.id === line.id && b.text === line.text);
  const words = wordsOf(line.text);
  if (index < 0 || !Number.isInteger(first) || !Number.isInteger(last) ||
    first < 0 || last > words.length || first >= last || !scene.segment_ids.includes(segment.id) ||
    ![...scene.master_ids,...scene.plate_ids].includes(source.id)) throw Error('Invalid selection');
  assertLinks(edits,segment);
  const from = first/words.length, to = last/words.length;
  const linked = edits.filter(e => e.timing.line_id === line.id);
  const shot = (asset,a,b) => ({
    ...addShot(scene,segment.id,asset),
    timing:{line_id:line.id, from:a/words.length, to:b/words.length,...cue(words,a)},
  });
  const before = [], after = [];
  for (const e of linked) {
    const t = e.timing;
    if (t.to <= from) before.push(e);
    else if (t.from < from) before.push({...e,timing:{...t,to:from}});
    if (t.from >= to) after.push(e);
    else if (t.to > to) {
      const { word, ...rest } = t;
      after.push({...e,id:t.from < from ? crypto.randomUUID() : e.id,
        timing:{...rest,from:to,...cue(words,last)}});
    }
  }
  if (!linked.length && first) before.push(shot(master,0,first));
  if (!linked.length && last < words.length) after.push(shot(master,last,words.length));
  const replacement = shot(source,first,last);
  const next = edits.slice();
  const later = new Set(lines.slice(index+1).map(b => b.id));
  const at = linked.length ? edits.indexOf(linked[0]) : edits.findIndex(e => later.has(e.timing.line_id));
  next.splice(at < 0 ? edits.length : at,linked.length,...before,replacement,...after);
  assertLinks(next,segment);
  return {next, id:replacement.id};
}
