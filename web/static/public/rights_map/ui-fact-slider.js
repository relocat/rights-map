// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The milestone slider for ordered answers (German level, education). A native range input steps through
// the options in order; the option labels sit under the track as stops. A "+N now" badge on the title line,
// left of the current option's name, tells how many more countries the next stop that gains would open. Its
// slot is reserved whenever the slider can ever show a badge, so a badge appearing, vanishing or changing
// digit count moves nothing. An unanswered slider reads as its first option; the answer is stored only when
// the visitor moves it.

// Duplicated on purpose: sibling modules cannot import each other without losing the ?v= cache buster;
// the gain affixes equal those in ui-fact-switch.js.
const GAIN_PREFIX = '+';
const GAIN_SUFFIX = ' now';
const NEXT_STOP_SEPARATOR = ', next: ';
const LABEL_ID_PREFIX = 'rm-slider-label-';
const FIRST_INDEX = 0;
const STOP_INDEX_PROPERTY = '--rm-stop-index';
const STOP_LAST_PROPERTY = '--rm-stop-last';
const GAIN_SLOT_CLASS = 'rm-gain-slot rm-mono rm-slider-gain-slot';

/**
 * The slider position of the stored answer.
 * @param {{options: Array<[string, string]>}} fact an ordered enum fact
 * @param {string|undefined} value the stored option code
 * @returns {number} the option's index, or 0 (the first option) when nothing valid is stored
 */
export function sliderIndexOf(fact, value) {
  const index = fact.options.findIndex(([code]) => code === value);
  return index === -1 ? FIRST_INDEX : index;
}

/** The gain text of one gain figure, or null when it gains nothing. */
function gainText(gain) {
  return gain > 0 ? `${GAIN_PREFIX}${gain}${GAIN_SUFFIX}` : null;
}

/**
 * What assistive technology hears for a slider position: the option name plus the gain of this stop or,
 * when this one gains nothing, of the next stop (the badges sit outside the range input, so without this
 * a keyboard user would never learn that the next step opens more countries).
 */
function valueTextAt(fact, context, index) {
  const gainAt = (position) => gainText(context.gains?.[fact.id]?.[fact.options[position]?.[0]]);
  const label = fact.options[index][1];
  const currentGain = gainAt(index);
  if (currentGain !== null) return `${label}, ${currentGain}`;
  const nextGain = gainAt(index + 1);
  return nextGain === null ? label : `${label}${NEXT_STOP_SEPARATOR}${fact.options[index + 1][1]} ${nextGain}`;
}

/**
 * True when the slider can ever carry a "+N now" badge: a lever in a card that shows gains. The badge slot is
 * reserved on those sliders whether or not a badge shows right now, because another answer can make one appear.
 */
function canCarryBadge(fact, context) {
  return fact.lever === true && context.gains !== undefined;
}

/**
 * The gain the title-line badge shows for a slider position: that of the nearest stop above it that opens more
 * countries (the next step worth taking).
 * @param {{id: string, options: Array<[string, string]>}} fact an ordered enum fact
 * @param {{gains?: object}} context
 * @param {number} index the slider position
 * @returns {number|null} the gain, or null when no stop above the position gains
 */
export function nextGainAbove(fact, context, index) {
  for (let position = index + 1; position < fact.options.length; position += 1) {
    const gain = context.gains?.[fact.id]?.[fact.options[position][0]];
    if (gain > 0) return gain;
  }
  return null;
}

/** Puts the badge for `gain` into its slot, or empties the slot; the slot keeps its size either way. */
function renderBadge(deps, slot, gain) {
  const text = gainText(gain);
  slot.replaceChildren(...(text === null ? [] : [deps.common.h('span', { cls: 'rm-gain', text })]));
}

/** One stop: its option label, placed along the track by its index (positions live in CSS). */
function buildStop(deps, fact, context, [code, label], index) {
  const stop = deps.common.h('li', { cls: 'rm-slider-stop' }, [
    deps.common.h('span', { cls: 'rm-slider-stop-label', text: label }),
  ]);
  stop.style.setProperty(STOP_INDEX_PROPERTY, index);
  stop.style.setProperty(STOP_LAST_PROPERTY, fact.options.length - 1);
  return stop;
}

/**
 * The title line: the fact's label, the shared-answer icon, the current option's name and, on a slider that can
 * carry one, the reserved badge slot (filled for the stored position).
 * @returns {{heading: HTMLElement, valueElement: HTMLElement, badgeSlot: HTMLElement|null}}
 */
function buildTitleLine(deps, fact, context, startIndex) {
  const { h } = deps.common;
  const valueElement = h('span', { cls: 'rm-slider-value', text: fact.options[startIndex][1] });
  const badgeSlot = canCarryBadge(fact, context) ? h('span', { cls: GAIN_SLOT_CLASS }) : null;
  if (badgeSlot !== null) renderBadge(deps, badgeSlot, nextGainAbove(fact, context, startIndex));
  const heading = h('div', { cls: 'rm-fact-legend rm-slider-heading' }, [
    h('span', { cls: 'rm-slider-label', attrs: { id: `${LABEL_ID_PREFIX}${fact.id}` }, text: fact.label }),
    deps.parts?.icon ?? null,
    badgeSlot,
    valueElement,
  ]);
  return { heading, valueElement, badgeSlot };
}

/**
 * The range input. A live `input` only refreshes the visible name and badge, because storing re-renders the
 * card and would drop a drag in progress; `change` (key press or release) stores the answer.
 */
function buildRange(deps, fact, context, titleLine) {
  const { h, focusKey } = deps.common;
  const startIndex = sliderIndexOf(fact, context.facts[fact.id]);
  const range = h('input', {
    cls: 'rm-slider',
    attrs: {
      type: 'range', min: FIRST_INDEX, max: fact.options.length - 1, step: 1,
      value: String(startIndex), 'aria-valuetext': valueTextAt(fact, context, startIndex),
      'aria-labelledby': `${LABEL_ID_PREFIX}${fact.id}`, ...focusKey(`fact:${fact.id}`),
    },
  });
  range.addEventListener('input', () => {
    const index = Number(range.value);
    range.setAttribute('aria-valuetext', valueTextAt(fact, context, index));
    titleLine.valueElement.textContent = fact.options[index][1];
    if (titleLine.badgeSlot !== null) renderBadge(deps, titleLine.badgeSlot, nextGainAbove(fact, context, index));
  });
  range.addEventListener('change', () => context.onSet(fact.id, fact.options[Number(range.value)][0]));
  return range;
}

/**
 * Builds one ordered fact as a labelled milestone slider.
 * @param {object} fact ordered enum fact definition from rules.facts
 * @param {{facts: object, gains?: object, onSet: function(string, string): void}} context
 * @param {{common: object, parts?: {icon?: Node, usedBy?: Node}}} deps `parts` carries the optional shared
 *   icon and used-by line the fact controls add around the slider
 * @returns {HTMLElement} `div.rm-fact.rm-slider-field`
 */
export function createFactSlider(fact, context, deps) {
  const { h } = deps.common;
  const titleLine = buildTitleLine(deps, fact, context, sliderIndexOf(fact, context.facts[fact.id]));
  return h('div', { cls: 'rm-fact rm-slider-field' }, [
    titleLine.heading,
    deps.parts?.usedBy ?? null,
    h('div', { cls: 'rm-slider-body' }, [
      buildRange(deps, fact, context, titleLine),
      h('ol', { cls: 'rm-slider-stops' }, fact.options.map((option, index) => buildStop(deps, fact, context, option, index))),
    ]),
  ]);
}
