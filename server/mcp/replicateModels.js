import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';

const owner = 'fd3ceec1-0d99-4d7e-9793-284e342efe90';
const blocked = 'bytedance/seedream-4.5';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const requireState = (ok, message='Settings changed. Read the model and route again.') => {
  if (!ok) throw Error(message);
};

export function replicateTools({tool,obj,str,en,num,bool,arr,modelKey}) {
  const kind=en('image','video','text','speech','audio','transcription','processing','3d');
  const revision=num(0,2147483647), amount=num(0,999999.999999);
  const condition=obj({parameter:str(150),operator:en('eq','gte','lte'),value:{description:'Scalar input value'}},['parameter','operator','value']);
  const rule=obj({label:str(200),conditions:arr(condition,10),unit_price_usd:amount,output_unit_price_usd:amount},['conditions','unit_price_usd']);
  const price=obj({
    billing_type:en('prediction','output_images','output_videos','output_seconds','runtime_seconds','characters','tokens'),
    quantity:num(1,1000000),unit_price_usd:amount,output_unit_price_usd:amount,rules:arr(rule,100)
  },['billing_type']);
  const confirmed={type:'boolean',enum:[true]};
  const write=(name,description,fields,required)=>({
    ...tool(name,'Owner only. Explicit approval required. '+description+' Read back after errors. No generation.',
      obj({model_key:modelKey,confirmed,...fields},['model_key','confirmed',...required]),false,true),
    annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:true}
  });
  const route={route_key:str(350),expected_revision:revision,expected_model_revision:revision,expected_options_hash:str(64)};
  return [
    tool('list_replicate_models','Owner only. List catalog and tool routes with revisions and options hashes. Filter by service, kind or model. Supply route_key to include its options and input mappings. No generation.',
      obj({model_key:modelKey,route_key:str(350),service:str(160),kind,offset:num(0,10000),limit:num(1,50)})),
    tool('inspect_replicate_model','Owner only. Read saved pricing and inputs. Set preview_import to fetch Replicate metadata and suggested prices without saving or generating. Verify prices on Replicate before saving.',
      obj({model_key:modelKey,preview_import:bool},['model_key']),true,true),
    write('save_replicate_model','Import or refresh with import_hash from preview. For a new model use revision 0, kind and verified price. Edit price or enabled independently. Price replaces the complete tariff in USD. Use unit_price_usd or conditional rules, plus quantity and output rates for tokens.',
      {expected_revision:revision,import_hash:str(64),kind,enabled:bool,price},['expected_revision']),
    write('set_replicate_option','Add or edit an available model for one tool route. Read route and model first. Disable unused choices with enabled false. This does not switch the default.',
      {...route,enabled:bool,recommended:bool,display_order:num(0,100000),defaults:{type:'object'},input_mapping:{type:'object'}},[...Object.keys(route),'enabled']),
    write('assign_replicate_model','Switch one active tool route to an enabled option, preserving its input mapping and defaults. Read route and model first.',route,Object.keys(route))
  ];
}

