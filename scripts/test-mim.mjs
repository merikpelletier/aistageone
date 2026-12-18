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
  const db={
    from(table) {
      const q={select:()=>q,eq:()=>q,order:()=>q,single:()=>({data:{...dossier}}),range:()=>({data:[]})};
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
  const cert=await run('issue');
  assert.deepEqual(keys.check(cert.proof),cert.record);
  assert(!JSON.stringify(cert).includes('Private name'));
  assert.equal((await run('issue')).record.edition,1);
  dossier.appearance={mimAuthor:{enabled:true,publicationLinks:[{url:'https://example.org'}]}};
  assert.equal((await run('issue')).record.edition,1);
  dossier.title='New title';
  const next=await run('issue');
  assert.equal(next.record.previous,hash(cert.proof));
  assert.equal(next.record.edition,2);
  dossier.status='unpublished';
  assert.equal((await run('history')).history.length,2);
  assert.equal(hash((await run('download',{edition:1})).provenance),cert.record.sha256);
});
