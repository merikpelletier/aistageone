import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {acceptHD,drawGuide,hdInput} from '../src/components/studio/scenoramaHD.js';
import {directionFor} from '../src/components/studio/scenoramaPlayback.js';
import {masterDetail} from '../server/mcp/masterDetail.js';

test('Reframe subrange, preserve both sides, playback uses the new pixels without second zoom',()=>{
  const source={id:'m',image_url:'old',character_ids:[]};
  const scene={id:'sc',chapter_id:'c',segment_ids:['s'],master_ids:['m'],plate_ids:[]};
  const line={id:'l',text:'one two three four',audio_url:'voice',audio_duration:4};
  const segment={id:'s',text_boxes:[line]};
  const point={x:75,y:25,zoom:3};
  const edits=[{id:'e',source_id:'m',segment_id:'s',scene_id:'sc',camera:{start:point,end:point},timing:{line_id:'l',from:0,to:1},transition:'cut',movement:'static'}];
  const project={characters:[],chapters:[{id:'c',segments:[segment]}],production_settings:{scenorama:{version:1,masters:[source],scenes:[scene],plates:[],edits}}};
  const before=structuredClone(project);
  const input=hdInput({fields:{master_id:'m',character_ids:[],crop:{x:.5,y:.25,w:.5,h:.5}},references:[]},source);
  assert.equal(input.references[0].url,'selection');
  assert.equal(input.fields.aspect_ratio,'16:9');
  const guide=drawGuide(createCanvas(1600,900),input.fields.crop,createCanvas(1,1));
  assert.deepEqual([guide.width,guide.height],[800,450]);
  const draft={line,first:1,last:3,source,point,text:'two three'};
  const view={...input.fields,image_url:'new'};
  const {next,plate}=acceptHD({project,scene,segment,edits,draft,view});
  assert.deepEqual(directionFor(next,segment).clips.map(c=>[c.url,c.edit.camera.start.zoom]),[['old',3],['new',1],['old',3]]);
  assert.equal(plate.framed_from,'m');
  assert.deepEqual(next.chapters,before.chapters);
  assert.deepEqual(project,before);
  assert.throws(()=>acceptHD({project,scene,segment,edits,draft,view:{...view,framed_from:'wrong'}}));
});

test('Local master correction requires exact approval. Preview only changes masked pixels.',async()=>{
  const root='https://test/storage/v1/object/public/media/';
  const files=new Map();
  for(const [name,color] of [['original','blue'],['patch','red']]){
    const ctx=createCanvas(64,64).getContext('2d');
    ctx.fillStyle=color;ctx.fillRect(0,0,64,64);
    files.set('u/'+name,await ctx.canvas.encode('png'));
  }
  const bucket={download:key=>({data:new Blob([files.get(key)])}),upload:(k,v)=>{files.set(k,v);return {}},getPublicUrl:key=>({data:{publicUrl:root+key}})};
  const ctx={user:{id:'u'},db:{storage:{from:()=>bucket}}};
  let calls=0;
  const run=m=>masterDetail(ctx,{id:'r',updated_date:'v'},{id:'m',image_url:root+'u/original'},m,{media:url=>url,
    invoke:async name=>{if(name==='ai-price-quote')return {credits:16};calls++;return {file_url:root+'u/patch'}}});
  const detail={x:8,y:8,size:40,polygon:[{x:5,y:5},{x:30,y:5},{x:30,y:30},{x:5,y:30}]};
  const a={action:'quote',direction:'edit',detail};
  const quote=await run(a);
  const paid={...a,action:'generate',confirmed:true,request_id:'id',max_credits:16,quote_id:quote.quote_id};
  await assert.rejects(run({...paid,max_credits:15}));
  assert.equal(calls,0);
  const patch=await run(paid);
  const result=await run({action:'preview',detail:{...detail,replacement:patch.file_url}});
  assert.equal(calls,1);
  const c=createCanvas(64,64).getContext('2d');
  c.drawImage(await loadImage(files.get(result.image_url.slice(root.length))),0,0);
  assert.deepEqual([...c.getImageData(20,20,1,1).data],[255,0,0,255]);
  assert.deepEqual([...c.getImageData(10,10,1,1).data],[0,0,255,255]);
});

test('HD puts original sheets first and excludes faces outside a marked crop',()=>{
  const crop={x:0,y:0,w:.5,h:.5};
  const source={id:'m',image_url:'master',face_zones:{source:'master',roles:[
    {id:'h',box:{x:.1,y:.1,w:.1,h:.1}},{id:'g',box:{x:.7,y:.1,w:.1,h:.1}}
  ]}};
  const fields={character_ids:['g','h'],references:{h:['Henry'],g:['Gerard'],s:['Office']},
    location_ids:['s'],crop,expression:'smile',action_text:'raise cigar'};
  const references=['master','selection','Gerard','Henry','Office'].map(url=>({url,labels:[url]}));
  const shot=hdInput({fields,references},source);
  assert.deepEqual(shot.references.map(r=>r.url),['Henry','Office','selection']);
  assert.deepEqual(shot.fields.character_ids,['h']);
  assert.match(shot.prompt,/Reference 1 .*Henry/);
  assert.match(shot.prompt,/Reference 3 .*Composition guide only/);
  assert.doesNotMatch(shot.prompt,/Gerard/);
  assert.match(shot.prompt,/smile/);
  assert.match(shot.prompt,/raise cigar/);
  const solo=hdInput({fields:{...fields,character_ids:['h']},references:[...references,{url:'master',labels:['Original master']}]},{image_url:'variant'});
  assert.deepEqual(solo.references.map(r=>r.url),['Henry','Office','selection']);
  const both=hdInput({fields,references},{...source,face_zones:null});
  assert.deepEqual(both.references.slice(0,2).map(r=>r.url),['Gerard','Henry']);
});
