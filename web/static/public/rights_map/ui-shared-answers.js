// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Fold at the bottom of the answers card: shared (profile) answers the visitor gave that the chosen
// topic does not use, each with the topics that do. Derived from the rules' `uses`; no per-fact text.

const STRINGS = Object.freeze({
  summaryOne: (count) => `${count} shared answer doesn't affect this topic`,
  summaryMany: (count) => `${count} shared answers don't affect this topic`,
  matters: (topicTitles) => `This answer matters for ${topicTitles}.`,
  footer: 'Shared answers apply to every topic.',
});
const TOPIC_SEPARATOR = ', ';
const SINGULAR_COUNT = 1;

/** @returns {boolean} true when the visitor has given an answer (a list answer must be non-empty) */
function isAnswered(value) {
  return value !== undefined && !(Array.isArray(value) && value.length === 0);
}

/**
 * Answered shared facts the topic does not use, with the topics that do use them.
 * @param {{engine: object, parts: {editableProfileFacts: function, citizenship: object}}} deps
 * @param {object} rules parsed rules
 * @param {object} topic the chosen topic
 * @param {object} facts the visitor's answers by fact id
 * @returns {Array<{fact: object, topics: object[]}>} in rules order
 */
export function unusedAnsweredFacts(deps, rules, topic, facts) {
  const usedHere = deps.engine.topicFactIds(rules, topic);
  return deps.parts.editableProfileFacts(deps, rules)
    // The citizenships are asked on the topic list, so they are never "an answer this topic ignores".
    .filter(({ fact }) => !usedHere.has(fact.id) && !deps.parts.citizenship.isTopicListFact(fact) && isAnswered(facts[fact.id]));
}

function buildRow(deps, entry, facts) {
  const { h } = deps.common;
  const titles = entry.topics.map((topic) => topic.title).join(TOPIC_SEPARATOR);
  return h('li', { cls: 'rm-shared-row' }, [
    h('p', { cls: 'rm-shared-answer' }, [
      h('span', { cls: 'rm-shared-label', text: entry.fact.label }),
      h('span', { cls: 'rm-shared-value', text: deps.common.answerLabel(entry.fact, facts[entry.fact.id]) }),
    ]),
    h('p', { cls: 'rm-note', text: STRINGS.matters(titles) }),
  ]);
}

/**
 * Creates the shared-answers fold.
 * @param {HTMLElement} rootElement container to fill
 * @param {object} callbacks unused; kept for the uniform view signature
 * @param {{common: object, engine: object, parts: {editableProfileFacts: function}}} deps
 * @returns {{render: function(object): void}}
 */
export function createSharedAnswers(rootElement, callbacks, deps) {
  const { h, rebuild } = deps.common;
  return {
    /** @param {object} state app state; hidden on step 1 and when nothing is unused */
    render(state) {
      const isSituationStep = state.step === deps.common.STEP_SITUATION && state.topicId !== null;
      const entries = isSituationStep
        ? unusedAnsweredFacts(deps, state.rules, deps.engine.findTopic(state.rules, state.topicId), state.facts)
        : [];
      rootElement.hidden = entries.length === 0;
      if (rootElement.hidden) { rebuild(rootElement, () => []); return; }
      const summary = entries.length === SINGULAR_COUNT ? STRINGS.summaryOne : STRINGS.summaryMany;
      rebuild(rootElement, () => [h('details', { cls: 'rm-shared-answers' }, [
        h('summary', { cls: 'rm-shared-summary', text: summary(entries.length) }),
        h('ul', { cls: 'rm-shared-list' }, entries.map((entry) => buildRow(deps, entry, state.facts))),
        h('p', { cls: 'rm-note', text: STRINGS.footer }),
      ])]);
    },
  };
}
