import { createCipheriv, createDecipheriv, createHash, createHmac, createPrivateKey, createPublicKey, randomBytes, sign, verify } from 'node:crypto';

export const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function registryKeys(secret) {
  const root = Buffer.from(secret || '', 'base64');
  if (root.length !== 32) throw Error('Missing registry key');
  const derive = label => createHmac('sha256', root).update(label).digest();
  const key = createPrivateKey({format:'der', type:'pkcs8', key:Buffer.concat([
    Buffer.from('302e020100300506032b657004220420','hex'), derive('MIM signature v1')
  ])});
  return {
    publicKey:createPublicKey(key).export({format:'pem',type:'spki'}),
    issue(data) {
      const bytes = Buffer.from(JSON.stringify(data));
      return bytes.toString('base64url')+'.'+sign(null,bytes,key).toString('base64url');
    },
    check(token) {
      const [payload,signature,...extra] = token.split('.');
      const bytes = Buffer.from(payload,'base64url');
      if(extra.length || !verify(null,bytes,key,Buffer.from(signature,'base64url'))) throw Error('Invalid proof');
      return JSON.parse(bytes);
    },
    // The existing media bucket permits public reads. Seal everything before upload.
    seal(path, data) {
      const iv=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',derive(path),iv);
      return Buffer.concat([iv,cipher.update(JSON.stringify(data)),cipher.final(),cipher.getAuthTag()]);
    },
    open(path, bytes) {
      const cipher=createDecipheriv('aes-256-gcm',derive(path),bytes.subarray(0,12));
      cipher.setAuthTag(bytes.subarray(-16));
      return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]));
    }
  };
}

