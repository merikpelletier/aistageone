import test from 'node:test';
import assert from 'node:assert/strict';
import { fotoPlayResult, TOOLS, dispatch, patchFields, callTool, validate, validateEditorialSlides } from '../server/mcp/connector.js';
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

const projectUrl='https://project.supabase.co';
const imageUrl=projectUrl+'/storage/v1/object/public/media/owner/reference.png';
function shopDb(row,licenses=[]){
  return {from(table){return {select(){return this;},eq(){return this;},maybeSingle(){return Promise.resolve({data:row,error:null});},then(resolve){return Promise.resolve({data:licenses,error:null}).then(resolve);}};}};
}
test('only authorized standard catalog images become usable references',async()=>{
  const row={id:'asset',owner_id:'owner',title:'Reference',rights_confirmed:true,featured_image:imageUrl,preview_images:[imageUrl]};
  for(const [user,licenses,allowed] of [
    ['owner',[],true],['buyer',[{expiration_date:null}],true],['buyer',[{expiration_date:'2000-01-01'}],false],['buyer',[],false]
  ]){
    const result=await callTool('get_assets_shop_item',{asset_id:'asset'},{db:shopDb(row,licenses),user:{id:user},projectUrl});
    assert.equal(result.preview_only,!allowed);
    assert.deepEqual(result.reference_images,allowed?[{url:imageUrl,name:'Reference'}]:undefined);
    assert.equal(result.owner_id,undefined);
  }
  for(const change of [{is_digital_download:true},{is_product_placement:true},{rights_confirmed:false},{featured_image:'https://untrusted.example/x.png',preview_images:[]}]){
    const result=await callTool('get_assets_shop_item',{asset_id:'asset'},{db:shopDb({...row,...change}),user:{id:'owner'},projectUrl});
    assert.equal(result.preview_only,true);assert.equal(result.reference_images,undefined);
  }
});
test('AI Pilot reference append preserves existing images, revision, draft and admin rules',async()=>{
  const previous={url:projectUrl+'/storage/v1/object/public/media/owner/previous.png',name:'Previous'};
  const row={id:'character',version_id:'version',updated_at:'revision',reference_images:[previous]};
  const updates=[];
  let published=false;
  const db={from(table){let patch=null;return {
    select(){return this;},eq(){return this;},or(){return this;},
    update(value){patch=value;updates.push(value);return this;},
    maybeSingle(){return Promise.resolve({error:null,data:table==='ai_pilot_characters'?(patch?{...row,...patch,updated_at:'next'}:row):table==='ai_pilot_versions'?{id:'version',is_published:published}:{id:'vault',name:'Reference',media_type:'image',url:imageUrl}});}
  };}};
  const args={character_id:'character',source:'vault',asset_id:'vault',expected_revision:'revision'};
  const ctx={db,user:{id:'owner',app_metadata:{role:'admin'}},projectUrl};
  const result=await callTool('attach_ai_pilot_character_reference',args,ctx);
  assert.deepEqual(result.reference_images,[previous,{url:imageUrl,name:'Reference'}]);
  assert.deepEqual(updates,[{reference_images:result.reference_images}]);
  row.reference_images=result.reference_images;
  await callTool('attach_ai_pilot_character_reference',args,ctx);
  assert.equal(updates.length,1);
  await assert.rejects(()=>callTool('attach_ai_pilot_character_reference',{...args,expected_revision:'stale'},ctx),/Record changed/);
  await assert.rejects(()=>callTool('attach_ai_pilot_character_reference',args,{...ctx,user:{id:'owner'}}),/administrator/);
  published=true;
  await assert.rejects(()=>callTool('attach_ai_pilot_character_reference',args,ctx),/Published AI Pilot/);
  assert.equal(updates.length,1);
});

test('studio shop editorial edits are scoped and cannot alter commercial fields',async()=>{
  const row={id:'asset',updated_at:'rev',status:'published',title:'Old',creator_name:null};
  const filters=[],patches=[];
  const db={from(){let patch;return {select(){return this;},or(v){filters.push(v);return this;},eq(){return this;},update(v){patch=v;patches.push(v);return this;},maybeSingle(){return Promise.resolve({data:patch?{...row,...patch}:row,error:null});}};}};
  const ctx={db,user:{id:'owner',app_metadata:{role:'admin'}}};
  const args={asset_id:'asset',expected_revision:'rev',fields:{creator_name:'Ai Stage One',description:'A character sheet'}};
  const result=await callTool('update_studio_shop_item',args,ctx);
  assert.equal(result.creator_name,'Ai Stage One');assert.equal(result.status,'published');
  assert.ok(filters.every(f=>f.includes('owner_id.eq."owner"')&&f.includes('owner_id.is.null')));
  assert.deepEqual(Object.keys(patches[0]).sort(),['creator_name','description','updated_at']);
  await assert.rejects(()=>callTool('update_studio_shop_item',{...args,fields:{owner_id:'other'}},ctx));
  await assert.rejects(()=>callTool('update_studio_shop_item',{...args,fields:{credit_cost:1}},ctx));
  await assert.rejects(()=>callTool('update_studio_shop_item',{...args,expected_revision:'old'},ctx),/Record changed/);
  await assert.rejects(()=>callTool('update_studio_shop_item',args,{...ctx,user:{id:'owner'}}),/administrator/);
  assert.equal(patches.length,1);
});
test('ownerless standard references require exact verified storage ownership',async()=>{
  const row={id:'asset',owner_id:null,title:'Roman',rights_confirmed:true,featured_image:imageUrl,preview_images:[projectUrl+'/storage/v1/object/public/media/other/unowned.png']};
  const db=shopDb(row);
  db.rpc=async(name,args)=>{assert.equal(name,'owned_legacy_catalog_reference_urls');assert.equal(args.p_asset_id,'asset');return {data:[imageUrl],error:null};};
  const result=await callTool('get_assets_shop_item',{asset_id:'asset'},{db,user:{id:'owner',app_metadata:{role:'admin'}},projectUrl});
  assert.deepEqual(result.reference_images,[{url:imageUrl,name:'Roman'}]);assert.equal(result.studio_owned_reference,true);
  const denied=await callTool('get_assets_shop_item',{asset_id:'asset'},{db,user:{id:'owner'},projectUrl});
  assert.equal(denied.preview_only,true);
  db.rpc=async()=>({data:null,error:{code:'unavailable'}});
  const failed=await callTool('get_assets_shop_item',{asset_id:'asset'},{db,user:{id:'owner',app_metadata:{role:'admin'}},projectUrl});
  assert.equal(failed.preview_only,true);
});
test('Vault publication uses the existing transactional RPC only after explicit approval and current price',async()=>{
  const calls=[];
  const rows={asset_category:[{id:'character'}],asset_subcategory:[{id:'roman',category_id:'character'}],asset_standard_price:[{category_id:'character',credits:300}]};
  const db={from(table){return {select(){return this;},eq(){return this;},order(){return this;},then(resolve){return Promise.resolve({data:rows[table],error:null}).then(resolve);}};},rpc:async(name,args)=>{calls.push({name,args});return {data:{ok:true,asset_id:'new',status:'published'},error:null};}};
  const ctx={db,user:{id:'owner',app_metadata:{role:'admin'}}};
  const args={vault_asset_id:'vault',category_id:'character',subcategory_id:'roman',title:'Livia',description:'Roman merchant',description_fr:'Marchande romaine',description_en:'Roman merchant',language:'en',creator_name:'Ai Stage One',tags:['rome'],expected_credits:300,rights_confirmed:true,confirmed:true};
  await assert.rejects(()=>callTool('publish_vault_asset_to_shop',{...args,confirmed:false},ctx));
  await assert.rejects(()=>callTool('publish_vault_asset_to_shop',{...args,expected_credits:20},ctx),/Sale price changed/);
  await assert.rejects(()=>callTool('publish_vault_asset_to_shop',{...args,rights_confirmed:false},ctx));
  assert.equal(calls.length,0);
  const result=await callTool('publish_vault_asset_to_shop',args,ctx);
  assert.equal(result.status,'published');assert.equal(calls[0].name,'submit_vault_asset_to_shop_complete');
  assert.equal(calls[0].args.p_expected_credits,300);assert.equal(calls[0].args.p_rights,true);
});
test('paid generation resolves authorized Shop references before invoking provider',async()=>{
  const row={id:'asset',owner_id:'owner',title:'Roman',rights_confirmed:true,featured_image:imageUrl};
  const db=shopDb(row);const calls=[];
  db.functions={invoke:async(name,body)=>{calls.push({name,body});return {data:{ok:true},error:null};}};
  const args={prompt:'test',confirmed:true,request_id:'123e4567-e89b-42d3-a456-426614174000',reference_shop_assets:[{asset_id:'asset'}]};
  await assert.rejects(()=>callTool('generate_image',args,{db,user:{id:'other'},projectUrl}),/No authorized/);
  assert.equal(calls.length,0);
  await callTool('generate_image',args,{db,user:{id:'owner'},projectUrl});
  assert.deepEqual(calls[0].body.body.reference_image_urls,[imageUrl]);
});


test('catalog descriptions display requested locale and preserve original fallback', async()=>{const {assetDescriptionForLocale,completeAssetDescriptions}=await import('../src/lib/assetDescriptions.js');const row={description:'Bonjour',original_language:'fr',description_fr:'Bonjour',description_en:'Hello'};assert.equal(assetDescriptionForLocale(row,'en'),'Hello');assert.equal(assetDescriptionForLocale(row,'fr'),'Bonjour');assert.equal(assetDescriptionForLocale({description:'Original'},'en'),'Original');assert.deepEqual(await completeAssetDescriptions(row,()=>{throw Error('unexpected provider call');}),row);const translated=await completeAssetDescriptions({description:'Bonjour',original_language:'fr'},async(s,from,to)=>{assert.equal(s,'Bonjour');assert.equal(from,'fr');assert.equal(to,'en');return 'Hello';});assert.deepEqual(translated,row);});

test('direction workspace tools reject non-admins and forbidden fields before database access',async()=>{
  const db={from(){throw Error('unexpected database access');}};
  const user={id:'member',app_metadata:{role:'member'}};
  await assert.rejects(()=>callTool('list_direction_entries',{kind:'schedule'},{db,user}),/private/);
  await assert.rejects(()=>callTool('create_direction_entry',{kind:'projects',fields:{title:'Idea',created_by_id:'other'}},{db,user:{id:'admin',app_metadata:{role:'admin'}}}));
  await assert.rejects(()=>callTool('list_direction_entries',{kind:'unknown'},{db,user}));
});
test('direction workspace creation scopes ownership and validates day and status',async()=>{
  let inserted;
  const db={from(table){assert.equal(table,'creative_direction_entry');return {insert(v){inserted=v;return this;},select(){return this;},single(){return Promise.resolve({data:inserted,error:null});}};}};
  const ctx={db,user:{id:'owner',app_metadata:{role:'admin'}}};
  await assert.rejects(()=>callTool('create_direction_entry',{kind:'schedule',fields:{title:'Task'}},ctx),/date is required/);
  await assert.rejects(()=>callTool('create_direction_entry',{kind:'schedule',fields:{title:'Task',entry_date:'2026-02-30'}},ctx),/Invalid calendar date/);
  await assert.rejects(()=>callTool('create_direction_entry',{kind:'projects',fields:{title:'Task',status:'published'}},ctx),/Invalid status/);
  const entry=await callTool('create_direction_entry',{kind:'schedule',fields:{title:'Task',entry_date:'2026-12-05',entry_time:'09:30',owner:'elio'}},ctx);
  assert.equal(entry.created_by_id,'owner');assert.equal(entry.kind,'schedule');assert.equal(entry.status,'planned');assert.equal(entry.owner,'elio');
  const journal=await callTool('create_direction_entry',{kind:'journal',fields:{title:'Daily review',entry_date:'2026-12-05'}},ctx);
  assert.equal(journal.status,'done');assert.equal(journal.progress,100);
});
test('direction entry update rejects stale revision',async()=>{
  const db={from(){return {select(){return this;},eq(){return this;},maybeSingle(){return Promise.resolve({data:{id:'entry',kind:'schedule',entry_date:'2026-12-05',updated_date:'new'},error:null});}};}};
  await assert.rejects(()=>callTool('update_direction_entry',{id:'entry',expected_revision:'old',fields:{title:'Changed'}},{db,user:{id:'owner',app_metadata:{role:'admin'}}}),/changed or permission denied/);
});

