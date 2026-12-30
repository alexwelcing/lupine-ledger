import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { downloads } from './portable-replays.mjs';

test('worker identifies its build but ignores takeover requests from old readers', () => {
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
  assert.equal(promotions, 0);
});

const version = 'next';
const origin = 'https://library.lupine.science';
const article = { id: 'alpha', lang: 'en', html: '<p>First</p>', sourceSha256: 'a'.repeat(64) };
function asset(path) {
  const json = value => Response.json(value);
  if (path === '/data/library.json') return json({ version, sourceSnapshot: { source: { commit: 'source' } },
    articles: [{id: article.id, languages: ['en'], sourceSha256: article.sourceSha256}] });
  if (path === '/data/corpus.json') return json({ version, articles: [article] });
  if (path === '/data/knowledge-graph.json') return json({schema:'lupine-library-knowledge-graph-v1',
    source:{ commit: 'source' }, stats:{articleCount:1}, nodes:[{id:'article:alpha'}], links:[]});
  if (path === '/' || path === '/index.html') return new Response('<script src="/app.js?v=next"></script>', {headers:{'content-type':'text/html'}});
  if (path.endsWith('.js')) return new Response(path === '/app.js' ? 'register("/sw.js?v=next")' : 'export {}',
    {headers:{'content-type':'text/javascript'}});
  return new Response(`module ${path}`);
}

function worker({ windows = () => [], active = false, serve = asset } = {}) {
  const handlers = new Map(), stores = new Map(), added = [];
  let promoted = false;
  const key = request => new URL(typeof request === 'string' ? request : request.url, origin).pathname;
  function open(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      async add(request) {
        const path = key(request);
        added.push(path);
        const response = serve(path);
        if (!response.ok) throw Error(path);
        entries.set(path, response);
      },
      async match(request) { return entries.get(key(request))?.clone(); },
      async put(request,response) { entries.set(key(request),response); },
    };
  }
  class BrowserRequest extends Request { constructor(url,options){super(new URL(url,origin),options);} }
  const source = fs.readFileSync(new URL('../src/sw.js',import.meta.url),'utf8').replaceAll('__VERSION__', version);
  vm.runInNewContext(source, {
    self:{ addEventListener:(name,fn)=>handlers.set(name,fn), registration:{active, scope:origin+'/'},
      skipWaiting:async()=>{promoted=true;}, clients:{matchAll:async()=>windows()} },
    caches:{open},location:new URL(origin),Request:BrowserRequest,Response,URL,console,MessageChannel,
    setTimeout:(fn)=>setTimeout(fn,100),clearTimeout,
    fetch:async()=>{throw Error('Offline');},
  });
  return { added, handlers, promoted:()=>promoted, install() {
    let installed;
    handlers.get('install')({waitUntil:value=>{installed=value;}});
    return installed;
  }};
}

test('a replacement needs a protected window and complete startup files', async () => {
  const safe = { id:'ready', postMessage(data,[port]) { port.postMessage(true); } };
  const old = { id:'old', postMessage() {} };
  for (const windows of [()=>[old], (n => () => n++ ? [safe,old] : [safe])(0)]) {
    const update = worker({ active:true, windows });
    await assert.rejects(update.install());
    assert.equal(update.promoted(), false);
  }
  for (const [path, response] of [
    ['/readerPassage.js', new Response('missing',{status:404})],
    ['/publicSearch.js', new Response('<html>fallback</html>')],
    ['/data/corpus.json', Response.json({version:'wrong', articles:[article]})],
    ['/data/knowledge-graph.json', Response.json({})],
  ]) {
    const update = worker({active:true, windows:()=>[safe], serve:p=>p === path ? response : asset(p)});
    await assert.rejects(update.install(), `invalid startup asset ${path}`);
    assert.equal(update.promoted(), false);
  }
  const ready = worker({ active:true, windows:()=>[safe] });
  await ready.install();
  assert.equal(ready.promoted(), true);
});

test('install precaches public module graph dependencies and serves them offline', async () => {
  const {added,handlers,install} = worker();
  await install();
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
    const result=await response;assert.equal(result.status,200);assert.equal(await result.text(),await asset('/'+module).text());
  }
  for (const [path, code] of [['/data/alpha.json?v=next',200],['/data/removed.json',503],['/data/alpha.json?v=other',503]]) {
    let response;
    handlers.get('fetch')({request:new Request(origin+path),respondWith:value=>{response=value;}});
    assert.equal((await response).status,code);
    if (code === 200) assert.deepEqual(await (await response).json(),article);
  }
  let missing;
  handlers.get('fetch')({
    request: new Request(origin + '/replays/missing.zip', { headers: { accept: 'text/html' } }),
    respondWith: value => { missing = value; },
  });
  assert.equal((await missing).status, 503);
});
