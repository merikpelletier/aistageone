import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAuthorProject, scenoramaActs, prepareScenoramaPublication } from '../src/components/studio/authorStoryModel.js';
import { newMaster, newPlate, newScene, newProduction, newEdit, withProduction, translatedProduction } from '../src/components/studio/scenoramaProduction.js';

const roundTrip = project => normalizeAuthorProject(JSON.parse(JSON.stringify(project)));
function pilot() {
  const project = normalizeAuthorProject();
  project.chapters = scenoramaActs();
  const act = project.chapters[2];
  const segment = act.segments[2];
  segment.text_boxes = [{ id: 'line', text: 'Dites-moi, Madame Rose…', speaker_id: 'grave', audio_url: 'voice' }];
  segment.audio_sequence = [{ box_id: 'line', start: 0, end: 8 }];
  const master = newMaster({ image_url: 'dinner' });
  const plates = Array.from({ length: 6 }, (_, i) => newPlate(master.id, { image_url: 'image-' + i }));
  const scene = newScene(act.id, { segment_ids: [segment.id], master_ids: [master.id], plate_ids: plates.map(p => p.id) });
  const edits = [0, 1, 2, 0].map((p, i) => newEdit(scene.id, segment.id, plates[p].id,
    { line_id: 'line', from: i / 4, to: (i + 1) / 4 }, { camera: { start: { zoom: 1 + i / 4 } } }));
  edits.push(newEdit(scene.id, segment.id, master.id, { seconds: 2 }));
  return { project, production: { ...newProduction(), masters: [master], plates, scenes: [scene], edits } };
}

test('One voice, A-B-C-A, independent cameras and a fixed beat survive save and reload', () => {
  const { project, production } = pilot();
  const saved = withProduction(project, production);
  assert.equal(project.production_settings.scenorama.edits.length, 0);
  const loaded = roundTrip(saved);
  assert.deepEqual(loaded.production_settings.scenorama, production);
  assert.deepEqual(loaded.chapters, project.chapters);
  const { edits } = loaded.production_settings.scenorama;
  assert.equal(edits[0].source_id, edits[3].source_id);
  assert.notEqual(edits[0].camera.start.zoom, edits[3].camera.start.zoom);
  assert.equal(new Set(edits.map(e => e.id)).size, 5);
  assert.deepEqual(roundTrip(loaded), loaded);
});

test('Scenes can share plates across acts and be prepared before dialogue', () => {
  const { project, production } = pilot();
  const act = project.chapters[0];
  production.scenes.push(newScene(act.id, {
    segment_ids: act.segments.slice(0, 2).map(s => s.id), plate_ids: [production.plates[0].id],
  }));
  assert.deepEqual(roundTrip(withProduction(project, production)).production_settings.scenorama, production);
});

test('Reject broken references, duplicate IDs and invalid timing without altering the project', () => {
  for (const change of [
    p => p.plates.push(p.plates[0]), p => p.plates[0].master_id = 'missing',
    p => p.edits[0].source_id = 'missing', p => p.edits[0].timing.line_id = 'missing',
    p => p.edits[0].timing.from = 1, p => p.edits[4].timing.seconds = -1,
    p => p.scenes[0].segment_ids = [], p => p.version = 2,
  ]) {
    const { project, production } = pilot();
    change(production);
    assert.throws(() => withProduction(project, production));
    assert.deepEqual(project.production_settings.scenorama, newProduction());
  }
});

test('Translation remaps act, segment and role references without mutating the original', () => {
  const { production } = pilot();
  production.plates[0].face_zones = { source: 'image-0', roles: [{ id: 'grave' }] };
  const translated = translatedProduction(production, id => 'copy-' + id);
  assert.equal(translated.scenes[0].segment_ids[0], translated.edits[0].segment_id);
  assert.equal(translated.scenes[0].chapter_id, 'copy-' + production.scenes[0].chapter_id);
  assert.equal(translated.plates[0].face_zones.roles[0].id, 'copy-grave');
  assert.equal(production.plates[0].face_zones.roles[0].id, 'grave');
  assert.equal(translated.edits[0].source_id, translated.plates[0].id);
});