test('recurring weekday edits are admin owned, revision checked and reject duplicate responsibility ids',async()=>{
  const rows={weekday:1,theme:'Programming',department:'Development',responsibilities:[],updated_date:'v1'};
  let written=null;
  const db={from(table){assert.equal(table,'creative_direction_weekday');return {select(){return this;},eq(k,v){if(k==='created_by_id')assert.equal(v,'owner');return this;},maybeSingle(){return Promise.resolve({data:written||rows,error:null});},update(v){written={...rows,...v};return this;}};}};
  const fields={theme:'Development',department:'Engineering',responsibilities:[{id:'default-1-1',title:'Stability',owner:'both'}]};
  const ctx={db,user:{id:'owner',app_metadata:{role:'admin'}}};
  await assert.rejects(()=>callTool('save_direction_weekday',{weekday:1,fields},ctx),/changed/);
  await assert.rejects(()=>callTool('save_direction_weekday',{weekday:1,expected_revision:'v1',fields:{...fields,responsibilities:[fields.responsibilities[0],fields.responsibilities[0]]}},ctx),/Invalid weekday/);
  await assert.rejects(()=>callTool('save_direction_weekday',{weekday:1,fields},{db:null,user:{id:'member',app_metadata:{role:'member'}}}),/private/);
  const saved=await callTool('save_direction_weekday',{weekday:1,expected_revision:'v1',fields},ctx);
  assert.equal(saved.theme,'Development');assert.equal(saved.responsibilities[0].id,'default-1-1');
});
test('recurring task keys are scoped to the schedule section',async()=>{
 let inserted;
 const db={from(){return {insert(v){inserted=v;return this;},select(){return this;},single(){return Promise.resolve({data:inserted,error:null});}};}};
 const ctx={db,user:{id:'owner',app_metadata:{role:'admin'}}};
 await assert.rejects(()=>callTool('create_direction_entry',{kind:'journal',fields:{title:'Review',entry_date:'2026-12-05'},recurring_key:'default-1-1'},ctx),/only for schedule/);
 const row=await callTool('create_direction_entry',{kind:'schedule',fields:{title:'Review',entry_date:'2026-12-07'},recurring_key:'default-1-1'},ctx);
 assert.equal(row.recurring_key,'default-1-1');assert.equal(row.created_by_id,'owner');
});

test('production editorial needs are independent of publication and validated',async()=>{
  let inserted;
  const db={from(table){assert.equal(table,'creative_direction_entry');return {insert(v){inserted=v;return this;},select(){return this;},single(){return Promise.resolve({data:inserted,error:null});}};}};
  const ctx={db,user:{id:'owner',app_metadata:{role:'admin'}}};
  const create=fields=>callTool('create_direction_entry',{kind:'production',fields:{title:'Dossier',status:'published',...fields}},ctx);
  await assert.rejects(()=>create({editorial_needs:['up_to_date','translate']}),/Invalid editorial needs/);
  await assert.rejects(()=>create({editorial_needs:['review','review']}),/Invalid editorial needs/);
  await assert.rejects(()=>create({editorial_needs:['unknown']}));
  await assert.rejects(()=>callTool('create_direction_entry',{kind:'projects',fields:{title:'Project',editorial_notes:'Note'}},ctx),/only for production/);
  const row=await create({editorial_needs:['reedit','translate'],editorial_notes:'FR audio needed'});
  assert.equal(row.status,'published');
  assert.deepEqual(row.editorial_needs,['reedit','translate']);
  assert.equal(row.editorial_notes,'FR audio needed');
});
test('editorial updates preserve published status and use the existing revision guard',async()=>{
  const original={id:'entry',kind:'production',status:'published',progress:100,updated_date:'v1',editorial_needs:[]};
  let written;
  const db={from(){return {select(){return this;},eq(){return this;},update(v){written=v;return this;},maybeSingle(){return Promise.resolve({data:written?{...original,...written}:original,error:null});}};}};
  const ctx={db,user:{id:'owner',app_metadata:{role:'admin'}}};
  const row=await callTool('update_direction_entry',{id:'entry',expected_revision:'v1',fields:{editorial_needs:['withdraw'],editorial_notes:'Review first'}},ctx);
  assert.equal(row.status,'published');assert.equal(row.progress,100);assert.deepEqual(written,{editorial_needs:['withdraw'],editorial_notes:'Review first'});
});

test('production metrics are scoped to returned entries and unavailable is not zero',async()=>{
 const row={id:'entry',kind:'production',status:'published'};
 const ctx={user:{id:'owner',app_metadata:{role:'admin'}},db:{from(){return {select(){return this;},eq(){return this;},maybeSingle(){return Promise.resolve({data:row,error:null});}};},rpc(name,args){assert.equal(name,'creative_direction_dossier_metrics');assert.deepEqual(args,{p_entry_ids:['entry']});return Promise.resolve({data:[{entry_id:'entry',views:4,likes:2,comments:1}],error:null});}}};
 assert.deepEqual((await callTool('get_direction_entry',{id:'entry'},ctx)).metrics,{views:4,likes:2,comments:1});
 ctx.db.rpc=async()=>({data:null,error:{message:'unavailable'}});
 assert.equal((await callTool('get_direction_entry',{id:'entry'},ctx)).metrics,null);
});

test('linked production reads the current dossier title without overwriting tracking fields',async()=>{
 const raw={id:'entry',kind:'production',title:'Old title',dossier_id:'dossier',status:'published',editorial_needs:['translate']};
 const live={...raw,title:'New title',dossier_status:'published',dossier_audio_languages:['fr']};
 const ctx={user:{id:'owner',app_metadata:{role:'admin'}},db:{from(table){return {select(){return this;},eq(){return this;},maybeSingle(){return Promise.resolve({data:table==='creative_direction_production_live'?live:raw,error:null});}};},rpc(){return Promise.resolve({data:[],error:null});}}};
 const result=await callTool('get_direction_entry',{id:'entry'},ctx);
 assert.equal(result.title,'New title');assert.deepEqual(result.editorial_needs,['translate']);assert.deepEqual(result.dossier_audio_languages,['fr']);
});

test('writer records require admin and reject ownership or version changes',async()=>{
 const db={from(){throw Error('unexpected database access');}};
 await assert.rejects(()=>callTool('list_writer_records',{type:'manuscript'},{db,user:{id:'member',app_metadata:{role:'member'}}}),/private/);
 const ctx={user:{id:'owner',app_metadata:{role:'admin'}},db:{from(){return {};}}};
 await assert.rejects(()=>callTool('create_writer_record',{type:'manuscript',fields:{title:'A',format:'novel',language:'fr',created_by_id:'other'}},ctx));
 await assert.rejects(()=>callTool('update_writer_record',{type:'version',id:'version',expected_revision:'r',fields:{content:'x'}},ctx));
});
test('writer proposals are separate and revision checked',async()=>{
 const current={id:'section',updated_date:'r1',content:'Original',proposal:'',created_by_id:'owner'};
 let patch=null;
 const ctx={user:{id:'owner',app_metadata:{role:'admin'}},db:{from(table){assert.equal(table,'creative_manuscript_section');return {select(){return this;},eq(){return this;},update(v){patch=v;return this;},maybeSingle(){return Promise.resolve({data:patch?{...current,...patch}:current,error:null});}};}}};
 await assert.rejects(()=>callTool('update_writer_record',{type:'section',id:'section',expected_revision:'stale',fields:{proposal:'Suggestion'}},ctx),/changed/);
 const row=await callTool('update_writer_record',{type:'section',id:'section',expected_revision:'r1',fields:{proposal:'Suggestion',elio_notes:'Note'}},ctx);
 assert.equal(row.content,'Original');assert.equal(row.proposal,'Suggestion');assert.deepEqual(patch,{proposal:'Suggestion',elio_notes:'Note'});
});

import {readCreativeWorkspace,writeCreativeWorkspace} from '../src/lib/creativeWorkspaceState.js';
test('creative navigation is isolated per user and safely handles disabled storage',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 writeCreativeWorkspace('one','writer-selection',{manuscript:'m',section:'s'},storage);
 assert.deepEqual(readCreativeWorkspace('one','writer-selection',null,storage),{manuscript:'m',section:'s'});
 assert.equal(readCreativeWorkspace('two','writer-selection',null,storage),null);
 const blocked={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
 assert.equal(readCreativeWorkspace('one','tab','dashboard',blocked),'dashboard');
 assert.doesNotThrow(()=>writeCreativeWorkspace('one','tab','writer',blocked));
});

import {writerNotes,addWriterNote,editWriterNote} from '../src/lib/writerNotes.js';
test('independent writer notes preserve legacy text, identity and dates',()=>{
 const now='2026-12-05T19:00:00Z',later='2026-12-05T20:00:00Z';
 let raw=addWriterNote('Old text\n\nAnother paragraph',{id:'new',content:'New note',now});
 assert.equal(writerNotes(raw)[0].content,'Old text\n\nAnother paragraph');
 assert.equal(writerNotes(raw)[0].created_at,null);
 raw=editWriterNote(raw,'new',{status:'archived',content:'Edited'},later);
 assert.deepEqual(writerNotes(raw)[1],{id:'new',content:'Edited',status:'archived',created_at:now,updated_at:later});
 assert.equal(writerNotes(raw).length,2);
 assert.throws(()=>editWriterNote(raw,'missing',{status:'validated'},later));
 assert.throws(()=>addWriterNote(raw,{id:'huge',content:'x'.repeat(20000),now}));
});
test('connector appends and archives independent notes without overwriting chapter or legacy text',async()=>{
 let current={id:'section',updated_date:'r1',content:'Original',author_notes:'Author note',elio_notes:'Legacy',created_by_id:'owner'},patch=null;
 const ctx={user:{id:'owner',app_metadata:{role:'admin'}},db:{from(table){assert.equal(table,'creative_manuscript_section');return {select(){return this;},eq(){return this;},update(v){patch=v;return this;},maybeSingle(){if(patch){current={...current,...patch};patch=null;}return Promise.resolve({data:current,error:null});}};}}};
 const add=await callTool('update_writer_record',{type:'section',id:'section',expected_revision:'r1',fields:{note_add:{author:'elio',content:'New'}}},ctx);
 const notes=writerNotes(add.elio_notes);assert.equal(notes.length,2);assert.equal(notes[0].content,'Legacy');assert.equal(add.content,'Original');
 await assert.rejects(()=>callTool('update_writer_record',{type:'section',id:'section',expected_revision:'r1',fields:{elio_notes:'Overwrite'}},ctx),/preserve independent notes/);
 const edit=await callTool('update_writer_record',{type:'section',id:'section',expected_revision:'r1',fields:{note_update:{author:'elio',id:notes[1].id,status:'archived'}}},ctx);
 assert.equal(writerNotes(edit.elio_notes)[1].status,'archived');assert.equal(edit.author_notes,'Author note');
});

