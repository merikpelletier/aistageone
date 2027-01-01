import assert from 'node:assert/strict';
import {actorShotOperation} from '../server/mcp/actorShotOperation.js';
const actor={id:'g',name:'Actor',image_url:'ref',actor_shot_draft:{shot:'dialogue',angle:'left',expression:'slightly annoyed'}};
let calls=0,saved;
const db={from(){return this},select(){return this},eq(){return this},update(v){saved=v;return this},
  maybeSingle(){return saved?{updated_date:'r2'}:{status:'published',characters:[actor,{id:'r'}]}}};
const run=op=>actorShotOperation({db,user:{id:'u'}},{id:'p',expected_revision:'r1',fields:{actor_shot:{role_id:'g',...op}}},
 {checked:x=>x,media:x=>!!x,validateDraft:()=>{},invoke:(name,body)=>{
   if(name==='ai-price-quote')return {credits:8,model_key:'google/nano-banana-3',provider_input:body.input};
   calls++;assert.equal(body.transparent_background,true);assert.match(body.prompt,/slightly annoyed/);
   return {file_url:'png',transparent_background:true};
 }});
const quote=await run({action:'quote'});
assert.equal(calls,0);assert.equal(saved,undefined);
const pay={action:'generate',request_id:'abc',max_credits:8,quote_id:quote.quote_id};
await assert.rejects(run(pay));
await assert.rejects(run({...pay,confirmed:true,max_credits:7}));
await assert.rejects(run({...pay,confirmed:true,quote_id:'obsolete'}));
assert.equal(calls,0);
assert.equal((await run({...pay,confirmed:true})).saved,true);
assert.equal(calls,1);assert.deepEqual(Object.keys(saved),['characters']);
assert.equal(saved.characters[0].actor_shots[0].image_url,'png');
assert.equal(saved.characters[0].actor_shot_draft,undefined);
assert.deepEqual(saved.characters[1],{id:'r'});
