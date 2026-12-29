// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// A topic's operator defaults are applied, and its topic-open report sent, at most once per topic per
// page view, so arrowing through the Topic dropdown (one change event per topic) leaves no defaults
// behind and does not inflate the counter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const mapApp = await load('map-app.js');
const engine = await load('engine.js');
const common = await load('ui-common.js');
const sheetPill = await load('ui-sheet-pill.js');
const factsetStore = await load('factset-store.js');
const citizenship = await load('ui-citizenship.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const TODAY = '2026-10';
const TOPIC_WITH_DEFAULTS = RULES.topics.find((topic) => !engine.isAuthorityTopic(topic) && Object.keys(topic.defaults ?? {}).length > 0);
const OTHER_TOPIC = RULES.topics.find((topic) => !engine.isAuthorityTopic(topic) && topic.id !== TOPIC_WITH_DEFAULTS.id);

/** A citizenship the visitor set on the topic list: a topic that needs it stays locked (never opens) without one. */
const SET_CITIZENSHIPS = Object.freeze({ citizenships: ['PL'] });

/** A fact store that records every write; `facts()` returns the writes so far. Starts with the visitor's citizenship. */
function recordingStore() {
  const facts = { ...SET_CITIZENSHIPS };
  const writes = [];
  return { writes, facts: () => ({ ...facts }), set: (factId, value) => { facts[factId] = value; writes.push(factId); }, unset: (factId) => { delete facts[factId]; } };
}

function buildCallbacks() {
  const store = recordingStore();
  const reports = [];
  const state = { rules: RULES, today: TODAY, facts: {}, selectedIso2: null, selectedAgs: null };
  const app = { store, state, common, update: (changes) => Object.assign(state, changes), views: {} };
  const modules = { engine, 'ui-sheet-pill': sheetPill, 'factset-store': factsetStore, 'ui-citizenship': citizenship };
  return { callbacks: mapApp.createCallbacks(app, modules, { report: (topicId) => reports.push(topicId) }), store, reports };
}

test('the fixture topic really has defaults to apply', () => {
  assert.ok(TOPIC_WITH_DEFAULTS, 'a country topic with defaults');
  assert.ok(OTHER_TOPIC, 'a second country topic');
});

test('createOpenedTopics is true only the first time per topic', () => {
  const opened = mapApp.createOpenedTopics();
  assert.equal(opened.markFirstOpen('a'), true);
  assert.equal(opened.markFirstOpen('a'), false);
  assert.equal(opened.markFirstOpen('b'), true);
});

test('switching back and forth reports each topic once and writes its defaults once', () => {
  const { callbacks, store, reports } = buildCallbacks();
  callbacks.onPickTopic(TOPIC_WITH_DEFAULTS.id);
  const writesAfterFirstOpen = store.writes.length;
  assert.ok(writesAfterFirstOpen > 0, 'defaults were written on the first open');
  callbacks.onPickTopic(OTHER_TOPIC.id);
  callbacks.onPickTopic(TOPIC_WITH_DEFAULTS.id);
  callbacks.onPickTopic(OTHER_TOPIC.id);
  assert.deepEqual(reports, [TOPIC_WITH_DEFAULTS.id, OTHER_TOPIC.id]);
  const defaultsOfOther = Object.keys(engine.defaultFactsFor(RULES, OTHER_TOPIC.id, {}));
  const expectedWrites = writesAfterFirstOpen + defaultsOfOther.length;
  assert.equal(store.writes.length, expectedWrites, 'no default is written a second time');
});

test('a default the visitor cleared stays cleared when the topic is opened again', () => {
  const { callbacks, store } = buildCallbacks();
  callbacks.onPickTopic(TOPIC_WITH_DEFAULTS.id);
  const [clearedFactId] = Object.keys(TOPIC_WITH_DEFAULTS.defaults);
  store.unset(clearedFactId);
  callbacks.onPickTopic(OTHER_TOPIC.id);
  callbacks.onPickTopic(TOPIC_WITH_DEFAULTS.id);
  assert.equal(store.facts()[clearedFactId], undefined);
});

test('opening a topic whose defaults name the citizenships (an override) never writes them', () => {
  const rules = structuredClone(RULES);
  const topic = rules.topics.find((candidate) => candidate.id === TOPIC_WITH_DEFAULTS.id);
  topic.defaults = { ...topic.defaults, citizenships: ['UA'] };
  const store = recordingStore();
  const state = { rules, today: TODAY, facts: {}, selectedIso2: null, selectedAgs: null };
  const app = { store, state, common, update: (changes) => Object.assign(state, changes), views: {} };
  const modules = { engine, 'ui-sheet-pill': sheetPill, 'factset-store': factsetStore, 'ui-citizenship': citizenship };
  mapApp.createCallbacks(app, modules, { report() {} }).onPickTopic(topic.id);
  assert.ok(store.writes.length > 0, 'the other defaults were written');
  assert.equal(store.writes.includes('citizenships'), false);
  assert.deepEqual(store.facts().citizenships, SET_CITIZENSHIPS.citizenships, 'the override did not replace the visitor answer');
});
