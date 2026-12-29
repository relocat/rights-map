// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the tips view: the list renders the rules file's tips verbatim, and the view hides
// itself at step 1 and when no tip applies. Elements are small fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const tipsView = await load('ui-result-tips.js');
const common = await load('ui-common.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const NATURALISATION = RULES.topics.find((topic) => topic.id === 'de-naturalisation');
const MILITARY_TIP = NATURALISATION.tips.find((tip) => tip.id === 'nat-tip-military');
const IDENTITY_TIP = NATURALISATION.tips.find((tip) => tip.id === 'nat-tip-identity');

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
  createElement: (tag) => fakeElement(tag),
  createElementNS: (_namespace, tag) => fakeElement(tag),
  createTextNode: (value) => ({ textContent: value, children: [] }),
};
const findAll = (root, predicate) => [root, ...root.children.flatMap((child) => findAll(child, predicate))].filter(predicate);
const hasClass = (node, name) => (node.attributes?.class ?? '').split(/\s+/).includes(name);
const textOf = (node) => node.textContent + node.children.map(textOf).join('');

function render(state) {
  const root = fakeElement('div');
  tipsView.createTips(root, {}, { common }).render(state);
  return root;
}

test('two tips render as one list with one item each, tag and text verbatim', () => {
  const root = render({ topicId: NATURALISATION.id, result: { tips: [MILITARY_TIP, IDENTITY_TIP] } });
  assert.equal(root.hidden, false);
  assert.equal(findAll(root, (node) => hasClass(node, 'rm-tips')).length, 1);
  const items = findAll(root, (node) => hasClass(node, 'rm-tip'));
  assert.equal(items.length, 2);
  const [tag] = findAll(items[0], (node) => hasClass(node, 'rm-tag-tip'));
  assert.equal(textOf(tag), MILITARY_TIP.tag);
  assert.ok(textOf(items[0]).includes(MILITARY_TIP.text));
});

test('no tips hides the view and renders nothing', () => {
  const root = render({ topicId: NATURALISATION.id, result: { tips: [] } });
  assert.equal(root.hidden, true);
  assert.equal(findAll(root, (node) => hasClass(node, 'rm-tips')).length, 0);
});

test('step 1 (no topic chosen) hides the view even when tips exist', () => {
  const root = render({ topicId: null, result: { tips: [MILITARY_TIP] } });
  assert.equal(root.hidden, true);
});

test('the module never assigns innerHTML', () => {
  const source = readFileSync(join(PUBLIC_DIR, 'ui-result-tips.js'), 'utf8');
  assert.ok(!source.includes('innerHTML'));
});
