import { registryKeys } from '../server/mim.js';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  const id=req.query?.id;
  if(req.method!=='GET'||typeof id!=='string'||!/^MOB-[A-F0-9]{1,64}$/.test(id))return res.status(400).end();
  const url=process.env.VITE_SUPABASE_URL;
  const key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if(!url||!key)return res.status(503).end();
  try {
    const authorization=req.headers?.authorization;
    const cookie='__Secure-mim-'+id;
    const send=manifest=>{
      res.setHeader('Content-Type','application/manifest+json; charset=utf-8');
      return res.status(200).send(JSON.stringify(manifest));
    };
    // Manifest requests cannot supply the reader's Authorization header.
    // This short-lived cookie carries only the install metadata, never a session.
    if(!authorization && req.cookies?.[cookie]) {
      let ticket;
      try { ticket=registryKeys(process.env.MIM_REGISTRY_KEY).check(req.cookies[cookie]); }
      catch { /* Invalid or rotated. Continue with ordinary public access. */ }
      if(ticket?.schema==='MIM/Install/1' && ticket.id===id && ticket.until>Date.now())
        return send(ticket.manifest);
    }
    const endpoint=new URL('/rest/v1/dossier',url);
    endpoint.searchParams.set('select','title,mobile_app_name,mobile_icon_192,mobile_icon_512,default_language');
    endpoint.searchParams.set('mobile_public_id','eq.'+id);
    endpoint.searchParams.set('mobile_enabled','eq.true');
    endpoint.searchParams.set('status','eq.published');
    endpoint.searchParams.set('or','(publish_until.is.null,publish_until.gt.'+new Date().toISOString()+')');
    const headers={apikey:key};
    if(authorization) headers.Authorization=authorization;
    const result=await fetch(endpoint,{headers});
    if(!result.ok)return res.status(503).end();
    let [dossier]=await result.json();
    if(!dossier && !authorization) {
      // During prelaunch the general catalogue is restricted, including its metadata.
      const publicUrl=new URL('/functions/v1/public-mim',url);
      publicUrl.searchParams.set('id',id);
      publicUrl.searchParams.set('metadata','1');
      const fallback=await fetch(publicUrl,{headers:{apikey:key}});
      if(fallback.status===404)return res.status(404).end();
      if(!fallback.ok)return res.status(503).end();
      const metadata=await fallback.json();
      if(typeof metadata?.title==='string') dossier=metadata;
    }
    if(!dossier)return res.status(404).end();
    const path='/mobile/'+id;
    const name=dossier.mobile_app_name?.trim()||dossier.title;
    const icon=(src,size)=>({src,sizes:size+'x'+size,type:'image/png',purpose:'any'});
    const manifest={
      id:path,name,short_name:name,
      start_url:req.headers?.host==='www.sckript.com' && /^fr(?:-|$)/i.test(dossier.default_language||'') ? path+'?lang=fr' : path,
      scope:path,display:'standalone',
      orientation:'any',background_color:'#000000',theme_color:'#000000',
      icons:[icon(dossier.mobile_icon_192||'/icons/icon-192.png?v=6',192),
        icon(dossier.mobile_icon_512||'/icons/icon-512.png?v=6',512)],
    };
    if(authorization) {
      const ticket=registryKeys(process.env.MIM_REGISTRY_KEY).issue({
        schema:'MIM/Install/1',id,until:Date.now()+600000,manifest,
      });
      res.setHeader('Set-Cookie',cookie+'='+ticket+'; Path=/api/mobile-manifest; Max-Age=600; HttpOnly; Secure; SameSite=Strict');
    }
    return send(manifest);
  }catch{return res.status(503).end();}
}
