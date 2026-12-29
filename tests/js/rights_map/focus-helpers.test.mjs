// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The focus-by-key helper skips a candidate that cannot take focus (inside a hidden panel) and tries the next one. Elements are small fakes; no DOM is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'static', 'public', 'rights_map');
const common = await import(pathToFileURL(join(PUBLIC_DIR, 'ui-common.js')).href);

globalThis.document = { activeElement: null };

/** A keyed element; `canFocus` false models one inside a hidden panel (focus() does nothing). */
function keyed(key, canFocus) {
  const element = {
    key,
    getAttribute: (name) => (name === 'data-focus-key' ? key : null),
    focus() { if (canFocus) globalThis.document.activeElement = element; },
  };
  return element;
}
const containerOf = (elements) => ({ querySelectorAll: () => elements });

test('focusByKey skips a copy that cannot take focus and focuses the next one', () => {
  const [hidden, visible] = [keyed('a', false), keyed('a', true)];
  assert.equal(common.focusByKey(containerOf([hidden, visible]), 'a'), true);
  assert.equal(document.activeElement, visible);
});
