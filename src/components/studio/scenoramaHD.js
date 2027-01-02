import {newPlate,withProduction} from './scenoramaProduction.js';
import {planFaces} from './scenoramaFaceZones.js';
import {assignLineShot} from './scenoramaLineShots.js';
import {saveMontage} from './scenoramaMontageModel.js';

// The reference is exactly the 16:9 area outlined in ScenoramaFrame.
// Reduce fine detail only in the transmitted guide, never in the source or saved crop.
export function drawGuide(image,b,canvas){
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
  canvas.width=Math.max(1,Math.round(w*b.w));
  canvas.height=Math.max(1,Math.round(h*b.h));
  const ctx=canvas.getContext('2d');
  const gw=Math.min(80,canvas.width), gh=Math.min(45,canvas.height);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,w*b.x,h*b.y,w*b.w,h*b.h,0,0,gw,gh);
  ctx.drawImage(canvas,0,0,gw,gh,0,0,canvas.width,canvas.height);
  return canvas;
}

export function hdInput(input,source){
  const {fields}=input;
  const selected=fields.character_ids||[];
  const zones=planFaces(source,selected.map(id=>({id})));
  const outside=new Set(zones.filter(r=>r.hidden || !mapFace(r.box,fields.crop)).map(r=>r.id));
  const ids=selected.filter(id=>!outside.has(id));
  const byId={...fields.references};
  for(const id of outside) delete byId[id];
  const urls=keys=>new Set(keys.flatMap(id=>fields.references?.[id]||[]));
  const sets=urls(fields.location_ids||[]), actors=urls(ids);
  const references=[], instructions=[];
  function add(ref,role){
    if(references.some(r=>r.url===ref.url)) return;
    references.push(ref);
    instructions.push('Reference '+references.length+' — '+role);
  }
  // Only sheet and location URLs are eligible. A variant may append the original master.
  const extras=input.references.slice(2).filter(r=>r.url!==source.image_url && r.url!=='selection');
  for(const ref of extras) if(actors.has(ref.url)) add(ref,'Original character sheet for '+ref.labels.join(' / '));
  for(const ref of extras) if(sets.has(ref.url)) add(ref,'Original set for '+ref.labels.join(' / '));
  add({url:'selection',labels:['16:9']},'Composition guide only. Follow its framing, perspective, blocking, pose and gaze.');
  const prompt=[
    'Create a new photorealistic 16:9 film still from the original references.',
    actors.size && 'Rebuild each person entirely from their own sheet, including face, hair and costume.',
    'Follow the layout and lighting of the last image without copying its pixels or softness. No extra people, text or borders.',
    ...instructions,
    fields.expression && 'Facial direction: '+fields.expression,
    fields.action_text && 'Direction: '+fields.action_text,
  ].filter(Boolean).join('\n');
  return {fields:{...fields,character_ids:ids,references:byId,aspect_ratio:'16:9',framed_from:source.id},references,prompt};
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
  const ids=view.character_ids.length ? view.character_ids :
    (source.character_ids||[]).filter(id=>!roles.some(role=>role.id===id && role.hidden));
  const inherited={...source.references};
  for(const id of source.character_ids||[]) if(!ids.includes(id)) delete inherited[id];
  const plate=newPlate(view.master_id,{
    ...view,title:draft.text?.slice(0,75) || view.title,framed_point:{...draft.point},
    character_ids:ids,
    references:{...inherited,...view.references},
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
