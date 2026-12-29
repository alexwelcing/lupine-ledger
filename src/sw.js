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

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      const data = await caches.open(DATA_CACHE);
      // Cache assets one-by-one. cache.addAll() aborts the whole install if
      // any single asset fails — that would leave users stuck on a previous
      // service worker, which is the failure mode we are trying to avoid.
      await Promise.all(SHELL_ASSETS.map(async (url) => {
        // Offline reads look in DATA_CACHE for every /data/ path.
        const cache = url.startsWith('/data/') ? data : shell;
        try { await cache.add(new Request(url, { cache: 'reload' })); }
        catch (e) { console.warn('[sw] precache miss:', url, e?.message || e); }
      }));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'libraryVersion') event.ports[0]?.postMessage(VERSION);
  // Lets the page request an immediate take-over after a fresh deploy.
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((n) => n !== SHELL_CACHE && n !== DATA_CACHE)
          .map((n) => caches.delete(n))
      )
    ).then(() => self.clients.claim())
  );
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

async function networkFirst(cacheName, req, fallback) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    if (fallback) {
      const fb = await cache.match(fallback);
      if (fb) return fb;
    }
    return new Response('offline', { status: 503, statusText: 'offline' });
  }
}
