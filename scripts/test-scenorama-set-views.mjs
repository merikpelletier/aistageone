import test from 'node:test';
import assert from 'node:assert/strict';
import {linkedSet,setViews,sameView} from '../src/components/studio/scenoramaSetViews.js';
import {plateInput,savePlate} from '../src/components/studio/scenoramaPlateModel.js';
import {assignLineShot} from '../src/components/studio/scenoramaLineShots.js';
import {saveMontage} from '../src/components/studio/scenoramaMontageModel.js';
import {directionFor} from '../src/components/studio/scenoramaPlayback.js';

const set={id:'room',name:'Salon',images:['https://test/hero',null,'https://test/day'],
  variants:{Reverse:{night:'https://test/night',passes:[{url:'https://test/old'}]}}};
const master={id:'m',image_url:'https://test/m',location_ids:['loc'],references:{loc:[set.images[0]],a:['https://test/actor']}};
const scene={id:'sc',master_ids:['m'],plate_ids:[],chapter_id:'ch',segment_ids:['s']};
const line={id:'rose',text:'One two three four',audio_url:'take',audio_duration:4};
const segment={id:'s',text_boxes:[line]};
const project={characters:[{id:'a',name:'Actor'}],locations:[{id:'loc'}],chapters:[{id:'ch',segments:[segment]}],
  production_settings:{scenorama:{version:1,scenes:[scene],masters:[master],plates:[],edits:[]}}};
const draft={master_id:'m',shot:'closeup',character_ids:['a'],crop:{x:0,y:0,w:1,h:1},set_view:setViews(set).find(v=>v.time==='night')};

test('Match by saved reference, never by name or ambiguous image. No substitution for an absent night.',()=>{
  assert.equal(linkedSet(project,scene,master,master,[set]),'room');
  assert.equal(linkedSet(project,scene,master,master,[set,{...set,id:'another'}]),'');
  assert.equal(linkedSet(project,scene,master,master,[{...set,images:[]}]),'');
  assert.equal(setViews({...set,variants:{}}).some(v=>v.time==='night'),false);
  assert.deepEqual(setViews(set).map(v=>v.url),[...set.images.filter(Boolean),set.variants.Reverse.night]);
  assert.equal(sameView(draft.set_view,{...draft.set_view,url:'new'}),false);
});

test('Night reverse uses background, master and actor only. Selected words cut away without changing audio.',()=>{
  const before=structuredClone(project);
  const request=plateInput(project,'sc',draft,'selection');
  assert.deepEqual(request.references.map(r=>r.url),['https://test/night',master.image_url,'https://test/actor']);
  assert.doesNotMatch(request.prompt,/Selection from top left/);
  const saved=savePlate(project,'sc',{...request.fields,image_url:'generated',source:'generated'});
  assert.equal(linkedSet(project,saved.scene,master,master,[{...set,images:[]}]),'room');
  assert.deepEqual(saved.plate.set_view,draft.set_view);
  const first=assignLineShot({segment,line,scene,source:master,edits:[],first:0,last:4});
  const cut=assignLineShot({segment,line,scene:saved.scene,source:saved.plate,edits:first.next,first:1,last:3});
  const next=saveMontage(saved.next,'ch','s',cut.next);
  const track=directionFor(next,segment);
  assert.deepEqual(track.clips.map(c=>c.url),[master.image_url,'generated',master.image_url]);
  assert.equal(track.complete,true);
  assert.deepEqual(next.chapters,project.chapters);
  assert.deepEqual(project,before);
});
