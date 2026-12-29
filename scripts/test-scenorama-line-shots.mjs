import test from 'node:test';
import assert from 'node:assert/strict';
import { assignLineShot, scriptRows, selectedWords } from '../src/components/studio/scenoramaLineShots.js';
import { performanceTrack } from '../src/components/studio/scenoramaSync.js';
import { saveMontage, addShot } from '../src/components/studio/scenoramaMontageModel.js';
const line={id:'l',type:'narration',order:1,text:'La pluie. On entend le tic-tac de la pendule.'};
const next={id:'b',order:2,type:'dialogue',text:'Oui.'};
const segment={id:'s',text_boxes:[line,next]};
const scene={id:'sc',segment_ids:['s'],master_ids:['m'],plate_ids:['p'],chapter_id:'a'};
const source={id:'p',master_id:'m'},master={id:'m'};
const project={chapters:[{id:'a',segments:[segment]}],production_settings:{scenorama:{
  version:1,scenes:[scene],masters:[master],plates:[source],edits:[]}}};
const assign=opts=>assignLineShot({edits:[],line,scene,segment,master,source,first:2,last:6,...opts}).next;
test('Selected passage creates separate appearances and retimes to recorded words',()=>{
  assert.deepEqual(selectedWords(line.text,10,31),[2,6]);
  const edits=assign({});
  assert.deepEqual(edits.map(e=>e.source_id),['m','p','m']);
  const track=performanceTrack(edits,segment,new Map([['l',{validated:true,duration:10,words:[{word:'On entend le',start:3},{word:'de la pendule',start:8}]}]]));
  assert.deepEqual(track.clips.map(c=>c.start),[0,3,8]);
  assert.notEqual(edits[0].camera,edits[2].camera);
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
