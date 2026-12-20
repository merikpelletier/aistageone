import {progress,jobStatus} from './narrationQueue.js';
import {parseFragment} from 'parse5';
import {escapeNovelHtml,usesNovelReader} from '../../src/lib/novelBookContent.js';
import {checked,hash,registryKeys} from '../mim.js';
import {register} from '../mediaRegistry.js';
import {registry} from '../../api/mim.js';
import {rightsContent} from '../../src/lib/mimRights.js';

const attr=(node,name)=>node.attrs?.find(a=>a.name===name)?.value;
function spoken(node){
  if(node.nodeName==='#text')return node.value;
  if(['audio','video','script','style','template','svg'].includes(node.tagName)||attr(node,'hidden')!==undefined)return '';
  const body=(node.childNodes||[]).map(spoken).join('');
  return ['p','br','hr','div','li','blockquote','h1','h2','h3','h4','h5','h6'].includes(node.tagName)?body+'\n':body;
}
function hasAudio(node){
  return node.tagName==='audio'||node.childNodes?.some(hasAudio);
}

// Keep source offsets. Serializing the entire HTML would change authored markup.
export function sheets(row){
  const children=parseFragment(row.content||'',{sourceCodeLocationInfo:true}).childNodes
    .filter(n=>n.nodeName!=='#comment'&&(n.nodeName!=='#text'||n.value.trim()));
  if(!children.length||children.some(n=>n.tagName!=='section'||attr(n,'data-novel-book-page')===undefined||
      !n.sourceCodeLocation?.endTag))return [];
  return children.map((n,i)=>{
    const text=spoken(n).replace(/\s+/gu,' ').trim();
    const end=n.sourceCodeLocation.startTag.endOffset;
    const existing=!!(row.audio_url||attr(n,'data-novel-audio-url')?.trim()||hasAudio(n));
    return {number:i+1,text,end,existing,source:hash(row.content.slice(n.sourceCodeLocation.startOffset,n.sourceCodeLocation.endOffset))};
  });
}
export function attach(content,page,url){
  if(page.existing||!page.text||!/^https:\/\//.test(url))throw Error('Invalid narration target');
  const src=escapeNovelHtml(url);
  const end=page.end;
  const prefix=content.slice(0,end-1).replace(/\s+data-novel-audio-url\s*=\s*(?:"\s*"|'\s*')/i,'');
  return prefix+' data-novel-audio-url="'+src+'"><audio data-novel-page-audio="true" class="novel-page-audio-marker" src="'+src+'"></audio>'+content.slice(end);
}

function journal(db,user,keys){
  const bucket=db.storage.from('media');
  const path=key=>user+'/narration-v1/'+key+'.bin';
  return {
    async read(key){
      const {data,error}=await bucket.download(path(key));
      if(error||!data)return null;
      return keys.open(path(key),Buffer.from(await data.arrayBuffer()));
    },
    async create(key,value){
      const {error}=await bucket.upload(path(key),keys.seal(path(key),value),{contentType:'application/octet-stream',upsert:false,cacheControl:'0'});
      if(error)throw Error('Checkpoint unavailable or already claimed. Check batch status before retrying.');
    }
  };
}
async function pool(items,fn){
  let cursor=0;
  const results=[];
  await Promise.all(Array.from({length:Math.min(4,items.length)},async()=>{
    while(cursor<items.length){const index=cursor++;results[index]=await fn(items[index]);}
  }));
  return results;
}
const speech=(settings,text)=>({...settings,text,stability:0.5,similarity_boost:0.75,style:0,speed:1});
async function price(call,input){
  const q=await call('ai-price-quote',{service:'generateSpeech',kind:'speech',model_key:input.model_key,input});
  if(q.model_key!==input.model_key||q.estimated||!Number.isSafeInteger(q.credits)||q.credits<0||
     !Number.isFinite(q.provider_cost_usd)||q.provider_cost_usd<0)throw Error('Exact speech quote unavailable');
  return {credits:q.credits,usd:q.provider_cost_usd};
}
const total=items=>({credits:items.reduce((n,p)=>n+p.credits,0),
  provider_estimate_usd:Number(items.reduce((n,p)=>n+p.usd,0).toFixed(6))});
const eligible=row=>row.page_type==='text'&&!row.is_locked&&!row.is_hidden_from_public;
const pick=(db,book)=>db.from('dossier_page').select('id,title,content,order,updated_date,page_type,is_locked,is_hidden_from_public,audio_url').eq('dossier_id',book);
async function prepare(ctx,book,req,call,store,vault){
  const {voice,language_code,model_key}=req;
  if(!req.folder_id)throw Error('Select a destination Vault folder');
  const folder=await vault.folder(req.folder_id);
  const settings={voice,language_code,model_key};
  if(!voice?.trim()||!language_code||!model_key)throw Error('Specify an approved voice, language and speech model');
  const opts=await call('ai-price-quote',{action:'options',service:'generateSpeech',kind:'speech',input:speech(settings,'Test')});
  const model=opts.options.find(x=>x.model_key===model_key);
  const schema=model?.schema?.components?.schemas;
  const field=schema?.Input?.properties?.voice;
  const choices=field?.enum||schema?.[field?.allOf?.[0]?.$ref?.split('/').pop()]?.enum;
  if(!choices?.includes(voice))throw Error('Named voice unavailable on this model');
  const chapters=[],jobs=[];
  const rows=[];
  for(;;){
    const batch=await checked(pick(ctx.db,book.id).eq('page_type','text').order('order').order('id').range(rows.length,rows.length+49));
    rows.push(...batch);
    if(batch.length<50)break;
  }
  for(const row of rows){
    if(req.chapter_id&&row.id!==req.chapter_id)continue;
    const pages=eligible(row)?sheets(row):[];
    const info={id:row.id,title:row.title,pages:pages.length,existing:0,empty:0,missing:[],manual:[]};
    chapters.push(info);
    if(!pages.length){info.skipped=eligible(row)?'unpaginated':'hidden_or_locked';continue;}
    for(const p of pages){
      if(p.existing){info.existing++;continue;}
      if(!p.text){info.empty++;continue;}
      if(p.text.length>5000){info.manual.push(p.number);continue;}
      if(req.pages&&!req.pages.includes(p.number))continue;
      info.missing.push(p.number);
      jobs.push({chapter:row.id,number:p.number,source:p.source,text:p.text});
    }
  }
  if(req.chapter_id&&!chapters.length)throw Error('Chapter not found');
  if(jobs.length>150)throw Error('Quote a single chapter or a smaller page range');
  const items=await pool(jobs,async({text,...job})=>({...job,...await price(call,speech(settings,text))}));
  const plan={book:book.id,folder:folder.id,revision:book.updated_date,settings,items};
  const batch_id=hash(plan);
  if(items.length&&!(await store.read(batch_id)))await store.create(batch_id,plan);
  return {batch_id,folder:folder.name,settings,chapters,pages:items.length,...total(items),admin_credit_exemption:ctx.user.app_metadata?.role==='admin',
    published_mim:book.status==='published'&&book.mobile_enabled};
}

export async function runBatch(ctx,book,req,call,store,receipt,review,vault){
  if(req.action==='quote')return prepare(ctx,book,req,call,store,vault);
  if(!req.batch_id)throw Error('Quote the batch first');
  const plan=await store.read(req.batch_id);
  if(!plan||hash(plan)!==req.batch_id||plan.book!==book.id||plan.revision!==book.updated_date)
    throw Error('Batch unavailable or book changed. Quote again.');
  const {items,settings}=plan;
  const estimate=total(items);
  const mim=book.status==='published'&&book.mobile_enabled;
  const run=req.action==='run';
  if(run&&(req.confirmed!==true||req.max_credits!==estimate.credits||
      req.max_provider_usd!==estimate.provider_estimate_usd))throw Error('Explicit approval for this exact batch and cost required');
  if(run&&mim&&!req.confirm_rights)throw Error('Confirm publication rights first');
  const report={batch_id:req.batch_id,...estimate,pages:items.length,already_narrated:0,attached:[],generated:0,debited:0,blocked:[],remaining:0};
  const start=Date.now();
  const chapters=new Map();
  for(const item of items){
    if(!chapters.has(item.chapter))chapters.set(item.chapter,await checked(pick(ctx.db,book.id).eq('id',item.chapter).maybeSingle()));
  }
  const todo=[];
  for(const [id,row] of chapters){
    const pages=row&&eligible(row)?sheets(row):[];
    for(const item of items.filter(x=>x.chapter===id)){
      const p=pages[item.number-1];
      if(p?.existing){report.already_narrated++;continue;}
      if(!p||p.source!==item.source||!p.text){report.blocked.push({chapter:id,page:item.number,reason:'changed'});continue;}
      todo.push(item);
    }
  }
  report.remaining=todo.length;
  const simulate=req.action==='simulate';
  if((!run&&!simulate)||report.blocked.length||!todo.length&&!ctx.narrationWorker)return report;
  await vault.folder(plan.folder);
  if(mim&&run){
    const check=await review({action:'check',form:rightsContent(book)});
    if(check.checks.some(c=>c.state==='inactive'))throw Error('Inactive license');
    if(!req.confirm_review)return {...report,review:check.review,requires_review:true};
  }
  if(ctx.enqueueNarration&&!ctx.narrationWorker){
    const job=await ctx.enqueueNarration({type:'dossier',id:book.id,expected_revision:book.updated_date,fields:{narration_batch:req}});
    await store.create('job-'+hash([req.batch_id,job.job_id])+'-start',job);
    return {...report,...job};
  }
  if(simulate){
    const offset=ctx.narrationWorker.offset;
    const slice=todo.slice(offset,offset+3);
    for(const item of slice){
      const row=chapters.get(item.chapter);
      const page=sheets(row)[item.number-1];
      const content=attach(row.content,page,'https://example.invalid/check.mp3');
      const parsed=sheets({...row,content})[item.number-1];
      if(!parsed.existing||parsed.text!==page.text)throw Error('Page simulation failed');
    }
    return {...report,simulated:slice.length,remaining:Math.max(0,todo.length-offset-slice.length)};
  }
  // Short slices fit the worker timeout. Each retry reads the same sealed plan.
  for(const item of todo.slice(0,3)){
    if(Date.now()-start>65000)break;
    const {chapter,number,source}=item;
    const ref={chapter,page:number};
    const row=chapters.get(chapter);
    const page=sheets(row)[number-1];
    if(!page||page.source!==source||page.existing)throw Error('Page changed. Read again.');
    const key=hash([book.id,chapter,number,source,settings]);
    let audio=await store.read('audio-'+key);
    if(!audio){
      const input=speech(settings,page.text);
      const current=await price(call,input);
      if(current.credits!==item.credits||current.usd!==item.usd){
        report.blocked.push({...ref,reason:'price_changed'});break;
      }
      // Atomic no-overwrite fence. Never re-submit an uncertain provider call.
      if(await store.read('claim-'+key)){report.blocked.push({...ref,reason:'pending_or_uncertain'});break;}
      await store.create('claim-'+key,{batch:req.batch_id,at:new Date().toISOString()});
      const result=await call('generateSpeech',input,key);
      if(!result?.file_url?.startsWith('https://')||result.voice!==settings.voice||result.model_key!==settings.model_key)
        throw Error('Unexpected generation result. Inspect this page before retrying.');
      audio={url:result.file_url,cost:result.credit_cost};
      await store.create('audio-'+key,audio);
      report.generated++;
      report.debited+=audio.cost;
    }
    if(!Number.isFinite(audio.cost)||audio.cost>item.credits){report.blocked.push({...ref,reason:'check_charge'});break;}
    const saved=await vault.save({folder_id:plan.folder,url:audio.url,media_type:'audio',
      name:[row.title||book.title,'page '+String(number).padStart(2,'0'),settings.voice].join(' — ')});
    ref.vault_asset_id=saved.id;
    const content=attach(row.content,page,audio.url);
    const updated=await checked(ctx.db.from('dossier_page').update({content})
      .eq('id',chapter).eq('dossier_id',book.id).eq('updated_date',row.updated_date)
      .eq('page_type','text').select('content,updated_date').maybeSingle());
    if(!updated||updated.content!==content){report.blocked.push({...ref,reason:'concurrent_edit'});break;}
    Object.assign(row,updated);
    report.attached.push(ref);
    report.remaining--;
    try{await receipt(audio.url,settings.model_key);}catch{report.receipt_warning=true;}
  }
  if(mim&&report.remaining===0&&!report.blocked.length){
    const check=await review({action:'check',form:rightsContent(book)});
    const issued=await review({action:'issue',rightsScope:check.rightsScope,confirmRights:true});
    report.edition=issued.record.edition;
  }
  return report;
}

export async function narration(ctx,args,call,vault){
  const {db,user}=ctx;
  if(user.app_metadata?.role!=='admin')throw Error('Administrator required');
  const keys=registryKeys(process.env.MIM_REGISTRY_KEY);
  const store=journal(db,user.id,keys);
  const request=args.fields.narration_batch;
  async function work(){
    const book=await checked(db.from('dossier').select('*').eq('id',args.id).eq('created_by_id',user.id).maybeSingle());
    if(!book||!['draft','published'].includes(book.status)||!usesNovelReader(book)||book.updated_date!==args.expected_revision)
      throw Error('Read the current owned novel or short story first');
    if(['run','simulate'].includes(request.action)&&!ctx.narrationWorker&&!ctx.enqueueNarration)
      throw Error('Background processing unavailable');
    const result=await runBatch(ctx,book,request,call,store,
      (url,model)=>register(db,user.id,{kind:'media',id:'generate_speech',url,model},keys),
      body=>registry(db,user.id,{...body,id:book.id},keys),vault);
    if(request.action==='status'&&request.job_id)
      result.job=await jobStatus(store,request.batch_id,request.job_id);
    return result;
  }
  return ctx.narrationWorker?progress(store,request.batch_id,ctx.narrationWorker,work):work();
}
