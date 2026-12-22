import {planSetInputs} from './setReferenceLimit.js';

export const surfaces=['walls','floor','woodwork','ceiling','doors','windows'];
const names={walls:'wall finish',floor:'flooring',woodwork:'wainscoting, mouldings and baseboards',ceiling:'ceiling',doors:'door finishes',windows:'window finishes'};

// Read older combined finishes without rewriting a project just by opening it.
export function splitOpenings(config={},items=[]){
  const result={...config};
  for(const [scope,values] of Object.entries(config)){
    const legacy=values?.openings;
    if(!legacy)continue;
    const name=legacy.id?items.find(item=>item.id===legacy.id)?.name:'';
    const text=String(name||legacy.description||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const door=/\b(portes?|doors?)\b/.test(text);
    const window=/\b(fenetres?|windows?)\b/.test(text);
    const next={...values};
    delete next.openings;
    // A generic shared finish still applies to both until edited independently.
    if(door||!window)next.doors??={...legacy};
    if(window||!door)next.windows??={...legacy};
    result[scope]=next;
  }
  return result;
}

export function editMaterial(config,view,surface,value){
  const next={...config,[view]:{...config[view]}};
  if(value===undefined)delete next[view][surface];
  else next[view][surface]=value;
  if(!Object.keys(next[view]).length)delete next[view];
  return next;
}

// An explicit empty override leaves the surface unspecified on just that wall.
export function resolveMaterials(config,view,items){
  const scope={...config?.shared,...config?.[view]};
  return surfaces.flatMap(surface=>{
    const value=scope[surface];
    if(!value)return [];
    const ref=value.id?items.find(item=>item.id===value.id):null;
    const url=value.id?ref?.image_url:value.url;
    const description=value.description?.trim();
    if(!description&&!url)return [];
    return [{surface:names[surface],description,url,profile:ref?.profile?.type==='texture'?ref.profile:undefined}];
  });
}

export function materialPlan(urls,materials){
  return planSetInputs([...urls,...materials.map(m=>m.url)]);
}

export function materialPrompt(materials,locations){
  if(!materials.length)return '';
  const values=materials.map(({surface,description,profile,url})=>({
    surface,description,profile,sampleInput:url?locations.get(url):undefined
  }));
  return '\nSET MATERIALS: These finishes take precedence over conflicting generic material cues on visible surfaces only. Sample images define material, colour, grain, direction and pattern scale. Never copy surrounding objects or introduce new openings. Preserve geometry and lighting for the requested time of day. For local edits preserve everything outside the requested area. '+JSON.stringify(values);
}

// A superseded shared swatch must not re-enter through the automatic inventory.
// Explicit object placements remain under the user's control.
export function materialInventory(sheet,config,view){
  const overrides=config?.[view];
  if(!overrides||!sheet?.extracted_elements)return sheet;
  const replaced=new Set(surfaces.filter(key=>overrides[key]!==undefined)
    .map(key=>config.shared?.[key]?.id).filter(Boolean));
  for(const value of Object.values({...config.shared,...overrides}))replaced.delete(value?.id);
  if(!replaced.size)return sheet;
  return {...sheet,extracted_elements:sheet.extracted_elements.filter(item=>!replaced.has(item.id)||item.profile?.type!=='texture')};
}
