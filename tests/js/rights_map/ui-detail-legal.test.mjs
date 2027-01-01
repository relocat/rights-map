// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the country card's "Legal basis & sources" fold: closed by default, holds the
// legal basis, sources, dates and the report button, and keeps its open state across re-renders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const detailView = await load('ui-detail.js');
const common = await load('ui-common.js');
const engine = await load('engine.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const TOPIC_ID = 'eu-blue-card';
const FRANCE = 'FR';
const SOURCE_ID = Object.keys(RULES.sources)[0];
const SOURCE_LABEL = RULES.sources[SOURCE_ID].label;
const BASIS_TEXT = 'Art. 1 test basis';
const EFFECTIVE = '2024-01-01';
const VERIFIED = '2026-09-01';
const TODAY_MS = Date.UTC(2026, 9, 1);
const STALE_AFTER_DAYS = 365;
const LEGAL_SUMMARY = 'Legal basis & sources';

function fakeElement(tag) {
  const attributes = {};
  const element = {
    tag, attributes, children: [], textContent: '', hidden: false, scrollTop: 0, open: false,
    setAttribute(name, value) { attributes[name] = String(value); if (name === 'open') element.open = true; },
    getAttribute: (name) => attributes[name] ?? null,
    addEventListener() {},
    contains: () => false,
    append(...nodes) { element.children.push(...nodes); },
    replaceChildren(...nodes) { element.children = nodes; },
    querySelectorAll: () => [],
    querySelector: (selector) => findAll(element, (node) => node !== element && matches(node, selector))[0] ?? null,
    focus() {},
  };
  return element;
}
globalThis.document = {
  activeElement: null,
  createElementNS: (_namespace, tag) => fakeElement(tag),
  createTextNode: (value) => ({ textContent: value, attributes: {}, children: [] }),
};
const findAll = (root, predicate) => [root, ...root.children.flatMap((child) => findAll(child, predicate))].filter(predicate);
const hasClass = (node, name) => (node.attributes?.class ?? '').split(/\s+/).includes(name);
/** Supports the two selector shapes the card uses: `tag` and `tag.class`. */
function matches(node, selector) {
  const [tag, cls] = selector.split('.');
  return node.tag === tag && (cls === undefined || hasClass(node, cls));
}
const textOf = (node) => node.textContent + node.children.map(textOf).join('');

function stateFor() {
  const detail = { reason: 'Because.', basis: [BASIS_TEXT], sources: [SOURCE_ID], effective: EFFECTIVE, last_verified: VERIFIED };
  return {
    rules: RULES, topicId: TOPIC_ID, selectedIso2: FRANCE, countryNames: { FR: 'France' }, facts: {}, disputed: null,
    result: { missing: [], checks: [], statuses: { FR: { status: 'ok', detail } } },
  };
}

function mount() {
  const root = fakeElement('div');
  const deps = {
    common, engine, today: TODAY_MS, staleAfterDays: STALE_AFTER_DAYS, isDisputed: () => false,
    reportsEnabled: true, openReport: () => {},
  };
  const view = detailView.createDetail(root, { onClose() {} }, deps);
  return { root, view };
}

const fold = (root) => findAll(root, (node) => matches(node, 'details.rm-legal'))[0];

test('the legal fold is closed by default and holds basis, sources, dates and the report button', () => {
  const { root, view } = mount();
  view.render(stateFor());
  const legal = fold(root);
  assert.ok(legal, 'the card has a legal fold');
  assert.equal(legal.open, false);
  assert.equal(textOf(legal.children[0]), LEGAL_SUMMARY);
  const inside = textOf(legal);
  assert.ok(inside.includes(BASIS_TEXT));
  assert.ok(inside.includes(SOURCE_LABEL));
  assert.ok(inside.includes(EFFECTIVE) && inside.includes(VERIFIED));
  assert.ok(inside.includes('Report outdated info'));
});

test('the status, reason and disclaimer stay outside the fold', () => {
  const { root, view } = mount();
  view.render(stateFor());
  const outside = textOf(root).replace(textOf(fold(root)), '');
  assert.ok(outside.includes('Because.'));
  assert.ok(outside.includes('General information, not legal advice.'));
  assert.ok(!outside.includes(BASIS_TEXT));
});

test('a re-render for the same country keeps an opened fold open; another country closes it', () => {
  const { root, view } = mount();
  view.render(stateFor());
  fold(root).open = true;
  view.render(stateFor());
  assert.equal(fold(root).open, true);
  view.render({ ...stateFor(), selectedIso2: 'HU', countryNames: { HU: 'Hungary' }, result: { ...stateFor().result, statuses: { HU: stateFor().result.statuses.FR } } });
  assert.equal(fold(root).open, false);
});

const VERDICT_STUB = { verdictText: (deps, state) => (state.topicId === null ? null : 'Open to you') };

function resultCardDeps() {
  return {
    common, engine, today: TODAY_MS, staleAfterDays: STALE_AFTER_DAYS, isDisputed: () => false,
    reportsEnabled: false, openReport: () => {}, inResultCard: true, modules: { 'ui-result-header': VERDICT_STUB },
  };
}

test('inside the result card the heading is visually hidden, with no eyebrow, no × and no repeated status badge', () => {
  const root = fakeElement('div');
  detailView.createDetail(root, { onClose() {} }, resultCardDeps()).render(stateFor());
  const [heading] = findAll(root, (node) => node.tag === 'h2');
  assert.equal(textOf(heading), 'France');
  assert.ok(hasClass(heading, 'rm-visually-hidden'));
  assert.equal(heading.attributes.id, 'rm-detail-title');
  assert.equal(heading.attributes.tabindex, '-1');
  assert.equal(findAll(root, (node) => hasClass(node, 'rm-eyebrow')).length, 0);
  assert.equal(findAll(root, (node) => node.tag === 'button' && hasClass(node, 'rm-icon-button')).length, 0);
  assert.equal(findAll(root, (node) => hasClass(node, 'rm-badge')).length, 0);
});

test('without a verdict (no topic) the result card keeps the status badge', () => {
  const root = fakeElement('div');
  detailView.createDetail(root, { onClose() {} }, resultCardDeps()).render({ ...stateFor(), topicId: null, result: null });
  assert.equal(findAll(root, (node) => hasClass(node, 'rm-badge')).length, 1);
});

test('standalone the card still shows its eyebrow, heading, × and status badge', () => {
  const { root, view } = mount();
  view.render(stateFor());
  assert.equal(findAll(root, (node) => hasClass(node, 'rm-eyebrow')).length, 1);
  assert.equal(findAll(root, (node) => node.tag === 'button' && hasClass(node, 'rm-icon-button')).length, 1);
  assert.equal(findAll(root, (node) => hasClass(node, 'rm-badge')).length, 1);
});
