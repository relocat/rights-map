// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The answer switch for two-option facts (yes/no facts and two-option enums such as the passport).
// An unanswered switch reads as "off" (or "Not answered" for facts marked start_unanswered); the answer is
// stored only when the visitor toggles it.
//
// The row never changes shape: the state text sits in a fixed-width column on one line and, on a lever, the
// "+N now" badge has a reserved slot under it inside the row's own 44px height (see rights_map.css), so toggling
// a switch can neither re-wrap its label, nor move its neighbours, nor spill the badge into the next row.

// Duplicated on purpose: sibling modules cannot import each other without losing the ?v= cache buster.
// The value is the bool facts' "on" option code.
const BOOL_ON_CODE = 'yes';
// The gain affixes are duplicated in ui-fact-slider.js for the same reason.
const GAIN_PREFIX = '+';
const GAIN_SUFFIX = ' now';
const LABEL_ID_PREFIX = 'rm-switch-label-';
const STATE_ID_PREFIX = 'rm-switch-state-';
const GAIN_ID_PREFIX = 'rm-switch-gain-';
const GAIN_SLOT_CLASS = 'rm-gain-slot rm-mono rm-switch-gain-slot';
const READOUT_CLASS = 'rm-switch-readout';
const SWITCH_ROLE = 'switch';
const ARIA_TRUE = 'true';
const ARIA_FALSE = 'false';
const UNANSWERED_CLASS = 'rm-switch-unanswered';
const STRINGS = Object.freeze({ notAnswered: 'Not answered' });

/**
 * The option code that means "on" for a two-option fact.
 * @param {{type: string, switch_on?: string}} fact fact definition from rules.facts
 * @returns {string} `yes` for bool facts, the rules' `switch_on` code for two-option enums
 */
export function switchOnCode(fact) {
  return fact.switch_on ?? BOOL_ON_CODE;
}

/** The fact's option code that is not the "on" one. */
function offCodeOf(fact, onCode) {
  return fact.options.map(([code]) => code).find((code) => code !== onCode);
}

function optionLabel(fact, code) {
  return fact.options.find(([optionCode]) => optionCode === code)[1];
}

/** The button is the full touch target; the slim track and thumb inside it are the visible switch.
 *  its name comes from the visible label; aria-checked gives on/off and aria-describedby adds the state
 *  text ("Not answered", "Expired") and the gain badge, so "off" is never the whole announcement. */
function buildSwitchButton(deps, fact, { isOn, describedBy }, onToggle) {
  const { h, focusKey } = deps.common;
  return h('button', {
    cls: 'rm-switch',
    attrs: {
      type: 'button', role: SWITCH_ROLE, 'aria-checked': isOn ? ARIA_TRUE : ARIA_FALSE,
      'aria-labelledby': `${LABEL_ID_PREFIX}${fact.id}`, 'aria-describedby': describedBy, ...focusKey(`fact:${fact.id}`),
    },
    on: { click: onToggle },
  }, [h('span', { cls: 'rm-switch-track', attrs: { 'aria-hidden': ARIA_TRUE } }, [h('span', { cls: 'rm-switch-thumb' })])]);
}

/** The label row: the fact's label plus the optional shared-answer icon. */
function buildLabel(deps, fact) {
  const { h } = deps.common;
  return h('div', { cls: 'rm-fact-legend' }, [
    h('span', { cls: 'rm-switch-label', attrs: { id: `${LABEL_ID_PREFIX}${fact.id}` }, text: fact.label }),
    deps.parts?.icon ?? null,
  ]);
}

/**
 * Builds one two-option fact as a labelled switch.
 * @param {object} fact fact definition from rules.facts (exactly two options)
 * @param {{facts: object, gains?: object, onSet: function(string, string): void}} context
 * @param {{common: object, parts?: {icon?: Node, usedBy?: Node, companion?: Node, message?: Node}}} deps
 *   `parts` carries the optional nodes the fact controls add around the switch (shared icon, used-by
 *   line, the companion month entry on the line under the row, its message line)
 * @returns {HTMLElement} `div.rm-fact.rm-switch-field`
 */
export function createFactSwitch(fact, context, deps) {
  const { h } = deps.common;
  const onCode = switchOnCode(fact);
  const offCode = offCodeOf(fact, onCode);
  const isOn = context.facts[fact.id] === onCode;
  // A fact marked start_unanswered has no implicit "off": until touched it reads "Not answered".
  const isUnanswered = fact.start_unanswered === true && context.facts[fact.id] === undefined;
  // The badge marks the option a click would choose, whichever side gains (levers today all gain on "on").
  const targetCode = isOn ? offCode : onCode;
  const gain = context.gains?.[fact.id]?.[targetCode];
  const stateText = isUnanswered ? STRINGS.notAnswered : optionLabel(fact, isOn ? onCode : offCode);
  // Only a lever in a card that shows gains can carry a badge, and then its slot is always there (empty or not):
  // reserving it by lever status, never by whether a badge shows right now, is what keeps the row from changing.
  const canCarryBadge = context.gains !== undefined && fact.lever === true;
  const hasGain = canCarryBadge && gain > 0;
  const describedBy = `${STATE_ID_PREFIX}${fact.id}${hasGain ? ` ${GAIN_ID_PREFIX}${fact.id}` : ''}`;
  const button = buildSwitchButton(deps, fact, { isOn, describedBy }, () => context.onSet(fact.id, targetCode));
  const gainBadge = hasGain ? h('span', {
    cls: 'rm-gain rm-mono', attrs: { id: `${GAIN_ID_PREFIX}${fact.id}` }, text: `${GAIN_PREFIX}${gain}${GAIN_SUFFIX}`,
  }) : null;
  return h('div', { cls: `rm-fact rm-switch-field${isUnanswered ? ` ${UNANSWERED_CLASS}` : ''}` }, [
    buildLabel(deps, fact),
    deps.parts?.usedBy ?? null,
    // Label on the left, then the state text, then the switch flush at the right edge, so all switches share one column.
    h('div', { cls: 'rm-options rm-switch-row' }, [
      h('span', { cls: READOUT_CLASS }, [
        h('span', { cls: 'rm-switch-state', attrs: { id: `${STATE_ID_PREFIX}${fact.id}` }, text: stateText }),
        canCarryBadge ? h('span', { cls: GAIN_SLOT_CLASS }, [gainBadge]) : null,
      ]),
      button,
    ]),
    deps.parts?.companion ?? null,
    deps.parts?.message ?? null,
  ]);
}
