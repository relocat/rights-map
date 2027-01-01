// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Pins the fixed-width columns that keep the answer rows from springing: the state-text column must be
// wide enough for the longest state label any switch row or slider can show. The browser driver measures the real
// boxes (every state text must be one line, and the switches must share one x position); this reads the number
// they derive from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'static', 'public', 'rights_map');
const CSS = readFileSync(join(PUBLIC_DIR, 'rights_map.css'), 'utf8');
const RULES = JSON.parse(readFileSync(join(PUBLIC_DIR, 'data', 'rules.v1.json'), 'utf8'));
const UNANSWERED_LABEL = 'Not answered'; // ui-fact-switch.js STRINGS.notAnswered
const SWITCH_OPTION_COUNT = 2;
const PROPORTIONAL_TEXT_TO_CH_RATIO = 0.9;

/** The `ch` count a custom property in rights_map.css is set to. */
const chOf = (property, hasUnit = true) => {
  const match = new RegExp(`${property}:\\s*(\\d+)${hasUnit ? 'ch' : ''};`).exec(CSS);
  assert.ok(match, `${property} is declared${hasUnit ? ' in ch units' : ''}`);
  return Number(match[1]);
};

const isSwitchFact = (fact) => fact.options?.length === SWITCH_OPTION_COUNT && (fact.type === 'bool' || (fact.type === 'enum' && fact.switch_on !== undefined));
const stateLabels = () => RULES.facts.filter(isSwitchFact).flatMap((fact) => fact.options.map(([, label]) => label)).concat(UNANSWERED_LABEL);
const sliderLabels = () => RULES.facts.filter((fact) => fact.ordered === true).flatMap((fact) => fact.options.map(([, label]) => label));

test('the state-text column is at least as wide as the longest switch state or slider option', () => {
  const longest = Math.max(...[...stateLabels(), ...sliderLabels()].map((label) => label.length));
  // Proportional text of this size averages under 0.9 of a `0` glyph (1ch) per character; the browser driver
  // checks the real boxes (one line per state text, one x position per switch) at every sweep size.
  assert.ok(chOf('--rm-state-text-width') >= Math.ceil(longest * PROPORTIONAL_TEXT_TO_CH_RATIO), `${chOf('--rm-state-text-width')}ch must hold ${longest} characters`);
});

test('the badge slot is wide enough for the longest "+N now" text', () => {
  const maxChars = chOf('--rm-gain-max-chars', false);
  assert.ok(maxChars >= '+99 now'.length, `${maxChars} characters must hold "+99 now"`);
});
