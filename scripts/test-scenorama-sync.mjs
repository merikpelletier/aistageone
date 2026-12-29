import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertLinks,
  bindLine,
  relativeCut,
  unbindLine,
  performanceTrack,
  wordTime,
} from '../src/components/studio/scenoramaSync.js';
import { track, atTime, pose, layers } from '../src/components/studio/scenoramaMontageModel.js';
import { trailingSilence, wavFile, renderTakeMix } from '../src/components/studio/scenoramaVoice.js';

const segment = {
  text_boxes: [
    { id: 'g', speaker_id: 'grave', text: 'Dites-moi, Madame Rose…' },
    { id: 'r', speaker_id: 'rose', text: 'Monsieur !' },
  ],
  audio_sequence: [
    { box_id: 'g', start: 0, end: 8, pause_after: 0.5 },
    { box_id: 'r', start: 8.5, end: 10.5, pause_after: 0.25 },
  ],
};
const fixed = ['grave', 'rose', 'amelia', 'grave', 'rose'].map((source_id, i) => ({
  id: 'shot' + i,
  source_id,
  timing: { seconds: 2 },
  transition: 'cut',
  camera: { start: { zoom: 1 }, end: { zoom: 2 } },
}));
const edits = bindLine(bindLine(fixed, 0, 3, 'g'), 4, 4, 'r');
const take = (duration, extra = {}) => new Map([['g', { validated: true, duration, ...extra }]]);
const starts = (t) => t.clips.map((c) => c.start);
test('MIM 8 and 12 second takes, independent camera progress, no project or other role mutation', () => {
  const before = JSON.stringify({ segment, edits });
  assertLinks(edits, segment);
  assert.deepEqual(starts(performanceTrack(edits, segment)), [0, 2, 4, 6, 8.5]);
  const t = performanceTrack(edits, segment, take(12));
  assert.deepEqual(starts(t), [0, 3, 6, 9, 12.5]);
  assert.equal(t.duration, 14.75);
  assert.equal(t.cues[1].duration, 2);
  assert.equal(atTime(t.clips, 12.4), 3);
  assert.equal(pose(t.clips[1].edit, layers(t.clips, 4.5)[0].progress).zoom, 1.5);
  assert.deepEqual(starts(performanceTrack(edits, segment, take(10, { validated: false }))), [0, 2, 4, 6, 8.5]);
  assert.equal(JSON.stringify({ segment, edits }), before);
});
test('MIM phrase after hesitation, uncertain, omitted, repeated or reordered cues fall back safely', () => {
  const shots = structuredClone(edits);
  shots[2].timing.word = 'Madame Rose';
  const words = [
    { word: 'Madame,', start: 9.7 },
    { word: 'ROSE', start: 10.1 },
  ];
  const aligned = performanceTrack(shots, segment, take(12, { words }));
  assert.equal(aligned.clips[2].start, 9.7);
  assert.ok(aligned.clips[3].start > 9.7);
  assert.equal(aligned.clips[4].start, 12.5);
  for (const missing of [
    [],
    words.slice(0, 1),
    [...words, ...words],
    [words[0], { ...words[1], confidence: 0.25 }],
    [words[0], { ...words[1], start: 8 }],
  ]) {
    assert.equal(wordTime('Madame Rose', missing, 12), null);
    assert.equal(track(shots, segment, take(12, { words: missing }))[2].start, 6);
  }
  assert.equal(wordTime('Madame Rose', [{ word: 'Madame Rose', manual: true, start: 5 }], 12), 5);
});
test('MIM very short voices keep all cuts in order, fixed silence consumes the existing gap exactly once', () => {
  const short = track(edits, segment, take(0.08));
  assert.deepEqual(
    short.map((c) => c.start),
    [0, 0.02, 0.04, 0.06, 0.58],
  );
  const withBeat = [...edits.slice(0, 4), fixed[0], edits[4]];
  const trial = performanceTrack(withBeat, segment, take(12));
  assert.equal(trial.clips[4].duration, 2);
  assert.equal(trial.cues[1].start, 14);
  assert.equal(trial.duration, 16.25);
  assert.equal(performanceTrack(edits, segment, take(12, { trailing_silence: 0.4 })).cues[1].start, 12.1);
  assert.equal(performanceTrack(edits, segment, take(12, { trailing_silence: 1 })).cues[1].start, 12);
});
test('MIM provisional timing, precise relative trim, conversion to fixed shots and invalid order', () => {
  const provisional = performanceTrack(edits, { text_boxes: segment.text_boxes });
  assert.ok(provisional.cues.every((c) => c.provisional));
  const next = relativeCut(edits, 1, 0.3);
  assertLinks(next, segment);
  assert.equal(track(next, segment, take(12))[1].start, 3.6);
  assert.equal(relativeCut(edits, 1, 0.75), null);
  const detached = unbindLine(track(next, segment), 'g');
  assert.equal(detached[0].timing.seconds, 2.4);
  assert.equal(detached.at(-1).timing.line_id, 'r');
  assertLinks(edits.slice(1), segment);
  assert.throws(() => assertLinks([edits[0],edits[0]],segment));
  assert.throws(() => assertLinks([...edits.slice(4), ...edits.slice(0, 4)], segment));
  assert.throws(() => assertLinks([edits[0], fixed[0], ...edits.slice(1)], segment));
});
test('MIM local audio overlay keeps original PCM for untouched roles and leaves exactly one pause', async () => {
  const rate = 44100;
  const original = new Float32Array(rate * 3).fill(0.25);
  original.fill(-0.25, rate * 2);
  const samples = new Float32Array(rate * 2).fill(0.5);
  samples.fill(0, rate * 1.75);
  assert.equal(trailingSilence(samples), 0.25);
  const file = wavFile(original, rate);
  const part = {
    narration_url: 'data:audio/wav;base64,' + Buffer.from(await file.arrayBuffer()).toString('base64'),
    text_boxes: segment.text_boxes,
    audio_sequence: [
      { box_id: 'g', start: 0, end: 1 },
      { box_id: 'r', start: 2, end: 3 },
    ],
  };
  const { cues } = performanceTrack(edits, part, take(2, { samples, trailing_silence: 0.25 }));
  const old = globalThis.window;
  try {
    globalThis.window = {
      AudioContext: class {
        async decodeAudioData() {
          return {
            getChannelData: () => original,
            length: original.length,
            sampleRate: rate,
            numberOfChannels: 1,
          };
        }
        async close() {}
      },
    };
    const mixed = await renderTakeMix(part, cues, new AbortController().signal);
    const data = new Int16Array(await mixed.arrayBuffer(), 44);
    assert.equal(data.length, 3.75 * rate);
    assert.ok(data[0] > 16000);
    assert.equal(data[rate * 2], 0);
    assert.ok(data[rate * 2.75] < -8000);
  } finally {
    globalThis.window = old;
  }
});