test('published editorial and Vault image tools are declared with scoped access',()=>{
  const names=TOOLS.map(tool=>tool.name);
  for(const name of ['get_dossier_editorial_sheet','update_dossier_editorial_sheet','search_vault_images','get_vault_image']) assert.ok(names.includes(name));
  assert.equal(TOOLS.find(t=>t.name==='get_dossier_editorial_sheet').annotations.readOnlyHint,true);
  assert.equal(TOOLS.find(t=>t.name==='update_dossier_editorial_sheet').annotations.readOnlyHint,false);
  assert.equal(TOOLS.find(t=>t.name==='search_vault_images').annotations.readOnlyHint,true);
  assert.equal(TOOLS.find(t=>t.name==='get_vault_image').annotations.readOnlyHint,true);
});
test('published editorial updates require administrator access and a real Dossier',async()=>{
  await assert.rejects(()=>callTool('update_dossier_editorial_sheet',{dossier_id:'dossier',fr_text:'Bonjour'},{db:{from(){throw Error('must not query');}},user:{id:'member',app_metadata:{role:'member'}}}),/administrator/);
  await assert.rejects(()=>callTool('update_dossier_editorial_sheet',{dossier_id:'dossier',fr_text:'Bonjour'},{db:{from(){return {select(){return this;},or(){return this;},eq(){return this;},maybeSingle(){return Promise.resolve({data:null,error:null});}};}},user:{id:'admin',app_metadata:{role:'admin'}}}),/not found or not accessible/);
});
test('Vault image tools reject non-image records and scope retrieval to the signed-in owner',async()=>{
  let row={id:'asset',name:'Portrait',url:imageUrl,media_type:'video',created_by_id:'owner'};
  const filters=[];
  const db={from(){return {select(){return this;},or(value){filters.push(value);return this;},eq(){return this;},maybeSingle(){return Promise.resolve({data:row,error:null});}};}};
  await assert.rejects(()=>callTool('get_vault_image',{asset_id:'asset'},{db,user:{id:'owner'},projectUrl}),/not an image/);
  row={...row,media_type:'image'};
  const result=await callTool('get_vault_image',{asset_id:'asset'},{db,user:{id:'owner'},projectUrl});
  assert.equal(result.url,imageUrl);
  assert.ok(filters.some(value=>value.includes('created_by_id.eq."owner"')));
});


test('complete Dossier Editorial Sheet tools expose every editor field and group workflow',()=>{
  const byName=new Map(TOOLS.map(tool=>[tool.name,tool]));
  const read=byName.get('get_dossier_editorial_sheet');
  const update=byName.get('update_dossier_editorial_sheet');
  assert.ok(read);assert.ok(update);
  for(const field of ['dossier_id'])assert.ok(read.inputSchema.required.includes(field));
  for(const field of ['fr_text','en_text','fr_audio_url','en_audio_url','slideshow_audio_url','slides'])assert.ok(Object.hasOwn(update.inputSchema.properties,field));
  for(const name of ['link_dossier_editorial_group','update_dossier_editorial_group','unlink_dossier_editorial_group_member','search_vault_media','get_vault_media'])assert.ok(byName.has(name));
  assert.equal(update.annotations.readOnlyHint,false);
  assert.equal(read.annotations.readOnlyHint,true);
});

test('editorial slide validation preserves captions and rejects unsafe media URLs',()=>{
  const slide={id:'s1',url:'https://cdn.example.com/slide.jpg',captionFr:'Légende FR',captionEn:'English caption'};
  assert.deepEqual(validateEditorialSlides([slide]),[slide]);
  assert.throws(()=>validateEditorialSlides([{url:'javascript:alert(1)'}]),/HTTPS/);
  assert.throws(()=>validateEditorialSlides([{url:'https://cdn.example.com/a.jpg',captionFr:4}]),/caption/);
});

test('large FotoPlay reads and save receipts retain revision and selectable text without media',()=>{
  const row={id:'p',updated_date:'v',chapters:[{id:'c',segments:[{id:'s',narration_text:'Bonjour',media:'x'.repeat(110000)}]}]};
  const result=fotoPlayResult(row);
  assert.equal(result.updated_date,'v');
  assert.equal(result.chapters[0].segments[0].narration_text,'Bonjour');
  assert.ok(JSON.stringify(result).length<1000);
  assert.throws(()=>fotoPlayResult(row,{chapter_id:'c',segment_id:'missing'}));
  assert.throws(()=>fotoPlayResult(row,{chapter_id:'missing'}));
  const small={id:'p',chapters:[]};
  assert.equal(fotoPlayResult(small),small);
  row.chapters[0].segments.push({id:'other',summary:'x'.repeat(110000)});
  assert.ok(fotoPlayResult(row).text_omitted);
  assert.equal(fotoPlayResult(row,{chapter_id:'c',segment_id:'s'}).chapters[0].segments.length,1);
});

const modelOwner={id:'fd3ceec1-0d99-4d7e-9793-284e342efe90',app_metadata:{role:'admin'}};
const replacement={model_key:'openai/gpt-4.1-mini',expected_model:'anthropic/claude-opus-4.6',expected_revision:2,confirmed:true};
function textFixture(){
 const calls=[];
 const route={route_key:'invoke-llm|aistage/text-service',service:'invoke-llm',kind:'text',model_key:replacement.expected_model,revision:2,enabled:true};
 const models=[];
 const schema={components:{schemas:{Input:{properties:{prompt:{},image_input:{},system_prompt:{}}}}}};
 const db={functions:{invoke:async(name,{body})=>{
   assert.equal(name,'admin-models');
   calls.push(body.action);
   if(body.action==='overview')return {data:{assignments:[{...route}],route_options:[],models,audit:['private']}};
   if(body.action==='import_model')return {data:{model_key:body.model_key,schema,name:'gpt-4.1-mini'}};
   if(body.action==='save_model'){
     assert.equal(body.model.capabilities.pricing.quantity,1000000);
     assert.equal(body.model.output_unit_price_usd,1.6);
     assert.equal(body.model.unit_price_usd,0.4);
     models.push(body.model);
     return {data:body.model};
   }
   if(body.action==='save_assignment'){
     assert.equal(body.assignment.route_key,route.route_key);
     assert.equal(body.assignment.revision,route.revision);
     route.model_key=body.assignment.model_key;
     route.revision++;
     return {data:route};
   }
   throw Error('Unexpected admin operation');
 }}};
 return {ctx:{db,user:modelOwner},calls};
}
test('text model controls require the owner, exact inputs and current revision',async()=>{
 const {ctx,calls}=textFixture();
 for(const user of [{id:'someone',app_metadata:{role:'admin'}},{id:modelOwner.id}]){
   await assert.rejects(callTool('get_text_vision_model',{},{...ctx,user}),/owner/);
   await assert.rejects(callTool('set_text_vision_model',replacement,{...ctx,user}),/owner/);
 }
 for(const change of [{confirmed:false},{service:'studio-ai-assistant'},{unit_price_usd:0},{defaults:{}},{model_key:'https://invalid'}])
   await assert.rejects(callTool('set_text_vision_model',{...replacement,...change},ctx));
 assert.deepEqual(calls,[]);
 const overview=await callTool('get_text_vision_model',{},ctx);
 assert.equal(overview.revision,2);
 assert(!('audit' in overview));
 await assert.rejects(callTool('set_text_vision_model',{...replacement,expected_revision:1},ctx),/revision/);
 await assert.rejects(callTool('set_text_vision_model',{...replacement,model_key:'other/unknown'},ctx),/enabled/);
 assert(calls.every(action=>action==='overview'));
});
test('text model replacement checks rates and reads back the assignment without billing or generation',async()=>{
 const {ctx,calls}=textFixture();
 const original=globalThis.fetch;
 try{
   let rate='2.40';
   globalThis.fetch=async url=>{
     assert.equal(url,'https://replicate.com/openai/gpt-4.1-mini');
     const prices=['input','output'].map((k,i)=>({metric:'token_'+k+'_count',title:'per million '+k+' tokens',price:'$'+(i?'1.60':rate)}));
     const data={model:{owner:'openai',name:'gpt-4.1-mini'},billingConfig:{current_tiers:[{prices}]}};
     return new Response('<script type="application/json">'+JSON.stringify(data)+'</script>');
   };
   await assert.rejects(callTool('set_text_vision_model',replacement,ctx),/rates changed/);
   assert(!calls.includes('save_model'));
   rate='0.40';
   const result=await callTool('set_text_vision_model',replacement,ctx);
   assert.equal(result.model_key,replacement.model_key);
   assert.equal(result.revision,3);
   assert.deepEqual(calls.slice(-6),['overview','import_model','save_model','overview','save_assignment','overview']);
   await assert.rejects(callTool('set_text_vision_model',replacement,ctx),/revision/);
   assert.equal(calls.filter(action=>action==='save_assignment').length,1);
 }finally{globalThis.fetch=original;}
});

test('Published MIM music permits only a scoped Vault append with rights review',async()=>{
  const {appendMusic}=await import('../server/mcp/mimMusic.js');
  const fields={mim_music_append:{vault_asset_id:'audio'}};
  const args={type:'dossier',id:'book',expected_revision:'rev',fields};
  const user={id:'owner'};
  await assert.rejects(()=>callTool('update_creative_record',{...args,fields:{...fields,title:'unexpected'}},{user}),/not allowed/);
  const asset={name:'Connexion',url:'https://example.com/song.mp3',media_type:'audio'};
  const book={id:'book',status:'published',created_by_id:'owner',mobile_enabled:true,mobile_public_id:'MOB',updated_date:'rev',
    appearance:{preset:'story',mimAuthor:{enabled:true},mimMusic:{builtins:false,tracks:[{url:'https://example.com/first'}]}}};
  let writes=0,blocked=false;
  const db={from(table){
    assert.equal(table,'dossier');
    let patch,matches=true;
    return {select(){return this;},eq(key,value){matches &&= book[key]===value;return this;},
      update(data){patch=data;return this;},maybeSingle(){
        if(!matches)return {data:null};
        if(patch){assert.deepEqual(Object.keys(patch),['appearance']);writes++;Object.assign(book,patch);}
        return {data:book};
      }};
  }};
  const registry=async(_,owner,body)=>{
    assert.equal(owner,user.id);
    if(body.action==='check'){
      assert.deepEqual(body.form.musicUrls,['https://example.com/first',asset.url]);
      return {checks:blocked?[{state:'inactive'}]:[],review:1,rightsScope:'current'};
    }
    assert.equal(body.action,'issue');
    assert.equal(body.confirmRights,true);
    return {record:{edition:2}};
  };
  const run=(who=user,item=asset)=>appendMusic({db,user:who},args,item,registry,{});
  await assert.rejects(()=>run({id:'other'}),/owner/);
  await assert.rejects(()=>run(user,{...asset,media_type:'image'}),/audio/);
  assert.equal((await run()).preview,true);
  Object.assign(fields.mim_music_append,{confirm_rights:true,rights_scope:'current'});
  await assert.rejects(run,/Review/);
  fields.mim_music_append.confirm_review=true;
  blocked=true;
  await assert.rejects(run,/Inactive/);
  assert.equal(writes,0);
  blocked=false;
  assert.equal((await run()).registered,true);
  assert.equal((await run()).already_present,true);
  assert.equal(writes,1);
  assert.equal(book.appearance.mimMusic.builtins,false);
  assert.equal(book.appearance.mimAuthor.enabled,true);
  assert.equal(book.appearance.mimMusic.tracks.length,2);
});

