// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// "Your profile" page of the answers card, opened from the ⋯ menu: an editor listing every profile fact a
// supported topic uses, with "Used by: …". Profile facts are set once and shared by every topic.

const STRINGS = Object.freeze({
  heading: 'Your profile',
  note: 'Set once. Every topic uses the parts it needs.',
  back: 'Back',
});
const HEADING_ID = 'rm-profile-title';
const BACK_FOCUS_KEY = 'profile-back';
const MONTH_TYPE = 'month';

/**
 * Profile facts shown in the editor: top-level (no parent) and used by a supported topic.
 * @param {{engine: object, common: object}} deps
 * @param {object} rules parsed rules
 * @returns {Array<{fact: object, topics: object[]}>} editable profile facts with the topics using them
 */
export function editableProfileFacts(deps, rules) {
  const topics = deps.engine.supportedTopics(rules);
  const usedBy = (fact) => topics.filter((topic) => deps.engine.topicFactIds(rules, topic).has(fact.id));
  return rules.facts
    .filter((fact) => fact.scope === deps.common.PROFILE_SCOPE && fact.type !== MONTH_TYPE && !fact.parent)
    .map((fact) => ({ fact, topics: usedBy(fact) }))
    .filter(({ topics: users }) => users.length > 0);
}

function buildEditor(deps, entries, state, callbacks) {
  const { h } = deps.common;
  return h('div', { cls: 'rm-profile-editor' }, entries.map(({ fact, topics }) =>
    deps.factControls.buildField(fact, {
      rules: state.rules,
      facts: state.facts,
      usedBy: topics.map((topic) => topic.title),
      showProfileTag: false,
      onSet: callbacks.onSetFact,
      onUnset: callbacks.onUnsetFact,
    })));
}

/**
 * Creates the profile page. It renders nothing while `state.profileOpen` is false.
 * @param {HTMLElement} rootElement container to fill
 * @param {{onSetFact: function, onUnsetFact: function, onCloseProfile: function}} callbacks
 * @param {{common: object, engine: object, factControls: object}} deps
 * @returns {{render: function(object): void, headingId: string}} `headingId` is the id of the page's heading,
 *   which names the card while the page is shown
 */
export function createProfile(rootElement, callbacks, deps) {
  const { h, rebuild, backLink } = deps.common;
  return {
    /** @param {object} state app state */
    render(state) {
      rebuild(rootElement, () => (state.profileOpen ? [
        backLink({ text: STRINGS.back, key: BACK_FOCUS_KEY, onClick: callbacks.onCloseProfile }),
        h('h2', { cls: 'rm-wizard-title', text: STRINGS.heading, attrs: { id: HEADING_ID, tabindex: '-1' } }),
        h('p', { cls: 'rm-note', text: STRINGS.note }),
        buildEditor(deps, editableProfileFacts(deps, state.rules), state, callbacks),
      ] : []));
    },
    headingId: HEADING_ID,
  };
}
