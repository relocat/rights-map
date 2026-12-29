// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The profile page belongs to the answers card's current context: opening a topic, going back to the topic
// list and switching the phone sheet to the result each close it, so a later return never lands on a stale page.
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
const COUNTRY_TOPIC = RULES.topics.find((topic) => !engine.isAuthorityTopic(topic));

/** Callbacks over a state whose profile page is already open. */
function buildCallbacksWithOpenProfile() {
  // A set citizenship: a topic that needs it would stay locked without one.
  const store = { facts: () => ({ citizenships: ['PL'] }), set() {}, unset() {} };
  const state = { rules: RULES, today: '2026-10', facts: {}, selectedIso2: null, selectedAgs: null, profileOpen: true };
  const app = { store, state, common, update: (changes) => Object.assign(state, changes), views: {} };
  const modules = { engine, 'ui-sheet-pill': sheetPill, 'factset-store': factsetStore, 'ui-citizenship': citizenship };
  return { callbacks: mapApp.createCallbacks(app, modules, { report() {} }), state };
}

test('opening and closing the profile page toggles its state', () => {
  const { callbacks, state } = buildCallbacksWithOpenProfile();
  callbacks.onCloseProfile();
  assert.equal(state.profileOpen, false);
  callbacks.onOpenProfile();
  assert.equal(state.profileOpen, true);
});

test('opening a topic closes the profile page', () => {
  const { callbacks, state } = buildCallbacksWithOpenProfile();
  callbacks.onPickTopic(COUNTRY_TOPIC.id);
  assert.equal(state.profileOpen, false);
});

test('going back to all topics closes the profile page', () => {
  const { callbacks, state } = buildCallbacksWithOpenProfile();
  callbacks.onBack();
  assert.equal(state.profileOpen, false);
});

test('switching the phone sheet to the result closes the profile page', () => {
  const { callbacks, state } = buildCallbacksWithOpenProfile();
  callbacks.onShowResult();
  assert.equal(state.profileOpen, false);
});

test('switching the phone sheet to the answers leaves an open profile page alone', () => {
  const { callbacks, state } = buildCallbacksWithOpenProfile();
  callbacks.onShowAnswers();
  assert.equal(state.profileOpen, true);
});
