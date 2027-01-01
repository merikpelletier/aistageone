import {createHash,randomUUID} from 'node:crypto';
import {renderer} from './setOperations.js';

// Only the selected pixels can change. Return a review image, never switch the
// active master until the existing, revision-checked master save is requested.
export async function masterDetail(ctx,row,base,m,{media,invoke}){
  const {user,db}=ctx;
  const check=(v)=>{if(!v)throw Error('Check master selection, crop, mask and quote')};
  const {x,y,size,polygon,replacement}=m.detail;
  const generate=m.action==='generate';
  check(['preview','quote','generate'].includes(m.action) && base?.image_url && !m.image);
  check([x,y,size].every(Number.isInteger) && polygon.length>=3 &&
    polygon.every(p=>p.x<=size && p.y<=size));
  const prefix='/storage/v1/object/public/media/';
  const verified=url=>{
    const safe=media(url);
    check(safe && new URL(safe).pathname.startsWith(prefix));
    return safe;
  };
  const {surface,decode}=await renderer(row,ctx,verified);
  const original=await decode(base.image_url);
  check(x+size<=original.width && y+size<=original.height);
  const prompt=m.direction?.trim();
  const request={prompt,aspect_ratio:'1:1'};
  const upload=async c=>{
    const bucket=db.storage.from('media');
    const key=user.id+'/'+randomUUID()+'.png';
    const {error}=await bucket.upload(key,await c.canvas.encode('png'),{contentType:'image/png',upsert:false});
    check(!error);
    return verified(bucket.getPublicUrl(key).data.publicUrl);
  };
  if(!generate)check(!m.confirmed && !m.request_id && !m.quote_id && m.max_credits===undefined);
  if(!replacement){
    check(prompt && (generate || m.action==='quote'));
    const cost=await invoke('ai-price-quote',{service:'generate-image',kind:'image',input:{...request,resolution:'2K'}});
    const credits=Number(cost.credits);
    check(Number.isFinite(credits) && credits>0);
    const quote_id=createHash('sha256').update(JSON.stringify([user.id,row.id,row.updated_date,base.id,base.image_url,x,y,size,polygon.map(p=>[p.x,p.y]),request, cost.model_key, credits])).digest('hex');
    if(!generate)return {quote_id,credits,updated_date:row.updated_date};
    check(m.confirmed && m.request_id && m.max_credits===credits && m.quote_id===quote_id);
    const patch=surface(size,size);
    patch.drawImage(original,x,y,size,size,0,0,size,size);
    const ref=await upload(patch);
    const result=await invoke('generate-image',{...request,model_key: cost.model_key, max_credits: credits, resolution: '2K', reference_image_urls:[ref]},m.request_id);
    return {file_url:verified(result.file_url),credit_cost:result.credit_cost,balance_after:result.balance_after,updated_date:row.updated_date};
  }
  check(m.action==='preview' && new URL(verified(replacement)).pathname.startsWith(prefix+user.id+'/'));
  const patch=await decode(replacement);
  const out=surface(original.width,original.height);
  out.drawImage(original,0,0);
  out.beginPath();
  for(const [i,p] of polygon.entries())i ? out.lineTo(x+p.x,y+p.y) : out.moveTo(x+p.x,y+p.y);
  out.closePath();
  out.clip();
  out.imageSmoothingQuality='high';
  out.drawImage(patch,x,y,size,size);
  return {preview:true,image_url:await upload(out),updated_date:row.updated_date};
}
