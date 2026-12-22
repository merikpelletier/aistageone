import {validBox} from './setInventory.js';

export function passInput(group,zones,instructions,ratio,extra=''){
  const targets=zones.map(zone=>({
    zone:zone.number,reference:zone.code,
    instances:zone.entries.map(({row,boxes})=>({
      name:row.name,boxes,anchor:row.anchor||row.placement,orientation:row.orientation,
      surface:row.profile?.type==='texture'?row.profile:undefined
    }))
  }));
  if(!targets.length||targets.flatMap(t=>t.instances).length!==group.ids.length||
    targets.some(t=>!t.instances.length||t.instances.some(i=>!i.boxes.length||!i.boxes.every(validBox))))
    throw Error('Incomplete zones');
  return {resolution:'2K',aspect_ratio:ratio,prompt:`Edit image 1, the current approved master. Return one clean production still.
Image 2 is its placement diagram. Numbers mark target regions. Image 3 is the appearance board. Letters identify assets. Multiple views in one tile depict the same asset. Never show labels, borders, grids or the guide images.
Lock camera, lens, framing, perspective, architecture, lighting, shadows, reflections, exposure and colour grade. Keep all previously approved edits. Preserve all non-target details, including occluding items within boxes. Do not add, remove or move props.
For each named instance, adopt the appearance of its assigned letter, fitting the existing position, scale and orientation in image 1. Repeated numbers share an appearance. Multiple boxes for one instance delimit parts of it, not extra copies. For a surface sample, cover only that material on the specified surface, with matching seams, scale and direction. Do not paste the swatch.
Placement data [left,top,right,bottom] on a 0–1000 grid: ${JSON.stringify(targets)}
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
    !sheet||(pass.kind!=='color'&&!sheet.reference_groups?.some(g=>g.source===source&&g.id===pass.groupId)))return null;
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

export async function runPass(input,source,guides,core,visual=false){
  if(guides.length!==2&&!(visual&&guides.length===3))throw Error('Upload');
  const uploaded=await Promise.all(guides.map(async(blob,i)=>{
    const file=new File([blob],visual&&i===1?'mockup.png':i?'references.png':'placement.png',{type:'image/png'});
    const res=await core.UploadFile({file,saveToVault:false});
    if(!res?.file_url||res.error)throw Error('Upload');
    return res.file_url;
  }));

  const data=await core.GenerateImage({...input,reference_image_urls:[source,...uploaded]});
  const url=data?.file_url||data?.url;
  if(!url||data?.error||url===source)throw Error(data?.error||'Generation');
  return {url,plan:uploaded[0],board:uploaded[visual?2:1],...(visual?{mockup:uploaded[1]}:{}),prompt:input.prompt,credits:data.credit_cost};
}
