# Lupine Library (library.lupine.science)

Lupine Science measures where machine-learned models of atoms go wrong, against
published references and pass/fail gates set in advance, and publishes every
verdict, failures included.

This repository is the reader for that public record at
[library.lupine.science](https://library.lupine.science): each tested claim with
its status, its evidence and the corrections since. No Lupine paper has been
peer-reviewed or accepted yet. Retired public claims are listed in the
[corrections log](https://lupine.science/corrections/).

The science itself (claims, ledgers, papers, raw evidence) lives in
[lupine-rhizo](https://github.com/alexwelcing/lupine-rhizo) and arrives here as
a versioned, hash-checked bundle.

## Check a result

[Replays and corrections](https://library.lupine.science/evidence/) works
without JavaScript. The [evidence catalog](https://library.lupine.science/data/evidence.v1.json)
maps each article to its reviewed revision and Markdown SHA-256. Check
`status` and `editorialCorrection` separately. A correction may withdraw one
claim without assigning a new verdict to the entire article.

FCC-ALLOY-01 is a retrospective replay from the [public Rhizo kit](https://github.com/alexwelcing/lupine-rhizo/tree/7bb1684d64dd654eb5e7996e0189f956217203ab/replication/alloy-lattice).
For either replay, open [Replays and corrections](https://library.lupine.science/evidence/),
compare the starter ZIP’s SHA-256 with the published value and extract it.
Read `README.txt`, `manifest.json` and `prepare.py`. The ZIP includes the
unchanged aggregate, instructions, file list, helper and licence. The
calculation programs and inputs stay at their public sources. Check the
source terms before fetching them.

In the extracted directory, use Python 3.11+ for the alloy replay or 3.10+
for the December checks. Only the standard library is needed. Prepare once
with `python3 -I -B prepare.py --fetch`, or use
`python3 -I -B prepare.py --from-checkout /path/to/lupine-rhizo` with the
pinned revision and LF line endings. Preparation checks every file and
leaves existing files in place. Keep the prepared directory together.

- To verify offline, run `python3 -I -B prepare.py`.
- After reviewing both pinned programs, run `python3 -I -B prepare.py --run`
  to check the files again and repeat the arithmetic and tests offline.
  A mismatch stops the replay. Extract a fresh copy to recover.

Each replay's `starter` in the evidence catalog links the ZIP and a standalone
file manifest, with SHA-256 for both. Each file has its own raw URL at a
specific commit, size, digest and inclusion flag. A build never fetches those
source files. Any future change to the pinned inputs needs a reviewed file
list and a new versioned path.

## Check an article bundle

With Node 22+ already on PATH, run this from the repository root. It checks
the committed manifest, source revision metadata, file sizes, SHA-256 hashes
and public activity data offline. It needs no npm packages or Rhizo checkout.

```sh
node scripts/verify-content.mjs
```

To check a proposed export in place, set `LIBRARY_CONTENT_BUNDLE` to its
directory. This leaves the checked-in articles untouched. The activity check
still uses Ledger’s own snapshot.

## Develop the reader

Site builds and tests use Node 22+, npm, Python 3.11+ and Git. Start with
the committed articles. Only [refresh the export](docs/operations.md#local-development-and-content-refresh)
when publishing a reviewed content change.

```sh
npm ci
npm run dev             # build and serve at http://localhost:5173
```

Run `npm test` for a fresh build and tests. After a Pages build, use
`npm run test:dist` to test that exact output without rebuilding.

## More

- [Repository map](docs/repository-map.md): what this repo owns, build and deploy
- [Content contract](docs/content-contract.md) and [research activity](docs/research-activity.md)
- [First screen and field](docs/cinematic-library.md)
- [Operations](docs/operations.md) and [release checklist](docs/release-checklist.md)
- [How this repo fits with the other Lupine repositories](LUPINE.md)

## Licences

You can reuse our code (MIT) and our first-party text and data (CC BY 4.0)
with attribution and no share-alike obligations. Third-party material keeps its
own licence: [LICENSE](LICENSE), [LICENSE-CONTENT.md](LICENSE-CONTENT.md),
[LICENSE-DATA.md](LICENSE-DATA.md), [NOTICE.md](NOTICE.md).

## Contact

Research partners, model builders, press and investors: alex@lupinesci.com.
