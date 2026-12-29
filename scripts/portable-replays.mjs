// ZIPs carry one already-released aggregate plus Library code and instructions.
// The file list is an explicit allowlist. A build never fetches upstream data.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const sha = body => createHash('sha256').update(body).digest('hex');
const pins = read('../content/replays/portable-files.v1.json');
if (sha(pins) !== '4567298065fdb5e0eca719afdb117b78826b143b794c336876708cc171c8571c') {
  throw Error('Unexpected replay file list. Review the upstream pins before changing the release.');
}
const filesById = JSON.parse(pins);
const raw = 'https://raw.githubusercontent.com/alexwelcing/lupine-rhizo/';
const origin = 'https://library.lupine.science';
export const basePath = id => '/replays/' + id.toLowerCase() + '.v1';
export const downloads = Object.keys(filesById).flatMap(id => [basePath(id) + '.zip', basePath(id) + '.json']);

function manifestFor(r, aggregate) {
  const alloy = r.id === 'FCC-ALLOY-01';
  const includedPath = alloy ? 'replication/alloy-lattice/summary.json' : 'docs/releases/replay-2026-12-28.v1.json';
  const files = filesById[r.id].map(([path, bytes, sha256]) => {
    // Original prediction archive, frozen reference extracts, and calculation
    // code were published at distinct commits. All also match the kit checkout.
    let revision = r.revision;
    if (alloy && path.startsWith('data/')) revision = r.archiveRevision;
    if (alloy && /\/(PROTOCOL\.md|references\.json)$/.test(path)) revision = r.protocolRevision;
    if (r.inputs?.some(input => input.path === path)) revision = r.inputRevision;
    if (!/^[a-f0-9]{40}$/.test(revision) || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(?:\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)+$/.test(path)) {
      throw Error('Invalid replay source ' + path);
    }
    return { path, bytes, sha256, url: raw + revision + '/' + path, included: path === includedPath };
  });
  const scripts = r.commands.map(command => /^python3 -I -B ([a-z0-9_/-]+\.py)(?: -v)?$/.exec(command)?.[1]);
  if (scripts.length !== 2 || scripts.some(path => !files.some(f => f.path === path && path.endsWith('.py'))) ||
      files.find(f => f.path === scripts[0])?.sha256 !== r.verifierSha256 ||
      files.find(f => f.included)?.sha256 !== r.recordSha256 || sha(aggregate) !== r.recordSha256) {
    throw Error('Replay pins disagree with the published record for ' + r.id);
  }
  return { schema: 'lupine.replay-files.v1', id: r.id, revision: r.revision,
    python: r.python.replace('+', '').split('.').map(Number), scripts, files };
}

function guide(r, extra) {
  return `Lupine Science · ${r.id}
${r.title}
${r.scope}

Before running code, compare the ZIP's SHA-256 with the value at
https://library.lupine.science/evidence/ and inspect prepare.py and manifest.json.
A checksum establishes byte identity. It does not authenticate the publisher.

Use Python ${r.python} with the standard library. Open a terminal in this extracted
folder. The ZIP contains the published result. The remaining ${extra.fetchFiles} files
(${extra.fetchBytes} bytes before transport overhead) stay at the public source.
Review the original terms and attribution before fetching them.
${r.attribution || r.article}

1. Prepare once. This only downloads missing files and checks their hashes.
   python3 -I -B prepare.py --fetch

   Or use a local Rhizo checkout with LF line endings, without any network.
   python3 -I -B prepare.py --from-checkout /path/to/lupine-rhizo
   https://github.com/alexwelcing/lupine-rhizo/tree/${r.revision}

2. Disconnect. Verify all files without executing the downloaded programs.
   python3 -I -B prepare.py

3. After reviewing the two pinned programs, repeat the arithmetic and tests offline.
   python3 -I -B prepare.py --run

Keep this entire directory together. To resume a failed download, repeat step 1.
A mismatch never overwrites your local changes. Extract a new copy to start again.
The public source files may include historical machine paths. Keep upstream notices
and review individual data terms before sharing any prepared collection.

The original commands from the sources directory are
${r.commands.join('\n')}

Lupine Science (2026). Unchanged aggregate and first-party text under CC BY 4.0.
https://creativecommons.org/licenses/by/4.0/
${r.article}
The Library helper is MIT licensed. See LICENSE.txt.
Third-party materials retain their original terms.
`;
}

export function starter(r, aggregate) {
  const manifest = manifestFor(r, aggregate);
  const text = JSON.stringify(manifest, null, 2) + '\n';
  const manifestSha256 = sha(text);
  const extra = manifest.files.filter(f => !f.included);
  const size = { fetchFiles: extra.length, fetchBytes: extra.reduce((n, f) => n + f.bytes, 0) };
  const prefix = r.id.toLowerCase() + '/';
  const members = {
    [prefix + 'manifest.json']: text,
    [prefix + 'prepare.py']: read('./prepare-replay.py').replace('__MANIFEST_SHA256__', manifestSha256),
    [prefix + 'README.txt']: guide(r, size),
    [prefix + 'LICENSE.txt']: read('../LICENSE'),
    [prefix + 'sources/' + manifest.files.find(f => f.included).path]: aggregate.toString('utf8'),
  };
  const bytes = execFileSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-I', '-B', fileURLToPath(new URL('./replay-zip.py', import.meta.url))],
    { input: JSON.stringify(members) });
  const base = origin + basePath(r.id);
  return { bytes, text, metadata: {
    url: base + '.zip', bytes: bytes.length, sha256: sha(bytes),
    manifest: base + '.json', manifestSha256, ...size,
  } };
}
