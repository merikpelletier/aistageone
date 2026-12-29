import test from 'node:test';
import assert from 'node:assert/strict';
import {addSetImage,wallSlots,wallName,wallCount,updateWall,savedViews} from '../src/lib/setWalls.js';

test('The main view, two walls and reverse keep the existing project slot contract',()=>{
  const images=['main','oldWide','reverse','left','right','detail','day','night'];
  assert.deepEqual(wallSlots.map(i=>images[i]),['main','left','right','reverse']);
  assert.equal(wallCount(images),4);
  assert.equal(wallCount(['main','oldWide',null,'left',null,'detail','day','night']),2);
  assert.deepEqual(savedViews(images).map(v=>v.url),images);
  assert.deepEqual(savedViews(['main',null,null,'left']).map(v=>v.role),['Hero / Establishing','Left']);
});
test('New imports fill the four primary views first without overwriting additional references',()=>{
  const original=['main','oldWide'];
  const next=['left','right','reverse'].reduce(addSetImage,original);
  assert.deepEqual(next,['main','oldWide','reverse','left','right']);
  assert.deepEqual(original,['main','oldWide']);
  assert.deepEqual(addSetImage([],'first'),['first']);
});
test('Changing day or night preserves previous images and other walls',()=>{
  const initial={Left:{night:'beforeNight'},Right:{night:'other'}};
  const updated=updateWall(initial,'Left','day','new','before');
  const night=updateWall(updated,'Left','night','newNight','beforeNight');
  assert.deepEqual(night.Left.previous,[{time:'day',url:'before'},{time:'night',url:'beforeNight'}]);
  assert.equal(night.Left.day,'new');
  assert.equal(initial.Left.night,'beforeNight');
  assert.equal(night.Right,initial.Right);
});
test('The four labels use the bilingual dictionary',()=>{
  const labels=['Hero','Left','Right','Reverse'];
  assert.deepEqual(labels.map(k=>wallName(k,(_,text)=>text.fr)),['Plan principal','Mur gauche','Mur droit','Contrechamp']);
  assert.deepEqual(labels.map(k=>wallName(k,(_,text)=>text.en)),['Main view','Left wall','Right wall','Reverse']);
});

import {replaceSetView} from '../src/lib/setMasterPass.js';
import {confirmedViewHistory} from '../src/lib/setReferenceSave.js';

for(const [label,index] of Object.entries({Hero:0,Left:3,Right:4,Reverse:2})){
  for(const time of ['day','night']){
    test('Replace only '+label+' '+time+' and preserve the set',()=>{
      const images=['master',null,'reverse','left','right','detail'];
      const sheet={
        extracted_elements:[{id:'desk',source_image_url:'master',image_url:'board'}],
        pending_elements:[{source_image_url:'master'}],
        reference_groups:[{ids:['desk'],source:'master'}],
        view_variants:{[label]:{day:images[index],night:'night',previous:[{url:'older',time}],construction:{base:'current'},layout:[]}},
        master_passes:[{base:'original',url:'master'}]
      };
      const original=structuredClone({images,sheet});
      const before=time==='day'?images[index]:'night';
      const next=replaceSetView(images,sheet,{index,label,time,before,after:'corrected'},'Import');
      const wall=next.sheet.view_variants[label];
      assert.equal(wall[time],'corrected');
      assert.equal(wall.night,time==='night'?'corrected':'night');
      assert.equal(wall.day,time==='day'?'corrected':images[index]);
      assert.deepEqual(wall.previous,[{url:'older',time},{time,url:before}]);
      assert.deepEqual(wall.construction,{base:'current'});
      assert.deepEqual(wall.layout,[]);
      assert.deepEqual(next.images,images.map((url,i)=>time==='day'&&index===i?'corrected':url));
      assert.equal(next.sheet.extracted_elements[0].image_url,'board');
      assert.equal(next.sheet.extracted_elements[0].source_image_url,next.images[0]);
      assert.equal(next.sheet.pending_elements[0].source_image_url,next.images[0]);
      assert.equal(next.sheet.reference_groups[0].source,next.images[0]);
      assert.equal(next.sheet.master_passes.at(-1).url,next.images[0]);
      assert.equal(confirmedViewHistory(next.sheet,sheet),false);
      assert.equal(confirmedViewHistory(next.sheet,JSON.parse(JSON.stringify(next.sheet))),true);
      assert.deepEqual({images,sheet},original);
    });
  }
}
test('A stale target, wrong slot or unchanged URL cannot replace another image',()=>{
  const images=['master',null,'reverse'];
  const edit={label:'Reverse',time:'day',index:2,before:'reverse',after:'new'};
  for(const patch of [{before:'stale'},{index:0},{after:'reverse'},{time:'night'}]){
    assert.equal(replaceSetView(images,{},{...edit,...patch}),null);
  }
  assert.deepEqual(replaceSetView(images,{},edit).images,['master',null,'new']);
  const day=updateWall({},'Left','day','a','shared');
  assert.equal(updateWall(day,'Left','night','b','shared').Left.previous.length,2);
});

test('Import into an empty view keeps the master, other views and history intact',()=>{
  for(const [label,index] of [['Left',3],['Right',4],['Reverse',2],['Hero',0]]){
    for(const time of index===0?['night']:['day','night']){
      const images=['master',null,null];
      const edit={label,index,time,before:null,after:'upload'};
      const next=replaceSetView(images,{},edit,'Import');
      assert.equal(next.images[0],'master');
      assert.equal(next.sheet.view_variants[label][time],'upload');
      assert.deepEqual(next.sheet.view_variants[label].previous,[]);
      if(time==='day')assert.equal(next.images[index],'upload');
      else assert.deepEqual(next.images,images);
      assert.equal(replaceSetView(next.images,next.sheet,edit),null);
      assert.deepEqual(images,['master',null,null]);
    }
  }
});
