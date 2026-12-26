import test from 'node:test';
import assert from 'node:assert/strict';
import {attachVariant,variantPrompt,variantTool} from '../src/lib/lodgeVariant.js';

const role={id:'rose',portrait:'original'};
const room={projectId:'episode',roles:[role,{id:'adrian'}],options:[{id:'one',name:'Old'}]};
const target={projectId:'episode',kind:'costume',id:'two'};

test('Route each variant category to its studio tool and limit the requested change',()=>{
  for (const [tool,kinds] of Object.entries({actor:['makeup','hair','beard','brows','build'],costume:['costume','shoes'],accessory:['accessory','jewelry']})) {
    for(const kind of kinds) {
      assert.equal(variantTool(kind),tool);
      assert.ok(variantPrompt(kind,'Blue').endsWith('Blue'));
      assert.equal(variantPrompt(kind,'  '),'');
    }
  }
  assert.equal(variantTool('unknown'),null);
});
test('Append only one generated image to the shared collection and keep all originals',()=>{
  const result=attachVariant(room,target,' Velvet ','image');
  assert.deepEqual(result.options,[room.options[0],{kind:'costume',id:'two',name:'Velvet',image:'image'}]);
  assert.equal(result.roles[0].portrait,'original');
  assert.equal(result.roles[1],room.roles[1]);
  assert.equal(result.roles,room.roles);
  assert.equal(room.options.length,1);
  assert.equal(attachVariant(result,target,'Velvet','image'),result);
});
test('Ignore missing results and mismatched projects or unknown categories',()=>{
  for(const delta of [{projectId:'other'},{kind:'wrong'}]){
    assert.equal(attachVariant(room,{...target,...delta},'a','image'),null);
  }
  assert.equal(attachVariant(room,target,'a',''),null);
});
