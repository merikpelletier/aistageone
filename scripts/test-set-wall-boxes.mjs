import test from 'node:test';
import assert from 'node:assert/strict';
import {orderedBoxes,transformBox} from '../src/lib/setWallBoxes.js';

test('drag respects all plan edges and retains the dimensions',()=>{
  const box=[500,100,720,900];
  assert.deepEqual(transformBox(box,'move',[600,300],[1000,1000]),[780,200,1000,1000]);
  assert.deepEqual(transformBox(box,'move',[600,300],[0,0]),[0,0,220,800]);
  assert.deepEqual(box,[500,100,720,900]);
});
test('corner drags keep opposite corners fixed and cannot invert the box',()=>{
  const box=[100,200,400,500];
  for(const [handle,result] of Object.entries({nw:[120,230,400,500],ne:[100,230,420,500],sw:[120,200,400,530],se:[100,200,420,530]}))
    assert.deepEqual(transformBox(box,handle,[10,10],[30,40]),result);
  assert.deepEqual(transformBox(box,'nw',[0,0],[800,900]),[390,490,400,500]);
});
test('wallpaper remains behind smaller overlapping boxes with indexes preserved',()=>{
  const order=orderedBoxes([{id:'door'},{id:'paper'}],{door:[[1,1,40,30],[100,100,300,900]],paper:[[0,0,1000,700]]});
  assert.deepEqual(order.map(({row,index})=>[row.id,index]),[['paper',0],['door',1],['door',0]]);
});
