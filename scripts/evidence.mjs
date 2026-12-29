// Public replay metadata only. Keep the exported articles and their verdicts intact.
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { starter, basePath } from './portable-replays.mjs';
import { REPLAY_ID, REPLAY_RELEASE, REPLAY_SOURCE } from './public-replay.mjs';

export const EVIDENCE_PATH = '/data/evidence.v1.json';
export const ALLOY_PATH = '/data/fcc-alloy-01.v1.json';
const origin = 'https://library.lupine.science';
const rhizo = 'https://github.com/alexwelcing/lupine-rhizo';
const kit = '7bb1684d64dd654eb5e7996e0189f956217203ab';
const directory = 'replication/alloy-lattice/';
const source = rhizo + '/blob/' + kit + '/' + directory;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const alloyHash = '6b9aef5668513330b17b01e5535f711dd40a308b75caa85a823ea31e015617ff';

export function readAlloy(bytes = readFileSync(new URL('../content/replays/fcc-alloy-01.v1.json', import.meta.url))) {
  if (sha(bytes) !== alloyHash) throw Error('Unexpected FCC-ALLOY-01 aggregate');
  const summary = JSON.parse(bytes);
  return {
    bytes, summary,
    record: {
      id: 'FCC-ALLOY-01',
      title: 'Does adding elements make an alloy harder to predict?',
      date: '2026-12-29',
      scope: 'Retrospective comparison of lattice parameters in one alloy series. No new model runs or registry verdict.',
      study: 'https://lupine.science/studies/alloy-lattice/',
      article: source + 'README.md',
      revision: kit,
      archiveRevision: summary.archive,
      protocolRevision: summary.freeze,
      protocol: rhizo + '/blob/' + summary.freeze + '/' + directory + 'PROTOCOL.md',
      protocolSha256: 'de9291ad28c700d8f260c68ae835ddc8b6fb27cad032d1391a3be248770f8fca',
      attribution: source + 'PROTOCOL.md#reference-extracts-and-attribution',
      inputList: source + 'inputs.sha256',
      inputListSha256: summary.input_list_sha256,
      verifier: source + 'replay.py',
      verifierSha256: '875c656753dc4be150841362cf3eef33203fbc6f4a4a96776c18a0949b14e4ea',
      original: source + 'summary.json',
      record: origin + ALLOY_PATH,
      recordSha256: alloyHash,
      python: '3.11+',
      commands: ['python3 -I -B replication/alloy-lattice/replay.py', 'python3 -I -B python/tests/test_alloy_lattice.py -v'],
    },
  };
}

// The December editorial change has a narrower scope than an article verdict.
// Confirm all parts of the notice, including its destination, before labelling it.
export function editorialCorrection({ id, html }) {
  if (!id.startsWith('savings-') || !html.includes('Editorial correction · 28 December 2026')) return null;
  if (!html.includes('measured or compounded savings from shared selections are withdrawn') ||
      !(html.includes('href="#/read/' + REPLAY_ID + '"') || html.includes('](' + REPLAY_SOURCE + ')'))) {
    throw Error('Missing reviewed correction for ' + id);
  }
  return {
    date: '2026-12-28', replayId: REPLAY_ID,
    scope: 'Claims of measured or compounded savings from shared selections were withdrawn. Other survey claims remain unverified by this correction.',
  };
}

