import {mediaPath,mediaEntry} from './mediaRegistry.js';
import {createHash,randomBytes} from 'node:crypto';
import {prepareXmp,readXmp} from '../public/mim-xmp.js';
import {checked,hash} from './mim.js';

const sha256=b=>createHash('sha256').update(b).digest('hex');
const safeId=id=>typeof id==='string' && /^[\w-]{1,128}$/.test(id);

export async function markActor(db,user,body,keys) {
  const bucket=db.storage.from('media');
  const root=bucket.getPublicUrl(user+'/').data.publicUrl;
  const url=body.url;
  // Never request a URL supplied by the caller. Accept only the generator's
  // storage layout in this account and read via the authenticated bucket.
  if(!safeId(user)||typeof url!=='string'||!url.startsWith(root)) throw Error('Not owned');
  const name=url.slice(root.length);
  if(!/^[a-f0-9-]{36}\.(jpg|jpeg|webp|png)$/i.test(name)) throw Error('Invalid source');
  const previous=await mediaEntry(db,user,url,keys);
  if(previous?.certificate?.record.schema==='MIM/Actor/1'){
    return {file_url:url,certificate:previous.certificate,sources:previous.details.declaredSources};
  }
  const source=await checked(bucket.download(user+'/'+name));
  if(source.size>52428800) throw Error('Source too large');
  const input=Buffer.from(await source.arrayBuffer());
  const id=randomBytes(12).toString('hex');
  const recordedAt=new Date().toISOString();
  const xmp=prepareXmp(input,id,recordedAt);
  const path=user+'/mim-actor/'+id;
  const sources=[...new Set((body.sources||[]).filter(safeId))].slice(0,64);
  const parents=[...new Set((body.parents||[]).filter(s=>typeof s==='string' && /^[0-9a-f]{24}$/.test(s)))].slice(0,32);
  const provenance={owner:user,original:sha256(input),model:String(body.model||'').slice(0,180),
    declaredSources:sources,parents,sourceUrlHash:hash(url)};
  const record={issuer:'AISTAGE.ONE',schema:'MIM/Actor/1',id,recordedAt,
    format:xmp.format,sha256:sha256(xmp.write('')),provenanceHash:hash(provenance),
    scope:'Image with empty mim:Proof field. No ownership or license certification.'};
  const certificate={record,proof:keys.issue(record),algorithm:'Ed25519',publicKey:keys.publicKey};
  const output=xmp.write(certificate.proof);
  const read=readXmp(output);
  if(read.proof!==certificate.proof||sha256(read.normalized)!==record.sha256)throw Error('Metadata verification failed');
  const privatePath=path+'.bin';
  const upload=(file,data,contentType)=>checked(bucket.upload(file,data,{contentType,upsert:false}));
  await upload(privatePath,keys.seal(privatePath,{certificate,provenance}),'application/octet-stream');
  // The editor and the Vault keep using the generator's original URL.
  const index=mediaPath(user,url);
  if(!previous)await upload(index,keys.seal(index,{certificate,details:provenance}),'application/octet-stream');
  return {file_url:url,certificate,sources};
}

export async function actorReceipt(db,user,id,keys) {
  if(typeof id!=='string'||!/^[0-9a-f]{24}$/.test(id)) throw Error('Invalid id');
  const path=user+'/mim-actor/'+id+'.bin';
  const file=await checked(db.storage.from('media').download(path));
  const entry=keys.open(path,Buffer.from(await file.arrayBuffer()));
  if(entry.certificate.record.id!==id||entry.certificate.record.provenanceHash!==hash(entry.provenance)) throw Error('Invalid receipt');
  return entry;
}
