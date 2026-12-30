import test from 'node:test';
import assert from 'node:assert/strict';
import { directionFor, publishedDirection } from '../src/components/studio/scenoramaPlayback.js';
import { mixPosition } from '../src/components/studio/scenoramaMix.js';
const segments = ['a', 'b', 'c'].map((id) => ({
  id,
  narration_url: 'voice',
  status: 'approved',
  text_boxes: [{ id: 'line', text: 'hello', audio_duration: 5 }],
}));
const edits = segments.map((s) => ({
  id: 'cut' + s.id,
  segment_id: s.id,
  source_id: 'img',
  camera: {},
  transition: 'cut',
  timing: { line_id: 'line', from: 0, to: 1 },
}));
const base = {
  id: 'cue',
  title: 'private',
  url: 'https://example.org/a.wav',
  scope: 'shot',
  segment: 'b',
  shot: 'cutb',
  start: 1,
  end: 0,
  volume: 0.8,
  loop: true,
  duck: true,
  fadeIn: 1,
  fadeOut: 1,
};
function project(soundtrack) {
  return {
    chapters: [{ segments }],
    production_settings: {
      scenorama: { masters: [{ id: 'img', image_url: 'image' }], plates: [], edits, soundtrack },
    },
  };
}
test('No writes, image or voice changes. No private metadata in Webtoon', () => {
  const p = project([base]),
    before = structuredClone(p);
  const s = segments[1],
    d = publishedDirection(p, s);
  assert.deepEqual(d.clips, publishedDirection(project(), s).clips);
  assert.deepEqual(d.mix, directionFor(p, s).mix);
  assert(!JSON.stringify(d).includes('private'));
  assert.deepEqual(p, before);
  assert.equal(d.mix.tracks[0].end, 5);
  assert.equal(directionFor(p, segments[0]).mix, undefined);
  assert.equal(directionFor(project([{ ...base, shot: 'deleted' }]), s).mix, undefined);
});
test('Multi-segment and act offsets continue over cuts and stop at scope end', () => {
  const p = project([
    { ...base, scope: 'range', until: 'c' },
    { ...base, id: 'all', scope: 'act' },
  ]);
  assert.equal(directionFor(p, segments[0]).mix.tracks.length, 1);
  const { tracks } = directionFor(p, segments[2]).mix;
  assert.deepEqual(
    tracks.map((t) => [t.start, t.end]),
    [
      [-4, 5],
      [-9, 5],
    ],
  );
  assert.equal(mixPosition(tracks[0], 0, 3, []).offset, 1);
});
test('Fades, speech ducking, loop and seek boundaries', () => {
  const item = { ...base, end: 7 };
  assert.equal(mixPosition(item, 0, 3, []), null);
  assert.equal(mixPosition(item, 7, 3, []), null);
  assert.equal(mixPosition(item, 1.5, 3, []).volume, 0.4);
  assert.equal(mixPosition(item, 6.5, 3, []).volume, 0.4);
  assert.equal(mixPosition(item, 5, 3, [[4, 6]]).volume, 0.35 * 0.8);
  assert.equal(mixPosition({ ...item, loop: false }, 5, 3, []), null);
});
