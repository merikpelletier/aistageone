import test from 'node:test';
import assert from 'node:assert/strict';
import { callTool, patchFields } from '../server/mcp/connector.js';
import handler from '../api/mobile-manifest.js';

test('MIM distribution ID can be read by the owner but cannot be assigned via the connector', async () => {
  const query = {
    select(fields) { assert.ok(fields.split(',').includes('mobile_public_id')); return this; },
    or(owner) { assert.match(owner,/owner/); return this; },
    eq() { return this; },
    maybeSingle() { return {data:{mobile_public_id:'MOB-123'}}; },
  };
  const row = await callTool('get_creative_record',{type:'dossier',id:'book'},
    {user:{id:'owner'},db:{from:()=>query}});
  assert.equal(row.mobile_public_id,'MOB-123');
  assert.throws(()=>patchFields('dossier',{mobile_public_id:'MOB-456'}));
});

test('MIM installation launches the same publication without chat or session parameters', async t => {
  const env = {VITE_SUPABASE_URL:'https://example.invalid', VITE_SUPABASE_PUBLISHABLE_KEY:'fixture'};
  for (const [key,value] of Object.entries(env)) {
    const prior = process.env[key];
    t.after(()=>{ if(prior===undefined) delete process.env[key]; else process.env[key]=prior; });
    process.env[key]=value;
  }
  let rows = [{title:'Book',mobile_app_name:'Reader'}];
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.pathname==='/functions/v1/public-mim') {
      assert.equal(url.searchParams.get('id'),'MOB-123');
      assert.equal(url.searchParams.get('metadata'),'1');
      return new Response(null,{status:404});
    }
    assert.equal(url.searchParams.get('mobile_public_id'),'eq.MOB-123');
    assert.equal(url.searchParams.get('mobile_enabled'),'eq.true');
    assert.equal(url.searchParams.get('status'),'eq.published');
    assert.match(url.searchParams.get('or'),/publish_until.gt/);
    return Response.json(rows);
  });
  const res = {setHeader(){},status(code){this.code=code;return this;},end(){},send(value){this.body=JSON.parse(value);}};
  const get = id=>handler({method:'GET',query:{id}},res);
  await get('MOB-123');
  assert.equal(res.code,200);
  for(const key of ['id','scope','start_url']) assert.equal(res.body[key],'/mobile/MOB-123');
  assert.equal(res.body.name,'Reader');
  assert.equal(res.body.display,'standalone');
  rows[0].default_language="fr";
  await handler({method:"GET",query:{id:"MOB-123"},headers:{host:"www.sckript.com"}},res);
  assert.equal(res.body.start_url,"/mobile/MOB-123?lang=fr");
  assert.equal(res.body.id,"/mobile/MOB-123");
  assert.deepEqual(res.body.icons.map(icon=>icon.sizes),['192x192','512x512']);
  rows=[];
  await get('MOB-123');
  assert.equal(res.code,404);
  await get('MOB-123?chat=group');
  assert.equal(res.code,400);
});

test('prelaunch installation works with browser credentials without sharing a login or opening another MIM', async t=>{
  const env={VITE_SUPABASE_URL:'https://example.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:'fixture',
    MIM_REGISTRY_KEY:Buffer.alloc(32,4).toString('base64')};
  for(const [key,value] of Object.entries(env)) {
    const prior=process.env[key];
    t.after(()=>{ if(prior===undefined) delete process.env[key]; else process.env[key]=prior; });
    process.env[key]=value;
  }
  t.mock.method(globalThis,'fetch',async (url,{headers})=>Response.json(
    headers.Authorization==='Bearer reader' ? [{title:'Book',description:'private'}] : []));
  const headers={};
  const res={setHeader(k,v){headers[k]=v;},status(code){this.code=code;return this;},end(){},send(value){this.body=JSON.parse(value);}};
  const query={id:'MOB-123'};
  await handler({method:'GET',query,headers:{authorization:'Bearer reader'}},res);
  assert.equal(res.code,200);
  const cookie=headers['Set-Cookie'];
  assert.match(cookie,/HttpOnly; Secure; SameSite=Strict/);
  const ticket=cookie.split(';')[0].split('=')[1];
  assert.doesNotMatch(Buffer.from(ticket.split('.')[0],'base64url').toString(),/reader|private/);
  const browser=(id,token)=>handler({method:'GET',query:{id},cookies:{['__Secure-mim-'+id]:token}},res);
  await browser(query.id,ticket);
  assert.equal(res.code,200);
  assert.equal(res.body.name,'Book');
  await browser('MOB-456',ticket);
  assert.equal(res.code,404);
  await browser(query.id,undefined);
  assert.equal(res.code,404);
  const later=Date.now()+601000;
  t.mock.method(Date,'now',()=>later);
  await browser(query.id,ticket);
  assert.equal(res.code,404);
});