test('Narration batches preserve covers, text, existing audio and empty sheets and use the approved Vault',async()=>{
  const {runBatch,sheets}=await import('../server/mcp/narration.js');
  const section=(content,opts='')=>'<section data-novel-book-page="true" '+opts+'>'+content+'</section>';
  const old=section('Already','data-novel-audio-url="https://example.com/old"');
  const cover='data-novel-cover="https://example.com/intro"';
  const original=old+section('<p>Air &amp; eau</p><p>Suite</p>',cover)+section('<p><br></p>')+
    section('<audio data-novel-page-audio="true" src="https://example.com/p4"></audio>Other');
  const row={id:'chapter',title:'Conte',content:original,page_type:'text',updated_date:'r1'};
  const db={from(){
    let update;
    return {select(){return this;},eq(){return this;},order(){return this;},range(){return {data:[row]};},
      update(p){update=p;return this;},maybeSingle(){
        if(update)Object.assign(row,update);
        return {data:{...row}};
      }};
  }};
  const cache=new Map(),vaultItems=[];
  const store={read:key=>cache.get(key),create(k,v){assert.ok(!cache.has(k));cache.set(k,v);}};
  let generations=0,fail=true,price=3;
  const vault={folder:id=>({name:'Title',id}),save(fields){
    if(fail)throw Error('Interrupted');
    vaultItems.push(fields);return {id:'asset'};
  }};
  const model_key='elevenlabs/v3',voice='Reginald';
  const call=(service,body,key)=>{
    if(body.action==='options')return {options:[{model_key,schema:{components:{schemas:{Input:{properties:{voice:{enum:[voice]}}}}}}}]};
    if(service==='ai-price-quote')return {credits:price,provider_cost_usd:0.01,model_key};
    assert.equal(service,'generateSpeech');
    assert.equal(body.text,'Air & eau Suite');
    assert.equal(body.voice,voice);
    assert.ok(key);
    generations++;
    return {file_url:'https://example.com/narration',credit_cost:0,model_key,voice};
  };
  const run=req=>runBatch({db,user:{}},{id:'book',updated_date:'rev'},req,call,store,async()=>{},null,vault);
  const quote=await run({action:'quote',model_key,voice,language_code:'fr',folder_id:'folder'});
  assert.equal(quote.pages,1);
  assert.equal(quote.chapters[0].existing,2);
  assert.equal(quote.chapters[0].empty,1);
  const request={action:'run',batch_id:quote.batch_id,max_credits:3,max_provider_usd:0.01};
  await assert.rejects(()=>run(request),/approval/);
  request.confirmed=true;
  row.content=original.replace('Suite','Edit');
  assert.equal((await run(request)).blocked[0].reason,'changed');
  row.content=original;
  price=4;
  assert.equal((await run(request)).blocked[0].reason,'price_changed');
  price=3;
  assert.equal(generations,0);
  await assert.rejects(()=>run(request),/Interrupted/);
  fail=false;
  assert.equal((await run(request)).remaining,0);
  assert.equal((await run(request)).already_narrated,1);
  assert.equal(generations,1);
  assert.equal(vaultItems[0].name,'Conte — page 02 — Reginald');
  assert.equal(vaultItems[0].folder_id,'folder');
  assert.ok(row.content.startsWith(old));
  assert.ok(row.content.includes(cover));
  assert.equal(sheets(row)[1].existing,true);
  assert.equal(sheets(row)[1].text,'Air & eau Suite');
});

test('A single approved narration command drives 51 pages without further MCP requests',async()=>{
  const {runBatch}=await import('../server/mcp/narration.js');
  const {startJob,consume,progress,jobStatus}=await import('../server/mcp/narrationQueue.js');
  const row={id:'c',page_type:'text',title:'Story',updated_date:'rev',content:
    Array.from({length:51},(_,i)=>'<section data-novel-book-page="true"><p>Page '+i+'</p></section>').join('')};
  const db={from(){
    let patch;
    return {eq(){return this;},select(){return this;},order(){return this;},range(){return {data:[row]};},
      update(fields){patch=fields;return this;},maybeSingle(){Object.assign(row,patch);return {data:{...row}};}};
  }};
  const jobs=[],cache=new Map(),saved=[];
  const store={read:k=>cache.get(k),create(k,v){assert.ok(!cache.has(k));cache.set(k,v);}};
  const vault={folder:id=>({id,name:'Test'}),save:fields=>({id:saved.push(fields)})};
  const book={id:'b',updated_date:'rev',status:'published'};
  const model_key='elevenlabs/v3',voice='Reginald';
  let generations=0;
  const invoke=(service,body)=>{
    if(body.action==='options')return {options:[{model_key,schema:{components:{schemas:{Input:{properties:{voice:{enum:[voice]}}}}}}}]};
    if(service==='ai-price-quote')return {model_key,credits:2,provider_cost_usd:0.01};
    assert.equal(service,'generateSpeech');
    return {voice,model_key,file_url:'https://example.com/'+(++generations)+'.mp3',credit_cost:0};
  };
  const send=job=>{jobs.push(job);};
  const ctx={db,user:{id:'owner'},enqueueNarration:args=>startJob(args,'test',Math.floor(Date.now()/1000)+1200,'owner',send)};
  const perform=(req,worker)=>runBatch({...ctx,narrationWorker:worker},book,req,invoke,store,async()=>{},null,vault);
  const {batch_id}=await perform({action:'quote',folder_id:'folder',model_key,language_code:'fr',voice});
  await assert.rejects(()=>perform({action:'run',batch_id}),/approval/);
  assert.equal(jobs.length,0);
  for(const action of ['simulate','run']){
    const result=await perform({batch_id,action,confirmed:action==='run',max_provider_usd:0.51,max_credits:102});
    assert.equal(result.state,'queued');
    assert.equal(jobs.length,1);
    assert.equal(generations,0);
    while(jobs.length){
      const task=jobs.shift();
      const execute=job=>progress(store,batch_id,job,()=>perform(job.args.fields.narration_batch,job));
      await consume(task,execute,send);
      if(task.step===0)await execute(task);
    }
    const end=await jobStatus(store,batch_id,result.job_id);
    assert.equal(end.state,'complete');
    assert.equal(end.offset,51);
    assert.equal(end.simulated,action==='simulate');
    assert.equal(generations,action==='simulate'?0:51);
    assert.equal(saved.length,generations);
  }
});

test('Narration worker pauses on a blocker, retries transient failures and rejects expired starts',async()=>{
  const {progress,consume,startJob}=await import('../server/mcp/narrationQueue.js');
  const store={read(){},create(){}};
  const job={step:1,offset:3,generated:3,debited:0,id:'test',expires:Date.now()/1000+200};
  await assert.rejects(()=>startJob({},'secret',1,'owner',()=>{}),/Renew/);
  const fail=async()=>{throw Error('private');};
  await assert.rejects(()=>progress(store,'batch',job,fail),/private/);
  const status=await progress(store,'batch',{...job,lastAttempt:true},fail);
  assert.equal(status.state,'paused');
  assert.equal(status.blocked[0].reason,'worker_error');
  await consume(job,()=>progress(store,'batch',job,()=>({blocked:[{reason:'price_changed'}],remaining:4})),()=>assert.fail('must not continue'));
});

function setFixture(){
  const projectUrl='https://example.test';
  const media=projectUrl+'/storage/v1/object/public/media/u/';
  const user={id:'u',email:'owner@example.test'};
  let record=null,conflict=false;
  const db={from(table){
    assert.equal(table,'set_designer_project');
    let write,insert,scoped=false,conditions={};
    const read=()=>{
      assert.ok(insert||scoped);
      if(!insert&&(!record||Object.entries(conditions).some(([k,v])=>record[k]!==v)))return null;
      if(write){
        if(conflict)return null;
        if(!insert)assert.ok(conditions.updated_date&&conditions.id);
        record={...record,...structuredClone(write),id:'salon'};
      }
      return structuredClone(record);
    };
    return {
      select(){return this;},order(){return this;},eq(k,v){conditions[k]=v;return this;},
      or(filter){assert.equal(filter,'created_by_id.eq."u",and(created_by_id.is.null,user_email.eq."owner@example.test")');scoped=true;return this;},
      insert(p){write=p;insert=true;return this;},update(p){write=p;return this;},
      ilike(k,q){assert.equal(k,'name');assert.equal(q,'%salon%');return this;},
      range(){return {data:[read()]};},maybeSingle(){return {data:read()};}
    };
  }};
  const ctx={db,user,projectUrl};
  return {ctx,media,call:(name,args)=>callTool(name,args,ctx),conflict:()=>{conflict=true;}};
}
test('Décors connector saves, reopens and patches one object while preserving the rest',async()=>{
  const {call,media,conflict}=setFixture();
  const fields={name:'salon',views:[{slot:0,url:media+'hero.jpg'}],variants:[{view:'Hero',time:'night',url:media+'night.jpg'}],items:[
    {section:'extracted_elements',id:'sofa',fields:{name:'Canapé',source_image_url:media+'hero.jpg',bbox:[1,2,700,900],board:{url:media+'sheet.jpg',crop:media+'crop.jpg'}}},
    {section:'pending_elements',id:'rug',fields:{name:'Tapis'}},
    {section:'zone_shots',id:'fire',fields:{day:media+'mantel.jpg'}},
    {section:'composition_elements',id:'prop',fields:{image_url:media+'vase.jpg'}}
  ]};
  const created=await call('create_set_project',{fields});
  const list=await call('list_set_projects',{query:'salon'});
  assert.deepEqual(list.records,[created.summary]);
  for(const key of ['saved','pending','boards','composition','zones','images'])assert.equal(created.summary[key],1);
  const id=created.summary.id;
  const {data:before}=await call('get_set_project',{id});
  const args={id,expected_updated_date:before.updated_date,fields:{items:[{section:'extracted_elements',id:'sofa',fields:{appearance:'velours'}}]}};
  await assert.rejects(call('update_set_project',{...args,expected_updated_date:'stale'}),/changed/);
  const saved=await call('update_set_project',args);
  assert.ok(saved.verified);
  const {data:after}=await call('get_set_project',{id});
  before.reference_sheet.extracted_elements[0].appearance='velours';
  assert.deepEqual(after.reference_sheet.extracted_elements,before.reference_sheet.extracted_elements);
  for(const key of ['pending_elements','zone_shots','view_variants','views'])assert.deepEqual(after.reference_sheet[key],before.reference_sheet[key]);
  assert.deepEqual(after.composition_elements,before.composition_elements);
  args.expected_updated_date=after.updated_date;
  await assert.rejects(call('update_set_project',{...args,fields:{items:[{section:'extracted_elements',id:'sofa',remove:true}]}}),/confirmation/);
  conflict();
  await assert.rejects(call('update_set_project',args),/not confirmed/);
});
test('Décors tools isolate projects and validate references and payment consent',async()=>{
  const {call,ctx,media}=setFixture();
  await assert.rejects(call('create_set_project',{fields:{user_email:'other',name:'test'}}),/not allowed/);
  await assert.rejects(call('create_set_project',{fields:{name:'test',views:[{slot:0,url:'https://external.test/image'}]}}),/storage/);
  await assert.rejects(callTool('list_set_projects',{},{}),/Authentication/);
  await call('create_set_project',{fields:{name:'test',views:[{slot:0,url:media+'hero.jpg'}]}});
  await assert.rejects(call('get_set_project',{id:'unowned'}),/not accessible/);
  const args={prompt:'test',set_references:{id:'salon',urls:[media+'hero.jpg']}};
  await assert.rejects(call('generate_image',args),/required/);
  Object.assign(args,{confirmed:true,request_id:'12345678-abcd-4321-8abc-123456789012'});
  await assert.rejects(call('generate_image',{...args,set_references:{id:'salon',urls:[media+'other.jpg']}}),/not in this set/);
  ctx.db.functions={invoke:async(name,{body})=>{assert.equal(name,'generate-image');assert.deepEqual(body.reference_image_urls,args.set_references.urls);return {data:{file_url:media+'new.jpg'}};}};
  await call('generate_image',args);
});

