// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the milestone slider (ordered answers). Elements are small fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);

function fakeElement(tag) {
  const attributes = {};
  const properties = {};
  const element = {
    tag, attributes, listeners: {}, children: [], textContent: '',
    style: { setProperty(name, value) { properties[name] = String(value); }, properties },
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute: (name) => attributes[name] ?? null,
    addEventListener(name, handler) { element.listeners[name] = handler; },
    append(...nodes) { element.children.push(...nodes); },
    replaceChildren(...nodes) { element.children = nodes; },
  };
  return element;
}
globalThis.document = { createElementNS: (_namespace, tag) => fakeElement(tag) };

const common = await load('ui-common.js');
const sliderModule = await load('ui-fact-slider.js');
const controlsModule = await load('ui-fact-controls.js');
const engine = await load('engine.js');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const factOf = (id) => RULES.facts.find((fact) => fact.id === id);

const findAll = (root, predicate) => [root, ...root.children.flatMap((child) => findAll(child, predicate))].filter(predicate);
const hasClass = (node, name) => (node.attributes?.class ?? '').split(' ').includes(name);
const byClass = (root, name) => findAll(root, (node) => hasClass(node, name));
const textOf = (node) => node.textContent + node.children.map(textOf).join('');

function mount(factId, facts, gains) {
  const calls = [];
  const context = { rules: RULES, facts, gains, onSet: (id, value) => calls.push([id, value]) };
  const field = sliderModule.createFactSlider(factOf(factId), context, { common });
  const [control] = byClass(field, 'rm-slider');
  return { field, control, calls };
}

test('the range input maps option order to 0..n-1 and keys on fact:<id>', () => {
  const { control } = mount('german', {});
  assert.equal(control.tag, 'input');
  assert.equal(control.attributes.type, 'range');
  assert.equal(control.attributes.min, '0');
  assert.equal(control.attributes.max, String(factOf('german').options.length - 1));
  assert.equal(control.attributes.step, '1');
  assert.equal(control.attributes['data-focus-key'], 'fact:german');
});

test('value and aria-valuetext follow the stored answer; unanswered reads as the first option', () => {
  const read = (facts) => {
    const { control, field } = mount('german', facts);
    return [control.attributes.value, control.attributes['aria-valuetext'], textOf(byClass(field, 'rm-slider-value')[0])];
  };
  assert.deepEqual(read({}), ['0', 'None', 'None']);
  assert.deepEqual(read({ german: 'A2' }), ['2', 'A2', 'A2']);
  assert.deepEqual(read({ german: 'B2' }), ['4', 'B2 or higher', 'B2 or higher']);
  assert.deepEqual(read({ german: 'not-an-option' }), ['0', 'None', 'None']);
});

test('the control is named by the fact label', () => {
  const { field, control } = mount('degree', {});
  const [label] = byClass(field, 'rm-slider-label');
  assert.equal(textOf(label), factOf('degree').label);
  assert.equal(control.attributes['aria-labelledby'], label.attributes.id);
});

test('stops list every option label in order, each positioned by its index', () => {
  const { field } = mount('german', {});
  const stops = byClass(field, 'rm-slider-stop');
  assert.deepEqual(stops.map((stop) => textOf(byClass(stop, 'rm-slider-stop-label')[0])), ['None', 'A1', 'A2', 'B1', 'B2 or higher']);
  assert.deepEqual(stops.map((stop) => stop.style.properties['--rm-stop-index']), ['0', '1', '2', '3', '4']);
  assert.equal(byClass(field, 'rm-slider-stops')[0].tag, 'ol');
});

test('a change stores the option at the slider position; a live input does not store', () => {
  const { control, calls } = mount('german', {});
  control.value = '3';
  control.listeners.input();
  assert.deepEqual(calls, []);
  control.listeners.change();
  assert.deepEqual(calls, [['german', 'B1']]);
});

