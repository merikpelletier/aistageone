import test from 'node:test';
import assert from 'node:assert/strict';
import { authorOptions, withAuthor, withoutAuthor, publicLinks } from '../src/lib/mimAuthor.js';
import { authorAction } from '../server/mimAuthor.js';

const profile={id:'profile-id',images:['https://example.org/photo','data:test'],display_name:'Plume',user_email:'private@example.invalid',avatar_url:'https://example.invalid/photo',
  bio:'Français',profile_translations:{source:'fr',en:{bio:'English'}},links:[{url:'https://example.invalid/site'}]};
const user={id:'reader',email:'reader@example.invalid'};
function fixture(options,allowed=true,catalogue=[]) {
  const dossier={id:'book',created_by_id:'owner',appearance:withAuthor(null,options)};
  const writes=[];
  const db={
    rpc:()=>({data:allowed}),
    functions:{invoke:async(name,{body})=>{
      assert.equal(name,'fan-donations');
      writes.push(body);
      return {data:{url:'https://checkout.example.org/session'}};
    }},
    from(table) {
      const row=table==='dossier'?dossier:table==='member_profile'?profile:null;
      let rows=table==='dossier'?catalogue:[];
      let count;
      const q={select:(fields,options)=>{
        if (table==='profile_fan_subscription' && options?.head && options.count==='exact') count=7;
        return q;
      },eq:(key,v)=>{
        rows=rows.filter(record=>record[key]===v);
        if(key==='auth_user_id')assert.ok(['owner','reader'].includes(v));
        return q;
      },in:(k,values)=>{rows=rows.filter(record=>values.includes(record[k]));return q;},neq:(k,v)=>{rows=rows.filter(record=>record[k]!==v);return q;},or:()=>q,order:()=>q,limit:()=>q,maybeSingle:()=>({data:row}),single:()=>({data:{id:'record'}}),
      upsert:value=>{writes.push(value);return {data:null};},insert:value=>{writes.push(value);return q;},then:resolve=>resolve({data:rows,count})};
      return q;
    }
  };
  return {run:(fields={},caller=null)=>authorAction(db,caller,{id:'book',...fields}),writes};
}

