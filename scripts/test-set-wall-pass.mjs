import test from 'node:test';
import assert from 'node:assert/strict';
import {approveWall,blankWall,includeGroup,wallPassInput,wallRows} from '../src/lib/setWallPass.js';
import {compileGroup} from '../src/lib/setGroups.js';
import {confirmedConstruction} from '../src/lib/setReferenceSave.js';

const rows=wallRows([
  {id:'poster',name:'Poster',source_image_url:'master',bbox:[0,0,50,70],image_url:'poster.png'},
  {id:'door',name:'Door',image_url:'vault.png',anchor:'next to fireplace'}
],[{id:'door',name:'Door handle',image_url:'handle.png'}]);
const plan={ids:['poster'],boxes:{},views:{},directions:{},notes:''};
const source={ids:['poster','door'],boxes:{door:[[10,10,20,20]]},views:{door:['full']}};
const wall={label:'Reverse',stage:'architecture',fresh:true,current:null,description:'Dark oak'};
test('group and standalone selection share assets without master boxes or duplicates',()=>{
  const combined=includeGroup(plan,source);
  assert.deepEqual(combined.ids,['poster','door']);
  assert.deepEqual(combined.views,source.views);
  assert.deepEqual(combined.boxes,{});
  assert.equal(rows[2].id,'composition:door');
  assert.deepEqual(plan.ids,['poster']);
  const {zones}=compileGroup({...combined,source:blankWall},rows);
  assert.throws(()=>wallPassInput(wall,combined,zones,'4:3',''),/Incomplete/);
});
test('new reverse specifies geometry, letter and number without master anchors',()=>{
  const group={...plan,ids:['door'],boxes:{door:[[300,100,600,900]]}};
  const {zones}=compileGroup(group,rows);
  const request=wallPassInput(wall,group,zones,'4:3','');
  assert.equal(request.aspect_ratio,'16:9');
  assert.match(request.prompt,/180 degrees/);
  assert.match(request.prompt,/Dark oak/);
  assert.match(request.prompt,/"zone":1,"reference":"A"/);
  assert.doesNotMatch(request.prompt,/fireplace|poster/i);
});
test('approved passes preserve master, other angles, night and previous plans',()=>{
  const images=['master',null,null,'left','right'];
  const variants={Reverse:{night:'night',construction:{architecture:plan}}};
  const first=approveWall(images,variants,wall,{base:'master',url:'new'});
  assert.equal(first.variants.Reverse.construction.base,'current');
  assert.deepEqual(first.images,['master',null,'new','left','right']);
  const second=approveWall(first.images,first.variants,{...wall,stage:'decor',fresh:false,current:'new'},{base:'new',url:'next'});
  assert.equal(second.variants.Reverse.night,'night');
  assert.equal(second.variants.Reverse.previous[0].url,'new');
  assert.equal(second.variants.Reverse.passes.length,2);
  assert.equal(first.variants.Reverse.passes.length,1);
  assert.equal(images[2],null);
  second.variants.Reverse.construction.base='new';
  const third=approveWall(second.images,second.variants,{...wall,stage:'furniture',fresh:false,current:'next'},{base:'new',url:'third'});
  assert.equal(third.variants.Reverse.passes.at(-1).previous,'next');
  assert.equal(third.variants.Reverse.passes.at(-1).base,'new');
  assert.equal(approveWall(first.images,first.variants,wall,{base:'master',url:'late'}),null);
  assert.equal(confirmedConstruction(second.variants,{view_variants:variants}),false);
  assert.equal(confirmedConstruction(second.variants,{view_variants:second.variants}),true);
});
