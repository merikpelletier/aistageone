import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewInventory,copyToComposition,inventoryRequest,inventorySuggestions,validBox,cropBounds,setContinuity} from '../src/lib/setInventory.js';

const chair={name:'Fauteuil',role:'furniture',bbox:[50,200,350,700],anchor:'près de la cheminée',orientation:'face au salon'};
const source='https://example.org/set.png';
test('Vision only receives this master image and requests localized fields',()=>{
  const request=inventoryRequest(source,'fr');
  assert.deepEqual(request.file_urls,[source]);
  assert.match(request.prompt,/French/);
  assert.match(inventoryRequest(source,'en').prompt,/English/);
  assert.equal(request.response_json_schema.properties.objects.maxItems,12);
});
test('Boxes retain vertical position and height on non-square images',()=>{
  assert.deepEqual(cropBounds(chair.bbox,2000,800),[100,160,600,400]);
  assert.deepEqual(cropBounds([0,0,1000,1000],320,211),[0,0,320,211]);
  for(const box of [null,[1,2,3],[1,-5,10,15],[0,0,0,1],[1,1,2,1001],[10,40,12,20],[1,NaN,20,30]]) {
    assert.equal(validBox(box),false);
    assert.throws(()=>cropBounds(box,100,100));
  }
});
test('Analysis supplements existing crops, ignores bad data and never trusts remote URLs or IDs',()=>{
  const existing=[{...chair,source_image_url:source,id:'keep'}];
  const table={...chair,name:'Table',bbox:[500,200,750,450],image_url:'bad',id:'keep',role:'invalid'};
  const result=inventorySuggestions({objects:[null,chair,{...chair,bbox:[49,200,352,700]},table,table,{name:'bad'}]},source,existing);
  assert.equal(result.length,1);
  assert.notEqual(result[0].id,'keep');
  assert.equal(result[0].role,'set_dressing');
  assert.equal(result[0].image_url,'');
  assert.equal(existing[0].id,'keep');
  assert.throws(()=>inventorySuggestions(null,source,[]));
});
test('Only confirmed, enabled references matching the master guide the other angles',()=>{
  const [obj]=inventorySuggestions({objects:[chair]},source,[]);
  const sheet={extracted_elements:[obj]};
  assert.equal(setContinuity(sheet,source),'');
  obj.image_url='https://example.org/crop.png';
  const guidance=setContinuity(sheet,source);
  assert.match(guidance,/cheminée/);
  assert.match(guidance,/face au salon/);
  assert(!guidance.includes('https:'));
  assert.equal(setContinuity(sheet,'other'),'');
  obj.continuity=false;
  assert.equal(setContinuity(sheet,source),'');
  assert.equal(setContinuity(null,source),'');
});
test('Visual references are copied independently with a valid placement and role',()=>{
  const ref={...chair,id:'original',image_url:'chair.png',distance:'50 cm'};
  const copy=copyToComposition(ref);
  assert.equal(copy.image_url,'chair.png');
  assert.equal(copy.role,'furniture');
  assert.equal(copy.placement,'custom');
  assert.match(copy.instruction,/50 cm/);
  assert.notEqual(copy.id,ref.id);
  assert.equal(copyToComposition({...ref,role:'lighting'}).role,'set_dressing');
});
test('Accept normalized, named and string coordinates without silently dropping furniture',()=>{
  for(const bbox of [[.05,.2,.35,.7],{x:50,y:200,width:300,height:500},
      {left:50,top:200,right:350,bottom:700},'50, 200, 350, 700',['50','200','350','700']]){
    const result=reviewInventory({text:JSON.stringify({objects:[{...chair,bbox}]})},source,[]);
    assert.deepEqual(result.items[0].bbox,chair.bbox);
  }
});
test('Keep recognized items without a usable rectangle for manual framing',()=>{
  const {items}=reviewInventory({objects:[{...chair,bbox:null}]},source,[]);
  assert.equal(items[0].bbox,null);
  assert.equal(items[0].included,false);
  assert.equal(items[0].anchor,chair.anchor);
});
test('Empty, missing image, invalid and already saved objects have distinct feedback',()=>{
  const existing=[{...chair,source_image_url:source}];
  assert.equal(reviewInventory({objects:[chair]},source,existing).status,'duplicate');
  assert.equal(reviewInventory({objects:[]},source,existing).status,'empty');
  assert.equal(reviewInventory({status:'missing_image',objects:[]},source,existing).status,'missing_image');
  assert.equal(reviewInventory({objects:[{}]},source,existing).status,'invalid');
});
