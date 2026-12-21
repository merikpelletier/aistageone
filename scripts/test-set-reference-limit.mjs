import test from 'node:test';
import assert from 'node:assert/strict';
import {planSetInputs,pageInstructions,prepareInputs} from '../src/lib/setReferenceLimit.js';
import {viewReferences} from '../src/lib/setObjectBoard.js';

test('29 placements with 19 boards fit beside the master with no omitted object or texture',async()=>{
  const guides=Array.from({length:29},(_,i)=>({name:'item '+i,image_url:'sheet'+(i%19),bbox:[i,10,i+25,50],
    profile:{type:i===18?'texture':'object'}}));
  const plan=planSetInputs(['master',...guides.map(g=>g.image_url)]);
  assert.deepEqual(plan.pages.map(p=>p.length),[1,1,1,1,1,1,1,1,2,2,2,2,2,2]);
  assert.deepEqual(plan.pages[0],['master']);
  const refs=await prepareInputs(plan,async(page,i)=>'pair'+i);
  assert.equal(refs.length,14);
  assert.equal(refs[0],'master');
  const {instruction}=viewReferences('master',[],guides,plan.locations);
  for(const guide of guides){
    const key=plan.locations.get(guide.image_url);
    const [page,tile=1]=String(key).split('.').map(Number);
    assert.equal(plan.pages[page-1][tile-1],guide.image_url);
    assert.ok(instruction.includes(JSON.stringify([key,guide.name,guide.bbox]).slice(0,-1)));
  }
  assert.match(instruction,/Surface samples/);
  assert.match(pageInstructions(plan),/REFERENCE KEY/);
});

test('At or below 14, no assembly or upload takes place',async()=>{
  for(const n of [0,1,13,14]){
    const urls=Array.from({length:n},(_,i)=>String(i));
    const plan=planSetInputs(urls);
    assert.equal(pageInstructions(plan),'');
    assert.deepEqual(await prepareInputs(plan,()=>assert.fail()),urls);
  }
});

test('All overflow pages fit within budget and preserve order',()=>{
  for(let n=15;n<=120;n++){
    const urls=Array.from({length:n},(_,i)=>'asset'+i);
    const plan=planSetInputs([...urls,urls[3],null]);
    assert.equal(plan.pages.length,14);
    assert.deepEqual(plan.pages[0],[urls[0]]);
    assert.deepEqual(plan.pages.flat(),urls);
    assert.equal(new Set(plan.locations.values()).size,n);
    assert.ok(pageInstructions(plan,urls.slice(1)).includes('Composition references'));
  }
});

test('An unavailable sheet or failed upload stops preparation',async()=>{
  const plan=planSetInputs(Array.from({length:20},(_,i)=>String(i)));
  await assert.rejects(prepareInputs(plan,async()=>null));
  await assert.rejects(prepareInputs(plan,async()=>{throw Error('unavailable');}));
});