test('Marketing access is owner only, revision checked, with no publishing fields',async()=>{
  const user={id:'fd3ceec1-0d99-4d7e-9793-284e342efe90',app_metadata:{role:'admin'}};
  const id='b14e3c89-9f3e-4b5e-b65f-ff5197658e72';
  const fields={title:'Studio',network:'linkedin',brand:'sckript',destination_path:'/fr/participate/props'};
  await assert.rejects(callTool('read_marketing',{kind:'draft'},{user:{...user,id}}),/owner/);
  await assert.rejects(callTool('save_marketing_draft',{fields:{...fields,approved_at:'now'}},{user}),/not allowed/);
  await assert.rejects(callTool('save_marketing_draft',{fields:{...fields,destination_path:'//other'}},{user}),/destination/);
  await assert.rejects(callTool('save_marketing_media',{fields:{name:'Photo'}},{user}),/rights/);
  const db={from(table){assert.equal(table,'marketing_publication_drafts');return this},
    insert(row){assert.deepEqual(row,fields);return this},select(){return this},eq(){return this},
    single(){return {data:{...fields,id,updated_at:'r2'}}}};
  assert.equal((await callTool('save_marketing_draft',{fields},{db,user})).revision,'r2');
  await assert.rejects(callTool('save_marketing_draft',{fields,id,expected_revision:'r1'},{db,user}),/latest revision/);
});
test('All Sckript bilingual campaign links target landing sectors',async()=>{
  const {sectors,destination,mediaBrands}=await import('../src/lib/marketingPublishing.js');
  const rows=JSON.parse((await import('node:fs')).readFileSync(new URL('../src/lib/participation.json',import.meta.url),'utf8'));
  assert.equal(sectors.length,11);
  for(const lang of ['en','fr'])for(const sector of sectors){
    assert.ok(rows.find(r=>r.section_key==='participate_'+sector)?.fr_content?.eyebrow);
    const url=destination({brand:'sckript',destination_path:'/'+lang+'/participate/'+sector});
    assert.equal(url.href,'https://sckript.com/?lang='+lang+'#participate/'+sector);
  }
  assert.deepEqual(mediaBrands('sckript'),['sckript']);
  assert.equal(destination({brand:'aistage',destination_path:'/test'}).href,'https://aistage.one/test');
  assert.equal(destination({brand:'sckript',destination_path:'/en/participate/bad'}),null);
});

test('Production DNA: owner-only profile access, five sectors, partial edits and concurrent changes',async()=>{
  const {profile,packProfile,compileDNA}=await import('../src/lib/productionDNA.js');
  const user={id:'fd3ceec1-0d99-4d7e-9793-284e342efe90',app_metadata:{role:'admin'}};
  const id='b14e3c89-9f3e-4b5e-b65f-ff5197658e72',brand='sckript',sector='people';
  const old={id,brand,sector,language:'both',name:'Rita',revision:id,archived:false,
    kind:'file',body:'cloudflare-r2',source_id:'private',usage_notes:packProfile({notes:'Keep',voices:'FR'})};
  const rows=[old,...['visual','graphics','motion','sound','sets','messages'].map(sector=>({...old,sector})),
    {...old,archived:true},{...old,brand:'leplateau'}];
  let race=false;
  const db={from(table){
    assert.equal(table,'marketing_production_dna');
    const filters=[];let changes;
    const matches=()=>rows.filter(r=>filters.every(f=>f(r)));
    return {select(){return this},order(){return this},eq(k,v){filters.push(r=>r[k]===v);return this},
      in(k,v){filters.push(r=>v.includes(r[k]));return this},
      range(a,b){return {data:matches().slice(a,b+1)}},
      update(v){changes=v;if(race)old.revision=id;return this},
      maybeSingle(){const row=matches()[0];if(row&&changes)Object.assign(row,changes);return {data:row}}};
  }};
  const read=args=>callTool('read_production_dna',{brand,...args},{db,user});
  const patch=(fields,expected_revision=id)=>callTool('update_production_dna',{brand,id,sector,fields,expected_revision},{db,user});
  const all=await read({});
  assert.deepEqual(all.records.map(x=>x.sector),['people','visual','visual','motion','sound','sets']);
  assert.equal((await read({limit:2})).next_offset,2);
  assert.equal((await read({sector})).records.length,1);
  assert.equal((await read({sector,id})).attributes.voices,'FR');
  assert.ok(!JSON.stringify(all).includes('private'));
  await assert.rejects(callTool('read_production_dna',{brand},{user:{...user,id}}),/owner/);
  await assert.rejects(callTool('update_production_dna',{brand,id,sector,fields:{name:'X'},expected_revision:id},{user:{...user,app_metadata:{}}}),/owner/);
  await assert.rejects(patch({source_id:'change'}),/not allowed/);
  await assert.rejects(patch({attributes:{duration:'12'}}),/sector/);
  await assert.rejects(patch({notes:'x'.repeat(6000)}),/6000/);
  const saved=await patch({attributes:{role:'Direction artistique'}});
  assert.notEqual(saved.revision,id);
  assert.equal(saved.attributes.voices,'FR');
  assert.equal(profile(old).notes,'Keep');
  assert.equal(old.body,'cloudflare-r2');
  assert.equal(old.source_id,'private');
  assert.equal(compileDNA([old],brand,'fr').resources[0].attributes.role,'Direction artistique');
  await assert.rejects(patch({name:'stale'}),/latest revision/);
  race=true;
  await assert.rejects(patch({name:'race'},saved.revision),/latest revision/);
  assert.equal(old.name,'Rita');
});

test('SCENORAMA compact reads preserve legacy character boxes and limit master URLs to verified single segment requests',()=>{
  const origin='https://example.test';
  const url=origin+'/storage/v1/object/public/media/cast.jpg';
  const box={x:.2,y:0,w:.3,h:.95};
  const panel={image_url:url,face_zones:{source:url,roles:[{id:'r',box},{id:'h',hidden:true}]}};
  const row={characters:[{id:'r',name:'Rose'},{id:'h',name:'Henry'}],
    chapters:[{id:'c',segments:[{id:'s',character_ids:['r','h'],comic_panels:[panel]}]}]};
  const args={chapter_id:'c',segment_id:'s'};
  const entry=()=>fotoPlayResult(row,args,origin).character_zones[0];
  assert.equal(fotoPlayResult(row,{chapter_id:'c'},origin).character_zones[0].image_url,undefined);
  assert.deepEqual(entry().roles,[{id:'r',name:'Rose',box},{id:'h',name:'Henry',hidden:true}]);
  assert.equal(entry().image_url,url);
  panel.image_url=url+'?secret=1';
  assert.deepEqual(entry().roles,[]);
  panel.face_zones.source=panel.image_url;
  assert.equal(entry().image_url,undefined);
});

test('Owned lodge text patch checks revisions and project, leaves published media intact',async()=>{
  const original={projectId:'p',roles:[{id:'r',intro:''}],options:[{id:'v',image:'original'}]};
  const rows={dossier:{id:'d',created_by_id:'u',status:'published',updated_date:'current',appearance:{scenoramaLodge:original,theme:'theme'}},
    author_story_project:{id:'p',created_by_id:'u',published_dossier_id:'d',characters:[{id:'r'}]}};
  const db={from(k){let row=rows[k],change;return {select(){return this},update(v){change=v;return this},
    eq(key,v){if(row?.[key]!==v)row=null;return this},maybeSingle(){if(change&&row)Object.assign(row,change);return {data:row}}}}};
  const patch={project_id:'p',roles:[{id:'r',intro:'Actrice'}],looks:[{id:'v',name:'Robe',description:'Satin',keywords:['rouge']}]};
  const run=(delta={},user='u',revision='current')=>callTool('update_creative_record',{type:'dossier',id:'d',expected_revision:revision,fields:{lodge_text:{...patch,...delta}}},{db,user:{id:user}});
  await assert.rejects(run({},'other'));
  await assert.rejects(run({},'u','old'));
  await assert.rejects(run({project_id:'other'}));
  await assert.rejects(run({looks:[{...patch.looks[0],image:'new'}]}));
  await assert.rejects(run({roles:[{id:'unlinked',intro:'x'}]}));
  assert.equal(rows.dossier.appearance.scenoramaLodge,original);
  await run();
  assert.equal(rows.dossier.appearance.scenoramaLodge.options[0].image,'original');
  assert.equal(rows.dossier.appearance.scenoramaLodge.roles[0].intro,'Actrice');
  assert.equal(rows.dossier.appearance.theme,'theme');
});

function scenoramaSource(status='published', column='chapters'){
  const row={id:'p',created_by_id:'owner',updated_date:'v1',status,published_dossier_id:'book',
    chapters:[{id:'c',title:'I',segments:[
      {id:'s',status:'approved',image_url:'master',text_overlay_applied_signature:'old',
        text_boxes:[{id:'a',type:'dialogue',text:'Hi',audio_url:'take',order:1,x:30},
          {id:'b',type:'narration',text:'Night',audio_url:'other',order:2}]},
      {id:'empty',text_boxes:[],comic_panels:[{zones:['actor']}]}]},
      {id:'two',segments:[]}]};
  const db={from(table){
    assert.equal(table,'author_story_project');
    const where={};
    let patch;
    return {select(){return this;},or(filter){assert.match(filter,/created_by_id/);return this;},
      eq(k,v){where[k]=v;return this;},
      update(data){assert.deepEqual(Object.keys(data),[column]);patch=data;return this;},
      async maybeSingle(){
        if(patch){
          assert.equal(where.updated_date,'v1');
          assert.equal(where.status,status);
          if(status==='published'){
            assert.equal(where.created_by_id,'owner');
            if(patch.chapters) assert.equal(where.published_dossier_id,'book');
          }
        }
        if(Object.entries(where).some(([k,v])=>row[k]!==v))return {data:null};
        if(patch)Object.assign(row,patch,{updated_date:'v2'});
        return {data:structuredClone(row)};
      }};
  }};
  const edit=(patch,revision='v1')=>callTool('update_creative_record',{id:'p',type:'author_story_project',
    expected_revision:revision,fields:{chapter_text:{chapter_id:'c',...patch}}},{db,user:{id:'owner'}});
  return {edit,row,db};
}

