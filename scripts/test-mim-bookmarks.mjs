import test from 'node:test';
import assert from 'node:assert/strict';
import {mimLocations,findPosition} from '../src/lib/mimLocations.js';

test('MIM positions use stable chapter IDs, skip hidden pages and never guess a missing sheet',()=>{
  const pages=[{id:'menu',page_type:'index'},{id:'hidden',is_hidden_from_public:true},
    {id:'c1',page_type:'text',title:'Avant'},{id:'c2',page_type:'text',title:'Après'}];
  const locations=mimLocations(pages,{class:'Nouvelles'},'Page');
  assert.equal(locations.length,2);
  const saved={chapter:'c2',sheet:0};
  assert.equal(findPosition(locations,saved).label,'Après · Page 2');
  assert.equal(findPosition(locations,{...saved,sheet:1}),null);
  assert.equal(findPosition(locations,{...saved,chapter:'hidden'}),null);
  assert.equal(findPosition(locations,null),null);
  const reordered=mimLocations(pages.reverse(),{class:'Novels'},'Page');
  assert.equal(findPosition(reordered,saved).label,'Après · Page 1');
});
