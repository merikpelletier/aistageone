import {createClient} from 'npm:@supabase/supabase-js@2.49.4';

const redirect='https://sckript.com/marketing-oauth-callback.html';
const allowed=new Set(['https://sckript.com','https://www.sckript.com','https://aistage.one']);
const owner='fd3ceec1-0d99-4d7e-9793-284e342efe90';
const api='https://api.linkedin.com';
function pageKey(value:string){
  const key=String(value||'').trim().match(/^(?:https:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/company\/)?([a-z0-9_-]{1,150})(?:[/?#].*)?$/i)?.[1];
  return key||'';
}
async function linkedin(url:string,options:RequestInit){
  const res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error(res.status===403?'permission':res.status===401?'expired':res.status===404?'page':'provider');
  return await res.json();
}
async function identity(access:string,page:boolean,key:string){
  const headers={Authorization:'Bearer '+access};
  if(!page){
    const profile=await linkedin(api+'/v2/userinfo',{headers});
    if(!profile.sub||!profile.name)throw Error('profile');
    return {id:String(profile.sub),name:profile.name};
  }
  const get=(path:string)=>linkedin(api+'/rest/'+path,{headers:{...headers,'LinkedIn-Version':'202608','X-Restli-Protocol-Version':'2.0.0'}});
  if(!key)throw Error('page');
  const org=/^\d+$/.test(key)?await get('organizations/'+key):
    (await get('organizations?q=vanityName&vanityName='+encodeURIComponent(key))).elements?.[0];
  if(!org?.localizedName||!/^\d+$/.test(String(org.id)))throw Error('page');
  for(let start=0;start<1000;start+=100){
    const result=await get('organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=100&start='+start);
    if(result.elements?.some((a:any)=>a.organization==='urn:li:organization:'+org.id&&a.state==='APPROVED'&&a.role==='ADMINISTRATOR'))
      return {id:String(org.id),name:org.localizedName};
    if(!result.elements?.length||(!result.paging?.links?.some((x:any)=>x.rel==='next')&&result.elements.length<100))break;
  }
  throw Error('admin');
}
Deno.serve(async(req)=>{
  const origin=req.headers.get('Origin')||'';
  const headers={'Access-Control-Allow-Origin':allowed.has(origin)?origin:'https://sckript.com','Vary':'Origin','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'};
  const reply=(body:unknown,status=200)=>Response.json(body,{headers,status});
  if(origin&&!allowed.has(origin))return reply({issue:'origin'},403);
  if(req.method==='OPTIONS')return new Response(null,{headers});
  if(req.method!=='POST')return reply({issue:'method'},405);
  try{
    const url=Deno.env.get('SUPABASE_URL')!;
    const session=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:req.headers.get('Authorization')||''}},auth:{persistSession:false}});
    const {data:{user},error}=await session.auth.getUser();
    if(error||user?.id!==owner||user.app_metadata?.role!=='admin')return reply({issue:'access'},403);
    const {provider,action,pageUrl,state,code}=await req.json();
    if(!['linkedin_page','linkedin_profile'].includes(provider))return reply({issue:'provider'},400);
    const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
    const read=async(q:any)=>{const {data,error}=await q;if(error)throw Error('storage');return data;};
    const brand='sckript',page=provider==='linkedin_page',scope=page?'rw_organization_admin':'openid profile w_member_social';
    const filters={brand,provider};
    const account=()=>db.from('marketing_social_connections').select('account_id,account_name,verified_at,expires_at,scopes,token_id').match({...filters,network:provider}).maybeSingle();
    const row=await read(account());
    if(action==='list')return reply({account:row?{id:row.account_id,name:row.account_name,verified:row.verified_at,expires:row.expires_at,publishing:!page&&row.scopes?.split(/[ ,]+/).includes("w_member_social")}:null});
    const config=await read(db.from('marketing_social_config').select('*').match(filters).maybeSingle());
    if(!config)return reply({issue:'config'});
    const secret=(p_id:string)=>read(db.rpc('marketing_oauth_secret',{p_id}));
    const attempt={...filters,admin_id:owner,config_updated_at:config.updated_at};
    const cutoff=new Date(Date.now()-600000).toISOString();
    if(action==='start'){
      const key=page?pageKey(pageUrl||row?.account_id):'profile';
      if(!key)return reply({issue:'page'});
      await read(db.from('marketing_oauth_attempts').delete().match(filters).eq('admin_id',owner).lt('created_at',cutoff));
      const nonce=await read(db.from('marketing_oauth_attempts').insert({...attempt,verifier:key}).select('state').single());
      const params=new URLSearchParams({response_type:'code',client_id:config.client_id,redirect_uri:redirect,state:nonce.state,scope});
      return reply({url:'https://www.linkedin.com/oauth/v2/authorization?'+params});
    }
    const update=(id:string,name:string|null=null,token:string|null=null,expires:string|null=null)=>read(db.rpc('marketing_linkedin_connection',{
      p_provider:provider,p_config_time:config.updated_at,p_account:id,p_name:name,p_token:token,p_expiry:expires,p_scope:scope}));
    if(action==='finish'){
      if(typeof code!=='string'||!code||typeof state!=='string'||!(/^[0-9a-f-]{36}$/i.test(state)))return reply({issue:'state'});
      const entry=await read(db.from('marketing_oauth_attempts').delete().match({...attempt,state}).gt('created_at',cutoff).select('verifier').maybeSingle());
      if(!entry)return reply({issue:'state'});
      const token=await linkedin('https://www.linkedin.com/oauth/v2/accessToken',{method:'POST',body:new URLSearchParams({
        grant_type:'authorization_code',code,client_id:config.client_id,client_secret:await secret(config.secret_id),redirect_uri:redirect})});
      if(!token.access_token||!(Number(token.expires_in)>0))throw Error('provider');
      if(!page&&token.scope&&!token.scope.split(/[ ,]+/).includes('w_member_social'))throw Error('permission');
      const target=await identity(token.access_token,page,entry.verifier);
      if(row&&row.account_id!==target.id)return reply({issue:'mismatch'});
      await update(target.id,target.name,JSON.stringify({access_token:token.access_token}),new Date(Date.now()+Number(token.expires_in)*1000).toISOString());
      return reply({ok:true});
    }
    if(!row)return reply({issue:'missing'});
    if(action==='disconnect'){await update(row.account_id);return reply({ok:true});}
    if(action!=='verify')return reply({issue:'action'},400);
    if(Date.parse(row.expires_at)<=Date.now())return reply({issue:'expired'});
    const token=JSON.parse(await secret(row.token_id));
    const target=await identity(token.access_token,page,row.account_id);
    if(target.id!==row.account_id)return reply({issue:'mismatch'});
    await read(db.from('marketing_social_connections').update({verified_at:new Date().toISOString(),account_name:target.name}).match({...filters,network:provider,token_id:row.token_id}).select('account_id').single());
    return reply({ok:true});
  }catch(e){
    const msg=e instanceof Error?e.message:'';
    return reply({issue:['page','permission','admin','expired','profile','storage'].includes(msg)?msg:'provider'});
  }
});
