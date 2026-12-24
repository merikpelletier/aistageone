import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
const owner='fd3ceec1-0d99-4d7e-9793-284e342efe90';
const graph='https://graph.facebook.com/v27.0/';
const cors={'Access-Control-Allow-Origin':'https://aistage.one','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'};
const history='marketing_social_deliveries';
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
 link.search=new URLSearchParams({lang,utm_source:d.network,utm_medium:'social',utm_campaign:d.campaign_id||'marketing',utm_content:d.id}).toString();
 link.hash=sector?'participate/'+sector:'participate';
 return {lang,message:[d.caption.trim(),link.href,d.hashtags.trim()].filter(Boolean).join('\n\n')};
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 const headersOut={...cors,'Access-Control-Allow-Origin':['https://aistage.one','https://sckript.com','https://www.sckript.com'].includes(origin)?origin:'https://sckript.com',Vary:'Origin'};
 const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:headersOut});
 if(req.method==='OPTIONS')return new Response(null,{headers:headersOut});
 if(req.method!=='POST')return reply({},405);
 try{
 const url=Deno.env.get('SUPABASE_URL')!;
 const scoped=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:req.headers.get('Authorization')||''}},auth:{persistSession:false}});
 const {data:{user},error}=await scoped.auth.getUser();
 if(error||user?.id!==owner||user.app_metadata?.role!=='admin')return reply({},403);
 const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 const form=req.headers.get('content-type')?.startsWith('multipart/form-data')?await req.formData():null;
 const b=form?JSON.parse(String(form.get('payload'))):await req.json();
 const ig=b.network==='instagram';
 if(!ig&&b.network!=='linkedin')return reply({},400);
 if(!['preview','send'].includes(b.action)||typeof b.id!=='string')return reply({},400);
 // Drafts, media and Vault follow the authenticated owner's RLS policies.
 // The service role is restricted to private connection data and delivery records.
 const d=await checked(scoped.from('marketing_publication_drafts').select('*').eq('id',b.id).eq('network',b.network).eq('brand','sckript').maybeSingle());
 if(!d||d.updated_at!==b.revision)return reply({issue:'stale'});
 if(!d.caption?.trim()||d.media_ids.length>10)return reply({issue:'content'});
 const account=await checked(db.from('marketing_social_connections').select('account_id,account_name,token_id,expires_at,scopes').match({provider:ig?'meta':'linkedin_profile',network:ig?'instagram':'linkedin_profile',brand:'sckript'}).maybeSingle());
 if(!account||(account.expires_at&&Date.parse(account.expires_at)<=Date.now()))return reply({issue:'account'});
 const {lang,message}=compose(d);
 if((ig&&!d.media_ids.length)||message.length>(ig?2200:3000))return reply({issue:'content'});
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
 const page=account.account_id;
 const ready=!!account.scopes?.split(/[ ,]+/).includes(ig?'instagram_content_publish':'w_member_social');
 const snapshot=JSON.stringify({page,name:account.account_name,connection:account.token_id,network:d.network,message,sources,revision:d.updated_at,id:d.id});
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(snapshot))),x=>x.toString(16).padStart(2,'0')).join('');
 if(b.action==='preview')return reply({page,name:account.account_name,lang,message,images,fingerprint,ready});
 if(!ready)return reply({issue:'account'});
 if(!form||b.confirmed!==true||b.fingerprint!==fingerprint||b.page!==page)return reply({issue:'stale'});
 const photos=form.getAll('photo') as File[];
 if(photos.length!==images.length)return reply({issue:'content'});
 for(const p of photos){
   if(!(p instanceof File)||p.type!=='image/jpeg'||p.size>8000000||new DataView(await p.slice(0,2).arrayBuffer()).getUint16(0)!==65496)return reply({issue:'content'});
 }
 const token=JSON.parse(await checked(db.rpc('marketing_oauth_secret',{p_id:account.token_id}))).access_token;
 if(!token)return reply({issue:'account'});
 const headers={Authorization:'Bearer '+token};
 const identity=await fetch(ig?graph+encodeURIComponent(page)+'?fields=id,username':'https://api.linkedin.com/v2/userinfo',{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!identity.ok)return reply({issue:'account'});
 const who=await identity.json();
 if(ig?who.id!==page||'@'+who.username!==account.account_name:who.sub!==page||who.name!==account.account_name)return reply({issue:'account'});
 const {data:job,error:conflict}=await db.from(history).insert({draft_id:d.id,network:d.network,revision:d.updated_at,approved_by:user.id,account_id:page,account_name:account.account_name,title:d.title,language:lang,fingerprint}).select('id').single();
 if(conflict)return reply({issue:conflict.code==='23505'?'duplicate':'check'});
 let state='failed',remote_id=null,code=null;
 const temp:string[]=[];
 const bucket=db.storage.from('marketing-private');
 try{
   const request=async(endpoint:string,options:RequestInit={},final=false)=>{
     // Once a public submission starts, ambiguous outcomes must stay locked.
     if(final)state='unknown';
     const res=await fetch(endpoint,{headers,...options,redirect:'error',signal:AbortSignal.timeout(18000)});
     if(!res.ok){
       code=res.status;
       if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==409)state='failed';
       throw Error('provider');
     }
     return res;
   };
   if(ig){
     const post=async(fields:Record<string,string>,final=false)=>{
       const res=await request(graph+page+(final?'/media_publish':'/media'),{method:'POST',body:new URLSearchParams(fields)},final);
       const {id}=await res.json();
       if(!/^\d+$/.test(id))throw Error('container');
       return id;
     };
     const wait=async(id:string)=>{
       for(let i=0;i<8;i++){
         const {status_code}=await (await request(graph+id+'?fields=status_code')).json();
         if(status_code==='FINISHED')return;
         if(status_code!=='IN_PROGRESS')break;
         await new Promise(resolve=>setTimeout(resolve,2000));
       }
       throw Error('processing');
     };
     const carousel=photos.length>1;
     const ids=await Promise.allSettled(photos.map(async(photo,i)=>{
       const path='social-temp/'+job.id+'/'+i+'.jpg';
       await checked(bucket.upload(path,photo,{contentType:'image/jpeg'}));
       temp.push(path);
       const {signedUrl}=await checked(bucket.createSignedUrl(path,1800));
       const id=await post({image_url:signedUrl,...(carousel?{is_carousel_item:'true'}:{caption:message})});
       await wait(id);
       return id;
     }));
     const children=ids.map(result=>{if(result.status==='rejected')throw result.reason;return result.value;});
     let creation_id=children[0];
     if(carousel){
       creation_id=await post({media_type:'CAROUSEL',children:children.join(','),caption:message});
       await wait(creation_id);
     }
     remote_id=await post({creation_id},true);
   }else{
     const author='urn:li:person:'+page;
     const post=(path:string,body:unknown,final=false)=>request('https://api.linkedin.com/rest/'+path,{method:'POST',headers:{...headers,'LinkedIn-Version':'202608','X-Restli-Protocol-Version':'2.0.0','Content-Type':'application/json'},body:JSON.stringify(body)},final);
     const ids:string[]=[];
     for(const photo of photos){
       const {value}=await (await post('images?action=initializeUpload',{initializeUploadRequest:{owner:author}})).json();
       const target=new URL(value.uploadUrl);
       if(target.protocol!=='https:'||!target.hostname.endsWith('.linkedin.com')||target.port||!value.image?.startsWith('urn:li:image:'))throw Error('upload');
       await request(target.href,{method:'PUT',body:photo,headers:{...headers,'Content-Type':'image/jpeg'}});
       ids.push(value.image);
     }
     const content=ids.length===1?{media:{id:ids[0]}}:ids.length?{multiImage:{images:ids.map(id=>({id}))}}:undefined;
     const res=await post('posts',{author,commentary:message.replace(/[\\|{}@[\]()<>#*~_]/g,'\\$&'),visibility:'PUBLIC',distribution:{feedDistribution:'MAIN_FEED',targetEntities:[],thirdPartyDistributionChannels:[]},lifecycleState:'PUBLISHED',isReshareDisabledByAuthor:false,content},true);
     remote_id=res.headers.get('x-restli-id');
     if(res.status!==201||!remote_id)throw Error('missing_id');
   }
   state='published';
 }catch{ /* Never store provider responses or credentials. */ }
 finally{if(temp.length)await bucket.remove(temp).catch(()=>{});}
 await checked(db.from(history).update({state,remote_id,error_code:code}).eq('id',job.id).select('id').single());
 return reply({state,remote_id,code});
 }catch{return reply({issue:'check'});}
});
