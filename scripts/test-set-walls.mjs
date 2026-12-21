import test from 'node:test';
import assert from 'node:assert/strict';
import {addSetImage,wallSlots,wallName,wallCount,updateWall,savedViews} from '../src/lib/setWalls.js';

test('The main view, two walls and reverse keep the existing project slot contract',()=>{
  const images=['main','oldWide','reverse','left','right','detail','day','night'];
  assert.deepEqual(wallSlots.map(i=>images[i]),['main','left','right','reverse']);
  assert.equal(wallCount(images),4);
  assert.equal(wallCount(['main','oldWide',null,'left',null,'detail','day','night']),2);
  assert.deepEqual(savedViews(images).map(v=>v.url),images);
  assert.deepEqual(savedViews(['main',null,null,'left']).map(v=>v.role),['Hero / Establishing','Left']);
});
test('New imports fill the four primary views first without overwriting additional references',()=>{
  const original=['main','oldWide'];
  const next=['left','right','reverse'].reduce(addSetImage,original);
  assert.deepEqual(next,['main','oldWide','reverse','left','right']);
  assert.deepEqual(original,['main','oldWide']);
  assert.deepEqual(addSetImage([],'first'),['first']);
});
test('Changing day or night preserves previous images and other walls',()=>{
  const initial={Left:{night:'beforeNight'},Right:{night:'other'}};
  const updated=updateWall(initial,'Left','day','new','before');
  const night=updateWall(updated,'Left','night','newNight','beforeNight');
  assert.deepEqual(night.Left.previous,[{time:'day',url:'before'},{time:'night',url:'beforeNight'}]);
  assert.equal(night.Left.day,'new');
  assert.equal(initial.Left.night,'beforeNight');
  assert.equal(night.Right,initial.Right);
});
test('The four labels use the bilingual dictionary',()=>{
  const labels=['Hero','Left','Right','Reverse'];
  assert.deepEqual(labels.map(k=>wallName(k,(_,text)=>text.fr)),['Plan principal','Mur gauche','Mur droit','Contrechamp']);
  assert.deepEqual(labels.map(k=>wallName(k,(_,text)=>text.en)),['Main view','Left wall','Right wall','Reverse']);
});
