import test from 'node:test';
import assert from 'node:assert/strict';
import { lineStyle, sceneScript, scriptSections } from '../src/components/studio/scenoramaScript.js';

const script = 'INT. SALON — SCÈNE 1\nROSE\n(À voix basse.)\nEntrez.\n\nINT. BUREAU\n(Il entre.)\nFIN DE LA SCÈNE 1\nEXT. RUE — SCÈNE 2\nNARRATION\nLa nuit tombe.';
const numbered = { source_excerpt: script, segments: [{id:'s2',number:2}] };

test('Explicit scene survives rename, location changes and segment mismatch', () => {
  const result = sceneScript(numbered,{script_number:1, title:'Renamed',segment_ids:['s2']},null,[]);
  assert.match(result.current,/ROSE\n\(À voix basse.\)\nEntrez./);
  assert.match(result.current,/Il entre/);
  assert.doesNotMatch(result.current,/La nuit/);
  assert.equal(result.full,script);
  assert.equal(result.sections.length,2);
  assert.equal(scriptSections('SCENE 4\r\nHello')[0].number,4);
});

test('No numbered match or explicit link: expose the act without guessing by index',()=>{
  assert.equal(sceneScript(numbered,{},'s2',[]).mode,'act');
  assert.equal(sceneScript(numbered,{script_number:99},null,[]).current,script);
});

test('Unnumbered scenes preserve original voices, parentheticals and order across linked segments',()=>{
  const act={source_excerpt:'NARRATION\nIl pleut.\n\nROSE\n(Elle sourit.)\nOui.\n\nADRIAN\nOui.\n\nPEGGY\nÇa suffit !',
    segments:['Il pleut.','Oui.','Oui.','Ça suffit !'].map((text,i)=>({id:String(i),text_boxes:[{text}]}))};
  assert.equal(sceneScript(act,{},'2',[]).current,'ADRIAN\nOui.');
  const selected=sceneScript(act,{segment_ids:['1','0']},'3',[]).current;
  assert.equal(selected,'NARRATION\nIl pleut.\n\nROSE\n(Elle sourit.)\nOui.');
});

test('Read-only fallback orders narration and speaker lines without changing the source',()=>{
  const act={segments:[{id:'s',text_boxes:[{type:'dialogue',speaker_id:'r',text:'Go.',order:2},{text:'Dawn.',order:1}]},
    {id:'t',narration_text:'Later.'}]};
  const original=structuredClone(act);
  const result=sceneScript(act,null,'s',[{id:'r',name:'Rose'}]);
  assert.equal(result.current,'NARRATION\nDawn.\n\nROSE\nGo.');
  assert.match(result.full,/Later/);
  assert.deepEqual(act,original);
  assert.equal(lineStyle('(Elle hésite.)'),'direction');
  assert.equal(lineStyle('ROSE — NARRATION'),'speaker');
  assert.equal(lineStyle('NARRATION'),'narration');
});
