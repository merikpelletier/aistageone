import test from 'node:test';
import assert from 'node:assert/strict';
import {fields,packProfile,profile,guideMarker,compileDNA,loadDNA,sectorOf} from '../src/lib/productionDNA.js';

const base={brand:'sckript',sector:'sets',kind:'file',name:'Terrasse',id:'12345678-abcd',language:'both',archived:false,usage_notes:'Entrevues',body:'private-marker',source_id:'private-path'};
const brief=rows=>compileDNA(rows,'sckript','fr');
test('Five sectors, graphics preserved, hidden and foreign entries excluded',()=>{
  assert.equal(Object.keys(fields).length,6);
  const rows=['graphics','motion','people','sets','visual','sound','messages','products','distribution'].map(sector=>({...base,sector}));
  const foreign=[{brand:'aistage'},{archived:true},{language:'en'}].map(p=>({...base,...p}));
  const result=brief([...rows,...foreign]);
  assert.deepEqual(result.resources.map(x=>x.sector),['visual','motion','people','sets','visual','sound']);
  assert.equal(sectorOf('graphics'),'visual');
  assert.ok(!JSON.stringify(result).includes('private-'));
  assert.match(result.direction.pillars,/SOUTIEN/);
  assert.deepEqual(compileDNA(rows,'leplateau','fr').direction,{});
});
test('Profile fields, rights, opt-out and general direction',()=>{
  assert.equal(profile(base).notes,'Entrevues');
  const clip={...base,sector:'motion',usage_notes:packProfile({duration:'5 s',placement:'Fin',notes:'Intégral'})};
  const custom={...base,sector:'visual',kind:'rule',usage_notes:guideMarker,body:'{"voice":"ton direct"}'};
  const dna=brief([clip,custom,{...base,usage_notes:packProfile({excluded:true})},{...base,kind:'rule',body:'De jour'}]);
  assert.equal(dna.resources.length,1);
  assert.equal(dna.resources[0].attributes.placement,'Fin');
  assert.equal(dna.resources[0].usage,'Intégral');
  assert.deepEqual(dna.direction,{voice:'ton direct'});
  assert.equal(dna.rules[0].rule,'De jour');
});
test('Only eligible media can acquire an executable ID',()=>{
  const row={...base,kind:'media'};
  assert.equal(brief([row]).resources.length,0);
  const media=[{id:row.source_id,authorized:true}];
  assert.equal(compileDNA([row],row.brand,'fr',media).resources[0].media_id,row.source_id);
  media[0].authorized=false;
  assert.equal(compileDNA([row],row.brand,'fr',media).resources.length,0);
});
test('Read all pages, stop before AI on read failure',async()=>{
  const query={from(){return this},select(){return this},eq(){return this},in(){return this},order(){return this},range(start){return {data:Array(start?1:200).fill(base)}}};
  assert.equal((await loadDNA(query,'sckript','fr')).resources.length,201);
  query.range=()=>({error:Error('denied')});
  await assert.rejects(loadDNA(query,'sckript','fr'),/denied/);
});