export function evidenceCatalog(manifest, alloy, replay, emit = () => {}) {
  const snapshot = manifest.sourceSnapshot;
  const revision = snapshot.source.commit;
  if (snapshot.source.dirty !== false || !/^[a-f0-9]{40}$/.test(revision) ||
      manifest.articles.some(a => !a.sourceUrl?.startsWith(rhizo + '/blob/' + revision + '/') ||
        !/^[a-f0-9]{64}$/.test(a.sourceSha256))) throw Error('Evidence requires pinned article sources');
  const articles = manifest.articles.map(a => ({
    id: a.id, title: a.title.en, status: a.status,
    editorialCorrection: a.editorialCorrection || null,
    reader: origin + '/#/read/' + encodeURIComponent(a.id),
    json: origin + '/data/' + encodeURIComponent(a.id) + '.json',
    sourceUrl: a.sourceUrl, sourceSha256: a.sourceSha256,
  }));
  const replays = [{ ...alloy.record }];
  if (replay) {
    const article = articles.find(a => a.id === REPLAY_ID);
    replays.push({
      id: REPLAY_ID, title: article.title, date: '2026-12-28',
      scope: JSON.parse(replay.bytes).scope,
      // Keep the v1 starter's attribution at the original replay release
      // when a later snapshot advances the reader's article source URLs.
      article: REPLAY_SOURCE.replace('/main/', '/' + REPLAY_RELEASE + '/'), revision: REPLAY_RELEASE,
      ...replay.links, record: origin + replay.links.record,
      verifierSha256: '7b047963e000beb537f65ec5f240cad874b3272a5cbd1a2ab1b964c0529ea9e4',
      python: '3.10+',
      commands: ['python3 -I -B tools/verify_public_replays.py', 'python3 -I -B python/tests/test_public_replays.py'],
    });
  }
  for (const r of replays) {
    const kit = starter(r, r.id === REPLAY_ID ? replay.bytes : alloy.bytes);
    r.starter = kit.metadata;
    emit(basePath(r.id) + '.zip', kit.bytes);
    emit(basePath(r.id) + '.json', kit.text);
  }
  return { schema: 'lupine.library-evidence.v1', sourceSnapshot: snapshot,
    corrections: 'https://lupine.science/corrections/', replays, articles };
}

const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
// Machine citations are canonical. Reader navigation stays on the current
// deployment so local, preview and offline visits use the same checked build.
const local = url => url.slice(origin.length);
function instructions(r) {
  const file = (label, url, digest) =>
    `<dt><a href="${escape(url)}">${label}</a></dt><dd><code>${digest}</code></dd>`;
  const inputs = r.inputs
    ? `<dt>Input revision</dt><dd><code>${r.inputRevision}</code></dd>` +
      r.inputs.map(i => file(escape(i.path), i.url, i.sha256)).join('')
    : `<dt>Archive revision</dt><dd><code>${r.archiveRevision}</code></dd>
      <dt>Frozen protocol revision</dt><dd><code>${r.protocolRevision}</code></dd>` +
      file('Protocol', r.protocol, r.protocolSha256) + file('12 input hashes', r.inputList, r.inputListSha256);
  const kit = r.starter;
  const label = r.id === REPLAY_ID ? 'December checks' : r.id;
  const size = n => n < 1_000_000 ? Math.ceil(n / 1000) + ' kB' : (n / 1_000_000).toFixed(2) + ' MB';
  return `<div class="starter">
    <div class="links"><a class="download" download href="${local(kit.url)}" aria-label="Download starter ZIP for ${label}">Download starter ZIP · ${size(kit.bytes)}</a>
    <a href="${local(kit.manifest)}" aria-label="File list and SHA-256 for ${label}">File list and SHA-256</a></div>
    <p>Includes the published result, instructions and a Python helper. To repeat the calculation, fetch ${kit.fetchFiles} more files (${size(kit.fetchBytes)}) once or use a local Rhizo checkout.</p>
  </div>
  <details><summary>Verify offline · Python ${r.python}</summary>
    <p>Compare the ZIP’s SHA-256 below before extracting. Read README.txt, the file list and prepare.py. Check the <a href="${r.attribution || r.article}">source terms</a> before downloading inputs.</p>
    <pre><code>python3 -I -B -c "import hashlib; print(hashlib.sha256(open('${kit.url.split('/').at(-1)}', 'rb').read()).hexdigest())"</code></pre>
    <dl><dt>Starter ZIP SHA-256</dt><dd><code>${kit.sha256}</code></dd>
    <dt>File list SHA-256</dt><dd><code>${kit.manifestSha256}</code></dd></dl>
    <p>Choose one setup command. In the extracted folder, use the first to download and verify missing files from pinned GitHub revisions. The two source programs run only when you request it.</p>
    <pre><code>python3 -I -B prepare.py --fetch</code></pre>
    <p>With a <a href="${rhizo}/tree/${r.revision}">pinned Rhizo checkout</a>, skip the download and supply its root folder. Use LF line endings.</p>
    <pre><code>python3 -I -B prepare.py --from-checkout /path/to/lupine-rhizo</code></pre>
    <p>Disconnect and check the files. After reviewing both Python programs, run the second command to repeat the calculation and tests.</p>
    <pre><code>python3 -I -B prepare.py
python3 -I -B prepare.py --run</code></pre>
    <p>Keep the entire folder for future offline runs. A mismatch stops the replay. Extract a fresh copy if a file has changed.</p>
    <h3>Original commands and sources</h3>
    <p>Run these directly from the pinned checkout or the prepared <code>sources</code> folder.</p>
    <pre><code>${r.commands.join('\n')}</code></pre>
    <p>Compare SHA-256 against file bytes, including the final newline. GitHub’s file preview is HTML.</p>
    <dl><dt>Checkout revision</dt><dd><code>${r.revision}</code></dd>
    ${file('Aggregate JSON', local(r.record), r.recordSha256)}${file('Verifier', r.verifier, r.verifierSha256)}${inputs}</dl>
  </details>`;
}

