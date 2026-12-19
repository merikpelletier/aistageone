import test from 'node:test';
import assert from 'node:assert/strict';
import { DIGITAL_PROPERTIES, getProperty, propertyForHost, propertyPrefix, scopeLandingQuery, unScopeLandingRecords, scopeSectionKey, defaultPropertyLanding, brandTheme, propertyContactPayload, readPropertyContact, contactMarker } from '../src/lib/digitalProperties.js';
test('brand hosts are exact and existing platform hosts stay independent',()=>{
  for(const host of ['sckriptmedia.com','www.sckriptmedia.com','SCKRIPTMEDIA.COM'])assert.equal(propertyForHost(host).key,'sckript');
  assert.equal(propertyForHost('thinkdrag.com').key,'thinkdrag');
  for(const host of ['aistage.one','plateau-ia.ca','sckript.com','www.sckript.com','sckriptmedia.com.example.org','sckript.com.example.org'])assert.equal(propertyForHost(host),undefined);
});
test('property records are disjoint, valid, bilingual and do not enable main signup forms',()=>{
  const ids=new Set();
  for(const p of DIGITAL_PROPERTIES){
    const {sections,items}=defaultPropertyLanding(p.key);
    assert.ok(sections.some(s=>s.section_key==='brand_theme'));
    assert.ok(!sections.some(s=>['forms','pre_register','join_team'].includes(s.section_key)));
    assert.ok(sections.find(s=>s.section_key==='hero').fr_content.title);
    for(const row of [...sections,...items]){
      assert.match(row.id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-8[a-f0-9]{3}-[a-f0-9]{12}$/);
      assert.ok(!ids.has(row.id));ids.add(row.id);
      const scoped={...row,section_key:scopeSectionKey(p.key,row.section_key)};
      assert.ok(scoped.section_key.startsWith(propertyPrefix(p.key)));
      assert.deepEqual(unScopeLandingRecords([scoped],p.key),[row]);
    }
  }
});
test('query filters keep the primary landing separate',()=>{
  const query={like:(...args)=>args,not:(...args)=>args};
  assert.deepEqual(scopeLandingQuery(query,''),['section_key','like','property:%']);
  assert.deepEqual(scopeLandingQuery(query,'sckript'),['section_key','property:sckript:%']);
});
test('brand color values fall back safely',()=>{
  const p=getProperty('cochon-savant');
  assert.equal(brandTheme(p,{title:'invalid'}).background,p.colors[0]);
  assert.equal(brandTheme(p,{title:'#abcdef'}).background,'#abcdef');
});

test('every seeded section and item explicitly includes non-null French JSON, including mixed bulk rows',()=>{
  for(const p of DIGITAL_PROPERTIES){
    const {sections,items}=defaultPropertyLanding(p.key);
    for(const row of [...sections,...items]){
      assert.ok(Object.hasOwn(row,'fr_content'),row.section_key);
      assert.ok(row.fr_content && typeof row.fr_content==='object' && !Array.isArray(row.fr_content),row.section_key);
    }
    assert.deepEqual(sections.find(s=>s.section_key==='brand_theme').fr_content,{});
    if(p.key==='sckript')assert.ok(items.filter(i=>i.section_key==='studio_tools').every(i=>Object.hasOwn(i,'fr_content')));
  }
});

test('contact configuration and intake stay isolated by property',()=>{
  for(const p of DIGITAL_PROPERTIES){const contact=defaultPropertyLanding(p.key).sections.find(s=>s.section_key==='contact');assert.ok(contact.is_active&&contact.fr_content.title);const row=propertyContactPayload(p.key,{name:' Test ',email:'test@example.com',subject:'Question',company:'Example',message:'Hello'});assert.equal(row.role_interest,contactMarker(p.key));assert.equal(row.name,'Test');assert.deepEqual(readPropertyContact(row),{subject:'Question',company:'Example',message:'Hello'});}
  assert.throws(()=>propertyContactPayload('unknown',{name:'A',email:'a@b.co',subject:'x',message:'x'}));assert.throws(()=>propertyContactPayload('sckript',{name:'A',email:'invalid',subject:'x',message:'x'}));
});

import { mimSections, missingMimSections } from '../src/lib/mimLanding.js';
import { localizeLandingRecord } from '../src/lib/landingFrench.js';
test('official MIM sections start hidden, bilingual and never overwrite an existing edition',()=>{
  assert.deepEqual(missingMimSections([],''),mimSections);
  for(const property of DIGITAL_PROPERTIES) assert.deepEqual(missingMimSections([],property.key),[]);
  assert.deepEqual(missingMimSections([{section_key:'mim',title:'Custom'}],''),[mimSections[1]]);
  assert.deepEqual(missingMimSections(mimSections,''),[]);
  for(const section of mimSections){
    assert.equal(section.is_active,false);
    const fr=localizeLandingRecord(section,'fr');
    assert.equal(fr.title,section.fr_content.title);
    assert.notEqual(fr.body,section.body);
    assert.equal(fr.button_1_url,'#pre-register');
  }
});

import { mimLandingMedia } from '../src/lib/mimLanding.js';
test('MIM and microcommunity posters render independently in both languages without replacing primary media',()=>{
  for(const section of mimSections){
    const item={...section,media_url:null,poster_url:'poster.png'};
    for(const language of ['en','fr']){
      const media=mimLandingMedia(localizeLandingRecord(item,language),language);
      assert.equal(media.media_url,'poster.png');
      assert.equal(media.media_type,'image');
    }
    const localized={...item,fr_content:{poster_url:'fr.png'}};
    assert.equal(mimLandingMedia(localized,'fr').media_url,'fr.png');
    assert.equal(mimLandingMedia(localized,'en').media_url,'poster.png');
    const video=mimLandingMedia({...localized,media_type:'video',media_url:'movie.mp4'},'fr');
    assert.equal(video.media_type,'video');
    assert.equal(video.media_url,'movie.mp4');
    assert.equal(video.poster_url,'fr.png');
    assert.equal(mimLandingMedia({...item,media_url:'photo.jpg'},'en').media_url,'photo.jpg');
    assert.equal(mimLandingMedia(section,'fr'),null);
  }
});

import { landingMediaDraft } from '../src/lib/mimLanding.js';
test('MIM image editors recover older posters into a single editable image in either language',()=>{
  const source={section_key:'microcommunities',media_type:'image',poster_url:'en.png',fr_content:{poster_url:'fr.png'}};
  assert.equal(landingMediaDraft(source).media_url,'en.png');
  assert.equal(landingMediaDraft(source,true).media_url,'fr.png');
  assert.equal(landingMediaDraft(source).poster_url,'');
  assert.equal(landingMediaDraft({...source,media_url:'primary.png'}).media_url,'primary.png');
  assert.equal(landingMediaDraft({...source,media_type:'video'}).poster_url,'en.png');
  assert.equal(landingMediaDraft({...source,section_key:'hero'}).poster_url,'en.png');
  assert.equal(source.poster_url,'en.png');
});
