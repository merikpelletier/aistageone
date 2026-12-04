import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, dispatch, patchFields, callTool, validate } from '../server/mcp/connector.js';
import { validClaims } from '../api/mcp.js';
test('tools are explicitly declared and protected',()=>{
  assert.equal(new Set(TOOLS.map(t=>t.name)).size,TOOLS.length);
  assert.ok(TOOLS.length>=18);
  for(const t of TOOLS)assert.equal(t.securitySchemes[0].type,'oauth2');
});
test('discovery does not require or disclose private data',async()=>{
  const reply=await dispatch({jsonrpc:'2.0',id:1,method:'tools/list'},{authenticate:()=>{throw new Error('must not authenticate discovery');}});
  assert.equal(reply.result.tools.length,TOOLS.length);
});
test('unauthorized tool execution returns OAuth challenge without calling database',async()=>{
  const reply=await dispatch({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'get_creative_record'}},{authenticate:async()=>null,challenge:'Bearer resource_metadata="https://example.com/metadata"'});
  assert.equal(reply.result.isError,true);
  assert.equal(reply.result._meta['mcp/www_authenticate'].length,1);
});
test('scope is allowlisted, no billing or owner field mutation',()=>{
  assert.throws(()=>patchFields('dossier',{payment_confirmed:true}));
  assert.throws(()=>patchFields('character_sheet',{created_by_id:'other'}));
  assert.throws(()=>patchFields('timeline_story',{is_published:true}));
  assert.throws(()=>patchFields('dossier_page',{dossier_id:'different'}));
  assert.deepEqual(patchFields('character_sheet',{character_name:'Amara'}),{character_name:'Amara'});
});
test('generation needs approval and a valid request id before any backend call',async()=>{
  await assert.rejects(()=>callTool('generate_image',{prompt:'test'},{db:null}));
  await assert.rejects(()=>callTool('generate_image',{prompt:'test',confirmed:false,request_id:'123'},{db:null}));
  await assert.rejects(()=>callTool('arbitrary_sql',{},{db:null}));
});
test('identity, issuer, resource, expiration and OAuth client binding',()=>{
  const u={id:'user'}, c={sub:'user',iss:'https://issuer',role:'authenticated',aud:'authenticated',client_id:'chat',mcp_resource:'https://resource',exp:100};
  assert.equal(validClaims(c,u,'chat','https://issuer','https://resource',1),true);
  for(const change of [{client_id:'other'},{mcp_resource:'other'},{sub:'other'},{iss:'other'},{exp:0},{role:'service_role'}]){
    assert.equal(validClaims({...c,...change},u,'chat','https://issuer','https://resource',1),false);
  }
  assert.equal(validClaims({...c,client_id:undefined},u,'chat','https://issuer','https://resource',1),false);
});
test('nested input constraints are enforced',()=>{
  assert.throws(()=>validate({type:'object',properties:{x:{type:'string'}},additionalProperties:false},{x:4}));
});

test('Assets Shop tools expose read-only authenticated discovery',()=>{
  for(const name of ['list_assets_shop_categories','search_assets_shop','get_assets_shop_item']){
    const tool=TOOLS.find(t=>t.name===name);
    assert.ok(tool);assert.equal(tool.annotations.readOnlyHint,true);
    assert.equal(tool.securitySchemes[0].type,'oauth2');
  }
});
test('Assets Shop search scopes results to published previews and filters safely',async()=>{
  const calls=[];
  const q={select(v){calls.push(['select',v]);return this;},eq(k,v){calls.push(['eq',k,v]);return this;},ilike(k,v){calls.push(['ilike',k,v]);return this;},order(){return this;},range(a,b){calls.push(['range',a,b]);return Promise.resolve({data:[],error:null});}};
  const db={from(t){calls.push(['table',t]);return q;}};
  const result=await callTool('search_assets_shop',{query:'Richy',category_id:'characters',limit:5,offset:10},{db,user:{id:'u'}});
  assert.deepEqual(result,{records:[],next_offset:null,preview_only:true});
  assert.ok(calls.some(x=>x[0]==='eq'&&x[1]==='status'&&x[2]==='published'));
  assert.ok(calls.some(x=>x[0]==='eq'&&x[1]==='category_id'&&x[2]==='characters'));
  assert.ok(calls.some(x=>x[0]==='ilike'&&x[1]==='title'&&x[2]==='%Richy%'));
  assert.ok(calls.some(x=>x[0]==='range'&&x[1]===10&&x[2]===14));
  assert.ok(calls.filter(x=>x[0]==='select').every(x=>!x[1].includes('*')&&!x[1].includes('download_url')&&!x[1].includes('file_url')));
});
test('Assets Shop item checks the requesting buyer only and excludes expired licenses',async()=>{
  const calls=[];const db={from(table){
    const q={select(){return this;},eq(k,v){calls.push([table,k,v]);return this;},maybeSingle(){return Promise.resolve({data:{id:'item',title:'Richy',owner_id:'seller'},error:null});},then(resolve){return Promise.resolve({data:[{expiration_date:'2000-01-01'}],error:null}).then(resolve);}};
    return q;
  }};
  const result=await callTool('get_assets_shop_item',{asset_id:'item'},{db,user:{id:'buyer'}});
  assert.equal(result.active_standard_license,false);assert.equal(result.owned_by_user,false);assert.equal(result.preview_only,true);assert.equal(result.owner_id,undefined);
  assert.ok(calls.some(x=>x.join(':')==='asset_license:buyer_id:buyer'));
  assert.ok(calls.some(x=>x.join(':')==='catalog_asset:status:published'));
});
test('unpublished or inaccessible Assets Shop item cannot be resolved',async()=>{
  const q={select(){return this;},eq(){return this;},maybeSingle(){return Promise.resolve({data:null,error:null});}};
  await assert.rejects(()=>callTool('get_assets_shop_item',{asset_id:'item'},{db:{from(){return q;}},user:{id:'buyer'}}),/not found or not accessible/);
});
