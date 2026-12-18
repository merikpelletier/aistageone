import {markedBlob} from '../public/mim-download.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {mediaInfo} from '../public/mim-media.js';
import {readXmp} from '../public/mim-xmp.js';
import {registryKeys} from '../server/mim.js';
import {baseline,register,signedCopy} from '../server/mediaRegistry.js';
import {eventsFor,registryFetch} from '../src/lib/mimEvents.js';

const keys=registryKeys(randomBytes(32).toString('base64'));
const digest=buf=>createHash('sha256').update(buf).digest('hex');
const image=await readFile(new URL('../public/actor-guides/portrait.webp',import.meta.url));
for(const [format,input] of [
  ['mp3',Buffer.from('fffb90000000000000000000','hex')],
  ['mp3',Buffer.from('49443303000000000000fffb900000','hex')],
  ['mp4',Buffer.from('000000106674797069736f6d00000000','hex')],
  ['wav',Buffer.from('524946460c000000574156456461746100000000','hex')],
  ['jpeg',Buffer.from('ffd8ffe000044142ffda000200ffd9','hex')],
  ['png',await readFile(new URL('../public/icons/favicon-32x32.png',import.meta.url))],
  ['webp',image]
])test('signed '+format+' metadata round trip '+input.length,async()=>{
  const original=Buffer.from(input);
  const {bytes,certificate}=signedCopy(input,keys,'Studio','digest');
  const blob=await markedBlob(new Blob([input]),certificate);
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()),Buffer.from(bytes));
  assert.deepEqual(input,original);
  assert.equal(certificate.record.format,format);
  const output=mediaInfo(bytes)||readXmp(bytes);
  assert.equal(keys.check(output.proof).sha256,digest(output.normalized));
  if(mediaInfo(input))assert.deepEqual(Buffer.from(output.normalized),input);
  assert.throws(()=>signedCopy(bytes,keys,'Studio','digest'));
});
test('published register signature and unknown listing',()=>{
  assert(baseline('1e1a4831-425e-4c5a-bf72-5bd09293af63')?.createdAt);
  assert.equal(baseline('unknown'),null);
});
test('billing result preserved, identifier recorded only on completed purchase',()=>{
  assert.deepEqual(eventsFor('/rest/v1/rpc/purchase_standard_asset',{}, {ok:true,already_owned:true}),[]);
  assert.deepEqual(eventsFor('/rest/v1/rpc/purchase_standard_asset',{}, {ok:true,license_id:'l'}),[{kind:'acquisition',id:'l'}]);
  assert.deepEqual(eventsFor('/functions/v1/generateMusic',{},{job:{status:'processing'}}),[]);
  const [event]=eventsFor('/functions/v1/generateVideo',{prompt:'private text',reference_image_urls:['https://source']},{file_url:'https://output'});
  assert.deepEqual(event.refs,['https://source']);assert(!JSON.stringify(event).includes('private text'));
});
test('register a file once, retain source, no external downloads',async()=>{
  const files=new Map([['person/source.webp',image]]);
  let uploaded=0;
  const bucket={
    getPublicUrl:p=>({data:{publicUrl:'https://unit.test/'+p}}),
    download:async p=>files.has(p)?{data:new Blob([files.get(p)])}:{error:'missing'},
    upload:async(p,b)=>{uploaded++;assert(!files.has(p));files.set(p,b);return {data:{}}}
  };
  const db={storage:{from:()=>bucket}};
  const body={kind:'media',id:'Studio',url:'https://unit.test/person/source.webp'};
  const first=await register(db,'person',body,keys);
  assert(!first.signedUrl);
  assert.equal(first.certificate.record.schema,'MIM/Media/1');
  assert(![...files.keys()].some(path=>path.includes('/mim-copies/')));
  const again=await register(db,'person',body,keys);
  assert.deepEqual(first.certificate,again.certificate);
  assert.equal(uploaded,1);
  const other=await register(db,'other',body,keys);
  assert(!other.signedUrl);
  assert.equal(other.certificate.record.schema,'MIM/Event/1');
});
test('a registry error never replays a paid operation',async()=>{
  const old=globalThis.fetch;
  try{
    const calls=[];
    globalThis.fetch=async url=>{calls.push(String(url));return calls.length===1?Response.json({ok:true,license_id:'lic'}):new Response('',{status:500});};
    const url='https://example.org/rest/v1/rpc/purchase_standard_asset';
    const response=await registryFetch('https://example.org')(url,{method:'POST',body:'{}',headers:{authorization:'Bearer test'}});
    assert.equal((await response.json()).license_id,'lic');
    assert.deepEqual(calls,[url,'/api/mim']);
  }finally{globalThis.fetch=old;}
});
test('previously registered entry remains verifiable without a live catalog result',async()=>{
  const {listing}=await import('../server/mediaRegistry.js');
  const offline={from:()=>{throw Error('offline')}};
  const item=await listing(offline,'1e1a4831-425e-4c5a-bf72-5bd09293af63');
  assert.equal(item.unchanged,null);
  assert.equal(item.scope,'Historical listing only');
  await assert.rejects(listing(offline,'not-registered'));
});
test('the open listing is compared independently of server access',async()=>{
  const {matchesListing}=await import('../src/lib/mimEvents.js');
  const row={id:'test',created_at:'date',title:'Original',creator_name:'Artist',featured_image:'url',preview_images:[]};
  const snapshot=createHash('sha256').update(JSON.stringify(row)).digest('base64url');
  assert.equal(await matchesListing({...row,views:5},snapshot),true);
  assert.equal(await matchesListing({...row,title:'Updated'},snapshot),false);
  assert.equal(await matchesListing(row,null),null);
});
test('a replaced shop image changes the signed edition input and preserves the initial snapshot',async()=>{
  const {inspect,hash}=await import('../server/mim.js');
  const {catalogVersions}=await import('../server/mediaRegistry.js');
  const id='1e1a4831-425e-4c5a-bf72-5bd09293af63';
  const row={id,status:'published',featured_image:'first',preview_images:[]};
  const db={from(table){
    const q={select:()=>q,in:()=>q,eq:()=>q,order:()=>({data:table==='catalog_asset'?[row]:[]})};
    return q;
  }};
  const read=()=>inspect(db,'owner',{asset_id:id},'holder',keys);
  const first=await read();
  assert.equal(hash(first),hash(await read()));
  row.featured_image='replacement';
  const second=await read();
  assert.notEqual(hash(first),hash(second));
  assert.equal(second.catalogVersions[0].initial,baseline(id).snapshot);
  assert.notEqual(second.catalogVersions[0].atRegistration,first.catalogVersions[0].atRegistration);
  row.status='archived';
  assert.equal((await read()).catalogVersions[0].atRegistration,null);
  assert.deepEqual(catalogVersions([id,id],[]),[ {id,initial:baseline(id).snapshot,atRegistration:null} ]);
});
test('owner shop copies and repeated uses preserve the first signature and distinct version receipts',async()=>{
  const files=new Map();
  const row={id:'asset',status:'published',featured_image:'first'};
  const bucket={
    getPublicUrl:()=>({data:{publicUrl:'https://unit.test/'}}),
    download:async p=>files.has(p)?{data:new Blob([files.get(p)])}:{error:'missing'},
    upload:async(p,b)=>{if(files.has(p))return {error:'exists'};files.set(p,b);return {data:{}}}
  };
  const db={storage:{from:()=>bucket},from(table){
    const q={select:()=>q,eq:()=>q,in:()=>table==='catalog_asset'?{data:[row]}:q,
      order:()=>({data:[]}),single:()=>({data:{id:'license',asset_id:'asset'}})};
    return q;
  }};
  const path='person/oloshop/test.webp';
  files.set(path,image);
  const event={kind:'media',url:'https://unit.test/'+path,id:'Vault',sources:['asset']};
  const first=await register(db,'person',event,keys);
  assert(!first.signedUrl);
  assert.equal(first.certificate.record.schema,'MIM/Media/1');
  assert(![...files.keys()].some(path=>path.includes('/mim-copies/')));
  const receipt=await register(db,'person',{kind:'acquisition',id:'license'},keys);
  assert.deepEqual(receipt.details.catalogVersions,first.details.catalogVersions);
  row.featured_image='replacement';
  assert.deepEqual((await register(db,'person',event,keys)).certificate,first.certificate);
  await register(db,'person',event,keys);
  assert.equal([...files.keys()].filter(p=>p.includes('/usage/')).length,2);
  assert.equal(files.get(path),image);
  assert(!(await register(db,'other',event,keys)).signedUrl);
});

test('existing signed download links remain available without rewriting history',async()=>{
  const {mediaPath}=await import('../server/mediaRegistry.js');
  const url='https://unit.test/person/old.webp';
  const path=mediaPath('person',url);
  const legacy={signedUrl:'https://unit.test/person/mim-copies/old.webp'};
  const db={storage:{from:()=>({download:async p=>{
    assert.equal(p,path);
    return {data:new Blob([keys.seal(p,legacy)])};
  }})}};
  assert.deepEqual(await register(db,'person',{kind:'media',url,id:'Vault'},keys),legacy);
});
test('a changed source cannot be downloaded with the old mark',async()=>{
  const {certificate}=signedCopy(image,keys,'Studio','digest');
  const changed=await readFile(new URL('../public/actor-guides/front.webp',import.meta.url));
  await assert.rejects(markedBlob(new Blob([changed]),certificate),/Original changed/);
});
