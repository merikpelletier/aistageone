import {createHash,randomBytes,verify} from 'node:crypto';
import {checked,hash,references} from './mim.js';
import catalog from './catalog-register.js';
import {prepareXmp,readXmp} from '../public/mim-xmp.js';
import {mediaInfo} from '../public/mim-media.js';

const digest=(b,encoding='hex')=>createHash('sha256').update(b).digest(encoding);
const key=v=>digest(JSON.stringify(v),'base64url');
const safe=v=>typeof v==='string'&&/^[\w-]{1,128}$/.test(v);
const registered=verify(null,Buffer.from(JSON.stringify(catalog.record)),catalog.publicKey,Buffer.from(catalog.signature,'base64url'));
const tables=['creative_manuscript','creative_manuscript_section','dossier_page','author_story_project','vault_asset','story_set','story_character','character_sheet'];
export function baseline(id) {
  const row=registered&&catalog.record.entries[key(id)];
  return row?{createdAt:row[0],registeredAt:catalog.record.registeredAt,snapshot:row[1]}:null;
}
export function signedCopy(input,keys,tool,provenanceHash,id=randomBytes(12).toString('hex'),recordedAt=new Date().toISOString()){
  const audioVideo=mediaInfo(input);
  if(audioVideo?.proof)throw Error('Already signed');
  const editor=audioVideo||prepareXmp(input,id,recordedAt,tool);
  const record={issuer:'AISTAGE.ONE',schema:'MIM/Media/1',id,recordedAt,tool,format:editor.format,
    sha256:digest(audioVideo?input:editor.write('')),provenanceHash,
    scope:'Registered file. No ownership or license certification.'};
  const proof=keys.issue(record);
  const bytes=editor.write(proof);
  const read=audioVideo?mediaInfo(bytes):readXmp(bytes);
  if(read?.proof!==proof||digest(read.normalized)!==record.sha256)throw Error('Invalid output');
  return {bytes,mime:editor.mime||'image/'+editor.format,certificate:{record,proof,algorithm:'Ed25519',publicKey:keys.publicKey}};
}

async function existing(bucket,path,keys) {
  const {data,error}=await bucket.download(path);
  if(error||!data)return null;
  return keys.open(path,Buffer.from(await data.arrayBuffer()));
}
async function put(bucket,path,entry,keys){
  const {error}=await bucket.upload(path,keys.seal(path,entry),{contentType:'application/octet-stream',upsert:false});
  if(!error)return entry;
  const prior=await existing(bucket,path,keys);
  if(!prior)throw error;
  return prior;
}
export const columns=catalog.record.fields.join(',');
const snapshot=r=>key(Object.fromEntries(catalog.record.fields.map(k=>[k,r[k]])));
// Digest the listing visible at registration, independently of the original
// catalog entry. Never infer a historical purchase version from current data.
export function catalogVersions(ids,rows){
  const current=new Map(rows.filter(row=>row.status==='published').map(row=>[row.id,snapshot(row)]));
  return [...new Set(ids)].sort().map(id=>({
    id,initial:baseline(id)?.snapshot??null,atRegistration:current.get(id)??null
  }));
}
async function versionsFor(db,ids){
  const rows=[];
  for(let i=0;i<ids.length;i+=40){
    rows.push(...await checked(db.from('catalog_asset').select(columns+',status')
      .eq('status','published').in('id',ids.slice(i,i+40))));
  }
  return catalogVersions(ids,rows);
}

export async function listing(db,id){
  if(!safe(id))throw Error('Invalid listing');
  const original=baseline(id);
  // A dated snapshot remains independently verifiable even if the item was withdrawn.
  let row;
  try {
    row=await checked(db.from('catalog_asset').select(columns).eq('status','published').eq('id',id).maybeSingle());
  } catch(error) {
    if(!original)throw error;
  }
  if(!row){
    if(!original)throw Error('No public or registered listing');
    return {id,createdAt:original.createdAt,original,unchanged:null,scope:'Historical listing only'};
  }
  return {id,createdAt:row.created_at,snapshot:snapshot(row),original,unchanged:original?original.snapshot===snapshot(row):null};
}

