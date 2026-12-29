// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The phone summary pill. On a phone the answers card and the result card share one bottom sheet. The
// pill under the top bar keeps the topic and a short status visible at all times; its action switches
// the sheet between the result ("Edit" opens the answers) and the answers ("Done" returns to the result),
// so a change made on the answers is visible without switching. Desktop CSS hides the pill.

/** The two views of the phone sheet, by name. */
export const SHEET_VIEW = Object.freeze({ answers: 'answers', result: 'result' });
/** Element ids of the two cards the pill switches between. */
export const PANEL_IDS = Object.freeze({ [SHEET_VIEW.answers]: 'rm-answers-panel', [SHEET_VIEW.result]: 'rm-result-panel' });
const STATUS_UNMET = 'unmet';
const STRINGS = Object.freeze({
  edit: 'Edit',
  done: 'Done',
  applyNow: 'Apply now',
  // An unmet requirement next to "Apply now" (e.g. an expired passport, which some authorities accept
  // and others do not) is shown as something to check, not hidden and not as a blocker.
  applyNowWithChecks: (count) => `Apply now · ${count} to check`,
  notMet: (count) => `${count} not met`,
  open: (count) => `${count} open`,
});
const SEPARATOR = ' · ';
const BADGE_WARNING_CLASS = 'rm-sheet-badge-warning';

/** True while a country or district card is open. */
function isPlaceOpen(state) {
  return state.selectedIso2 !== null || state.selectedAgs !== null;
}

/**
 * Which view the sheet opens on for a freshly chosen topic: the answers while the visitor has stored no
 * answer for any of the topic's facts, otherwise the result. Start values and operator defaults are not
 * answers (they never come from the visitor), so a topic whose required facts all start filled still
 * opens on its questions the first time.
 * @param {Record<string, *>} storedFacts the visitor's stored answers
 * @param {Iterable<string>} topicFactIds ids of the facts the topic reads
 * @param {Record<string, *>} [defaults] the topic's operator defaults
 * @param {string[]} [askedElsewhere] ids of facts the visitor sets on the topic list; they never count as a topic answer
 * @returns {string} a `SHEET_VIEW` value
 */
export function initialSheetView(storedFacts, topicFactIds, defaults = {}, askedElsewhere = []) {
  const hasAnswer = (factId) => {
    // A fact set on the topic list is a standing parameter, not an answer to this topic's questions.
    if (askedElsewhere.includes(factId)) return false;
    const value = storedFacts[factId];
    if (value === undefined || (Array.isArray(value) && value.length === 0)) return false;
    return JSON.stringify(value) !== JSON.stringify(defaults[factId]);
  };
  return [...topicFactIds].some(hasAnswer) ? SHEET_VIEW.result : SHEET_VIEW.answers;
}

/**
 * Whether the phone sheet shows the result card instead of the answers card. On the topic step there
 * is no pill: the result card (holding only the open place) replaces the wizard while a place is open.
 * @param {object} state app state
 * @returns {boolean}
 */
export function isResultSheetShown(state) {
  if (state.topicId === null) return isPlaceOpen(state);
  return state.sheetView === SHEET_VIEW.result;
}

/** Badge for an authority topic: "Apply now" (with a warning when requirements are unmet), else the unmet count. */
function authorityBadge(state, deps, topic) {
  // The same field the requirements checklist reads to mark a row "Not met".
  const unmetCount = (state.result?.requirements ?? []).filter((requirement) => requirement.state === STATUS_UNMET).length;
  // The same estimate the Result card shows, which does not need a district to be picked.
  const { estimateFor } = deps.modules['ui-wizard-requirements'];
  if (estimateFor(deps, state, topic).canApplyNow) {
    return unmetCount === 0
      ? { text: STRINGS.applyNow, isWarning: false }
      : { text: STRINGS.applyNowWithChecks(unmetCount), isWarning: true };
  }
  return unmetCount === 0 ? null : { text: STRINGS.notMet(unmetCount), isWarning: true };
}

/**
 * Status badge for the pill.
 * @param {object} state app state
 * @param {{engine: object, modules: object}} deps `modules['ui-result'].openCountryCount` supplies the country count;
 *   `modules['ui-wizard-requirements'].estimateFor` supplies the authority estimate
 * @returns {{text: string, isWarning: boolean}|null} null on the topic step or when there is nothing worth flagging
 */
export function resultBadge(state, deps) {
  if (state.topicId === null) return null;
  const topic = deps.engine.findTopic(state.rules, state.topicId);
  if (deps.engine.isAuthorityTopic(topic)) return authorityBadge(state, deps, topic);
  const count = deps.modules['ui-result'].openCountryCount(state.result);
  return count === null ? null : { text: STRINGS.open(count), isWarning: false };
}

/**
 * Short status text for the pill.
 * @param {object} state app state
 * @param {{engine: object, modules: object}} deps see `resultBadge`
 * @returns {string|null}
 */
export function badgeText(state, deps) {
  return resultBadge(state, deps)?.text ?? null;
}

/**
 * Creates the summary pill. The button is built once and only its text changes, so keyboard focus
 * stays on it while it toggles between Edit and Done.
 * @param {HTMLElement} rootElement container; hidden on the topic step
 * @param {{onShowAnswers: function(): void, onShowResult: function(): void}} callbacks
 * @param {{common: object, engine: object, modules: object}} deps
 * @returns {{render: function(object): void}}
 */
export function createSheetPill(rootElement, callbacks, deps) {
  const { h, text } = deps.common;
  const topicElement = h('span', { cls: 'rm-sheet-pill-topic' });
  const statusElement = h('span', { cls: 'rm-sheet-badge' });
  const actionElement = h('span', { cls: 'rm-sheet-pill-action' });
  const statusSeparator = text(SEPARATOR);
  // Kept in the accessible name but hidden visually: the action sits at the right edge, so a "·"
  // before it would dangle, or wrap alone onto a second line on a narrow screen.
  const actionSeparator = h('span', { cls: 'rm-visually-hidden' }, [text(SEPARATOR)]);
  let isShowingResult = false;
  const button = h('button', {
    cls: 'rm-sheet-pill',
    attrs: { type: 'button' },
    on: { click: () => (isShowingResult ? callbacks.onShowAnswers() : callbacks.onShowResult()) },
  }, [topicElement, statusSeparator, statusElement, actionSeparator, actionElement]);
  rootElement.append(button);
  return {
    /**
     * Updates topic, status and the Edit/Done action.
     * @param {object} state app state
     */
    render(state) {
      rootElement.hidden = state.topicId === null;
      if (state.topicId === null) return;
      isShowingResult = state.sheetView === SHEET_VIEW.result;
      topicElement.textContent = deps.engine.findTopic(state.rules, state.topicId).title;
      const badge = resultBadge(state, deps);
      statusElement.hidden = badge === null;
      // A hidden node still contributes its text to textContent, so the separator is emptied with it.
      statusSeparator.textContent = badge === null ? '' : SEPARATOR;
      statusElement.textContent = badge?.text ?? '';
      statusElement.classList.toggle(BADGE_WARNING_CLASS, badge?.isWarning === true);
      actionElement.textContent = isShowingResult ? STRINGS.edit : STRINGS.done;
      // The button swaps the sheet to the other card; aria-controls names that card for screen readers.
      button.setAttribute('aria-controls', PANEL_IDS[isShowingResult ? SHEET_VIEW.answers : SHEET_VIEW.result]);
    },
  };
}
