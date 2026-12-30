import test from 'node:test';
import assert from 'node:assert/strict';
import {reviseShot} from '../src/components/studio/scenoramaShotTools.js';
import {directionFor} from '../src/components/studio/scenoramaPlayback.js';

for (const plate of [false,true]) {
  test('Retouch only the selected shot using a shared '+(plate?'plate':'master'),()=>{
    const source={id:plate?'p':'m',image_url:'old',face_zones:{source:'old'},...(plate?{master_id:'m'}:{})};
    const segment={id:'s',text_boxes:[{id:'l',text:'Un soir.'}],comic_panels:[{image_url:'legacy'}]};
    const edits=[0,1].map(i=>({id:'e'+i,scene_id:'sc',segment_id:'s',source_id:source.id,
      camera:{start:{zoom:1.8,x:70,y:60},end:{zoom:2,x:75,y:60}},timing:{line_id:'l',from:i/2,to:(i+1)/2}}));
    const project={chapters:[{id:'a',segments:[segment]}],production_settings:{scenorama:{
      version:1,masters:plate?[{id:'m',image_url:'full'}]:[source],plates:plate?[source]:[],
      scenes:[{id:'sc',chapter_id:'a',segment_ids:['s'],master_ids:['m'],plate_ids:plate?['p']:[]}],edits}}};
    const before=structuredClone(project);
    const {next,copy}=reviseShot(project,edits[1],{image_url:'new'});
    assert.deepEqual(project,before);
    assert.deepEqual(next.chapters,before.chapters);
    assert.deepEqual(next.production_settings.scenorama.edits[0],edits[0]);
    assert.deepEqual(next.production_settings.scenorama.edits[1],{...edits[1],source_id:copy.id});
    assert.deepEqual(directionFor(next,segment).clips.map(c=>c.url),['old','new']);
    assert.equal(copy.face_zones,undefined);
    const face={id:'rose',text:'smile',box:{x:.4,y:.3,w:.1,h:.1}};
    const result=reviseShot(project,edits[1],{image_url:'smiling',expression_edit:face});
    assert.equal(result.copy.face_zones.source,'smiling');
    const saved=result.next.production_settings.scenorama.edits;
    assert.deepEqual(saved[1].expression_direction,{ids:['rose'],text:'smile'});
    assert.deepEqual(saved[1].camera,edits[1].camera);
    assert.deepEqual(saved[0],edits[0]);
    assert.deepEqual(project,before);
    assert.throws(()=>reviseShot(next,edits[1],{image_url:'stale'}));
  });
}
