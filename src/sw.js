// Lupine Library service worker.
// Strategy:
//  - Precache the app shell on install
//  - Network-first for /data/*.json (fresh content wins; cache is the offline
//    fallback) and for HTML; cache-first for versioned static assets
//  - Graceful offline: reader still works for articles the user has opened
//
// Rationale: this is a read-mostly research library. A returning visitor must
// never be pinned to a stale or empty manifest — that was the "no content
// ever since" failure mode. Content freshness beats offline-first for /data/;
// the cache still answers when the network is unavailable.

const VERSION = '__VERSION__';
// Bump KILL to force every client to drop ALL caches on next activate,
// regardless of VERSION skew. A escape hatch if a bad build ever ships again.
// k2: purge caches poisoned by stale cache-first /reports/ assets — a fresh
// report HTML was served against an old cached report.css, blanking the page.
const KILL = 'k7';
const SHELL_CACHE = `ll-shell-${KILL}-${VERSION}`;
const DATA_CACHE = `ll-data-${KILL}-${VERSION}`;

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/evidence/',
  '/evidence.css',
  '/data/evidence.v1.json',
  '/replays/fcc-alloy-01.v1.zip',
  '/replays/fcc-alloy-01.v1.json',
  '/replays/public-replay-2026-12-28.v1.zip',
  '/replays/public-replay-2026-12-28.v1.json',
  '/data/fcc-alloy-01.v1.json',
  '/data/public-replay-2026-12-28.json',
  '/app.js',
  '/knowledgeGraphView.js',
  '/libraryFilters.js',
  '/publicSearch.js',
  '/publicActivityStore.js',
  '/publicResearchView.js',
  '/readerPassage.js',
  '/universeView.js',
  '/researchWorkspace.js',
  '/workspaceState.js',
  '/fonts/newsreader-var.woff2',
  '/fonts/newsreader-italic-var.woff2',
  '/fonts/plex-mono-400.woff2',
  '/vendor/html2canvas.js',
  '/vendor/pretext/layout.js',
  '/vendor/pretext/analysis.js',
  '/vendor/pretext/measurement.js',
  '/vendor/pretext/bidi.js',
  '/vendor/pretext/generated/bidi-data.js',
  '/vendor/pretext/line-text.js',
  '/vendor/pretext/line-break.js',
  '/vendor/pretext/rich-inline.js',
  '/assets/media/bluebonnet-chrome.jpg',
  '/assets/media/manifest.json',
  '/data/corpus.json',
  '/data/replay-2026-12-28.v1.json',
  '/mlipFlywheelView.js',
  '/researchActivity.js',
  '/researchActivityView.js',
  '/researchActivityConfig.js',
  '/i18n.js',
  '/styles.css',
  '/brand.css',
  '/katex/katex.min.css',
  // First-visit reading assets previously warmed by the takeover reload.
  '/katex/fonts/KaTeX_Main-Regular.woff2',
  '/katex/fonts/KaTeX_Math-Italic.woff2',
  '/katex/fonts/KaTeX_Size1-Regular.woff2',
  '/katex/fonts/KaTeX_Size2-Regular.woff2',
  '/reports/assets/mlip-cloud-baseline-heatmap.svg',
  '/reports/assets/mlip-distill-triplets.svg',
  '/reports/assets/mlip-5x5x3-coverage.svg',
  '/favicon.ico',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/lupine-science-icon.png',
  '/og-lupine-library.png',
  '/manifest.webmanifest',
  '/llms.txt',
  '/llms-full.txt',
  '/brand.json',
  '/data/library.json',
  '/data/research-activity.json',
  '/data/search-index.json',
  '/data/knowledge-graph.json',
  '/reports/assets/mlip/mlip-flywheel-evidence.json',
  '/reports/assets/mlip/ni-paired-accuracy-live-summary.json',
  '/reports/assets/mlip/ni-paired-accuracy-promotion-canary-summary.json',
  '/reports/assets/mlip/ni-paired-accuracy-zero-point-replay-summary.json',
  '/reports/assets/mlip/mptrj-broad-dft-promotion-canary-summary.json',
  '/reports/assets/mlip/chgnet-al-fcc-2x2x2-relax-repro-v2-score-default.json',
  '/reports/assets/mlip/mptrj-broad-dft-row-hybrid-v3-replay-summary.json',
  '/reports/assets/mlip/mptrj-spectral-v4-subspace-diagnostics.json',
  '/reports/assets/mlip/mlip-long-demo-registry.json',
  '/reports/assets/mlip/mlip-long-demo-ribbon-prep.json',
];

