import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {registry} from '../api/mim.js';
import {registryKeys,references,licenseState,hash} from '../server/mim.js';

const keys=registryKeys(randomBytes(32).toString('base64'));
test('signature and confidential file are bound to content and edition',()=>{
  const data={holder:'Test author'};
  const signed=keys.issue(data);
  assert.deepEqual(keys.check(signed),data);
  assert.throws(()=>keys.check('AAAA.'+signed.split('.')[1]));
  const blob=keys.seal('one',data);
  assert(!blob.includes('Test author'));
  assert.deepEqual(keys.open('one',blob),data);
  assert.throws(()=>keys.open('two',blob));
  blob[13]^=1;
  assert.throws(()=>keys.open('one',blob));
});
test('serialized character references, owner and license expiry',()=>{
  const r=references([JSON.stringify({_design:{photo_sources:{front:{source_asset_id:'asset'}}}})]);
  assert.deepEqual([...r.ids],['asset']);
  const license={buyer_id:'user',asset_id:'asset',status:'active',purchase_date:'2020-01-01'};
  const state=opts=>licenseState('asset','user',[],[{...license,...opts}]);
  assert.equal(state({}),'active');
  assert.equal(state({status:'revoked'}),'inactive');
  assert.equal(state({expiration_date:'2021-01-01'}),'inactive');
  assert.equal(state({buyer_id:'someone'}),'unknown');
  assert.equal(licenseState('asset','user',[{id:'asset',owner_id:'user'}],[]),'owner');
});
test('owner-only, draft, issuance, replay, chained revision and withdrawal',async()=>{
  const dossier={id:'abc',created_by_id:'owner',status:'draft',mobile_enabled:true,mobile_public_id:'MOB-123',title:'Test',appearance:null};
  const files=new Map();
  const pages=[];
  const db={
    from(table) {
      const q={select:()=>q,eq:()=>q,order:()=>q,single:()=>({data:{...dossier}}),range:()=>({data:pages})};
      return q;
    },
    storage:{from:()=>({
      list:dir=>({data:[...files.keys()].filter(p=>p.startsWith(dir+'/')).sort().reverse().map(p=>({name:p.split('/').pop()}))}),
      download:path=>({data:new Blob([files.get(path)])}),
      upload:(path,data)=>{assert(!files.has(path));files.set(path,data);return {data:{path}};}
    })}
  };
  const run=(action,extra={},user='owner')=>registry(db,user,{id:'abc',action,...extra},keys);
  await assert.rejects(run('history',{},'stranger'));
  await assert.rejects(run('issue'));
  await run('declare',{holder:'Private name'});
  assert.equal((await run('history')).holder,'Private name');
  dossier.status='published';
  const publish=async (confirmRights=false)=>run('issue',{confirmRights,rightsScope:(await run('check')).rightsScope});
  const originalScope=(await run('check')).rightsScope;
  await assert.rejects(publish(),/confirmation required/);
  const cert=await publish(true);
  const first=(await run('history')).confirmedAt;
  assert.ok(Date.parse(first));
  const privateFile=await run('download',{edition:1});
  assert.equal(privateFile.rightsConfirmation.confirmedBy,'owner');
  assert.equal(privateFile.rightsConfirmation.confirmedAt,first);
  assert.ok(!JSON.stringify(cert).includes('confirmedBy'));
  assert.deepEqual(keys.check(cert.proof),cert.record);
  assert(!JSON.stringify(cert).includes('Private name'));
  assert.equal((await publish()).record.edition,1);
  dossier.appearance={mimAuthor:{enabled:true,publicationLinks:[{url:'https://example.org'}]}};
  assert.equal((await publish()).record.edition,1);
  dossier.title='New title';
  const next=await publish();
  assert.equal(next.record.previous,hash(cert.proof));
  assert.equal(next.record.edition,2);
  assert.equal((await run('history')).confirmedAt,first);
  // Simulate an edition created before confirmations were recorded.
  const path=[...files.keys()].find(key=>key.endsWith('/000000002.bin'));
  const legacy=keys.open(path,files.get(path));
  delete legacy.rightsConfirmation;
  files.set(path,keys.seal(path,legacy));
  const savedBytes=files.get(path);
  assert.equal((await run('history')).confirmedAt,null);
  await assert.rejects(publish(),/confirmation required/);
  assert.deepEqual(await publish(true),next);
  assert.equal(files.get(path),savedBytes);
  const restored=await run('history');
  assert.ok(restored.confirmedAt);
  assert.equal((await run('download',{edition:2})).rightsConfirmation.confirmedAt,restored.confirmedAt);
  assert.deepEqual(await publish(),next);
  dossier.description='Revised summary';
  assert.equal((await run('history')).confirmedAt,null);
  await assert.rejects(publish(),/confirmation required/);
  delete dossier.description;
  dossier.cover_image='new-cover';
  assert.equal((await run('history')).confirmedAt,null);
  delete dossier.cover_image;
  pages.push({id:'one',content:'page'});
  assert.equal((await run('history')).confirmedAt,null);
  await assert.rejects(run('issue',{rightsScope:originalScope,confirmRights:true}),/changed/);
  await assert.rejects(publish(),/confirmation required/);
  assert.equal((await publish(true)).record.edition,3);
  assert.ok((await run('history')).confirmedAt);
  pages[0].content='Different';
  assert.equal((await run('history')).confirmedAt,null);
  dossier.status='unpublished';
  assert.equal((await run('history')).history.length,3);
  assert.equal(hash((await run('download',{edition:1})).provenance),cert.record.sha256);
});
