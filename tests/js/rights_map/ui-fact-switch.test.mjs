// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the yes/no answer switch. Elements are small fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'static', 'public', 'rights_map');
const load = (name) => import(pathToFileURL(join(PUBLIC_DIR, name)).href);

function fakeElement(tag) {
  const attributes = {};
  const element = {
    tag, attributes, listeners: {}, children: [], textContent: '',
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute: (name) => attributes[name] ?? null,
    addEventListener(name, handler) { element.listeners[name] = handler; },
    append(...nodes) { element.children.push(...nodes); },
  };
  return element;
}
globalThis.document = { createElementNS: (_namespace, tag) => fakeElement(tag) };

const common = await load('ui-common.js');
const switchModule = await load('ui-fact-switch.js');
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
  const field = switchModule.createFactSwitch(factOf(factId), context, { common });
  const [control] = byClass(field, 'rm-switch');
  return { field, control, calls };
}

test('switchOnCode: yes for bool facts, switch_on for two-option enums', () => {
  assert.equal(switchModule.switchOnCode(factOf('ua_exit_proof')), 'yes');
  assert.equal(switchModule.switchOnCode(factOf('passport')), 'valid');
  assert.equal(switchModule.switchOnCode(factOf('apostille')), 'yes');
});

test('the control is a WAI-ARIA switch keyed fact:<id>, named by the fact label', () => {
  const { field, control } = mount('bc_job_offer', {});
  assert.equal(control.tag, 'button');
  assert.equal(control.attributes.role, 'switch');
  assert.equal(control.attributes['data-focus-key'], 'fact:bc_job_offer');
  assert.equal(control.attributes.type, 'button');
  const [legend] = byClass(field, 'rm-fact-legend');
  assert.equal(textOf(legend), factOf('bc_job_offer').label);
  assert.equal(control.attributes['aria-labelledby'], byClass(legend, 'rm-switch-label')[0].attributes.id);
});

test('aria-checked and the state text follow the stored answer; unanswered reads as the off option', () => {
  const state = (id, facts) => {
    const { control, field } = mount(id, facts);
    return [control.attributes['aria-checked'], textOf(byClass(field, 'rm-switch-state')[0])];
  };
  assert.deepEqual(state('ua_holds_tp', {}), ['false', 'No']);
  assert.deepEqual(state('passport', { passport: 'expired' }), ['false', 'Expired']);
  assert.deepEqual(state('passport', { passport: 'valid' }), ['true', 'Valid']);
  const bool = mount('ua_holds_tp', { ua_holds_tp: 'yes' });
  assert.equal(textOf(byClass(bool.field, 'rm-switch-state')[0]), 'Yes');
});

test('a start_unanswered fact reads "Not answered" with a marked field until touched', () => {
  for (const id of ['passport', 'ua_military_obligation']) {
    const { control, field } = mount(id, {});
    assert.equal(control.attributes['aria-checked'], 'false', id);
    assert.equal(textOf(byClass(field, 'rm-switch-state')[0]), 'Not answered', id);
    assert.ok(field.attributes.class.split(' ').includes('rm-switch-unanswered'), id);
  }
  const answered = mount('passport', { passport: 'expired' });
  assert.ok(!answered.field.attributes.class.split(' ').includes('rm-switch-unanswered'));
});


test('a click sets the other option: on from off or unanswered, off from on', () => {
  const fromUnanswered = mount('passport', {});
  fromUnanswered.control.listeners.click();
  assert.deepEqual(fromUnanswered.calls, [['passport', 'valid']]);
  const fromOn = mount('ua_exit_proof', { ua_exit_proof: 'yes' });
  fromOn.control.listeners.click();
  assert.deepEqual(fromOn.calls, [['ua_exit_proof', 'no']]);
});

