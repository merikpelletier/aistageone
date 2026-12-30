import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAuthorProject, scenoramaActs } from '../src/components/studio/authorStoryModel.js';
import { masterInput, masterScenes, saveMaster } from '../src/components/studio/scenoramaMasterModel.js';
import { newProduction, newScene, translatedProduction } from '../src/components/studio/scenoramaProduction.js';

function pilot() {
  const chapters = scenoramaActs();
  chapters[0].source_excerpt =
    'INT. SALON — 20 H — SCÈNE 1 — LE TÉLÉPHONE\nFIN DE LA SCÈNE 1\nEXT. RUE — SCÈNE 2\nSCENE 3';
  chapters[0].master_reference_url = 'original';
  return normalizeAuthorProject({ id: 'old', chapters });
}

test('Suggest headings without assuming one segment per scene', () => {
  const [act] = pilot().chapters;
  const library = newProduction();
  const headings = masterScenes(act, library);
  assert.deepEqual(
    headings.map((s) => s.script_number),
    [1, 2, 3],
  );
  library.scenes.push(newScene(act.id, { ...headings[0], title: 'Renamed' }));
  const results = masterScenes(act, library);
  assert.equal(results.length, 3);
  assert.equal(results[0].title, 'Renamed');
  assert.deepEqual(results[0].segment_ids, []);
});

test('Two locations, reuse across acts, select original and reopen without altering the original script', () => {
  const project = pilot();
  const [a, b] = project.chapters;
  const scene = newScene(a.id, {
    title: 'Chambre et bureau',
    segment_ids: a.segments.slice(0, 2).map((s) => s.id),
  });
  const first = saveMaster(project, scene, { title: 'Chambre', image_url: 'image1' });
  const second = saveMaster(first.next, first.scene, { title: 'Bureau', image_url: 'image2' });
  const shared = saveMaster(second.next, newScene(b.id, { title: 'Suite' }), second.master);
  const variant = saveMaster(shared.next, shared.scene, {
    parent_id: second.master.id,
    image_url: 'image3',
    title: 'Nuit',
  });
  const restored = saveMaster(variant.next, variant.scene, second.master);
  const reloaded = normalizeAuthorProject(JSON.parse(JSON.stringify(restored.next)));
  assert.deepEqual(reloaded.chapters, project.chapters);
  assert.equal(project.production_settings.scenorama, undefined);
  const lib = reloaded.production_settings.scenorama;
  assert.equal(lib.masters.length, 3);
  assert.equal(lib.scenes.length, 2);
  assert.deepEqual(lib.scenes[0].master_ids, [first.master.id, second.master.id]);
  assert.deepEqual(lib.scenes[1].master_ids, [second.master.id, variant.master.id]);
  assert.equal(lib.scenes[1].active_master_id, second.master.id);
  assert.equal(lib.masters[1].image_url, 'image2');
  assert.equal(variant.next.production_settings.scenorama.scenes[0].active_master_id, second.master.id);
});

test('Do not overwrite a shared source or attach a missing reference', () => {
  const p = pilot(),
    s = newScene(p.chapters[0].id, { title: 'Salon' });
  const m = { image_url: 'one', title: 'Jour' };
  const r = saveMaster(p, s, m);
  assert.equal(saveMaster(r.next, r.scene, { ...r.master, image_url: 'other' }).master.image_url, 'one');
  assert.throws(() => saveMaster(p, s, { ...m, id: 'missing' }));
  assert.throws(() => saveMaster(p, s, { ...m, image_url: '' }));
  assert.throws(() => saveMaster(p, { ...s, segment_ids: ['bad'] }, m));
});

test('Reference manifest preserves order, combines shared URLs and remaps translated cast', () => {
  const input = masterInput(
    { direction: 'Rose left' },
    [
      { label: 'Set', urls: ['room'] },
      { label: 'Rose', urls: ['cast', 'room'] },
    ],
    'source',
  );
  assert.deepEqual(
    input.references.map((r) => r.url),
    ['source', 'room', 'cast'],
  );
  assert.match(input.prompt, /Reference 2: Set \/ Rose/);
  assert.match(input.prompt, /Rose left/);
  const lib = newProduction();
  lib.masters.push({ references: { r: ['url'] }, character_ids: ['r'] });
  assert.deepEqual(translatedProduction(lib, (id) => 'new-' + id).masters[0].references, { 'new-r': ['url'] });
});

test('Local text corrections preserve the source, frame and edits, including after reselection',()=>{
  const project=pilot(), act=project.chapters[0], segment=act.segments[0];
  const scene=newScene(act.id,{title:'Salon',segment_ids:[segment.id]});
  const first=saveMaster(project,scene,{title:'Salon',direction:'old',image_url:'original',position_x:24});
  const lib=first.next.production_settings.scenorama;
  lib.edits.push({id:'edit',segment_id:segment.id,scene_id:first.scene.id,source_id:first.master.id,timing:{seconds:3},camera:{start:{zoom:1.43}}});
  const result=saveMaster(first.next,first.scene,{...first.master,direction:'new',position_x:99},{updateText:true});
  const saved=result.next.production_settings.scenorama;
  assert.deepEqual(saved.masters,[{...first.master,direction:'new'}]);
  assert.deepEqual(saved.edits,lib.edits);
  assert.equal(lib.masters[0].direction,'old');
});
