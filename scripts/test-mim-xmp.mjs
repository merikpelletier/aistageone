import {markedBlob} from '../public/mim-download.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes,createHash} from 'node:crypto';
import {prepareXmp,readXmp} from '../public/mim-xmp.js';
import {markActor,actorReceipt} from '../server/actorMark.js';
import {registryKeys} from '../server/mim.js';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const keys=registryKeys(randomBytes(32).toString('base64'));
const fixture=name=>readFile(new URL('../public/actor-guides/'+name+'.webp',import.meta.url));
const user='owner',url='https://example.invalid/owner/'+'a'.repeat(36)+'.jpg';
function storage(input){
  const files=new Map([[url.slice('https://example.invalid/'.length),input]]);
  const bucket={
    getPublicUrl:path=>({data:{publicUrl:'https://example.invalid/'+path}}),
    download:async path=>files.has(path)?{data:new Blob([files.get(path)])}:{error:'missing'},
    upload:async(path,bytes)=>{assert(!files.has(path));files.set(path,bytes);return {data:{path}}}
  };
  return {storage:{from:()=>bucket},files};
}

test('signed Actor XMP preserves the source and keeps the declared model and assets private',async()=>{
  const input=await fixture('portrait');
  const db=storage(input);
  const {certificate,file_url}=await markActor(db,user,{url,model:'private-model',sources:['private-asset']},keys);
  assert.equal(file_url,url);
  assert.equal([...db.files.keys()].filter(p=>!p.endsWith('.bin')).length,1);
  const retry=await markActor(db,user,{url},keys);
  assert.deepEqual(retry.certificate,certificate);
  const output=new Uint8Array(await (await markedBlob(new Blob([input]),certificate)).arrayBuffer());
  const result=readXmp(output);
  const record=keys.check(result.proof);
  assert.deepEqual(record,certificate.record);
  assert.equal(record.sha256,digest(result.normalized));
  assert.equal(readXmp(input),null);
  assert(!Buffer.from(output).includes('private-asset'));
  const entry=await actorReceipt(db,user,record.id,keys);
  assert.deepEqual(entry.provenance.declaredSources,['private-asset']);
  assert.equal(entry.provenance.model,'private-model');
  assert.equal(entry.provenance.original,digest(input));
  await assert.rejects(actorReceipt(db,'stranger',record.id,keys));
  await assert.rejects(markActor(db,'stranger',{url},keys));
});

test('copying a genuine signature to another image cannot preserve the signed digest',async()=>{
  const db=storage(await fixture('front'));
  const {certificate:{proof,record}}=await markActor(db,user,{url},keys);
  const other=prepareXmp(await fixture('back'),record.id,record.recordedAt).write(proof);
  assert.notEqual(digest(readXmp(other).normalized),record.sha256);
  assert.throws(()=>prepareXmp(other,record.id,record.recordedAt));
});

test('unsupported and truncated containers fail without changing the source',()=>{
  for(const bytes of [Buffer.from('invalid'),Buffer.from([255,216,255,225,255,255])]){
    const before=Buffer.from(bytes);
    assert.throws(()=>readXmp(bytes));
    assert.deepEqual(bytes,before);
  }
});
