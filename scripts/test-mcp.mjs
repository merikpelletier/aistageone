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
