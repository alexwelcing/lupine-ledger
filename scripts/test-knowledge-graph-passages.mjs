import test from 'node:test';
import assert from 'node:assert/strict';
import { readerPassage, scrollReaderPassage, reviewedPassageRoute } from '../src/readerPassage.js';

test('reviewed edge exposes only its own source-scoped passage route', () => {
  const edge = { source: 'article:formal-proof-ledger', passageAnchor: 'verdicts',
    articleRoute: '#/read/formal-proof-ledger?passage=verdicts', provenance: { confidence: 'extracted-reviewed' } };
  assert.equal(reviewedPassageRoute(edge), edge.articleRoute);
  assert.equal(readerPassage(edge.articleRoute), 'verdicts');
  assert.equal(reviewedPassageRoute({ ...edge, articleRoute: '#/read/another?passage=verdicts' }), null);
  assert.equal(reviewedPassageRoute({ ...edge, provenance: { confidence: 'suggested' } }), null);
  assert.equal(readerPassage('#/read/plain'), '');
  assert.equal(readerPassage('#/read/plain?passage=a%20b'), 'a b');
  assert.equal(readerPassage('#/read/ai-and-data#amendments'), 'amendments');
});

test('passage lookup uses only current article even with duplicate corpus IDs', () => {
  let scrolled = 0;
  const target = { id: 'verdicts', scrollIntoView: options => { scrolled++; assert.equal(options.block, 'start'); } };
  const body = { isConnected: true, querySelectorAll: selector => { assert.equal(selector, '[id]'); return [target]; } };
  const previous = globalThis.document;
  globalThis.document = { getElementById() { throw new Error('global corpus lookup forbidden'); } };
  try {
    assert.equal(scrollReaderPassage(body, 'verdicts'), true);
    assert.equal(scrollReaderPassage(body, 'missing'), false);
    assert.equal(scrollReaderPassage({ ...body, isConnected: false }, 'verdicts'), false);
    assert.equal(scrolled, 1);
  } finally { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; }
});

test('published contents IDs resolve only to a unique matching section of the same depth', () => {
  const scrolled = [];
  const heading = { id: 'web-amp-graphics', tagName: 'H3', textContent: 'Web & Graphics',
    scrollIntoView() { scrolled.push(this.id); } };
  const nodes = [heading];
  const body = { isConnected: true, querySelectorAll: () => nodes };
  const entry = { id: 'web-graphics', depth: 3, text: 'Web & Graphics' };
  assert.equal(scrollReaderPassage(body, entry.id, [entry]), true);
  assert.equal(scrollReaderPassage(body, entry.id, [{ ...entry, depth: 2 }]), false);
  assert.equal(scrollReaderPassage(body, entry.id, [entry, entry]), false);
  assert.equal(scrollReaderPassage(body, entry.id, [{ ...entry, text: 'Other' }]), false);
  nodes.push({ ...heading, id: 'duplicate' });
  assert.equal(scrollReaderPassage(body, entry.id, [entry]), false);
  nodes.push({ ...heading, id: entry.id });
  assert.equal(scrollReaderPassage(body, entry.id, [entry]), true);
  assert.deepEqual(scrolled, ['web-amp-graphics', 'web-graphics']);
});