test('Legacy project remains opt-in and retains image, text, voice and character selections', () => {
  const chapters = scenoramaActs();
  const segment = chapters[0].segments[0];
  segment.comic_panels = [{ image_url: 'original', face_zones: { source: 'original', roles: [{id:'a',hidden:true}] } }];
  segment.text_boxes = [{ id:'old', text:'Hello', audio_url:'voice' }];
  chapters[0].source_excerpt = 'Original';
  const loaded = roundTrip({id:'legacy',chapters});
  assert.equal(loaded.production_settings.scenorama, undefined);
  assert.deepEqual(loaded.chapters, chapters);
  const prepared = prepareScenoramaPublication(loaded, [chapters[0].id]);
  assert.deepEqual(prepared.chapters[0].segments[0].comic_panels, segment.comic_panels);
});

import {
  addShot,
  atTime,
  layers,
  moveCut,
  pose,
  saveMontage,
  splitAt,
  track,
} from '../src/components/studio/scenoramaMontageModel.js';
test('Montage A-B-C-A reuses A, keeps independent cameras, and binds only the selected segment', () => {
  const { project, production } = pilot();
  const scene = production.scenes[0],
    segment = project.chapters[2].segments[2];
  const original = withProduction(project, { ...production, edits: [], scenes: [{ ...scene, segment_ids: [] }] });
  const edits = [0, 1, 2, 0].map((i) => addShot(scene, segment.id, production.plates[i], 2));
  edits[3].camera.end.zoom = 2.8;
  const result = roundTrip(saveMontage(original, scene.chapter_id, segment.id, edits));
  const lib = result.production_settings.scenorama;
  assert.equal(lib.edits[0].camera.end.zoom, 1);
  assert.equal(lib.edits[3].camera.end.zoom, 2.8);
  assert.equal(lib.edits[0].source_id, lib.edits[3].source_id);
  assert.equal(lib.plates.length, production.plates.length);
  assert.deepEqual(lib.scenes[0].segment_ids, [segment.id]);
  assert.deepEqual(result.chapters[2].segments[2].audio_sequence, segment.audio_sequence);
  assert.deepEqual(original.production_settings.scenorama.edits, []);
  assert.throws(() =>
    saveMontage(original, scene.chapter_id, segment.id, [{ ...edits[0], source_id: 'missing' }]),
  );
});
test('Montage split and trim preserve runtime, blend layers correctly and preload just the next source', () => {
  const { production } = pilot(),
    scene = production.scenes[0],
    id = scene.segment_ids[0];
  const shots = production.plates.slice(0, 3).map((p) => addShot(scene, id, p, 3));
  shots[0].camera.end.zoom = 3;
  const half = splitAt(track(shots, {}), 1.5, addShot(scene, id, production.masters[0]));
  assert.equal(half[0].camera.end.zoom, 2);
  assert.equal(half[1].timing.seconds, 1.5);
  assert.equal(pose(shots[0], 0.5).zoom, 2);
  const moved = moveCut(track(half, {}), 0, 1);
  moved[1].transition = 'dissolve';
  moved[2].transition = 'black';
  const clips = track(moved, {});
  assert.equal(clips.at(-1).end, 9);
  assert.equal(atTime(clips, 1), 1);
  assert.equal(atTime(clips, 9), 3);
  assert.deepEqual(
    layers(clips, 0.99).map((l) => l.alpha),
    [1, 0],
  );
  assert.deepEqual(
    layers(clips, 1.25).map((l) => l.alpha),
    [1, 0.5, 0],
  );
  assert.ok(layers(clips, 3.25).every((l) => l.alpha === 0));
  assert.equal(layers(clips, 12).length, 1);
  assert.equal(moveCut(clips, 0, 3), null);
  assert.equal(splitAt(clips, 1, shots[0]), null);
});
