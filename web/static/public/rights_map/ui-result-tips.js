// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The tips list of the chosen topic (for example the military-service note for naturalisation). A view
// of its own so the result card can place it; it was the tail of the wizard's situation body. A tip marked
// `beside_summary` leaves that list: it stands by the open-country summary and, on a phone, in the answers card.

const STRINGS = Object.freeze({
  toVerify: 'to verify',
});
const TO_VERIFY_TIP_STATUSES = Object.freeze(['draft', 'todo']);

function buildTips(deps, tips) {
  const { h } = deps.common;
  if (tips.length === 0) return null;
  return h('ul', { cls: 'rm-tips' }, tips.map((tip) => h('li', { cls: 'rm-tip' }, [
    h('span', { cls: 'rm-tag rm-tag-tip rm-mono', text: tip.tag }),
    TO_VERIFY_TIP_STATUSES.includes(tip.status)
      ? h('span', { cls: 'rm-tag rm-tag-soft rm-mono', text: STRINGS.toVerify })
      : null,
    h('span', { text: tip.text }),
  ])));
}

/** Fills `rootElement` with the chosen topic's tips that `isShown` accepts. */
function createTipList(rootElement, deps, isShown) {
  const { rebuild } = deps.common;
  return {
    /** @param {object} state app state; hides the view at step 1 and when no tip applies */
    render(state) {
      const tips = state.topicId === null ? [] : state.result.tips.filter(isShown);
      rootElement.hidden = tips.length === 0;
      rebuild(rootElement, () => [buildTips(deps, tips)]);
    },
  };
}

/** @returns {boolean} true for a tip that stands by the summary instead of in the tips list */
function isBesideSummary(tip) {
  return tip.beside_summary === true;
}

/**
 * Creates the tips view.
 * @param {HTMLElement} rootElement container to fill
 * @param {object} callbacks unused; kept for the shared view signature
 * @param {{common: object}} deps shared helpers
 * @returns {{render: function(object): void}}
 */
export function createTips(rootElement, callbacks, deps) {
  return createTipList(rootElement, deps, (tip) => !isBesideSummary(tip));
}

/**
 * Creates the view of the tips that stand beside the summary (result card) and in the answers card (phone).
 * @param {HTMLElement} rootElement container to fill
 * @param {object} callbacks unused; kept for the shared view signature
 * @param {{common: object}} deps shared helpers
 * @returns {{render: function(object): void}}
 */
export function createSummaryTips(rootElement, callbacks, deps) {
  return createTipList(rootElement, deps, isBesideSummary);
}
