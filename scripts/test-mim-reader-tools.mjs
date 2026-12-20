import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readerTools} from '../supabase/functions/public-mim/tools.js';

function fixture(closed=false) {
  const calls=[];
  const book={id:'one',appearance:{mimAuthor:{enabled:true,group:true,guestGroup:true}}};
  const db={
    from(table){
      const record={
        mim_reader_session:{serial:'one-copy',generation:1},
        mim_reader_copy:{serial:'one-copy',generation:1,dossier_id:'one',nickname:'Élio'},
        salon_status:closed?{id:'blocked'}:null,
      }[table];
      let found=record;
      return {select(){return this;},gt(){return this;},in(){return this;},limit(){return this;},
        eq(k,v){if(k in (record||{}) && record[k]!==v)found=null;return this;},maybeSingle(){return {data:found};}};
    },
    rpc(name,params){if(name==='mim_reader_attempt')return {data:true};calls.push(params);return {data:{entries:[]}};},
  };
  return {calls,run:(data,changes={})=>readerTools(db,db,book,'MOB-123',{token:'a'.repeat(64),serial:'one-copy',data,...changes},false)};
}

test('reader tools require a live session for this specific copy',async()=>{
  const {run,calls}=fixture();
  for(const patch of [{token:''},{serial:'other-copy'}])
    assert.equal((await run({op:'list'},patch)).status,401);
  assert.equal(calls.length,0);
});
test('recipient lookup uses the same normalization as registration, without accepting a caller identity',async()=>{
  const {run,calls}=fixture();
  await run({op:'note',visibility:'selected',names:['  ZOÉ '],writer:'different',book:'other'});
  assert.equal(calls[0].p_copy,'one-copy');
  assert.equal(calls[0].p_book,'one');
  assert.deepEqual(calls[0].p_data.names,['zoé']);
  assert.equal((await run({op:'note',visibility:'selected',names:Array(21).fill('name')})).status,400);
});
test('a closed community cannot be reopened by a client parameter',async()=>{
  for(const closed of [false,true]){
    const {run,calls}=fixture(closed);
    await run({op:'question',p_group:true});
    assert.equal(calls[0].p_group,!closed);
  }
});
