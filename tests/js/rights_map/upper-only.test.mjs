// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// A time figure with `upper_only: true` states only an upper limit ("up to hi months"): it has no
// `lo`. The map colours it by `hi`, the card reads "Up to N months", and the estimate window starts
// at the application month. Elements are small fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PUBLIC_DIR = join(ROOT, 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);
const metrics = await load('authority-metrics.js');
const engine = await load('engine.js');
const card = await load('ui-authority.js');
const common = await load('ui-common.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const AUTHORITIES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'authorities.de.v1.json'), 'utf8')).authorities;
const TOPIC = RULES.topics.find((topic) => topic.id === 'de-naturalisation');
const BUCKETS = TOPIC.colour.buckets_months;
const TODAY = '2026-10';
const TODAY_MONTH = engine.monthIndex(TODAY);
const CONTEXT = { todayMonth: TODAY_MONTH, bucketsMonths: BUCKETS };
const SCALE = 48;
const MIN_SHIPPED_UPPER_ONLY_FIGURES = 6;
const UPPER = { src: 'official', upper_only: true, hi: 18, text: 'Up to 18 months, as the city says', date: TODAY, evidence: [] };
const NO_FIGURE = { src: 'none' };

function fakeElement(tag) {
  const element = {
    tag, attributes: {}, children: [], textContent: '',
    setAttribute(name, value) { element.attributes[name] = String(value); },
    getAttribute: (name) => element.attributes[name] ?? null,
    addEventListener() {},
    append(...nodes) { element.children.push(...nodes); },
  };
  return element;
}
globalThis.document = {
  createElementNS: (_namespace, tag) => fakeElement(tag),
  createTextNode: (value) => ({ textContent: value, children: [] }),
};
const textOf = (node) => node.textContent + node.children.map(textOf).join('');
const hasClass = (node, name) => (node.attributes?.class ?? '').split(' ').includes(name);
const findClass = (root, name) => [root, ...root.children.flatMap((child) => findClass(child, name))].filter((node) => hasClass(node, name));
const rowFor = (key, value) => card.buildTimeRow({ common, modules: { 'authority-metrics': metrics } }, key, value, TODAY_MONTH);

test('an upper-only figure is coloured by its upper limit', () => {
  assert.equal(metrics.metricMonths(UPPER), 18);
  assert.equal(metrics.bucketIndex(metrics.metricMonths(UPPER), BUCKETS), 2);
  const authority = { times: { wait: NO_FIGURE, proc: UPPER, total: { ...UPPER, hi: 36 } } };
  assert.equal(metrics.districtPaint(authority, metrics.METRIC.TOTAL, CONTEXT).bucket, 3);
  assert.equal(metrics.districtPaint(authority, metrics.METRIC.PROC, CONTEXT).bucket, 2);
});

test('an upper-only figure without hi has no usable number', () => {
  assert.equal(metrics.metricMonths({ src: 'official', upper_only: true }), null);
  assert.equal(engine.totalMonths({ times: { total: { src: 'official', upper_only: true } } }), undefined);
});

test('every shipped upper-only figure has hi and no lo', () => {
  const figures = AUTHORITIES.flatMap((authority) => Object.values(authority.times)).filter((value) => value.upper_only === true);
  assert.ok(figures.length >= MIN_SHIPPED_UPPER_ONLY_FIGURES);
  for (const figure of figures) {
    assert.equal('lo' in figure, false);
    assert.equal(metrics.metricMonths(figure), figure.hi);
  }
});

test('no shipped partial figure carries hi', () => {
  const figures = AUTHORITIES.flatMap((authority) => Object.values(authority.times)).filter((value) => value.partial === true);
  assert.ok(figures.length > 0);
  for (const figure of figures) assert.equal('hi' in figure, false);
});

test('the estimate of an upper-only total runs from the application month to hi', () => {
  const authority = { times: { total: UPPER } };
  assert.equal(engine.totalMonths(authority), 18);
  const detail = engine.evaluateAuthority(RULES, TOPIC, authority, { factSet: { de_residence_since: '2015' }, today: TODAY });
  assert.equal(detail.estimate.window.from, '2026-10');
  assert.equal(detail.estimate.window.to, '2028-04');
});

test('the card shows the record text of an upper-only figure, qualifier kept, and draws its bar from hi', () => {
  const row = rowFor('proc', UPPER);
  assert.ok(textOf(row).includes('Up to 18 months, as the city says'));
  assert.equal(findClass(row, 'rm-time-open').length, 0);
  assert.equal(card.timeBarSegments({ proc: UPPER }, SCALE, () => true).proc.widthFraction, 18 / SCALE);
});

test('an upper-only figure without text falls back to "Up to N months"', () => {
  const { text: _text, ...withoutText } = UPPER;
  assert.ok(textOf(rowFor('proc', withoutText)).includes('Up to 18 months'));
});

test('a one-month upper limit is singular', () => {
  const { text: _text, ...withoutText } = UPPER;
  const text = textOf(rowFor('wait', { ...withoutText, hi: 1 }));
  assert.ok(text.includes('Up to 1 month'));
  assert.ok(!text.includes('Up to 1 months'));
});