test('association is opt-in, preserves the selected theme and stores no profile copy',()=>{
  const theme={preset:'novel_paper',background:'#000000'};
  assert.equal(authorOptions(null).enabled,false);
  assert.equal(authorOptions({enabled:'true'}).enabled,false);
  const value=withAuthor(theme,{enabled:true,user_email:'private',holder:'private'});
  assert.deepEqual(withoutAuthor(value),theme);
  assert.deepEqual(withAuthor(value,{enabled:false}),theme);
  assert.equal(withoutAuthor(withAuthor(null,{enabled:true})),null);
  assert.equal(JSON.stringify(value).includes('private'),false);
  assert.equal(value.mimAuthor.message,false);
  assert.equal(value.mimAuthor.salon,false);
});
test('unsafe links are rejected on save and omitted on read',()=>{
  for(const url of ['javascript:alert(1)','data:text/html,hi','https://name:pass@example.org','//invalid','']){
    const publicationLinks=[{url,label:'link'}];
    assert.throws(()=>withAuthor(null,{enabled:true,publicationLinks}));
    assert.deepEqual(publicLinks(publicationLinks),[]);
  }
});
test('disabled association or denied access prevents all reads',async()=>{
  assert.equal(await fixture({enabled:false}).run(),null);
  assert.equal(await fixture({enabled:true},false).run(),null);
});
test('read filters private fields, uses current translation and keeps links independent',async()=>{
  const a=fixture({enabled:true,links:false,bio:false,works:false,publicationLinks:[{url:'https://example.org/news'}]});
  const output=JSON.stringify(await a.run());
  assert.doesNotMatch(output,/private@|Français|English|example.invalid\/site|works/);
  assert.match(output,/example.org\/news/);
  const b=fixture({enabled:true});
  assert.equal((await b.run({language:'en'})).bio,'English');
  assert.equal((await b.run({language:'fr'})).bio,'Français');
  assert.equal((await b.run()).links.length,1);
  assert.equal((await b.run()).publicationLinks.length,0);
});
test('disabled actions, anonymous writes and self-follow are refused',async()=>{
  const a=fixture({enabled:true,message:false,salon:false,follow:false});
  for(const operation of ['message','chat','thread','follow']) assert.equal(await a.run({operation,content:'hi',active:true},user),null);
  const b=fixture({enabled:true,message:true,salon:true,follow:true});
  assert.equal(await b.run({operation:'message',content:'hi'}),null);
  assert.equal(await b.run({operation:'follow',active:true},{...user,id:'owner'}),null);
  assert.deepEqual(b.writes,[]);
});
test('following uses the viewer and verified dossier owner, ignoring supplied targets',async()=>{
  const a=fixture({enabled:true});
  assert.deepEqual(await a.run({operation:'follow',active:true,target:'other'},user),{following:true});
  assert.equal(a.writes[0].target_profile_id,profile.user_email);
  assert.equal(a.writes[0].email,user.email);
});
test('mailboxes are tied to the signed-in participant and do not announce presence',async()=>{
  const a=fixture({enabled:true,message:true,salon:false});
  assert.equal(await a.run({operation:'prepare'}),null);
  assert.equal(await a.run({operation:'chat',content:'hello'},user),null);
  assert.deepEqual(await a.run({operation:'message',content:'hello',recipient:'override'},user),{sent:true});
  const [mailbox,message]=a.writes;
  assert.equal(mailbox.is_active,false);
  assert.equal(mailbox.created_by_id,user.id);
  assert.equal(message.from_session_id,'member_'+user.email);
  assert.equal(message.to_session_id,'member_'+profile.user_email);
  assert.equal(message.content,'hello');
});
test('chat opt-in is independent of direct messages',async()=>{
  const a=fixture({enabled:true,message:false,salon:true});
  assert.equal(await a.run({operation:'message',content:'hello'},user),null);
  assert.deepEqual(await a.run({operation:'thread'},user),{messages:[]});
  assert.deepEqual(await a.run({operation:'chat',content:'hello'},user),{sent:true});
});
test('owner previews exactly the enabled reader actions without self-messaging or subscribing',async()=>{
  const owner={id:'owner',email:profile.user_email};
  const a=fixture({enabled:true,links:true,message:true,salon:true,follow:true});
  const preview=await a.run({},owner);
  const visitor=await a.run();
  assert.equal(preview.ownerPreview,true);
  assert.equal(preview.fanCount,7);
  assert.equal(preview.supportProfileId,profile.id);
  assert.equal(preview.supportProfileId,visitor.supportProfileId);
  assert.equal(JSON.stringify(preview).includes(profile.user_email),false);
  assert.equal(visitor.ownerPreview,false);
  for (const key of ['message','salon','follow']) {
    assert.equal(preview[key],true);
    assert.equal(preview[key],visitor[key]);
  }
  assert.deepEqual(preview.links,visitor.links);
  for (const operation of ['thread','chat','message','follow']) {
    assert.equal(await a.run({operation,active:true,content:'test'},owner),null);
  }
  assert.deepEqual(a.writes,[]);
  const disabled=await fixture({enabled:true,links:false,message:false,salon:false,follow:false}).run({},owner);
  assert.deepEqual(disabled.links,[]);
  assert.equal(disabled.message||disabled.salon||disabled.follow,false);
});
test('personal links accept domain names with or without a protocol, rejecting unsafe entries',()=>{
  assert.deepEqual(publicLinks([{label:'Site',url:'example.org/work'},'www.example.org','javascript:alert(1)','//bad.invalid','bad.example@other.invalid']),[
    {label:'Site',url:'https://example.org/work'},{label:'www.example.org',url:'https://www.example.org/'}
  ]);
});

test('legacy catalogue preferences never promote a work automatically',async()=>{
  for (const works of [true,false,undefined]) {
    const options={enabled:true,works};
    assert.deepEqual(authorOptions(options).posters,[]);
    const result=await fixture(options).run();
    assert.equal(result.works,undefined);
    assert.equal(result.posters,undefined);
  }
});

test('only ordered poster images and titles are shown for eligible selections',async()=>{
  const row={created_by_id:'owner',access_level:'public',status:'published',mobile_public_id:'MOB-123',
    title:'One',cover_image:'https://example.org/cover.jpg'};
  const rows=[{...row,id:'book'}, {...row,id:'one'}, {...row,id:'two',title:'Two'},
    {...row,id:'hidden',access_level:'private'}, {...row,id:'draft',status:'draft'},
    {...row,id:'other',created_by_id:'other'}, {...row,id:'unselected'}];
  const posters=[{id:'two',image:'https://example.org/new.jpg',href:'/mobile/MOB-123'},
    {id:'one',image:'javascript:bad'}, {id:'one'},null,{id:'book'},{id:'draft'},{id:'hidden'},{id:'other'}];
  const raw={enabled:true,posters};
  assert.deepEqual(withAuthor({preset:'paper'},raw).mimAuthor.posters[0],{id:'two',image:'https://example.org/new.jpg'});
  const a=fixture(raw,true,rows);
  for (const viewer of [user,{id:'owner',email:profile.user_email},null]) {
    const output=await a.run({},viewer);
    assert.deepEqual(output.posters,[{title:'Two',image:'https://example.org/new.jpg'},{title:'One',image:row.cover_image}]);
    assert.equal(output.works,undefined);
  }
  assert.equal((await fixture({...raw,posters:[]},true,rows).run()).posters,undefined);
});

