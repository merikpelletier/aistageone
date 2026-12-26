import test from 'node:test';
import assert from 'node:assert/strict';
import {attachVariant,variantPrompt,variantTool} from '../src/lib/lodgeVariant.js';

const role={id:'rose',portrait:'original',options:[{id:'one',name:'Old'}]};
const room={projectId:'episode',roles:[role,{id:'adrian',options:[]}]};
const target={projectId:'episode',roleId:'rose',portrait:'original',kind:'costume',id:'two'};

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
test('Append only one generated image to the matching role and keep all originals',()=>{
  const result=attachVariant(room,target,' Velvet ','image');
  assert.deepEqual(result.roles[0].options,[role.options[0],{kind:'costume',id:'two',name:'Velvet',image:'image'}]);
  assert.equal(result.roles[0].portrait,'original');
  assert.equal(result.roles[1],room.roles[1]);
  assert.equal(role.options.length,1);
  assert.equal(attachVariant(result,target,'Velvet','image'),result);
});
test('Ignore missing results and mismatched projects, roles, or portraits',()=>{
  for(const delta of [{projectId:'other'},{roleId:'adrian'},{roleId:'missing'},{portrait:'changed'},{kind:'wrong'}]){
    assert.equal(attachVariant(room,{...target,...delta},'a','image'),null);
  }
  assert.equal(attachVariant(room,target,'a',''),null);
});
