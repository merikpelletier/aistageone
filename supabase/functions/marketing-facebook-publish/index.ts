import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
const owner='fd3ceec1-0d99-4d7e-9793-284e342efe90',page='115310049841736';
const graph='https://graph.facebook.com/v27.0/';
const cors={'Access-Control-Allow-Origin':'https://aistage.one','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'};
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
const history='marketing_facebook_deliveries';
async function checked(q:any){
 const {data,error}=await q;
 if(error)throw Error('storage');
 return data;
}
function compose(d:any){
 const [,lang,route,sector,...rest]=d.destination_path.split('/');
 if(!['fr','en'].includes(lang)||route!=='participate'||rest.length||
   (sector!==undefined&&!'costumes props sets locations acting makeup photo production writing art music'.split(' ').includes(sector)))throw Error('destination');
 const link=new URL('https://sckript.com/');
 link.search=new URLSearchParams({lang,utm_source:'facebook',utm_medium:'social',utm_campaign:d.campaign_id||'marketing',utm_content:d.id}).toString();
 link.hash=sector?'participate/'+sector:'participate';
 return {lang,message:[d.caption.trim(),link.href,d.hashtags.trim()].filter(Boolean).join('\n\n')};
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply({},405);
 try{
 const url=Deno.env.get('SUPABASE_URL')!;
 const scoped=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:req.headers.get('Authorization')||''}},auth:{persistSession:false}});
 const {data:{user},error}=await scoped.auth.getUser();
 if(error||user?.id!==owner||user.app_metadata?.role!=='admin')return reply({},403);
 const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 const b=await req.json();
 if(!['preview','send'].includes(b.action)||typeof b.id!=='string')return reply({},400);
 // Drafts, media and Vault follow the authenticated owner's RLS policies.
 // The service role is restricted to private connection data and delivery records.
 const d=await checked(scoped.from('marketing_publication_drafts').select('*').eq('id',b.id).eq('network','facebook').eq('brand','sckript').maybeSingle());
 if(!d||d.updated_at!==b.revision)return reply({issue:'stale'});
 if(!d.caption?.trim()||d.media_ids.length>10)return reply({issue:'content'});
 const account=await checked(db.from('marketing_social_connections').select('account_name,token_id,expires_at').eq('provider','meta').eq('brand','sckript').eq('network','facebook').eq('account_id',page).maybeSingle());
 if(!account||(account.expires_at&&Date.parse(account.expires_at)<=Date.now()))return reply({issue:'account'});
 const {lang,message}=compose(d);
 const images:string[]=[],sources:string[]=[];
 for(const id of d.media_ids){
   const m=await checked(scoped.from('marketing_media').select('*').eq('id',id).eq('brand','sckript').eq('authorized',true).eq('archived',false).maybeSingle());
   if(!m||m.media_type!=='image'||![lang,'both'].includes(m.language))return reply({issue:'content'});
   if(m.storage_path){
     const signed=await checked(scoped.storage.from('marketing-private').createSignedUrl(m.storage_path,1800));
     images.push(signed.signedUrl);sources.push(m.storage_path);
   }else{
     const a=await checked(scoped.from('vault_asset').select('url').eq('id',m.vault_asset_id).eq('created_by_id',owner).eq('media_type','image').maybeSingle());
     if(!a?.url||!a.url.startsWith(url+'/storage/v1/object/public/media/'+owner+'/'))return reply({issue:'content'});
     images.push(a.url);sources.push(a.url);
   }
 }
 const snapshot=JSON.stringify({page,message,sources,revision:d.updated_at,id:d.id});
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(snapshot))),x=>x.toString(16).padStart(2,'0')).join('');
 if(b.action==='preview')return reply({page,name:account.account_name,lang,message,images,fingerprint});
 if(b.confirmed!==true||b.fingerprint!==fingerprint||b.page!==page)return reply({issue:'stale'});
 const scheduled=b.mode==='schedule';
 const when=scheduled&&typeof b.at==='string'?Date.parse(b.at):NaN;
 if(scheduled?(!Number.isFinite(when)||when-Date.now()<600000||when-Date.now()>30*86400000):b.mode!=='now')return reply({issue:'date'});
 const token=JSON.parse(await checked(db.rpc('marketing_oauth_secret',{p_id:account.token_id}))).access_token;
 if(!token)return reply({issue:'account'});
 const headers={Authorization:'Bearer '+token};
 const identity=await fetch(graph+'me?fields=id',{headers,signal:AbortSignal.timeout(10000)});
 if(!identity.ok||(await identity.json()).id!==page)return reply({issue:'account'});
 const {data:job,error:conflict}=await db.from(history).insert({draft_id:d.id,revision:d.updated_at,approved_by:user.id,page_id:page,scheduled_at:scheduled?new Date(when).toISOString():null,title:d.title,language:lang,fingerprint}).select('id').single();
 if(conflict)return reply({issue:conflict.code==='23505'?'duplicate':'failed'});
 let state='failed',remote_id=null,code=null;
 try{
   const post=async(path:string,params:URLSearchParams)=>{
     const res=await fetch(graph+page+'/'+path,{method:'POST',headers,body:params,signal:AbortSignal.timeout(25000)});
     const data=await res.json();
     if(!res.ok||data.error){
       if(res.status>=400&&res.status<500&&data.error){state='failed';code=Number(data.error.code)||null;}
       throw Error('meta');
     }
     if(!/^\d+(_\d+)?$/.test(data.id))throw Error('missing_id');
     return String(data.id);
   };
   const params=new URLSearchParams({message,published:String(!scheduled)});
   if(scheduled){
     params.set('scheduled_publish_time',String(Math.floor(when/1000)));
     params.set('unpublished_content_type','SCHEDULED');
   }
   for(const [i,image] of images.entries()){
     const photo=await post('photos',new URLSearchParams({url:image,published:'false',temporary:'true'}));
     params.set('attached_media['+i+']',JSON.stringify({media_fbid:photo}));
   }
   // Never retry an uncertain feed submission. Only uploads precede this boundary.
   state='unknown';
   remote_id=await post('feed',params);
   state=scheduled?'scheduled':'published';
 }catch{ /* Persist only the numeric provider code, never URLs, tokens or response bodies. */ }
 await checked(db.from(history).update({state,remote_id,error_code:code}).eq('id',job.id).select('id').single());
 return reply({state,remote_id,code});
 }catch{return reply({issue:'check'});}
});
