// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The citizenships list fact: the one-time migration of the old single nationality, and list validation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  STORAGE_KEY, CITIZENSHIPS_MAX, createFactStore, parseExport, migrateFactSet, FactSetImportError,
} from '../../../web/static/public/rights_map/factset-store.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const RULES = JSON.parse(readFileSync(join(HERE, '..', '..', '..', 'web', 'static', 'public', 'rights_map', 'data', 'rules.v1.json'), 'utf8'));

const CITIZENSHIPS = 'citizenships';
const OLD_SCHEMA = 1;
const CURRENT_SCHEMA = 2;
const INVALID_ANSWERS = Object.freeze([['ZZ'], ['UA', 'BY', 'RU', 'KZ', 'GE'], ['UA', 'UA'], [], 'UA', null, [1], { 0: 'UA' }]);

/** In-memory Storage double. */
function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
}

const storedAt = (version, facts) => JSON.stringify({ fact_schema: version, facts });
const loadFacts = (text) => createFactStore(memoryStorage({ [STORAGE_KEY]: text }), RULES).facts();

test('the citizenships list limit in the rules file equals CITIZENSHIPS_MAX', () => {
  assert.equal(RULES.facts.find((fact) => fact.id === CITIZENSHIPS).max_items, CITIZENSHIPS_MAX);
  assert.equal(RULES.fact_schema, CURRENT_SCHEMA);
});

test('migration: an old single nationality becomes a one-entry citizenship list', () => {
  assert.deepEqual(loadFacts(storedAt(OLD_SCHEMA, { nat: 'UA', passport: 'valid' })), { [CITIZENSHIPS]: ['UA'], passport: 'valid' });
  assert.deepEqual(loadFacts(storedAt(OLD_SCHEMA, { nat: 'BY' })), { [CITIZENSHIPS]: ['BY'] });
});

test('migration: the OTHER nationality is dropped, not guessed', () => {
  assert.deepEqual(loadFacts(storedAt(OLD_SCHEMA, { nat: 'OTHER', passport: 'valid' })), { passport: 'valid' });
});

test('migration: a nationality the map does not name is dropped, and a non-string is ignored', () => {
  assert.deepEqual(loadFacts(storedAt(OLD_SCHEMA, { nat: 'XX' })), {});
  assert.deepEqual(loadFacts(storedAt(OLD_SCHEMA, { nat: ['UA'] })), {});
});

test('migration: an already migrated factset is untouched, and a stale nat in it is dropped', () => {
  assert.deepEqual(loadFacts(storedAt(CURRENT_SCHEMA, { [CITIZENSHIPS]: ['UA', 'KZ'] })), { [CITIZENSHIPS]: ['UA', 'KZ'] });
  assert.deepEqual(loadFacts(storedAt(CURRENT_SCHEMA, { nat: 'UA' })), {});
});

test('migration: an imported old export converts the same way', () => {
  assert.deepEqual(parseExport(storedAt(OLD_SCHEMA, { nat: 'UA' }), RULES), { [CITIZENSHIPS]: ['UA'] });
});

test('migration: a prototype key as the target fact id never lands on the result', () => {
  const rules = structuredClone(RULES);
  rules.migrations = [{ from: OLD_SCHEMA, to: CURRENT_SCHEMA, from_fact: 'nat', to_fact: '__proto__', map: { UA: ['UA'] } }];
  const migrated = migrateFactSet({ fact_schema: OLD_SCHEMA, facts: { nat: 'UA' } }, rules);
  assert.deepEqual(migrated, {});
  assert.equal(Object.getPrototypeOf(migrated), Object.prototype);
});

test('validation: a list fact accepts known, distinct codes up to the limit', () => {
  const store = createFactStore(memoryStorage(), RULES);
  const answer = ['UA', 'BY', 'RU', 'DE'];
  assert.equal(answer.length, CITIZENSHIPS_MAX);
  store.set(CITIZENSHIPS, answer);
  assert.deepEqual(store.facts()[CITIZENSHIPS], answer);
});

test('validation: a list fact rejects an unknown code, too many, a duplicate, an empty list and a non-array', () => {
  for (const answer of INVALID_ANSWERS) {
    const store = createFactStore(memoryStorage(), RULES);
    assert.throws(() => store.set(CITIZENSHIPS, answer), TypeError, JSON.stringify(answer));
    assert.throws(() => parseExport(storedAt(CURRENT_SCHEMA, { [CITIZENSHIPS]: answer }), RULES), FactSetImportError, JSON.stringify(answer));
  }
});

test('validation: a stored invalid list is dropped on load', () => {
  for (const answer of INVALID_ANSWERS) {
    assert.deepEqual(loadFacts(storedAt(CURRENT_SCHEMA, { [CITIZENSHIPS]: answer })), {}, JSON.stringify(answer));
  }
});

test('the store copies list answers, so a caller cannot mutate it through them', () => {
  const store = createFactStore(memoryStorage(), RULES);
  const answer = ['UA'];
  store.set(CITIZENSHIPS, answer);
  answer.push('BY');
  store.facts()[CITIZENSHIPS].push('RU');
  assert.deepEqual(store.facts()[CITIZENSHIPS], ['UA']);
});
