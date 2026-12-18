import test from 'node:test';
import assert from 'node:assert/strict';
import { setNovelPageNarration, serializeNovelBookContent } from '../src/lib/novelBookContent.js';

test('a narration changes only its own page, including late pages in long novels', () => {
  const original = Array.from({ length: 250 }, (_, index) => Object.freeze({
    html: '<p>Page ' + index + '</p>',
    audioUrl: 'https://example.test/old-' + index + '.mp3',
    manualBreakBefore: index % 3 === 0
  }));
  Object.freeze(original);
  let latest = original;
  for (let index = 0; index < original.length; index++) {
    latest = setNovelPageNarration(latest, index, 'https://example.test/new-' + index + '.mp3');
  }
  assert.equal(latest.length, 250);
  assert.equal(new Set(latest.map(page => page.audioUrl)).size, 250);
  assert.equal((serializeNovelBookContent(latest).match(/data-novel-audio-url=/g) || []).length, 250);
  assert.deepEqual(latest.map(({html, manualBreakBefore}) => ({html, manualBreakBefore})), original.map(({html, manualBreakBefore}) => ({html, manualBreakBefore})));
  assert.equal(original[249].audioUrl, 'https://example.test/old-249.mp3');
  assert.equal(latest[249].audioUrl, 'https://example.test/new-249.mp3');
});

test('replacing or removing a narration preserves every other page', () => {
  const pages = [{html:'A',audioUrl:'a'}, {html:'B',audioUrl:'b',manualBreakBefore:true}, {html:'C',audioUrl:'c'}];
  const updated = setNovelPageNarration(pages, 1, 'new-b');
  assert.equal(updated[0], pages[0]);
  assert.equal(updated[2], pages[2]);
  assert.deepEqual(updated[1], {html:'B',audioUrl:'new-b',manualBreakBefore:true});
  const removed = setNovelPageNarration(updated, 1, '');
  assert.equal(removed[1].audioUrl, '');
  assert.equal(removed[0], pages[0]);
  assert.equal(removed[2], pages[2]);
  assert.equal(setNovelPageNarration(pages, 3, 'x'), pages);
  assert.equal(setNovelPageNarration(pages, -1, 'x'), pages);
});

import { readFileSync } from 'node:fs';

test('page 49 retains its own narration after navigation to page 50', () => {
  const pages = Array.from({ length: 50 }, (_, index) => ({html:'Page '+(index+1), audioUrl:'audio-'+(index+1)}));
  const originIndex = 48;
  const currentIndex = 49;
  const updated = setNovelPageNarration(pages, originIndex, 'new-49');
  assert.equal(updated[originIndex].audioUrl, 'new-49');
  assert.equal(updated[currentIndex], pages[currentIndex]);
  assert.equal(updated[currentIndex].audioUrl, 'audio-50');
});

test('editor page navigation is not disabled by narration state', () => {
  const source = readFileSync(new URL('../src/components/NovelPageComposer.jsx', import.meta.url), 'utf8');
  const navigation = source.slice(source.indexOf('const handlePageChange ='), source.indexOf('const addPage ='));
  assert.ok(!navigation.includes('narrationOperationRef.current'));
  assert.ok(source.includes('disabled={activeIndex === 0 && !canNavigatePreviousChapter}'));
  assert.ok(source.includes('disabled={activeIndex >= pages.length - 1 && !canNavigateNextChapter}'));
  assert.ok(!/value=\{activeIndex\}\s+disabled=/.test(source));
});

 test('narration panel can be reopened or focused without an operation lock', () => {
  const source = readFileSync(new URL('../src/components/NovelPageComposer.jsx', import.meta.url), 'utf8');
  const open = source.slice(source.indexOf('const openTts ='), source.indexOf('const endNarrationOperation ='));
  assert.ok(!open.includes('beginNarrationOperation'));
  assert.ok(open.includes('setShowTts(true)'));
  assert.ok(source.includes('onClick={openTts} disabled={!narrationText || !!uploading || !!vaultType}'));
});

test('MIM fetches both fields used to select the paginated reader', async () => {
  const { readFile } = await import('node:fs/promises');
  const { usesNovelReader } = await import('../src/lib/novelBookContent.js');
  const player = await readFile(new URL('../src/components/mobile/MobileDossierPlayer.jsx', import.meta.url), 'utf8');
  const fields = player.match(/from\('dossier'\)\s*\.select\('([^']+)'\)/)[1].split(',');
  const project = row => Object.fromEntries(fields.map(key => [key, row[key]]));
  assert.equal(usesNovelReader(project({ category: 'Novels' })), true);
  assert.equal(usesNovelReader(project({ class: ' Nouvelles ' })), true);
  assert.equal(usesNovelReader(project({ category: 'Videos' })), false);
});
