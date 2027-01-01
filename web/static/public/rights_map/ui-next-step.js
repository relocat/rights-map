// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// "Next step" box of the result card: the one thing that would change the picture most (the first unmet
// requirement of an authority topic, or the answer that opens the most countries for a country topic),
// with a "Find help" link when the host page supplies a help link. Derived from the engine's
// evaluation only; no per-topic text.

const STRINGS = Object.freeze({
  label: 'Next step',
  findHelp: 'Find help',
  gain: (factLabel, optionLabel, count) => `${factLabel} (${optionLabel}): +${count} countries`,
});
const HEADING_SEPARATOR = ' · ';
const STATE_UNMET = 'unmet';
const BOX_CLASS = 'rm-next-step';
const FIND_HELP_CLASS = 'rm-button rm-button-ink rm-next-step-help';
const SAME_ORIGIN_PATH_PREFIX = '/';
/** Backslash, whitespace and control characters: browsers rewrite or drop them, so `/\\host` can become `//host`. */
const UNSAFE_URL_CHARACTERS = /[\\\s\u0000-\u001f\u007f]/;

/**
 * Whether a configured help URL may be linked: an https URL or a path on this page's own origin.
 * A path is parsed the way the browser will parse it, so no spelling of `//host` gets through.
 * @param {string|undefined} url value read from the page's data attribute
 * @param {{isSafeLink: function(string): boolean}} common the shared helpers (https check)
 * @param {string} pageOrigin origin of the page, e.g. `location.origin`
 * @returns {boolean}
 */
export function isLinkableHelpUrl(url, { isSafeLink }, pageOrigin) {
  if (typeof url !== 'string' || url === '' || UNSAFE_URL_CHARACTERS.test(url)) return false;
  if (!url.startsWith(SAME_ORIGIN_PATH_PREFIX)) return isSafeLink(url);
  try {
    return new URL(url, pageOrigin).origin === pageOrigin;
  } catch {
    return false;
  }
}

/** The lever (fact, option, delta) that opens the most countries; the first one wins a tie. */
function bestLever(levers) {
  let best = null;
  for (const [factId, options] of Object.entries(levers)) {
    for (const [optionCode, delta] of Object.entries(options)) {
      if (best === null || delta > best.delta) best = { factId, optionCode, delta };
    }
  }
  return best;
}

/**
 * What the Next-step box says for the current evaluation.
 * @param {object} state app state (`rules`, `topicId`, `result`)
 * @param {{engine: object, common: {answerLabel: function}}} deps
 * @returns {{title: string, text: string}|null} null when there is nothing to suggest
 */
export function nextStep(state, deps) {
  if (state.topicId === null || state.result === null || state.result === undefined) return null;
  const topic = deps.engine.findTopic(state.rules, state.topicId);
  if (deps.engine.isAuthorityTopic(topic)) {
    const unmet = (state.result.requirements ?? []).find((requirement) => requirement.state === STATE_UNMET);
    return unmet === undefined ? null : { title: unmet.title, text: unmet.note ?? '' };
  }
  const lever = bestLever(state.result.levers ?? {});
  if (lever === null) return null;
  const fact = deps.engine.factDefinition(state.rules, lever.factId);
  return { title: STRINGS.label, text: STRINGS.gain(fact.label, deps.common.answerLabel(fact, lever.optionCode), lever.delta) };
}

function buildBox(deps, step) {
  const { h } = deps.common;
  const heading = step.title === STRINGS.label ? STRINGS.label : `${STRINGS.label}${HEADING_SEPARATOR}${step.title}`;
  return h('section', { cls: BOX_CLASS }, [
    h('h3', { cls: 'rm-next-step-heading', text: heading }),
    step.text === '' ? null : h('p', { cls: 'rm-next-step-text', text: step.text }),
    isLinkableHelpUrl(deps.findHelpUrl, deps.common, globalThis.location?.origin)
      ? h('a', { cls: FIND_HELP_CLASS, text: STRINGS.findHelp, attrs: { href: deps.findHelpUrl } })
      : null,
  ]);
}

/**
 * Creates the Next-step box.
 * @param {HTMLElement} rootElement slot to fill; hidden while there is no next step
 * @param {object} callbacks unused; the box only displays and links
 * @param {{common: object, engine: object, findHelpUrl: string}} deps `findHelpUrl` is '' when the host page supplies no help link
 * @returns {{render: function(object): void}}
 */
export function createNextStep(rootElement, callbacks, deps) {
  const { rebuild } = deps.common;
  return {
    /** @param {object} state app state */
    render(state) {
      const step = nextStep(state, deps);
      rootElement.hidden = step === null;
      rebuild(rootElement, () => (step === null ? [] : [buildBox(deps, step)]));
    },
  };
}
