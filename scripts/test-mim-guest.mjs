import test from 'node:test';
import assert from 'node:assert/strict';
import { publicGroup } from '../supabase/functions/public-mim/group.js';
import { guestName } from '../supabase/functions/public-mim/nickname.js';
import { withAuthor, authorOptions } from '../src/lib/mimAuthor.js';

function fixture() {
  const book={id:'one',created_by_id:'owner',mobile_public_id:'MOB-1',mobile_enabled:true,status:'published',
    access_level:'public',access_model:'free',commercial_access_required:false,adult_age_gate_required:false,
    adult_warning_page_required:false,content_rating:'13+',appearance:withAuthor(null,{enabled:true,guestGroup:true,group:true})};
  const tables={dossier:[book],salon_status:[],member_profile:[{auth_user_id:'owner',display_name:'Author'}],
    mim_public_message:[{salon:'mim_one',content:'members only'},{salon:'mim_public_two',content:'other book'}]};
  const db={from(table){
    let rows=tables[table].slice();
    const q={select:()=>q,eq:(k,v)=>{rows=rows.filter(r=>r[k]===v);return q;},
      neq:(k,v)=>{rows=rows.filter(r=>r[k]!==v);return q;},in:(k,v)=>{rows=rows.filter(r=>v.includes(r[k]));return q;},
      or:()=>q,gte:()=>q,order:()=>q,limit:()=>q,maybeSingle:()=>({data:rows[0]}),
      insert:row=>{tables[table].push({...row,id:'row'+rows.length,created_date:new Date().toISOString()});return {error:null};},
      then:resolve=>resolve({data:rows})};
    return q;
  }};
  return {book,tables,run:(extra={},user=null)=>publicGroup(db,'MOB-1',{name:'Élio',token:'a'.repeat(64),operation:'group',...extra},user)};
}

test('guest enters by nickname, sends and reads only public messages, and cannot claim authorship',async()=>{
  const {run}=fixture();
  assert.deepEqual(await run(),{messages:[]});
  const post={operation:'groupPost',content:' Bonjour ',salon:'mim_two',created_by_id:'owner',author:true};
  assert.deepEqual(await run(post),{sent:true});
  const feed=await run();
  assert.deepEqual(feed.messages[0],{id:'row2',content:'Bonjour',guest:true,mine:true,author:false,name:'Élio'});
  assert.equal((await run({token:'b'.repeat(64)})).messages[0].mine,false);
  assert.deepEqual(await run(post),{slowDown:true});
  assert.deepEqual(await run(post,{id:'owner'}),{sent:true});
  const author=(await run()).messages[0];
  assert.equal(author.author,true);
  assert.equal(author.name,'Author');
  assert.equal(author.guest,false);
});

test('private operations, invalid nicknames, oversized posts and missing guest tokens are refused',async()=>{
  const {run}=fixture();
  assert.equal(guestName(" Zoé  Martin "),'Zoé Martin');
  for (const patch of [{operation:'thread'},{operation:'chat'},{name:' '},{name:'A · Auteur'},{name:'x@y.z'},
    {token:''},{operation:'groupPost',content:'x'.repeat(1001)}]) assert.equal(await run(patch),null);
});

test('membership restrictions, opt-out and room closure also apply to guest posts',async()=>{
  for(const patch of [{mobile_enabled:false},{status:'draft'},{access_level:'private'},{access_model:'paid'},
    {content_rating:'18+'},{adult_age_gate_required:true},{appearance:withAuthor(null,{enabled:true,group:true})},
    {appearance:withAuthor(null,{enabled:true,guestGroup:true,group:false})},null]){
    const {book,tables,run}=fixture();
    if(patch)Object.assign(book,patch);else tables.salon_status.push({salon:'mim_one',is_open:false});
    assert.equal(await run(),null);
    assert.equal(await run({operation:'groupPost',content:'hello'}),null);
  }
});

test('only the opted-in legacy edition enables guests and a saved opt-out wins',()=>{
  const settings={enabled:true,group:true};
  assert.equal(authorOptions(settings,'MOB-0230D1B7B403').guestGroup,true);
  assert.equal(authorOptions(settings,'MOB-0230D1B7B404').guestGroup,false);
  assert.equal(authorOptions({...settings,guestGroup:false},'MOB-0230D1B7B403').guestGroup,false);
});
