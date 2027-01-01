// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Wizard step 2 body: the facts the chosen topic declares in `uses`, grouped
// by role (About you / Your documents / What you can change), lever badges
// from the what-if deltas. Facts a topic does not
// declare are never shown here.

const STRINGS = Object.freeze({
  groups: Object.freeze({
    about: { heading: 'About you', note: '' },
    documents: {
      heading: 'Your documents',
      note: 'Many people cannot renew a passport or get papers certified at home. Tell us so the advice fits.',
    },
    lever: { heading: 'What you can change', note: 'Badges show how many more countries open if you get there.' },
  }),
  // Count only, on ONE line: the unanswered questions already read "Not answered" where they are, so they need no
  // names here, and a longer sentence would not fit a 320 px card on one line.
  needAnswers: (count) => `Answer ${count} more ${count === 1 ? 'question' : 'questions'}`,
  allSet: 'All set — see the result',
});
const GROUP_ROLES = Object.freeze(['about', 'documents', 'lever']);

function buildGroup(deps, role, fields) {
  const { h } = deps.common;
  const { heading, note } = STRINGS.groups[role];
  return h('section', { cls: 'rm-group' }, [
    h('h3', { cls: 'rm-section-heading', text: heading }),
    note ? h('p', { cls: 'rm-note', text: note }) : null,
    ...fields,
  ]);
}

/**
 * The line above the answers on a topic that has required questions: how many are still missing or, once none
 * is, a short "all set" line. It is always there for such a topic and is one line high in both states (see
 * rights_map.css), so answering the last question moves nothing.
 * @param {number} missingCount how many required questions are unanswered
 */
function buildPrompt(deps, missingCount) {
  const isDone = missingCount === 0;
  return deps.common.h('p', {
    cls: isDone ? 'rm-prompt-done' : 'rm-prompt', text: isDone ? STRINGS.allSet : STRINGS.needAnswers(missingCount), attrs: { role: 'status' },
  });
}

/** The topic's fields of one role, in rules order; a fact that lives on the topic list is not asked here. */
function buildFields(deps, state, topic, role, callbacks) {
  const fieldContext = {
    rules: state.rules,
    facts: state.facts,
    gains: state.result.levers,
    showProfileTag: true,
    onSet: callbacks.onSetFact,
    onUnset: callbacks.onUnsetFact,
  };
  return topic.uses
    .filter((use) => use.role === role)
    .map((use) => deps.engine.factDefinition(state.rules, use.fact))
    .filter((fact) => !deps.parts.citizenship.isTopicListFact(fact))
    .map((fact) => deps.factControls.buildField(fact, fieldContext))
    .filter(Boolean);
}

/**
 * Creates the situation (step 2) body.
 * @param {HTMLElement} rootElement container to fill
 * @param {{onSetFact: function, onUnsetFact: function}} callbacks
 * @param {{common: object, engine: object, factControls: object, parts: {citizenship: object}}} deps `parts.citizenship`
 *   names the fact that is asked on the topic list instead
 * @returns {{render: function(object): void}}
 */
export function createSituation(rootElement, callbacks, deps) {
  const { rebuild } = deps.common;
  return {
    /** @param {object} state app state; no-op output when no topic is chosen */
    render(state) {
      rootElement.hidden = state.topicId === null;
      // Cleared, not just hidden: a stale copy of the last topic's controls would share focus keys with the topic list's.
      if (rootElement.hidden) { rebuild(rootElement, () => []); return; }
      const topic = deps.engine.findTopic(state.rules, state.topicId);
      const missingCount = state.result.missing.length;
      const hasRequiredFacts = topic.uses.some((use) => deps.engine.factDefinition(state.rules, use.fact)?.required === true);
      rebuild(rootElement, () => [
        hasRequiredFacts ? buildPrompt(deps, missingCount) : null,
        ...GROUP_ROLES
          .map((role) => [role, buildFields(deps, state, topic, role, callbacks)])
          .filter(([, fields]) => fields.length > 0)
          .map(([role, fields]) => buildGroup(deps, role, fields)),
      ]);
    },
  };
}
