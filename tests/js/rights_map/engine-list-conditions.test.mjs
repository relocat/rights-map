// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The `includes` / `includes_any` condition operators on a list fact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluate, findTopic, scopeFactSet, missingRequiredFacts } from '../../../web/static/public/rights_map/engine.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const RULES = JSON.parse(readFileSync(join(HERE, '..', '..', '..', 'web', 'static', 'public', 'rights_map', 'data', 'rules.v1.json'), 'utf8'));

const TOPIC = 'ua-tp';
const TODAY = '2026-10';
const OTHER_FACTS = { ua_military_obligation: 'no', ua_holds_tp: 'no' };
const TIP_INCLUDES = 'probe-includes';
const TIP_INCLUDES_ANY = 'probe-includes-any';

/** The tp topic with two probe tips, one per operator, so a test can read which condition held. */
function rulesWithProbeTips() {
  const rules = structuredClone(RULES);
  findTopic(rules, TOPIC).tips = [
    { id: TIP_INCLUDES, when: { citizenships: { includes: 'BY' } }, sources: [], text: 'x' },
    { id: TIP_INCLUDES_ANY, when: { citizenships: { includes_any: ['UA', 'KZ'] } }, sources: [], text: 'x' },
  ];
  return rules;
}

/** Ids of the probe tips that hold for the given stored citizenships (undefined leaves the fact unanswered). */
function heldProbes(citizenships) {
  const facts = citizenships === undefined ? OTHER_FACTS : { ...OTHER_FACTS, citizenships };
  return evaluate(rulesWithProbeTips(), TOPIC, facts, TODAY).tips.map((tip) => tip.id).sort();
}

test('includes is true when the list holds the code and false when it does not', () => {
  assert.deepEqual(heldProbes(['BY']), [TIP_INCLUDES]);
  assert.deepEqual(heldProbes(['UA', 'BY']), [TIP_INCLUDES, TIP_INCLUDES_ANY]);
  assert.deepEqual(heldProbes(['DE']), []);
});

test('includes_any is true when at least one code is in the list', () => {
  assert.deepEqual(heldProbes(['KZ']), [TIP_INCLUDES_ANY]);
  assert.deepEqual(heldProbes(['UA']), [TIP_INCLUDES_ANY]);
  assert.deepEqual(heldProbes(['DE', 'FR']), []);
});

test('an unanswered list fact (absent or empty) makes neither operator hold', () => {
  assert.deepEqual(heldProbes(undefined), []);
  assert.deepEqual(heldProbes([]), []);
  assert.deepEqual(missingRequiredFacts(RULES, findTopic(RULES, TOPIC), { ...OTHER_FACTS, citizenships: [] }), ['citizenships']);
});

test('a list answer the operator cannot read never holds: a string, a malformed operand', () => {
  assert.deepEqual(heldProbes('BY'), []);
  const rules = rulesWithProbeTips();
  findTopic(rules, TOPIC).tips = [
    { id: 'bad-any', when: { citizenships: { includes_any: 'UA' } }, sources: [], text: 'x' },
    { id: 'bad-operator', when: { citizenships: { lt: 'UA' } }, sources: [], text: 'x' },
  ];
  const { tips } = evaluate(rules, TOPIC, { ...OTHER_FACTS, citizenships: ['UA'] }, TODAY);
  assert.deepEqual(tips, []);
});

test('scopeFactSet drops an empty list answer', () => {
  const scoped = scopeFactSet(RULES, findTopic(RULES, TOPIC), { ...OTHER_FACTS, citizenships: [] });
  assert.equal(Object.hasOwn(scoped, 'citizenships'), false);
});

test('a visitor with only non-Ukrainian citizenships is never told yes, and EU citizens read "not applicable" in EU countries', () => {
  const { statuses } = evaluate(RULES, TOPIC, { ...OTHER_FACTS, citizenships: ['DE', 'FR'] }, TODAY);
  assert.ok(Object.values(statuses).every(({ status }) => status === 'na' || status === 'unknown' || status === 'origin'));
  assert.deepEqual([statuses.DE.status, statuses.IT.status, statuses.DK.status, statuses.CH.status], ['origin', 'na', 'unknown', 'unknown']);
});

test('a second citizenship does not stop the topic applying to a Ukrainian citizen', () => {
  const single = evaluate(RULES, TOPIC, { ...OTHER_FACTS, citizenships: ['UA'] }, TODAY).statuses;
  const dual = evaluate(RULES, TOPIC, { ...OTHER_FACTS, citizenships: ['UA', 'KZ'] }, TODAY).statuses;
  assert.deepEqual(dual, single);
});