function modelView(m) {
  if (!m) return null;
  const {model_key,kind,name,revision,enabled,version_id,billing_type,unit_price_usd,output_unit_price_usd,cost_source_url,cost_checked_at}=m;
  return {model_key,kind,name,revision,enabled,version_id,billing_type,unit_price_usd,output_unit_price_usd,cost_source_url,cost_checked_at,pricing:m.capabilities?.pricing};
}
function inputs(m) {
  const schemas=m.schema?.components?.schemas;
  const fields=schemas?.Input?.properties;
  requireState(fields,'Missing Replicate input schema');
  return {required:schemas.Input.required||[],fields:Object.fromEntries(Object.entries(fields).map(([key,field])=>{
    const ref=field.$ref||field.allOf?.[0]?.$ref;
    const {type,enum:choices,minimum,maximum,maxItems}=schemas[ref?.split('/').pop()]||field;
    return [key,{type,choices,minimum,maximum,maxItems,default:field.default}];
  }))};
}
function verifyPricing(saved,expected) {
  const actual=saved.capabilities?.pricing, wanted=expected.capabilities?.pricing;
  const ratesMatch=(a,b)=>a&&b&&Number(a.unit_price_usd)===Number(b.unit_price_usd)&&
    (b.output_unit_price_usd==null?a.output_unit_price_usd==null:a.output_unit_price_usd!=null&&Number(a.output_unit_price_usd)===Number(b.output_unit_price_usd));
  requireState(ratesMatch(saved,expected)&&saved.cost_source_url===expected.cost_source_url&&
    actual?.mode===wanted.mode&&actual.quantity===wanted.quantity);
  if(wanted.mode==='conditional') requireState(actual.rules?.length===wanted.rules.length&&
    wanted.rules.every((r,i)=>ratesMatch(actual.rules[i],r)&&equal(actual.rules[i].conditions,r.conditions)));
}
function priced(m,p) {
  const url='https://replicate.com/'+m.model_key;
  const tokens=p.billing_type==='tokens';
  const quantity=p.quantity??1;
  requireState([1,1000,1000000].includes(quantity)&&
    (tokens||p.billing_type==='characters'?p.quantity!=null:quantity===1),'Invalid or missing price quantity');
  const rates=p.rules||[p];
  requireState(rates.length&&(!p.rules||(p.unit_price_usd==null&&p.output_unit_price_usd==null)),'Choose fixed or conditional pricing');
  for (const r of rates) {
    requireState(r.unit_price_usd!=null&&tokens===(r.output_unit_price_usd!=null),'Incomplete or inconsistent rates');
    if(p.rules) requireState(r.conditions.length&&r.conditions.every(c=>['number','boolean','string'].includes(typeof c.value)),'Invalid pricing conditions');
  }
  const pricing=p.rules?{mode:'conditional',quantity,rules:rates.map(r=>({...r,source_url:url}))}:{mode:'fixed',quantity};
  return {...m,billing_type:p.billing_type,unit_price_usd:Math.min(...rates.map(r=>r.unit_price_usd)),
    output_unit_price_usd:tokens?Math.min(...rates.map(r=>r.output_unit_price_usd)):null,
    cost_source_url:url,capabilities:{...m.capabilities,pricing}};
}

