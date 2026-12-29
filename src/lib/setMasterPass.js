import {updateWall} from './setWalls.js';
import {passDelivery} from './setPassDelivery.js';
export {deliverPass as runPass} from './setPassDelivery.js';
import {validBox} from './setInventory.js';

export function passInput(group,zones,instructions,ratio,extra='',delivery=passDelivery(zones)){
  const targets=zones.map(zone=>({
    sample:delivery.positions.get(zone.number),direction:group.directions?.[zone.rows[0].id],
    instances:zone.entries.map(({row,boxes})=>({
      name:row.name,boxes,anchor:row.anchor||row.placement,orientation:row.orientation,
      surface:row.profile?.type==='texture'?row.profile:undefined
    }))
  }));
  if(!targets.length||targets.flatMap(t=>t.instances).length!==group.ids.length||
    targets.some(t=>!t.instances.length||t.instances.some(i=>!i.boxes.length||!i.boxes.every(validBox))))
    throw Error('Incomplete zones');
  return {resolution:'2K',aspect_ratio:ratio,prompt:`Edit image 1, the current approved master. Return one clean production still.
Use the supplied unmarked appearance images at the coordinates below. Multiple views in one tile depict the same asset. Never show labels, borders, grids or the guide images.
Lock camera, lens, framing, perspective, architecture, lighting, shadows, reflections, exposure and colour grade. Keep all previously approved edits. Preserve all non-target details, including occluding items within boxes. Do not add, remove or move props.
For each named instance, adopt the appearance of its assigned sample, fitting the existing position, scale and orientation in image 1. Instances of a sample share an appearance. Multiple boxes for one instance delimit parts of it, not extra copies. For a surface sample, cover only that material on the specified surface, with matching seams, scale and direction. Do not paste the swatch.
Placement data [left,top,right,bottom] on a 0–1000 grid: ${JSON.stringify(targets)}
${delivery.instruction}
${instructions}
${extra.trim()}`.trim()};
}

export function masterRatio(w,h){
  const ratios=['16:9','3:2','4:3','1:1','3:4','2:3','9:16','4:5','5:4','21:9'];
  const distance=r=>{const [a,b]=r.split(':');return Math.abs(Math.log(w*b/(h*a)));};
  return ratios.sort((a,b)=>distance(a)-distance(b))[0];
}

// Move only the active master's links. Existing angles, crops, originals and prior passes stay intact.
export function nextMaster(images,sheet,pass){
  const source=images[0],url=pass.url;
  if(!source||pass.base!==source||!url||source===url||
    !sheet||(pass.kind!=='color'&&pass.kind!=='replacement'&&!sheet.reference_groups?.some(g=>g.source===source&&g.id===pass.groupId)))return null;
  const follow=row=>row.source_image_url===source?{...row,source_image_url:url}:row;
  const variants={...sheet.view_variants};
  if(variants.Hero?.day===source)variants.Hero={...variants.Hero,day:url};
  return {
    images:[url,...images.slice(1)],
    sheet:{...sheet,updated_at:pass.at,
      views:(sheet.views||[]).map((view,i)=>i===0&&view.url===source?{...view,url}:view),
      view_variants:variants,
      extracted_elements:(sheet.extracted_elements||[]).map(follow),
      pending_elements:(sheet.pending_elements||[]).map(follow),
      reference_groups:(sheet.reference_groups||[]).map(g=>g.source===source?{...g,source:url}:g),
      master_passes:[...(sheet.master_passes||[]),pass]
    }
  };
}

export function passChain(history,current){
  const result=[];
  for(let i=history.length-1;i>=0;i--){
    if(history[i].url!==current)continue;
    result.unshift(history[i]);
    current=history[i].base;
  }
  return result;
}

// A manual correction targets the selected view, even when earlier slots are empty.
export function replaceSetView(images,sheet,{label,index,time,before,after},name){
  const slots={Hero:0,Reverse:2,Left:3,Right:4};
  if(!Object.hasOwn(slots,label)||slots[label]!==index||!['day','night'].includes(time))return null;
  const variants=sheet.view_variants||{};
  const current=time==='night'?variants[label]?.night:images[index];
  if(!images[0]||(current||null)!==before||!after||after===before)return null;
  const view_variants=updateWall(variants,label,time,after,before);
  if(index===0&&time==='day'){
    return nextMaster(images,{...sheet,view_variants},{
      kind:'replacement',base:before,url:after,raw:after,name,at:new Date().toISOString()
    });
  }
  const next=images.slice();
  if(time==='day')next[index]=after;
  return {images:next,sheet:{...sheet,view_variants}};
}
