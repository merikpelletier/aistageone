import test from 'node:test';
import assert from 'node:assert/strict';
import { profileDraft, profileFields, publicProfile, translateProfile } from '../src/lib/memberProfileTranslations.js';

const en = { title: 'Content Director', bio: 'My story.' };
const fr = { title: 'Directeur de contenu', bio: 'Mon histoire.' };

test('legacy profiles display unchanged in both languages', () => {
  for (const lang of ['fr', 'en']) {
    assert.equal(publicProfile(en, lang), en);
    assert.equal(publicProfile(undefined, lang), undefined);
  }
});

for (const source of ['en', 'fr']) {
  const target = source === 'en' ? 'fr' : 'en';
  const versions = { en, fr };
  test(source + ' profile survives save, reload and translation edit', async () => {
    const draft = profileDraft(versions[source], source);
    const translated = await translateProfile({ functions: { invoke: async (fn, {body}) => {
      assert.equal(fn, 'invoke-llm');
      assert.deepEqual(JSON.parse(body.prompt), {source_language:source, target_language:target, ...versions[source]});
      return {data:{text:JSON.stringify(versions[target])}};
    } } }, draft, source);
    const saved = { ...profileFields(translated), images:['photo'], display_name:'Author' };
    const reloaded = profileDraft(saved, target);
    assert.deepEqual(reloaded, translated);
    for (const lang of ['fr','en']) {
      const view = publicProfile(saved, lang);
      assert.equal(view.title, versions[lang].title);
      assert.equal(view.bio, versions[lang].bio);
      assert.equal(view.display_name, 'Author');
      assert.deepEqual(view.images, ['photo']);
    }
    reloaded[target].bio = 'Edited';
    assert.equal(profileFields(reloaded).bio, versions[source].bio);
    assert.equal(publicProfile(saved, target).bio, versions[target].bio);
  });
}
test('missing translations fall back field by field without populating the editor', () => {
  const saved = profileFields({source:'en', en, fr:{title:fr.title,bio:''}});
  assert.equal(publicProfile(saved,'fr').bio,en.bio);
  assert.equal(publicProfile(saved,'fr').title,fr.title);
  assert.equal(profileDraft(saved,'fr').fr.bio,'');
});
test('a partial or failed translation preserves both drafts', async () => {
  const draft = {source:'en',en,fr};
  const before = structuredClone(draft);
  for(const result of [{data:{title:'Only'}},{error:Error('offline')},{data:'invalid'}]){
    await assert.rejects(translateProfile({functions:{invoke:async()=>result}},draft,'en'));
    assert.deepEqual(draft,before);
  }
});
test('translating only the title preserves a manually entered bio', async () => {
  const draft = {source:'en',en:{title:en.title,bio:''},fr:{title:'',bio:fr.bio}};
  const next = await translateProfile({functions:{invoke:async()=>({data:{title:fr.title}})}},draft,'en');
  assert.deepEqual(next.fr, fr);
});

test('an English bio opens as the original on the French platform', async () => {
  const original = { title: 'Content Director', bio: 'I am a creator working in media.' };
  const draft = profileDraft(original, 'fr');
  assert.equal(draft.source, 'en');
  assert.deepEqual(draft.en, original);
  const client = {functions:{invoke:async (_, {body}) => {
    assert.match(body.instructions, /English into natural Canadian French/);
    return {data:'```json\n'+JSON.stringify(fr)+'\n```'};
  }}};
  const result = await translateProfile(client, draft, draft.source);
  assert.deepEqual(result.en, original);
  assert.deepEqual(result.fr, fr);
  const record = profileFields(result);
  assert.deepEqual(profileDraft(record,'fr'),result);
  assert.deepEqual(profileDraft(record,'en'),result);
});
test('source language correction keeps both texts and works after a previous save', async () => {
  const {relabelOriginal} = await import('../src/lib/memberProfileTranslations.js');
  const wrong = profileDraft({...en,profile_translations:{source:'fr',en:fr}},'en');
  const corrected = relabelOriginal(wrong,'en');
  assert.deepEqual(corrected,{source:'en',en,fr});
  assert.deepEqual(profileDraft(profileFields(corrected),'fr'),corrected);
  assert.deepEqual(relabelOriginal(corrected,'fr'),wrong);
});
test('when only the second panel has text, reopening uses it as the source', () => {
  const draft=profileDraft({profile_translations:{source:'fr',en}},'fr');
  assert.equal(draft.source,'en');
  assert.deepEqual(draft.en,en);
  assert.equal(profileDraft({bio:'Je crée des films.'},'en').source,'fr');
});