export async function replicateModels(name,a,{db,user}) {
  requireState(user?.id===owner&&user.app_metadata?.role==='admin','Model owner required');
  const admin=async body=>{
    const {data,error}=await db.functions.invoke('admin-models',{body});
    requireState(!error&&data!=null&&!data.error,'Admin request failed at '+body.action+'. Read settings before retrying.');
    return data;
  };
  const key=a.model_key;
  const read=async()=>{
    const {models,assignments,route_options}=await admin({action:'overview'});
    const options=k=>route_options.filter(o=>o.route_key===k).sort((x,y)=>x.model_key.localeCompare(y.model_key));
    const model=models.find(m=>m.model_key===key);
    const route=assignments.find(r=>r.route_key===a.route_key);
    const choices=options(a.route_key);
    return {models,assignments,options,model,route,choices,option:choices.find(o=>o.model_key===key)};
  };
  const {models,assignments,options,model,route,choices,option}=await read();
  if(name==='list_replicate_models'){
    const {offset=0,limit=25}=a;
    requireState(Number.isInteger(offset)&&Number.isInteger(limit),'Use whole numbers');
    const routes=assignments.filter(r=>(!a.kind||r.kind===a.kind)&&(!a.service||r.service===a.service)&&
      (!a.route_key||a.route_key===r.route_key)&&(!key||r.model_key===key||options(r.route_key).some(o=>o.model_key===key)));
    const catalog=models.filter(m=>m.provider==='replicate'&&(!key||key===m.model_key)&&(!a.kind||m.kind===a.kind)&&
      (!(a.service||a.route_key)||routes.some(r=>r.model_key===m.model_key||options(r.route_key).some(o=>o.model_key===m.model_key))));
    return {model_count:catalog.length,route_count:routes.length,offset,
      models:catalog.slice(offset,offset+limit).map(({model_key,kind,name,enabled,revision})=>({model_key,kind,name,enabled,revision})),
      routes:routes.slice(offset,offset+limit).map(({route_key,service,label,kind,model_key,enabled,revision})=>
        ({route_key,service,label,kind,model_key,enabled,revision,options_hash:hash(options(route_key))})),
      options:a.route_key?choices.map(({model_key,enabled,recommended,display_order,input_mapping,defaults})=>
        ({model_key,enabled,recommended,display_order,input_mapping,defaults})):undefined};
  }
  requireState(key!==blocked&&(!model||model.provider==='replicate'),'Unsupported model');
  const preview=async()=>{
    const info=await admin({action:'import_model',model_key:key});
    requireState(info.model_key===key,'Replicate model mismatch');
    inputs(info);
    return info;
  };
  if(name==='inspect_replicate_model'){
    const draft=a.preview_import?await preview():null;
    return {saved:modelView(model),inputs:model?inputs(model):undefined,
      preview:draft?{...modelView(draft),inputs:inputs(draft),import_hash:hash(draft)}:undefined};
  }
  requireState(a.confirmed===true&&Number.isInteger(a.expected_revision),'Explicit confirmation and revision required');
  if(name==='save_replicate_model'){
    requireState((model?.revision??0)===a.expected_revision);
    requireState(a.price||a.enabled!==undefined||a.import_hash,'No model changes requested');
    requireState(model?(!a.kind||a.kind===model.kind):(a.kind&&a.import_hash&&a.price),'New models require preview, kind and verified pricing. Existing kinds cannot change.');
    let next={...model};
    if(a.import_hash){
      const info=await preview();
      requireState(hash(info)===a.import_hash&&a.price,'Refresh the preview and supply verified pricing');
      next={...next,model_key:key,provider:'replicate',kind:model?.kind||a.kind,name:info.name,
        description:info.description,schema:info.schema,version_id:info.version_id,capabilities:{...model?.capabilities,...info.capabilities}};
    }
    next.enabled=a.enabled??model?.enabled??false;
    next.revision=a.expected_revision;
    if(a.price) next=priced(next,a.price);
    if(next.enabled) inputs(next);
    if(!next.enabled&&model?.enabled) requireState(!assignments.some(r=>r.enabled&&
      (r.model_key===key||options(r.route_key).some(o=>o.enabled&&o.model_key===key))),'Reassign active routes and disable options first');
    await admin({action:'save_model',model:next});
    const saved=(await read()).model;
    requireState(saved?.revision===a.expected_revision+1&&saved.enabled===next.enabled&&saved.kind===next.kind&&
      (saved.version_id??null)===(next.version_id??null)&&saved.billing_type===next.billing_type&&Number(saved.unit_price_usd)===Number(next.unit_price_usd));
    if(a.price) verifyPricing(saved,next);
    return modelView(saved);
  }
  requireState(route&&route.revision===a.expected_revision&&hash(choices)===a.expected_options_hash&&model?.revision===a.expected_model_revision);
  requireState(model.enabled&&model.kind===route.kind&&model.billing_type&&model.unit_price_usd!=null&&model.cost_source_url,'Active compatible priced model required');
  if(name==='set_replicate_option'){
    requireState(a.enabled||(option&&route.model_key!==key),'Cannot disable the default or a missing option');
    const value={route_key:a.route_key,model_key:key,enabled:a.enabled,recommended:a.enabled&&(a.recommended??option?.recommended??false),
      display_order:a.display_order??option?.display_order??0,
      defaults:a.defaults??option?.defaults??route.defaults??{},input_mapping:a.input_mapping??option?.input_mapping??route.input_mapping??{}};
    const {fields}=inputs(model);
    requireState(Number.isInteger(value.display_order)&&Object.keys({...value.defaults,...value.input_mapping}).every(k=>Object.hasOwn(fields,k))&&
      Object.values(value.input_mapping).every(v=>typeof v==='string'&&v.length>0),'Invalid order or input mapping');
    for(const [k,v] of Object.entries(value.defaults)){
      const {type,choices,minimum,maximum}=fields[k];
      requireState((!choices||choices.includes(v))&&(!type||(type==='array'?Array.isArray(v):
        type==='integer'?Number.isInteger(v):typeof v===type))&&
        (minimum==null||v>=minimum)&&(maximum==null||v<=maximum),'Invalid default for '+k);
    }
    await admin({action:'save_route_option',option:value});
    const after=await read();
    requireState(after.option&&Object.entries(value).every(([k,v])=>equal(after.option[k],v)));
    return {...value,options_hash:hash(after.choices)};
  }
  requireState(name==='assign_replicate_model'&&route.enabled&&option?.enabled,'Enable this route and model option first');
  const assignment={route_key:a.route_key,revision:route.revision,enabled:true,model_key:key,
    input_mapping:option.input_mapping||{},defaults:option.defaults||{}};
  await admin({action:'save_assignment',assignment});
  const saved=(await read()).route;
  requireState(saved?.revision===route.revision+1&&saved.model_key===key&&saved.enabled&&
    equal(saved.defaults,assignment.defaults)&&equal(saved.input_mapping,assignment.input_mapping));
  return {route_key:saved.route_key,model_key:key,revision:saved.revision,enabled:saved.enabled};
}
