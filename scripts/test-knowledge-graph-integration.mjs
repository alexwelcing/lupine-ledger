#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('knowledge graph build, validation, CI, route assets, and styles stay wired together', () => {
  const packageJson = JSON.parse(read('../package.json'));
  const build = read('./build.js');
  const buildTest = read('./test-build.mjs');
  const workflow = read('../.github/workflows/deploy.yml');
  const app = read('../src/app.js');
  const styles = read('../src/styles.css');

  assert.match(packageJson.scripts['graph:build'], /build-knowledge-graph\.mjs/);
  assert.match(packageJson.scripts['ontology:build'], /build-ontology\.mjs/);
  const checks = packageJson.scripts['test:dist'];
  assert.match(checks, /test-knowledge-graph/);
  assert.match(checks, /test-ontology/);
  assert.match(checks, /check-graph\.js/);
  assert.match(checks, /check-ontology\.mjs/);
  assert.match(build, /writeKnowledgeGraph/);
  assert.match(build, /writeOntology/);
  assert.match(buildTest, /knowledge-graph\.json/);
  assert.match(buildTest, /knowledgeGraphView\.js/);
  const verify = workflow.split('\n  deploy:')[0];
  assert.match(verify, /run: npm run pages:build[\s\S]*?run: npm run test:dist\s*$/m);
  assert.doesNotMatch(verify, /run: npm (?:run )?test(?:\s|$)/);
  assert.match(workflow, /pull_request:[\s\S]*?- 'docs\/\*\*'/);
  assert.doesNotMatch(workflow, /push:[\s\S]*?- 'docs\/\*\*'[\s\S]*?workflow_dispatch:/);
  assert.doesNotMatch(workflow, /push:[\s\S]*?- 'README\.md'[\s\S]*?workflow_dispatch:/);
  assert.match(app, /renderKnowledgeGraphView/);
  assert.match(app, /path === 'graph'/);

  for (const selector of [
    '.kg',
    '.kg-head',
    '.kg-toolbar',
    '.kg-mode',
    '.kg-relation-chip',
    '.kg-body',
    '.kg-canvas',
    '.kg-svg',
    '.kg-link',
    '.kg-node',
    '.kg-node-label',
    '.kg-legend',
    '.kg-inspector',
    '.kg-relation-item',
    '.kg-match-item',
  ]) {
    assert.match(styles, new RegExp(`\\${selector}\\b`), `missing ${selector} style`);
  }
});
