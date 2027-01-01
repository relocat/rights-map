// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The visitor's citizenships are a standing parameter of every topic, so they are asked once, on the topic list
// (step 1), with the same chips-and-select editor the profile page uses. A topic that needs them stays locked until
// they are set, so its own answers never ask for them. One fact, one editor: both places read and write the same
// stored answer.

/** Id of the fact the step-1 field edits; the rules file names it, this module is the one place that knows it. */
export const CITIZENSHIPS_FACT_ID = 'citizenships';
/** Focus key the list control gives the add select (`fact:<id>`); a locked topic sends focus to it. */
export const CITIZENSHIPS_SELECT_FOCUS_KEY = `fact:${CITIZENSHIPS_FACT_ID}`;

/** The step-1 empty line while a topic is locked: says what is missing and why topics are grey (visual only, aria-hidden). */
const LOCKED_HINT_TEXT = 'Not set · needed for the greyed topics';
/** What assistive tech hears for a locked topic: no dot, no reference to colour. */
const LOCKED_REASON_TEXT = 'Set a citizenship above to open this topic.';
/**
 * DOM id of that reason; every locked topic button is described by it. The node is `hidden`: a directly referenced hidden node still
 * describes the button, but a screen-reader user reading step 1 linearly never meets a sentence about "this topic" with no topic.
 */
export const CITIZENSHIPS_REASON_ELEMENT_ID = 'rm-citizenship-locked-reason';

/**
 * True for the fact that lives on the topic list instead of inside a topic's answers.
 * @param {{id: string}|undefined} fact fact definition; undefined (an id the rules do not define) is not that fact
 * @returns {boolean}
 */
export function isTopicListFact(fact) {
  return fact?.id === CITIZENSHIPS_FACT_ID;
}

/**
 * Whether the visitor has set at least one citizenship.
 * @param {Object<string, *>} facts the stored answers
 * @returns {boolean} false for nothing, an empty list or a stray non-list value
 */
export function hasCitizenship(facts) {
  const value = facts[CITIZENSHIPS_FACT_ID];
  return Array.isArray(value) && value.length > 0;
}

/**
 * Whether a topic needs the citizenship, read from the rules (its required facts), never from a topic id.
 * @param {{requiredFactIds: function}} engine the rules engine
 * @param {object} rules parsed rules
 * @param {object} topic topic definition
 * @returns {boolean}
 */
export function requiresCitizenship(engine, rules, topic) {
  return engine.requiredFactIds(rules, topic).includes(CITIZENSHIPS_FACT_ID);
}

/**
 * Whether a topic is locked: it needs the citizenship and none is set yet. A locked topic never opens.
 * @param {{requiredFactIds: function}} engine the rules engine
 * @param {object} rules parsed rules
 * @param {object} topic topic definition
 * @param {Object<string, *>} facts the stored answers
 * @returns {boolean}
 */
export function isTopicLocked(engine, rules, topic, facts) {
  return requiresCitizenship(engine, rules, topic) && !hasCitizenship(facts);
}

/**
 * Whether any topic of the rules is locked for these answers.
 * @param {{requiredFactIds: function, supportedTopics: function}} engine the rules engine
 * @param {object} rules parsed rules
 * @param {Object<string, *>} facts the stored answers
 * @returns {boolean}
 */
export function hasLockedTopic(engine, rules, facts) {
  return engine.supportedTopics(rules).some((topic) => isTopicLocked(engine, rules, topic, facts));
}

/**
 * The step-1 field: the citizenships editor, reused as is from the fact controls. While a topic is locked its empty line
 * explains the grey topics to the eye (hidden from assistive tech); a hidden sentence next to it is what locked buttons are described by; the profile page's editor keeps the plain "Not set".
 * @param {{common: object, engine: object, factControls: object}} deps wizard deps
 * @param {object} state app state
 * @param {{onSetFact: function, onUnsetFact: function}} callbacks
 * @returns {HTMLElement|null} null when the rules do not define the fact
 */
export function buildTopicListField(deps, state, callbacks) {
  const fact = deps.engine.factDefinition(state.rules, CITIZENSHIPS_FACT_ID);
  if (!fact) return null;
  const isAnyTopicLocked = hasLockedTopic(deps.engine, state.rules, state.facts);
  const field = deps.factControls.buildField(fact, {
    rules: state.rules,
    facts: state.facts,
    showProfileTag: false,
    onSet: callbacks.onSetFact,
    onUnset: callbacks.onUnsetFact,
    emptyNote: isAnyTopicLocked ? LOCKED_HINT_TEXT : undefined,
  });
  const reason = isAnyTopicLocked
    ? deps.common.h('span', { text: LOCKED_REASON_TEXT, attrs: { id: CITIZENSHIPS_REASON_ELEMENT_ID, hidden: true } })
    : null;
  return deps.common.h('div', { cls: 'rm-citizenship-field' }, [field, reason]);
}

/**
 * Moves focus to the add select of the citizenship editor on the topic list. A locked topic and the guard call this, and
 * both only act while no citizenship is set, when the select (not the entry-limit note) is always there.
 * @param {{focusByKey: function}} common helpers from ui-common.js
 * @param {HTMLElement} container the card that holds the topic list
 * @returns {boolean} true when focus landed
 */
export function focusCitizenshipEditor(common, container) {
  return common.focusByKey(container, CITIZENSHIPS_SELECT_FOCUS_KEY);
}
