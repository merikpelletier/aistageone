import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand, AbortMultipartUploadCommand, HeadObjectCommand, GetObjectCommand, S3Client } from "npm:@aws-sdk/client-s3@3";
import { getSignedUrl } from "npm:@aws-sdk/s3-request-presigner@3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control":"no-store" },
  });
}

const owner='fd3ceec1-0d99-4d7e-9793-284e342efe90';
const types:Record<string,string>={
  "jpg": "image/jpeg",
  "jpeg": "image/jpeg",
  "png": "image/png",
  "webp": "image/webp",
  "gif": "image/gif",
  "svg": "image/svg+xml",
  "avif": "image/avif",
  "mp4": "video/mp4",
  "webm": "video/webm",
  "mov": "video/quicktime",
  "mp3": "audio/mpeg",
  "wav": "audio/wav",
  "m4a": "audio/mp4",
  "aac": "audio/aac",
  "ogg": "audio/ogg",
  "flac": "audio/flac",
  "pdf": "application/pdf",
  "ttf": "font/ttf",
  "otf": "font/otf",
  "woff": "font/woff",
  "woff2": "font/woff2"
};
const objectLimit=5*1024**4-5*1024**3;
function chunkSize(bytes:number){
  return Math.max(16,Math.ceil(bytes/10000/1048576))*1048576;
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:corsHeaders});
  if(req.method!=='POST')return json({},405);
  try{
    const auth=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{
      global:{headers:{Authorization:req.headers.get('Authorization')||''}},auth:{persistSession:false}
    });
    const {data:{user},error}=await auth.auth.getUser();
    if(error||user?.id!==owner||user.app_metadata?.role!=='admin')return json({},403);
    const {path,action,size,uploadId,start,parts}=await req.json();
    const match=typeof path==='string'&&path.match(/^(sckript|aistage|leplateau)\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.([a-z0-9]+)$/);
    if(!match||!Object.hasOwn(types,match[3]))return json({},400);
    const ext=match[3];
    const account=Deno.env.get('R2_ACCOUNT_ID'),accessKeyId=Deno.env.get('R2_ACCESS_KEY_ID'),secretAccessKey=Deno.env.get('R2_SECRET_ACCESS_KEY');
    if(!account||!accessKeyId||!secretAccessKey)return json({issue:'configuration'},503);
    const r2=new S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',
      credentials:{accessKeyId,secretAccessKey},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
    // Never use the public 3D previews namespace. Only the original administrator can mint access links.
    const object={Bucket:Deno.env.get('R2_BUCKET_3D_LIBRARY')||'aistage-3d-library',Key:'production-dna/'+owner+'/'+path};
    if(action==='read'){
      const {data:row,error}=await auth.from('marketing_production_dna').select('name').eq('kind','file').eq('source_id',path).eq('brand',match[1]).maybeSingle();
      if(error||!row)return json({},404);
      const name=row.name.toLowerCase().endsWith('.'+ext)?row.name:row.name+'.'+ext;
      const download=await getSignedUrl(r2,new GetObjectCommand({...object,ResponseContentDisposition:"attachment; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}),{expiresIn:1800});
      const playable=ext!=='svg'&&/^(image|video|audio)\//.test(types[ext]);
      const url=playable?await getSignedUrl(r2,new GetObjectCommand(object),{expiresIn:1800}):download;
      return json({url,download,media_type:playable?types[ext].split('/')[0]:'file'});
    }
    if(!Number.isSafeInteger(size)||size<1||size>objectLimit)return json({issue:'size'},400);
    const partSize=chunkSize(size),count=Math.ceil(size/partSize);
    const exists=async()=>{
      try{
        const head=await r2.send(new HeadObjectCommand(object));
        if(head.ContentLength!==size)throw Error('size');
        return true;
      }catch(e){if((e as any)?.$metadata?.httpStatusCode===404)return false;throw e;}
    };
    if(action==='init'){
      if(await exists())return json({complete:true});
      const result=await r2.send(new CreateMultipartUploadCommand({...object,ContentType:types[ext],CacheControl:'private, no-store'}));
      if(!result.UploadId)throw Error('init');
      return json({uploadId:result.UploadId,partSize});
    }
    if(typeof uploadId!=='string'||!uploadId||uploadId.length>2048)return json({},400);
    const upload={...object,UploadId:uploadId};
    if(action==='sign'){
      if(!Number.isInteger(start)||start<1||start>count)return json({},400);
      const urls=await Promise.all(Array.from({length:Math.min(8,count-start+1)},(_,i)=>
        getSignedUrl(r2,new UploadPartCommand({...upload,PartNumber:start+i}),{expiresIn:3600})));
      return json({urls});
    }
    if(action==='abort'){
      await r2.send(new AbortMultipartUploadCommand(upload));return json({ok:true});
    }
    if(action==='finish'){
      if(!Array.isArray(parts)||parts.length!==count||parts.some(x=>typeof x!=='string'||!/^"?[0-9a-f]{32}"?$/i.test(x)))return json({},400);
      if(!await exists()){
        await r2.send(new CompleteMultipartUploadCommand({...upload,MultipartUpload:{Parts:parts.map((ETag:string,i:number)=>({ETag,PartNumber:i+1}))}}));
        if(!await exists())throw Error('not stored');
      }
      return json({complete:true});
    }
    return json({},400);
  }catch{return json({issue:'r2'},502);}
});
