import test from 'node:test';
import assert from 'node:assert/strict';
import { splitDossierPages, parseDossierEditorialContent, buildDossierEditorialContent } from '../src/lib/dossierEditorial.js';

test('MIM separates editorial sheets from chapters and preserves order and bilingual media', () => {
  const data = { enText:'Story', frText:'Histoire', enAudioUrl:'en.mp3', frAudioUrl:'fr.mp3' };
  const editorial = { page_type:'editorial_presentation', content:buildDossierEditorialContent(data), images:['cover.jpg'] };
  const chapters = [{ page_type:'text', id:2 }, { page_type:'video', id:1 }];
  const result = splitDossierPages([{...editorial, is_hidden_from_public:true}, editorial, ...chapters, {...editorial}]);
  assert.deepEqual(result.pages, chapters);
  assert.equal(result.editorial, editorial);
  assert.deepEqual(parseDossierEditorialContent(result.editorial.content), data);
});

test('MIM never exposes hidden sheets, and a sheet alone is not a readable chapter', () => {
  const sheet = {page_type:'editorial_presentation'};
  assert.equal(splitDossierPages([{...sheet,is_hidden_from_public:true}]).editorial, undefined);
  assert.deepEqual(splitDossierPages([sheet]).pages, []);
  assert.deepEqual(splitDossierPages(), {pages:[],editorial:undefined});
});
