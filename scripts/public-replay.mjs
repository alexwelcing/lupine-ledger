// The reader mirrors the approved aggregate, never the upstream calculation files.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const REPLAY_ID = 'public-replay-2026-12-28';
export const RECORD_NAME = 'replay-2026-12-28.v1.json';
const recordHash = 'f74317afa9151d2a231dc68c972336b0a6bc57c9376768ff8f3156ba70c5bde5';
export const REPLAY_RELEASE = 'd1f8e7ecfae0a84fd853ac4fe31d9897af13b112';
const repo = 'https://github.com/alexwelcing/lupine-rhizo/blob/';
const recordPath = new URL('../content/replays/' + RECORD_NAME, import.meta.url);

export function readReplay(bytes = readFileSync(recordPath)) {
  if (createHash('sha256').update(bytes).digest('hex') !== recordHash) {
    throw Error('Unexpected public replay record');
  }
  const record = JSON.parse(bytes);
  // The hash pin above covers every filename, digest and revision before use in HTML.
  const inputs = Object.entries(record.input_sha256).map(([path, sha256]) => ({
    path, sha256, url: repo + record.source_commit + '/' + path,
  }));
  return {
    bytes,
    links: {
      record: '/data/' + RECORD_NAME,
      recordSha256: recordHash,
      verifier: repo + REPLAY_RELEASE + '/tools/verify_public_replays.py',
      inputRevision: record.source_commit,
      inputs,
    },
  };
}

export const REPLAY_SOURCE = repo + 'main/docs/releases/replay-2026-12-28.md';

export function linkReplay(html, id, replay) {
  if (!replay || id !== REPLAY_ID) return html;
  const { links } = replay;
  const list = links.inputs.map(({ path, sha256, url }) =>
    '<li><a href="' + url + '">' + path + '</a><br><code>' + sha256 + '</code></li>').join('');
  const panel = '<details class="replay-inputs"><summary>Seven pinned inputs and their SHA-256 hashes</summary>' +
    '<p>Each link opens the file at the revision used for this calculation.</p><ol>' + list + '</ol></details>';
  return html.replaceAll(repo + 'main/', repo + REPLAY_RELEASE + '/')
    .replace(repo + REPLAY_RELEASE + '/docs/releases/' + RECORD_NAME, links.record)
    .replace('id="reproduce-the-results">Reproduce the results</h2>', '$&' + panel);
}
