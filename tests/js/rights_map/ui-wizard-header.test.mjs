// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the answers card header: the ⋯ button and its menu (profile entry, answer actions). Elements are
// small fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const { createWizardHeader } = await load('ui-wizard-header.js');
const { createAnswerActions, createAnswerNotice } = await load('ui-wizard-answers.js');
const common = await load('ui-common.js');
const engine = await load('engine.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));

const MENU_LABEL = 'Your answers menu';
const FORGET_QUESTION = 'Delete all answers from this browser?';
const documentListeners = [];

function fakeElement(tag) {
  const attributes = {};
  const element = {
    tag, attributes, listeners: {}, children: [], textContent: '', hidden: false, value: '', scrollTop: 0,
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
  addEventListener: (name, handler, isCapture = false) => documentListeners.push({ name, handler, isCapture }),
};

const findAll = (root, predicate) => [root, ...root.children.flatMap((child) => findAll(child, predicate))].filter(predicate);
const textOf = (node) => node.textContent + node.children.map(textOf).join('');
const hasClass = (node, name) => (node.attributes?.class ?? '').split(' ').includes(name);
const byClass = (root, name) => findAll(root, (node) => hasClass(node, name));
const buttonByText = (root, text) => findAll(root, (node) => node.tag === 'button' && textOf(node) === text)[0];

function mount(overrides = {}) {
  documentListeners.length = 0;
  const calls = [];
  const record = (name) => (...args) => calls.push([name, ...args]);
  const callbacks = {
    onOpenProfile: record('profile'), onToggleAnswersMenu: record('toggle'), onCloseAnswersMenu: record('close'),
    onDownload: record('download'), onLoadText: record('load'), onFileProblem: record('problem'),
    onForgetAsk: record('forgetAsk'), onForgetConfirm: record('forgetConfirm'), onForgetCancel: record('forgetCancel'),
  };
  const deps = { common, engine, parts: { createAnswerActions, createAnswerNotice } };
  const header = createWizardHeader(callbacks, deps);
  // The wizard places the button and the menu on the title line; one container stands in for the card.
  const root = fakeElement('div');
  root.append(header.button, header.menu);
  const topic = engine.supportedTopics(RULES)[0];
  const state = {
    rules: RULES, topicId: topic.id, step: common.STEP_SITUATION, menuOpen: false, forgetPending: false,
    answersNotice: null, ...overrides,
  };
  header.render(state);
  return { root, header, calls, state, topic };
}

const dispatch = (name, event, isCapture) => documentListeners
  .filter((listener) => listener.name === name && listener.isCapture === isCapture)
  .forEach((listener) => listener.handler(event));

test('the header offers no topic chooser: it holds no select element', () => {
  const { root } = mount({ menuOpen: true });
  assert.ok(findAll(root, (node) => node.tag === 'button').length > 0, 'the header was built');
  assert.equal(findAll(root, (node) => node.tag === 'select' || node.tag === 'option').length, 0);
});

test('the menu lists "Your profile" first and choosing it asks the app to open the profile page', () => {
  const { root, calls } = mount({ menuOpen: true });
  const menu = byClass(root, 'rm-answers-menu')[0];
  assert.equal(textOf(menu.children[0]), 'Your profile');
  buttonByText(menu, 'Your profile').listeners.click();
  assert.deepEqual(calls, [['profile']]);
});

test('the ⋯ button keeps a stable focus key, so focus can return to it', () => {
  const { header } = mount();
  assert.equal(header.button.getAttribute('data-focus-key'), 'answers-menu-button');
});

test('the menu button reflects the open state and asks the app to toggle', () => {
  const closed = mount();
  const button = byClass(closed.root, 'rm-answers-menu-button')[0];
  assert.equal(button.getAttribute('aria-label'), MENU_LABEL);
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(byClass(closed.root, 'rm-answers-menu')[0].hidden, true);
  button.listeners.click();
  assert.deepEqual(closed.calls, [['toggle']]);
  closed.header.render({ ...closed.state, menuOpen: true });
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.equal(byClass(closed.root, 'rm-answers-menu')[0].hidden, false);
});

test('the menu holds the privacy line and the Export, Load and Forget actions', () => {
  const { root } = mount({ menuOpen: true });
  const menu = byClass(root, 'rm-answers-menu')[0];
  assert.match(textOf(menu), /Your answers stay in this browser\./);
  for (const label of ['Export answers', 'Load answers', 'Forget my answers…']) assert.ok(buttonByText(menu, label), label);
});

test('Forget shows the inline confirmation with Cancel and Forget', () => {
  const { root, calls } = mount({ menuOpen: true, forgetPending: true });
  const menu = byClass(root, 'rm-answers-menu')[0];
  assert.ok(textOf(menu).includes(FORGET_QUESTION));
  assert.ok(buttonByText(menu, 'Cancel'));
  buttonByText(menu, 'Forget').listeners.click();
  assert.deepEqual(calls, [['forgetConfirm']]);
});

test('Escape closes an open menu and returns focus to the button; a closed menu ignores it', () => {
  const open = mount({ menuOpen: true });
  const event = { key: 'Escape', preventDefault() { event.isPrevented = true; } };
  dispatch('keydown', event, true);
  assert.deepEqual(open.calls, [['close']]);
  assert.equal(event.isPrevented, true);
  assert.equal(document.activeElement, byClass(open.root, 'rm-answers-menu-button')[0]);
  const closed = mount();
  dispatch('keydown', { key: 'Escape', preventDefault() {} }, true);
  assert.deepEqual(closed.calls, []);
});

test('a click outside closes the menu; a click inside or on the button does not', () => {
  const { root, calls } = mount({ menuOpen: true });
  const menu = byClass(root, 'rm-answers-menu')[0];
  const button = byClass(root, 'rm-answers-menu-button')[0];
  dispatch('click', { composedPath: () => [menu] }, false);
  dispatch('click', { composedPath: () => [button] }, false);
  assert.deepEqual(calls, []);
  dispatch('click', { composedPath: () => [fakeElement('div')] }, false);
  assert.deepEqual(calls, [['close']]);
});

test('closing the menu while focus is inside it moves focus to the button', () => {
  const { root, header, state } = mount({ menuOpen: true });
  buttonByText(byClass(root, 'rm-answers-menu')[0], 'Export answers').focus();
  header.render({ ...state, menuOpen: false });
  assert.equal(document.activeElement, byClass(root, 'rm-answers-menu-button')[0]);
});

test('on the topic list the button and its menu work the same way', () => {
  const { root, calls } = mount({ step: common.STEP_TOPIC, topicId: null, menuOpen: true });
  const button = byClass(root, 'rm-answers-menu-button')[0];
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  const menu = byClass(root, 'rm-answers-menu')[0];
  assert.equal(menu.hidden, false);
  for (const label of ['Your profile', 'Export answers', 'Load answers', 'Forget my answers…']) assert.ok(buttonByText(menu, label), label);
  button.listeners.click();
  assert.deepEqual(calls, [['toggle']]);
});

test('the notice region is written only when its text or look changes, so a screen reader does not hear it twice', () => {
  const { root, header, state } = mount({ menuOpen: true });
  const region = byClass(byClass(root, 'rm-answers-menu')[0], 'rm-answers-notice')[0];
  let writes = 0;
  let current = region.textContent;
  Object.defineProperty(region, 'textContent', { get: () => current, set: (value) => { writes += 1; current = value; } });
  const loaded = { ...state, answersNotice: { kind: common.NOTICE_KIND.OK, text: 'Answers loaded.' } };
  header.render(loaded);
  header.render(loaded);
  header.render({ ...loaded, forgetPending: true });
  assert.equal(writes, 1);
  header.render(state);
  header.render(state);
  assert.equal(writes, 2);
});

test('the answers notice is shown inside the menu, in one live region that is always there', () => {
  const { root, header, state } = mount({ menuOpen: true, answersNotice: { kind: common.NOTICE_KIND.OK, text: 'Answers loaded.' } });
  const menu = byClass(root, 'rm-answers-menu')[0];
  const [region] = byClass(menu, 'rm-answers-notice');
  assert.match(textOf(region), /Answers loaded\./);
  assert.equal(region.attributes.role, 'status');
  assert.ok(region.attributes.class.includes('rm-notice-ok'));
  // Clearing the notice changes only the region's text and look: the same node stays in the menu.
  header.render({ ...state, answersNotice: null });
  assert.equal(byClass(menu, 'rm-answers-notice')[0], region);
  assert.equal(textOf(region), '');
  assert.equal(region.attributes.class, 'rm-answers-notice');
  header.render({ ...state, answersNotice: { kind: common.NOTICE_KIND.ERROR, text: 'Bad file.' } });
  assert.equal(byClass(menu, 'rm-answers-notice')[0], region);
  assert.ok(region.attributes.class.includes('rm-notice-error'));
});
