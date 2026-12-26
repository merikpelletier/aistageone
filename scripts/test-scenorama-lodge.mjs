import test from 'node:test';
import assert from 'node:assert/strict';
import {lodgeCast,prepareLodge,lodgeMedia} from '../src/lib/scenoramaLodge.js';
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
test('Keep options and producer overrides bound by role ID when cast order changes',()=>{
  const existing=prepareLodge('p',cast);
  existing.roles[0].options.push({id:'1',kind:'costume',name:'Velvet'});
  existing.roles[0].portrait='custom';
  existing.roles[0].customPortrait=true;
  const next=prepareLodge('p',[cast[1],cast[0]],existing);
  assert.equal(next.roles[1].options[0].name,'Velvet');
  assert.equal(next.roles[1].portrait,'custom');
  assert.equal(next.roles[0].options.length,0);
  assert.equal(prepareLodge('p',[cast[0]],next).roles[1].playable,false);
});
test('Round trip through dossier appearance preserves music, theme and dressing room. Check every distinct media URL',()=>{
  const room=prepareLodge('p',cast);
  room.ambience='https://example.test/sound.mp3';
  room.backdrop='https://example.test/set.jpg';
  room.roles[0].options.push({image:url},{image:'https://example.test/hat.png'});
  const appearance=JSON.parse(JSON.stringify(withAuthor({preset:'story',mimMusic:{tracks:[]},scenoramaLodge:room},{enabled:false})));
  assert.deepEqual(appearance.scenoramaLodge,room);
  assert.equal(appearance.preset,'story');
  assert.deepEqual(appearance.mimMusic.tracks,[]);
  assert.deepEqual(rightsContent({appearance}).lodgeUrls,lodgeMedia(room));
  assert.equal(lodgeMedia(room).length,4);
  assert.deepEqual(rightsContent({appearance:{scenoramaLodge:{}}}),rightsContent({}));
});
