// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Where the protection wording of the EU Blue Card topic stands: the warning once beside the
// count of open countries and in the phone's answers view, and the condition directly under "Eligible". The views
// are the real ones, fed with the real rules file; elements are small fakes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PUBLIC_DIR = new URL('../../../web/static/public/rights_map/', import.meta.url);
const load = (name) => import(new URL(name, PUBLIC_DIR).href);
const [common, engine, citizenship, tipsView, resultView, wizardView, detailView] = await Promise.all(
  ['ui-common.js', 'engine.js', 'ui-citizenship.js', 'ui-result-tips.js', 'ui-result.js', 'ui-wizard.js', 'ui-detail.js'].map(load));
const rules = JSON.parse(readFileSync(new URL('data/rules.v1.json', PUBLIC_DIR), 'utf8'));
const styles = readFileSync(new URL('rights_map.css', PUBLIC_DIR), 'utf8');

const TOPIC_ID = 'eu-blue-card';
const COUNTRY = 'DE';
const TODAY = '2026-12';
const TODAY_MS = Date.UTC(2026, 11, 23);
const STALE_AFTER_DAYS = 30;
const CHECK_TEXT = 'Passport warning.';
const QUALIFYING_FACTS = Object.freeze({ degree: 'uni', bc_job_offer: 'yes' });
const PHONE_MEDIA_QUERY = '@media (max-width: 720px)';
const topic = rules.topics.find(({ id }) => id === TOPIC_ID);
const warningText = topic.tips.find(({ id }) => id === 'bc-tip-protection').text;

function fakeElement(tag) {
  const attributes = {};
  const element = {
    tag, attributes, children: [], textContent: '', hidden: false, scrollTop: 0,
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute: (name) => attributes[name] ?? null,
    addEventListener() {},
    contains: () => false,
    append(...nodes) { element.children.push(...nodes); },
    replaceChildren(...nodes) { element.children = nodes; },
    querySelector: (selector) => (selector === 'h2' ? fakeElement(selector) : null),
    querySelectorAll: () => [],
    focus() {},
  };
  return element;
}
globalThis.document = {
  activeElement: null,
  createElement: fakeElement,
  createElementNS: (_namespace, tag) => fakeElement(tag),
  createTextNode: (value) => ({ textContent: value, children: [] }),
};
const findAll = (root, predicate) => [root, ...(root.children ?? []).flatMap((child) => findAll(child, predicate))].filter(predicate);
const textOf = (node) => node.textContent + (node.children ?? []).map(textOf).join('');
const hasClass = (node, name) => (node.attributes?.class ?? '').split(' ').includes(name);
const byClass = (root, name) => findAll(root, (node) => hasClass(node, name));
const occurrences = (root, text) => textOf(root).split(text).length - 1;
const noView = () => ({ render() {} });

const stateFor = (topicId, facts = QUALIFYING_FACTS) => ({
  rules, facts, topicId, step: common.STEP_SITUATION, profileOpen: false, sheetView: 'answers',
  selectedIso2: null, selectedAgs: null, countryNames: { [COUNTRY]: 'Germany' }, disputed: null,
  result: engine.evaluate(rules, topicId, facts, TODAY),
});

function renderResultCard(state) {
  const root = fakeElement('aside');
  const parts = {
    createResultHeader: noView, createRequirements: noView, createNextStep: noView, createOrigin: noView,
    createDetail: noView, createAuthorityCard: noView,
    createSummaryTips: tipsView.createSummaryTips, createTips: tipsView.createTips,
  };
  resultView.createResult(root, {}, { common, engine, parts }).render(state);
  return root;
}

function renderAnswersCard(state) {
  const root = fakeElement('section');
  const parts = {
    createSummaryTips: tipsView.createSummaryTips, createSituation: noView, createProfile: noView, createSharedAnswers: noView,
    createWizardHeader: () => ({ render() {}, button: fakeElement('button'), menu: fakeElement('div') }), citizenship,
  };
  wizardView.createWizard(root, {}, { common, engine, parts }).render(state);
  return root;
}

/** The detail card's children for Germany, with a passport-style check, a stale rule and an open report. */
function renderDetail(topicId, status, facts = QUALIFYING_FACTS) {
  const state = stateFor(topicId, facts);
  const detail = { reason: 'The reason.', last_verified: '2026-01-01' };
  state.selectedIso2 = COUNTRY;
  state.result = { ...state.result, checks: [{ text: CHECK_TEXT }], statuses: { [COUNTRY]: { status, detail } } };
  const root = fakeElement('div');
  const deps = {
    common, engine, today: TODAY_MS, staleAfterDays: STALE_AFTER_DAYS, isDisputed: () => true, reportsEnabled: false,
    inResultCard: true, modules: { 'ui-result-header': { verdictText: () => 'verdict' } },
  };
  detailView.createDetail(root, {}, deps).render(state);
  return root.children.slice(1).map((child) => child.attributes.class);
}

test('the warning stands once on the result card, directly after the count of open countries', () => {
  const root = renderResultCard(stateFor(TOPIC_ID));
  const summaryIndex = root.children.findIndex((child) => hasClass(child, 'rm-result-summary'));
  assert.match(textOf(root.children[summaryIndex]), /open to you$/);
  assert.equal(occurrences(root.children[summaryIndex + 1], warningText), 1);
  assert.equal(occurrences(root, warningText), 1);
});

test('the warning stands on the result card while the count is still missing', () => {
  const state = stateFor(TOPIC_ID);
  const root = renderResultCard({ ...state, result: { ...state.result, missing: ['degree'], statuses: {} } });
  assert.equal(byClass(root, 'rm-result-summary')[0].hidden, true);
  assert.equal(occurrences(root, warningText), 1);
});

test('the phone answers view shows the warning once, above the questions', () => {
  const root = renderAnswersCard(stateFor(TOPIC_ID));
  const [slot] = byClass(root, 'rm-summary-tips-slot');
  assert.equal(slot.hidden, false);
  assert.ok(hasClass(slot, 'rm-phone-only'));
  assert.equal(occurrences(root, warningText), 1);
  const order = byClass(root, 'rm-step-body')[0].children.map((child) => child.attributes.class);
  assert.ok(order.indexOf(slot.attributes.class) < order.indexOf('rm-situation'));
});

test('the answers-view copy shows on a phone only, so a desktop does not show the warning twice', () => {
  const [beforePhone, phone] = styles.split(PHONE_MEDIA_QUERY);
  assert.ok(beforePhone.includes('.rm-phone-only { display: none; }'));
  assert.ok(phone.includes('.rm-phone-only:not([hidden]) { display: block; }'));
});

test('no other topic has a tip beside the summary or a reason that leads', () => {
  for (const other of rules.topics.filter(({ id }) => id !== TOPIC_ID)) {
    assert.ok((other.tips ?? []).every((tip) => tip.beside_summary === undefined), other.id);
    assert.equal(other.reason_first, undefined, other.id);
  }
});

test('under "Eligible" the condition comes first; warning, stale note and report note follow it', () => {
  assert.deepEqual(renderDetail(TOPIC_ID, 'ok').slice(0, 4), ['rm-reason', 'rm-warning', 'rm-warning', 'rm-disputed-note']);
});

test('other statuses and other topics keep the warnings above the reason', () => {
  const notesFirst = ['rm-warning', 'rm-warning', 'rm-disputed-note', 'rm-reason'];
  assert.deepEqual(renderDetail(TOPIC_ID, 'restricted').slice(0, 4), notesFirst);
  assert.deepEqual(renderDetail('ua-tp', 'ok', {}).slice(0, 4), notesFirst);
});
