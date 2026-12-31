import test from 'node:test';
import assert from 'node:assert/strict';
import {
  importTarget,
  prepareSceneImport,
  readScene,
} from '../src/components/studio/scenoramaSceneImport.js';

const cast = [
  { id: 'a', name: 'Léa' },
  { id: 'b', name: 'Alex' },
];
const text = `INT. STUDIO — SCÈNE 1
NARRATION
Le matin se lève.
Une fenêtre est ouverte.

(Elle entre.)

LEA
(À voix basse.)
Il est là ?

Un train passe au loin.

ALEX
OUI !

LÉA
Merci.`;
const section = { text };
const segment = { id: 's' };
const act = {
  id: 'act',
  segments: [segment, { id: 'two' }],
  source_excerpt: text + '\n\nSCENE 2\nALEX: Hello.',
};
test('Segment boundaries, explicit links and ambiguous targets', () => {
  assert.equal(importTarget(act, segment).text, text);
  const link = { chapter_id: 'act', script_number: 2, segment_ids: ['s'] };
  assert.equal(importTarget(act, segment, [link]).number, 2);
  assert.equal(importTarget(act, segment, [{ ...link, segment_ids: ['s', 'two'] }]), null);
  assert.equal(importTarget({ ...act, source_excerpt: text }, segment), null);
  assert.equal(importTarget({ ...act, source_excerpt: text + '\nSCÈNE 1' }, segment), null);
});
test('Cues, performance directions, uppercase speech and narration in order', () => {
  const { lines } = prepareSceneImport(section, cast, segment);
  assert.deepEqual(
    lines.map((x) => [x.type, x.speaker_id, x.text]),
    [
      ['narration', undefined, 'Le matin se lève. Une fenêtre est ouverte.'],
      ['dialogue', 'a', 'Il est là ?'],
      ['dialogue', 'b', 'OUI !'],
      ['dialogue', 'a', 'Merci.'],
    ],
  );
  assert.equal(new Set(lines.map((l) => l.id)).size, 4);
  assert.equal(readScene('NARRATOR: Opening.\nALEX (quietly): Hello.', cast).lines.length, 2);
  assert.equal(prepareSceneImport({ text: 'SAM\nA line.' }, cast, segment).reason, 'unknown');
});
test('Import only missing lines, keep IDs, takes, breaks and the original edit', () => {
  const take = {
    id: 'take',
    type: 'dialogue',
    speaker_id: 'a',
    text: 'Il est là ?',
    audio_url: 'voice',
    audio_duration: 3,
    shot_breaks: [1],
    order: 1,
  };
  const edits = [{ timing: { line_id: 'take', from: 0, to: 1 } }];
  const existing = { ...segment, narration_url: 'mix', text_boxes: [take] };
  const before = structuredClone({ existing, edits });
  const result = prepareSceneImport(section, cast, existing, edits);
  assert.equal(result.added, 3);
  assert.deepEqual(result.lines[1], take);
  assert.deepEqual({ existing, edits }, before);
  const saved = result.lines.map((b, i) => ({ ...b, order: i + 1 }));
  assert.equal(
    prepareSceneImport(section, cast, { ...existing, text_boxes: saved }, edits).reason,
    'duplicate',
  );
  assert.equal(
    prepareSceneImport(section, cast, { ...existing, text_boxes: [{ ...take, text: 'Different' }] }, edits)
      .reason,
    'protected',
  );
  assert.equal(prepareSceneImport(section, cast, { ...segment, narration_url: 'audio' }).reason, 'protected');
});
test('Keep narration split between recorded takes and retain repeated dialogue', () => {
  const take = { type: 'narration', audio_url: 'clip' };
  const prev = [
    { ...take, id: 'one', text: 'Le matin se lève.' },
    { ...take, id: 'two', text: 'Une fenêtre est ouverte.' },
  ];
  const result = prepareSceneImport({ text: text + '\n\nLEA\nMerci.' }, cast, {
    ...segment,
    text_boxes: prev,
  });
  assert.deepEqual(result.lines.slice(0, 2), prev);
  assert.equal(result.lines.filter((l) => l.text === 'Merci.').length, 2);
});

import { scriptSelection, narrationOnly } from '../src/components/studio/scenoramaSceneImport.js';
test('Selecting only spoken words preserves the speaker and excludes stage business', () => {
  const script = 'NARRATION\nDawn.\n\nALEX\n(Quietly.)\nCome here now.\n\nA door opens.\n\nLÉA\nNO!';
  const take = scriptSelection(script, cast, script.indexOf('here'), script.length);
  assert.deepEqual(
    take.lines.map((l) => [l.speaker_id, l.text]),
    [
      ['b', 'here now.'],
      ['a', 'NO!'],
    ],
  );
  const all = scriptSelection(script, cast, 0, script.length);
  assert.equal(narrationOnly(all.lines), 'Dawn.');
  assert.deepEqual(
    all.lines.map((l) => l.order),
    [1, 2, 3],
  );
});
test('Repair incorrect unrecorded speaker labels and pasted text, never change a linked take', () => {
  const lines = prepareSceneImport(section, cast, segment).lines;
  const incorrect = lines.map((b) => ({ ...b, type: 'narration', speaker_id: '' }));
  const fixed = prepareSceneImport(section, cast, { text_boxes: incorrect });
  assert.equal(fixed.corrected, 3);
  assert.equal(fixed.lines[1].speaker_id, 'a');
  assert.deepEqual(
    fixed.lines.map((b) => b.id),
    lines.map((b) => b.id),
  );
  assert.equal(
    prepareSceneImport(section, cast, { text_boxes: incorrect }, [{ timing: { line_id: incorrect[1].id } }])
      .reason,
    'protected',
  );
  const paste = { id: 'single', type: 'narration', text: lines.map((l) => l.text).join('\n') };
  assert.equal(prepareSceneImport(section, cast, { text_boxes: [paste] }).lines.length, 4);
  assert.equal(
    prepareSceneImport(section, cast, { text_boxes: [{ ...paste, audio_url: 'take' }] }).reason,
    'protected',
  );
});

test('Legacy narration and adjacent dialogue can be separated without touching another recorded block', () => {
  const lines = prepareSceneImport(section, cast, segment).lines;
  const legacy = prepareSceneImport(section, cast, { narration_text: lines[0].text });
  assert.equal(legacy.lines.length, 4);
  const joined = { ...lines[0], text: lines[0].text + '\n' + lines[1].text };
  const saved = { ...lines[2], audio_url: 'original' };
  const prev = { text_boxes: [joined, saved, lines[3]] };
  const result = prepareSceneImport(section, cast, prev);
  assert.deepEqual(
    result.lines.map((b) => b.text),
    lines.map((b) => b.text),
  );
  assert.equal(result.lines[1].speaker_id, 'a');
  assert.deepEqual(result.lines[2], saved);
  assert.equal(
    prepareSceneImport(section, cast, prev, [{ timing: { line_id: joined.id } }]).reason,
    'protected',
  );
});
