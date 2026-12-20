import {randomUUID} from 'node:crypto';
import {hash,registryKeys} from '../mim.js';

const topic='studio-narration';
const purpose='studio-narration/queue/v1';
const now=()=>Math.floor(Date.now()/1000);
const keys=()=>registryKeys(process.env.MIM_REGISTRY_KEY);

async function publish(job){
  const {send}=await import('@vercel/queue');
  const ttl=job.expires-now();
  if(ttl<60)throw Error('Narration authorization expired');
  // Only the queue carries the short-lived authorization. No refresh tokens,
  // manuscript text or readable credentials in the message or progress files.
  const payload=keys().seal(purpose,job).toString('base64url');
  await send(topic,{payload},{idempotencyKey:hash([job.id,job.step]),retentionSeconds:Math.min(ttl,3600)});
}

export async function startJob(args,token,expiry,owner,send=publish){
  const expires=Math.min(expiry,now()+3600);
  if(!token||!Number.isFinite(expires)||expires-now()<120)throw Error('Renew the connector session before starting narration');
  const id=randomUUID();
  await send({id,owner,token,expires,args,step:0,offset:0,generated:0,debited:0});
  return {job_id:id,state:'queued',expires_at:new Date(expires*1000).toISOString()};
}

export async function consume(job,execute,send=publish){
  if(job.expires<=now()||job.step>=150)return;
  const result=await execute(job);
  if(result.state!=='continuing')return;
  await send({...job,step:job.step+1,offset:result.offset,generated:result.generated,debited:result.debited});
}

export async function processMessage(message,metadata,authenticate,callTool){
  const job=keys().open(purpose,Buffer.from(message.payload,'base64url'));
  await consume(job,async task=>{
    const ctx=await authenticate({headers:{authorization:'Bearer '+task.token}});
    if(!ctx||ctx.user.id!==task.owner)throw Error('Narration session unavailable');
    const {id,step,offset,generated,debited}=task;
    return callTool('update_creative_record',task.args,{...ctx,narrationWorker:{
      id,step,offset,generated,debited,lastAttempt:metadata.deliveryCount>=3
    }});
  });
}

// One immutable receipt per slice. A redelivery after a successful commit
// sends the same next message without repeating the work.
export async function progress(store,batch,job,work){
  const base='job-'+hash([batch,job.id]);
  const path=base+'-'+job.step;
  const prior=await store.read(base)||await store.read(path);
  if(prior)return prior;
  let result;
  try{
    result=await work();
  }catch(error){
    if(!job.lastAttempt)throw error;
    result={blocked:[{reason:'worker_error'}]};
  }
  const offset=job.offset+(result.simulated||result.attached?.length||0);
  const blocked=result.blocked||[];
  const state=blocked.length||result.requires_review?'paused':result.remaining===0?'complete':
    offset>job.offset?'continuing':'paused';
  const receipt={job_id:job.id,state,offset,remaining:result.remaining,blocked,
    generated:job.generated+(result.generated||0),debited:job.debited+(result.debited||0),
    simulated:result.simulated!==undefined,edition:result.edition,receipt_warning:result.receipt_warning};
  await store.create(state==='continuing'?path:base,receipt);
  return receipt;
}

export async function jobStatus(store,batch,id){
  const base='job-'+hash([batch,id]);
  const end=await store.read(base);
  if(end)return end;
  const start=await store.read(base+'-start');
  if(!start)throw Error('Unknown narration job');
  return {...start,state:Date.parse(start.expires_at)<=Date.now()?'authorization_expired':'queued_or_running'};
}
