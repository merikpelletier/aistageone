import test from 'node:test';
import assert from 'node:assert/strict';
import {updatedSheet,confirmedReferences} from '../src/lib/setReferenceSave.js';

const item={id:'a',image_url:'sheet',board:{url:'sheet',crop:'source'},name:'Salon',bbox:[10,20,700,800]};
const draft={name:'Portrait',included:false,bbox:null};
test('Unversioned set retains camera data and the latest board and draft on reopen',()=>{
  const previous={zone_shots:['a'],view_variants:{front:'b'}};
  const next=updatedSheet(previous,[item],[draft]);
  assert.equal(next.version,1);
  const reopened=JSON.parse(JSON.stringify(next));
  assert.deepEqual(reopened.zone_shots,['a']);
  assert.deepEqual(reopened.view_variants,previous.view_variants);
  assert.deepEqual(reopened.extracted_elements,[item]);
  assert.deepEqual(reopened.pending_elements,[draft]);
  assert.equal(confirmedReferences(next,previous),false);
  assert.equal(confirmedReferences(next,reopened),true);
});
test('Reject a missing or stale server response even when the item count is unchanged',()=>{
  const next=updatedSheet(null,[item],[draft]);
  for(const returned of [null,{},updatedSheet(null,[item],[]),updatedSheet(null,[{...item,board:null}],[draft])])
    assert.equal(confirmedReferences(next,returned),false);
  assert.ok(confirmedReferences(next,updatedSheet(null,[{...item,board:{crop:'source',url:'sheet'}}],[draft])));
});
