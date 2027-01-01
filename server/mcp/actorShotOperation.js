import {createHash} from 'node:crypto';
import {actorRefs,actorRequest,addActorShot} from '../../src/components/studio/scenoramaActorShots.js';

export async function actorShotOperation({db,user},args,{validateDraft,invoke,media,checked}){
  const op=args.fields.actor_shot;
  const generating=op.action==='generate';
  const payment=['request_id','confirmed','quote_id','max_credits'];
  if(!generating && payment.some(k=>Object.hasOwn(op,k)))throw Error('Payment fields only for generate');
  if(generating && (!op.request_id||op.confirmed!==true||!op.quote_id||!op.max_credits))
    throw Error('Explicit approval of an actor shot quote required');
  const owned=query=>query.eq('id',args.id).eq('created_by_id',user.id).eq('updated_date',args.expected_revision);
  const table=()=>db.from('author_story_project');
  const row=checked(await owned(table().select('characters,status')).maybeSingle());
  if(!row||!['draft','published'].includes(row.status))throw Error('Check project ownership and revision');
  const cast=row.characters||[];
  const matches=cast.filter(c=>c.id===op.role_id);
  if(matches.length!==1)throw Error('Missing or ambiguous character');
  const actor=matches[0], draft=actor.actor_shot_draft;
  if(!draft)throw Error('Save actor_shot_draft first');
  validateDraft({...draft,role_id:actor.id});
  const refs=actorRefs(actor),index=op.look_index??0;
  if(!Number.isInteger(index)||!refs[index])throw Error('Choose an existing wardrobe reference');
  if(generating&&actor.actor_shots?.some(s=>s.id===op.request_id))throw Error('Shot already saved');
  const input=actorRequest(actor,draft,refs[index]);
  if(!input.reference_image_urls.every(url=>media(url)))throw Error('Unsupported character reference');
  const {prompt,aspect_ratio,resolution,output_format,transparent_background}=input;
  const price=await invoke('ai-price-quote',{service:'generate-image',kind:'image',
    input:{prompt,aspect_ratio,resolution,output_format,transparent_background}});
  const credits=Number(price?.credits),model_key=price?.model_key,provider=price?.provider_input;
  if(model_key!=='google/nano-banana-3'||!Number.isFinite(credits)||credits<=0||
    provider?.transparent_background!==true||provider.aspect_ratio!==aspect_ratio||provider.output_format!=='png')
    throw Error('Transparent PNG pricing unavailable');
  const quote_id=createHash('sha256').update(JSON.stringify([user.id,args.id,args.expected_revision,
    actor.id,index,input,model_key,credits])).digest('hex');
  if(!generating)return {role_id:actor.id,name:actor.name,draft,look_index:index,look_count:refs.length,
    resolution,aspect_ratio,output_format,transparent_background,model_key,credits,quote_id};
  if(op.quote_id!==quote_id||op.max_credits!==credits)throw Error('Actor shot quote changed. Ask for approval again.');
  const result=await invoke('generate-image',{...input,model_key,max_credits:credits},op.request_id);
  if(!media(result?.file_url)||result.transparent_background!==true)
    throw Error('Unconfirmed transparent image. Check the studio before retrying.');
  const shot={...draft,id:op.request_id,image_url:result.file_url,transparent_background:true,
    reference_image_urls:input.reference_image_urls,model_key,resolution,aspect_ratio,created_at:new Date().toISOString()};
  const receipt={id:args.id,role_id:actor.id,model_key,file_url:result.file_url,credit_cost:result.credit_cost,balance_after:result.balance_after};
  try{
    const characters=addActorShot(cast,actor.id,shot);
    delete characters.find(c=>c.id===actor.id).actor_shot_draft;
    const saved=checked(await owned(table().update({characters})).eq('status',row.status).select('updated_date').maybeSingle());
    if(saved)return {...receipt,saved:true,updated_date:saved.updated_date};
  }catch{ /* Return the paid result even on a save conflict. */ }
  return {...receipt,saved:false,warning:'Keep file_url. Project save unconfirmed. Do not regenerate.'};
}
