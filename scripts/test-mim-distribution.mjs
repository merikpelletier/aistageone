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
  assert.deepEqual(res.body.icons.map(icon=>icon.sizes),['192x192','512x512']);
  rows=[];
  await get('MOB-123');
  assert.equal(res.code,404);
  await get('MOB-123?chat=group');
  assert.equal(res.code,400);
});