test('the +N now badge sits on the title line, before the value, and names the next stop that gains', () => {
  const gains = { degree: { none: 0, voc: 0, uni: 25 }, german: { A2: 4, B1: 9 } };
  const titleBadge = (factId, facts) => byClass(mount(factId, facts, gains).field, 'rm-slider-gain-slot').map(textOf);
  assert.deepEqual(titleBadge('degree', {}), ['+25 now']);
  assert.deepEqual(titleBadge('degree', { degree: 'voc' }), ['+25 now']);
  assert.deepEqual(titleBadge('degree', { degree: 'uni' }), ['']);
  assert.deepEqual(titleBadge('german', { german: 'A1' }), ['+4 now']);
  assert.deepEqual(titleBadge('german', { german: 'A2' }), ['+9 now']);
  const heading = byClass(mount('degree', {}, gains).field, 'rm-slider-heading')[0];
  assert.deepEqual(heading.children.map((child) => child.attributes.class.split(' ')[0]), ['rm-slider-label', 'rm-gain-slot', 'rm-slider-value']);
  assert.equal(byClass(mount('degree', {}, gains).field, 'rm-slider-stop').flatMap((stop) => byClass(stop, 'rm-gain')).length, 0);
});

test('nextGainAbove: the nearest stop above the position with a positive gain, else null', () => {
  const fact = factOf('german');
  const context = { gains: { german: { A2: 4, B1: 9 } } };
  assert.equal(sliderModule.nextGainAbove(fact, context, 0), 4);
  assert.equal(sliderModule.nextGainAbove(fact, context, 2), 9);
  assert.equal(sliderModule.nextGainAbove(fact, context, 3), null);
  assert.equal(sliderModule.nextGainAbove(fact, {}, 0), null);
});

test('a live input moves the title-line badge with the position, without storing', () => {
  const gains = { german: { A2: 4, B1: 9 } };
  const { field, control, calls } = mount('german', {}, gains);
  control.value = '2';
  control.listeners.input();
  assert.deepEqual(byClass(field, 'rm-slider-gain-slot').map(textOf), ['+9 now']);
  control.value = '4';
  control.listeners.input();
  assert.deepEqual(byClass(field, 'rm-slider-gain-slot').map(textOf), ['']);
  assert.deepEqual(calls, []);
});

test('the title-line badge slot exists on every lever slider of a card that shows gains, badge or not; a card without gains has none', () => {
  const gains = { degree: { none: 0, voc: 0, uni: 25 } };
  const slotsOf = (factId, givenGains) => byClass(mount(factId, {}, givenGains).field, 'rm-slider-gain-slot').length;
  assert.equal(slotsOf('degree', gains), 1);
  // No badge now, but another answer can make one appear: the slot must already be there, or the title line would re-wrap.
  assert.equal(slotsOf('german', gains), 1);
  assert.equal(slotsOf('degree', undefined), 0);
  assert.equal(byClass(mount('degree', {}, gains).field, 'rm-slider-body-badged').length, 0);
});

test('aria-valuetext carries the gain of the current stop, else of the next stop, and follows a live input', () => {
  const gains = { degree: { none: 0, voc: 0, uni: 25 }, german: { A2: 4, B1: 9 } };
  const valueText = (factId, facts) => mount(factId, facts, gains).control.attributes['aria-valuetext'];
  assert.equal(valueText('degree', { degree: 'uni' }), 'University, +25 now');
  assert.equal(valueText('degree', { degree: 'voc' }), 'Vocational, next: University +25 now');
  assert.equal(valueText('german', {}), 'None');
  const live = mount('degree', {}, gains);
  live.control.value = '2';
  live.control.listeners.input();
  assert.equal(live.control.attributes['aria-valuetext'], 'University, +25 now');
  assert.equal(mount('degree', { degree: 'none' }).control.attributes['aria-valuetext'], 'None');
});

test('rendering a slider writes nothing', () => {
  assert.deepEqual(mount('german', {}).calls, []);
});

test('ui-fact-controls routes ordered enums to the slider and leaves other enums alone', () => {
  const switchModule = { createFactSwitch: () => null };
  const controls = controlsModule.createFactControls(common, engine, { buildListEntry: () => null }, switchModule, sliderModule);
  const context = { rules: RULES, facts: {}, onSet() {} };
  for (const id of ['german', 'degree']) {
    const field = controls.buildField(factOf(id), context);
    assert.equal(byClass(field, 'rm-slider').length, 1, id);
    assert.equal(byClass(field, 'rm-option').length, 0, id);
  }
});
