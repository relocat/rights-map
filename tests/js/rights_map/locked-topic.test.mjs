// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// A topic that needs the citizenship never opens, and never stays open, without one. The guard lives in the app layer:
// `onPickTopic` refuses a locked topic, `lockedTopicExit` says when an open topic must give way to the topic list.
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
const MODULES = { engine, 'ui-common': common, 'ui-sheet-pill': sheetPill, 'factset-store': factsetStore, 'ui-citizenship': citizenship };
const LOCKED_TOPIC_ID = 'ua-tp';
const OPEN_TOPIC_ID = 'eu-blue-card';
const SET_CITIZENSHIPS = Object.freeze({ citizenships: ['UA'] });

/** Callbacks over a fake store; `focusCalls` counts how often focus was sent to the citizenship select. */
function build(initialFacts) {
  const facts = { ...initialFacts };
  const writes = [];
  const reports = [];
  const store = { facts: () => ({ ...facts }), set: (id, value) => { facts[id] = value; writes.push(id); }, unset: (id) => { delete facts[id]; } };
  const state = { rules: RULES, today: '2026-10', facts, topicId: null, step: common.STEP_TOPIC, selectedIso2: null, selectedAgs: null };
  const app = { store, state, common, update: (changes) => Object.assign(state, changes), views: { wizard: { focusCitizenshipEditor() { app.focusCalls += 1; } } }, focusCalls: 0 };
  const callbacks = mapApp.createCallbacks(app, MODULES, { report: (topicId) => reports.push(topicId) });
  return { app, callbacks, state, writes, reports };
}

test('picking a locked topic does not open it: no state change, no defaults, no count, focus goes to the citizenship select', () => {
  const { app, callbacks, state, writes, reports } = build({});
  callbacks.onPickTopic(LOCKED_TOPIC_ID);
  assert.equal(state.topicId, null);
  assert.equal(state.step, common.STEP_TOPIC);
  assert.deepEqual(writes, []);
  assert.deepEqual(reports, []);
  assert.equal(app.focusCalls, 1);
});

test('picking a topic that does not need the citizenship opens it without one', () => {
  const { app, callbacks, state } = build({});
  callbacks.onPickTopic(OPEN_TOPIC_ID);
  assert.equal(state.topicId, OPEN_TOPIC_ID);
  assert.equal(app.focusCalls, 0);
});

test('picking a topic once the citizenship is set opens it and leaves focus alone', () => {
  const { app, callbacks, state, reports } = build(SET_CITIZENSHIPS);
  callbacks.onPickTopic(LOCKED_TOPIC_ID);
  assert.equal(state.topicId, LOCKED_TOPIC_ID);
  assert.deepEqual(reports, [LOCKED_TOPIC_ID]);
  assert.equal(app.focusCalls, 0);
});

const openState = (overrides) => ({ rules: RULES, facts: {}, topicId: LOCKED_TOPIC_ID, step: common.STEP_SITUATION, profileOpen: false, ...overrides });

test('an open topic that needs the citizenship gives way to step 1 when none is set', () => {
  const exit = mapApp.lockedTopicExit(MODULES, openState({}));
  assert.equal(exit.topicId, null);
  assert.equal(exit.step, common.STEP_TOPIC);
  assert.equal(exit.selectedAgs, null);
});

test('no exit while the citizenship is set, while no topic is open, or for a topic that does not need it', () => {
  assert.equal(mapApp.lockedTopicExit(MODULES, openState({ facts: SET_CITIZENSHIPS })), null);
  assert.equal(mapApp.lockedTopicExit(MODULES, openState({ topicId: null, step: common.STEP_TOPIC })), null);
  assert.equal(mapApp.lockedTopicExit(MODULES, openState({ topicId: OPEN_TOPIC_ID })), null);
});

test('the profile page is the visitor editing the answer: the exit waits until it closes', () => {
  assert.equal(mapApp.lockedTopicExit(MODULES, openState({ profileOpen: true })), null);
  assert.notEqual(mapApp.lockedTopicExit(MODULES, openState({ profileOpen: false })), null);
});

test('an emptied list and a stray value count as no citizenship', () => {
  for (const facts of [{ citizenships: [] }, { citizenships: 'UA' }]) {
    assert.notEqual(mapApp.lockedTopicExit(MODULES, openState({ facts })), null, JSON.stringify(facts));
  }
});

test('the app starts with no open topic even when the stored answers have none of the locking facts', () => {
  const store = { facts: () => ({ german: 'B1' }), isPersistent: true };
  const state = mapApp.createInitialState(RULES, store, common, sheetPill);
  assert.equal(state.topicId, null);
  assert.equal(state.step, common.STEP_TOPIC);
});
