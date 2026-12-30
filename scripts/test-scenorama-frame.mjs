import test from 'node:test';
import assert from 'node:assert/strict';
import { frameBox, centeredZoom, shotZoom, dragFrame } from '../src/components/studio/scenoramaFrame.js';

for (const ratio of [1,16/9,9/16,2.35]) {
  test('16:9 framing and player position at source ratio ' + ratio, () => {
    const start = {x:50,y:50,zoom:1};
    const next = dragFrame(ratio,start,-.2,-.1,true);
    assert(next.zoom > 1);
    for (const d of [-5,0,5]) {
      const point = dragFrame(ratio,next,d,d,false);
      const box = frameBox(ratio,point);
      assert(Math.abs(box.w*ratio/box.h - 16/9)<1e-10);
      assert(box.x>=0 && box.y>=0 && box.x+box.w<=1.000001 && box.y+box.h<=1.000001);
      if (d===0) {
        const initial = frameBox(ratio,start);
        assert(Math.abs(initial.x-box.x)<1e-10 && Math.abs(initial.y-box.y)<1e-10);
      }
    }
    assert.equal(dragFrame(ratio,start,-1,-1,true).zoom,8);
    assert.equal(dragFrame(ratio,next,2,2,true).zoom,1);
  });
}

test('Close-up and manual zoom retain the subject on rectangular and square plates',()=>{
  for(const ratio of [1,16/9,2.35]){
    const b=frameBox(ratio,{x:22,y:71,zoom:3.5});
    for(const zoom of [shotZoom.closeup,8]){
      const next=frameBox(ratio,centeredZoom(ratio,b,zoom));
      assert(next.w<b.w);
      for(const [a,s] of [['x','w'],['y','h']])
        assert(Math.abs(next[a]+next[s]/2-b[a]-b[s]/2)<1e-9);
    }
  }
});
