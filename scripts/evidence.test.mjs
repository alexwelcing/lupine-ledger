import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { readAlloy, evidenceCatalog, editorialCorrection } from './evidence.mjs';
import { readReplay } from './public-replay.mjs';
import { fingerprint, local } from './check-pages.mjs';
import { createPublicSearch } from '../src/publicSearch.js';

const json = path => JSON.parse(local(path));
const catalog = json('/data/evidence.v1.json');
const manifest = json('/data/library.json');
const index = json('/data/search-index.json');
const html = local('/evidence/').toString();
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('the FCC replay is a separate pinned public record and the December aggregate stays intact', () => {
  const [alloy, december] = catalog.replays;
  assert.equal(catalog.schema, 'lupine.library-evidence.v1');
  assert.deepEqual(catalog, evidenceCatalog(manifest, readAlloy(), readReplay()));
  assert.equal(alloy.id, 'FCC-ALLOY-01');
  assert.equal(alloy.revision, '7bb1684d64dd654eb5e7996e0189f956217203ab');
  assert.equal(alloy.recordSha256, '6b9aef5668513330b17b01e5535f711dd40a308b75caa85a823ea31e015617ff');
  const bytes = local('/data/fcc-alloy-01.v1.json');
  assert.throws(() => readAlloy(bytes + ' '), /Unexpected FCC/);
  assert.equal(sha(bytes), alloy.recordSha256);
  const summary = JSON.parse(bytes);
  assert.equal(summary.input_list_sha256, alloy.inputListSha256);
  assert.equal(summary.freeze, alloy.protocolRevision);
  assert.equal(summary.archive, alloy.archiveRevision);
  assert.equal(summary.increase_against_both_DFT.length, 0);
  assert.deepEqual(summary.OpenMX.both_positive_under_stress, ['chgnet']);
  assert.equal(december.recordSha256, sha(readReplay().bytes));
  assert.equal(december.article, 'https://github.com/alexwelcing/lupine-rhizo/blob/' +
    december.revision + '/docs/releases/replay-2026-12-28.md');
  assert.equal(december.inputs.length, 7);
  assert.notEqual(december.inputRevision, december.revision);
  for (const r of catalog.replays) {
    assert.ok(r.verifier.includes('/blob/' + r.revision + '/'));
    assert.ok(html.includes(r.verifierSha256) && html.includes(r.recordSha256));
    assert.ok(html.includes(r.commands.join('\n')));
  }
  for (const path of ['replication', 'data/candidates','tools/verify_public_replays.py']) {
    assert.ok(!existsSync(new URL('../dist/' + path, import.meta.url)));
  }
});

test('the elastic correction keeps its signed values, prior article and distinct archive and audit pins', () => {
  const id = 'hyp-cross-mlip-orthogonal-errors';
  const page = json('/data/' + id + '.json');
  const ledger = json('/data/conjecture-ledger.json');
  const rhizo = 'https://github.com/alexwelcing/lupine-rhizo/';
  const archive = rhizo + 'blob/067609a577c7006252486d2a8ac24d178a835b8e/';
  const snapshot = manifest.sourceSnapshot.source.commit;
  for (const list of [manifest, catalog, index]) {
    assert.equal(list.articles.find(a => a.id === id).status, 'self-corrected');
  }
  assert.match(page.html, /Self-corrected on 29 December 2026/);
  assert.match(page.html, /We withdraw that interpretation/);
  assert.match(ledger.html, /Cross-MLIP orthogonal error modes<\/a><\/td>\s*<td[^>]*><strong>Self-corrected/);
  assert.equal(ledger.html.split('href="#/read/' + id + '"').length - 1, 2);
  for (const value of ['+0.998584', '−0.397801', '+0.782522']) {
    assert.ok(page.html.includes(value) && ledger.html.includes(value), value);
  }
  for (const file of ['docs/conjectures/cross-mlip-orthogonal-errors.md',
    'replication/error-geometry/data/anchors/mace_results.json',
    'replication/error-geometry/data/anchors/chgnet_results.json',
    'archive/2026-07-01/mlip_immi/cross_mlip_alignment_ingest.json']) {
    assert.ok(page.html.includes('href="' + archive + file + '"'), file);
  }
  assert.ok(page.html.includes('href="' + rhizo + 'blob/' + snapshot + '/docs/science/elastic-cohorts.md"'));
  assert.ok(json('/data/changelog.json').html.includes('href="' + rhizo + 'tree/' + snapshot + '/replication/alloy-lattice"'));
});

test('matched geometry links stay outside the arithmetic replay and its downloads', () => {
  const card = html.match(/<article id="fcc-alloy-01">([\s\S]*?)<\/article>/)[1];
  const [replay, geometry] = card.split('<aside class="geometry"');
  assert.match(replay, /Verify offline/);
  assert.doesNotMatch(replay + JSON.stringify(catalog), /lupi\.live/);
  assert.match(geometry, /54 Co and 54 Ni atoms on the same 108 ideal FCC sites/);
  assert.match(geometry, /separate from the replay/);
  assert.match(geometry, /no historical DFT coordinates, relaxed structures or force data/);
  assert.match(geometry, /<noscript>.*needs JavaScript/);
  assert.deepEqual([...geometry.matchAll(/href="([^"]+)"/g)].map(m => m[1]), [
    'https://lupi.live/?sample=fcc-alloy-01',
    'https://lupi.live/gallery/research/fcc-alloy-01/provenance.json',
  ]);
});

