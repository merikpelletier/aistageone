import test from 'node:test';
import assert from 'node:assert/strict';
import { directionFor, visibleShots, readyForOutput, drawDirection, writtenLines } from '../src/components/studio/scenoramaPlayback.js';
import { prepareScenoramaPublication } from '../src/components/studio/authorStoryModel.js';
import { completedExportChapters } from '../src/components/studio/storyExport.js';

function fixture(){
  const segments=Array.from({length:9},(_,i)=>({id:'s'+i,status:'approved',image_url:'older',narration_url:'wav',
    text_boxes:[{id:'l',text:'Un soir.',audio_duration:10}]}));
  const masters=[{id:'m',image_url:'image',references:['private'],source_prompt:'private'}];
  const edits=segments.map(s=>({segment_id:s.id,source_id:'m',timing:{line_id:'l',from:0,to:1},
    transition:'cut',camera:{start:{x:10,y:20,zoom:1},end:{x:90,y:80,zoom:2}}}));
  return {chapters:[{id:'a',segments}],production_settings:{scenorama:{masters,plates:[],edits}}};
}

test('Writing keeps speaker IDs and does not read stage directions aloud',()=>{
  const boxes=writtenLines('NARRATION\nUn soir.\n\nROSE\n(à voix basse)\nHenry ?',[{name:'Rose',id:'r'}]);
  assert.deepEqual(boxes.map(b=>[b.type,b.speaker_id,b.text]),[['narration',undefined,'Un soir.'],['dialogue','r','Henry ?']]);
});

test('Preview, MIM and canvas use identical camera, time and sources without private fields',()=>{
  const p=fixture(),original=structuredClone(p);
  const preview=directionFor(p,p.chapters[0].segments[0]);
  const publicProject=prepareScenoramaPublication(p,['a']);
  const track=JSON.parse(JSON.stringify(publicProject.chapters[0].segments[0].webtoon.direction));
  assert.equal(completedExportChapters(p).length,1);
  assert.equal(track.duration,10);
  assert.deepEqual(visibleShots(track,5),visibleShots(preview,5));
  assert.equal(visibleShots(track,5)[0].zoom,1.5);
  let drawn;
  drawDirection({canvas:{width:160,height:90},fillRect(){},save(){},restore(){},drawImage(img,...args){drawn=args}},
    track,new Map([['image',{width:160,height:90}]]),5);
  assert.deepEqual(drawn,[-40,-22.5,240,135]);
  assert(!JSON.stringify(track).includes('private'));
  assert.deepEqual(p,original);
});

test('A partial shot or stale audio cannot reuse an older approval or fill in missing images',()=>{
  const p=fixture(),s=p.chapters[0].segments[0];
  s.audio_stale=true;
  assert.equal(readyForOutput(p,s),false);
  s.audio_stale=false;
  const edits=p.production_settings.scenorama.edits;
  edits[0].timing.to=.5;
  assert.equal(readyForOutput(p,s),false);
  assert.equal(completedExportChapters(p).length,0);
  assert.deepEqual(visibleShots(directionFor(p,s),7),[]);
  assert.throws(()=>prepareScenoramaPublication(p,['a']));
  edits.shift();
  assert.equal(readyForOutput(p,s),false);
  assert.equal(s.image_url,'older');
});
