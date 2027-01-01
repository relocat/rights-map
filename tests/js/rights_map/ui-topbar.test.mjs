// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The privacy panel of the top bar: the topic-open counter paragraph appears only while the counter
// switch is on, and its opening phrase is in the source file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'static', 'public', 'rights_map');
const TOPBAR_FILE = join(PUBLIC_DIR, 'ui-topbar.js');
const COUNTER_PHRASE = 'counted without any answer';
const RETENTION_PHRASE = '400 days';
const DEFAULT_DAYS = 30;
const OTHER_DAYS = 14;
const INTRO_PHRASE = 'no tracking, none of your answers stored on our servers.';
// The privacy notice, character for character; only {days} varies.
const legalCounterText = (days) => "The one exception: opening a topic is counted without any answer. Relocat adds one to a total for that topic and day, and keeps those totals for 400 days. Your answers never go with it, and a total does not show who opened the topic. Like any web request, it reaches us from your internet address. We use the address for up to two hours to stop abuse and never store it with the count. Our web server's request log also records the request, as it does for every page of relocat.org, and deletes it after " + days + " days.";
const paragraphTexts = (root) => root.children.flatMap((node) => (node.tag === 'p' ? [textOf(node)] : paragraphTexts(node)));
const INVALID_DAYS = [undefined, null, 0, -3, 1.5, NaN, '30', 'abc'];

/** Minimal element: attributes, listeners and children. */
function fakeElement(tag) {
  const attributes = {};
  const element = {
    tag, attributes, children: [], textContent: '',
    setAttribute(name, value) { attributes[name] = String(value); },
    addEventListener() {},
    append(...nodes) { element.children.push(...nodes); },
  };
  return element;
}
globalThis.document = { createElementNS: (_namespace, tag) => fakeElement(tag), addEventListener() {} };

const common = await import(pathToFileURL(join(PUBLIC_DIR, 'ui-common.js')).href);
const { createTopbar } = await import(pathToFileURL(TOPBAR_FILE).href);

const textOf = (node) => node.textContent + node.children.map(textOf).join('');

/** Renders the top bar and returns all of its text. */
function renderedText(topicStatsEnabled, requestLogRetentionDays) {
  return textOf(renderRoot(topicStatsEnabled, requestLogRetentionDays));
}

/** Renders the top bar and returns its root element. */
function renderRoot(topicStatsEnabled, requestLogRetentionDays) {
  const root = fakeElement('header');
  const rebuild = (container, build) => { container.children = build().filter(Boolean); };
  createTopbar(root, {}, { common: { ...common, rebuild }, topicStatsEnabled, requestLogRetentionDays }).render({ isPersistent: true });
  return root;
}

test('the counter paragraph is shown while the counter switch is on', () => {
  const text = renderedText(true, DEFAULT_DAYS);
  assert.ok(text.includes(COUNTER_PHRASE));
  assert.ok(text.includes(RETENTION_PHRASE));
  assert.ok(text.includes('Your answers never go with it'));
});

test('the counter paragraph is absent while the counter switch is off', () => {
  assert.equal(renderedText(false).includes(COUNTER_PHRASE), false);
});

test('the counter paragraph is absent when the switch is not given', () => {
  assert.equal(renderedText(undefined).includes(COUNTER_PHRASE), false);
});

test('the notice does not claim that nothing about the device goes with the count', () => {
  assert.equal(renderedText(true, DEFAULT_DAYS).includes('Nothing about you'), false);
});

test('the source file carries the opening phrase of the counter paragraph', () => {
  assert.ok(readFileSync(TOPBAR_FILE, 'utf8').includes(COUNTER_PHRASE));
});

test('the counter paragraph is the privacy notice verbatim with the given days', () => {
  for (const days of [DEFAULT_DAYS, OTHER_DAYS]) {
    assert.ok(paragraphTexts(renderRoot(true, days)).includes(legalCounterText(days)));
  }
});

test('the intro says none of your answers are stored on our servers', () => {
  for (const isOn of [true, false]) assert.ok(renderedText(isOn, DEFAULT_DAYS).includes(INTRO_PHRASE));
  assert.equal(renderedText(false).includes('nothing stored on our servers'), false);
});

test('with the counter off no counter paragraph and no days text is rendered', () => {
  const paragraphs = paragraphTexts(renderRoot(false, DEFAULT_DAYS));
  assert.equal(paragraphs.some((text) => text.includes(COUNTER_PHRASE) || text.includes('request log')), false);
});

test('without a valid retention period the counter paragraph is not rendered even with the switch on', () => {
  for (const days of INVALID_DAYS) {
    assert.equal(renderedText(true, days).includes(COUNTER_PHRASE), false, String(days));
  }
});

test('the source keeps the days as a placeholder, not a number', () => {
  const source = readFileSync(TOPBAR_FILE, 'utf8');
  assert.ok(source.includes('deletes it after {days} days.'));
  assert.equal(/deletes it after \d+ days/.test(source), false);
});