test('the +N now badge shows only while the switch is off and the on option gains', () => {
  const gains = { bc_job_offer: { yes: 25 }, passport: { valid: 0 } };
  const badge = (factId, facts) => byClass(mount(factId, facts, gains).field, 'rm-gain').map(textOf);
  assert.deepEqual(badge('bc_job_offer', {}), ['+25 now']);
  assert.deepEqual(badge('bc_job_offer', { bc_job_offer: 'no' }), ['+25 now']);
  assert.deepEqual(badge('bc_job_offer', { bc_job_offer: 'yes' }), []);
  assert.deepEqual(badge('passport', {}), []);
});

test('a lever in a card that shows gains always has the badge slot under its state text, badge or not; other rows have none', () => {
  const gains = { bc_job_offer: { yes: 25 } };
  const readout = (factId, facts) => byClass(mount(factId, facts, gains).field, 'rm-switch-readout')[0];
  const withBadge = readout('bc_job_offer', {});
  assert.equal(byClass(byClass(withBadge, 'rm-switch-gain-slot')[0], 'rm-gain').length, 1);
  // Badge gone (switch on): the slot stays, empty, so the row cannot change.
  const withoutBadge = readout('bc_job_offer', { bc_job_offer: 'yes' });
  assert.equal(byClass(withoutBadge, 'rm-switch-gain-slot').length, 1);
  assert.equal(byClass(withoutBadge, 'rm-gain').length, 0);
  // Not a lever: no slot. A card without gains: no slot.
  assert.equal(byClass(readout('apostille', {}), 'rm-switch-gain-slot').length, 0);
  assert.equal(byClass(byClass(mount('bc_job_offer', {}, undefined).field, 'rm-switch-readout')[0], 'rm-switch-gain-slot').length, 0);
  const [row] = byClass(mount('bc_job_offer', {}, gains).field, 'rm-switch-row');
  assert.deepEqual(row.children.map((child) => child.attributes.class.split(' ')[0]), ['rm-switch-readout', 'rm-switch']);
});

test('the passport month entry is always built: disabled while the passport is not valid, enabled when it is', () => {
  const controls = controlsModule.createFactControls(common, engine, { buildListEntry: () => null }, switchModule, { createFactSlider: () => null });
  const entryOf = (facts) => controls.buildField(factOf('passport'), { rules: RULES, facts, onSet() {} });
  for (const facts of [{}, { passport: 'expired' }, { passport: 'valid' }]) {
    const field = entryOf(facts);
    const [input] = byClass(field, 'rm-month-input');
    const [save] = byClass(field, 'rm-month-save');
    const isDisabled = facts.passport !== 'valid';
    assert.equal(input.attributes.disabled !== undefined, isDisabled, JSON.stringify(facts));
    assert.equal(save.attributes.disabled !== undefined, isDisabled, JSON.stringify(facts));
    assert.equal(byClass(field, 'rm-month-message').length, 1, JSON.stringify(facts));
  }
});

test('a gain on a fact that is not a lever gets no badge, no slot and no description id: only levers reserve a slot', () => {
  const gains = { apostille: { yes: 5 } };
  const { field, control } = mount('apostille', {}, gains);
  assert.equal(byClass(field, 'rm-gain').length, 0);
  assert.equal(byClass(field, 'rm-switch-gain-slot').length, 0);
  assert.equal(control.attributes['aria-describedby'], 'rm-switch-state-apostille');
});

test('the disabled month field shows no stale value and is described by the passport state text', () => {
  const controls = controlsModule.createFactControls(common, engine, { buildListEntry: () => null }, switchModule, { createFactSlider: () => null });
  const inputOf = (facts) => byClass(controls.buildField(factOf('passport'), { rules: RULES, facts, onSet() {} }), 'rm-month-input')[0];
  assert.equal(inputOf({ passport: 'valid', passport_until: '2027-06' }).attributes.value, '06/2027');
  assert.equal(inputOf({ passport: 'expired', passport_until: '2027-06' }).attributes.value, '');
  assert.equal(inputOf({ passport: 'expired' }).attributes['aria-describedby'], 'rm-switch-state-passport');
});

