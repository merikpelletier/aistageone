import {newPlate,withProduction} from './scenoramaProduction.js';
import {planFaces} from './scenoramaFaceZones.js';
import {assignLineShot} from './scenoramaLineShots.js';
import {saveMontage} from './scenoramaMontageModel.js';

// The reference is exactly the 16:9 area outlined in ScenoramaFrame.
// Keep the original pixel density, including wide and off-centre crops.
export function drawGuide(image,b,canvas){
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
  canvas.width=Math.max(1,Math.round(w*b.w));
  canvas.height=Math.max(1,Math.round(h*b.h));
  canvas.getContext('2d').drawImage(image,w*b.x,h*b.y,w*b.w,h*b.h,0,0,canvas.width,canvas.height);
  return canvas;
}

export function hdInput(input,source){
  const fields=input.fields;
  const references=[{url:'selection',labels:['16:9']},{url:source.image_url,labels:['Continuity']}];
  for(const ref of input.references.slice(2)){
    if(!references.some(r=>r.url===ref.url))references.push(ref);
  }
  const prompt=[
    'Recreate reference 1 as one high-resolution photorealistic 16:9 film still. It is the exact approved frame. Reconstruct fine natural detail, matching perspective, crop, subject sizes, facial expressions, eyelines, pose, wardrobe, lighting and period.',
    'Keep the visible people and objects only. Preserve cropped subjects and occlusions. Do not widen the shot or add text, props, borders or people.',
    'Reference 2 shows continuity outside the frame. Do not copy its framing. Later references guide visible identities and set details only.',
    ...references.slice(2).map((r,i)=>'Reference '+(i+3)+': '+r.labels.join(' / ')),
    fields.expression && 'Facial direction: '+fields.expression,
    fields.action_text && 'Direction: '+fields.action_text,
  ].filter(Boolean).join('\n');
  return {fields:{...fields,aspect_ratio:'16:9',framed_from:source.id},references,prompt};
}

function mapFace(box,b){
  const x=Math.max(box.x,b.x),y=Math.max(box.y,b.y);
  const w=Math.min(box.x+box.w,b.x+b.w)-x,h=Math.min(box.y+box.h,b.y+b.h)-y;
  if(w<=0 || h<=0) return null;
  return {x:(x-b.x)/b.w,y:(y-b.y)/b.h,w:w/b.w,h:h/b.h};
}

// Stage the plate and its cut in one project revision. No save on generation or discard.
export function acceptHD({project,scene,segment,edits,draft,view}){
  const lib=project.production_settings.scenorama;
  const source=draft.source;
  if(view.framed_from!==source.id || !view.image_url || view.image_url===source.image_url ||
    ![...lib.masters,...lib.plates].some(s=>s.id===source.id && s.image_url===source.image_url) ||
    !scene.master_ids.includes(view.master_id)) throw Error('Stale shot');
  const roles=planFaces(source,project.characters).map(({id,box,hidden})=>{
    const next=!hidden && mapFace(box,view.crop);
    return next ? {id,box:next} : {id,hidden:true};
  });
  const expression=source.expression_edit;
  const box=expression?.box && mapFace(expression.box,view.crop);
  const plate=newPlate(view.master_id,{
    ...view,title:draft.text?.slice(0,75) || view.title,framed_point:{...draft.point},
    character_ids:view.character_ids.length?view.character_ids:(source.character_ids||[]),
    references:{...source.references,...view.references},
    ...(source.set_view && {set_view:source.set_view}),
    ...(roles.length && {face_zones:{source:view.image_url,scope:'character',roles}}),
    ...(box && {expression_edit:{...expression,box}})
  });
  return stagePlate({project,scene,segment,edits,draft,plate});
}

export function acceptComposition({project,scene,segment,edits,draft,view}){
  const {actorShotId,actorUrl,placement}=view.composition;
  const actor=project.characters.find(c=>c.id===view.character_ids[0]);
  const shot=actor?.actor_shots?.find(s=>s.id===actorShotId && s.image_url===actorUrl && s.transparent_background);
  if(!shot || !view.image_url || !view.set_view?.url || !placement?.actor || !placement.background ||
    !scene.master_ids.includes(view.master_id)) throw Error('Stale composition');
  // The scene association supports existing plate tools. Neither layer uses MASTER pixels.
  const plate=newPlate(view.master_id,{
    ...view,source:'composition',aspect_ratio:'16:9',shot:shot.shot==='full'?'wide':shot.shot,
    references:{[actor.id]:shot.reference_image_urls||[]},
    expression:shot.expression||'',action_text:shot.action||''
  });
  return stagePlate({project,scene,segment,edits,plate,draft:{...draft,shot:plate.shot,
    direction:{ids:[actor.id],text:shot.expression||''}}});
}

function stagePlate({project,scene,segment,edits,draft,plate}){
  const lib=project.production_settings.scenorama;
  const linked={...scene,plate_ids:[...scene.plate_ids,plate.id]};
  const staged=withProduction(project,{...lib,plates:[...lib.plates,plate],
    scenes:lib.scenes.map(s=>s.id===scene.id?linked:s)});
  const {line,first,last}=draft;
  const prior=edits.find(e=>draft.editId ? e.id===draft.editId :
    e.timing.line_id===line.id && e.timing.from===first/line.text.trim().split(/\s+/).length &&
    e.timing.to===last/line.text.trim().split(/\s+/).length);
  if(draft.editId && !prior)throw Error('Missing shot');
  const selection=prior?{next:edits,id:prior.id}:assignLineShot({
    edits,segment,line,scene:{...linked,segment_ids:[segment.id]},source:plate,first,last
  });
  const point={x:50,y:50,zoom:1};
  const updated=selection.next.map(e=>e.id!==selection.id?e:{...e,scene_id:scene.id,source_id:plate.id,
    shot_type:draft.shot||plate.shot,expression_direction:draft.direction||{ids:plate.character_ids,text:''},
    movement:'static',camera:{start:point,end:{...point}}});
  return {next:saveMontage(staged,scene.chapter_id,segment.id,updated),updated,id:selection.id,plate};
}
