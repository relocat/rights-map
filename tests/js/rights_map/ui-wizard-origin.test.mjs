// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the "Your current citizenship" rows of the naturalisation topic: one row per listed
// citizenship, verbatim wording for Ukraine and the unchecked origins, rule badges, check dates, and
// "Not researched yet" for a citizenship the rules do not describe. Elements are small fakes; no DOM
// is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const origin = await load('ui-wizard-origin.js');
const common = await load('ui-common.js');
const engine = await load('engine.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const TOPIC = RULES.topics.find((topic) => topic.id === 'de-naturalisation');
const COUNTRY_TOPIC = RULES.topics.find((topic) => topic.granularity !== 'authority');

const UKRAINE_BADGE = 'Kept (since 16 January 2026)';
const UKRAINE_TEXT_OPENING = 'Since 16 January 2026 Ukraine recognises multiple citizenship with states on a list set by the Cabinet of Ministers';
const CHECK_DATE = /Last checked: \d{4}-\d{2}-\d{2}/;
const NOT_RESEARCHED = 'Not researched yet.';
const FRANCE = 'FR';

function fakeElement(tag) {
  const element = {
    tag, attributes: {}, children: [], textContent: '', hidden: false, scrollTop: 0,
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
  createElementNS: (_namespace, tag) => fakeElement(tag),
  createTextNode: (value) => ({ textContent: value, children: [] }),
};
const textOf = (node) => node.textContent + node.children.map(textOf).join('');
const findAll = (root, predicate) => [root, ...root.children.flatMap((child) => findAll(child, predicate))].filter(predicate);
const rowOf = (root, code) => findAll(root, (node) => node.attributes?.['data-origin'] === code)[0];

function render(citizenships, topic = TOPIC) {
  const root = fakeElement('div');
  const facts = citizenships === undefined ? {} : { citizenships };
  origin.createOrigin(root, {}, { common, engine }).render({ rules: RULES, topicId: topic.id, facts });
  return root;
}

test('Ukraine shows its own badge instead of the generic outcome label, with sources and a check date', () => {
  const row = rowOf(render(['UA']), 'UA');
  const text = textOf(row);
  assert.ok(text.includes(UKRAINE_BADGE));
  assert.ok(text.includes(UKRAINE_TEXT_OPENING));
  assert.ok(CHECK_DATE.test(text));
  assert.equal(findAll(row, (node) => node.tag === 'a').length, TOPIC.origin_citizenship.UA.sources.length);
});

test('Russia and Kazakhstan are labelled not checked, without colour, link or check date', () => {
  const root = render(['RU', 'KZ']);
  for (const [code, name] of [['RU', 'Russia'], ['KZ', 'Kazakhstan']]) {
    const row = rowOf(root, code);
    const text = textOf(row);
    assert.ok(text.includes('Not checked yet'), code);
    assert.ok(text.includes(`${name} has its own rules on holding a second citizenship; `
      + `the authorities of ${name} can say how they apply.`), code);
    assert.equal(text.split('Not checked yet').length - 1, 1, `${code} repeats the label in its text`);
    assert.ok(!/notif|withdrawn|lost|kept/i.test(text.replace(name, '')), `${code} shows a claim: ${text}`);
    assert.ok(!row.attributes.class.includes('rm-origin-caution'), `${code} is coloured`);
    assert.ok(!text.includes('Last checked'), `${code} shows a check line`);
    assert.equal(findAll(row, (node) => node.tag === 'a').length, 0);
  }
});

test('a citizenship the rules do not describe reads "Not researched yet"', () => {
  const row = rowOf(render([FRANCE]), FRANCE);
  assert.ok(textOf(row).includes('France'));
  assert.ok(textOf(row).includes(NOT_RESEARCHED));
});

test('checked origins show their label, the duty to notify, https source links and the check date', () => {
  const root = render(['GE', 'BY', 'MD']);
  const georgia = rowOf(root, 'GE');
  assert.ok(textOf(georgia).includes('Lost unless Georgia consents first'));
  assert.ok(georgia.attributes.class.includes('rm-origin-caution'));
  assert.ok(textOf(rowOf(root, 'MD')).includes('Kept'));
  const belarus = rowOf(root, 'BY');
  assert.ok(textOf(belarus).includes('Kept, notice required'));
  assert.ok(textOf(belarus).includes('Duty to notify: Belarusian law requires'));
  for (const code of ['GE', 'BY', 'MD']) {
    assert.ok(textOf(rowOf(root, code)).includes(`Last checked: ${TOPIC.origin_citizenship[code].last_verified}`), code);
  }
  const links = findAll(root, (node) => node.tag === 'a');
  const citedCount = ['GE', 'BY', 'MD'].reduce((sum, code) => sum + TOPIC.origin_citizenship[code].sources.length, 0);
  assert.equal(links.length, citedCount);
  assert.ok(links.every((link) => link.attributes.href.startsWith('https://') && link.attributes.rel === 'noopener noreferrer'));
});

test('without a badge a row falls back to the outcome label, and an entry badge wins over it', () => {
  const rules = structuredClone(RULES);
  const topic = rules.topics.find((entry) => entry.id === TOPIC.id);
  delete topic.origin_citizenship.GE.badge;
  topic.origin_citizenship.MD.badge = 'Test badge';
  const [georgia, moldova] = origin.originRows(rules, topic, ['GE', 'MD']);
  assert.equal(georgia.label, 'Can be lost');
  assert.equal(moldova.label, 'Test badge');
});

test('no generic outcome label addresses the reader', () => {
  const source = readFileSync(join(PUBLIC_DIR, 'ui-wizard-origin.js'), 'utf8');
  const labels = source.slice(source.indexOf('outcomeLabels'), source.indexOf('}),', source.indexOf('outcomeLabels')));
  assert.ok(!/\byou\b/i.test(labels), labels);
});

test('rows follow the order the visitor listed their citizenships', () => {
  const rows = findAll(render(['GE', 'UA', FRANCE]), (node) => node.attributes?.['data-origin'] !== undefined);
  assert.deepEqual(rows.map((row) => row.attributes['data-origin']), ['GE', 'UA', FRANCE]);
});

test('the view is hidden without citizenships and for a topic without an origin block', () => {
  assert.equal(render(undefined).hidden, true);
  assert.equal(render([]).hidden, true);
  assert.equal(render(['GE'], COUNTRY_TOPIC).hidden, true);
  assert.equal(render(['GE']).hidden, false);
});

test('the origin text never leaves the text-node path', () => {
  const source = readFileSync(join(PUBLIC_DIR, 'ui-wizard-origin.js'), 'utf8');
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(source));
});

test('the naturalisation topic surfaces the citizenships fact in its situation', () => {
  assert.ok(TOPIC.uses.some((use) => use.fact === 'citizenships' && use.role === 'about'));
});