function render(catalog, statuses, summary, december) {
  const [alloy, checks] = catalog.replays;
  const { articles } = catalog;
  const label = status => statuses[status]?.label.en || status;
  const articleLink = a => `<li><a href="${escape(a.sourceUrl)}">${escape(a.title)}</a>
    <span class="references"><a class="reader-link" href="${local(a.reader)}" aria-label="Read ${escape(a.title)}">Reader</a> <a href="${local(a.json)}" aria-label="JSON for ${escape(a.title)}">JSON</a></span></li>`;
  const notices = articles.filter(a => a.editorialCorrection);
  const outcomes = ['failed','abstained','refuted','self-corrected','withdrawn'].map(status => {
    const matches = articles.filter(a => a.status === status);
    if (!matches.length) return '';
    return `<section><h3>${escape(label(status))} · ${matches.length}</h3>
      <p>${escape(statuses[status].gloss.en)}</p><ul>${matches.map(articleLink).join('')}</ul></section>`;
  }).join('');
  const modelCount = Object.keys(summary.calculator_versions).length;
  const groups = ['VASP', 'OpenMX'].map(code =>
    `<div><dt>${code}</dt><dd>${summary[code].both_steps_increase.length} of ${modelCount}</dd></div>`).join('');
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Replays and corrections · Lupine Library</title>
<link rel="canonical" href="${origin}/evidence/">
<link rel="alternate" type="application/json" href="${EVIDENCE_PATH}" title="Evidence catalog">
<link rel="stylesheet" href="/brand.css"><link rel="stylesheet" href="/evidence.css">
<noscript><style>.reader-link{display:none!important}</style></noscript>
</head><body>
<header><a href="/">Lupine Library</a><a href="${EVIDENCE_PATH}">Catalog JSON ↓</a></header>
<main>
<h1>Replays and corrections</h1>
<nav aria-label="Evidence sections"><a href="#fcc-alloy-01">Alloy study</a>
${checks ? '<a href="#december-replay">Three checks</a>' : ''}
<a href="#outcomes">Negative results</a><a href="#corrections">Corrections</a></nav>
<article id="fcc-alloy-01">
<p class="kicker">FCC-ALLOY-01 · 29 December 2026 · Retrospective replay</p>
<h2>${escape(alloy.title)}</h2>
<p>It depends on the reference calculation. Along CoNi → CrCoNi → CrFeCoNi, how many models moved farther from the tabulated lattice parameter at both steps?</p>
<dl class="comparison">${groups}<div><dt>Both references</dt><dd>${summary.increase_against_both_DFT.length} of ${modelCount}</dd></div></dl>
<p>Only CHGNet against OpenMX kept both increases under the reference sensitivity check. The cells differ as well as the compositions. This one series cannot isolate the effect of adding an element or establish force accuracy.</p>
<div class="links"><a href="${alloy.study}">Explore the study ↗</a><a href="${alloy.article}">Pinned report</a><a href="${local(alloy.record)}">Result JSON</a><a href="${alloy.attribution}">Sources and licenses</a></div>
${instructions(alloy)}
<aside class="geometry" aria-labelledby="alloy-geometry">
<h3 id="alloy-geometry">CoNi geometry controls</h3>
<p>Compare random order with alternating (001) layers. Both cells place 54 Co and 54 Ni atoms on the same 108 ideal FCC sites. These examples are separate from the replay and contain no historical DFT coordinates, relaxed structures or force data.</p>
<div class="links"><a href="https://lupi.live/?sample=fcc-alloy-01">Inspect both in Lupi ↗</a><a href="https://lupi.live/gallery/research/fcc-alloy-01/provenance.json">Geometry provenance (JSON)</a></div>
<noscript><p>The Lupi viewer needs JavaScript. The provenance file lists both structures and their neighbor counts.</p></noscript>
</aside>
</article>
${checks ? `<article id="december-replay">
<p class="kicker">28 December 2026 · Archived arithmetic</p>
<h2>${escape(checks.title)}</h2>
<ul class="checks">
<li><strong>Rounding.</strong> Rounding the totals first erased one nonzero energy gap across ${december.halides.pairs.toLocaleString('en-US')} pairs. It still passed the tolerance check.</li>
<li><strong>Projected counts.</strong> Sharing selections across 29 paths reduced the projected count from ${december.z1.projected_evaluation_counts.available.separate} to ${december.z1.projected_evaluation_counts.available.shared}. No measured time or cost saving follows.</li>
<li><strong>Failed holdout.</strong> All four adsorption corrections increased mean absolute error on the same ${december.z3.holdout} held-out cases. None met the ${december.z3.gate_eV} eV gate.</li>
</ul>
<div class="links"><a class="reader-link" href="/#/read/${REPLAY_ID}">Read the three checks</a><a href="${checks.article}">Pinned report and citations</a><a href="${local(checks.record)}">Result JSON</a></div>
${instructions(checks)}</article>` : ''}
<article id="outcomes"><h2>Negative results and revisions</h2>
<p>Each title opens the source at the published revision. The labels below come from the article catalog.</p>
${outcomes}</article>
<article id="corrections"><h2>Editorial corrections</h2>
${notices.length ? `<h3>28 December 2026 · ${notices.length} surveys</h3>
<p>${escape(notices[0].editorialCorrection.scope)} The articles retain their original result status.</p>
<a href="#december-replay">Check the projected counts ↑</a><ul>${notices.map(articleLink).join('')}</ul>` : ''}
<div class="links"><a href="${catalog.corrections}">Science corrections log ↗</a>
<a href="/reports/working-papers#causal-geometry">Superseded draft notice</a></div></article>
<footer>These retrospective checks use previously released records. Neither adds peer review or new simulations.
<a href="${EVIDENCE_PATH}">All ${articles.length} article links and source checksums</a>.
Lupine Science · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> for first-party text and data. Original source licenses apply.</footer>
</main></body></html>\n`;
}

export function writeEvidence(dist, manifest, replay) {
  const alloy = readAlloy();
  mkdirSync(join(dist, 'replays'), { recursive: true });
  const catalog = evidenceCatalog(manifest, alloy, replay, (path, bytes) => writeFileSync(join(dist, path), bytes));
  mkdirSync(join(dist, 'evidence'), { recursive: true });
  writeFileSync(join(dist, ALLOY_PATH), alloy.bytes);
  writeFileSync(join(dist, EVIDENCE_PATH), JSON.stringify(catalog, null, 2) + '\n');
  writeFileSync(join(dist, 'evidence/index.html'), render(catalog, manifest.statuses, alloy.summary,
    replay && JSON.parse(replay.bytes)));
}

export function alloySearchEntry() {
  const { record } = readAlloy();
  return { id: record.id, title: record.title, subtitle: record.scope,
    route: '/evidence/#fcc-alloy-01', tags: ['CoNi','CrCoNi','CrFeCoNi','VASP','OpenMX','FCC','replay','alloy'] };
}
