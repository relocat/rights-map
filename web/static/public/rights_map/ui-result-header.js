// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Header of the "Your result" card: the Country / District select (the keyboard and screen reader
// path to every place, formerly a separate floating "Find a country" card), the × that closes an open
// place (choosing the select's placeholder clears it too) and, for a selected country, a one-line verdict.
// The select keeps its id so every existing check and label finds it.

const STRINGS = Object.freeze({
  countryLabel: 'Country',
  districtLabel: 'District',
  closeCountryLabel: 'Close country detail',
  closeDistrictLabel: 'Close authority detail',
});
const CLOSE_SYMBOL = '×';
const COUNTRY_CLOSE_FOCUS_KEY = 'detail-close';
const DISTRICT_CLOSE_FOCUS_KEY = 'authority-close';
const ROW_CLASS = 'rm-result-header-row';
const FINDER_CLASS = 'rm-result-finder';
/** Marks the district select: its option texts are long, so the CSS sizes the header, not the select. */
const FINDER_DISTRICTS_CLASS = 'rm-finder-districts';
const VERDICT_CLASS = 'rm-verdict';

/**
 * What the verdict line says for the current selection.
 * @param {{engine: object, modules: object}} deps `modules['ui-detail']` supplies `describeSelection`
 * @param {object} state app state
 * @returns {?string} the status label of the selected country, or null when there is no verdict to give
 */
export function verdictText(deps, state) {
  if (state.selectedIso2 === null || state.topicId === null || state.result === null) return null;
  if (deps.engine.isAuthorityTopic(deps.engine.findTopic(state.rules, state.topicId))) return null;
  const description = deps.modules['ui-detail'].describeSelection(deps, state);
  return description.status === undefined ? null : description.label;
}

/** Rewrites the option list only when it changed, so an open dropdown and its focus survive re-renders. */
function fillSelect(select, deps, finderOptions, listed) {
  const { h } = deps.common;
  const key = [finderOptions.placeholder, ...finderOptions.options.map((option) => `${option.value}\n${option.text}`)].join('\n');
  if (listed.key === key) return;
  listed.key = key;
  select.replaceChildren(
    h('option', { text: finderOptions.placeholder, attrs: { value: '' } }),
    ...finderOptions.options.map((option) => h('option', { text: option.text, attrs: { value: option.value } })),
  );
}

/**
 * Creates the result card header.
 * @param {HTMLElement} rootElement slot to fill (the top of the result card)
 * @param {{onSelectCountry: function(string): void, onFindDistrict: function(string): void, onClose: function(): void}} callbacks
 * @param {{common: object, engine: object, modules: object}} deps `modules` holds ui-finder
 *   (`buildFinderOptions`, `FINDER_SELECT_ID`) and ui-detail (`describeSelection`), which siblings cannot import
 * @returns {{render: function(object): void}}
 */
export function createResultHeader(rootElement, callbacks, deps) {
  const { h } = deps.common;
  const { buildFinderOptions, FINDER_SELECT_ID } = deps.modules['ui-finder'];
  const select = h('select', { attrs: { id: FINDER_SELECT_ID } });
  const labelText = h('span');
  const finder = h('label', { cls: FINDER_CLASS, attrs: { for: FINDER_SELECT_ID } }, [labelText, select]);
  const verdict = h('p', { cls: VERDICT_CLASS, attrs: { hidden: true } });
  const closeButton = h('button', { cls: 'rm-icon-button', text: CLOSE_SYMBOL, attrs: { type: 'button', hidden: true } });
  const listed = { key: null };
  let isDistrictSelect = false;
  select.addEventListener('change', () => {
    // The placeholder means "no place": clearing is the same as the ×.
    if (!select.value) callbacks.onClose();
    else if (isDistrictSelect) callbacks.onFindDistrict(select.value);
    else callbacks.onSelectCountry(select.value);
  });
  closeButton.addEventListener('click', () => callbacks.onClose());
  rootElement.append(h('div', { cls: ROW_CLASS }, [finder, closeButton]), verdict);

  /** Shows the × while a place is open, named for the kind of place. */
  function renderCloseButton(state) {
    const isDistrictOpen = state.selectedAgs !== null;
    closeButton.hidden = state.selectedIso2 === null && !isDistrictOpen;
    closeButton.setAttribute('aria-label', isDistrictOpen ? STRINGS.closeDistrictLabel : STRINGS.closeCountryLabel);
    const focusAttributes = deps.common.focusKey(isDistrictOpen ? DISTRICT_CLOSE_FOCUS_KEY : COUNTRY_CLOSE_FOCUS_KEY);
    for (const [name, value] of Object.entries(focusAttributes)) closeButton.setAttribute(name, value);
  }

  return {
    /** @param {object} state app state */
    render(state) {
      const finderOptions = buildFinderOptions(deps, state);
      isDistrictSelect = finderOptions.isDistricts;
      labelText.textContent = isDistrictSelect ? STRINGS.districtLabel : STRINGS.countryLabel;
      finder.setAttribute('class', isDistrictSelect ? `${FINDER_CLASS} ${FINDER_DISTRICTS_CLASS}` : FINDER_CLASS);
      fillSelect(select, deps, finderOptions, listed);
      select.value = finderOptions.value;
      renderCloseButton(state);
      const text = verdictText(deps, state);
      verdict.hidden = text === null;
      if (verdict.textContent !== (text ?? '')) verdict.textContent = text ?? '';
    },
  };
}
