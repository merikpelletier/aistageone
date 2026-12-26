import test from 'node:test';
import assert from 'node:assert/strict';
import { countFaces, editFace, planFaces } from '../src/components/studio/scenoramaFaceZones.js';
import { normalizeSegment, prepareScenoramaPublication } from '../src/components/studio/authorStoryModel.js';

const box = { x: .25, y: .25, w: .5, h: .5 };
const start = { x: .75, y: .75 };
const characters = [{ id: 'a' }, { id: 'b' }];
const panel = { image_url: 'original', face_zones: { source: 'original',
  roles: [{id:'a', box}, {id:'b', hidden:true}] } };

test('Draw in reverse, resize and move without leaving the source image', () => {
  assert.deepEqual(editFace({mode:'draw', start}, box), box);
  assert.deepEqual(editFace({mode:'resize', box}, {x:2, y:.5}), {...box,w:.75,h:.25});
  assert.deepEqual(editFace({mode:'move', box, start}, {x:-1,y:1}), {...box,x:0,y:.5});
});
test('Ignore obsolete zones after replacing the master, removing a role or choosing an establishing shot', () => {
  assert.deepEqual(planFaces({...panel,image_url:'other'}, characters), []);
  assert.deepEqual(planFaces({...panel,frame_type:'establishing'}, characters), []);
  assert.deepEqual(planFaces(panel, [characters[1]]), [{id:'b',hidden:true}]);
});
test('Keep role links through normalization and publication, count only visible faces in active shots', () => {
  const segment = normalizeSegment({visual_format:'comic', character_ids:['a','b'],
    comic_panels:[panel,panel,panel],comic_panel_count:2},0);
  const project = {characters,chapters:[{id:'act',segments:[segment]}]};
  const prepared = prepareScenoramaPublication(JSON.parse(JSON.stringify(project)),['act']);
  assert.deepEqual(prepared.chapters[0].segments[0].comic_panels[0],panel);
  assert.deepEqual([...countFaces(prepared)], [['a',2]]);
  segment.visual_format = 'single';
  assert.deepEqual([...countFaces(project)], [['a',1]]);
});
