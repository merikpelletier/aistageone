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

import {applyDesign,profileOf,designInput} from '../src/lib/setObjectBoard.js';

const wallpaper={type:'texture',scale:'25 cm',direction:'vertical',repeat:'horizontal'};
const left={...chair,id:'l'},right={...chair,id:'r',anchor:'right',board:{url:'board',crop:'right'}};
const change={image_url:'new',board:{url:'new',crop:'crop'},appearance:'rouge',profile:profileOf(left)};

test('Look edits preserve the current sheet and accept an optional style sample',()=>{
  const {prompt}=designInput(left,'',profileOf(left),{colors:'rouge'},'sample',true);
  for(const part of ['rouge','Image 2 is a style sample','exact grid','geometry'])assert.ok(prompt.includes(part));
});
test('Texture sheets use motif and detail with no object turnaround, even in camera instructions',()=>{
  const {prompt}=designInput(left,'',wallpaper,{},'',true);
  for(const part of ['25 cm','horizontal','vertical','square full sample','magnified detail'])assert.ok(prompt.includes(part));
  assert.doesNotMatch(prompt,/rear elevation|six equal cells/);
  const [converted,other]=applyDesign([left,right],left,{profile:wallpaper});
  assert.equal(other,right);
  assert.equal(converted.board,left.board);
  assert.equal(converted.image_url,left.image_url);
  const {instruction}=viewReferences('room',[],[converted]);
  assert.match(instruction,/25 cm/);
  assert.doesNotMatch(instruction,/turnaround/);
  assert.deepEqual(pasteObjectReference(copyObjectReference(converted),right).profile,wallpaper);
});
test('Shared edits are opt-in, preserve local crops and support switching back',()=>{
  const other={...chair,id:'x',image_url:'other'};
  assert.equal(applyDesign([left,right],left,change)[1],right);
  const [a,b,c]=applyDesign([left,right,other],left,change,true);
  assert.equal(a.image_url,b.image_url);
  assert.equal(b.board.crop,'right');
  assert.equal(b.anchor,'right');
  assert.equal(c,other);
  const [restored]=applyDesign([b],b,b.variants[0]);
  assert.equal(restored.image_url,right.image_url);
  assert.equal(restored.appearance,right.appearance);
  assert.equal(restored.variants[0].image_url,'new');
  assert.equal(restored.board.crop,'right');
});

test('Object sheet requests exactly the selected views in all 63 non-empty combinations',()=>{
  const angles={front:'front elevation',left:'left profile',rear:'rear elevation',right:'right profile',three:'three-quarter',macro:'macro'};
  for(let mask=1;mask<64;mask++){
    const ids=Object.keys(angles).filter((_,i)=>mask & (1<<i));
    const input=designInput(chair,'',profileOf(chair),{},'',false,ids);
    assert.equal(input.resolution,'2K');
    assert.equal(input.aspect_ratio,'3:2');
    for(const [key,text] of Object.entries(angles))assert.equal(input.prompt.includes(text),ids.includes(key));
    if(mask!==63)assert.doesNotMatch(input.prompt,/six equal cells|First five views/);
  }
  assert.throws(()=>boardInput(chair,'',true,[]));
});
test('Selection applies to new object sheets only',()=>{
  assert.doesNotMatch(designInput(chair,'',profileOf(chair),{colors:'blue'},'sample',false,['front']).prompt,/rear elevation/);
  for(const [profile,adjust] of [[{type:'texture'},false],[profileOf(chair),true]]){
    const args=[chair,'',profile,{},'',adjust];
    assert.deepEqual(designInput(...args,['front']),designInput(...args));
  }
});
