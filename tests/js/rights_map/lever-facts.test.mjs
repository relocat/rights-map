// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Pins an invariant the answer controls rely on: the "+N now" badge and its reserved slot are gated on a fact's
// own `lever: true`, while the gains are computed per topic from `uses` entries with role "lever" (engine.js). If
// the two ever disagree, a lever would silently lose its badge, so every lever use must name a lever fact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RULES_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'static', 'public', 'rights_map', 'data', 'rules.v1.json');
const LEVER_ROLE = 'lever';

/** The fact ids that a topic uses as a lever but whose definition lacks `lever: true`. */
const leverUsesWithoutFlag = (rules) => {
  const flagged = new Set(rules.facts.filter((fact) => fact.lever === true).map((fact) => fact.id));
  return rules.topics.flatMap((topic) => (topic.uses ?? []).filter((use) => use.role === LEVER_ROLE && !flagged.has(use.fact)).map((use) => `${topic.id}:${use.fact}`));
};

test('every fact a topic uses as a lever is marked lever: true in the rules', () => {
  const rules = JSON.parse(readFileSync(RULES_PATH, 'utf8'));
  assert.deepEqual(leverUsesWithoutFlag(rules), []);
});

test('the check sees a lever use whose fact lost its flag (negative control on a copy, never the real file)', () => {
  const rules = JSON.parse(readFileSync(RULES_PATH, 'utf8'));
  const leverFact = rules.facts.find((fact) => fact.lever === true);
  const broken = structuredClone(rules);
  delete broken.facts.find((fact) => fact.id === leverFact.id).lever;
  const reported = leverUsesWithoutFlag(broken);
  assert.ok(reported.length > 0);
  assert.ok(reported.every((entry) => entry.endsWith(`:${leverFact.id}`)));
});
