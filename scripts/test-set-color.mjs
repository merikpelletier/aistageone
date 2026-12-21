import test from 'node:test';
import assert from 'node:assert/strict';
import {neutralGrade,colorMatch,gradePixels} from '../src/lib/setColor.js';
import {nextMaster,passChain} from '../src/lib/setMasterPass.js';

const ramp=(r,g,b)=>new Uint8ClampedArray(Array.from({length:180},(_,i)=>[i+r,i+g,i+b,255]).flat());
const original=ramp(5,5,5),rose=ramp(40,12,32);
function apply(pixels,settings,match){
  const out=new Uint8ClampedArray(pixels.length);
  gradePixels(pixels,out,settings,match);
  return out;
}
test('Neutral grade and zero intensity preserve exact pixels and alpha',()=>{
  const source=new Uint8ClampedArray([255,0,128,42,0,0,255,255,12,225,109,200]);
  assert.deepEqual(apply(source,neutralGrade,colorMatch(rose,original)),source);
  assert.deepEqual(apply(original,{match:100},colorMatch(original,original)),original);
});

test('Color matching reduces magenta without mutating the source or compounding previews',()=>{
  const match=colorMatch(rose,original);
  const corrected=apply(rose,{match:85},match);
  const distance=p=>p.reduce((s,n,i)=>s+Math.abs(original[i]-n),0);
  assert.ok(distance(corrected)<distance(rose)*.3);
  assert.deepEqual(rose,ramp(40,12,32));
  assert.deepEqual(corrected,apply(rose,{match:85},match));
  for(const table of match)assert.ok(table.every((v,i)=>Number.isFinite(v)&&(!i||v>=table[i-1])));
});

test('Individual controls, neutral flat images and transparency',()=>{
  const px=new Uint8ClampedArray([80,80,80,255]);
  assert.deepEqual(apply(px,{match:100},colorMatch(px,original)),px);
  const green=apply(px,{tint:-50});
  assert.ok(green[1]>green[0]&&green[1]>green[2]);
  const warm=apply(px,{temperature:50});
  assert.ok(warm[0]>warm[2]);
  assert.ok(apply(px,{haze:20})[0]<80);
  assert.equal(apply(px,{exposure:50})[0],160);
  const grey=apply(rose,{saturation:-100});
  assert.equal(grey[0],grey[2]);
  assert.equal(grey[3],255);
});

test('Standalone correction tracks original and follows previous passes without changing other angles',()=>{
  const pass={kind:'color',base:'pink',url:'graded',settings:{match:85}};
  const master=nextMaster(['pink','side'],{master_passes:[{base:'raw',url:'pink'}]},pass);
  assert.deepEqual(master.images,['graded','side']);
  assert.equal(passChain(master.sheet.master_passes,'graded')[0].base,'raw');
  assert.equal(master.sheet.master_passes.at(-1).settings.match,85);
  assert.equal(nextMaster(['unrelated'],{},pass),null);
});
