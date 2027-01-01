// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the "Your profile" page of the answers card and the wizard's page switching: the page
// replaces the step content, its Back link returns, and focus follows (heading on open, ⋯ button on return).
// Elements are small fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const profile = await load('ui-wizard-profile.js');
const wizard = await load('ui-wizard.js');
const citizenship = await load('ui-citizenship.js');
const common = await load('ui-common.js');
const engine = await load('engine.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));

const PROFILE_HEADING = 'Your profile';
const PROFILE_NOTE = 'Set once. Every topic uses the parts it needs.';
const PROFILE_HEADING_ID = 'rm-profile-title';
const STEP_HEADING_ID = 'rm-wizard-title';

function fakeElement(tag) {
  const attributes = {};
  const element = {
    tag, attributes, listeners: {}, style: {}, children: [], textContent: '', hidden: false, scrollTop: 0,
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute: (name) => attributes[name] ?? null,
    addEventListener(name, handler) { element.listeners[name] = handler; },
    append(...nodes) { element.children.push(...nodes); },
    replaceChildren(...nodes) { element.children = nodes; },
    contains: () => false,
    querySelectorAll: () => [],
    querySelector: (selector) => findAll(element, (node) => node.tag === selector)[0] ?? null,
    focus() { globalThis.document.activeElement = element; },
  };
  return element;
}
globalThis.document = {
  activeElement: null,
  createElement: (tag) => fakeElement(tag),
  createElementNS: (_namespace, tag) => fakeElement(tag),
  createTextNode: (value) => ({ textContent: value, children: [] }),
};

const findAll = (root, predicate) => [root, ...(root.children ?? []).flatMap((child) => findAll(child, predicate))].filter(predicate);
const textOf = (node) => node.textContent + (node.children ?? []).map(textOf).join('');
const hasClass = (node, name) => (node.attributes?.class ?? '').split(' ').includes(name);
const byClass = (root, name) => findAll(root, (node) => hasClass(node, name));
const noView = () => ({ render() {} });

function stateFor(overrides = {}) {
  return {
    rules: RULES, facts: {}, step: common.STEP_TOPIC, topicId: null, profileOpen: false, sheetView: 'answers', ...overrides,
  };
}

const factControls = { buildField: (fact) => { const field = fakeElement('div'); field.attributes['data-fact'] = fact.id; return field; } };

test('the profile page renders nothing while it is closed', () => {
  const root = fakeElement('div');
  profile.createProfile(root, {}, { common, engine, factControls }).render(stateFor());
  assert.equal(root.children.length, 0);
});

test('the open profile page has a Back link, the heading, the note and the editor', () => {
  const root = fakeElement('div');
  const calls = [];
  const callbacks = { onCloseProfile: () => calls.push('close') };
  profile.createProfile(root, callbacks, { common, engine, factControls }).render(stateFor({ profileOpen: true }));
  const heading = findAll(root, (node) => node.tag === 'h2')[0];
  assert.equal(textOf(heading), PROFILE_HEADING);
  assert.equal(heading.getAttribute('tabindex'), '-1');
  assert.ok(textOf(root).includes(PROFILE_NOTE));
  const back = findAll(root, (node) => node.tag === 'button' && textOf(node) === 'Back')[0];
  back.listeners.click();
  assert.deepEqual(calls, ['close']);
  assert.equal(byClass(root, 'rm-profile-editor')[0].children.length, profile.editableProfileFacts({ engine, common }, RULES).length);
  assert.equal(findAll(root, (node) => textOf(node) === 'Edit' || textOf(node) === 'Done').length, 0);
});

function mountWizard() {
  const root = fakeElement('section');
  const button = fakeElement('button');
  const menu = fakeElement('div');
  const realProfile = (container, callbacks, deps) => profile.createProfile(container, callbacks, deps);
  const parts = {
    createSummaryTips: noView, createSituation: noView, createOrigin: noView, createRequirements: noView, createSharedAnswers: noView,
    createWizardHeader: () => ({ render() {}, button, menu }), createProfile: realProfile, citizenship,
  };
  const created = wizard.createWizard(root, { onCloseProfile() {} }, { common, engine, parts, factControls });
  return { root, created, button };
}

test('the topic-list heading shares its line with the ⋯ button and the menu follows them', () => {
  const { root, created, button } = mountWizard();
  created.render(stateFor());
  const row = byClass(root, 'rm-title-row')[0];
  assert.deepEqual(row.children.map((child) => child.tag), ['h2', 'button', 'div']);
  assert.equal(row.children[1], button);
});

test('step 2 puts the ⋯ button on the Back link line, before the heading, and has no Topic dropdown', () => {
  const { root, created, button } = mountWizard();
  const topic = engine.supportedTopics(RULES)[0];
  created.render(stateFor({ step: common.STEP_SITUATION, topicId: topic.id }));
  const row = byClass(root, 'rm-back-row')[0];
  assert.deepEqual(row.children.map((child) => child.tag), ['button', 'button', 'div']);
  assert.equal(textOf(row.children[0]), 'All topics');
  assert.equal(row.children[1], button);
  assert.equal(byClass(root, 'rm-wizard-head')[0].children[1].tag, 'h2');
  assert.equal(findAll(root, (node) => node.tag === 'select').length, 0);
});

test('opening the profile page hides the step content, shows the page and moves focus to its heading', () => {
  const { root, created } = mountWizard();
  created.render(stateFor());
  created.render(stateFor({ profileOpen: true }));
  const [stepBody, page] = root.children;
  assert.equal(page.hidden, false);
  assert.equal(stepBody.hidden, true);
  assert.equal(root.getAttribute('aria-labelledby'), PROFILE_HEADING_ID);
  assert.equal(document.activeElement, page.querySelector('h2'));
});

test('closing the profile page returns to the step content and focuses the ⋯ button', () => {
  const { root, created, button } = mountWizard();
  created.render(stateFor({ profileOpen: true }));
  created.render(stateFor());
  const [stepBody, page] = root.children;
  assert.equal(page.hidden, true);
  assert.equal(stepBody.hidden, false);
  assert.equal(root.getAttribute('aria-labelledby'), STEP_HEADING_ID);
  assert.equal(document.activeElement, button);
});

test('a re-render with the profile page still open does not steal focus again', () => {
  const { created } = mountWizard();
  created.render(stateFor({ profileOpen: true }));
  const elsewhere = fakeElement('select');
  elsewhere.focus();
  created.render(stateFor({ profileOpen: true }));
  assert.equal(document.activeElement, elsewhere);
});

test('the page switch hides ONE wrapper and never touches the situation or shared slots a view hid', () => {
  const { root, created } = mountWizard();
  const [stepBody] = root.children;
  const [, , situationSlot, sharedSlot] = stepBody.children;
  situationSlot.hidden = true;
  sharedSlot.hidden = true;
  created.render(stateFor({ profileOpen: true }));
  created.render(stateFor());
  assert.equal(situationSlot.hidden, true, 'the situation slot stays as its own view left it');
  assert.equal(sharedSlot.hidden, true, 'the shared slot stays as its own view left it');
});
