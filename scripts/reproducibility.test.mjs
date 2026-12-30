#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readReplay, RECORD_NAME, REPLAY_ID } from './public-replay.mjs';
import { fingerprint, local } from './check-pages.mjs';
import { contentSourceSnapshot } from './content-provenance.mjs';
import { normalizeOntology } from './build-ontology.mjs';
import { checkLeanBreakdown, leanBreakdownSentence } from './lean-breakdown.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath) => fs.readFileSync(path.join(ROOT, relativePath), 'utf8');

test('canonical npm test builds dist before post-build checks', () => {
  const packageJson = JSON.parse(read('package.json'));
  const { scripts } = packageJson;
  assert.equal(scripts.pretest, undefined, 'avoid rebuilding dist via a lifecycle hook');
  assert.equal(scripts.test, 'npm run build && npm run test:dist');
  assert.match(scripts['test:dist'], /node --test /);
  assert.doesNotMatch(scripts['test:dist'], /npm run (?:pages:)?build|node scripts\/build\.js/);
});

test('ontology provenance is portable and its content hashes verify', () => {
  const provenance = read('content/ontology/PROVENANCE.sha256');
  const lines = provenance.trimEnd().split('\n');

  assert.equal(lines.length, 2);
  assert.doesNotMatch(provenance, /(?:^|\s)\/(?:home|Users)\//m);
  assert.match(lines[1], /^# source: Lupine ontology export \(compiled \d{4}-\d{2}-\d{2} with AI assistance; .+\)$/);

  for (const line of lines.slice(0, 1)) {
    const match = line.match(/^([a-f0-9]{64})  (content\/ontology\/.+)$/);
    assert.ok(match, `invalid provenance hash line: ${line}`);
    const [, expectedHash, relativePath] = match;
    const actualHash = createHash('sha256').update(fs.readFileSync(path.join(ROOT, relativePath))).digest('hex');
    assert.equal(actualHash, expectedHash, `${relativePath} hash does not match provenance`);
  }
});

test('ontology formal-proof inventory matches the current Lean evidence plane', () => {
  const ontology = JSON.parse(read('content/ontology/lupine-ontology.json'));
  const generated = JSON.parse(read('content/ontology/lean-count.json'));
  const formalProof = normalizeOntology(ontology).nodes.find((node) => node.id === 'formalProof:FP1');

  assert.equal(ontology.formalProof.inventorySource, 'content/ontology/lean-count.json');
  assert.equal(ontology.formalProof.theorems, undefined);
  assert.equal(formalProof.theorems, generated.count);
  assert.equal(formalProof.inventoryAsOf, generated.counted_at);
  assert.equal(formalProof.sorryCount, 0);
  assert.equal(generated.zero_sorry, true);
  assert.deepEqual(formalProof.inventoryBreakdown, generated.breakdown);
});

test('the generated Lean breakdown is checked and rendered beside the total, never typed', () => {
  const generated = JSON.parse(read('content/ontology/lean-count.json'));
  const breakdown = checkLeanBreakdown(generated.breakdown, generated.count);
  const sentence = leanBreakdownSentence(breakdown);
  assert.match(sentence, new RegExp(`Of these, ${breakdown.single_tactic_checks.total} are closed by a single`));
  assert.match(sentence, new RegExp(`${breakdown.native_decide.declarations} use native_decide`));
  assert.match(sentence, /not how much physics is validated/);

  const page = read('dist/reports/working-papers.html');
  assert.ok(page.includes(`held ${generated.count} theorem/lemma declarations on ${generated.counted_at}. ${sentence}`));
  assert.doesNotMatch(read('src/reports/working-papers.html'), /Of these, \d/, 'the source page must use the placeholder');
  assert.doesNotMatch(page, /\{\{LEAN_/);

  const broken = structuredClone(generated.breakdown);
  broken.single_tactic_checks.total += 1;
  assert.throws(() => checkLeanBreakdown(broken, generated.count), /does not equal the sum/);
  assert.throws(() => checkLeanBreakdown(undefined, generated.count), /missing/);
  assert.equal(leanBreakdownSentence({ ...breakdown, registry_grades: null }).includes('registry'), false);
});


test('content export provenance retains its own clock and dirty source identity', () => {
  const source = { repo: 'lupine-rhizo', commit: 'a'.repeat(40), dirty: true, generator: 'export.mjs' };
  const original = { generatedAt: '2026-10-08T05:26:57.098Z', source };
  const manifest = { generatedAt: '2026-10-17T18:00:00.000Z', sourceSnapshot: contentSourceSnapshot(original) };
  assert.deepEqual(manifest.sourceSnapshot, { exportedAt: original.generatedAt, source });
  assert.notEqual(manifest.sourceSnapshot.exportedAt, manifest.generatedAt);
  assert.equal(contentSourceSnapshot({ source: {} }).exportedAt, null);
  assert.equal(contentSourceSnapshot({ source: {} }).source.dirty, null);
  assert.equal(contentSourceSnapshot(null), null);
});

test('reader sources bind the exported articles to the reviewed Rhizo revision', () => {
  const manifest = JSON.parse(read('content/latest/manifest.json'));
  const index = JSON.parse(read('dist/data/library.json'));
  assert.equal(manifest.source.dirty, false);
  assert.equal(index.sourceSnapshot.source.commit, manifest.source.commit);
  assert.equal(index.articles.length, manifest.files.length);
  const files = new Map(manifest.files.map(file => [file.bundleSource, file]));
  for (const item of index.articles) {
    const file = files.get(item.source);
    const page = JSON.parse(read('dist/data/' + item.id + '.json'));
    const expected = 'https://github.com/alexwelcing/lupine-rhizo/blob/' + manifest.source.commit +
      '/' + file.source.split('/').map(encodeURIComponent).join('/');
    assert.equal(item.sourceUrl, expected);
    assert.equal(page.sourceUrl, expected);
    assert.equal(item.sourceSha256, file.sha256);
    assert.equal(page.sourceSha256, createHash('sha256').update(read('content/latest/' + item.source)).digest('hex'));
  }
});

test('all eight corrections lead to the replay, aggregate and seven pinned source links', () => {
  const raw = read('dist/data/' + RECORD_NAME);
  assert.throws(() => readReplay(raw + ' '), /Unexpected public replay/);
  const page = JSON.parse(read('dist/data/' + REPLAY_ID + '.json'));
  const { replay, html } = page;
  assert.equal(replay.recordSha256, createHash('sha256').update(raw).digest('hex'));
  assert.equal(replay.inputRevision, 'fea2af7c89a5ea77d8c067414ae96be1f3949e47');
  assert.ok(html.includes('href="' + replay.record + '"'));
  assert.ok(html.includes('href="' + replay.verifier + '"'));
  assert.match(replay.verifier, /\/d1f8e7ecfae0a84fd853ac4fe31d9897af13b112\/tools\/verify_public_replays.py$/);
  assert.match(html, /projected count falls from 558 to 154/);
  assert.match(html, /No elapsed time or cost/);
  assert.match(html, /AI-assisted retrospective analysis/);
  assert.equal(new Set(replay.inputs.map(i => i.path)).size, 7);
  for (const input of replay.inputs) {
    assert.equal(input.sha256, JSON.parse(raw).input_sha256[input.path]);
    assert.equal(input.url, 'https://github.com/alexwelcing/lupine-rhizo/blob/' + replay.inputRevision + '/' + input.path);
    assert.ok(html.includes('href="' + input.url + '"') && html.includes(input.sha256));
    assert.ok(!fs.existsSync(path.join(ROOT, 'dist', input.path)));
  }
  const corpus = JSON.parse(read('dist/data/corpus.json')).articles;
  const corrected = corpus.filter(a => a.lang === 'en' && a.id.startsWith('savings-'));
  assert.equal(corrected.length, 8);
  for (const a of corrected) {
    const direct = JSON.parse(read('dist/data/' + a.id + '.json'));
    assert.equal(a.html, direct.html);
    assert.match(a.html, /Editorial correction · 28 December 2026/);
    assert.ok(a.html.includes('href="#/read/' + REPLAY_ID + '"'));
    assert.match(a.html, /measured or compounded savings from shared selections are withdrawn/);
  }
  for (const file of ['llms.txt', 'llms-full.txt', 'sitemap.xml', 'data/search-index.json']) {
    assert.ok(read('dist/' + file).includes(REPLAY_ID), file);
  }
  assert.match(read('dist/reports/working-papers.html'), /historical IMMI draft notice/);
});

test('Pages fingerprint catches stale releases and changed files even under the correct index', async () => {
  const { version } = JSON.parse(local('/data/library.json'));
  const expected = await fingerprint(local, version);
  assert.equal((await fingerprint(local, version)).fingerprint, expected.fingerprint);
  await assert.rejects(fingerprint(local, 'stale'), /Unexpected Library revision/);
  for (const file of ['/data/savings-dft-systems.json', '/data/' + RECORD_NAME, '/data/corpus.json',
    '/data/conjecture-ledger.json', '/data/hyp-cross-mlip-orthogonal-errors.json', '/data/changelog.json']) {
    const altered = await fingerprint(path => path === file ? Buffer.from('stale') : local(path), version);
    assert.notEqual(altered.fingerprint, expected.fingerprint);
  }
});

test('relative implementation links open their pinned source, archived drafts open the warning', () => {
  const { articles, sourceSnapshot } = JSON.parse(read('dist/data/library.json'));
  const root = 'https://github.com/alexwelcing/lupine-rhizo/blob/' + sourceSnapshot.source.commit + '/';
  for (const [id, paths] of Object.entries({
    'error-geometry-objects': ['glim-think/src/research/observedManifoldMatrix.ts', 'glim-think/src/research/elasticManifold.ts'],
    'ai-and-data': ['glim-think/docs/model-operations.md', '.github/workflows/glim-think-evolver.yml'],
  })) {
    const { html } = JSON.parse(read('dist/data/' + id + '.json'));
    for (const path of paths) assert.ok(html.includes('href="' + root + path + '"'), path);
    assert.ok(articles.some(a => a.id === id));
    assert.doesNotMatch(html, /href="\.\.\//);
  }
  const archive = JSON.parse(read('dist/data/research-evolution.json'));
  assert.ok(archive.html.includes('href="/reports/working-papers.html#causal-geometry"'));
  assert.doesNotMatch(archive.html, /href="[^"]*grand_finale_gcp/);
});
