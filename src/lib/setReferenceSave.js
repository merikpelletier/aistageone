// A saved project may contain only variants and zone shots, without a version.
export function updatedSheet(previous,entries,pending) {
  return {...previous,version:previous?.version??1,extracted_elements:entries,
    pending_elements:pending,updated_at:new Date().toISOString()};
}

// Postgres JSONB may reorder object keys. Compare the serialized fields, including boards.
function stable(value) {
  if(Array.isArray(value))return value.map(stable);
  if(value && typeof value==='object')
    return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])]));
  return value;
}

export function confirmedReferences(expected,returned) {
  return !!returned && ['extracted_elements','pending_elements'].every(key=>
    Array.isArray(returned[key]) &&
    JSON.stringify(stable(expected[key]))===JSON.stringify(stable(returned[key])));
}

const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));

export function confirmedViewHistory(expected,returned){
  return !!returned && ['view_variants','master_passes','reference_groups'].every(key=>same(expected[key],returned[key]));
}

export function confirmedGeometry(config,sheet){
  return same(config,sheet?.geometry);
}

export function confirmedMaterials(config,sheet){
  return same(config,sheet?.materials);
}

export function confirmedConstruction(variants,sheet){
  return ['Left','Right','Reverse'].every(label=>same(variants[label]?.construction,sheet?.view_variants?.[label]?.construction));
}

export function confirmedGroups(groups,sheet){
  return Array.isArray(sheet?.reference_groups)&&same(groups,sheet.reference_groups);
}

// The connector may edit a card while the editor is open. Reconcile by ID,
// including changes typed locally while the read was in flight.
export function refreshSetReferences(previous,remote,draft,pending,dirty) {
  for(const key of ['name','description','tags','images','composition_elements']){
    if(!same(previous?.[key],remote?.[key]))return null;
  }
  const before=previous?.reference_sheet||{}, after=remote?.reference_sheet||{};
  for(const key of ['zone_shots','view_variants','reference_groups','master_passes','materials','geometry']){
    if(!same(before[key],after[key]))return null;
  }
  function merge(key,local){
    const old=before[key]||[], fresh=after[key]||[];
    if(!dirty||same(old,local))return fresh;
    if(same(old,fresh))return local;
    const byId=new Map(old.map(row=>[row.id,row]));
    const incoming=new Map(fresh.map(row=>[row.id,row]));
    const current=new Map(local.map(row=>[row.id,row]));
    if([byId,incoming,current].some(map=>map.has(undefined)))return null;
    const result=[];
    for(const row of local){
      const base=byId.get(row.id), next=incoming.get(row.id);
      if(!base){
        if(next&&!same(next,row))return null;
        result.push(row);
      }else if(!next){
        if(!same(base,row))return null;
      }else{
        const merged={...next};
        for(const field of new Set([...Object.keys(base),...Object.keys(row)])){
          if(same(base[field],row[field]))continue;
          if(!same(base[field],next[field])&&!same(row[field],next[field]))return null;
          if(Object.hasOwn(row,field))merged[field]=row[field];
          else delete merged[field];
        }
        result.push(merged);
      }
    }
    for(const row of fresh){
      if(current.has(row.id))continue;
      if(!byId.has(row.id))result.push(row);
      else if(!same(row,byId.get(row.id)))return null;
    }
    return result;
  }
  const saved=merge('extracted_elements',draft),waiting=merge('pending_elements',pending);
  if(!saved||!waiting)return null;
  const ids=new Set(saved.map(x=>x.id));
  if(waiting.some(x=>ids.has(x.id)))return null;
  return {saved,waiting};
}