test('SCENORAMA exposes chapter writing and edits the source without republishing',async()=>{
  const schema=await callTool('get_creative_schema',{type:'author_story_project'},{});
  assert.ok(schema.source_only_patch.chapter_text.properties.segment_texts.items.properties.append);
  const {row,edit}=scenoramaSource();
  const before=structuredClone(row);
  await edit({title:'I bis',brief:'Indice',source_excerpt:'La clé',segment_texts:[
    {segment_id:'s',edits:[{box_id:'a',text:'Qui est là ?'}]},
    {segment_id:'empty',summary:'Entrée',narration_text:'Minuit',append:[
      {type:'dialogue',text:'Rose ?'},{type:'narration',text:'Silence.'}]}]});
  assert.equal(row.status,'published');
  assert.equal(row.chapters[0].source_excerpt,'La clé');
  assert.deepEqual(row.chapters[1],before.chapters[1]);
  const [first,next]=row.chapters[0].segments;
  assert.equal(first.image_url,'master');
  assert.equal(first.text_overlay_applied_signature,'');
  assert.deepEqual(first.text_boxes[0],{...before.chapters[0].segments[0].text_boxes[0],text:'Qui est là ?',audio_stale:true});
  assert.deepEqual(first.text_boxes[1],before.chapters[0].segments[0].text_boxes[1]);
  assert.deepEqual(next.comic_panels,before.chapters[0].segments[1].comic_panels);
  assert.deepEqual(next.text_boxes.map(b=>[b.order,b.type]),[[1,'dialogue'],[2,'narration']]);
  assert.ok(next.text_boxes[0].id && next.text_boxes[0].id!==next.text_boxes[1].id);
  await assert.rejects(edit({brief:'retry'}),/changed/);
});

test('SCENORAMA rejects invalid batches atomically, inaccessible projects and non-text fields',async()=>{
  const {row,edit}=scenoramaSource();
  const before=structuredClone(row);
  for(const patch of [{status:'draft'},{chapter_id:'missing',title:'X'},{segment_texts:[]},
    {segment_texts:[{segment_id:'s',summary:'X'},{segment_id:'empty',edits:[{box_id:'a',text:'X'}]}]},
    {segment_texts:[{segment_id:'s',append:[{type:'dialogue',text:'X',audio_url:'bad'}]}]},
    {segment_texts:[{segment_id:'s',texts:['one']}]},
    {segment_texts:[{segment_id:'s',summary:'X'},{segment_id:'s',summary:'Y'}]}])
    await assert.rejects(edit(patch));
  assert.deepEqual(row,before);
  row.created_by_id='someoneElse';
  await assert.rejects(edit({brief:'X'}),/permission/);
  await assert.rejects(scenoramaSource('archived').edit({brief:'X'}),/draft/);
});

test('SCENORAMA preserves legacy draft line edits and skips identical writes',async()=>{
  const {row,edit}=scenoramaSource('draft');
  await edit({segment_texts:[{segment_id:'s',texts:['Hi','Night']}]});
  assert.equal(row.updated_date,'v1');
  await edit({segment_texts:[{segment_id:'s',texts:['Bonjour','Night']}]});
  assert.equal(row.chapters[0].segments[0].text_boxes[0].text,'Bonjour');
});

test('SCENORAMA cast name edits preserve role identities and reject unrelated fields or stale revisions',async()=>{
  const {db,row}=scenoramaSource('published','characters');
  row.characters=[{id:'a',name:'Old',voice:'voice1',image_url:'portrait'},{id:'b',name:'Other'}];
  const rename=(fields,rev='v1',owner='owner')=>callTool('update_creative_record',{
    type:'author_story_project',id:'p',expected_revision:rev,fields:{cast_name:{role_id:'a',...fields}}
  },{db,user:{id:owner}});
  await assert.rejects(rename({name:'New'},'v0'));
  await assert.rejects(rename({name:'New'},'v1','stranger'));
  for(const fields of [{name:'other'},{name:' '},{name:'New',voice:'X'},{role_id:'missing',name:'New'}])
    await assert.rejects(rename(fields));
  const before=structuredClone(row);
  await rename({name:'New'});
  before.characters[0].name='New';
  before.updated_date='v2';
  assert.deepEqual(row,before);
});

function masterFixture() {
  const projectUrl = 'https://studio.example',
    path = projectUrl + '/storage/v1/object/public/media/owner/';
  const row = {
    id: 'p',
    status: 'published',
    published_dossier_id: 'book',
    updated_date: 'v1',
    created_by_id: 'owner',
    production_settings: { custom: 42 },
    characters: [{ id: 'rose', name: 'Rose', image_url: path + 'rose.jpg' }],
    locations: [{ id: 'set', name: 'Salon', image_url: path + 'room.jpg' }],
    chapters: [
      {
        id: 'a',
        source_excerpt: 'SCÈNE 1 — Le salon\nSCÈNE 2 — Suite',
        master_reference_url: path + 'wide.jpg',
        segments: [
          {
            id: 's',
            character_ids: ['rose'],
            location_ids: ['set'],
            character_directions: { rose: { look: 'furious' } },
            text_boxes: [{ id: 'line' }],
          },
        ],
      },
    ],
  };
  const log = [],
    state = { cost: 8, model: 'google/nano-banana-3' };
  const db = {
    from(name) {
      assert.equal(name, 'author_story_project');
      const where = {};
      let change;
      return {
        select() {
          return this;
        },
        eq(key, value) {
          where[key] = value;
          return this;
        },
        update(patch) {
          change = patch;
          return this;
        },
        async maybeSingle() {
          assert.equal(where.id, row.id);
          assert.ok(where.created_by_id);
          if (Object.keys(where).some((k) => where[k] !== row[k])) return { data: null };
          if (!change) return { data: structuredClone(row) };
          assert.deepEqual(Object.keys(change), ['production_settings']);
          assert.equal(where.updated_date, row.updated_date);
          assert.equal(where.status, row.status);
          assert.equal(where.published_dossier_id, 'book');
          if (state.conflict) return { data: null };
          Object.assign(row, change, { updated_date: row.updated_date + 'x' });
          return { data: { id: row.id, updated_date: row.updated_date } };
        },
      };
    },
    functions: {
      async invoke(name, params) {
        log.push({ name, ...params });
        if (name === 'ai-price-quote') return { data: { credits: state.cost, model_key: state.model } };
        assert.equal(name, 'generate-image');
        return { data: { file_url: path + 'generated.jpg', credit_cost: state.cost } };
      },
    },
  };
  const ctx = { projectUrl, db, user: { id: 'owner' } };
  const args = { type: 'author_story_project', id: 'p' };
  const read = (options = {}) =>
    callTool('get_creative_record', { ...args, chapter_id: 'a', content_offset: 0, ...options }, ctx);
  const patch = (options, rev = row.updated_date) =>
    callTool(
      'update_creative_record',
      {
        ...args,
        expected_revision: rev,
        fields: { master: { chapter_id: 'a', script_number: 1, segment_ids: ['s'], ...options } },
      },
      ctx,
    );
  return { ctx, row, log, state, read, patch, path };
}
test('MASTER discovery, scene suggestions, paged galleries and continuity preview are read only', async () => {
  const { ctx, row, log, read, patch } = masterFixture();
  const schema = await callTool('get_creative_schema', { type: 'author_story_project' }, ctx);
  assert.ok(schema.master.schema.properties.action.enum.includes('generate'));
  const page = await read({ content_length: 2 });
  assert.equal(page.next_offset, 2);
  assert.equal(page.entries[1].scene.script_number, 1);
  assert.equal((await read({ content_offset: 2, segment_id: 's' })).entries.at(-1).gallery.id, 'rose');
  const preview = await patch({ action: 'preview', image: { source: 'chapter' } });
  assert.equal(preview.references.length, 3);
  assert.match(preview.prompt, /Cast: Rose — look: furious/);
  assert.equal(row.updated_date, 'v1');
  assert.equal(log.length, 0);
});
test('MASTER shared images, versions and scene activation preserve source, scripts and other settings', async () => {
  const { row, patch, read, path } = masterFixture();
  const before = structuredClone(row.chapters);
  const one = await patch({ action: 'save', image: { source: 'chapter' } });
  const two = await patch({ action: 'reuse', script_number: 2, master_id: one.master.id });
  assert.equal(two.master.id, one.master.id);
  const version = await patch({
    action: 'save',
    master_id: one.master.id,
    title: 'Cadre',
    position_x: 76,
    image: { source: 'upload', url: path + 'new.jpg' },
    references: [{ item_id: 'rose', urls: [] }],
  });
  assert.equal(version.master.parent_id, one.master.id);
  assert.equal(version.master.position_x, 76);
  assert.deepEqual(version.master.references.rose, []);
  const lib = row.production_settings.scenorama;
  assert.equal(lib.masters.length, 2);
  assert.deepEqual(lib.masters[0], one.master);
  assert.equal(lib.scenes[1].active_master_id, one.master.id);
  assert.equal(lib.scenes[0].active_master_id, version.master.id);
  assert.equal(row.production_settings.custom, 42);
  assert.deepEqual(row.chapters, before);
  assert.equal((await read()).master_count, 2);
});
test('MASTER rejects unknown IDs, foreign URLs, unsafe edits, unauthorized and stale writes', async () => {
  const { ctx, row, patch, log, read, path } = masterFixture();
  for (const bad of [
    { character_ids: ['ghost'] },
    { segment_ids: ['ghost'] },
    { image: { source: 'upload', url: path.replace('owner', 'other') + 'new.jpg' } },
    { references: [{ item_id: 'rose', urls: [path + 'other.jpg'] }] },
    { script_number: 1.2 },
    { production_settings: {} },
    { master_id: 'missing' },
  ]) {
    await assert.rejects(patch({ action: 'save', image: { source: 'chapter' }, ...bad }));
  }
  await assert.rejects(patch({ action: 'quote' }, 'old'));
  row.published_dossier_id = null;
  await assert.rejects(patch({ action: 'save', image: { source: 'chapter' } }));
  ctx.user.id = 'other';
  await assert.rejects(read());
  assert.equal(log.length, 0);
  assert.equal(row.updated_date, 'v1');
});
test('MASTER uses approved exact quote, Replicate service and idempotency key, without automatic retries', async () => {
  const { patch, state, row, log, path } = masterFixture();
  const q = await patch({ action: 'quote' });
  const run = {
    action: 'generate',
    confirmed: true,
    request_id: '11111111-1111-4111-8111-111111111111',
    max_credits: q.credits,
    quote_id: q.quote_id,
  };
  await assert.rejects(patch({ ...run, direction: 'changed' }));
  await assert.rejects(patch({ ...run, confirmed: false }));
  state.cost = 17;
  await assert.rejects(patch(run));
  assert.equal(log.filter((e) => e.name === 'generate-image').length, 0);
  state.cost = 8;
  state.model = 'other/model';
  await assert.rejects(patch(run));
  state.model = 'google/nano-banana-3';
  const saved = await patch(run);
  assert.equal(saved.master.source, 'generated');
  assert.equal(saved.master.source_prompt, q.prompt);
  assert.equal(log.at(-1).headers['x-idempotency-key'], run.request_id);
  assert.deepEqual(log.at(-1).body, {
    prompt: q.prompt,
    model_key: 'google/nano-banana-3',
    resolution: '2K',
    max_credits: 8,
    aspect_ratio: '16:9',
    reference_image_urls: [path + 'room.jpg', path + 'rose.jpg'],
  });
  await assert.rejects(patch(run, 'v1'));
  assert.equal(log.filter((e) => e.name === 'generate-image').length, 1);
  assert.equal(row.production_settings.scenorama.masters.length, 1);
});
test('MASTER handles conflicts after generation and enforces the image limit before billing', async () => {
  const { patch, state, row, log, path } = masterFixture();
  const q = await patch({ action: 'quote' });
  state.conflict = true;
  const result = await patch({
    action: 'generate',
    confirmed: true,
    request_id: '11111111-1111-4111-8111-111111111111',
    max_credits: q.credits,
    quote_id: q.quote_id,
  });
  assert.equal(result.saved, null);
  assert.equal(result.file_url, path + 'generated.jpg');
  assert.equal(row.updated_date, 'v1');
  row.characters = Array.from({ length: 15 }, (_, i) => ({
    id: 'r' + i,
    name: 'R' + i,
    image_url: path + i + '.jpg',
  }));
  const count = log.length;
  await assert.rejects(patch({ action: 'quote', character_ids: row.characters.map((c) => c.id) }), /14 images/);
  assert.equal(log.length, count);
});

