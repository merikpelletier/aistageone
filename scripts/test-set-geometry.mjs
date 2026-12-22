import test from 'node:test';
import assert from 'node:assert/strict';
import {elevation,validGeometry,wallLevels,compositeEdges,edgeInstruction} from '../src/lib/setGeometry.js';
import {confirmedGeometry,refreshSetReferences} from '../src/lib/setReferenceSave.js';

const g={height:300,Left:500,Right:510,rail:100,door:210,crown:280};
test('Shared architectural heights map from floor to image coordinates',()=>{
  assert.deepEqual(wallLevels(g),{ceiling:0,floor:860,rail:573,door:258,crown:57});
  assert.deepEqual(wallLevels({ceiling:10,floor:20}),{ceiling:100,floor:800});
  assert.ok(validGeometry({})&&validGeometry(g));
  for(const patch of [{height:280},{door:90},{Right:-1},{ceiling:31},{floor:NaN}]){
    assert.equal(validGeometry({...g,...patch}),false);
  }
});
test('Wall constraints respect main view, exterior modes and previously approved work',()=>{
  assert.equal(elevation(g,'Hero'),'');
  for(const mode of ['entrance','rear'])assert.equal(elevation(g,'Reverse',mode),'');
  assert.match(elevation(g,'Left'),/width 500 cm/);
  assert.match(elevation(g,'Right'),/width 510 cm/);
  assert.match(elevation(g,'Reverse','auto'),/skip for exteriors/);
  assert.doesNotMatch(elevation(g,'Left','interior',true),/y=860/);
});
test('A conflicting remote change cannot silently replace geometry',()=>{
  const before={reference_sheet:{geometry:g}};
  assert.equal(confirmedGeometry(g,before.reference_sheet),true);
  assert.equal(confirmedGeometry(g,{}),false);
  assert.equal(refreshSetReferences(before,{reference_sheet:{geometry:{}}},[],[],false),null);
});
test('Only requested full height strips are clipped after drawing the original',()=>{
  const log=[];
  const ctx={canvas:{width:1000,height:600}};
  for(const name of ['drawImage','save','beginPath','rect','clip','restore'])ctx[name]=(...args)=>log.push([name,...args]);
  compositeEdges(ctx,'original','edited',6.5,3);
  assert.deepEqual(log,[['drawImage','original',0,0,1000,600],['save'],['beginPath'],['rect',0,0,65,600],['rect',970,0,30,600],['clip'],['drawImage','edited',0,0,1000,600],['restore']]);
  assert.doesNotMatch(edgeInstruction(5,0),/rightmost/);
  assert.doesNotMatch(edgeInstruction(0,5),/leftmost/);
});
test('Ceiling is hidden by default and remains configurable',()=>{
  assert.ok(validGeometry({ceiling:0}));
  assert.ok(!validGeometry({ceiling:-1}));
  assert.ok(!validGeometry({height:0}));
  assert.match(elevation({},'Right'),/Zero visible ceiling/);
  assert.match(elevation({ceiling:8},'Left'),/ceiling seam y=80/);
  assert.doesNotMatch(elevation({ceiling:8},'Left'),/Zero visible ceiling/);
});
