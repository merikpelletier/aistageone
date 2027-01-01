import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { actorRequest,addActorShot } from '../src/components/studio/scenoramaActorShots.js';
import { checkActorPng } from '../supabase/functions/generate-image/transparentPng.js';

const rose={id:'rose',name:'Rose',image_url:'face',active_look_reference_url:'dress'};
test('Actor request needs no master, dialogue, scene or set',()=>{
  const input=actorRequest(rose,{shot:'reaction',angle:'left',expression:'doute'},'dress');
  assert.deepEqual(input.reference_image_urls,['face','dress']);
  assert.match(input.prompt,/doute/);
  assert.equal(input.transparent_background,true);
  assert.equal(input.output_format,'png');
  assert.equal(input.resolution,'2K');
  assert.throws(()=>actorRequest(rose,{},'unrelated'));
});
test('Save once on the selected character only, without changing the source or accepting opaque output',()=>{
  const cast=[rose,{id:'adrian'}];
  const shot={id:'shot',image_url:'rose.png',transparent_background:true};
  const next=addActorShot(cast,'rose',shot);
  assert.equal(rose.actor_shots,undefined);
  assert.deepEqual(next[0].actor_shots,[shot]);
  assert.equal(next[1],cast[1]);
  assert.deepEqual(addActorShot(next,'rose',shot),next);
  assert.throws(()=>addActorShot(next,'absent',shot));
  assert.throws(()=>addActorShot(next,'rose',{...shot,transparent_background:false}));
});
test('Reject opaque, empty, fake checkerboard, interior hole, JPEG and truncated output',async()=>{
  const canvas=createCanvas(128,128),ctx=canvas.getContext('2d');
  const png=()=>new Blob([canvas.toBuffer('image/png')]);
  await assert.rejects(checkActorPng(png()));
  ctx.fillRect(0,0,128,128);
  await assert.rejects(checkActorPng(png()));
  ctx.fillStyle='white';
  for(let y=0;y<8;y++)for(let x=0;x<8;x++)if((x+y)%2)ctx.fillRect(x*16,y*16,16,16);
  await assert.rejects(checkActorPng(png()));
  ctx.clearRect(32,32,64,64);
  await assert.rejects(checkActorPng(png()));
  await assert.rejects(checkActorPng(new Blob([canvas.toBuffer('image/jpeg')])));
  await assert.rejects(checkActorPng(png().slice(0,-20)));
});
test('Accept real alpha with soft edges at production size',async()=>{
  const canvas=createCanvas(2048,2048),ctx=canvas.getContext('2d');
  ctx.beginPath();ctx.arc(1024,1024,800,0,2*Math.PI);ctx.fill();
  await checkActorPng(new Blob([canvas.toBuffer('image/png')]));
});
