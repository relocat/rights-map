// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the result container: the open-country count, the summary strings, and the slot
// composition (order, step-1 hiding, summary visibility, scroll host). Parts are recording stubs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const resultView = await load('ui-result.js');
const common = await load('ui-common.js');
const engine = await load('engine.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const AUTHORITY_TOPIC = 'de-naturalisation';
const COUNTRY_TOPIC = 'eu-blue-card';
const STATUS_OK = { status: 'ok' };
const STATUS_BLOCKED = { status: 'blocked' };
const STEP_ANSWERS = 2;

function fakeElement(tag) {
  const element = {
    tag, attributes: {}, children: [], textContent: '', hidden: false, className: '',
    setAttribute(name, value) { element.attributes[name] = String(value); },
    getAttribute: (name) => element.attributes[name] ?? null,
    addEventListener() {},
    append(...nodes) { element.children.push(...nodes); },
    replaceChildren(...nodes) { element.children = nodes; },
    contains: () => false,
  };
  return element;
}
globalThis.document = {
  activeElement: null,
  createElementNS: (_namespace, tag) => fakeElement(tag),
  createTextNode: (value) => ({ textContent: value, children: [] }),
};
const hasClass = (node, name) => (node.attributes?.class ?? '').split(/\s+/).includes(name);
const textOf = (node) => node.textContent + node.children.map(textOf).join('');
const childWithClass = (root, name) => root.children.find((node) => hasClass(node, name));

/** Like the real place views, the detail and authority stubs hide their root while nothing is selected. */
const PLACE_SELECTION_KEY = Object.freeze({ createDetail: 'selectedIso2', createAuthorityCard: 'selectedAgs' });

function stubParts(log) {
  const make = (name) => (rootElement, callbacks, deps) => {
    const entry = { name, rootElement, deps, renders: 0 };
    log.push(entry);
    return {
      render(state) {
        entry.renders += 1;
        const selectionKey = PLACE_SELECTION_KEY[name];
        if (selectionKey !== undefined) rootElement.hidden = (state[selectionKey] ?? null) === null;
      },
    };
  };
  return Object.fromEntries(
    ['createResultHeader', 'createSummaryTips', 'createRequirements', 'createNextStep', 'createOrigin', 'createTips', 'createDetail', 'createAuthorityCard']
      .map((name) => [name, make(name)]),
  );
}

function build() {
  const log = [];
  const root = fakeElement('aside');
  const view = resultView.createResult(root, {}, { common, engine, parts: stubParts(log) });
  return { log, root, view };
}

const stateFor = (topicId, result, step = STEP_ANSWERS, selection = {}) => ({
  rules: RULES, topicId, step, result, selectedIso2: null, selectedAgs: null, ...selection,
});
const openResult = { missing: [], statuses: { AA: STATUS_OK, BB: STATUS_OK, CC: STATUS_BLOCKED } };

test('openCountryCount is null without a result, with missing facts, or with no statuses', () => {
  assert.equal(resultView.openCountryCount(null), null);
  assert.equal(resultView.openCountryCount({ missing: ['age'], statuses: { AA: STATUS_OK } }), null);
  assert.equal(resultView.openCountryCount({ missing: [], statuses: {} }), null);
});

test('openCountryCount counts only ok statuses', () => {
  assert.equal(resultView.openCountryCount(openResult), 2);
});

test('openCountryCount gives no number when nothing is closed and more countries are unknown than open', () => {
  const count = (...statuses) => resultView.openCountryCount({ missing: [], statuses: Object.fromEntries(statuses.map((status, index) => [index, { status }])) });
  assert.equal(count('unknown', 'unknown', 'na'), null);
  assert.equal(count('ok', 'unknown', 'unknown'), null);
  assert.equal(count('ok', 'unknown'), 1);
  assert.equal(count('ok', 'unknown', 'unknown', 'restricted'), 1);
  assert.equal(count('unknown', 'unknown', 'blocked'), 0);
  assert.equal(count('na', 'origin'), 0);
});

test('summaryText covers none, one and many', () => {
  assert.equal(resultView.summaryText(0), 'No country open to you yet');
  assert.equal(resultView.summaryText(1), '1 country open to you');
  assert.equal(resultView.summaryText(25), '25 countries open to you');
});

test('slots are appended in order: header, place, summary, summary tips, requirements, next step, origin, tips', () => {
  const { root } = build();
  assert.deepEqual(root.children.map((node) => node.attributes.class), [
    'rm-result-header', 'rm-result-place', 'rm-result-summary', 'rm-summary-tips-slot', 'rm-requirements-slot', 'rm-next-step-slot', 'rm-origin-slot', 'rm-tips-slot',
  ]);
  const place = childWithClass(root, 'rm-result-place');
  assert.deepEqual(place.children.map((node) => node.attributes.class), ['rm-country-place', 'rm-authority-card']);
});

test('the summary line is a polite live region', () => {
  const { root } = build();
  assert.equal(childWithClass(root, 'rm-result-summary').attributes['aria-live'], 'polite');
});

test('the card is always shown, at step 1 too, so its place select is reachable before a topic is chosen', () => {
  const { root, view, log } = build();
  view.render(stateFor(null, null, 1));
  assert.equal(root.hidden, false);
  assert.equal(childWithClass(root, 'rm-result-place').hidden, true);
  view.render(stateFor(COUNTRY_TOPIC, openResult, common.STEP_TOPIC));
  assert.equal(root.hidden, false);
  view.render(stateFor(COUNTRY_TOPIC, openResult));
  assert.equal(root.hidden, false);
  assert.equal(log.length, 8);
  assert.ok(log.every((entry) => entry.renders >= 1));
});

test('the place views know they sit in the result card; the other views do not', () => {
  const { log } = build();
  const flag = (name) => log.find((entry) => entry.name === name).deps.inResultCard;
  assert.equal(flag('createDetail'), true);
  assert.equal(flag('createAuthorityCard'), true);
  assert.equal(flag('createResultHeader'), undefined);
});

test('on the topic step a selected country still shows its card, and only the place block', () => {
  const { root, view } = build();
  view.render(stateFor(null, null, common.STEP_TOPIC, { selectedIso2: 'DE' }));
  assert.equal(root.hidden, false);
  assert.equal(childWithClass(root, 'rm-result-place').hidden, false);
});

test('the place block hides when neither a country nor a district is selected', () => {
  const { root, view } = build();
  view.render(stateFor(COUNTRY_TOPIC, openResult));
  assert.equal(childWithClass(root, 'rm-result-place').hidden, true);
  view.render(stateFor(COUNTRY_TOPIC, openResult, STEP_ANSWERS, { selectedAgs: '11000000' }));
  assert.equal(childWithClass(root, 'rm-result-place').hidden, false);
});

test('the summary is hidden for an authority topic and shown for a country topic', () => {
  const { root, view } = build();
  const summary = childWithClass(root, 'rm-result-summary');
  view.render(stateFor(AUTHORITY_TOPIC, openResult));
  assert.equal(summary.hidden, true);
  view.render(stateFor(COUNTRY_TOPIC, openResult));
  assert.equal(summary.hidden, false);
  assert.equal(textOf(summary), '2 countries open to you');
});

test('the summary is hidden for a country topic whose count is null', () => {
  const { root, view } = build();
  view.render(stateFor(COUNTRY_TOPIC, { missing: ['age'], statuses: {} }));
  assert.equal(childWithClass(root, 'rm-result-summary').hidden, true);
});

test('detail and authority parts get scrollHost equal to the card; others are untouched', () => {
  const { root, log } = build();
  const byName = Object.fromEntries(log.map((entry) => [entry.name, entry]));
  assert.equal(byName.createDetail.deps.scrollHost, root);
  assert.equal(byName.createAuthorityCard.deps.scrollHost, root);
  assert.equal(byName.createTips.deps.scrollHost, undefined);
  assert.equal(byName.createDetail.rootElement.attributes.class, 'rm-country-place');
});

test('the module never assigns innerHTML', () => {
  assert.ok(!readFileSync(join(PUBLIC_DIR, 'ui-result.js'), 'utf8').includes('innerHTML'));
});

test('the summary text is assigned only when it changes', () => {
  const { root, view } = build();
  const summary = childWithClass(root, 'rm-result-summary');
  let writes = 0;
  let current = '';
  Object.defineProperty(summary, 'textContent', { get: () => current, set: (value) => { writes += 1; current = value; } });
  view.render(stateFor(COUNTRY_TOPIC, openResult));
  view.render(stateFor(COUNTRY_TOPIC, openResult));
  assert.equal(writes, 1);
  view.render(stateFor(COUNTRY_TOPIC, { missing: [], statuses: { AA: STATUS_OK } }));
  assert.equal(writes, 2);
  assert.equal(current, '1 country open to you');
});