async function plateFixture() {
  const f = masterFixture();
  const one = await f.patch({ action: 'save', image: { source: 'chapter' } });
  const second = await f.patch({ action: 'reuse', script_number: 2, master_id: one.master.id });
  const draft = {
    master_id: one.master.id,
    shot: 'reaction',
    character_ids: ['rose'],
    expression: 'Furieuse',
    crop: { x: 0.1, y: 0.3, w: 0.2, h: 0.6 },
  };
  const run = (opts, expected_revision = f.row.updated_date) =>
    callTool(
      'update_creative_record',
      {
        type: 'author_story_project',
        id: 'p',
        expected_revision,
        fields: { plate: { scene_id: one.scene.id, ...opts } },
      },
      f.ctx,
    );
  return { ...f, one, second, draft, run };
}
test('PLATES support seven shots, independent face boxes and reuse without touching dialogue', async () => {
  const { one, second, draft, row, run, path, read, log } = await plateFixture();
  const script = structuredClone(row.chapters);
  for (const shot of ['wide', 'medium', 'closeup', 'dialogue', 'reaction', 'action', 'insert']) {
    const { prompt, references } = await run({ ...draft, shot, action: 'preview', crop_url: path + 'region.png' });
    assert.match(prompt, /1:1/);
    assert.match(prompt, /16:9/);
    assert.match(prompt, /Furieuse/);
    assert.equal(references[0].url, one.master.image_url);
    assert.equal(references[1].url, path + 'region.png');
  }
  const { plate } = await run({ ...draft, action: 'save', image_url: path + 'rose.png' });
  const box = { x: 0.4, y: 0.1, w: 0.25, h: 0.45 };
  const marked = await run({ action: 'faces', plate_id: plate.id, roles: [{ id: 'rose', box }] });
  assert.deepEqual(marked.plate.face_zones.roles[0].box, box);
  assert.deepEqual(marked.plate.crop, draft.crop);
  await run({ action: 'reuse', plate_id: plate.id, scene_id: second.scene.id });
  const lib = row.production_settings.scenorama;
  assert.equal(lib.plates.length, 1);
  assert.ok(lib.scenes.every((s) => s.plate_ids[0] === plate.id));
  assert.deepEqual(lib.masters[0], one.master);
  assert.deepEqual(row.chapters, script);
  assert.equal((await read()).plate_count, 1);
  assert.equal(log.length, 0);
  for (let i = 0; i < 6; i++) await run({ ...draft, action: 'save', image_url: path + 'v' + i + '.jpg' });
  assert.equal(row.production_settings.scenorama.plates.length, 7);
});
test('PLATES reject foreign sources, invalid selections, stale changes and altered quotes', async () => {
  const { draft, row, path, log, run } = await plateFixture();
  const v = row.updated_date;
  for (const bad of [
    { master_id: 'other' },
    { shot: 'unknown' },
    { crop: { x: 0.8, y: 0.5, w: 0.8, h: 0.1 } },
    { character_ids: ['ghost'] },
    { crop_url: 'https://other.test/x.jpg' },
    { references: [{ item_id: 'rose', urls: [path + 'unlisted.jpg'] }] },
  ]) {
    await assert.rejects(run({ ...draft, action: 'quote', ...bad }));
  }
  await assert.rejects(run({ ...draft, action: 'save', image_url: path + 'r.png' }, 'old'));
  assert.equal(log.length, 0);
  const q = await run({ ...draft, action: 'quote' });
  const paid = {
    ...draft,
    action: 'generate',
    quote_id: q.quote_id,
    max_credits: q.credits,
    confirmed: true,
    request_id: '11111111-1111-4111-8111-111111111111',
  };
  await assert.rejects(run({ ...paid, expression: 'other' }));
  await assert.rejects(run({ ...paid, confirmed: false }));
  assert.equal(row.updated_date, v);
  const saved = await run(paid);
  assert.equal(saved.plate.source, 'generated');
  assert.equal(saved.plate.image_url, path + 'generated.jpg');
  assert.equal(log.at(-1).body.aspect_ratio, '1:1');
  assert.equal(log.at(-1).body.model_key, 'google/nano-banana-3');
  assert.equal(log.at(-1).body.resolution, '2K');
  assert.equal(log.at(-1).body.max_credits, q.credits);
  assert.equal(log.filter((r) => r.name === 'generate-image').length, 1);
});

test('MONTAGE preview and save link a scene once and retain every source, line and other segment', async () => {
  const { row, ctx, one, read, log } = await plateFixture();
  const script = structuredClone(row.chapters);
  const shot = { scene_id: one.scene.id, source_id: one.master.id, seconds: 2 };
  const shots = [
    shot,
    { ...shot, seconds: 4, transition: 'dissolve', camera: { start: { zoom: 2 }, end: { zoom: 3 } } },
  ];
  const send = (options) =>
    callTool(
      'update_creative_record',
      {
        type: 'author_story_project',
        id: row.id,
        expected_revision: row.updated_date,
        fields: {
          montage: { chapter_id: 'a', segment_id: 's', action: 'save', current_ids: [], shots, ...options },
        },
      },
      ctx,
    );
  const version = row.updated_date;
  const preview = await send({ action: 'preview' });
  assert.equal(preview.duration, 6);
  assert.equal(row.updated_date, version);
  await assert.rejects(send({ shots: [{ ...shot, source_id: 'missing' }] }));
  await assert.rejects(send({ shots: [{ ...shot, camera: { start: { zoom: 9 }, end: {} } }] }));
  const saved = await send({});
  assert.equal(saved.edit_ids.length, 2);
  assert.notEqual(saved.edit_ids[0], saved.edit_ids[1]);
  await assert.rejects(send({ shots: [] }));
  const page = await read({ segment_id: 's' });
  assert.deepEqual(
    page.entries.filter((x) => x.edit).map((x) => x.edit.id),
    saved.edit_ids,
  );
  const revised = await send({
    current_ids: saved.edit_ids,
    shots: [{ ...shot, id: saved.edit_ids[1], seconds: 5 }],
  });
  assert.equal(revised.duration, 5);
  assert.deepEqual(revised.edit_ids, [saved.edit_ids[1]]);
  assert.deepEqual(row.chapters, script);
  assert.equal(row.production_settings.scenorama.masters.length, 1);
  assert.equal(log.length, 0);
});

test('MIM connector previews alternate durations without storing takes, validates relative links and preserves their IDs', async () => {
  const { row, ctx, one } = await plateFixture();
  const segment = row.chapters[0].segments[0];
  segment.text_boxes[0].text = 'Dites-moi, Madame Rose';
  segment.audio_sequence = [{ box_id: 'line', start: 0, end: 8 }];
  const shots = Array.from({ length: 4 }, (_, i) => ({
    scene_id: one.scene.id,
    source_id: one.master.id,
    timing: { line_id: 'line', from: i / 4, to: (i + 1) / 4, ...(i === 2 ? { word: 'Rose' } : {}) },
  }));
  const send = (opts) =>
    callTool(
      'update_creative_record',
      {
        type: 'author_story_project',
        id: 'p',
        expected_revision: row.updated_date,
        fields: {
          montage: { action: 'preview', chapter_id: 'a', segment_id: 's', current_ids: [], shots, ...opts },
        },
      },
      ctx,
    );
  const before = structuredClone(row);
  const trials = [{ line_id: 'line', duration: 12, words: [{ word: 'Rose', start: 7 }] }];
  assert.deepEqual((await send({ trials })).starts, [0, 3, 7, 9]);
  assert.deepEqual(row, before);
  await assert.rejects(send({ action: 'save', trials }));
  await assert.rejects(send({ shots: [{ ...shots[0], seconds: 3 }] }));
  assert.deepEqual((await send({ shots: shots.slice(1) })).starts, [2,4,6]);
  await assert.rejects(send({ shots: [shots[0],shots[0]] }));
  const first = await send({ action: 'save' });
  assert.equal(first.duration, 8);
  const result = await send({
    action: 'save',
    current_ids: first.edit_ids,
    shots: shots.map((s, i) => ({ ...s, id: first.edit_ids[i] })),
  });
  assert.deepEqual(result.edit_ids, first.edit_ids);
  const retained = structuredClone(row.production_settings.scenorama.edits[0]);
  const trimmed = await send({ action:'save', current_ids:first.edit_ids,
    shots:[{...shots[0],id:first.edit_ids[0]}] });
  assert.equal(trimmed.duration,2);
  assert.deepEqual(row.production_settings.scenorama.edits,[retained]);
  assert.deepEqual(row.chapters, before.chapters);
  assert.equal(JSON.stringify(row).includes('trials'), false);
});

test('Décors master group order, shared plates, boxes, validation and revision protection',async()=>{
  const {call,media}=setFixture();
  const source=media+'hero.jpg';
  const items=['left','right'].map(id=>({section:'extracted_elements',id,fields:{
    name:id,source_image_url:source,bbox:[10,10,80,90],board:{url:media+'door.jpg',crop:media+id+'.png'}
  }}));
  const {summary:{id,updated_date}}=await call('create_set_project',{fields:{name:'salon',views:[{slot:0,url:source}],items}});
  const save=(reference_groups,expected_updated_date=updated_date)=>call('update_set_project',{id,expected_updated_date,fields:{reference_groups}});
  const doors={name:'Portes',members:[{id:'left',views:['front'],direction:'wood'},{id:'right',boxes:[[880,120,960,820]]}]};
  for(const member of [{id:'missing'},{id:'left',boxes:[[1,2,0,4]]},{id:'left',views:['pattern']},{id:'left',views:['full','front']}]){
    await assert.rejects(save([{...doors,members:[member]}]),/reference|placement/);
  }
  await assert.rejects(save([{...doors,members:[{id:'left'},{id:'left'}]}]),/repeated/);
  await assert.rejects(save([doors],'stale'),/changed/);
  const result=await save([doors]);
  assert.equal(result.summary.groups,1);
  const {data:[group]}=await call('get_set_project',{id,section:'reference_groups'});
  assert.deepEqual(group.ids,['left','right']);
  assert.deepEqual(group.boxes.right,[[880,120,960,820]]);
  assert.equal(group.source,source);
  const stamp=result.summary.updated_date;
  await assert.rejects(save([],stamp),/confirmation/);
  await assert.rejects(save([{...doors,id:'other'}],stamp),/Unknown/);
  await save([{id:group.id,name:'Bois',members:[{id:'left'},{id:'right'}]}],stamp);
  const {data}=await call('get_set_project',{id});
  assert.deepEqual(data.reference_sheet.reference_groups,[{...group,name:'Bois'}]);
  assert.equal(data.reference_sheet.extracted_elements.length,2);
  assert.equal(data.images[0],source);
});

