import test from 'node:test';
import assert from 'node:assert/strict';
import {createGroup,compileGroup,groupInstructions,inside,groupBox,letter,suggestGroups,viewCells} from '../src/lib/setGroups.js';
import {confirmedGroups,refreshSetReferences,updatedSheet} from '../src/lib/setReferenceSave.js';

const left={id:'l',name:'Porte gauche',source_image_url:'room',image_url:'door',board:{url:'door'},bbox:[10,100,130,730]};
const right={...left,id:'r',name:'Porte droite',bbox:[780,94,899,732]};
const wall={...left,id:'w',name:'Papier peint',image_url:'paper',board:{url:'paper',type:'texture'},profile:{type:'texture',direction:'vertical',repeat:'both',scale:'15 cm'}};
const items=[left,right,wall];
const t=(_key,fr)=>fr;

test('Shared images use one numbered zone across disjoint locations, without continuity flags',()=>{
  const group=createGroup('Salon','room',['l','r','w']);
  const {zones}=compileGroup(group,items);
  assert.deepEqual(zones.map(z=>[z.number,z.code,z.rows.length]),[[1,'A',2],[2,'B',1]]);
  assert.deepEqual(zones[0].entries.map(e=>e.boxes),[[left.bbox],[right.bbox]]);
  const prompt=groupInstructions(group,zones,t);
  assert.match(prompt,/Zone 1 .* A .*Porte gauche, Porte droite/);
  assert.match(prompt,/Zone 2 .* B .*15 cm.*vertical.*deux axes/);
  assert.equal(letter(26),'AA');
  assert.equal(letter(702),'AAA');
});

test('Group overrides do not move other instances or change the source',()=>{
  const group=createGroup('A','room',['l','r']);
  group.boxes.l=[[10,20,55,90],[22,24,40,52]];
  group.views.l=['back','macro'];
  group.splits.l=67;
  const {zones:[z]}=compileGroup(group,items);
  assert.deepEqual(z.entries[0].boxes,group.boxes.l);
  assert.deepEqual(z.entries[1].boxes,[right.bbox]);
  assert.deepEqual(z.views.map(v=>v.key),['back','macro']);
  assert.equal(z.views[0].rect[3],.67);
  const [other]=compileGroup(createGroup('B','room',['l']),items).zones;
  assert.deepEqual(other.entries[0].boxes,[[10,100,130,730]]);
  assert.deepEqual(other.views.map(v=>v.key),['front']);
});

test('Support flat materials and raw images, avoiding fictitious angles',()=>{
  assert.deepEqual(viewCells(wall).map(c=>c.key),['pattern','detail','full']);
  assert.equal(viewCells(wall,61.5)[1].rect[0],.615);
  assert.deepEqual(viewCells({...left,board:null}).map(c=>c.key),['full']);
  assert.deepEqual(viewCells({...left,profile:wall.profile}).map(c=>c.key),['full']);
});

test('Changes to the shared image split a pair and missing cards remain visible',()=>{
  const g=createGroup('A','room',['r','l','unknown']);
  const result=compileGroup(g,[left,{...right,image_url:'other'}]);
  assert.deepEqual(result.missing,['unknown']);
  assert.equal(result.zones.length,2);
  assert.equal(compileGroup({...g,source:'new'},items).zones[0].entries[0].boxes.length,0);
});

test('Drag in either direction and suggest sets only for the current master',()=>{
  const rect=groupBox([420,500],[0,0]);
  assert.equal(inside(rect,left.bbox),true);
  assert.equal(inside(rect,right.bbox),false);
  const groups=suggestGroups([...items,{...left,id:'elsewhere',source_image_url:'other'}],'room',['S','D','F','M','L']);
  assert.deepEqual(groups.map(g=>g.ids),[['w'],['l','r']]);
});

test('Preserve zones, groups and notes across reference saves and protect concurrent edits',()=>{
  const g=createGroup('A','room',['l']);
  g.directions.l='Porte fermée';
  const previous={reference_sheet:{reference_groups:[g],zone_shots:[{id:'wide'}]}};
  const next=updatedSheet(previous.reference_sheet,items,[]);
  assert.ok(confirmedGroups([g],JSON.parse(JSON.stringify(next))));
  assert.deepEqual(next.zone_shots,[{id:'wide'}]);
  assert.equal(confirmedGroups([g],{reference_groups:[]}),false);
  assert.equal(refreshSetReferences(previous,{reference_sheet:{...next,reference_groups:[]}},[],[],true),null);
});