async function sourcesFor(db,user,body){
  const refs=[...new Set((body.refs||[]).filter(s=>typeof s==='string'&&/^https:\/\//.test(s)&&s.length<1400&&!/["\\]/.test(s)))].slice(0,64);
  const ids=new Set((body.sources||[]).filter(safe).slice(0,64));
  const parents=[];
  for(let i=0;i<refs.length;i+=5){
    const part=refs.slice(i,i+5);
    const [assets,vault]=await Promise.all([
      checked(db.from('catalog_asset').select('id').eq('status','published').in('featured_image',part)),
      checked(db.from('vault_asset').select('id,source_asset_id').eq('created_by_id',user).in('url',part))
    ]);
    for(const row of assets)ids.add(row.id);
    for(const row of vault)if(row.source_asset_id)ids.add(row.source_asset_id);
    for(const url of part)parents.push(hash(url));
  }
  const sources=[...ids].sort();
  const licenses=sources.length?await checked(db.from('asset_license')
    .select('id,asset_id,license_type,status,purchase_date,expiration_date').eq('buyer_id',user).in('asset_id',sources).order('id')):[];
  return {parents,sources,licenses,...(sources.length?{catalogVersions:await versionsFor(db,sources)}:{})};
}
export const mediaPath=(user,url)=>user+'/mim-media/'+hash(url)+'.bin';
export async function mediaEntry(db,user,url,keys){
  return existing(db.storage.from('media'),mediaPath(user,url),keys);
}

// One private sealed event per distinct revision. No billing calls, no changes to original URLs.
export async function register(db,user,body,keys){
  const {kind,id}=body;
  if(!safe(user)||!safe(id))throw Error('Invalid request');
  const bucket=db.storage.from('media');
  let details,origin=null,tool=kind,url=body.url;
  if(kind==='listing'){
    const row=await checked(db.from('catalog_asset').select(columns+',owner_id,status').eq('id',id).eq('owner_id',user).single());
    details={id,snapshot:snapshot(row),createdAt:row.created_at,status:row.status,source:hash(row.featured_image)};
  } else if(kind==='acquisition'){
    const row=await checked(db.from('asset_license').select('id,asset_id,license_type,status,purchase_date,expiration_date,purchase_id')
      .eq('id',id).eq('buyer_id',user).single());
    details={license:row,original:baseline(row.asset_id),catalogVersions:await versionsFor(db,[row.asset_id])};
    origin=row.purchase_date;
  } else if(kind==='revision'&&tables.includes(body.table)){
    const row=await checked(db.from(body.table).select('*').eq('id',id).eq('created_by_id',user).single());
    details={id,table:body.table,revision:row.updated_date,sha256:hash(row)};
    if(body.table==='creative_manuscript') {
      const sections=[];
      for(;;){
        const part=await checked(db.from('creative_manuscript_section').select('id,position,kind,title,content,status,updated_date')
          .eq('created_by_id',user).eq('manuscript_id',id).order('id').range(sections.length,sections.length+49));
        sections.push(...part.map(section=>({id:section.id,sha256:hash(section)})));
        if(part.length<50)break;
      }
      details.sections=sections;
    }
    const refs=references(row);
    if(refs.urls.size||refs.ids.size){
      details.usage={media:[...refs.urls].map(hash),assets:[...refs.ids]};
      const sources=[...refs.ids].filter(safe);
      if(sources.length)details.usage.catalogVersions=await versionsFor(db,sources);
    }
    if(body.table==='vault_asset') {
      details.urlHash=hash(row.url||null);
      details.source=row.source_asset_id||null;
    }
  } else if(kind==='media'||kind==='usage'){
    if(typeof url!=='string'||!url.startsWith('https://')||url.length>4096)throw Error('Invalid URL');
    const path=mediaPath(user,url);
    const prior=await existing(bucket,path,keys);
    if(kind==='media'&&prior&&!body.sources?.length&&!body.refs?.length)return prior;
    tool=id;
    const links=await sourcesFor(db,user,body);
    details={tool,urlHash:hash(url),model:String(body.model||'').slice(0,128),...links};
    if(kind==='media'&&(links.sources.length||links.parents.length)){
      const usage={schema:'MIM/Event/1',issuer:'AISTAGE.ONE',kind:'usage',tool,recordedAt:new Date().toISOString(),sha256:hash(details)};
      await put(bucket,user+'/mim-events/usage/'+usage.sha256+'.bin',
        {certificate:{record:usage,proof:keys.issue(usage),algorithm:'Ed25519',publicKey:keys.publicKey},details},keys);
    }
    // A previously signed output may be used again with a different source.
    // Keep its first receipt, while recording the new use separately.
    if(kind==='media'&&prior)return prior;
    if(kind==='media') {
      const root=bucket.getPublicUrl('').data.publicUrl.replace(/\/?$/,'/');
      const local=url.startsWith(root)?url.slice(root.length):'';
      const parts=local.split('/');
      const own=(parts[0]===user&&(parts.length===2||(parts.length===3&&parts[1]==='oloshop')))||(parts.length===3&&['tts','studio-audio'].includes(parts[0])&&parts[1]===user);
      let copy;
      if(own&&/^[a-zA-Z0-9_-]{1,128}\.(?:png|jpe?g|webp|mp3|wav|mp4|bin|txt|md|pdf|json)$/i.test(parts.at(-1))){
        const file=await checked(bucket.download(local));
        if(file.size<=52428800) {
          const input=Buffer.from(await file.arrayBuffer());
          details.original=digest(input);
          try {copy=signedCopy(input,keys,tool,hash(details));}catch { /* unsupported container: detached receipt */ }
        }
      }
      if(copy&&copy.bytes.length<=52428800) {
        const {certificate,bytes,mime}=copy;
        const output=user+'/mim-copies/'+certificate.record.id+'.'+certificate.record.format;
        await checked(bucket.upload(output,bytes,{contentType:mime,upsert:false}));
        return put(bucket,path,{certificate,details,signedUrl:bucket.getPublicUrl(output).data.publicUrl},keys);
      }
    }
  } else throw Error('Unsupported event');
  const record={schema:'MIM/Event/1',issuer:'AISTAGE.ONE',kind,tool,recordedAt:new Date().toISOString(),
    sha256:hash(details),scope:'Private record digest only. No ownership or license certification.'};
  if(origin)record.occurredAt=origin;
  const certificate={record,proof:keys.issue(record),algorithm:'Ed25519',publicKey:keys.publicKey};
  const path=kind==='media'?mediaPath(user,url):user+'/mim-events/'+kind+'/'+hash([kind,details])+'.bin';
  return put(bucket,path,{certificate,details},keys);
}
