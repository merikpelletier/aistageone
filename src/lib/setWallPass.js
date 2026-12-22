import {updateWall} from './setWalls.js';
import {validBox} from './setInventory.js';

export const wallSlotsByLabel={Left:3,Right:4,Reverse:2};
export const wallStages=['architecture','decor','furniture'];
export const blankWall='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="#40464b"/></svg>'
);

// The same assets may be used on different walls. Never inherit master coordinates.
export function wallRows(items,composition){
  return [...items,...(composition||[]).map(item=>({...item,id:'composition:'+(item.id||item.image_url)}))]
    .filter(item=>item.id&&item.image_url)
    .map(({id,name,image_url,board,profile})=>({id,name:name||id,image_url,board,profile}));
}

export function includeGroup(plan,source){
  const additions=source.ids.filter(id=>!plan.ids.includes(id));
  const next={...plan,ids:[...new Set([...plan.ids,...additions])]};
  for(const field of ['views','splits']){
    next[field]={...plan[field]};
    for(const id of additions)if(source[field]?.[id]!=null)next[field][id]=source[field][id];
  }
  return next;
}

export function wallPassInput(wall,group,zones,ratio,extra){
  const targets=zones.map(z=>({zone:z.number,reference:z.code,instances:z.entries.map(({row,boxes})=>({
    name:row.name,boxes,material:row.profile?.type==='texture'?row.profile:undefined,
    direction:group.directions[row.id]
  }))}));
  const items=targets.flatMap(z=>z.instances);
  if(!wallSlotsByLabel[wall.label]||!items.length||items.length!==group.ids.length||
    items.some(i=>!i.boxes.length||!i.boxes.every(validBox)))throw Error('Incomplete zones');
  const direction=wall.label==='Reverse'?'opposite wall behind the original camera, facing 180 degrees away from the original view':
    wall.label.toLowerCase()+' wall viewed perpendicular to it, 90 degrees from the original view';
  const task=wall.fresh?
    'Create a straight-on, level elevation of the '+direction+'. Image 1 is ONLY a scale, materials, lighting and palette reference. Keep matching floor, wainscoting, trim and ceiling. Never copy its layout, decor or fixtures from adjacent walls. Build only the requested stage. Image 2 is a blank placement diagram, ignore its background colour.':
    'Edit image 1, the approved wall. Lock viewpoint, exposure and existing details outside the targets. Keep all previous work including foreground occlusions. Image 2 marks the target areas on that wall.';
  return {resolution:'2K',aspect_ratio:wall.fresh?'16:9':ratio,prompt:[
    task,'Stage: '+wall.stage+'. Wall description: '+wall.description,
    'Image 3 is the appearance board. Match each numbered zone to its letter exactly. Place one instance per listed item at its indicated size and position. Multiple boxes on one item mark parts, never duplicates. Multiple views depict a single asset. Apply materials to the indicated surface only. No other props, no labels, grids, guide lines, people or added text. Return a single photorealistic production still.',
    'Coordinates [left,top,right,bottom] in 0–1000: '+JSON.stringify(targets),group.notes,extra.trim()
  ].join('\n')};
}

export function wallSource(variant,current){
  const base=variant?.construction?.base;
  if(!base)return variant?.passes?.length?current:null;
  if(base==='blank')return null;
  if(base==='current')return current;
  return variant.passes?.find(pass=>pass.url===base)?.url||null;
}

export function approveWall(images,variants,wall,pass){
  const index=wallSlotsByLabel[wall.label];
  const current=images[index]||null;
  const source=wallSource(variants[wall.label],current);
  if(!index||!wallStages.includes(wall.stage)||current!==wall.current||
    wall.fresh!==!source||pass.base!==(source||images[0])||!pass.url||pass.url===images[0]||pass.url===current)return null;
  const next=updateWall(variants,wall.label,'day',pass.url,current);
  const entry=next[wall.label];
  entry.passes=[...(entry.passes||[]),{...pass,stage:wall.stage,fresh:wall.fresh,previous:current}];
  entry.construction={...entry.construction,base:'current'};
  const updated=images.slice();
  while(updated.length<=index)updated.push(null);
  updated[index]=pass.url;
  return {images:updated,variants:next,index};
}