test('all source identities and verdicts survive, editorial scope stays distinct and searchable', () => {
  const bundle = JSON.parse(readFileSync(new URL('../content/latest/manifest.json', import.meta.url)));
  assert.deepEqual(catalog.articles.map(a => a.id), bundle.catalog.entries.map(a => a.id));
  assert.equal(catalog.articles.length, manifest.articles.length);
  const notices = catalog.articles.filter(a => a.editorialCorrection);
  assert.equal(notices.length, 8);
  for (const [i, a] of catalog.articles.entries()) {
    const entry = bundle.catalog.entries[i];
    const page = json('/data/' + a.id + '.json');
    assert.equal(a.status, entry.status || null);
    assert.equal(a.sourceUrl, page.sourceUrl);
    assert.equal(a.sourceSha256, page.sourceSha256);
    assert.equal(a.json, 'https://library.lupine.science/data/' + a.id + '.json');
    assert.equal(a.reader, 'https://library.lupine.science/#/read/' + a.id);
    assert.deepEqual(index.articles[i].editorialCorrection || null, a.editorialCorrection);
    assert.deepEqual(manifest.articles[i].editorialCorrection, a.editorialCorrection);
    if (a.editorialCorrection) {
      assert.equal(a.status, null);
      assert.equal(a.editorialCorrection.replayId, catalog.replays[1].id);
      assert.ok(html.includes('href="/#/read/' + a.id + '"'));
      assert.throws(() => editorialCorrection({ ...page, html: page.html.replace('withdrawn', 'gone') }), /Missing reviewed correction/);
    }
    if (['failed', 'refuted', 'abstained', 'self-corrected'].includes(a.status)) {
      assert.ok(html.includes('href="/#/read/' + a.id + '"') && html.includes(a.sourceUrl));
    }
  }
  const bad = structuredClone(manifest);
  bad.articles[0].sourceUrl = 'https://example.org/';
  assert.throws(() => evidenceCatalog(bad, readAlloy(), readReplay()), /pinned article sources/);
  assert.equal(local('/llms-full.txt').toString().match(/Editorial correction on 28 December/g).length, 8);
});

test('exact identifiers and verdicts outrank incidental body matches before and after preload', () => {
  const search = createPublicSearch();
  search.evidence({ ...index.evidence[0], route: 'https://example.org/' });
  assert.equal(search.search('FCC-ALLOY-01').length, 0);
  search.evidence(index.evidence[0]);
  const bodies = json('/data/corpus.json').articles;
  for (const list of [index.articles, manifest.articles]) {
    for (const a of list) search.article(a, list === index.articles ? '' : bodies.find(b => b.id === a.id).html);
    for (const id of ['FCC-ALLOY-01', 'savings-dft-systems', 'public-replay-2026-12-28']) {
      assert.deepEqual(search.search(id).map(r => r.id), [id]);
    }
    assert.equal(search.search('fcc alloy 01')[0].route, '/evidence/#fcc-alloy-01');
    assert.equal(search.search('Z3 adsorption')[0].id, 'z3-adsorption-delta-campaign-round4');
    for (const status of ['failed','abstained','refuted','self-corrected']) {
      const count = catalog.articles.filter(a => a.status === status).length;
      assert.equal(search.search(status).filter(a => a.status === status).length, count);
      assert.ok(search.search(status).slice(0, count).every(a => a.status === status));
    }
    assert.equal(search.search('editorial correction').slice(0, 8).filter(a => a.editorialCorrection).length, 8);
  }
});

test('the static evidence route needs no script, resolves local links and is part of production readback', async () => {
  assert.doesNotMatch(html, /<script|\/blob\/main\//i);
  // Override the more specific .references a and .links a display rules.
  assert.ok(html.includes('<noscript><style>.reader-link{display:none!important}</style></noscript>'));
  assert.doesNotMatch(html, /<a [^>]*href="https:\/\/library\.lupine\.science\//);
  assert.match(html, /0 of 4/);
  assert.match(html, /No measured time or cost saving follows/);
  assert.match(html, /Failed holdout/);
  assert.match(local('/').toString(), /<noscript>[^]*?href="\/evidence\/"/);
  const { hashes } = await fingerprint(local, manifest.version);
  for (const path of ['/evidence/','/evidence.css','/data/evidence.v1.json','/data/fcc-alloy-01.v1.json']) {
    assert.equal(hashes[path], sha(local(path)));
    assert.ok(local('/sw.js').toString().includes("'" + path + "'"));
  }
  for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
    const url = new URL(href, 'https://library.lupine.science/evidence/');
    if (url.host !== 'library.lupine.science') {
      assert.equal(url.protocol, 'https:');
      continue;
    }
    if (url.hash.startsWith('#/read/')) {
      assert.ok(catalog.articles.some(a => a.reader === url.href));
      continue;
    }
    const page = local(url.pathname === '/reports/working-papers' ? url.pathname + '.html' : url.pathname);
    if (url.hash) assert.ok(page.toString().includes('id="' + url.hash.slice(1) + '"'), href);
  }
});

test('both replay starters are verified, extractable and fail closed offline', async () => {
  const { hashes } = await fingerprint(local, manifest.version);
  for (const { starter } of catalog.replays) {
    for (const [url, digest] of [[starter.url, starter.sha256], [starter.manifest, starter.manifestSha256]]) {
      const path = new URL(url).pathname;
      assert.equal(hashes[path], digest);
      assert.ok(html.includes('href="' + path + '"') && html.includes(digest));
    }
  }
  execFileSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-I', '-B', fileURLToPath(new URL('./test-portable-replays.py', import.meta.url))]);
});
