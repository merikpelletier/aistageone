import test from 'node:test';
import assert from 'node:assert/strict';
import {wallInventory,suggestWall,resolveWall,wallInstructions} from '../src/lib/setWallLayout.js';
import {planSetInputs} from '../src/lib/setReferenceLimit.js';
import {updateWall} from '../src/lib/setWalls.js';

const entry=(id,name,x=0)=>({id,name,image_url:'image'+id,bbox:[x,0,x+40,200]});
test('side suggestions isolate fixtures and use separate furniture and material layers',()=>{
  const inventory=wallInventory([
    entry(1,'porte mur gauche',80),entry(2,'tableau mur gauche',10),
    entry(3,'lampe murale foyer gauche'),entry(4,'lampe mural mur gauche',120),
    entry(5,'meubles d’appoint mur gauche',10),entry(6,'Canapé gauche'),
    entry(7,'Papier peint'),entry(8,'Fenêtre gauche'),entry(9,'Right door')
  ]);
  const layout=suggestWall(inventory,'Left');
  assert.deepEqual(layout.map(r=>r.key),['ref:2','ref:5','ref:1','ref:4','ref:6','ref:7']);
  assert.deepEqual(layout.map(r=>r.layer),['wall','below','wall','wall','front','surface']);
  assert.deepEqual(suggestWall(inventory,'Right').map(r=>r.key),['ref:9','ref:7']);
  assert.deepEqual(suggestWall(inventory,'Reverse').map(r=>r.key),['ref:7']);
  assert.equal(resolveWall(inventory,layout.slice(1)).invalid,true);
});
test('selection follows current images and missing references invalidate only their layout',()=>{
  const inventory=wallInventory([entry(1,'Left door')],[entry(1,'Lamp')]);
  const layout=[{key:'composition:1',layer:'wall'},{key:'ref:1',layer:'wall'}];
  inventory.get('ref:1').image_url='replacement';
  assert.equal(resolveWall(inventory,layout).rows[1].item.image_url,'replacement');
  inventory.delete('ref:1');
  assert.equal(resolveWall(inventory,layout).invalid,true);
  assert.equal(resolveWall(inventory,[]).invalid,false);
  const variants=updateWall({Left:{layout}},'Left','night','new','old');
  assert.deepEqual(variants.Left.layout,layout);
});
test('packed wall uses tile IDs and distinct placements for repeated images',()=>{
  const inventory=wallInventory(Array.from({length:20},(_,i)=>entry(i,'Left door '+i,i)));
  inventory.get('ref:1').image_url='image0';
  const {rows}=resolveWall(inventory,suggestWall(inventory,'Left'));
  const plan=planSetInputs(['master',...rows.map(r=>r.item.image_url)]);
  const text=wallInstructions(rows,plan.locations);
  assert.equal(plan.pages.length,14);
  assert.deepEqual(plan.pages[0],['master']);
  assert.ok(text.includes('[2,"Left door 0","wall",1'));
  assert.ok(text.includes('[2,"Left door 1","wall",2'));
  assert.ok(text.includes('["14.2","Left door 19","wall",20'));
});