test('each MIM has a separate group, with private replies scoped to a participant in that publication',async()=>{
  const owner={id:'owner',email:profile.user_email};
  const settings={enabled:true,group:true,salon:true,works:false,follow:false};
  const dbRows={
    dossier:['one','two'].map(id=>({id,mobile_enabled:true,status:'published',created_by_id:owner.id,appearance:{mimAuthor:settings}})),
    member_profile:[{...profile,auth_user_id:'owner'},{auth_user_id:user.id,user_email:user.email,display_name:'Fan'}],
    temporary_user:[],private_message:[],chat_message:[],salon_status:[],
  };
  const db={rpc:()=>({data:true}),from(table){
    let rows=[...dbRows[table]];
    const q={select:()=>q,eq:(key,v)=>{rows=rows.filter(r=>r[key]===v);return q;},or:()=>q,
      order:()=>q,limit:()=>q,maybeSingle:()=>({data:rows[0]}),single:()=>({data:rows[0]}),
      insert:item=>{const record={...item,id:'post'+dbRows[table].length};dbRows[table].push(record);rows=[record];return q;},
      upsert:item=>{dbRows[table].push(item);return {data:null};},then:resolve=>resolve({data:rows})};
    return q;
  }};
  const run=(caller,operation,extra={})=>authorAction(db,caller,{id:'one',operation,...extra});
  assert.equal(await run(null,'group'),null);
  assert.deepEqual(await run(user,'groupPost',{content:'Hello',salon:'two'}),{sent:true});
  const feed=await run(owner,'group');
  assert.equal(feed.messages[0].name,'Fan');
  assert.doesNotMatch(JSON.stringify(feed),/@|session_id|created_by_id/);
  assert.deepEqual(await run(owner,'group',{id:'two'}),{messages:[]});
  const reply={postId:feed.messages[0].id,content:'Private'};
  assert.equal(await run(owner,'chat',{...reply,id:'two'}),null);
  assert.deepEqual(await run(owner,'chat',reply),{sent:true});
  assert.equal((await run(user,'thread')).messages[0].content,'Private');
  assert.equal((await run(owner,'thread',reply)).messages[0].mine,true);
  assert.deepEqual(await run(owner,'group'),feed);
  assert.equal(dbRows.private_message[0].to_session_id,'member_'+user.email);
  dbRows.salon_status.push({id:'closed',salon:'mim_one',is_open:false});
  assert.equal(await run(user,'groupPost',{content:'closed'}),null);
  settings.group=false;
  assert.equal((await run(user,'read')).group,false);
  assert.equal(await run(user,'group',{id:'two'}),null);
  assert.equal((await run(user,'thread')).messages.length,1);
});

test('gallery and fan support respect the author settings and keep the recipient private',async()=>{
  const a=fixture({enabled:true,works:false});
  const data=await a.run();
  assert.deepEqual(data.images,['https://example.org/photo']);
  assert.equal(data.supportProfileId,'profile-id');
  assert.ok(!JSON.stringify(data).includes(profile.user_email));
  const checkout={operation:'donate',amountCents:1000,creator_email:'wrong@example.invalid'};
  assert.equal(await a.run(checkout,null),null);
  assert.equal(await a.run(checkout,{id:'owner',email:profile.user_email}),null);
  assert.equal(await a.run({...checkout,amountCents:0},user),null);
  assert.deepEqual(a.writes,[]);
  assert.deepEqual(await a.run(checkout,user),{url:'https://checkout.example.org/session'});
  assert.deepEqual(a.writes,[{action:'checkout',creator_email:profile.user_email,amount_cents:1000}]);
  const b=fixture({enabled:true,gallery:false,support:false});
  const hidden=await b.run();
  assert.deepEqual(hidden.images,[]);
  assert.equal(hidden.supportProfileId,undefined);
  assert.equal(await b.run(checkout,user),null);
  assert.deepEqual(b.writes,[]);
});

import { readPublicAuthor } from '../supabase/functions/public-mim/publication.js';

test('anonymous reader gets the opted-in profile in the edition language without contact credentials',async()=>{
  const options={enabled:true,links:false,gallery:false};
  const book={id:'book',created_by_id:'owner',appearance:{mimAuthor:options}};
  const db={from(table){
    return {select(){return this;},neq(){return this;},or(){return this;},
      eq(k,v){
        if(table==='member_profile')assert.deepEqual([k,v],['auth_user_id','owner']);
        if(k==='mobile_public_id')assert.equal(v,'MOB-123');
        return this;
      },
      maybeSingle(){return {data:table==='dossier'?book:profile};}};
  }};
  const read=lang=>readPublicAuthor(db,'MOB-123',lang);
  const result=await read('fr');
  assert.equal(result.name,'Plume');
  assert.equal(result.bio,'Français');
  assert.equal((await read('en')).bio,'English');
  assert.deepEqual(result.links,[]);
  assert.deepEqual(result.images,[]);
  assert.doesNotMatch(JSON.stringify(result),/private@example|user_email|created_by_id|profile_translations/);
  options.bio=false;
  assert.equal((await read('fr')).bio,undefined);
  options.enabled=false;
  assert.equal(await read('fr'),null);
});