// A legacy reader reloads on controllerchange, even during an outbound tap.
// Reject this attempt before staging anything if a window cannot opt in.
// Leaving a waiting worker behind can also stall an immediate cross-site Back.
const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });
function ask(target, message) {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => finish(null), 1500);
    function finish(reply) {
      clearTimeout(timer);
      port1.close();
      resolve(reply);
    }
    port1.onmessage = event => finish(event.data);
    try { target.postMessage(message, [port2]); }
    catch { finish(null); }
  });
}

async function protectedReaders() {
  const readers = await windows();
  const replies = await Promise.all(readers.map(client => ask(client, 'library:prepare-update')));
  if (!readers.length || replies.some(reply => reply !== true)) throw Error('Retry on next reader visit');
  return new Set(readers.map(client => client.id));
}

async function sameReaders(ready) {
  const current = await windows();
  return current.length > 0 && current.every(client => ready.has(client.id));
}

const catalogPath = '/data/library.json';
const corpusPath = '/data/corpus.json';
const graphPath = '/data/knowledge-graph.json';
function startup(path) {
  return path === '/' || path === '/index.html' || path.endsWith('.js') ||
    path === catalogPath || path === corpusPath || path === graphPath;
}

// Check the stored responses, including the graph used by the installed home.
async function verifyStartup(shell, data) {
  const read = async path => (await data.match(path)).json();
  const [catalog, corpus, graph] = await Promise.all([catalogPath, corpusPath, graphPath].map(read));
  const english = corpus.articles.filter(a => a.lang === 'en');
  const byId = new Map(english.map(a => [a.id, a]));
  const ids = new Set(catalog.articles.map(a => a.id));
  if (catalog.version !== VERSION || corpus.version !== VERSION || !ids.size ||
      ids.size !== catalog.articles.length || ids.size !== english.length ||
      !catalog.articles.every(a => {
        const article = byId.get(a.id);
        return article?.html && article.title && Array.isArray(article.toc) &&
          Number.isFinite(article.words) && Number.isFinite(article.readMinutes) &&
          a.languages.includes('en') && a.category === article.category &&
          catalog.categories.some(c => c.id === a.category) &&
          /^[a-f0-9]{64}$/.test(a.sourceSha256) && article.sourceSha256 === a.sourceSha256;
      })) throw Error('Inconsistent offline reader data');

  const nodes = new Set(graph.nodes.map(node => node.id));
  if (graph.schema !== 'lupine-library-knowledge-graph-v1' ||
      graph.source.commit !== catalog.sourceSnapshot.source.commit ||
      graph.stats.articleCount !== ids.size || ![...ids].every(id => nodes.has('article:' + id)) ||
      !graph.links.every(link => nodes.has(link.source) && nodes.has(link.target))) {
    throw Error('Inconsistent offline graph');
  }
  for (const path of SHELL_ASSETS.filter(p => startup(p) && !p.startsWith('/data/'))) {
    const response = await shell.match(path);
    const type = response.headers.get('content-type') || '';
    const text = await response.text();
    if (path.endsWith('.js')
      ? !/^(text|application)\/(java|ecma)script\b/i.test(type) || !text.trim() || text.trimStart().startsWith('<') ||
        (path === '/app.js' && !text.includes('/sw.js?v=' + VERSION))
      : !type.startsWith('text/html') || !text.includes('/app.js?v=' + VERSION + '"')) {
      throw Error('Invalid reader asset ' + path);
    }
  }
}

