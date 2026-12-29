// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the Next-step box: which step it suggests and when the "Find help" link shows.
// Elements are small fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const { createNextStep, nextStep, isLinkableHelpUrl } = await load('ui-next-step.js');
const common = await load('ui-common.js');
const engine = await load('engine.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));

const TOPIC_NATURALISATION = 'de-naturalisation';
const TOPIC_BLUE_CARD = 'eu-blue-card';
const TODAY = '2026-10';
const HELP_URL = '/help/';
const PAGE_ORIGIN = 'https://relocat.org';
const NATURALISATION_FACTS = { passport: 'expired', german: 'B1', de_nat_test: 'yes', de_own_livelihood: 'yes' };
const BLUE_CARD_FACTS = { degree: 'uni', bc_job_offer: 'no' };
const BLUE_CARD_LEVER_TEXT = 'Binding job offer above the salary threshold (I have it): +25 countries';

function fakeElement(tag) {
  const attributes = {};
  const element = {
    tag, attributes, children: [], textContent: '', hidden: false, scrollTop: 0,
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute: (name) => attributes[name] ?? null,
    addEventListener() {},
    append(...nodes) { element.children.push(...nodes); },
    replaceChildren(...nodes) { element.children = nodes; },
    contains: (node) => node === element || element.children.some((child) => child.contains?.(node)),
    querySelectorAll: () => [],
  };
  return element;
}

globalThis.location = { origin: PAGE_ORIGIN };
globalThis.document = {
  activeElement: null,
  createElementNS: (_namespace, tag) => fakeElement(tag),
  createTextNode: (value) => ({ textContent: value, children: [] }),
};

const findAll = (root, predicate) => [root, ...root.children.flatMap((child) => findAll(child, predicate))].filter(predicate);
const textOf = (node) => node.textContent + node.children.map(textOf).join('');
const hasClass = (node, name) => (node.attributes?.class ?? '').split(' ').includes(name);

function stateFor(topicId, facts, overrides = {}) {
  const result = engine.evaluate(RULES, topicId, facts, TODAY);
  return { rules: RULES, topicId, facts, result, ...overrides };
}

function mount(state, findHelpUrl = '') {
  const root = fakeElement('div');
  createNextStep(root, {}, { common, engine, findHelpUrl }).render(state);
  return root;
}

test('an expired passport in naturalisation names the identity requirement with its note', () => {
  const step = nextStep(stateFor(TOPIC_NATURALISATION, NATURALISATION_FACTS), { engine, common });
  assert.deepEqual(step, { title: 'Clarified identity and nationality', text: 'passport expired, see tips' });
  const root = mount(stateFor(TOPIC_NATURALISATION, NATURALISATION_FACTS));
  assert.equal(root.hidden, false);
  assert.match(textOf(root), /Next step · Clarified identity and nationality/);
  assert.match(textOf(root), /passport expired, see tips/);
});

test('a country topic suggests the lever that opens the most countries', () => {
  const step = nextStep(stateFor(TOPIC_BLUE_CARD, BLUE_CARD_FACTS), { engine, common });
  assert.deepEqual(step, { title: 'Next step', text: BLUE_CARD_LEVER_TEXT });
  assert.match(textOf(mount(stateFor(TOPIC_BLUE_CARD, BLUE_CARD_FACTS))), /\+25 countries/);
});

test('the largest of several levers is the one suggested', () => {
  const state = stateFor(TOPIC_BLUE_CARD, BLUE_CARD_FACTS, {
    result: { levers: { degree: { uni: 3 }, bc_job_offer: { yes: 25 } }, requirements: [] },
  });
  assert.equal(nextStep(state, { engine, common }).text, BLUE_CARD_LEVER_TEXT);
});

test('there is no next step when nothing is unmet, no lever helps, or no topic is chosen', () => {
  const allMet = stateFor(TOPIC_NATURALISATION, NATURALISATION_FACTS, {
    result: { requirements: [{ id: 'identity', title: 'T', state: 'met' }], levers: {} },
  });
  assert.equal(nextStep(allMet, { engine, common }), null);
  const noLever = stateFor(TOPIC_BLUE_CARD, BLUE_CARD_FACTS, { result: { levers: {}, requirements: [] } });
  assert.equal(nextStep(noLever, { engine, common }), null);
  assert.equal(nextStep({ rules: RULES, topicId: null, result: null }, { engine, common }), null);
  const root = mount(noLever);
  assert.equal(root.hidden, true);
  assert.equal(root.children.length, 0);
});

test('the Find help link shows only with a linkable URL', () => {
  const state = stateFor(TOPIC_BLUE_CARD, BLUE_CARD_FACTS);
  const links = (root) => findAll(root, (node) => node.tag === 'a');
  const [link] = links(mount(state, HELP_URL));
  assert.equal(link.getAttribute('href'), HELP_URL);
  assert.equal(link.textContent, 'Find help');
  assert.equal(hasClass(link, 'rm-button-ink'), true);
  assert.equal(links(mount(state, '')).length, 0);
  assert.equal(links(mount(state, undefined)).length, 0);
});

test('help URLs that are not https or a same-origin path are not linked', () => {
  const isLinkable = (url) => isLinkableHelpUrl(url, common, PAGE_ORIGIN);
  assert.equal(isLinkable('https://relocat.org/help/'), true);
  assert.equal(isLinkable(HELP_URL), true);
  // Browsers turn a backslash into a slash and drop tabs, so these become protocol-relative off-site links.
  const unsafeUrls = ['', 'javascript:alert(1)', 'http://relocat.org/', '//evil.example/', 'help/', undefined,
    '/\\evil.example', '/\t/evil.example', '/\tevil', '/\n/evil.example'];
  for (const unsafe of unsafeUrls) assert.equal(isLinkable(unsafe), false, JSON.stringify(unsafe));
});
