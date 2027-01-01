import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from '@napi-rs/canvas';
import {drawComposition,moveLayer,defaultPlacement,placementRect,frameWidth,frameHeight} from '../src/components/studio/scenoramaComposition.js';
import {acceptComposition} from '../src/components/studio/scenoramaHD.js';
import {directionFor} from '../src/components/studio/scenoramaPlayback.js';

test('Actor alpha, independent set pan, zoom and 16:9 export match preview',()=>{
  const background=createCanvas(400,100),actor=createCanvas(100,100),canvas=createCanvas(frameWidth,frameHeight);
  const ctx=background.getContext('2d'),face=actor.getContext('2d');
  ctx.fillStyle='red';ctx.fillRect(0,0,200,100);
  ctx.fillStyle='blue';ctx.fillRect(200,0,200,100);
  face.fillStyle='white';face.fillRect(40,40,20,20);
  const pixel=(x,y)=>[...canvas.getContext('2d').getImageData(x,y,1,1).data];
  drawComposition(canvas,{background,actor},defaultPlacement);
  assert.deepEqual(pixel(1024,576),[255,255,255,255]);
  assert.deepEqual(pixel(850,576),[255,0,0,255]);
  assert.deepEqual(pixel(1200,576),[0,0,255,255]);
  const moved=moveLayer(actor,'actor',defaultPlacement.actor,.25,0);
  drawComposition(canvas,{background,actor},{actor:moved,background:{x:0,y:50,zoom:200}});
  assert.deepEqual(pixel(1536,576),[255,255,255,255]);
  assert.deepEqual(pixel(1200,576),[255,0,0,255]);
  const pan=moveLayer(background,'background',{x:0,y:50,zoom:200},-5,0);
  drawComposition(canvas,{background,actor},{actor:moved,background:pan});
  assert.deepEqual(pixel(1200,576),[0,0,255,255]);
  assert.deepEqual(pixel(1536,576),[255,255,255,255]);
  for(const image of [background,actor,createCanvas(200,500)])for(const x of [0,50,100]){
    const b=placementRect(image,'background',{zoom:100,x,y:x});
    assert.ok(b.x<=1e-6 && b.y<=1e-6 && b.x+b.width>=frameWidth-1e-6 && b.y+b.height>=frameHeight-1e-6);
  }
});

test('Compose a reaction over another speaker, preserve timing, neighbours, voices, master and editable sources',()=>{
  const source={id:'m',image_url:'old',character_ids:['adrian']};
  const scene={id:'sc',chapter_id:'c',segment_ids:['s'],master_ids:['m'],plate_ids:[]};
  const line={id:'l',text:'one two three four',speaker_id:'adrian',audio_url:'voice',audio_duration:4};
  const segment={id:'s',text_boxes:[line]};
  const point={x:50,y:50,zoom:2};
  const edits=[[0,.25],[.25,.75],[.75,1]].map(([from,to],i)=>({id:'e'+i,source_id:'m',segment_id:'s',scene_id:'sc',camera:{start:point,end:point},timing:{line_id:'l',from,to},transition:'cut',movement:'static'}));
  const rose={id:'rose',actor_shots:[{id:'r',image_url:'rose.png',shot:'reaction',transparent_background:true}]};
  const project={characters:[rose,{id:'adrian'}],chapters:[{id:'c',segments:[segment]}],production_settings:{scenorama:{version:1,masters:[source],scenes:[scene],plates:[],edits}}};
  const before=structuredClone(project);
  const view={master_id:'m',character_ids:['rose'],image_url:'combined.png',set_view:{id:'set',url:'wall',angle:'Reverse',time:'night'},composition:{actorShotId:'r',actorUrl:'rose.png',placement:defaultPlacement}};
  for(const draft of [{line,first:1,last:3,source},{editId:'e1',line,source}]){
    const {next,updated,plate}=acceptComposition({project,scene,segment,edits,draft,view});
    assert.deepEqual(directionFor(next,segment).clips.map(c=>c.url),['old','combined.png','old']);
    assert.deepEqual(updated.map(e=>e.timing),edits.map(e=>e.timing));
    assert.deepEqual(updated[1].expression_direction.ids,['rose']);
    assert.equal(updated[1].shot_type,'reaction');
    assert.equal(updated[1].camera.start.zoom,1);
    assert.deepEqual(plate.composition,view.composition);
    assert.deepEqual(plate.set_view,view.set_view);
    assert.deepEqual(next.chapters,project.chapters);
    assert.deepEqual(project,before);
    assert.throws(()=>acceptComposition({project,scene,segment,edits,draft,view:{...view,character_ids:['adrian']}}));
  }
});
