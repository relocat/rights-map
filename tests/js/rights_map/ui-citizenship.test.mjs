// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the citizenship field on the topic list, the topic lock it drives, and a topic's answers (no citizenship line).
// Elements are small fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const citizenship = await load('ui-citizenship.js');
const { createSituation } = await load('ui-wizard-situation.js');
const { createFactControls } = await load('ui-fact-controls.js');
const { createListControl } = await load('ui-fact-list.js');
const switchControl = await load('ui-fact-switch.js');
const sliderControl = await load('ui-fact-slider.js');
const common = await load('ui-common.js');
const engine = await load('engine.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const FACT = engine.factDefinition(RULES, 'citizenships');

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

const factControls = createFactControls(common, engine, createListControl(common), switchControl, sliderControl);
const deps = { common, engine, factControls, parts: { citizenship } };
const noop = () => {};
const callbacks = { onSetFact: noop, onUnsetFact: noop };

test('the step-1 field is the shared list editor of the citizenships fact', () => {
  const field = citizenship.buildTopicListField(deps, { rules: RULES, facts: { citizenships: ['UA'] } }, callbacks);
  assert.equal(byClass(field, 'rm-list-chip').length, 1);
  const select = findAll(field, (node) => node.tag === 'select')[0];
  assert.equal(select.attributes['data-focus-key'], citizenship.CITIZENSHIPS_SELECT_FOCUS_KEY);
  assert.equal(byClass(field, 'rm-shared-icon').length, 0);
});

const HINT_TEXT = 'Not set · needed for the greyed topics';
const emptyLineOf = (field) => byClass(field, 'rm-list-chips-empty')[0];

test('while a topic is locked the visible hint is aria-hidden and a separate hidden reason is what buttons use', () => {
  const field = citizenship.buildTopicListField(deps, { rules: RULES, facts: {} }, callbacks);
  const line = emptyLineOf(field);
  assert.equal(textOf(line), HINT_TEXT);
  assert.equal(line.attributes['aria-hidden'], 'true');
  const reason = findAll(field, (node) => node.attributes?.id === citizenship.CITIZENSHIPS_REASON_ELEMENT_ID);
  assert.equal(reason.length, 1);
  assert.notEqual(reason[0].attributes.hidden, undefined, 'the node is hidden, so linear reading never meets it');
  assert.equal(textOf(reason[0]), 'Set a citizenship above to open this topic.');
  assert.ok(!textOf(reason[0]).includes('·') && !/grey/i.test(textOf(reason[0])), 'no dot, no colour reference');
});

test('no hidden reason once a citizenship is set', () => {
  const field = citizenship.buildTopicListField(deps, { rules: RULES, facts: { citizenships: ['UA'] } }, callbacks);
  assert.equal(findAll(field, (node) => node.attributes?.id === citizenship.CITIZENSHIPS_REASON_ELEMENT_ID).length, 0);
});

test('the profile page editor (no note) keeps the plain hidden "Not set"', () => {
  const field = factControls.buildField(FACT, { rules: RULES, facts: {}, showProfileTag: false, onSet: noop, onUnset: noop });
  const line = emptyLineOf(field);
  assert.equal(textOf(line), 'Not set');
  assert.equal(line.attributes['aria-hidden'], 'true');
  assert.equal(line.attributes.id, undefined);
});

test('once a citizenship is set there is no empty line and no hint', () => {
  const field = citizenship.buildTopicListField(deps, { rules: RULES, facts: { citizenships: ['UA'] } }, callbacks);
  assert.equal(byClass(field, 'rm-list-chips-empty').length, 0);
});

test('no hint when no topic is locked (a rules file whose topics do not need the citizenship)', () => {
  const rules = structuredClone(RULES);
  for (const topic of rules.topics) for (const use of topic.uses) if (use.fact === 'citizenships') use.required = false;
  assert.equal(citizenship.hasLockedTopic(engine, rules, {}), false);
  assert.equal(textOf(emptyLineOf(citizenship.buildTopicListField(deps, { rules, facts: {} }, callbacks))), 'Not set');
});

test('only the citizenships fact lives on the topic list', () => {
  assert.equal(citizenship.isTopicListFact(FACT), true);
  assert.equal(citizenship.isTopicListFact(engine.factDefinition(RULES, 'german')), false);
});

function renderSituation(topicId, facts) {
  const root = fakeElement('div');
  const state = { rules: RULES, topicId, facts, step: common.STEP_SITUATION, result: engine.evaluate(RULES, topicId, facts, '2026-10') };
  createSituation(root, callbacks, deps).render(state);
  return root;
}

test('a topic that uses citizenship shows no citizenship line and no editor on its answers', () => {
  for (const topicId of ['ua-tp', 'de-naturalisation', 'eu-blue-card']) {
    const root = renderSituation(topicId, { citizenships: ['UA'] });
    assert.equal(byClass(root, 'rm-citizenship-line').length, 0, topicId);
    assert.equal(findAll(root, (node) => node.tag === 'select').length, 0, topicId);
    assert.equal(byClass(root, 'rm-list-chip').length, 0, topicId);
    assert.ok(!textOf(root).includes('Citizenship:'), topicId);
  }
});

test('"About you" keeps its heading while the group has rows, and no group renders an empty heading', () => {
  for (const topicId of ['ua-tp', 'de-naturalisation']) {
    const root = renderSituation(topicId, { citizenships: ['UA'] });
    const groups = byClass(root, 'rm-group');
    assert.ok(groups.some((group) => textOf(byClass(group, 'rm-section-heading')[0]) === 'About you'), `${topicId} has About you`);
    for (const group of groups) assert.ok(group.children.length > 1, `${topicId}: a group with a heading also has content`);
  }
});

// Military obligation and "hold TP" answered, the citizenship set (it always is on an opened topic): nothing is missing,
// so the exact words prove the count no longer includes the citizenship.
const TP_ANSWERED = { ua_military_obligation: 'yes', ua_holds_tp: 'no', citizenships: ['UA'] };

test('"Answer N more" counts only the questions asked on the topic', () => {
  const unanswered = renderSituation('ua-tp', { citizenships: ['UA'], ua_holds_tp: 'no' });
  assert.equal(textOf(byClass(unanswered, 'rm-prompt')[0]), 'Answer 1 more question');
  const done = renderSituation('ua-tp', TP_ANSWERED);
  assert.equal(byClass(done, 'rm-prompt').length, 0);
  assert.equal(textOf(byClass(done, 'rm-prompt-done')[0]), 'All set — see the result');
});

test('focus goes to the add select, and reports false when it is not there', () => {
  const focusCommon = (present) => {
    const focused = [];
    return { focused, focusByKey: (_container, key) => { if (!present.includes(key)) return false; focused.push(key); return true; } };
  };
  const withSelect = focusCommon([citizenship.CITIZENSHIPS_SELECT_FOCUS_KEY]);
  assert.equal(citizenship.focusCitizenshipEditor(withSelect, null), true);
  assert.deepEqual(withSelect.focused, [citizenship.CITIZENSHIPS_SELECT_FOCUS_KEY]);
  assert.equal(citizenship.focusCitizenshipEditor(focusCommon([]), null), false);
});

const topicOf = (topicId) => engine.findTopic(RULES, topicId);

test('a topic requires the citizenship when its rules list it as a required fact (derived from the data)', () => {
  assert.equal(citizenship.requiresCitizenship(engine, RULES, topicOf('ua-tp')), true);
  assert.equal(citizenship.requiresCitizenship(engine, RULES, topicOf('de-naturalisation')), true);
  assert.equal(citizenship.requiresCitizenship(engine, RULES, topicOf('eu-blue-card')), false);
});

test('the supported topics that lock without a citizenship are exactly TP and Naturalisation', () => {
  const locked = engine.supportedTopics(RULES).filter((topic) => citizenship.isTopicLocked(engine, RULES, topic, {})).map((topic) => topic.id);
  assert.deepEqual(locked, ['ua-tp', 'de-naturalisation']);
});

test('a topic is locked only while the citizenships answer is empty', () => {
  for (const empty of [{}, { citizenships: [] }, { citizenships: 'UA' }, { citizenships: null }]) {
    assert.equal(citizenship.isTopicLocked(engine, RULES, topicOf('ua-tp'), empty), true, JSON.stringify(empty));
  }
  assert.equal(citizenship.isTopicLocked(engine, RULES, topicOf('ua-tp'), { citizenships: ['UA'] }), false);
  assert.equal(citizenship.isTopicLocked(engine, RULES, topicOf('de-naturalisation'), { citizenships: ['UA', 'PL'] }), false);
});

test('a topic that does not require the citizenship is never locked', () => {
  assert.equal(citizenship.isTopicLocked(engine, RULES, topicOf('eu-blue-card'), {}), false);
});

test('a rules file that makes the citizenship optional unlocks the topic: the lock follows the data, not a topic id', () => {
  const optional = structuredClone(RULES);
  const topic = optional.topics.find((candidate) => candidate.id === 'ua-tp');
  for (const use of topic.uses) if (use.fact === 'citizenships') use.required = false;
  assert.equal(citizenship.isTopicLocked(engine, optional, topic, {}), false);
});

test('an undefined fact is not the topic-list fact', () => {
  assert.equal(citizenship.isTopicListFact(undefined), false);
});

test('with no topic chosen the situation slot is hidden and holds nothing', () => {
  const root = fakeElement('div');
  const view = createSituation(root, callbacks, deps);
  view.render({ rules: RULES, topicId: 'ua-tp', facts: {}, step: common.STEP_SITUATION, result: engine.evaluate(RULES, 'ua-tp', {}, '2026-10') });
  assert.ok(root.children.length > 0);
  view.render({ rules: RULES, topicId: null, facts: {}, step: common.STEP_TOPIC, result: null });
  assert.equal(root.hidden, true);
  assert.equal(root.children.length, 0);
});
