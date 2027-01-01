// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the citizenship list control. Elements are small
// fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);

/** Minimal element: attributes, listeners, children, and a settable select value. */
function fakeElement(tag) {
  const attributes = {};
  const element = {
    tag, attributes, listeners: {}, children: [], textContent: '', value: '',
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute: (name) => attributes[name] ?? null,
    addEventListener(name, handler) { element.listeners[name] = handler; },
    append(...nodes) { element.children.push(...nodes); },
  };
  return element;
}
globalThis.document = { createElementNS: (_namespace, tag) => fakeElement(tag) };

const common = await load('ui-common.js');
const listModule = await load('ui-fact-list.js');
const controlsModule = await load('ui-fact-controls.js');
const engine = await load('engine.js');
const store = await load('factset-store.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const FACT = RULES.facts.find((fact) => fact.id === 'citizenships');

const findAll = (root, predicate) => [root, ...root.children.flatMap((child) => findAll(child, predicate))].filter(predicate);
const textOf = (node) => node.textContent + node.children.map(textOf).join('');
const hasClass = (node, name) => (node.attributes?.class ?? '').split(' ').includes(name);
const byClass = (root, name) => findAll(root, (node) => hasClass(node, name));

function mount(facts) {
  const calls = { set: [], unset: [] };
  const control = listModule.createListControl(common).buildListEntry(FACT, {
    facts,
    onSet: (id, value) => calls.set.push([id, value]),
    onUnset: (id) => calls.unset.push(id),
  });
  return { control, calls };
}
const selectOf = (control) => findAll(control, (node) => node.tag === 'select')[0];
const choose = (control, code) => { const select = selectOf(control); select.value = code; select.listeners.change(); };

test('the rules file and the store agree on the citizenship limit', () => {
  assert.equal(FACT.max_items, store.CITIZENSHIPS_MAX);
});

test('the select comes before the chips line, empty or filled, so reading order matches the layout', () => {
  for (const facts of [{}, { citizenships: ['UA', 'BY'] }]) {
    const { control } = mount(facts);
    assert.equal(control.children[0].tag, 'select');
    assert.equal(hasClass(control.children[1], 'rm-list-chips'), true);
  }
});

test('at the entry limit the limit note takes the top place and the chips follow', () => {
  const { control } = mount({ citizenships: FACT.options.slice(0, FACT.max_items).map(([code]) => code) });
  assert.equal(hasClass(control.children[0], 'rm-list-limit'), true);
  assert.equal(hasClass(control.children[1], 'rm-list-chips'), true);
});

test('renders no chips and a select for an unanswered fact', () => {
  const { control } = mount({});
  assert.equal(byClass(control, 'rm-list-chip').length, 0);
  assert.ok(selectOf(control));
});

test('the chip line is always there: a muted "Not set" while empty, the chips once chosen', () => {
  const empty = byClass(mount({}).control, 'rm-list-chips');
  assert.equal(empty.length, 1);
  assert.equal(textOf(empty[0]), 'Not set');
  assert.equal(hasClass(empty[0], 'rm-list-chips-empty'), true);
  assert.equal(empty[0].attributes['aria-hidden'], 'true');
  const chosen = byClass(mount({ citizenships: ['UA'] }).control, 'rm-list-chips');
  assert.equal(chosen.length, 1);
  assert.equal(hasClass(chosen[0], 'rm-list-chips-empty'), false);
});

test('renders one chip with a labelled remove button for one entry', () => {
  const { control } = mount({ citizenships: ['UA'] });
  const chips = byClass(control, 'rm-list-chip');
  assert.equal(chips.length, 1);
  assert.equal(textOf(chips[0]).startsWith('Ukraine'), true);
  const remove = byClass(control, 'rm-list-chip-remove')[0];
  assert.equal(remove.attributes['aria-label'], 'Remove Ukraine');
  assert.equal(remove.attributes.type, 'button');
});

test('renders two chips and offers neither of them in the select', () => {
  const { control } = mount({ citizenships: ['UA', 'BY'] });
  assert.equal(byClass(control, 'rm-list-chip').length, 2);
  const offered = findAll(selectOf(control), (node) => node.tag === 'option').map((node) => node.attributes.value);
  assert.equal(offered.includes('UA'), false);
  assert.equal(offered.includes('BY'), false);
  assert.equal(offered.includes('RU'), true);
});

test('choosing an option adds it after the existing entries', () => {
  const { control, calls } = mount({ citizenships: ['UA'] });
  choose(control, 'BY');
  assert.deepEqual(calls.set, [['citizenships', ['UA', 'BY']]]);
});

test('the placeholder entry adds nothing', () => {
  const { control, calls } = mount({});
  choose(control, '');
  assert.deepEqual(calls.set, []);
});

test('a duplicate code is refused even if the event arrives anyway', () => {
  const { control, calls } = mount({ citizenships: ['UA'] });
  choose(control, 'UA');
  assert.deepEqual(calls.set, []);
});

test('removing one of two entries keeps the other', () => {
  const { control, calls } = mount({ citizenships: ['UA', 'BY'] });
  byClass(control, 'rm-list-chip-remove')[0].listeners.click();
  assert.deepEqual(calls.set, [['citizenships', ['BY']]]);
  assert.deepEqual(calls.unset, []);
});

test('removing the last entry unsets the fact', () => {
  const { control, calls } = mount({ citizenships: ['UA'] });
  byClass(control, 'rm-list-chip-remove')[0].listeners.click();
  assert.deepEqual(calls.unset, ['citizenships']);
  assert.deepEqual(calls.set, []);
});

test('at the limit the select is replaced by a note and nothing more can be added', () => {
  const codes = FACT.options.slice(0, store.CITIZENSHIPS_MAX).map(([code]) => code);
  const { control, calls } = mount({ citizenships: codes });
  assert.equal(byClass(control, 'rm-list-chip').length, store.CITIZENSHIPS_MAX);
  assert.equal(selectOf(control), undefined);
  assert.equal(byClass(control, 'rm-list-limit').length, 1);
  assert.deepEqual(calls.set, []);
});

test('fact controls build a fieldset with the legend for a list fact', () => {
  const controls = controlsModule.createFactControls(common, engine, listModule.createListControl(common));
  const field = controls.buildField(FACT, { rules: RULES, facts: { citizenships: ['UA'] }, onSet() {}, onUnset() {} });
  assert.equal(field.tag, 'fieldset');
  assert.equal(textOf(byClass(field, 'rm-fact-legend')[0]), FACT.label);
  assert.equal(byClass(field, 'rm-list-chip').length, 1);
});

/** Mounts the control with a spy on the focus requests, recording the key requested at each change. */
function mountWithFocusSpy(facts) {
  const requests = [];
  const spyCommon = { ...common, requestFocus: (key) => requests.push(key), clearFocusRequest: () => requests.push(null) };
  const control = listModule.createListControl(spyCommon).buildListEntry(FACT, { facts, onSet() {}, onUnset() {} });
  return { control, requests };
}
const removeButton = (control, index) => byClass(control, 'rm-list-chip-remove')[index];

test('removing a chip asks for focus on the next chip, else the previous one, else the select', () => {
  const first = mountWithFocusSpy({ citizenships: ['UA', 'BY', 'RU'] });
  removeButton(first.control, 0).listeners.click();
  assert.deepEqual(first.requests, ['fact:citizenships:remove:BY', null]);
  const last = mountWithFocusSpy({ citizenships: ['UA', 'BY', 'RU'] });
  removeButton(last.control, 2).listeners.click();
  assert.deepEqual(last.requests, ['fact:citizenships:remove:BY', null]);
  // The middle chip tells "next first" from "previous first": both orders give BY above.
  const middle = mountWithFocusSpy({ citizenships: ['UA', 'BY', 'RU'] });
  removeButton(middle.control, 1).listeners.click();
  assert.deepEqual(middle.requests, ['fact:citizenships:remove:RU', null]);
  const only = mountWithFocusSpy({ citizenships: ['UA'] });
  removeButton(only.control, 0).listeners.click();
  assert.deepEqual(only.requests, ['fact:citizenships', null]);
});

test('adding the entry that reaches the limit asks for focus on that chip', () => {
  const codes = FACT.options.slice(0, FACT.max_items - 1).map(([code]) => code);
  const spy = mountWithFocusSpy({ citizenships: codes });
  const added = FACT.options.find(([code]) => !codes.includes(code))[0];
  const select = selectOf(spy.control);
  select.value = added;
  select.listeners.change();
  assert.deepEqual(spy.requests, [`fact:citizenships:remove:${added}`, null]);
});

test('the limit note is a status message', () => {
  const codes = FACT.options.slice(0, FACT.max_items).map(([code]) => code);
  const { control } = mount({ citizenships: codes });
  assert.equal(byClass(control, 'rm-list-limit')[0].attributes.role, 'status');
});