test('the month entry is a sibling of the switch row, not inside it, so it never shares the row with the switch', () => {
  const controls = controlsModule.createFactControls(common, engine, { buildListEntry: () => null }, switchModule, { createFactSlider: () => null });
  const field = controls.buildField(factOf('passport'), { rules: RULES, facts: { passport: 'valid' }, onSet() {} });
  const [row] = byClass(field, 'rm-switch-row');
  assert.equal(byClass(row, 'rm-month-entry').length, 0);
  assert.equal(field.children.filter((child) => hasClass(child, 'rm-month-entry')).length, 1);
});

test('rendering a switch writes nothing', () => {
  assert.deepEqual(mount('apostille', {}).calls, []);
});

test('ui-fact-controls routes two-option facts to the switch and ordered enums away from it', () => {
  const sliderStub = { createFactSlider: () => ({ attributes: { class: 'rm-slider-field' }, children: [] }) };
  const controls = controlsModule.createFactControls(common, engine, { buildListEntry: () => null }, switchModule, sliderStub);
  const context = { rules: RULES, facts: {}, onSet() {} };
  for (const id of ['passport', 'apostille', 'ua_military_obligation', 'de_nat_test']) {
    const field = controls.buildField(factOf(id), context);
    assert.equal(byClass(field, 'rm-switch').length, 1, id);
    assert.equal(byClass(field, 'rm-option').length, 0, id);
  }
  const german = controls.buildField(factOf('german'), context);
  assert.equal(byClass(german, 'rm-switch').length, 0);
  assert.equal(byClass(german, 'rm-slider-field').length, 1);
});

const describedByTexts = (field, control) => {
  const ids = control.attributes['aria-describedby'].split(' ');
  return ids.map((id) => textOf(findAll(field, (node) => node.attributes?.id === id)[0]));
};

test('the switch is described by its state text, so an unanswered fact is never announced as plain off', () => {
  for (const [id, facts, expected] of [
    ['ua_military_obligation', {}, 'Not answered'],
    ['passport', {}, 'Not answered'],
    ['passport', { passport: 'expired' }, 'Expired'],
    ['passport', { passport: 'valid' }, 'Valid'],
    ['ua_holds_tp', {}, 'No'],
  ]) {
    const { field, control } = mount(id, facts);
    assert.deepEqual(describedByTexts(field, control), [expected], `${id} ${JSON.stringify(facts)}`);
  }
});

test('the switch description also names the +N now badge when one is shown', () => {
  const gains = { bc_job_offer: { yes: 25 } };
  const off = mount('bc_job_offer', {}, gains);
  assert.deepEqual(describedByTexts(off.field, off.control), ['Not yet', '+25 now']);
  const on = mount('bc_job_offer', { bc_job_offer: 'yes' }, gains);
  assert.deepEqual(describedByTexts(on.field, on.control), ['I have it']);
});

test('the badge marks whichever option gains, here the off side of a lever', () => {
  const gains = { bc_job_offer: { no: 10 } };
  assert.deepEqual(byClass(mount('bc_job_offer', { bc_job_offer: 'yes' }, gains).field, 'rm-gain').map(textOf), ['+10 now']);
  assert.deepEqual(byClass(mount('bc_job_offer', {}, gains).field, 'rm-gain').map(textOf), []);
});

test('engine.isSwitchFact is the one predicate: bool facts and two-option enums with switch_on', () => {
  assert.equal(engine.isSwitchFact(factOf('ua_exit_proof')), true);
  assert.equal(engine.isSwitchFact(factOf('passport')), true);
  assert.equal(engine.isSwitchFact(factOf('german')), false);
  assert.equal(engine.isSwitchFact(factOf('citizenships')), false);
  assert.equal(engine.isSwitchFact({ type: 'bool', options: [['yes', 'Yes']] }), false);
});
