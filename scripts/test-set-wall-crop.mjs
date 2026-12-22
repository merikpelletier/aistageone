import test from 'node:test';
import assert from 'node:assert/strict';
import {wallCropRect,wallCrop,cropConstruction} from '../src/lib/setWallCrop.js';

test('Cut columns at full resolution, including asymmetric and single sided cuts',()=>{
  assert.deepEqual(wallCrop(2752,10,0),{x:275,kept:2477,width:2752});
  assert.deepEqual(wallCrop(2528,7,4),{x:177,kept:2250,width:2528});
  assert.deepEqual(wallCrop(1000,0,7.5),{x:0,kept:925,width:1000});
  for(const value of [-1,NaN,100])assert.throws(()=>wallCrop(123,value,0));
});
test('All stages keep layers, trim boxes at the new limits and leave original plans intact',()=>{
  const plan={ids:['a','b'],boxes:{a:[[0,5,500,990],[300,6,1000,900]],b:[[10,10,80,100]]}};
  const original={base:'current',architecture:plan,furniture:plan,decor:plan};
  const result=cropConstruction(original,wallCrop(1000,10,10));
  for(const key of ['architecture','decor','furniture']){
    assert.deepEqual(result[key].boxes.a,[[0,5,500,990],[250,6,1000,900]]);
    assert.deepEqual(result[key].boxes.b,[]);
    assert.deepEqual(result[key].ids,['a','b']);
    assert.deepEqual(original[key].boxes.b,[[10,10,80,100]]);
  }
});
test('Top only preserves width and bottom. Four cuts project both axes.',()=>{
  assert.deepEqual(wallCropRect(2752,1536,0,0,11,0),{width:2752,height:1536,x:0,y:169,kept:2752,keptHeight:1367});
  const rect=wallCropRect(1000,2000,10,10,20,10);
  const plan={boxes:{a:[[300,270,700,830],[100,10,200,100],[0,0,1000,1000]]}};
  assert.deepEqual(cropConstruction({decor:plan},rect).decor.boxes.a,[[250,100,750,900],[0,0,1000,1000]]);
});
