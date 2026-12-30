import test from 'node:test';
import assert from 'node:assert/strict';
import {boundary,sceneRows,passages,reviseLine,qualify} from '../src/components/studio/scenoramaBreakdown.js';
import {normalizeSegment} from '../src/components/studio/authorStoryModel.js';
import {performanceTrack} from '../src/components/studio/scenoramaSync.js';

const line={id:'voice',type:'narration',text:'Il pleut. La nuit tombe.',audio_url:'take',audio_duration:10};
test('A planned cut survives normalization without retiming a take or changing the existing camera',()=>{
  const edit={id:'first',timing:{line_id:'voice',from:0,to:2/5},camera:{start:{zoom:1.43}}};
  const part=normalizeSegment({text_boxes:[line]},0);
  const saved=normalizeSegment({...part,text_boxes:[{...line,shot_breaks:[4]}]},0);
  assert.deepEqual(performanceTrack([edit],part),performanceTrack([edit],saved));
  const items=passages(sceneRows(saved.text_boxes),[edit]);
  assert.deepEqual(items.map(p=>[p.text,p.merge]),[['Il pleut.',false],['La nuit',false],['tombe.',true]]);
  assert.equal(items[0].edit,edit);
  assert.equal(saved.text_boxes[0].audio_url,'take');
});
test('Word boundaries ignore cursor positions inside words, including after a previous take',()=>{
  const row=sceneRows([line,line])[1];
  assert.equal(boundary(row,row.start+4),null);
  assert.equal(boundary(row,row.start+9),2);
  assert.equal(boundary(row,row.end),null);
  const modified=reviseLine({...line,shot_breaks:[2]},'Soudain '+line.text);
  assert.deepEqual(modified.shot_breaks,[3]);
});
test('Changing a selected phrase to dialogue isolates its text and keeps cuts on the remaining take',()=>{
  const rows=qualify(sceneRows([{...line,shot_breaks:[4]}])[0],0,2,'dialogue');
  assert.deepEqual(rows.map(b=>[b.type,b.text,b.shot_breaks]),[['dialogue','Il pleut.',[]],['narration','La nuit tombe.',[2]]]);
  assert.notEqual(rows[0].id,rows[1].id);
  assert.equal(rows[1].audio_url,undefined);
});