test('Décors: wall layers, shared materials, copying between references, history and inspection',async()=>{
  const {call,media}=setFixture();
  const hero=media+'hero.png',board=media+'sheet.png';
  const items=['one','two'].map((id,i)=>({section:'extracted_elements',id,fields:{name:id,source_image_url:hero,
    bbox:[50+i*400,100,300+i*400,800],image_url:media+id+'.png',continuity:true,
    ...(i?{}:{board:{url:board,crop:media+'crop.png',type:'object',views:['front','three']}})}}));
  const {summary:{id}}=await call('create_set_project',{fields:{name:'salon',views:[{slot:0,url:hero}],items}});
  const read=async()=> (await call('get_set_project',{id})).data;
  const save=async fields=>call('update_set_project',{id,expected_updated_date:(await read()).updated_date,fields});
  await assert.rejects(save({geometry:{height:200,door:210}}),/geometry/);
  await assert.rejects(save({materials:[{surface:'walls',view:'shared',id:'absent'}]}),/material/);
  await assert.rejects(save({copy_references:[{source_project:'forbidden',target_id:'two',source_id:'one'}]}),/accessible/);
  const layers=[{id:'one',boxes:[[1,20,400,700]]},{id:'other',copy_of:'one',boxes:[[500,50,900,700]]},
    {id:'free',kind:'empty',boxes:[[404,30,490,600]]}];
  const wall={wall:'Left',base:'blank',stage:'architecture',layers,description:'Doors',layout:[{key:'ref:one',layer:'wall'}]};
  await assert.rejects(save({walls:[{...wall,layers:[{id:'unknown',boxes:[[1,2,4,5]]}]}]}),/reference/);
  await save({geometry:{height:300,door:215},materials:[{surface:'woodwork',view:'shared',id:'one'}],
    walls:[wall],copy_references:[{source_id:'one',target_id:'two'}],
    reference_groups:[{name:'Doors',members:[{id:'one',views:['full']},{id:'two'}]}]});
  const data=await read(),s=data.reference_sheet;
  assert.equal(s.extracted_elements[1].image_url,board);
  assert.equal(s.extracted_elements[1].board.crop,media+'two.png');
  assert.equal(s.extracted_elements[1].variants[0].image_url,media+'two.png');
  assert.equal(s.view_variants.Left.construction.architecture.copies.other.source,'one');
  const prepare=args=>call('prepare_set_operation',{id,expected_updated_date:data.updated_date,...args});
  const audit=await prepare({action:'inspect'});
  assert.equal(audit.groups[0].references,1);
  assert.equal(audit.materials[0].url,board);
  assert.deepEqual(audit.unassigned,[]);
  const design=await prepare({action:'board',item_id:'one',views:['front']});
  assert.doesNotMatch(design.input.prompt,/rear elevation/);
  assert.deepEqual(design.set_references.urls,[media+'crop.png',hero]);
  await assert.rejects(prepare({action:'night',source:media+'unlinked.png'}),/not in this set/);
  await assert.rejects(prepare({action:'inspect',expected_updated_date:'stale'}),/changed/);
  await assert.rejects(save({walls:[{...wall,layers:[]}]}),/confirmation/);
  await save({accept_pass:{view:'Left',stage:'architecture',kind:'wall',base:hero,url:media+'left.jpg'}});
  await save({accept_pass:{view:'Hero',kind:'group',group_id:s.reference_groups[0].id,base:hero,url:media+'after.jpg'}});
  const after=await read();
  assert.equal(after.images[3],media+'left.jpg');
  assert.equal(after.reference_sheet.master_passes[0].base,hero);
  assert.equal(after.reference_sheet.reference_groups[0].source,after.images[0]);
  assert.equal(after.reference_sheet.extracted_elements[1].source_image_url,after.images[0]);
  await save({copy_references:[{target_id:'two',variant_url:media+'two.png'}]});
  assert.equal((await read()).reference_sheet.extracted_elements[1].image_url,media+'two.png');
});

test('Décors previews render real PNGs in isolated storage with no paid calls or project mutation',async()=>{
  const {createCanvas,loadImage}=await import('@napi-rs/canvas');
  const {call,ctx,media}=setFixture();
  const files=new Map();
  const bucket={
    async download(key){return {data:new Blob([files.get(key)])};},
    async upload(key,bytes){files.set(key,bytes);return {};},
    getPublicUrl(key){return {data:{publicUrl:ctx.projectUrl+'/storage/v1/object/public/media/'+key}};}
  };
  ctx.db.storage={from:()=>bucket};
  const image=createCanvas(160,90),c=image.getContext('2d');
  for(const name of ['red','blue']){
    c.fillStyle=name;c.fillRect(0,0,160,90);files.set('u/'+name+'.png',await image.encode('png'));
  }
  const source=media+'red.png',url=media+'blue.png',box=[0,0,500,1000];
  const {summary:{id,updated_date}}=await call('create_set_project',{fields:{
    name:'salon',views:[{slot:0,url:source}],
    items:[{id:'chair',section:'extracted_elements',fields:{name:'chair',bbox:box,source_image_url:source,image_url:url}}],
    reference_groups:[{name:'Furniture',members:[{id:'chair'}]}],
    walls:[{wall:'Right',stage:'furniture',layers:[{id:'chair',boxes:[box]}]}]
  }});
  const {data:before}=await call('get_set_project',{id});
  const run=(action,extra={})=>call('prepare_set_operation',{id,expected_updated_date:updated_date,action,...extra});
  const get=url=>loadImage(files.get(url.split('/media/')[1]));
  const group_id=before.reference_sheet.reference_groups[0].id;
  const master=await run('master_pass',{group_id});
  assert.equal(master.input.reference_image_urls.length,2);
  assert.ok((await get(master.map)).width);
  const wall=await run('wall_pass',{view:'Right',stage:'furniture'});
  assert.equal((await get(wall.mockup)).width,1920);
  const cropped=await run('crop',{item_id:'chair'});
  assert.equal((await get(cropped.url)).width,80);
  const local=await run('local',{result:url,group_id});
  c.drawImage(await get(local.url),0,0);
  assert.equal(c.getImageData(4,4,1,1).data[2],255);
  assert.equal(c.getImageData(110,4,1,1).data[0],255);
  const graded=await run('color',{settings:{contrast:10,match:15}});
  assert.equal((await get(graded.url)).height,90);
  assert.deepEqual((await call('get_set_project',{id})).data,before);
});

test('Inventory preparation reads Studio pricing and explicit approval gates vision',async()=>{
  const {call,ctx,media}=setFixture();
  const {summary:{id,updated_date}}=await call('create_set_project',{fields:{name:'salon',views:[{slot:0,url:media+'room.png'}]}});
  const from=ctx.db.from;
  ctx.db.from=name=>name==='tool_pricing'?{
    select(){return this;},eq(){return this;},order(){return this;},limit(){return this;},maybeSingle(){return {data:{token_cost:3}};}
  }:from.call(ctx.db,name);
  let calls=0;
  ctx.db.functions={invoke:async(name,{body})=>{
    calls++;assert.equal(name,'invoke-llm');assert.deepEqual(body.file_urls,[media+'room.png']);
    return {data:{objects:[{name:'door',bbox:[5,6,100,200]}]}};
  }};
  const input={id,expected_updated_date:updated_date};
  const q=await call('prepare_set_operation',{...input,action:'inventory'});
  assert.equal(q.credits,3);
  const args={...input,request_id:crypto.randomUUID(),max_credits:3};
  await assert.rejects(call('analyze_set_inventory',args),/confirmed/);
  await assert.rejects(call('analyze_set_inventory',{...args,confirmed:true,max_credits:2}),/price changed/);
  assert.equal(calls,0);
  const review=await call('analyze_set_inventory',{...args,confirmed:true});
  assert.equal(review.items[0].name,'door');
  assert.equal(calls,1);
});

function replicateFixture(){
 const key='vendor/model', route_key='generate-image|original';
 const route={route_key,service:'generate-image',model_key:'vendor/original',kind:'image',revision:3,enabled:true};
 const state={models:[],assignments:[route],route_options:[],audit:['not returned'],calls:['not returned']};
 const calls=[];
 const ctx={user:modelOwner,db:{functions:{async invoke(endpoint,{body}){
   assert.equal(endpoint,'admin-models');
   calls.push(body.action);
   switch(body.action){
    case 'overview':return {data:structuredClone(state)};
    case 'import_model':return {data:{model_key:key,name:'model',version_id:'v1',schema:{components:{schemas:{Input:{properties:{resolution:{type:'string',enum:['1K','2K']}}}}}}}};
    case 'save_model':state.models=[{...body.model,revision:body.model.revision+1}];break;
    case 'save_route_option':state.route_options=[body.option];break;
    case 'save_assignment':Object.assign(route,body.assignment,{revision:route.revision+1});break;
    default:assert.fail(body.action);
   }
   return {data:{ok:true}};
 }}}};
 const run=(name,args={})=>callTool(name,{model_key:key,...args},ctx);
 const save={confirmed:true,expected_revision:0,kind:'image',enabled:true,
   price:{billing_type:'prediction',rules:[{label:'2K',unit_price_usd:0.0504,conditions:[{parameter:'resolution',operator:'eq',value:'2K'}]}]}};
 return {ctx,run,save,calls,route_key,state};
}
test('Replicate administration requires the owner, confirmation and a fresh provider preview',async()=>{
 const {ctx,run,save,calls}=replicateFixture();
 for(const user of [{id:modelOwner.id},{id:'other',app_metadata:{role:'admin'}}]){
  await assert.rejects(callTool('list_replicate_models',{},{...ctx,user}),/owner/);
 }
 await assert.rejects(run('save_replicate_model',{...save,confirmed:false}));
 await assert.rejects(run('save_replicate_model',{...save,schema:{}}));
 assert.deepEqual(calls,[]);
 await assert.rejects(run('save_replicate_model',{...save,import_hash:'stale'}),/preview/);
 const list=await callTool('list_replicate_models',{},ctx);
 assert.equal(list.route_count,1);
 assert.ok(!JSON.stringify(list).includes('not returned'));
 assert.ok(!calls.some(c=>c.startsWith('save')));
});
test('Replicate preview, conditional rates, option and assignment remain separate and checked',async()=>{
 const {run,save,route_key,calls,state,ctx}=replicateFixture();
 const {preview}=await run('inspect_replicate_model',{preview_import:true});
 assert.deepEqual(calls,['overview','import_model']);
 const model=await run('save_replicate_model',{...save,import_hash:preview.import_hash});
 assert.equal(model.pricing.rules[0].unit_price_usd,0.0504);
 assert.equal(model.revision,1);
 const {routes:[route]}=await callTool('list_replicate_models',{route_key},ctx);
 const params={route_key,expected_revision:3,expected_model_revision:1,expected_options_hash:route.options_hash,confirmed:true};
 await assert.rejects(run('assign_replicate_model',params),/Enable/);
 await assert.rejects(run('set_replicate_option',{...params,enabled:true,defaults:{resolution:'bad'}}),/default/);
 const opt=await run('set_replicate_option',{...params,enabled:true,defaults:{resolution:'2K'}});
 assert.equal(state.assignments[0].model_key,'vendor/original');
 await assert.rejects(run('assign_replicate_model',params),/changed/);
 params.expected_options_hash=opt.options_hash;
 const saved=await run('assign_replicate_model',params);
 assert.equal(saved.revision,4);
 assert.deepEqual(state.assignments[0].defaults,{resolution:'2K'});
 await assert.rejects(run('assign_replicate_model',params),/changed/);
 await assert.rejects(run('save_replicate_model',{expected_revision:1,enabled:false,confirmed:true}),/Reassign/);
 const fixed=await run('save_replicate_model',{expected_revision:1,confirmed:true,price:{billing_type:'prediction',unit_price_usd:0.02}});
 assert.equal(fixed.pricing.mode,'fixed');
 assert.equal(fixed.unit_price_usd,0.02);
 await assert.rejects(run('save_replicate_model',{expected_revision:1,confirmed:true,enabled:true}),/changed/);
});
