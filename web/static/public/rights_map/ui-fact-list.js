// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The control for a list fact (the visitor's citizenships): a native select that adds one more, and below it one chip
// per chosen option, each with a remove button. A native select is used on purpose: it brings type-ahead,
// a full-screen picker on phones and screen-reader support without any custom widget code.

const STRINGS = Object.freeze({
  addPlaceholder: 'Add a citizenship',
  removePrefix: 'Remove ',
  limitReached: 'You can list up to ',
  limitSuffix: ' citizenships. Remove one to add another.',
  removeSymbol: '×',
  selectedLabel: 'Selected citizenships',
  noneChosen: 'Not set',
});

/** The chosen codes of a list fact; anything that is not an array counts as nothing chosen. */
function chosenCodes(fact, context) {
  const value = context.facts[fact.id];
  return Array.isArray(value) ? value : [];
}

/** Display name of an option code; the code itself when the option is unknown. */
function optionLabel(fact, code) {
  return fact.options.find(([optionCode]) => optionCode === code)?.[1] ?? code;
}

/** Focus key of the remove button of one chip; shared by the chip builder and the focus moves. */
function removeFocusKey(fact, code) {
  return `fact:${fact.id}:remove:${code}`;
}

/**
 * Stores the list after a change. An empty list unsets the fact, because an empty list is "unanswered".
 * `focusKey` names where keyboard focus should land: the control is rebuilt by the change, so the
 * element that had focus (a removed chip, or the select replaced by the limit note) is gone.
 * @param {object} fact the list fact definition
 * @param {string[]} codes the new list
 * @param {{onSet: function, onUnset: function}} context
 * @param {{requestFocus: function, clearFocusRequest: function}} common focus helpers
 * @param {string} focusKey where focus should land after the rebuild
 */
function commitList(fact, codes, context, common, focusKey) {
  common.requestFocus(focusKey);
  try {
    if (codes.length === 0) context.onUnset(fact.id);
    else context.onSet(fact.id, codes);
  } finally {
    // A request nobody honoured must not outlive its change, even when the change throws.
    common.clearFocusRequest();
  }
}

/** Where focus goes after removing `code`: the next chip's remove button, else the previous one's, else the select. */
function focusKeyAfterRemoval(fact, chosen, code) {
  const index = chosen.indexOf(code);
  const neighbour = chosen[index + 1] ?? chosen[index - 1];
  return neighbour === undefined ? `fact:${fact.id}` : removeFocusKey(fact, neighbour);
}

function buildChip(common, fact, code, chosen, context) {
  const { h, focusKey } = common;
  const label = optionLabel(fact, code);
  return h('li', { cls: 'rm-list-chip' }, [
    h('span', { text: label }),
    h('button', {
      cls: 'rm-list-chip-remove',
      attrs: { type: 'button', 'aria-label': `${STRINGS.removePrefix}${label}`, ...focusKey(removeFocusKey(fact, code)) },
      on: {
        click: () => commitList(
          fact, chosen.filter((other) => other !== code), context, common, focusKeyAfterRemoval(fact, chosen, code),
        ),
      },
    }, [h('span', { text: STRINGS.removeSymbol, attrs: { 'aria-hidden': 'true' } })]),
  ]);
}

function buildAddSelect(common, fact, chosen, context) {
  const { h, focusKey } = common;
  const remaining = fact.options.filter(([code]) => !chosen.includes(code));
  const select = h('select', {
    cls: 'rm-list-select',
    attrs: { 'aria-label': fact.label, ...focusKey(`fact:${fact.id}`) },
  }, [
    h('option', { text: STRINGS.addPlaceholder, attrs: { value: '' } }),
    ...remaining.map(([code, label]) => h('option', { text: label, attrs: { value: code } })),
  ]);
  select.addEventListener('change', () => {
    const code = select.value;
    // Re-checked here, not only by what the select offers: a stale or scripted event must not add a duplicate or exceed the limit.
    if (code === '' || chosen.includes(code) || chosen.length >= fact.max_items) return;
    const isNowFull = chosen.length + 1 >= fact.max_items;
    // The select is replaced by the limit note when full, so focus moves to the chip just added.
    commitList(fact, [...chosen, code], context, common, isNowFull ? removeFocusKey(fact, code) : `fact:${fact.id}`);
  });
  return select;
}

/**
 * The line shown while nothing is chosen: a muted "Not set" hidden from assistive tech (the select already says what to do), or,
 * when the caller has a note to give, that note (also hidden: the caller gives assistive tech its own text).
 * @param {object} common helpers from ui-common.js
 * @param {string|undefined} emptyNote the caller's note, if any
 * @returns {HTMLElement}
 */
function buildEmptyLine(common, emptyNote) {
  const { h } = common;
  return h('p', { cls: 'rm-list-chips rm-list-chips-empty', text: emptyNote ?? STRINGS.noneChosen, attrs: { 'aria-hidden': 'true' } });
}

/**
 * Creates the list-fact control builder.
 * @param {object} common helpers from ui-common.js
 * @returns {{buildListEntry: function(object, object): HTMLElement}}
 */
export function createListControl(common) {
  const { h } = common;
  return {
    /**
     * Builds the add select (or the limit note) and the chips below it for one list fact (the caller supplies the fieldset and legend).
     * @param {object} fact list fact definition with `options` and `max_items`
     * @param {{facts: object, onSet: function(string, string[]): void, onUnset: function(string): void,
     *   emptyNote?: string}} context `emptyNote` replaces the plain "Not set" line while nothing is chosen
     * @returns {HTMLElement} the control
     */
    buildListEntry(fact, context) {
      const chosen = chosenCodes(fact, context);
      const isFull = chosen.length >= fact.max_items;
      return h('div', { cls: 'rm-list-entry' }, [
        // The select (or, when full, the limit note) comes first, so it never moves when a chip is added, and the DOM
        // order is the reading and tab order the eye sees.
        isFull
          ? h('p', { cls: 'rm-note rm-list-limit', attrs: { role: 'status' }, text: `${STRINGS.limitReached}${fact.max_items}${STRINGS.limitSuffix}` })
          : buildAddSelect(common, fact, chosen, context),
        // The chip line is always there (a muted "Not set" while nothing is chosen, hidden from assistive tech: the select already says what to do), so the
        // first chip fills a line that was already reserved and moves nothing below it.
        chosen.length > 0
          ? h('ul', { cls: 'rm-list-chips', attrs: { 'aria-label': STRINGS.selectedLabel } },
            chosen.map((code) => buildChip(common, fact, code, chosen, context)))
          : buildEmptyLine(common, context.emptyNote),
      ]);
    },
  };
}
