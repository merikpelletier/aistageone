import {passDelivery} from '../src/lib/setPassDelivery.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {artSpec,placeAt,wallLayers,cutEdges} from '../src/lib/setWallArt.js';
import {wallPassInput} from '../src/lib/setWallPass.js';
import {runPass} from '../src/lib/setMasterPass.js';

test('only remove connected pale background, keeping enclosed lights',()=>{
  const pixels=new Uint8ClampedArray(5*5*4).fill(255);
  for(const i of [6,7,8,11,13,16,17,18])pixels[i*4]=12;
  assert.deepEqual(cutEdges(pixels,5,5,185),[1,1,3,3]);
  assert.equal(pixels[3],0);
  assert.equal(pixels[12*4+3],255);
  assert.equal(cutEdges(new Uint8ClampedArray(16).fill(255),2,2,185),null);
});
const door={id:'door',name:'Door',board:{url:'sheet'},image_url:'sheet'};
const group={ids:['door','slot','clear'],views:{},splits:{},free:{slot:{kind:'create',name:'New'},clear:{kind:'empty',name:'Clear'}},
  boxes:{door:[[40,100,260,800]],slot:[[500,100,800,800]],clear:[[880,100,995,900]]},directions:{slot:'carved oak bookshelf'}};
test('front image default and per-object crop and cutout choices',()=>{
  assert.deepEqual(artSpec(door,group).rect,[0,0,1/3,.5]);
  const spec=artSpec(door,{...group,views:{door:['back']},art:{door:{threshold:0}}});
  assert.equal(spec.threshold,0);
  assert.deepEqual(spec.rect,[2/3,0,1/3,.5]);
  const [l,t,r,b]=placeAt(door,1000,1000,.5);
  assert.equal(r,1000);assert.equal(b,1000);
  assert.ok(Math.abs((r-l)*16/(9*(b-t))-.5)<.01);
});
test('wall combines independent zones, explicit clearances and existing assets',()=>{
  const {zones,missing}=wallLayers(group,[door]);
  assert.deepEqual(missing,[]);
  assert.deepEqual(zones.map(z=>z.number),[1,2,3]);
  const wall={label:'Left',visual:true,fresh:true};
  const {prompt}=wallPassInput(wall,group,zones,'16:9','');
  for(const part of ['Image 2 is the binding','"sample":{"input":3','carved oak bookshelf','"action":"empty"'])assert.ok(prompt.includes(part));
  assert.throws(()=>wallPassInput(wall,{...group,directions:{}},zones,'16:9',''),/description/);
  const only={...group,ids:['slot']};
  assert.doesNotMatch(wallPassInput(wall,only,wallLayers(only,[]).zones,'16:9','').prompt,/Image 4/);
});
test('ordered visual inputs and no extra image generation',async()=>{
  const calls=[];
  const core={UploadFile:async({file})=>({file_url:file.name}),GenerateImage:async input=>{calls.push(input);return {file_url:'result'};}};
  const result=await runPass({prompt:'test'},'room',new Blob(),passDelivery([{number:1}],[],true),core,async()=>new Blob());
  assert.deepEqual(calls.map(c=>c.reference_image_urls),[['room','mockup.png','references-1.png']]);
  assert.equal(result.mockup,'mockup.png');
  assert.equal(result.board,'references-1.png');
});
