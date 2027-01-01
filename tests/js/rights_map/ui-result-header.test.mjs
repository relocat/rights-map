// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the result card header: the Country / District select (moved here from the
// finder card; same id, options and change handling) and the verdict line. Elements are small fakes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const headerView = await load('ui-result-header.js');
const finder = await load('ui-finder.js');
const detail = await load('ui-detail.js');
const common = await load('ui-common.js');
const metrics = await load('authority-metrics.js');
const districts = await load('ui-map-districts.js');
const engine = await load('engine.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const AUTHORITY_TOPIC = RULES.topics.find((topic) => topic.granularity === 'authority');
const COUNTRY_TOPIC_ID = 'eu-blue-card';
const TODAY = '2026-10';
const FRANCE = 'FR';
const HUNGARY = 'HU';
const COUNTRIES = [{ iso2: HUNGARY, name: 'Hungary' }, { iso2: FRANCE, name: 'France' }];
const BLUE_CARD_FACTS = { degree: 'uni', bc_job_offer: 'yes' };
const LABELS = new Map([['01001', 'Flensburg'], ['01002', 'Kiel']]);
const AUTHORITIES = { '01001': { times: { total: { src: 'official', lo: 7, hi: 12, date: '2026-09' } } } };
const SELECT_ID = 'rm-finder-select';

function fakeElement(tag) {
  const attributes = {};
  const listeners = {};
  const element = {
    tag, attributes, listeners, children: [], textContent: '', hidden: false, value: '',
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute: (name) => attributes[name] ?? null,
    addEventListener(name, handler) { listeners[name] = handler; },
    append(...nodes) { element.children.push(...nodes); },
    replaceChildren(...nodes) { element.children = nodes; },
  };
  return element;
}
globalThis.document = {
  activeElement: null,
  createElementNS: (_namespace, tag) => fakeElement(tag),
  createTextNode: (value) => ({ textContent: value, attributes: {}, children: [] }),
};
const findAll = (root, predicate) => [root, ...root.children.flatMap((child) => findAll(child, predicate))].filter(predicate);
const textOf = (node) => node.textContent + node.children.map(textOf).join('');
const hasClass = (node, name) => (node.attributes?.class ?? '').split(/\s+/).includes(name);

function mount() {
  const calls = { district: [], country: [], close: [] };
  const callbacks = {
    onFindDistrict: (ags) => calls.district.push(ags),
    onSelectCountry: (iso2) => calls.country.push(iso2),
    onClose: () => calls.close.push(true),
  };
  const root = fakeElement('div');
  const deps = {
    common, engine, isDisputed: () => false,
    modules: { 'ui-finder': finder, 'ui-detail': detail, 'authority-metrics': metrics, 'ui-map-districts': districts },
  };
  const view = headerView.createResultHeader(root, callbacks, deps);
  return { root, view, calls, deps };
}

const select = (root) => findAll(root, (node) => node.tag === 'select')[0];
const labelText = (root) => textOf(findAll(root, (node) => node.attributes.for === SELECT_ID)[0].children[0]);
const verdict = (root) => findAll(root, (node) => hasClass(node, 'rm-verdict'))[0];

function countryState(overrides = {}) {
  return {
    rules: RULES, topicId: COUNTRY_TOPIC_ID, today: TODAY, facts: BLUE_CARD_FACTS, countries: COUNTRIES,
    countryNames: { FR: 'France', HU: 'Hungary' }, selectedIso2: null, selectedAgs: null,
    result: engine.evaluate(RULES, COUNTRY_TOPIC_ID, BLUE_CARD_FACTS, TODAY),
    districts: { status: 'ready', collection: null, byAgs: {}, labels: new Map() },
    ...overrides,
  };
}

function districtState(overrides = {}) {
  return {
    rules: RULES, topicId: AUTHORITY_TOPIC.id, metric: AUTHORITY_TOPIC.colour.metric_options[0], today: TODAY, facts: {},
    countries: COUNTRIES, selectedIso2: null, selectedAgs: null, result: null,
    districts: { status: 'ready', collection: { features: [] }, byAgs: AUTHORITIES, labels: LABELS },
    ...overrides,
  };
}

test('the select keeps its id and lists every country by name, label "Country"', () => {
  const { root, view } = mount();
  view.render(countryState());
  assert.equal(select(root).attributes.id, SELECT_ID);
  assert.equal(labelText(root), 'Country');
  assert.deepEqual(select(root).children.map((option) => option.textContent), ['Choose a country', 'France', 'Hungary']);
});

test('choosing a country calls onSelectCountry only, and the select follows the selection', () => {
  const { root, view, calls } = mount();
  view.render(countryState());
  select(root).value = FRANCE;
  select(root).listeners.change();
  assert.deepEqual(calls.country, [FRANCE]);
  assert.deepEqual(calls.district, []);
  view.render(countryState({ selectedIso2: HUNGARY }));
  assert.equal(select(root).value, HUNGARY);
});

test('the placeholder entry selects nothing and clears the open place', () => {
  const { root, view, calls } = mount();
  view.render(countryState({ selectedIso2: FRANCE }));
  select(root).value = '';
  select(root).listeners.change();
  assert.deepEqual(calls.country, []);
  assert.equal(calls.close.length, 1);
});

const closeButton = (root) => findAll(root, (node) => hasClass(node, 'rm-icon-button'))[0];

test('the × shows only while a place is open, is named for its kind, and closes the place', () => {
  const { root, view, calls } = mount();
  view.render(countryState());
  assert.equal(closeButton(root).hidden, true);
  view.render(countryState({ selectedIso2: FRANCE }));
  assert.equal(closeButton(root).hidden, false);
  assert.equal(closeButton(root).attributes['aria-label'], 'Close country detail');
  assert.equal(closeButton(root).attributes['data-focus-key'], 'detail-close');
  closeButton(root).listeners.click();
  assert.equal(calls.close.length, 1);
  view.render(districtState({ selectedAgs: '01001' }));
  assert.equal(closeButton(root).hidden, false);
  assert.equal(closeButton(root).attributes['aria-label'], 'Close authority detail');
  assert.equal(closeButton(root).attributes['data-focus-key'], 'authority-close');
});

test('on an authority topic the select lists districts, is labelled "District" and calls onFindDistrict', () => {
  const { root, view, calls } = mount();
  view.render(districtState());
  assert.equal(labelText(root), 'District');
  assert.ok(hasClass(findAll(root, (node) => node.attributes.for === SELECT_ID)[0], 'rm-finder-districts'));
  assert.equal(select(root).children.length, LABELS.size + 1);
  select(root).value = '01002';
  select(root).listeners.change();
  assert.deepEqual(calls.district, ['01002']);
  assert.deepEqual(calls.country, []);
  view.render(districtState({ selectedAgs: '01001' }));
  assert.equal(select(root).value, '01001');
});

test('an unchanged option list is not rebuilt, so an open dropdown survives a re-render', () => {
  const { root, view } = mount();
  view.render(countryState());
  const firstOption = select(root).children[1];
  view.render(countryState({ selectedIso2: FRANCE }));
  assert.equal(select(root).children[1], firstOption);
});

test('the verdict of a selected country equals the country card status label', () => {
  const { root, view, deps } = mount();
  const state = countryState({ selectedIso2: FRANCE });
  view.render(state);
  const expected = detail.describeSelection(deps, state).label;
  assert.ok(expected.length > 0);
  assert.equal(verdict(root).hidden, false);
  assert.equal(textOf(verdict(root)), expected);
  assert.equal(headerView.verdictText(deps, state), expected);
});

test('the verdict is hidden without a selected country, without a result and on authority topics', () => {
  const { root, view, deps } = mount();
  view.render(countryState());
  assert.equal(verdict(root).hidden, true);
  view.render(countryState({ selectedIso2: FRANCE, result: null }));
  assert.equal(verdict(root).hidden, true);
  view.render(districtState({ selectedIso2: FRANCE }));
  assert.equal(verdict(root).hidden, true);
  assert.equal(headerView.verdictText(deps, countryState({ topicId: null, selectedIso2: FRANCE })), null);
});