import { readPublication, readPublicAuthor } from '../supabase/functions/public-mim/publication.js';
test('public MIM keeps protected editions, internal fields and hidden pages out of the reader',async()=>{
  const book={id:'book',mobile_public_id:'MOB-123',mobile_enabled:true,status:'published',access_level:'public',access_model:'free',commercial_access_required:false,adult_age_gate_required:false,adult_warning_page_required:false,content_rating:'13+'};
  let row=book;
  const db={from(table){
    let allowed=true;
    return {
      select(){return this;},eq(k,v){if(table==='dossier' && row[k]!==v)allowed=false;return this;},
      neq(k,v){if(row[k]===v)allowed=false;return this;},
      or(filter){if(table==='dossier')assert.match(filter,/publish_until.gt/);return this;},
      maybeSingle(){return {data:allowed?row:null};},order(){return this;},
      range(){return {data:[{title:'visible',created_by:'private'},{is_locked:true},{is_hidden_from_public:true}]}},
    };
  }};
  assert.deepEqual((await readPublication(db,'MOB-123')).pages,[{title:'visible'}]);
  for(const patch of [{mobile_enabled:false},{status:'draft'},{access_level:'subscribers'},{access_model:'paid'},{commercial_access_required:true},{adult_age_gate_required:true},{content_rating:'18+'}]) {
    row={...book,...patch};
    assert.equal(await readPublication(db,'MOB-123'),null);
    assert.equal(await readPublication(db,'MOB-123',true),null);
    assert.equal(await readPublicAuthor(db,"MOB-123","fr"),null);
  }
});

import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('MIM gets its own manifest and captures installation before React loads',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const bootstrap=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const [pathname,href] of [['/mobile/MOB-123','/api/mobile-manifest?id=MOB-123'],['/mobile/MOB-B45/','/api/mobile-manifest?id=MOB-B45'],['/Studio','/manifest.json?v=12']]) {
    const links=[],listeners={};
    const window={addEventListener:(k,f)=>listeners[k]=f,dispatchEvent(){}};
    const document={head:{appendChild:l=>links.push(l)},createElement:()=>({}),querySelectorAll:()=>[]};
    runInNewContext(bootstrap,{location:{pathname},window,document,Event});
    assert.equal(links.length,1);
    assert.equal(links[0].href,href);
    if(pathname.startsWith('/mobile/')){
      const prompt={preventDefault(){}};
      listeners.beforeinstallprompt(prompt);
      assert.equal(window.dossierInstallPrompt,prompt);
      assert.equal(links[0].crossOrigin,'use-credentials');
    } else assert.equal(listeners.beforeinstallprompt,undefined);
  }
});

test('the reader registers its own worker scoped to the MIM without waiting for load',async()=>{
  const source=readFileSync(new URL('../src/lib/registerServiceWorker.js',import.meta.url),'utf8')
    .replace('export function','function').replace('import.meta.env.DEV','false');
  for(const pathname of ['/mobile/MOB-123','/mobile/MOB-456/','/Studio']){
    const calls=[];
    const navigator={serviceWorker:{async register(url,{scope}){calls.push([url,scope]);return {};}}};
    const window={setInterval(){},addEventListener(){}};
    runInNewContext(source+'\nregisterServiceWorker();',{location:{pathname},navigator,window,document:{readyState:'loading',addEventListener(){}}});
    assert.deepEqual(calls,pathname==='/Studio'?[]:[['/mim-sw.js',pathname.replace(/\/$/,'')]]);
  }
});

import { mimUrl } from '../src/lib/mimDistribution.js';
test('public MIM links use the Sckript reader outside the Studio scope, with one URL per edition',()=>{
  const book={access_level:'public',access_model:'free',default_language:'fr',content_rating:'13+'};
  for(const origin of ['https://plateau-ia.ca','https://aistage.one','https://sckript.com','https://www.sckript.com']){
    assert.equal(mimUrl('MOB-123',book,origin),'https://www.sckript.com/mobile/MOB-123?lang=fr');
    assert.equal(mimUrl('MOB-456',{...book,default_language:'en'},origin),'https://www.sckript.com/mobile/MOB-456');
    for(const patch of [{access_level:'private'},{access_model:'paid'},{content_rating:'18+'},{adult_age_gate_required:true},{adult_warning_page_required:true},{commercial_access_required:true}])
      assert.equal(mimUrl('MOB-123',{...book,...patch},origin),origin+'/mobile/MOB-123');
  }
});
