// The browser never receives a readable session token. Scope cookies to the
// reader endpoint for one edition, including when several MIMs are installed.
export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  const id=req.query?.id;
  const action=req.body?.action;
  if(req.method!=='POST'||typeof id!=='string'||!/^MOB-[0-9A-F]{1,64}$/.test(id)
    || !['open','login','register','recover','logout','tools'].includes(action)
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
