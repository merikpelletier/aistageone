import assert from 'node:assert/strict';
import {scenoramaMaster} from '../server/mcp/scenoramaMaster.js';
const characters=[{id:'a',name:'A',actor_shots:[{id:'1',angle:'left',image_url:'bad',private_data:'hidden'},
  {id:'2',image_url:'good',transparent_background:true}]},{id:'b',name:'B'}];
const row={id:'p',characters,chapters:[],locations:[],production_settings:{scenorama:{version:1,masters:[],plates:[],edits:[]}}};
const before=structuredClone(row);
const db={from(){return this},select(){return this},eq(){return this},maybeSingle(){return row}};
const read=content_offset=>scenoramaMaster({db,user:{id:'u'}},{id:'p',content_offset,content_length:1},
  {checked:x=>x,media:x=>x==='good'?x:null});
const first=await read(0);
assert.equal(first.actor_shot_count,2);
assert.equal(first.actor_shot_offset,2);
const a=await read(first.actor_shot_offset);
assert.equal(a.entries[0].actor_shot.role_id,'a');
assert.equal(a.entries[0].actor_shot.image_url,null);
assert(!('private_data' in a.entries[0].actor_shot));
const b=await read(a.next_offset);
assert.equal(b.entries[0].actor_shot.image_url,'good');
assert.equal(b.next_offset,null);
assert.deepEqual(row,before);
