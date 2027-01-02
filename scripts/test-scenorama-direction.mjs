import assert from 'node:assert/strict';
import {projectText,directionInput,directionStamp,editProjection} from '../src/components/studio/scenoramaDirection.js';
import {sceneRows,qualify} from '../src/components/studio/scenoramaBreakdown.js';

const box={type:'narration',text:'Six heures et demie.',tts_cues:[{at:4,key:'angry'},{at:14,key:'sighs'}],tts_settings:{speed:1.05,style:0.4,stability:0.5,similarity_boost:0.8}};
const rows=sceneRows([box]);
const view=projectText(rows,box.text,(_,fr)=>fr);
assert.equal(view.display,'Six ⟦Colère⟧heures et ⟦Soupirer⟧demie.');
for(let i=0;i<=box.text.length;i++)assert.equal(view.plain(view.visual(i)),i);
assert.deepEqual(directionInput(box,false),{...box.tts_settings,text:'Six [angry] heures et [sighs] demie.'});
assert.deepEqual(directionInput(box,true),{text:'Six [angry] heures et [sighs] demie.'});
assert.notEqual(directionStamp(box,true),'');
assert.equal(directionStamp(box,true),directionStamp({...box,tts_settings:{}},true));
assert.deepEqual(directionInput({...box,tts_cues:[]},true),{});
assert.equal(directionStamp({text:box.text},false),'');
assert.notEqual(directionStamp(box,false),directionStamp({...box,tts_settings:{}},false));
const parts=qualify(rows[0],1,3,'dialogue');
assert.deepEqual(parts.map(b=>b.tts_cues),[[],[{at:0,key:'angry'}],[{at:0,key:'sighs'}]]);
assert.equal(box.text,'Six heures et demie.');
const edit=editProjection(view,'Vers '+view.display,5);
assert.deepEqual(edit.keep.map(t=>t.pos),[9,19]);

for(const [key,fr,en,tag=en] of [
  ['french_accent','Accent français','French accent','strong French accent'],
  ['english_accent','Accent anglais','English accent','strong English accent'],
  ['quebec_accent','Accent québécois','Quebec French accent'],
  ['parisian_accent','Accent parisien','Parisian French accent'],
  ['british_accent','Accent britannique','British accent'],
  ['american_accent','Accent américain','American accent']
]){
  const line=JSON.parse(JSON.stringify({type:'dialogue',text:'Mary ? Oui.',tts_cues:[{at:7,key}]}));
  const rows=sceneRows([line]);
  const view=projectText(rows,line.text,(_,label)=>label);
  assert.equal(view.display,'Mary ? ⟦'+fr+'⟧Oui.');
  assert.equal(view.tokens[0].pos,7);
  assert.equal(projectText(rows,line.text,(_,f,label)=>label).display,'Mary ? ⟦'+en+'⟧Oui.');
  assert.equal(directionInput(line,false).text,'Mary ? ['+tag+'] Oui.');
  assert.notEqual(directionStamp(line,false),directionStamp({...line,tts_cues:[]},false));
  assert.equal(line.text,'Mary ? Oui.');
}
