import {resolveMix} from './scenoramaMix.js';
import { assertLinks, orderedLines, performanceTrack } from './scenoramaSync.js';
import { framing, layers, pose } from './scenoramaMontageModel.js';

// The public payload contains only pixels, timing and camera, never prompts or references.
export function directionFor(project, segment) {
  const lib = project.production_settings?.scenorama;
  const edits = lib?.edits?.filter(e => e.segment_id === segment.id);
  if (!edits?.length) return null;
  const urls = new Map([...lib.masters,...lib.plates].map(m => [m.id,m.image_url]));
  try { assertLinks(edits,segment); } catch { return { complete:false, clips:[], duration:0 }; }
  const track = performanceTrack(edits,segment);
  const clips = track.clips.map(({edit:e,start,end,duration}) => ({
    start,end,duration,url:urls.get(e.source_id),
    edit:{ transition:e.transition, fade:e.fade, fade_out:e.fade_out, timing:{to:e.timing.to},
      camera:{start:framing(e.camera.start),end:framing(e.camera.end,framing(e.camera.start))} }
  }));
  const linked = edits.some(e=>e.timing.line_id);
  const covered = orderedLines(segment).every(line=>{
    let edge=0;
    for (const {timing:t} of edits) if(t.line_id===line.id) {
      if(t.from!==edge) return false;
      edge=t.to;
    }
    return edge===1;
  });
  const complete = clips.every(c=>c.url && c.duration>0) && (linked ? covered :
    clips.at(-1).end + .001 >= (track.cues.at(-1)?.end ?? 0));
  const act=lib.soundtrack?.length && project.chapters.find(a=>a.segments.some(s=>s.id===segment.id));
  const mix=resolveMix(lib,act,segment.id,track);
  return {complete,clips,duration:track.duration,...(mix?{mix}:{})};
}

export function publishedDirection(project,segment) {
  const direction = directionFor(project,segment);
  if (!direction) return null;
  if (!direction.complete || segment.audio_stale || !segment.narration_url) return null;
  const {clips,duration}=direction;
  return {clips,duration,...(direction.mix?{mix:direction.mix}:{})};
}

export function readyForOutput(project,segment) {
  if(segment.status!=='approved'||!segment.narration_url||segment.audio_stale) return false;
  const direction=directionFor(project,segment);
  if (direction) return direction.complete;
  const act=project.chapters.find(a=>a.segments.some(s=>s.id===segment.id));
  return !hasDirectedShots(project,act) && Boolean(segment.image_url);
}

export function visibleShots(track,time) {
  const last=track.clips.at(-1);
  if(!last) return [];
  const fade=last.edit.fade_out ? Math.max(0,Math.min(1,(last.end-time)/Math.min(last.duration,last.edit.fade??.5))) : 1;
  return layers(track.clips,time).filter(l=>l.alpha>0).map(({clip,alpha,progress})=>({
    url:clip.url,alpha:alpha*fade,...pose(clip.edit,progress)
  }));
}

export function drawDirection(ctx,track,images,time) {
  const {width,height}=ctx.canvas;
  ctx.fillStyle='#000';
  ctx.fillRect(0,0,width,height);
  for (const shot of visibleShots(track,time)) {
    const img=images.get(shot.url);
    const scale=Math.max(width/img.width,height/img.height)*shot.zoom;
    const w=img.width*scale,h=img.height*scale;
    ctx.save();
    ctx.globalAlpha=shot.alpha;
    ctx.drawImage(img,(width-w)*shot.x/100,(height-h)*shot.y/100,w,h);
    ctx.restore();
  }
}

// Assign only an explicit author selection. Never replace existing takes or text.
export function writtenLines(text,characters) {
  const cast = new Map(characters.map(c=>[c.name.trim().toUpperCase(),c.id]));
  const lines=[];
  let speaker;
  for(const raw of text.split(/\r?\n/)){
    const value=raw.trim();
    if(!value){speaker=undefined;continue;}
    const cue=value.replace(/:$/,'').trim().toUpperCase();
    if(cue==='NARRATION'){speaker=undefined;continue;}
    if(cast.has(cue)){speaker=cast.get(cue);continue;}
    if(/^(?:#{1,6}\s*|(?:INT|EXT)\.|SC[ÈE]NE\s+\d|ACTE\s+\d|\()/.test(value))continue;
    lines.push({id:crypto.randomUUID(),order:lines.length+1,text:value,
      type:speaker?'dialogue':'narration',...(speaker?{speaker_id:speaker}:{})});
  }
  return lines;
}

export function hasDirectedShots(project,act){
  return !!act && !!project.production_settings?.scenorama?.edits?.some(e=>act.segments.some(s=>s.id===e.segment_id));
}
