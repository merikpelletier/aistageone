import test from 'node:test';
import assert from 'node:assert/strict';
import {materialInventory,resolveMaterials,editMaterial,materialPlan,materialPrompt} from '../src/lib/setMaterials.js';
import {confirmedMaterials,refreshSetReferences} from '../src/lib/setReferenceSave.js';
import {passDelivery,deliverPass} from '../src/lib/setPassDelivery.js';

const shared={shared:{walls:{id:'pattern'},floor:{description:'parquet'}}};
const library=[{id:'pattern',image_url:'wallpaper',profile:{type:'texture'}}];
test('view overrides inherit unrelated finishes and can be cleared or reset',()=>{
  const override=editMaterial(shared,'Left','floor',{url:'stone'});
  assert.equal(resolveMaterials(override,'Left',library)[1].url,'stone');
  assert.equal(resolveMaterials(override,'Reverse',library)[1].description,'parquet');
  assert.equal(resolveMaterials(override,'Left',library)[0].url,'wallpaper');
  assert.deepEqual(editMaterial(override,'Left','floor',undefined),shared);
  assert.equal(resolveMaterials(editMaterial(override,'Left','walls',{}),'Left',library).length,1);
  assert.equal(resolveMaterials(shared,'Right',[]).length,1);
});
test('material changes are checked on save and conflict with outdated drafts',()=>{
  const data={reference_sheet:{materials:shared}};
  assert.ok(confirmedMaterials(shared,data.reference_sheet));
  assert.equal(refreshSetReferences(data,{reference_sheet:{}},[],[],true),null);
});
test('all views retain the master first, use correct sample positions and deduplicate',()=>{
  const m=resolveMaterials(shared,'Hero',library);
  const plan=materialPlan(['master','wallpaper',...Array.from({length:24},(_,i)=>'url'+i)],m);
  assert.equal(plan.pages.length,14);
  assert.deepEqual(plan.pages[0],['master']);
  assert.equal(plan.pages.flat().filter(x=>x==='wallpaper').length,1);
  assert.ok(materialPrompt(m,plan.locations).includes('parquet'));
  assert.equal(materialPrompt([],plan.locations),'');
});
test('29 clean assets and five finish images fit in the 14-input limit',async()=>{
  const refs=Array.from({length:29},(_,i)=>({number:i+1}));
  const materials=Array.from({length:5},(_,i)=>({url:'finish'+i,surface:'material'}));
  const delivery=passDelivery(refs,materials,true);
  assert.equal(delivery.positions.size,29);
  assert.equal(delivery.pages.flat().length,29);
  assert.match(delivery.instruction,/"sampleInput":14/);
  let sent;
  await deliverPass({},'room',new Blob(),delivery,{
    UploadFile:async({file})=>({file_url:file.name}),
    GenerateImage:async input=>{sent=input.reference_image_urls;return {url:'new'};}
  },async(page,signal,annotated)=>{assert.equal(annotated,false);return new Blob();});
  assert.equal(sent.length,14);
  assert.deepEqual(sent.slice(0,2),['room','mockup.png']);
  assert.deepEqual(sent.slice(-5),materials.map(m=>m.url));
  assert.ok(!sent.includes('placement.png'));
});

test('superseded wallpaper stays out of the automatic inventory for that wall only',()=>{
  const sheet={extracted_elements:library};
  const config=editMaterial(shared,'Left','walls',{description:'brick'});
  assert.deepEqual(materialInventory(sheet,config,'Left').extracted_elements,[]);
  assert.equal(materialInventory(sheet,config,'Right'),sheet);
  assert.equal(sheet.extracted_elements.length,1);
});
