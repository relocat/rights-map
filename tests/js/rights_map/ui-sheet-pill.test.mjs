// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the phone summary pill: badge text, which sheet is shown, the pill's text, accessible name,
// Edit/Done toggle and visibility.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const pill = await load('ui-sheet-pill.js');
const common = await load('ui-common.js');
const engine = await load('engine.js');
const resultView = await load('ui-result.js');
const requirementsView = await load('ui-wizard-requirements.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const AUTHORITY_TOPIC = 'de-naturalisation';
const COUNTRY_TOPIC = 'eu-blue-card';
const STEP_ANSWERS = 2;

function fakeElement(tag) {
  const element = {
    tag, attributes: {}, children: [], textContent: '', hidden: false, listeners: {}, focused: false,
    setAttribute(name, value) { element.attributes[name] = String(value); },
    getAttribute: (name) => element.attributes[name] ?? null,
    addEventListener(name, handler) { element.listeners[name] = handler; },
    append(...nodes) { element.children.push(...nodes); },
    replaceChildren(...nodes) { element.children = nodes; },
    removeAttribute(name) { delete element.attributes[name]; },
    getClientRects: () => (element.hidden ? [] : [{}]),
    classes: new Set(),
    classList: { toggle(name, force) { if (force) element.classes.add(name); else element.classes.delete(name); } },
    focus() { element.focused = true; },
  };
  return element;
}
globalThis.document = {
  activeElement: null,
  createElementNS: (_namespace, name) => fakeElement(name),
  createTextNode: (value) => ({ textContent: value, children: [] }),
};
const textOf = (node) => node.textContent + node.children.map(textOf).join('');
const hasClass = (node, name) => (node.attributes?.class ?? '').split(/\s+/).includes(name);
const findAll = (node, predicate) => [predicate(node) ? node : null, ...node.children.flatMap((child) => findAll(child, predicate))].filter(Boolean);

const deps = { common, engine, modules: { 'ui-result': resultView, 'ui-wizard-requirements': requirementsView } };
const openResult = { missing: [], statuses: { AA: { status: 'ok' }, BB: { status: 'ok' }, CC: { status: 'blocked' } } };
const requirement = (state) => ({ title: 'x', state });
const stateFor = (topicId, overrides = {}) => ({
  rules: RULES, topicId, step: STEP_ANSWERS, sheetView: 'result', result: { requirements: [], missing: [], statuses: {} },
  authorityResult: null, selectedIso2: null, selectedAgs: null, facts: {}, today: '2026-10', ...overrides,
});

test('badgeText: an authority topic that can apply now says "Apply now"', () => {
  const state = stateFor(AUTHORITY_TOPIC, { authorityResult: { estimate: { canApplyNow: true } } });
  assert.equal(pill.badgeText(state, deps), 'Apply now');
});

test('badgeText: "Apply now" without a district, from the estimate the Result card shows', () => {
  const facts = { de_residence_since: '2015' };
  const state = stateFor(AUTHORITY_TOPIC, { facts, authorityResult: null, selectedAgs: null });
  assert.equal(pill.badgeText(state, deps), 'Apply now');
});

test('resultBadge: "Apply now" with an unmet requirement is a warning to check, not hidden', () => {
  const requirements = [requirement('met'), requirement('unmet')];
  const state = stateFor(AUTHORITY_TOPIC, { result: { requirements }, authorityResult: { estimate: { canApplyNow: true } } });
  assert.deepEqual(pill.resultBadge(state, deps), { text: 'Apply now · 1 to check', isWarning: true });
});

test('resultBadge: "Apply now" with every requirement met carries no warning', () => {
  const state = stateFor(AUTHORITY_TOPIC, { result: { requirements: [requirement('met')] }, authorityResult: { estimate: { canApplyNow: true } } });
  assert.deepEqual(pill.resultBadge(state, deps), { text: 'Apply now', isWarning: false });
});

test('badgeText: an authority topic counts unmet requirements', () => {
  const requirements = [requirement('met'), requirement('unmet'), requirement('unanswered'), requirement('info')];
  const state = stateFor(AUTHORITY_TOPIC, { result: { requirements } });
  assert.equal(pill.badgeText(state, deps), '1 not met');
});

test('badgeText: an authority topic with nothing unmet and no apply-now has no badge', () => {
  const state = stateFor(AUTHORITY_TOPIC, { result: { requirements: [requirement('met')] } });
  assert.equal(pill.badgeText(state, deps), null);
});

test('badgeText: a country topic shows the open-country count', () => {
  assert.equal(pill.badgeText(stateFor(COUNTRY_TOPIC, { result: openResult }), deps), '2 open');
});

test('badgeText: a country topic without a count has no badge', () => {
  const state = stateFor(COUNTRY_TOPIC, { result: { missing: ['age'], statuses: {} } });
  assert.equal(pill.badgeText(state, deps), null);
});

test('badgeText: the topic step has no badge', () => {
  assert.equal(pill.badgeText(stateFor(null, { step: 1, result: null }), deps), null);
});

test('isResultSheetShown: the result view at step 2; an open place at step 1; never otherwise', () => {
  assert.equal(pill.isResultSheetShown(stateFor(COUNTRY_TOPIC, { sheetView: 'result' })), true);
  assert.equal(pill.isResultSheetShown(stateFor(COUNTRY_TOPIC, { sheetView: 'answers' })), false);
  assert.equal(pill.isResultSheetShown(stateFor(null, { step: 1, sheetView: 'result' })), false);
  assert.equal(pill.isResultSheetShown(stateFor(null, { step: 1, sheetView: 'answers', selectedIso2: 'DE' })), true);
  assert.equal(pill.isResultSheetShown(stateFor(null, { step: 1, selectedAgs: '11000' })), true);
});

function build(callbacks = {}) {
  const root = fakeElement('div');
  const view = pill.createSheetPill(root, callbacks, deps);
  return { root, view };
}
const pillButton = (root) => findAll(root, (node) => hasClass(node, 'rm-sheet-pill'))[0];
const statusOf = (root) => findAll(root, (node) => hasClass(node, 'rm-sheet-badge'))[0];
const topicTitle = (topicId) => engine.findTopic(RULES, topicId).title;

test('initialSheetView: answers until the visitor has stored an answer for the topic, then the result', () => {
  const factIds = new Set(['degree', 'bc_job_offer']);
  assert.equal(pill.initialSheetView({}, factIds), 'answers');
  assert.equal(pill.initialSheetView({ unrelated: 'x' }, factIds), 'answers');
  assert.equal(pill.initialSheetView({ degree: [] }, factIds), 'answers');
  assert.equal(pill.initialSheetView({ degree: 'uni' }, factIds), 'result');
  // An operator default the visitor never touched is not an answer.
  assert.equal(pill.initialSheetView({ degree: 'uni' }, factIds, { degree: 'uni' }), 'answers');
  assert.equal(pill.initialSheetView({ degree: 'none' }, factIds, { degree: 'uni' }), 'result');
});

test('initialSheetView: a fact asked on the topic list is not a topic answer (a citizenship alone keeps the answers view)', () => {
  const factIds = new Set(['citizenships', 'ua_military_obligation']);
  const askedElsewhere = ['citizenships'];
  assert.equal(pill.initialSheetView({ citizenships: ['UA'] }, factIds, {}, askedElsewhere), 'answers');
  assert.equal(pill.initialSheetView({ citizenships: ['UA'] }, factIds, {}), 'result', 'without the list it counts, as before');
  assert.equal(pill.initialSheetView({ citizenships: ['UA'], ua_military_obligation: 'no' }, factIds, { ua_military_obligation: 'yes' }, askedElsewhere), 'result');
});

test('the second separator is visually hidden but stays in the accessible name', () => {
  const { root, view } = build();
  view.render(stateFor(COUNTRY_TOPIC, { result: openResult }));
  const hidden = findAll(root, (node) => hasClass(node, 'rm-visually-hidden'));
  assert.equal(hidden.length, 1);
  assert.equal(textOf(hidden[0]), ' · ');
  assert.equal(textOf(pillButton(root)), `${topicTitle(COUNTRY_TOPIC)} · 2 open · Edit`);
});

test('the pill reads "<topic> · <status> · Edit" and its accessible name is that text', () => {
  const { root, view } = build();
  view.render(stateFor(COUNTRY_TOPIC, { result: openResult }));
  assert.equal(textOf(pillButton(root)), `${topicTitle(COUNTRY_TOPIC)} · 2 open · Edit`);
  assert.equal(statusOf(root).textContent, '2 open');
  assert.equal(pillButton(root).attributes.type, 'button');
});

test('without a status the pill is "<topic> · Edit"', () => {
  const { root, view } = build();
  view.render(stateFor(COUNTRY_TOPIC, { result: { missing: ['age'], statuses: {} } }));
  assert.equal(textOf(pillButton(root)), `${topicTitle(COUNTRY_TOPIC)} · Edit`);
});

test('on the answers view the action reads "Done"', () => {
  const { root, view } = build();
  view.render(stateFor(COUNTRY_TOPIC, { sheetView: 'answers', result: openResult }));
  assert.equal(textOf(pillButton(root)), `${topicTitle(COUNTRY_TOPIC)} · 2 open · Done`);
});

test('the status takes the warning style only while it flags something to check', () => {
  const { root, view } = build();
  const applyNow = { estimate: { canApplyNow: true } };
  view.render(stateFor(AUTHORITY_TOPIC, { result: { requirements: [requirement('unmet')] }, authorityResult: applyNow }));
  assert.equal(statusOf(root).classes.has('rm-sheet-badge-warning'), true);
  view.render(stateFor(AUTHORITY_TOPIC, { result: { requirements: [requirement('met')] }, authorityResult: applyNow }));
  assert.equal(statusOf(root).classes.has('rm-sheet-badge-warning'), false);
});

test('Edit opens the answers and Done returns to the result', () => {
  const calls = [];
  const { root, view } = build({ onShowAnswers: () => calls.push('answers'), onShowResult: () => calls.push('result') });
  view.render(stateFor(COUNTRY_TOPIC, { sheetView: 'result' }));
  pillButton(root).listeners.click();
  view.render(stateFor(COUNTRY_TOPIC, { sheetView: 'answers' }));
  pillButton(root).listeners.click();
  // On the result view the pill says Edit (opens the answers); on the answers view it says Done.
  assert.deepEqual(calls, ['answers', 'result']);
});

test('the pill button names, in aria-controls, the card its action will show', () => {
  const { root, view } = build();
  view.render(stateFor(COUNTRY_TOPIC, { sheetView: 'result' }));
  assert.equal(pillButton(root).attributes['aria-controls'], pill.PANEL_IDS.answers);
  view.render(stateFor(COUNTRY_TOPIC, { sheetView: 'answers' }));
  assert.equal(pillButton(root).attributes['aria-controls'], pill.PANEL_IDS.result);
});

test('the pill is hidden on the topic step and shown on step 2', () => {
  const { root, view } = build();
  view.render(stateFor(null, { step: 1, result: null }));
  assert.equal(root.hidden, true);
  view.render(stateFor(COUNTRY_TOPIC));
  assert.equal(root.hidden, false);
});

test('the same button element survives re-renders so keyboard focus stays on it', () => {
  const { root, view } = build();
  view.render(stateFor(COUNTRY_TOPIC));
  const first = pillButton(root);
  view.render(stateFor(COUNTRY_TOPIC, { sheetView: 'result' }));
  assert.equal(pillButton(root), first);
});

test('source never uses innerHTML', () => {
  assert.ok(!readFileSync(join(PUBLIC_DIR, 'ui-sheet-pill.js'), 'utf8').includes('innerHTML'));
});
