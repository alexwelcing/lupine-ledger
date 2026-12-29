// Anonymous reads of the static Library only. No activity API, cookies or redirects.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { EVIDENCE_PATH, ALLOY_PATH } from './evidence.mjs';
import { downloads } from './portable-replays.mjs';
import { RECORD_NAME, REPLAY_ID } from './public-replay.mjs';

const origin = 'https://library.lupine.science';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = JSON.parse(readFileSync(new URL('../content/latest/manifest.json', import.meta.url)));
const reviewedArticles = new Set([REPLAY_ID, 'conjecture-ledger', 'hyp-cross-mlip-orthogonal-errors', 'changelog']);
const sources = manifest.catalog.entries.map(a => a.id)
  .filter(id => reviewedArticles.has(id) || /^savings-[a-z0-9-]+$/.test(id));
const index = '/data/library.json';
const paths = [index, '/health', '/', '/sw.js', '/app.js', '/researchWorkspace.js',
  '/knowledgeGraphView.js', '/readerPassage.js',
  '/evidence/', '/evidence.css', '/brand.css', '/styles.css', '/publicSearch.js', EVIDENCE_PATH, ALLOY_PATH, ...downloads,
  '/data/ai-and-data.json', '/data/error-geometry-objects.json',
  '/data/search-index.json', '/data/corpus.json', '/llms.txt', '/llms-full.txt', '/sitemap.xml',
  ...sources.map(id => '/data/' + id + '.json'), '/data/' + RECORD_NAME];

export function local(path) {
  return readFileSync(new URL('../dist' + (path.endsWith('/') ? path + 'index.html' : path), import.meta.url));
}

async function published(path) {
  const res = await fetch(origin + path, {
    redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw Error(path + ' HTTP ' + res.status);
  return Buffer.from(await res.arrayBuffer());
}

function describe(bytes) {
  const { version, articles, sourceSnapshot } = JSON.parse(bytes);
  const commit = sourceSnapshot?.source?.commit;
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(version || '') || !Array.isArray(articles)) throw Error('Invalid Library index');
  return { version, articles: articles.length, source: /^[a-f0-9]{40}$/.test(commit) ? commit : null,
    dirty: sourceSnapshot?.source?.dirty === true, index: sha(bytes) };
}

// Read the index first to avoid a full sweep while an older version is still served.
export async function fingerprint(read, revision) {
  const bytes = await read(index);
  const info = describe(bytes);
  if (!revision || info.version !== revision || info.source !== manifest.source.commit ||
      info.dirty || info.articles !== manifest.catalog.entries.length) throw Error('Unexpected Library revision or export');
  const hashes = { [index]: info.index };
  for (let i = 1; i < paths.length; i += 4) {
    const group = paths.slice(i, i + 4);
    const files = await Promise.all(group.map(read));
    group.forEach((path, j) => { hashes[path] = sha(files[j]); });
  }
  return { ...info, files: paths.length, replay: hashes['/data/' + RECORD_NAME],
    fingerprint: sha(JSON.stringify(hashes)), hashes };
}

async function main(mode) {
  if (mode === 'inspect') {
    if (String(await published('/health')).trim() !== 'ok') throw Error('Library health check failed');
    console.log('Library before', JSON.stringify(describe(await published(index))));
    return;
  }
  if (mode === 'build') {
    const result = await fingerprint(local, process.env.GITHUB_SHA);
    console.error('Library build', JSON.stringify(result));
    console.log('digest=' + result.fingerprint);
    return;
  }
  if (mode !== 'verify' || !/^[a-f0-9]{64}$/.test(process.env.EXPECTED_DIGEST || '')) throw Error('Missing build digest');
  for (let attempt = 1; attempt <= 10; attempt++) {
    try {
      const result = await fingerprint(published, process.env.GITHUB_SHA);
      if (result.fingerprint !== process.env.EXPECTED_DIGEST) throw Error('Static file mismatch ' + JSON.stringify(result.hashes));
      const archive = String(await published('/reports/working-papers'));
      if (!archive.includes('28 December 2026 correction.') || !archive.includes('historical IMMI draft notice')) {
        throw Error('Missing historical draft warning');
      }
      console.log('Library verified', JSON.stringify(result));
      return;
    } catch (error) {
      if (attempt === 10) throw error;
      console.log('Awaiting Pages read-back', attempt, error.message.slice(0, 90));
      await wait(8000);
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv[2]);
