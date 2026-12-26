import {publishedLodgeProjects} from '../src/lib/scenoramaLodge.js';
import {rightsContent} from '../src/lib/mimRights.js';
import {withoutAuthor} from '../src/lib/mimAuthor.js';
import {authorAction} from '../server/mimAuthor.js';
import {register,listing} from '../server/mediaRegistry.js';
import {createClient} from '@supabase/supabase-js';
import {registryKeys,hash,inspect,checked,pageRecords} from '../server/mim.js';

export const config={maxDuration:120};

export async function registry(db,user,body,keys) {
  const {action,id,edition}=body;
  let holder=String(body.holder||'').trim().slice(0,200);
  if(id && !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw Error('Invalid id');
  const dossier=id ? await checked(db.from('dossier').select(action==='lodgeCast'?'id,created_by_id':'*').eq('created_by_id',user).eq('id',id).single()) : {};
  // Reader preferences are outside the signed edition and its media references.
  if (dossier.appearance?.mimAuthor) dossier.appearance = withoutAuthor(dossier.appearance);
  // Automatic placements are generated from page content on publication.
  const manual=(dossier.product_placements || []).filter(item=>!item?.auto_detected);
  const revisionFor=pages=>hash([manual,pages]);
  const scopeFor=pages=>hash([rightsContent(dossier),revisionFor(pages)]);
  if(action==='check') {
    const fields=['cover_image','cover_image_landscape','cover_video','cover_video_landscape','description','mobile_icon_192','mobile_icon_512'];
    for(const field of fields) if(typeof body.form?.[field]==='string') dossier[field]=body.form[field];
    if (typeof body.form?.backgroundImage==='string') {
      const tracks = Array.isArray(body.form.musicUrls) ? body.form.musicUrls.map(url=>({url})) : [];
      const lodgeUrls = Array.isArray(body.form.lodgeUrls) ? body.form.lodgeUrls : [];
      // The rights check needs only the asset URLs of the unsaved dressing room.
      const roles = lodgeUrls.filter(url=>typeof url==='string' && /^https?:\/\//i.test(url)).map(portrait=>({portrait}));
      dossier.appearance={...dossier.appearance,backgroundImage:body.form.backgroundImage,mimMusic:{tracks},scenoramaLodge:{roles}};
    }
    const {checks,review,pages}=await inspect(db,user,dossier,holder,keys);
    return {checks,review,rightsScope:scopeFor(pages),revision:revisionFor(pages)};
  }
  if(!dossier.id || dossier.created_by_id!==user) throw Error('Not owner');
  if (action==='lodgeCast') {
    // Resolve both sides of the publication link with the signed-in owner's client.
    const projects=await checked(db.from('author_story_project')
      .select('id,title,published_dossier_id,characters,chapters')
      .eq('created_by_id',user).eq('published_dossier_id',dossier.id));
    if (!projects.length) return [];
    const stories=await checked(db.from('timeline_story').select('dossier_id,is_published,blocks')
      .eq('dossier_id',dossier.id).eq('is_published',true));
    return publishedLodgeProjects(dossier.id,projects,stories);
  }
  const bucket=db.storage.from('media');
  const dir=user+'/mim-v1/'+hash(id);
  const path=n=>dir+'/'+String(n).padStart(9,'0')+'.bin';
  // Previously issued editions are immutable. A later explicit confirmation
  // can be attached separately without modifying the certificate or its digest.
  const rightsDir=user+'/mim-rights/'+hash(id);
  const attachment=n=>rightsDir+'/'+n+'.bin';
  async function read(n) {
    const file=await checked(bucket.download(path(n)));
    const entry=keys.open(path(n),Buffer.from(await file.arrayBuffer()));
    if (!entry.rightsConfirmation) {
      const name=n+'.bin';
      const matches=await checked(bucket.list(rightsDir,{search:name}));
      if(matches.some(item=>item.name===name)) {
        const extra=await checked(bucket.download(attachment(n)));
        entry.rightsConfirmation=keys.open(attachment(n),Buffer.from(await extra.arrayBuffer()));
      }
    }
    return entry;
  }
  if(action==='download') {
    if(!Number.isSafeInteger(edition)||edition<1) throw Error('Bad edition');
    return read(edition);
  }
  const declaration=user+'/mim-declarations/'+hash(id)+'.bin';
  if(action==='declare') {
    await checked(bucket.upload(declaration,keys.seal(declaration,{holder}),{upsert:true,contentType:'application/octet-stream',cacheControl:'0'}));
    return {saved:true};
  }
  const files=await checked(bucket.list(dir,{limit:1,sortBy:{column:'name',order:'desc'}}));
  const last=files.length?Number(files[0].name.split('.')[0]):0;
  if(!Number.isSafeInteger(last)||last<0) throw Error('Corrupt index');
  const previous=last?await read(last):null;
  if(action==='history'||body.holder==null) {
    const declarations=await checked(bucket.list(user+'/mim-declarations',{search:hash(id)}));
    const entry=declarations.find(row=>row.name===hash(id)+'.bin');
    holder=previous?.provenance.holder||'';
    if(entry && (!previous || Date.parse(entry.updated_at)>Date.parse(previous.certificate.record.recordedAt))) {
      const file=await checked(bucket.download(declaration));
      holder=keys.open(declaration,Buffer.from(await file.arrayBuffer())).holder;
    }
  }
  if(action==='history') {
    const history=[];
    for(let n=last;n>0;n-=100) {
      const batch=await checked(bucket.list(dir,{limit:100,offset:last-n,sortBy:{column:'name',order:'desc'}}));
      for(const row of batch) history.push({edition:Number(row.name.split('.')[0]),date:row.created_at});
    }
    const pages=await pageRecords(db,dossier);
    const rightsScope=scopeFor(pages);
    const confirmation=previous?.rightsConfirmation;
    return {holder,history,latest:previous?.certificate,rightsScope,revision:revisionFor(pages),
      confirmedAt:confirmation?.scope===rightsScope ? confirmation.confirmedAt : null};
  }
  if(action!=='issue'||dossier.status!=='published'||!dossier.mobile_enabled||!dossier.mobile_public_id||
    (dossier.publish_until && Date.parse(dossier.publish_until)<=Date.now())) throw Error('Not published');
  const provenance=await inspect(db,user,dossier,holder,keys);
  if(provenance.checks.some(row=>row.state==='inactive')) throw Error('Inactive license');
  const scope=scopeFor(provenance.pages);
  if (body.rightsScope!==scope) throw Error('Publication changed since review');
  const existing=previous?.rightsConfirmation;
  const rightsConfirmation=existing?.scope===scope ? existing :
    body.confirmRights===true ? {scope,confirmedAt:new Date().toISOString(),confirmedBy:user,statement:'MIM/publication-rights/v1'} : null;
  if (!rightsConfirmation) throw Error('Rights confirmation required');
  const digest=hash(provenance);
  if(previous?.certificate.record.sha256===digest && (!existing || existing.scope===scope)) {
    if (!existing) {
      await checked(bucket.upload(attachment(last),keys.seal(attachment(last),rightsConfirmation),
        {contentType:'application/octet-stream',upsert:false,cacheControl:'0'}));
    }
    return previous.certificate;
  }
  const record={issuer:'AISTAGE.ONE',schema:'MIM/1',mim:dossier.mobile_public_id,
    title:dossier.title,author:dossier.author_name||'',edition:last+1,recordedAt:new Date().toISOString(),
    scope:'Publication metadata, page records and asset references. Rights not certified.',
    sha256:digest,previous:last?hash(previous.certificate.proof):null};
  const certificate={record,algorithm:'Ed25519',proof:keys.issue(record),publicKey:keys.publicKey};
  await checked(bucket.upload(path(last+1),keys.seal(path(last+1),{certificate,provenance,rightsConfirmation}),
    {contentType:'application/octet-stream',upsert:false,cacheControl:'0'}));
  return certificate;
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  if(req.method==='GET') {
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    return res.end(`<!doctype html><html lang="fr"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MIM · AISTAGE.ONE</title>
      <style>body{margin:10vh auto;padding:1rem;max-width:42rem;font:18px/1.6 system-ui;color:white;background:#111517}h1{color:#8aeddf}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>
      <h1>MIM · AISTAGE.ONE</h1>
      <label>Vérifier un média MIM / Verify MIM media<br><input id="image" type="file" accept="image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,video/mp4"></label>
      <p>Le fichier reste sur votre appareil. Seule la signature est envoyée. / Only the signed proof is sent.</p><pre id="mark" aria-live="polite"></pre>
      <label>Vérifier un certificat public / Verify a public certificate<br><input type="file" accept=".json"></label>
      <pre aria-live="polite"></pre><script>
      const out=document.querySelector('pre:last-of-type');
      const mark=document.getElementById('mark');
      document.getElementById('image').onchange=async e=>{
        const file=e.target.files[0];
        mark.textContent='…';
        try {
          if(!file||file.size>52428800)throw Error();
          const {readXmp}=await import('/mim-xmp.js');
          const {mediaInfo}=await import('/mim-media.js');
          const bytes=new Uint8Array(await file.arrayBuffer());
          const media=mediaInfo(bytes);
          const xmp=media?(media.proof?media:null):readXmp(bytes);
          if(!xmp){mark.textContent='Aucune métadonnée MIM / No MIM metadata';return}
          const digest=await crypto.subtle.digest('SHA-256',xmp.normalized);
          const sha=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
          const res=await fetch('/api/mim',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({action:'verifyActor',proof:xmp.proof})});
          const data=await res.json();
          if(file!==e.target.files[0])return;
          if(!data.valid||data.record.sha256!==sha)throw Error();
          mark.textContent='Signature valide · Média intact / Valid signature · Intact media — MIM '+(data.record.tool||'Actor')+' · '+data.record.id+' · '+data.record.recordedAt;
        }catch{mark.textContent='Média non vérifié / Unverified media'}
      };
      document.querySelector('input[accept=".json"]').onchange=async e=>{
        out.textContent='…';
        try {
          const file=e.target.files[0];
          if(file.size>100000)throw Error();
          const {record,proof,details}=JSON.parse(await file.text());
          if(details!==undefined){
            const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(details)));
            const sha=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
            if(sha!==record.sha256)throw Error();
          }
          const res=await fetch('/api/mim',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'verify',record,proof})});
          if(res.status===503){out.textContent='Service indisponible / Unavailable';return}
          const data=await res.json();
          if(!data.valid)throw Error();
          out.textContent='Signature valide / Valid signature '+JSON.stringify(data.record,null,2);
        }catch{out.textContent='Certificat non vérifié / Unverified certificate'}
      }</script></html>`);
  }
  if(req.method!=='POST') return res.status(405).end();
  try {
    if (req.body?.action === 'author') {
      res.setHeader('Cache-Control','private, no-store');
      const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
      const db = createClient(process.env.VITE_SUPABASE_URL,process.env.VITE_SUPABASE_PUBLISHABLE_KEY,{
        global:{headers:token ? {Authorization:'Bearer '+token} : {}},
        auth:{persistSession:false,autoRefreshToken:false},
      });
      const user = token ? (await db.auth.getUser(token)).data.user : null;
      if (token && !user) return res.status(401).end();
      const result = await authorAction(db,user,req.body);
      return result ? res.json(result) : res.status(403).json({error:'Unavailable'});
    }
    const keys=registryKeys(process.env.MIM_REGISTRY_KEY);
    if(req.body?.action==='verifyActor') {
      try {
        const record=keys.check(req.body.proof);
        if(!['MIM/Actor/1','MIM/Media/1'].includes(record.schema)||keys.issue(record)!==req.body.proof)throw Error();
        return res.json({valid:true,record});
      } catch {return res.status(400).json({valid:false});}
    }
    if(req.body?.action==='verify') {
      try {
        const record=keys.check(req.body.proof);
        return res.json({valid:hash(record)===hash(req.body.record),record,publicKey:keys.publicKey});
      } catch { return res.status(400).json({valid:false}); }
    }
    if(req.body?.action==='catalog') {
      const auth=req.headers?.authorization||'';
      const headers=auth.startsWith('Bearer ')?{Authorization:auth}:{};
      const db=createClient(process.env.VITE_SUPABASE_URL,process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        {global:{headers},auth:{persistSession:false,autoRefreshToken:false}});
      const details=await listing(db,req.body.id);
      const record={issuer:'AISTAGE.ONE',schema:'MIM/Listing/1',scope:'Catalog metadata only',...details,checkedAt:new Date().toISOString()};
      return res.json({record,proof:keys.issue(record),algorithm:'Ed25519',publicKey:keys.publicKey});
    }
    const auth=req.headers.authorization||'';
    if(!auth.startsWith('Bearer ')) return res.status(401).end();
    const db=createClient(process.env.VITE_SUPABASE_URL,process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      {global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user}}=await db.auth.getUser(auth.slice(7));
    if(!user) return res.status(401).end();
    if(req.body?.action==='register') {
      return res.json(await register(db,user.id,req.body.event,keys));
    }
    if(req.body?.action==='markActor'||req.body?.action==='actorReceipt') {
      const {markActor,actorReceipt}=await import('../server/actorMark.js');
      if(req.body.action==='markActor') return res.json(await markActor(db,user.id,req.body,keys));
      return res.json((await actorReceipt(db,user.id,req.body.id,keys)).certificate);
    }
    return res.json(await registry(db,user.id,req.body,keys));
  } catch(error) {
    console.warn('MIM registry unavailable',String(error?.code||error?.name||'unknown').slice(0,48));
    return res.status(503).json({error:'MIM_REGISTRY_UNAVAILABLE'});
  }
}
