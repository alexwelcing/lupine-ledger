#!/usr/bin/env node
import assert from 'node:assert/strict';
import test from 'node:test';

import { parseHashRoute, parseKnowledgeGraphHash, initialRelationsFor } from '../src/knowledgeGraphView.js';

test('parseHashRoute keeps graph query parameters out of the route name', () => {
  assert.deepEqual(parseHashRoute('#/graph?focus=tag%3Amlip'), { path: 'graph', arg: '' });
  assert.deepEqual(parseHashRoute('#/graph/article-one?mode=local'), { path: 'graph', arg: 'article-one' });
});

test('historical article links enter the existing catalog-checked reader', () => {
  for (const id of ['formal-audit', 'formal-vision', 'formal-methodology', 'formal-hypotheses', 'synthetic-removed']) {
    assert.deepEqual(parseHashRoute('#/article/' + id + '?passage=a'), parseHashRoute('#/read/' + id));
  }
  assert.equal(parseHashRoute('#/articles/formal-audit').path, 'articles');
  assert.deepEqual(parseHashRoute('#/read/ai-and-data#amendments'), { path: 'read', arg: 'ai-and-data' });
});

test('parseKnowledgeGraphHash restores graph focus and filter state', () => {
  assert.deepEqual(parseKnowledgeGraphHash('#/graph'), {
    initialFocus: '',
    initialState: {},
  });
  assert.deepEqual(
    parseKnowledgeGraphHash('#/graph/article%20one?mode=topics&q=lean+proof&rels=tagged%2Cco-topic'),
    {
      initialFocus: 'article one',
      initialState: {
        mode: 'topics',
        query: 'lean proof',
        relations: 'tagged,co-topic',
      },
    },
  );
  assert.deepEqual(parseKnowledgeGraphHash('#/graph?focus=tag%3Amlip'), {
    initialFocus: '',
    initialState: { focusNodeId: 'tag:mlip' },
  });
});


test('ontology filters include classification edges and expand legacy bookmarks', () => {
  const defaults = initialRelationsFor('ontology');
  assert.ok(defaults.has('hasDominantErrorType'));
  assert.ok(defaults.has('hasErrorType'));
  const legacy = initialRelationsFor('ontology', 'inheritsErrorFrom');
  assert.deepEqual([...legacy].sort(), ['hasDominantErrorType', 'hasErrorType', 'inheritsErrorFrom'].sort());
  assert.deepEqual([...initialRelationsFor('ontology', 'hasErrorType')], ['hasErrorType']);
  assert.equal(initialRelationsFor('ontology', 'none').size, 0);
});
