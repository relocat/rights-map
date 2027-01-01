// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The "Your result" card: one right-hand container that places the existing result views (header with
// the place select, selected place, summary, requirements, current citizenship, tips) into fixed slots, so the visitor sees what
// an answer changes without scrolling the answers card. It composes views; it owns no result logic.

const STATUS_OK = 'ok';
const STATUS_UNKNOWN = 'unknown';
/** Statuses that are a firm answer against the visitor. */
const CLOSED_STATUSES = Object.freeze(['restricted', 'blocked']);
const SUMMARY_ARIA_LIVE = 'polite';
const STRINGS = Object.freeze({
  none: 'No country open to you yet',
  one: '1 country open to you',
  many: (count) => `${count} countries open to you`,
});

/**
 * Whether a count of open countries says anything. With no country closed and more countries unknown than open, "1 country
 * open" or "No country open" would read as a firm answer about the unknown ones, which the data does not give.
 * @param {string[]} statuses the status of every evaluated country
 * @returns {boolean}
 */
function isOpenCountInformative(statuses) {
  const total = (wanted) => statuses.filter((status) => status === wanted).length;
  return statuses.some((status) => CLOSED_STATUSES.includes(status)) || total(STATUS_UNKNOWN) <= total(STATUS_OK);
}

/**
 * Counts the countries the map colours as open for the current answers.
 * @param {{missing: string[], statuses: object}|null} result the engine's evaluation
 * @returns {number|null} null when the count is not meaningful (no result, missing facts, no statuses,
 *   or see `isOpenCountInformative`)
 */
export function openCountryCount(result) {
  if (result === null || result === undefined) return null;
  if (result.missing.length > 0) return null;
  const statuses = Object.values(result.statuses).map(({ status }) => status);
  if (statuses.length === 0 || !isOpenCountInformative(statuses)) return null;
  return statuses.filter((status) => status === STATUS_OK).length;
}

/**
 * The summary sentence for an open-country count.
 * @param {number} count countries open to the visitor
 * @returns {string}
 */
export function summaryText(count) {
  if (count === 0) return STRINGS.none;
  if (count === 1) return STRINGS.one;
  return STRINGS.many(count);
}

/** Creates the empty slot elements in their on-screen order. */
function createSlots(h) {
  return {
    header: h('div', { cls: 'rm-result-header' }),
    country: h('div', { cls: 'rm-country-place' }),
    authority: h('div', { cls: 'rm-authority-card' }),
    summary: h('p', { cls: 'rm-result-summary', attrs: { 'aria-live': SUMMARY_ARIA_LIVE } }),
    summaryTips: h('div', { cls: 'rm-summary-tips-slot' }),
    requirements: h('div', { cls: 'rm-requirements-slot' }),
    nextStep: h('div', { cls: 'rm-next-step-slot' }),
    origin: h('div', { cls: 'rm-origin-slot' }),
    tips: h('div', { cls: 'rm-tips-slot' }),
  };
}

/** Shows the summary only for country topics whose evaluation yields a count. */
function renderSummary(summaryElement, state, deps) {
  const topic = state.topicId === null ? null : deps.engine.findTopic(state.rules, state.topicId);
  const count = topic === null || deps.engine.isAuthorityTopic(topic) ? null : openCountryCount(state.result);
  summaryElement.hidden = count === null;
  const text = count === null ? '' : summaryText(count);
  // Rewriting identical text replaces the node inside the live region, which can re-announce it.
  if (summaryElement.textContent !== text) summaryElement.textContent = text;
}

/**
 * Creates the result card view.
 * @param {HTMLElement} rootElement the card's aside; filled once, hidden at step 1
 * @param {object} callbacks passed through to the composed views
 * @param {{common: object, engine: object, parts: object}} deps `parts` holds the view factories:
 *   createResultHeader, createSummaryTips, createRequirements, createNextStep, createOrigin, createTips, createDetail,
 *   createAuthorityCard
 * @returns {{render: function(object): void}}
 */
export function createResult(rootElement, callbacks, deps) {
  const { h } = deps.common;
  const { parts } = deps;
  const slots = createSlots(h);
  const placeDeps = { ...deps, scrollHost: rootElement, inResultCard: true };
  const place = h('div', { cls: 'rm-result-place' }, [slots.country, slots.authority]);
  rootElement.append(slots.header, place, slots.summary, slots.summaryTips, slots.requirements, slots.nextStep, slots.origin, slots.tips);
  const views = [
    parts.createResultHeader(slots.header, callbacks, deps),
    parts.createDetail(slots.country, callbacks, placeDeps),
    parts.createAuthorityCard(slots.authority, callbacks, placeDeps),
    parts.createSummaryTips(slots.summaryTips, callbacks, deps),
    parts.createRequirements(slots.requirements, callbacks, deps),
    parts.createNextStep(slots.nextStep, callbacks, deps),
    parts.createOrigin(slots.origin, callbacks, deps),
    parts.createTips(slots.tips, callbacks, deps),
  ];
  return {
    /**
     * Renders every composed view. The place block shows only while a country or district card is
     * open; on the topic step the card shows only for such a place (a country clicked before a topic).
     * @param {object} state app state
     */
    render(state) {
      // A place view focuses its heading while it renders, which fails inside a hidden ancestor; show
      // the containers first and settle their visibility afterwards (same task, so nothing flickers).
      place.hidden = false;
      rootElement.hidden = false;
      views.forEach((view) => view.render(state));
      renderSummary(slots.summary, state, deps);
      place.hidden = slots.country.hidden && slots.authority.hidden;
      // The card is never hidden: on the topic step it holds just the header, whose select is the
      // keyboard and screen reader path to every country before a topic is chosen.
      rootElement.hidden = false;
    },
  };
}
