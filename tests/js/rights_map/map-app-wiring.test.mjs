// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// map-app.js hands each card the view factories it composes. A missing line there stops the page from starting, and a
// wrong one loses a view, while every test of the views themselves stays green because they build `parts` by hand.
// The two wiring functions are not exported, so their real source is evaluated here over the real sibling modules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PUBLIC_DIR = new URL('../../../web/static/public/rights_map/', import.meta.url);
const readSource = (name) => readFileSync(new URL(name, PUBLIC_DIR), 'utf8');
const appSource = readSource('map-app.js');

/** The source of a top-level function of map-app.js, from its declaration to the closing brace in column one. */
function functionSource(name) {
  const found = appSource.match(new RegExp(`^function ${name}\\([^]*?^\\}`, 'm'));
  assert.ok(found, `map-app.js has no function ${name}`);
  return found[0];
}

const moduleNames = [...appSource.match(/const MODULE_NAMES = Object\.freeze\(\[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)]
  .map((match) => match[1]);
const modules = Object.fromEntries(await Promise.all(
  moduleNames.map(async (name) => [name, await import(new URL(`${name}.js`, PUBLIC_DIR).href)])));
const wiring = new Function(
  `${functionSource('buildWizardDeps')}\n${functionSource('buildResultDeps')}\nreturn { buildWizardDeps, buildResultDeps };`)();
const deps = { modules, common: modules['ui-common'], engine: modules.engine };

/** Each card: the view file that reads `deps.parts` and the wiring that fills it. */
const CARDS = [
  { view: 'ui-wizard.js', build: wiring.buildWizardDeps },
  { view: 'ui-result.js', build: wiring.buildResultDeps },
];

for (const { view, build } of CARDS) {
  test(`${view} is handed the view of the tips beside the summary, not another list`, () => {
    assert.equal(build(deps).parts.createSummaryTips, modules['ui-result-tips'].createSummaryTips);
  });

  test(`${view} is handed every part it reads`, () => {
    const { parts } = build(deps);
    const wanted = [...new Set([...readSource(view).matchAll(/\bparts\.(\w+)/g)].map((match) => match[1]))];
    assert.ok(wanted.length > 0);
    assert.deepEqual(wanted.filter((name) => parts[name] === undefined), []);
  });
}
