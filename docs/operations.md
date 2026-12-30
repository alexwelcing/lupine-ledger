# Operations

The production Library is `https://library.lupine.science`, deployed to
Cloudflare Pages project `lupine-ledger`. Rhizo owns scientific claims and the
reviewed public activity feed; Ledger owns their reader and presentation.

## Local development and content refresh

For content review alone, use [the offline bundle check](../README.md#check-an-article-bundle).
To develop the reader, use Git Bash on Windows and run the following from
a checkout with the committed articles.

```sh
npm ci
npm run content:verify
npm test
node scripts/serve.js
```

The local reader is `http://localhost:5173`. Check shelves, search, representative
articles, reader settings, activity states and the service worker. The activity
panel must remain useful when its public endpoint is unavailable.

Only when refreshing content, run `npm run content:sync` before checking it.
This replaces `content/latest/` with the science export from
`../lupine-rhizo/exports/library-content/latest`. Set `SCIENCE_REPO` or
`LIBRARY_CONTENT_EXPORT` to select another reviewed export. Do not hand-edit
`content/latest/` to change claims; regenerate it from Rhizo. The reviewed
activity snapshot is a separate contract at `content/research-activity.json`.
See [activity operations](research-activity.md) for configuration and freshness.

## Cloudflare Pages deployment

The GitHub verify job uses the Ubuntu 26.04 image’s Node 24 and npm 11.
It runs `npm ci`, `npm run pages:build` and `npm run test:dist` in a fresh
checkout. Deployment builds separately from the same revision.
Main pushes affecting deployable files and explicit workflow dispatches can
deploy. Pull requests verify without deployment credentials.
Required deployment secrets are `CLOUDFLARE_ACCOUNT_ID` and
`CLOUDFLARE_API_TOKEN`.

`pages:build` syncs an available sibling Rhizo export, then verifies and builds.
CI uses the committed article bundle when the sibling is absent. Set
`REQUIRE_LIBRARY_CONTENT_EXPORT=1` when a local release must consume that export.

Only the deployment job needs Wrangler. It prepares a separate locked copy
with install scripts disabled and checks the CLI before the upload step
receives the Cloudflare variables. Routine reader builds skip this tool.

For an authorized manual release, use Node 24 and npm 11 as in CI. Prepare
the output and CLI from the repository root with the Cloudflare variables unset.

```sh
npm ci
npm run pages:build
npm run test:dist
npm ci --prefix scripts/deploy-tools --ignore-scripts
node scripts/deploy-tools/node_modules/wrangler/bin/wrangler.js pages deploy --help
```

Then use the existing deployment credentials only for the upload.

```sh
npm run pages:deploy
```

`pages:deploy` publishes the existing `dist/` directory to the production `main`
branch; it does not build. Non-production workflow dispatches use their branch
name and produce a Pages branch deployment. Confirm the intended branch before
releasing. The old `cloudbuild.yaml`, Dockerfile and nginx configuration are
retained for historical compatibility; they are not the current release path.

## Live checks

Verify workflow success, the Pages deployment, and the public domain separately:

```sh
curl -fsS https://library.lupine.science/health
curl -fsS https://library.lupine.science/data/library.json
curl -fsS https://library.lupine.science/data/research-activity.json
```

Check the expected build version, reviewed record IDs and source dates; open the
home page on desktop and mobile; test an article link and a source link. Confirm
the live activity API is reachable with CORS from the public domain. A successful
site build does not prove the live feed has been imported.

## Deploy telemetry

The last deploy step attempts one anonymous POST to Glim’s `/ops/report` for
deployment history and its operations graph. This includes branch deployments
and failed deploy jobs. The status is the job status before readback.
`started_at` records when the report was prepared.

Check the deploy summary and warnings. The reporter waits up to five seconds,
follows no redirects and expects a 2xx JSON reply with boolean `reported: true`
and no error field. Even that reply leaves storage and downstream visibility
unverified. Other outcomes raise a warning and a nonblocking step failure.
The deploy result and production readback retain their own checks.

For an unconfirmed report, give the Glim owner the run ID, service, commit
and HTTP status if available. Ask them to confirm the record and the approved
reporting path. A timeout can occur after a write. Avoid repeating a deployment
to resend telemetry. Keep response bodies and credentials out of reports.

## Rollback

Use the Cloudflare Pages deployment history for project `lupine-ledger` to
restore a reviewed previous production deployment, or revert the release
commit through the repository workflow. For the December catalog cutover,
prefer a checked revert to the 70-article bundle at `1e148fd`. The earlier
97-article deployment precedes the [catalog pruning](https://github.com/alexwelcing/lupine-rhizo/commit/7806b63f1dd0da1a72494c642a517005cca64b0a)
and must not be restored. All 70 retained IDs still work. Older bookmarks
outside the export lead to a current catalog link without loading retired files.
Recheck the public domain, build
version, article routes and activity states. Record which deployment is live.
The producer's immutable activity records are not rewritten by a Library rollback.

## Reproducibility records and production read-back

The [December replay](https://library.lupine.science/#/read/public-replay-2026-12-28)
links to the seven input files at the upstream commit. Only the approved
[aggregate](../content/replays/replay-2026-12-28.v1.json) is mirrored. Its
SHA-256 pin in `scripts/public-replay.mjs` covers the input paths and hashes.
The verifier and the article have their own source revisions. Preserve these
distinctions and the original source notices when updating the bundle.

For a release branch under `library/`, CI records the previous public version
and index hash. On main, the deploy job fingerprints the actual build before
upload. The separate readback job makes anonymous GET requests to the Library
domain, checks the Git revision and a digest of the reader shell, indexes,
corpus, replay, corrections and machine-readable files, then looks for the
archived draft warning. It never contacts the live activity API. A failed
read-back after an upload requires checking which revision is live before
retrying or rolling back. Rebuilding the same commit can change timestamps,
so use the digest from that deployment's build log.
