import test from 'node:test';
import assert from 'node:assert/strict';
import { saveStudioRefreshSnapshot, consumeStudioRefreshSnapshot, restoreStudioDomSnapshot } from '../src/lib/studioRefresh.js';

test('Studio refresh keeps the script and title in their own project, revision and chapter', () => {
  let tick, raw, controls;
  const noop = () => {};
  globalThis.window = { scrollTo: noop, setTimeout: noop, setInterval(fn) { tick = fn; } };
  globalThis.document = {
    addEventListener: noop,
    querySelectorAll: selector => selector.startsWith('input,') ? controls : [],
  };
  globalThis.sessionStorage = { getItem: () => raw, setItem(k, value) { raw = value; }, removeItem: noop };
  class Field {
    constructor(tagName, key, value) {
      Object.assign(this, { tagName, key, value, nodeType: 1, type: tagName === 'INPUT' ? 'text' : 'textarea' });
    }
    getAttribute(name) { return name === 'data-refresh-key' ? this.key : null; }
    hasAttribute(name) { return !!this.getAttribute(name); }
    get value() { return this.text; }
    set value(value) { this.text = value; }
    dispatchEvent() {}
  }
  globalThis.HTMLInputElement = globalThis.HTMLTextAreaElement = Field;
  function open(id, project = 'A', version = 1, legacy = false) {
    const key = JSON.stringify(['scenorama-writing', project, version, id]);
    controls = [new Field('INPUT', legacy ? null : key + ':title', 'Chapter ' + id),
      new Field('TEXTAREA', legacy ? null : key + ':script', 'ACTE ' + id)];
    const parentElement = { children: controls };
    controls.forEach(field => { field.parentElement = parentElement; });
  }
  const values = () => controls.map(field => field.value);
  open(3);
  controls[1].value = 'Draft 3';
  saveStudioRefreshSnapshot();
  const snapshot = consumeStudioRefreshSnapshot();
  open(1);
  restoreStudioDomSnapshot(snapshot.dom);
  assert.deepEqual(values(), ['Chapter 1', 'ACTE 1']);
  open(4);
  tick();
  assert.deepEqual(values(), ['Chapter 4', 'ACTE 4']);
  for (const [project, version] of [['B', 1], ['A', 2]]) {
    open(3, project, version);
    tick();
    assert.deepEqual(values(), ['Chapter 3', 'ACTE 3']);
  }
  open(3);
  tick();
  assert.deepEqual(values(), ['Chapter 3', 'Draft 3']);
  controls[1].value = 'Edited';
  tick();
  assert.equal(controls[1].value, 'Edited');
  open(3, 'A', 1, true);
  saveStudioRefreshSnapshot();
  open(4);
  restoreStudioDomSnapshot(consumeStudioRefreshSnapshot().dom);
  assert.deepEqual(values(), ['Chapter 4', 'ACTE 4']);
  open(2, 'A', 1, true);
  saveStudioRefreshSnapshot();
  controls[0].value = '';
  restoreStudioDomSnapshot(consumeStudioRefreshSnapshot().dom);
  assert.equal(controls[0].value, 'Chapter 2');
});
