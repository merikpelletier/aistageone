import test from 'node:test';
import assert from 'node:assert/strict';
import {duplicateWallLayer,wallLayers} from '../src/lib/setWallArt.js';
import {wallPassInput} from '../src/lib/setWallPass.js';
import {passDelivery} from '../src/lib/setPassDelivery.js';
import {validBox} from '../src/lib/setInventory.js';

const library=[{id:'a',name:'Bookcase',image_url:'shelf',board:{url:'shelf'}}];
const original={ids:['a'],boxes:{a:[[40,80,350,910]]},views:{a:['front']},directions:{a:'upright'},art:{a:{threshold:185}},splits:{a:48}};

test('two placements share one unmarked reference and retain independent geometry',()=>{
  const next={...original,...duplicateWallLayer(original,'a','b')};
  assert.deepEqual(next.boxes.b,[[370,80,680,910]]);
  assert.deepEqual(next.views.a,next.views.b);
  assert.notEqual(next.views.a,next.views.b);
  assert.deepEqual(next.art.b,{threshold:185});
  next.boxes.b[0][2]=700;
  assert.equal(original.boxes.a[0][2],350);
  const {zones,layers}=wallLayers(next,library);
  assert.equal(zones.length,1);
  assert.equal(zones[0].entries.length,2);
  assert.equal(layers[1].name,'Bookcase (2)');
  const delivery=passDelivery(zones,[],true);
  assert.equal(delivery.pages.length,1);
  const {prompt}=wallPassInput({label:'Right',visual:true,fresh:true},next,zones,'16:9','',delivery);
  assert.equal(prompt.match(/"name":"Bookcase"/g).length,2);
  assert.ok(prompt.includes('[370,80,700,910]'));
});

test('copies of copies resolve the latest card after removal and save',()=>{
  const two={...original,...duplicateWallLayer(original,'a','b')};
  const three={...two,...duplicateWallLayer(two,'b','c')};
  const saved=JSON.parse(JSON.stringify({...three,ids:['c']}));
  assert.deepEqual(saved.copies.c,{source:'a',number:3});
  const {layers}=wallLayers(saved,[{...library[0],image_url:'latest'}]);
  assert.equal(layers[0].image_url,'latest');
  assert.deepEqual(wallLayers(saved,[]).missing,['c']);
  assert.equal(library.length,1);
});

test('all component boxes translate together inside plan bounds',()=>{
  const group={...original,boxes:{a:[[700,20,900,500],[900,50,995,400]]}};
  const next=duplicateWallLayer(group,'a','b');
  assert.ok(next.boxes.b.every(validBox));
  assert.equal(next.boxes.b[1][0]-next.boxes.b[0][0],200);
  assert.equal(duplicateWallLayer({...original,boxes:{}},'a','b'),null);
  assert.equal(duplicateWallLayer(original,'a','a'),null);
});
