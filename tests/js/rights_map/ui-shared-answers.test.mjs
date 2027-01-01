// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the shared-answers fold and the "Shared across topics" icon. Elements are small
// fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const { createSharedAnswers, unusedAnsweredFacts } = await load('ui-shared-answers.js');
const { editableProfileFacts } = await load('ui-wizard-profile.js');
const citizenship = await load('ui-citizenship.js');
const { createFactControls } = await load('ui-fact-controls.js');
const { createListControl } = await load('ui-fact-list.js');
const switchControl = await load('ui-fact-switch.js');
const sliderControl = await load('ui-fact-slider.js');
const common = await load('ui-common.js');
const engine = await load('engine.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));

const TOPIC_UKRAINE = 'ua-tp';
const TOPIC_BLUE_CARD = 'eu-blue-card';
const SHARED_ICON_TEXT = 'Shared across topics';

function fakeElement(tag) {
  const attributes = {};
  const element = {
    tag, attributes, listeners: {}, children: [], textContent: '', hidden: false, value: '', scrollTop: 0, style: { setProperty() {} },
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute: (name) => attributes[name] ?? null,
    addEventListener(name, handler) { element.listeners[name] = handler; },
    append(...nodes) { element.children.push(...nodes); },
    replaceChildren(...nodes) { element.children = nodes; },
    contains: (node) => node === element || element.children.some((child) => child.contains?.(node)),
    querySelectorAll: () => [],
    focus() { globalThis.document.activeElement = element; },
  };
  return element;
}

globalThis.document = {
  activeElement: null,
  createElementNS: (_namespace, tag) => fakeElement(tag),
  createTextNode: (value) => ({ textContent: value, children: [] }),
};

const findAll = (root, predicate) => [root, ...root.children.flatMap((child) => findAll(child, predicate))].filter(predicate);
const textOf = (node) => node.textContent + node.children.map(textOf).join('');
const hasClass = (node, name) => (node.attributes?.class ?? '').split(' ').includes(name);
const byClass = (root, name) => findAll(root, (node) => hasClass(node, name));

function mount(topicId, facts, overrides = {}) {
  const root = fakeElement('div');
  const deps = { common, engine, parts: { editableProfileFacts, citizenship } };
  const view = createSharedAnswers(root, {}, deps);
  view.render({ rules: RULES, topicId, facts, step: common.STEP_SITUATION, ...overrides });
  return root;
}

test('an answer the topic does not use shows in the fold with the topics that use it', () => {
  const root = mount(TOPIC_UKRAINE, { german: 'B1' });
  assert.match(textOf(byClass(root, 'rm-shared-summary')[0]), /^1 shared answer doesn't affect this topic$/);
  assert.equal(root.hidden, false);
  const row = byClass(root, 'rm-shared-row')[0];
  assert.match(textOf(row), /German certificate/);
  assert.match(textOf(row), /B1/);
  assert.match(textOf(row), /This answer matters for EU Blue Card, Naturalisation\./);
  assert.match(textOf(root), /Shared answers apply to every topic\./);
});

test('citizenships are asked on the topic list, so the fold never lists them', () => {
  const root = mount(TOPIC_BLUE_CARD, { citizenships: ['UA'] });
  assert.equal(root.hidden, true);
  assert.equal(byClass(root, 'rm-shared-row').length, 0);
});

test('a shared answer used by other topics is listed; several answers use the plural', () => {
  const root = mount(TOPIC_BLUE_CARD, { citizenships: ['ua'], de_residence_since: '2015' });
  const summary = textOf(byClass(root, 'rm-shared-summary')[0]);
  assert.equal(summary, "1 shared answer doesn't affect this topic");
  assert.match(textOf(root), /This answer matters for Naturalisation\./);
  const many = mount(TOPIC_UKRAINE, { german: 'B1', degree: 'yes' });
  assert.ok(byClass(many, 'rm-shared-row').length >= 1);
});

test('the fold is hidden when every answer is used by the topic, and on step 1', () => {
  assert.equal(mount(TOPIC_BLUE_CARD, { german: 'B1' }).hidden, true);
  assert.equal(mount(TOPIC_UKRAINE, {}).hidden, true);
  assert.equal(mount(TOPIC_UKRAINE, { german: 'B1' }, { step: common.STEP_TOPIC }).hidden, true);
  assert.equal(byClass(mount(TOPIC_UKRAINE, {}), 'rm-shared-answers').length, 0);
});

test('an empty list answer counts as unanswered', () => {
  const topic = engine.findTopic(RULES, TOPIC_BLUE_CARD);
  assert.equal(unusedAnsweredFacts({ common, engine, parts: { editableProfileFacts, citizenship } }, RULES, topic, { citizenships: [] }).length, 0);
});

test('the answer label comes from the shared helper, not a local copy', () => {
  const source = readFileSync(join(PUBLIC_DIR, 'ui-shared-answers.js'), 'utf8');
  assert.ok(!/function answerLabel|OPTION_LABELS_SEPARATOR/.test(source));
  assert.match(source, /deps\.common\.answerLabel/);
});

test('the PROFILE tag is a link icon with the accessible text "Shared across topics"', () => {
  const controls = createFactControls(common, engine, createListControl(common), switchControl, sliderControl);
  const fact = engine.factDefinition(RULES, 'german');
  const field = controls.buildField(fact, { rules: RULES, facts: {}, showProfileTag: true, onSet() {}, onUnset() {} });
  const [icon] = byClass(field, 'rm-shared-icon');
  assert.ok(icon, 'icon present');
  assert.equal(findAll(icon, (node) => node.tag === 'svg').length, 1);
  assert.equal(findAll(icon, (node) => node.attributes['aria-hidden'] === 'true').length >= 1, true);
  assert.equal(textOf(byClass(icon, 'rm-visually-hidden')[0]), SHARED_ICON_TEXT);
  assert.equal(byClass(field, 'rm-tag').length, 0);
});
