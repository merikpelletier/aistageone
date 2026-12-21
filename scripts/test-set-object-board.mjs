import test from 'node:test';
import assert from 'node:assert/strict';
import {boardGuides,boardInput,viewReferences} from '../src/lib/setObjectBoard.js';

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
