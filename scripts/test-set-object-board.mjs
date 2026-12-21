import test from 'node:test';
import assert from 'node:assert/strict';
import {boardGuides,boardInput,viewReferences,copyObjectReference,pasteObjectReference} from '../src/lib/setObjectBoard.js';

const chair={name:'Fauteuil',appearance:'velours vert',dimensions:'large',bbox:[5,20,350,700],
  continuity:true,source_image_url:'room',image_url:'board',board:{url:'board',crop:'crop'}};

test('One 2K request describes the object, inferred back and six cells',()=>{
  const input=boardInput(chair,'  Dos uni  ');
  assert.equal(input.resolution,'2K');
  assert.equal(input.aspect_ratio,'3:2');
  for(const text of ['velours vert','Fauteuil','Dos uni','six equal cells','rear elevation','left profile','right profile','macro','5,20,350,700'])
    assert.ok(input.prompt.includes(text));
});
test('Only accepted sheets for this room with continuity enabled guide new camera views',()=>{
  const sheet={extracted_elements:[chair,{...chair,continuity:false},{...chair,source_image_url:'other'},{...chair,image_url:'edited'},{...chair,board:null}]};
  assert.deepEqual(boardGuides(sheet,'room'),[chair]);
  assert.deepEqual(boardGuides(null,'room'),[]);
});
test('Composition and angle references retain order without duplicating an accepted board',()=>{
  const {refs,instruction}=viewReferences('room',['table','board'],[chair]);
  assert.deepEqual(refs,['room','table','board']);
  assert.ok(instruction.includes('[3,"Fauteuil"'));
  assert.deepEqual(viewReferences('room',[],[chair]).refs,['room','board']);
  assert.deepEqual(viewReferences('room',['table'],[]),{refs:['room','table'],instruction:''});
});

test('Repeat a board across different positions without mutating the source',()=>{
  const left={...chair,id:'left',name:'Fauteuil gauche',role:'furniture'};
  const right={...chair,id:'right',name:'Fauteuil droit',image_url:'rightCrop',board:null,
    bbox:[700,100,900,800],anchor:'fenêtre',orientation:'ouest',distance:'1 m'};
  const copy=copyObjectReference(left);
  const pasted={...right,...pasteObjectReference(copy,right)};
  assert.equal(pasted.board.crop,'rightCrop');
  assert.equal(pasted.image_url,left.image_url);
  for(const key of ['id','name','bbox','anchor','orientation','distance','source_image_url','continuity'])
    assert.deepEqual(pasted[key],right[key]);
  pasted.board.notes='finition mate';
  assert.equal(copy.board.notes,undefined);
  assert.equal(left.board.notes,undefined);
  const view=viewReferences('room',[],[left,pasted]);
  assert.deepEqual(view.refs,['room','board']);
  assert.ok(view.instruction.includes('Fauteuil droit')&&view.instruction.includes('Fauteuil gauche'));
  assert.throws(()=>pasteObjectReference(copy,left));
});
test('Pasting a plain reference clears a previous board and keeps a separate copy',()=>{
  const plain=copyObjectReference({id:'a',image_url:'plain',appearance:'pin'});
  const patch=pasteObjectReference(plain,{...chair,id:'b'});
  assert.equal(patch.board,null);
  assert.equal(patch.image_url,'plain');
  assert.equal(patch.appearance,'pin');
  assert.equal(patch.dimensions,chair.dimensions);
});
