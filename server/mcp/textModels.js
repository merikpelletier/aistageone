// Use the same owner-authenticated function as Admin. No service-role client.
const route = 'invoke-llm|aistage/text-service';
const owner = 'fd3ceec1-0d99-4d7e-9793-284e342efe90';
const mini = 'openai/gpt-4.1-mini';
const page = 'https://replicate.com/' + mini;

export function miniPricing(html) {
  for (const match of html.matchAll(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(match[1]); } catch { continue; }
    const { model, version, billingConfig } = data || {};
    if ((model?.owner?.username || model?.owner) !== 'openai' || model?.name !== 'gpt-4.1-mini') continue;
    if (version?._extras?.disabled_for_predictions) throw Error('Model unavailable on Replicate');
    const tiers = billingConfig?.current_tiers;
    if (tiers?.length !== 1 || tiers[0].criteria?.length) continue;
    const price = direction => {
      const item = tiers[0].prices?.find(p => p.metric === 'token_' + direction + '_count');
      if (item?.title !== 'per million ' + direction + ' tokens' || !/^\$\d+(\.\d+)?$/.test(item.price)) throw Error('Unverified price');
      return Number(item.price.slice(1));
    };
    const input = price('input'), output = price('output');
    if (input !== 0.40 || output !== 1.60) throw Error('Replicate rates changed. Review pricing in Admin.');
    return {billing_type:'tokens',unit_price_usd:input,output_unit_price_usd:output,cost_source_url:page};
  }
  throw Error('Unable to verify Replicate pricing. No model selected.');
}

function compatible(model) {
  const fields = model?.schema?.components?.schemas?.Input?.properties;
  return model?.kind === 'text' && model.enabled && model.provider === 'replicate' &&
    fields?.prompt && fields?.system_prompt && fields?.image_input &&
    model.unit_price_usd != null && model.billing_type && model.cost_source_url;
}

export async function textModels({db,user}, change) {
  if (user?.id !== owner || user.app_metadata?.role !== 'admin') throw Error('Model owner required');
  const admin = async body => {
    const {data,error} = await db.functions.invoke('admin-models',{body});
    if (error || !data || data.error) throw Error('Admin model request failed at ' + body.action + '. Read settings before retrying.');
    return data;
  };
  const read = async () => {
    const {assignments,models,route_options} = await admin({action:'overview'});
    const current = assignments.find(a => a.route_key === route && a.service === 'invoke-llm' && a.kind === 'text');
    if (!current) throw Error('Text and vision assignment unavailable');
    const choices = route_options.filter(o => o.route_key === route && o.enabled);
    const settings = {
      service:'invoke-llm', model_key:current.model_key, revision:current.revision, enabled:current.enabled,
      choices:models.filter(m => compatible(m) && (m.model_key === mini || choices.some(o => o.model_key === m.model_key)))
        .map(m => m.model_key),
      can_import_mini:!models.some(m => m.model_key === mini),
    };
    return {current,models,choices,settings};
  };
  const {current,models,choices,settings} = await read();
  if (!change) return settings;
  const {model_key:key,expected_revision,expected_model,confirmed} = change;
  if (confirmed !== true || current.enabled !== true || current.revision !== expected_revision || current.model_key !== expected_model)
    throw Error('Confirmation or current revision missing. Read settings again.');
  if (current.model_key === key) return settings;
  const option = choices.find(o => o.model_key === key);
  const existing = models.find(m => m.model_key === key);
  if (key === mini && !existing) {
    const info = await admin({action:'import_model',model_key:mini});
    const model = {...info,provider:'replicate',enabled:true,kind:'text',revision:0};
    const response = await fetch(page,{signal:AbortSignal.timeout(12000),redirect:'error'});
    if (!response.ok) throw Error('Replicate model page unavailable');
    Object.assign(model,miniPricing(await response.text()));
    model.capabilities = {...info.capabilities,pricing:{mode:'fixed',quantity:1000000}};
    if (model.model_key !== mini || !compatible(model)) throw Error('Incompatible Replicate schema');
    await admin({action:'save_model',model});
    const check = await read();
    if (!check.settings.choices.includes(key) || check.current.revision !== expected_revision)
      throw Error('Import or revision check failed. Read settings before retrying.');
  } else if (!settings.choices.includes(key)) {
    throw Error('Select an enabled text and vision model from Admin');
  }
  // The existing RPC checks the revision under lock and writes the audit log.
  await admin({action:'save_assignment',assignment:{
    route_key:route, revision:expected_revision, enabled:true, model_key:key,
    input_mapping:option?.input_mapping || {}, defaults:option?.defaults || {},
  }});
  const after = (await read()).settings;
  if (after.model_key !== key || !after.enabled || after.revision !== expected_revision + 1)
    throw Error('Assignment could not be verified. Read settings before retrying.');
  return after;
}
