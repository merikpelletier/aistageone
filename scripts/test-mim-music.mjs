import test from 'node:test';
import assert from 'node:assert/strict';
import {musicOptions} from '../src/lib/mimMusic.js';
import {rightsContent} from '../src/lib/mimRights.js';
import {withAuthor,withoutAuthor} from '../src/lib/mimAuthor.js';

test('Existing MIM ambiences and rights stay unchanged without author tracks',()=>{
  assert.deepEqual(musicOptions(null),{tracks:[],builtins:true});
  assert.equal('musicUrls' in rightsContent({}),false);
  assert.deepEqual(rightsContent({appearance:{mimMusic:{builtins:false}}}),rightsContent({}));
});

test('MIM playlist retains order and credits across author settings and includes audio in rights checks',()=>{
  const tracks=['b','a'].map(title=>({url:'https://media.example/'+title+'.mp3',title,composer:'Artist',credits:'Studio'}));
  const mimMusic=musicOptions({builtins:false,tracks:[...tracks,null,tracks[0],{url:'javascript:void(0)'}]});
  assert.deepEqual(mimMusic,{tracks,builtins:false});
  const appearance=withoutAuthor(withAuthor({mimMusic,preset:'story'},{enabled:true}));
  assert.deepEqual(appearance,{mimMusic,preset:'story'});
  assert.deepEqual(rightsContent({appearance}).musicUrls,tracks.map(track=>track.url));
});