export function references(value, refs={urls:new Set(),ids:new Set()}) {
  if (typeof value === 'string') {
    if (/^\s*[\[{]/.test(value)) {
      try {return references(JSON.parse(value),refs);} catch { /* plain text */ }
    }
    for(const url of value.match(/https?:\/\/[^\s"'<>\\]+/g)||[]) refs.urls.add(url);
  } else if(value && typeof value==='object') {
    for(const [name,item] of Object.entries(value)) {
      if(/(^|_)asset_id$/.test(name) && typeof item==='string' && item) refs.ids.add(item);
      references(item,refs);
    }
  }
  return refs;
}

export function licenseState(id,owner,assets,licenses,now=Date.now()) {
  if (assets.some(a=>a.id===id && a.owner_id===owner)) return 'owner';
  const rows=licenses.filter(l=>l.asset_id===id && l.buyer_id===owner);
  if(rows.some(l=>l.status==='active' && Date.parse(l.purchase_date)<=now &&
    (!l.expiration_date || Date.parse(l.expiration_date)>now))) return 'active';
  return rows.length?'inactive':'unknown';
}

export async function checked(query) {
  const {data,error}=await query;
  if(error) throw error;
  return data;
}

async function matches(db,table,fields,column,items,ownerField,user) {
  const rows=[];
  const ids=[...items].filter(v=>/^[\w-]{1,128}$/.test(v));
  for(let i=0;i<ids.length;i+=40) {
    let q=db.from(table).select(fields).in(column,ids.slice(i,i+40));
    if(ownerField) q=q.eq(ownerField,user);
    rows.push(...await checked(q.order('id')));
  }
  return rows;
}

export async function pageRecords(db,dossier,refs) {
  const pages=[];
  if(dossier.id) {
    for(;;) {
      const batch=await checked(db.from('dossier_page').select('*').eq('dossier_id',dossier.id)
        .order('id').range(pages.length,pages.length+99));
      for(const page of batch) {
        if (refs) references(page,refs);
        pages.push({id:page.id,sha256:hash(page)});
      }
      if(batch.length<100) break;
    }
  }
  return pages;
}

export async function inspect(db,user,dossier,holder,keys) {
  const refs=references(dossier);
  const pages=await pageRecords(db,dossier,refs);
  const media=[];
  // Exact URL equality only. Never fetch user-provided URLs.
  const urls=[...refs.urls];
  const eligible=urls.filter(url=>url.length<1200 && !/["\\]/.test(url));
  const byUrl=new Map();
  for(let start=0;start<eligible.length;) {
    let end=start+1;
    while(end<eligible.length && end-start<30 && encodeURIComponent(eligible.slice(start,end+1).join(',')).length<4500) end++;
    const listings=await checked(db.from('catalog_asset').select('id').eq('status','published')
      .in('featured_image',eligible.slice(start,end)));
    for(const item of listings)refs.ids.add(item.id);
    const rows=await checked(db.from('vault_asset').select('id,url,source_asset_id')
      .eq('created_by_id',user).in('url',eligible.slice(start,end)).order('id'));
    for(const {url,id,source_asset_id} of rows) {
      if(!byUrl.has(url)) byUrl.set(url,[]);
      byUrl.get(url).push({id,source_asset_id});
    }
    start=end;
  }
  for(const url of urls) {
    const rows=byUrl.get(url)||[];
    for(const row of rows) if(row.source_asset_id) refs.ids.add(row.source_asset_id);
    media.push({urlHash:hash(url),vault:rows});
  }
  // Resolve signed Actor receipts even when a sheet is used directly from a URL.
  const actorRecords=[];
  if(keys && urls.some(url=>url.includes('/mim-actor/'))) {
    const root=db.storage.from('media').getPublicUrl(user+'/mim-actor/').data.publicUrl;
    const {actorReceipt}=await import('./actorMark.js');
    for(const url of urls) {
      if(!url.startsWith(root)) continue;
      const id=url.slice(root.length).match(/^([a-f0-9]{24})\.(?:jpeg|png|webp)$/)?.[1];
      if(!id) continue;
      try {
        const entry=await actorReceipt(db,user,id,keys);
        for(const asset of entry.provenance.declaredSources) refs.ids.add(asset);
        actorRecords.push(entry);
      } catch {actorRecords.push({id,missing:true});}
    }
  }
  const mediaRecords=[];
  if(keys&&urls.length&&db.storage) {
    const {mediaEntry}=await import('./mediaRegistry.js');
    const bucket=db.storage.from('media');
    const stored=new Set();
    for(let offset=0;;offset+=500){
      const files=await checked(bucket.list(user+'/mim-media',{limit:500,offset,sortBy:{column:'name',order:'asc'}}));
      for(const file of files)stored.add(file.name);
      if(files.length<500)break;
    }
    const known=urls.filter(url=>stored.has(hash(url)+'.bin'));
    for(let i=0;i<known.length;i+=8) {
      const batch=await Promise.all(known.slice(i,i+8).map(url=>mediaEntry(db,user,url,keys)));
      for(const item of batch){
        if(!item)continue;
        for(const source of item.details.sources||item.details.declaredSources||[])refs.ids.add(source);
        mediaRecords.push({certificate:item.certificate,details:item.details});
      }
    }
  }
  const sheets=await matches(db,'character_sheet','id,character_photos','id',refs.ids,'created_by_id',user);
  const characters=sheets.map(sheet=>{
    const sources=[...references(sheet.character_photos).ids];
    refs.ids.delete(sheet.id);
    for(const source of sources) refs.ids.add(source);
    return {id:sheet.id,sources,sha256:hash(sheet)};
  });
  const {columns,catalogVersions}=await import('./mediaRegistry.js');
  const assets=await matches(db,'catalog_asset',columns+',status,owner_id','id',refs.ids);
  const versions=catalogVersions(refs.ids,assets);
  const licenses=await matches(db,'asset_license','id,asset_id,buyer_id,license_type,status,purchase_date,expiration_date','asset_id',refs.ids,'buyer_id',user);
  const checks=[...refs.ids].map(id=>({id,state:licenseState(id,user,assets,licenses)}));
  const review=actorRecords.filter(entry=>entry.missing).length + media.filter(m=>!m.vault.some(v=>v.source_asset_id)).length +
    characters.filter(c=>!c.sources.length).length + checks.filter(c=>c.state==='unknown').length;
  const metadata=Object.fromEntries(['id','title','subtitle','author_name','description','category','class',
    'access_level','access_model','original_language','audio_languages','subtitle_languages','content_rating',
    'cover_image','cover_image_landscape','cover_video','cover_video_landscape','appearance','mobile_public_id',
    'mobile_app_name','mobile_icon_192','mobile_icon_512','hide_text_on_cover'].map(key=>[key,dossier[key]]));
  return {holder,owner:user,dossierId:dossier.id,firstPublication:dossier.first_publication_date,
    externalReference:dossier.official_registration_reference,metadataHash:hash(metadata),
    pages,media,characters,licenses,checks,review,...(versions.length?{catalogVersions:versions}:{}),...(mediaRecords.length?{mediaRecords}:{}),...(actorRecords.length?{actorRecords}:{})};
}
