import test from 'node:test';
import assert from 'node:assert/strict';
import { assignLineShot, scriptRows, selectedWords } from '../src/components/studio/scenoramaLineShots.js';
import { performanceTrack } from '../src/components/studio/scenoramaSync.js';
import { saveMontage, addShot, layers } from '../src/components/studio/scenoramaMontageModel.js';
const line={id:'l',type:'narration',order:1,text:'La pluie. On entend le tic-tac de la pendule.'};
const next={id:'b',order:2,type:'dialogue',text:'Oui.'};
const segment={id:'s',text_boxes:[line,next]};
const scene={id:'sc',segment_ids:['s'],master_ids:['m'],plate_ids:['p'],chapter_id:'a'};
const source={id:'p',master_id:'m'},master={id:'m'};
const project={chapters:[{id:'a',segments:[segment]}],production_settings:{scenorama:{
  version:1,scenes:[scene],masters:[master],plates:[source],edits:[]}}};
const assign=opts=>assignLineShot({edits:[],line,scene,segment,master,source,first:2,last:6,...opts}).next;
test('Selected passage creates one shot and retimes to recorded words',()=>{
  assert.deepEqual(selectedWords(line.text,10,31),[2,6]);
  const edits=assign({});
  assert.deepEqual(edits.map(e=>e.source_id),['p']);
  const track=performanceTrack(edits,segment,new Map([['l',{validated:true,duration:10,words:[{word:'On entend le',start:3},{word:'de la pendule',start:8}]}]]));
  assert.deepEqual(track.clips.map(c=>c.start),[3]);
  assert.equal(track.clips[0].end,6.66666667);
  assert.deepEqual(layers(track.clips,1),[]);
  assert.deepEqual(layers(track.clips,8),[]);
  assert.equal(saveMontage(project,'a','s',edits).chapters,project.chapters);
});
test('Preserve pauses, existing camera, voice order, and both sides of a second cut',()=>{
  const fixed=addShot(scene,'s',source,1);
  const dialogue=assign({line:next,first:0,last:1});
  const before=assign({first:0,last:9,source:master,edits:[fixed,...dialogue]});
  before[1].camera.start.zoom=2;
  const edits=assign({edits:before});
  assert.equal(edits[0],fixed);
  assert.equal(edits[1].camera.start.zoom,2);
  assert.equal(edits.at(-1),dialogue[0]);
  assert.equal(new Set(edits.map(e=>e.id)).size,5);
  const replaced=assign({edits,first:0,last:9});
  assert.equal(replaced.length,3);
  assert.equal(before[1].timing.to,1);
  saveMontage(project,'a','s',edits);
});
test('Map spoken lines in order, retain stage directions and disallow unknown sources',()=>{
  const rows=scriptRows('NARRATION\n'+line.text+'\n(Elle sourit.)\nROSE\nOui.\nADRIAN\nOui.',[segment,{id:'other',text_boxes:[{...next,id:'c'}]}]);
  assert.deepEqual(rows.filter(r=>r.line).map(r=>r.line.id),['l','b','c']);
  assert.equal(rows[2].value,'(Elle sourit.)');
  assert.throws(()=>assign({source:{id:'unknown'}}));
  assert.throws(()=>assign({first:4,last:4}));
});

test('One shot per selection, including disjoint ranges added out of order',()=>{
  const first=assign({first:0,last:2});
  const retained=structuredClone(first[0]);
  const tail=assign({edits:first,first:7,last:9});
  const edits=assign({edits:tail,first:3,last:6});
  assert.deepEqual(edits[0],retained);
  const takes=new Map([['l',{validated:true,duration:9}]]);
  assert.deepEqual(performanceTrack(edits,segment,takes).clips.map(c=>[c.start,c.end]),[[0,2],[3,6],[7,9]]);
  assert.deepEqual(performanceTrack(first,segment,takes).clips.map(c=>[c.start,c.end]),[[0,2]]);
  saveMontage(project,'a','s',edits);
});
