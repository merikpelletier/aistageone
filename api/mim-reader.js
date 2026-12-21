import {createHash} from 'node:crypto';
// The browser never receives a readable session token. Scope cookies to the
// reader endpoint for one edition, including when several MIMs are installed.
export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  const id=req.query?.id;
  const action=req.body?.action;
  if(req.method!=='POST'||typeof id!=='string'||!/^MOB-[0-9A-F]{1,64}$/.test(id)
    || !['open','login','register','recover','logout','tools','pulse'].includes(action)
    || !req.headers['content-type']?.startsWith('application/json')
    || (req.headers.origin && req.headers.origin!=='https://'+req.headers.host))
    return res.status(403).end();
  const name='__Secure-mim-reader-'+id;
  const url=new URL('/functions/v1/public-mim',process.env.VITE_SUPABASE_URL);
  url.searchParams.set('id',id);
  url.searchParams.set('copy','1');
  const headers={'Content-Type':'application/json'};
  if(req.headers.authorization) headers.Authorization=req.headers.authorization;
  try {
    const {nickname,password,code,serial,data}=req.body;
    if(action==='pulse') {
      const token=req.cookies?.[name];
      if(!/^[a-f0-9]{64}$/.test(token||'') || !/^[a-f0-9-]{36}$/i.test(serial||''))
        return res.status(403).json({error:'session'});
      if(data?.cover!==undefined && data.cover!==true) return res.status(400).json({error:'pulse'});
      if(data?.cover!==true && (typeof data?.chapter!=='string' || !data.chapter || data.chapter.length>128 ||
        !Number.isInteger(data.percent) || data.percent<1 || data.percent>100 ||
        !Number.isInteger(data.ms) || data.ms<0 || data.ms>30000))
        return res.status(400).json({error:'pulse'});
      // Use Vercel's coarse ISO subdivision only. No IP, city or device coordinates.
      const area=req.headers['x-vercel-ip-country']+'-'+req.headers['x-vercel-ip-country-region'];
      const rpc=new URL('/rest/v1/rpc/mim_reading_pulse',url);
      const result=await fetch(rpc,{method:'POST',headers:{...headers,apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY},
        body:JSON.stringify({p_mobile:id,p_serial:serial,p_hash:createHash('sha256').update(token).digest('hex'),
          p_chapter:data.cover?null:data.chapter,p_percent:data.cover?0:data.percent,p_ms:data.cover?0:data.ms,
          p_area:!data.cover && /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(area)?area:null})});
      if(!result.ok) return res.status(503).json({error:'unavailable'});
      return res.json({accepted:(await result.json())===true});
    }
    const response=await fetch(url,{method:'POST',headers,body:JSON.stringify({
      action,nickname,password,code,serial,data,token:req.cookies?.[name],
    })});
    if(!response.ok) {
      const fail=await response.json().catch(()=>({}));
      return res.status(response.status).json({error:fail.error||'unavailable'});
    }
    const {token,maxAge,...result}=await response.json();
    if(token || action==='logout') {
      res.setHeader('Set-Cookie',name+'='+(token||'')+'; Path=/api/mim-reader/'+id+
        '; Secure; HttpOnly; SameSite=Lax; Max-Age='+(token?maxAge:0));
    }
    return res.json(result);
  } catch {return res.status(503).json({error:'unavailable'});}
}
