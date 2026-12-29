// Public replay metadata only. Keep the exported articles and their verdicts intact.
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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

export function evidenceCatalog(manifest, alloy, replay) {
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
  const replays = [alloy.record];
  if (replay) {
    const article = articles.find(a => a.id === REPLAY_ID);
    replays.push({
      id: REPLAY_ID, title: article.title, date: '2026-12-28',
      scope: JSON.parse(replay.bytes).scope,
      article: article.sourceUrl, revision: REPLAY_RELEASE,
      ...replay.links, record: origin + replay.links.record,
      verifierSha256: '7b047963e000beb537f65ec5f240cad874b3272a5cbd1a2ab1b964c0529ea9e4',
      python: '3.10+',
      commands: ['python3 -I -B tools/verify_public_replays.py', 'python3 -I -B python/tests/test_public_replays.py'],
    });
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
  return `<details><summary>Verify offline · Python ${r.python}</summary>
    <p>Download the <a href="${rhizo}/tree/${r.revision}">pinned Rhizo checkout</a> first.
    From its root, use LF line endings and run both commands offline. Python’s standard library is enough.</p>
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
<noscript><style>.reader-link{display:none}</style></noscript>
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
  const catalog = evidenceCatalog(manifest, alloy, replay);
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
