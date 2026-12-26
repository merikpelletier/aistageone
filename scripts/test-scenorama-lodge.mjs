import test from 'node:test';
import assert from 'node:assert/strict';
import {publishedLodgeProjects,lodgeCast,prepareLodge,lodgeMedia} from '../src/lib/scenoramaLodge.js';
import {rightsContent} from '../src/lib/mimRights.js';
import {withAuthor} from '../src/lib/mimAuthor.js';
const url='https://example.test/portrait.jpg';
const cast=[{id:'r',name:'Rose',portrait:url},{id:'a',name:'Adrian',portrait:''}];

test('Use linked characters, marked shots and assigned lines without exporting private project fields',()=>{
  const project={characters:[{id:'r',name:'Rose',image_url:url,voice_sample_url:'private'}],
    chapters:[{segments:[{character_ids:['r'],text_boxes:[{speaker_id:'r',text:'Hi'},{text:'Aside'}],
      comic_panels:[{image_url:url,face_zones:{source:url,roles:[{id:'r',box:{x:0,y:0,w:.2,h:.6}}]}}]}]}]};
  const list=lodgeCast(project);
  assert.deepEqual(list,[{...cast[0],appearances:1,lines:1}]);
  const settings=prepareLodge('project',list);
  assert.equal('voice_sample_url' in settings.roles[0],false);
  assert.equal('lines' in settings.roles[0],false);
});
test('Pool legacy looks across roles, keeping portraits and notes with their own roles',()=>{
  const existing=prepareLodge('p',cast);
  delete existing.options;
  existing.roles[0].options=[{id:'1',kind:'costume',name:'Velvet',image:url}];
  existing.roles[1].options=[{id:'1',kind:'jewelry',name:'Gold',image:url+'/ring',required:true}];
  existing.roles[1].intro='Adrian';
  existing.roles[0].portrait='custom';
  existing.roles[0].customPortrait=true;
  const next=prepareLodge('p',[cast[1],cast[0]],existing);
  assert.deepEqual(next.options.map(o=>o.name),['Velvet','Gold']);
  assert.equal(new Set(next.options.map(o=>o.id)).size,2);
  assert.equal(next.options.some(o=>'required' in o),false);
  assert.equal(next.roles.some(r=>'options' in r),false);
  assert.equal(next.roles[0].intro,'Adrian');
  assert.equal(existing.roles[1].options[0].required,true);
  assert.deepEqual(lodgeMedia(existing),lodgeMedia(next));
  assert.deepEqual(prepareLodge('p',cast,next).options,next.options);
  next.options.splice(0,1);
  assert.deepEqual(prepareLodge('p',cast,next).options.map(o=>o.name),['Gold']);
  assert.equal(next.roles[1].portrait,'custom');
  assert.equal(prepareLodge('p',[cast[0]],next).roles[1].playable,false);
});
test('Round trip through dossier appearance preserves music, theme and dressing room. Check every distinct media URL',()=>{
  const room=prepareLodge('p',cast);
  room.ambience='https://example.test/sound.mp3';
  room.backdrop='https://example.test/set.jpg';
  room.options.push({image:url},{image:'https://example.test/hat.png'});
  const appearance=JSON.parse(JSON.stringify(withAuthor({preset:'story',mimMusic:{tracks:[]},scenoramaLodge:room},{enabled:false})));
  assert.deepEqual(appearance.scenoramaLodge,room);
  assert.equal(appearance.preset,'story');
  assert.deepEqual(appearance.mimMusic.tracks,[]);
  assert.deepEqual(rightsContent({appearance}).lodgeUrls,lodgeMedia(room));
  assert.equal(lodgeMedia(room).length,4);
  assert.deepEqual(rightsContent({appearance:{scenoramaLodge:{}}}),rightsContent({}));
});

test('Use only the selected dossier and published episode even with duplicate project titles',()=>{
  const p={id:'p',title:'Henry',published_dossier_id:'d',characters:[...cast,{id:'x',name:'Other'}],
    chapters:[{id:'chapter',segments:[{id:'one',character_ids:['r'],text_boxes:[{speaker_id:'a',text:'Hello'}]},
      {id:'two',character_ids:['x']}]}]};
  const stories=[{dossier_id:'d',is_published:true,blocks:[{id:'chapter-one'}]},
    {dossier_id:'another',is_published:true,blocks:[{id:'chapter-two'}]}];
  const projects=[p,{...p,id:'foreign',published_dossier_id:'another'},{...p,id:'old',chapters:[]}];
  const results=publishedLodgeProjects('d',projects,stories);
  assert.deepEqual(results.map(item=>item.id),['p']);
  assert.deepEqual(publishedLodgeProjects('d',[p,{...p,id:'duplicate'}],stories),[]);
  assert.deepEqual(results[0].cast.map(c=>c.id),['r','a']);
  assert.deepEqual(publishedLodgeProjects('d',projects,[{...stories[0],is_published:false}]),[]);
});
test('Reused role IDs do not import another project’s costume, portrait or welcome',()=>{
  const previous=prepareLodge('other',cast);
  previous.welcome='Other film';
  previous.options.push({id:'foreign',kind:'hair',image:url});
  Object.assign(previous.roles[0],{customPortrait:true,portrait:'other',options:[{kind:'costume'}]});
  assert.deepEqual(prepareLodge('current',cast,previous),prepareLodge('current',cast));
});

test('Authenticated lodge lookup binds owner and dossier and returns only the published cast',async()=>{
  const {registry}=await import('../api/mim.js');
  const data={
    dossier:[{id:'d',created_by_id:'owner'}],
    author_story_project:[{id:'p',created_by_id:'owner',published_dossier_id:'d',title:'Henry',
      characters:[{id:'r',name:'Rose',secret:'private'},{id:'other',name:'Other'}],
      chapters:[{id:'c',segments:[{id:'s',character_ids:['r']}]}]}],
    timeline_story:[{dossier_id:'d',is_published:true,blocks:[{id:'c-s'}]}],
  };
  const db={from(table){return {data:data[table],select(){return this;},
    eq(k,v){this.data=this.data.filter(row=>row[k]===v);return this;},
    single(){return {data:this.data[0],error:this.data.length!==1?new Error('Denied'):null};}};}};
  const request={action:'lodgeCast',id:'d',projectId:'anything'};
  await assert.rejects(registry(db,'another',request),/Denied/);
  const result=await registry(db,'owner',request);
  assert.deepEqual(result,[{id:'p',title:'Henry',cast:[{id:'r',name:'Rose',portrait:'',lines:0,appearances:0}]}]);
  data.author_story_project[0].created_by_id='different';
  assert.deepEqual(await registry(db,'owner',request),[]);
});

test('Use SCENORAMA descriptions once, keeping translated introductions and searchable looks',async()=>{
  const {matchesLook}=await import('../src/lib/scenoramaLodge.js');
  const list=[{...cast[0],description:'An actress'}];
  const room=prepareLodge('p',list);
  assert.equal(room.roles[0].intro,'An actress');
  room.roles[0].intro='Une actrice';
  room.options=[{id:'x',kind:'costume',name:'Robe',description:'Satin rouge',keywords:['soirée']}];
  const refreshed=prepareLodge('p',list,room);
  assert.equal(refreshed.roles[0].intro,'Une actrice');
  assert.ok(matchesLook(refreshed.options[0],'ROBE soiree rouge'));
  assert.ok(!matchesLook(refreshed.options[0],'robe verte'));
});
