import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { downloads } from './portable-replays.mjs';

test('a claiming worker identifies its build even under an older registration URL', () => {
  const handlers = new Map();
  let promotions = 0;
  const source = fs.readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8');
  vm.runInNewContext(source.replaceAll('__VERSION__', 'current-release'), {
    location: new URL('https://library.lupine.science/sw.js?v=previous-release'),
    self: {
      addEventListener: (type, fn) => handlers.set(type, fn),
      skipWaiting: () => { promotions++; },
    },
  });
  const replies = [];
  handlers.get('message')({ data: 'libraryVersion', ports: [{ postMessage: v => replies.push(v) }] });
  assert.deepEqual(replies, ['current-release']);
  assert.equal(promotions, 0);
  handlers.get('message')({ data: 'skipWaiting' });
  assert.equal(promotions, 1);
});

// Run the actual worker lifecycle with in-memory cache/network substitutes.
// This tests first-install availability, without a preceding app fetch caching imports.
test('install precaches public module graph dependencies and serves them offline', async () => {
  const origin = 'https://library.lupine.science', handlers = new Map(), stores = new Map(), added = [];
  const key = request => new URL(typeof request === 'string' ? request : request.url, origin).pathname;
  function open(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      async add(request) { const path=key(request);added.push(path);entries.set(path,new Response(`module ${path}`)); },
      async match(request) { return entries.get(key(request))?.clone(); },
      async put(request,response) { entries.set(key(request),response); },
    };
  }
  // Browser Request accepts relative URLs; Node's implementation needs the origin.
  class BrowserRequest extends Request { constructor(url,options){super(new URL(url,origin),options);} }
  vm.runInNewContext(fs.readFileSync(new URL('../src/sw.js',import.meta.url),'utf8'), {
    self:{addEventListener:(name,fn)=>handlers.set(name,fn),skipWaiting:async()=>{},clients:{claim:async()=>{}}},
    caches:{open},location:new URL(origin),Request:BrowserRequest,Response,URL,console,
    fetch:async()=>{throw Error('Offline network must not be needed');},
  });
  let installed;handlers.get('install')({waitUntil:value=>{installed=value;}});await installed;
  const firstVisit = [
    'knowledgeGraphView.js', 'libraryFilters.js', 'katex/katex.min.css',
    'katex/fonts/KaTeX_Main-Regular.woff2', 'katex/fonts/KaTeX_Math-Italic.woff2',
    'katex/fonts/KaTeX_Size1-Regular.woff2', 'katex/fonts/KaTeX_Size2-Regular.woff2',
    'reports/assets/mlip-cloud-baseline-heatmap.svg', 'reports/assets/mlip-distill-triplets.svg',
    'reports/assets/mlip-5x5x3-coverage.svg',
  ];
  for (const module of [
    ...firstVisit, ...downloads.map(path => path.slice(1)), 'evidence/', 'evidence.css',
    'data/evidence.v1.json', 'data/fcc-alloy-01.v1.json', 'data/public-replay-2026-12-28.json',
    'publicSearch.js', 'publicActivityStore.js', 'publicResearchView.js', 'readerPassage.js',
    'data/library.json', 'data/replay-2026-12-28.v1.json',
  ]) {
    assert.equal(added.filter(path=>path===`/${module}`).length,1,`install must fetch ${module} once`);
    let response;handlers.get('fetch')({request:new Request(`${origin}/${module}`),respondWith:value=>{response=value;}});
    const result=await response;assert.equal(result.status,200);assert.equal(await result.text(),`module /${module}`);
  }
  let missing;
  handlers.get('fetch')({
    request: new Request(origin + '/replays/missing.zip', { headers: { accept: 'text/html' } }),
    respondWith: value => { missing = value; },
  });
  assert.equal((await missing).status, 503);
});
