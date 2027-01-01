// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Wizard step 2, topics with an `origin_citizenship` block (naturalisation): one row per citizenship
// the visitor listed, saying what naturalising does to it, as general information from the rules
// file. A citizenship the rules do not describe is labelled "Not researched yet"; it is never guessed.
// Labels describe the rule, never a verdict on the visitor; an entry's own `badge` replaces the
// outcome's generic label where the rule needs more words. Each checked row carries its check date.
// Text only: every string reaches the page through text nodes and https links.

const STRINGS = Object.freeze({
  heading: 'Your current citizenship',
  disclaimer: 'General information, not legal advice. Check the rules of your country before you apply. '
    + 'If you have asylum, refugee status or another protection status, get legal advice before you contact '
    + 'the authorities of your home country.',
  notResearched: 'Not researched yet.',
  notifyLead: 'Duty to notify: ',
  sourcesLead: 'Sources: ',
  lastCheckedLead: 'Last checked: ',
  outcomeLabels: Object.freeze({
    kept: 'Kept',
    kept_with_notice: 'Kept, notice required',
    loss_procedure: 'Can be lost',
    lost_automatically: 'Lost automatically',
    unclear: 'Unclear',
    unverified: 'Not checked yet',
  }),
});
const CITIZENSHIPS_FACT_ID = 'citizenships';
const OUTCOME_NOT_RESEARCHED = 'not_researched';
/** Symbol per outcome; the outcome label is always shown too, so colour and symbol are never the only signal. */
const OUTCOME_SYMBOL = Object.freeze({
  kept: '✓',
  kept_with_notice: '!',
  loss_procedure: '!',
  lost_automatically: '!',
  unclear: '?',
  unverified: '?',
  [OUTCOME_NOT_RESEARCHED]: '•',
});
/** Outcomes that cost the visitor a citizenship; they take the caution colour of an unmet requirement. */
const CAUTION_OUTCOMES = Object.freeze(['loss_procedure', 'lost_automatically']);
/** A `last_verified` value that is a real check date; `unclear` and `unverified` are not shown. */
const CHECK_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SOURCE_SEPARATOR = ' · ';
const EXTERNAL_LINK_REL = 'noopener noreferrer';
const EXTERNAL_LINK_TARGET = '_blank';

/** Source entries of a row's citation list that exist in the rules file; unknown ids are dropped. */
function citedSources(rules, sourceIds) {
  return sourceIds.map((id) => rules.sources[id]).filter(Boolean);
}

/**
 * One row per listed citizenship, in the order the visitor listed them.
 * @param {object} rules the parsed rules file
 * @param {object} topic a topic that may carry `origin_citizenship`
 * @param {string[]|undefined} citizenships the visitor's `citizenships` answer
 * @returns {Array<{code: string, name: string, outcome: string, label: string, text: string,
 *   notify: (string|undefined), checked: (string|undefined), sources: object[]}>} empty when the
 *   topic has no such block
 */
export function originRows(rules, topic, citizenships) {
  const block = topic.origin_citizenship;
  if (block === undefined || !Array.isArray(citizenships)) return [];
  const fact = rules.facts.find((candidate) => candidate.id === CITIZENSHIPS_FACT_ID);
  const names = new Map(fact.options);
  return citizenships.map((code) => {
    const entry = block[code];
    const name = names.get(code) ?? code;
    if (entry === undefined) {
      return {
        code, name, outcome: OUTCOME_NOT_RESEARCHED, label: '', text: STRINGS.notResearched,
        notify: undefined, checked: undefined, sources: [],
      };
    }
    return {
      code, name, outcome: entry.outcome, label: entry.badge ?? STRINGS.outcomeLabels[entry.outcome] ?? '',
      text: entry.text, notify: entry.notify,
      checked: CHECK_DATE_PATTERN.test(entry.last_verified) ? entry.last_verified : undefined,
      sources: citedSources(rules, entry.sources),
    };
  });
}

function buildSources(deps, sources) {
  const { h, text, isSafeLink } = deps.common;
  const links = sources.filter((source) => isSafeLink(source.url)).map((source) => h('a', {
    cls: 'rm-origin-source',
    text: source.label,
    attrs: { href: source.url, target: EXTERNAL_LINK_TARGET, rel: EXTERNAL_LINK_REL },
  }));
  if (links.length === 0) return null;
  const separated = links.flatMap((link, index) => (index === 0 ? [link] : [text(SOURCE_SEPARATOR), link]));
  return h('span', { cls: 'rm-note rm-origin-sources' }, [text(STRINGS.sourcesLead), ...separated]);
}

function buildRow(deps, row) {
  const { h, text } = deps.common;
  const cautionClass = CAUTION_OUTCOMES.includes(row.outcome) ? ' rm-origin-caution' : '';
  return h('li', { cls: `rm-requirement rm-origin-row rm-origin-${row.outcome}${cautionClass}`, attrs: { 'data-origin': row.code } }, [
    h('span', { cls: 'rm-requirement-symbol rm-mono', text: OUTCOME_SYMBOL[row.outcome], attrs: { 'aria-hidden': 'true' } }),
    h('span', { cls: 'rm-requirement-text' }, [
      h('span', { cls: 'rm-requirement-title', text: row.name }),
      row.label ? h('span', { cls: 'rm-requirement-state', text: row.label }) : null,
      h('span', { cls: 'rm-note', text: row.text }),
      row.notify ? h('span', { cls: 'rm-note', text: `${STRINGS.notifyLead}${row.notify}` }) : null,
      buildSources(deps, row.sources),
      row.checked ? h('span', { cls: 'rm-note rm-origin-checked' }, [
        text(STRINGS.lastCheckedLead), h('span', { cls: 'rm-mono', text: row.checked }),
      ]) : null,
    ]),
  ]);
}

/**
 * Creates the "Your current citizenship" view.
 * @param {HTMLElement} rootElement container to fill; hidden when there is nothing to say
 * @param {object} callbacks unused; the view only displays
 * @param {{common: object, engine: object}} deps
 * @returns {{render: function(object): void}}
 */
export function createOrigin(rootElement, callbacks, deps) {
  const { h, rebuild } = deps.common;
  return {
    /** @param {object} state app state */
    render(state) {
      const topic = state.topicId === null ? null : deps.engine.findTopic(state.rules, state.topicId);
      const rows = topic === null ? [] : originRows(state.rules, topic, state.facts?.[CITIZENSHIPS_FACT_ID]);
      rootElement.hidden = rows.length === 0;
      if (rootElement.hidden) return;
      rebuild(rootElement, () => [h('section', { cls: 'rm-group rm-origin' }, [
        h('h3', { cls: 'rm-section-heading', text: STRINGS.heading }),
        h('p', { cls: 'rm-note', text: STRINGS.disclaimer }),
        h('ul', { cls: 'rm-requirements' }, rows.map((row) => buildRow(deps, row))),
      ])]);
    },
  };
}