let firstInstall = false;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    firstInstall = !self.registration.active;
    const ready = firstInstall ? null : await protectedReaders();
    // A second registration URL can serve the same build. Never stage
    // over a live cache, even if a later verification would reject the job.
    if (ready && (await caches.keys()).some(n => n === SHELL_CACHE || n === DATA_CACHE)) {
      const active = await ask(self.registration.active, 'libraryVersion');
      if (!active || active === VERSION) throw Error('Cache may still be active');
    }
    const shell = await caches.open(SHELL_CACHE);
    const data = await caches.open(DATA_CACHE);
    await Promise.all(SHELL_ASSETS.map(async path => {
      const cache = path.startsWith('/data/') ? data : shell;
      try { await cache.add(new Request(path, { cache: 'reload' })); }
      catch (error) {
        if (startup(path)) throw error;
        console.warn('[sw] precache miss:', path, error.message);
      }
    }));
    await verifyStartup(shell, data);
    if (ready) {
      if (!await sameReaders(ready)) throw Error('Reader changed during install');
      await self.skipWaiting();
    }
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'libraryVersion') event.ports[0]?.postMessage(VERSION);
  // Ignore the unconditional skipWaiting message sent by older documents.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => /^ll-(shell|data)-/.test(n) && n !== SHELL_CACHE && n !== DATA_CACHE)
      .map(n => caches.delete(n)));
    // Replacements already control their clients. Only claim a safe first visit.
    if (firstInstall && await protectedReaders().then(sameReaders).catch(() => false)) {
      await self.clients.claim();
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Let the browser manage video range requests. Offline visitors see the poster;
  // partial (206) media responses cannot safely be stored as complete cache entries.
  if (/\.(mp4|webm)$/.test(url.pathname)) return;

  // A successful activity request means a network read, even if the configured
  // public feed is later hosted on this origin. Never disguise cache as live.
  if (url.pathname === '/research/activity' || url.pathname.startsWith('/research/activity/')) {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // /data/*.json — network-first so content is always fresh when online;
  // the cache answers only when the network is unavailable (offline reading).
  if (url.pathname.startsWith('/data/')) {
    event.respondWith(networkFirst(DATA_CACHE, req));
    return;
  }

  // Never substitute the app shell for a missing download.
  if (url.pathname.startsWith('/replays/')) {
    event.respondWith(networkFirst(SHELL_CACHE, req));
    return;
  }

  // HTML navigations — network-first; fall back to cached shell for offline
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(networkFirst(SHELL_CACHE, req, '/index.html'));
    return;
  }

  // /reports/* assets (report.css, the report JS/data, figures) — network-first.
  // These versionless URLs change content on every deploy; cache-first served a
  // stale report.css against fresh report HTML and blanked the page. Freshness
  // wins when online; the cache is still the offline fallback.
  if (url.pathname.startsWith('/reports/')) {
    event.respondWith(networkFirst(SHELL_CACHE, req));
    return;
  }

  // Local preview builds reuse a source version while code is being edited.
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    event.respondWith(networkFirst(SHELL_CACHE, req));
    return;
  }

  // Static (versioned shell) assets — cache-first
  event.respondWith(cacheFirst(SHELL_CACHE, req));
});

async function cacheFirst(cacheName, req) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    if (cached) return cached;
    return new Response('offline', { status: 503, statusText: 'offline' });
  }
}

// A first visit can read from the corpus before the worker controls it.
// Prefer the verified English copy over a newer or shadowed runtime entry.
async function offlineArticle(cache, req) {
  const { pathname, search } = new URL(req.url);
  const id = pathname.match(/^\/data\/([a-z0-9-]+)\.json$/)?.[1];
  if (!id || (search && search !== '?v=' + encodeURIComponent(VERSION))) return;
  const catalog = await (await cache.match(catalogPath)).json();
  const entry = catalog.articles.find(a => a.id === id);
  if (catalog.version !== VERSION || !entry?.languages.includes('en')) return;
  const corpus = await (await cache.match(corpusPath)).json();
  const article = corpus.articles.find(a => a.id === id && a.lang === 'en');
  if (corpus.version === VERSION && article?.html && article.sourceSha256 === entry.sourceSha256) {
    return Response.json(article);
  }
}

async function networkFirst(cacheName, req, fallback) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    // Preserve the verified offline snapshot until the next successful install.
    if (res.ok && !startup(new URL(req.url).pathname)) cache.put(req, res.clone());
    return res;
  } catch (e) {
    if (cacheName === DATA_CACHE) {
      const article = await offlineArticle(cache, req).catch(() => null);
      if (article) return article;
    }
    const version = new URL(req.url).searchParams.get('v');
    const cached = await cache.match(req, { ignoreSearch: cacheName !== DATA_CACHE || !version || version === VERSION });
    if (cached) return cached;
    if (fallback) {
      const fb = await cache.match(fallback);
      if (fb) return fb;
    }
    return new Response('offline', { status: 503, statusText: 'offline' });
  }
}
