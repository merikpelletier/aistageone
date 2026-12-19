import test from 'node:test';
import assert from 'node:assert/strict';
import {actorDefaults,authorizedActors,shootVoice,voicePatch} from '../src/lib/actorVoice.js';

const samples={fr:{name:'Nina',text:'Bonjour',url:'fr.mp3'},en:{name:'Nina',text:'Hello',url:'en.mp3'},direction:'Warm, slow'};
const asset={id:'actor',owner_id:'author',actor_details:{studioVoices:samples}};
test('bilingual Actor voice carries the matching reference and transcript into FotoPlay',()=>{
  const draft=actorDefaults({},asset);
  assert.equal(draft.voice,'custom:replicate');
  assert.equal(draft.voice_sample_url_fr,'fr.mp3');
  assert.equal(draft.voice_sample_text_fr,'Bonjour');
  assert.equal(draft.voice_sample_url,'en.mp3');
  assert.equal(draft.voice_sample_text,'Hello');
  assert.equal(shootVoice(asset),'Warm, slow');
  assert.equal(voicePatch(null).voice_sample_url_fr,'');
  assert.equal(actorDefaults(draft,{}).voice,'');
  assert.equal(asset.actor_details.studioVoices.fr.name,'Nina');
});
test('preserve project overrides, pilot voices and legacy assets',()=>{
  for(const draft of [{voice:'Rachel'},{voice_id:'pilot'},{voice_sample_url_fr:'existing'}])
    assert.deepEqual(actorDefaults(draft,asset),{});
  assert.deepEqual(actorDefaults({},{}),{});
  assert.equal(shootVoice({}),'');
});
test('import only for owner, admin and unexpired licenses, including when lookup fails',async()=>{
  const rows=[asset];
  for(const user of [{id:'author'},{id:'admin',role:'admin'}])
    assert.equal((await authorizedActors({},user,rows))[0],asset);
  const user={id:'buyer'};
  assert.equal((await authorizedActors({},user,rows))[0].actor_details,null);
  for(const expiry of [null,'2000-01-01','invalid','2099-01-01']){
    const db={from(){return this},select(){return this},eq(){return this},in(){return {data:[{asset_id:'actor',expiration_date:expiry}]}}};
    const [row]=await authorizedActors(db,user,rows);
    assert.equal(Boolean(row.actor_details),expiry===null||expiry==='2099-01-01');
  }
});
