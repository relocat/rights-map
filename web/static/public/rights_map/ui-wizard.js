// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Wizard card. Step 1 lists the topics; step 2 shows the chosen topic's situation; the profile is a page
// of the same card, opened from the ⋯ menu on either step. The ⋯ menu, the profile page and the
// situation body are separate views, mounted into fixed slots so each keeps its own focus and scroll
// handling.

const STRINGS = Object.freeze({
  step1Label: 'STEP 1 OF 2 · TOPIC',
  step2Label: 'STEP 2 OF 2 · YOUR SITUATION',
  step1Heading: 'What do you want to check?',
  step1Intro: 'Pick a topic. Next, you set your situation and see which countries open up.',
  back: 'All topics',
  soon: 'Soon',
  voteLink: 'Vote for the next topic →',
  badges: Object.freeze({ verified: 'Verified', draft: 'Draft data', pilot: 'Germany pilot' }),
  plannedTopics: Object.freeze([
    { title: 'Student visa', summary: 'Study permits and work rights while studying' },
    { title: 'Family reunification', summary: 'Bringing a spouse or children' },
    { title: 'Job-seeker permits', summary: 'Opportunity Card and similar routes' },
  ]),
});
const VOTE_LINK_REL = 'noopener noreferrer';
const HEADING_ID = 'rm-wizard-title';
/** Focus key of the step-2 Back link; the app restores focus to it by this key. */
const BACK_FOCUS_KEY = 'wizard-back';

function topicBadge(deps, text, modifier) {
  return deps.common.h('span', { cls: `rm-badge-small rm-mono rm-badge-${modifier}`, text });
}

/**
 * One topic button. A locked topic stays a focusable button but is greyed and `aria-disabled`, described by the hidden reason next to
 * the citizenship field; activating it is handled by `onPickTopic` (it moves focus to the field instead of opening the
 * topic). Locked or not, the button has the same layout and badge.
 */
function buildTopicButton(deps, state, topic, callbacks) {
  const { h, focusKey } = deps.common;
  const { citizenship } = deps.parts;
  const isLocked = citizenship.isTopicLocked(deps.engine, state.rules, topic, state.facts);
  const badgeKey = topic.data_badge;
  const lockAttributes = isLocked ? { 'aria-disabled': 'true', 'aria-describedby': citizenship.CITIZENSHIPS_REASON_ELEMENT_ID } : {};
  return h('button', {
    cls: 'rm-topic',
    attrs: { type: 'button', ...lockAttributes, ...focusKey(`topic:${topic.id}`) },
    on: { click: () => callbacks.onPickTopic(topic.id) },
  }, [
    h('span', { cls: 'rm-topic-text' }, [
      h('span', { cls: 'rm-topic-title', text: topic.title }),
      h('span', { cls: 'rm-note', text: topic.summary }),
    ]),
    STRINGS.badges[badgeKey] ? topicBadge(deps, STRINGS.badges[badgeKey], badgeKey) : null,
  ]);
}

function buildPlannedTopic(deps, planned) {
  const { h } = deps.common;
  return h('button', { cls: 'rm-topic rm-topic-planned', attrs: { type: 'button', disabled: true } }, [
    h('span', { cls: 'rm-topic-text' }, [
      h('span', { cls: 'rm-topic-title', text: planned.title }),
      h('span', { cls: 'rm-note', text: planned.summary }),
    ]),
    topicBadge(deps, STRINGS.soon, 'soon'),
  ]);
}

/** Link to the ideas-board post that collects topic requests; opens in a new tab and never hands the board this page's address. */
function buildVoteLink(deps) {
  return deps.common.h('a', {
    cls: 'rm-vote-link',
    text: STRINGS.voteLink,
    attrs: { href: deps.nextTopicUrl, target: '_blank', rel: VOTE_LINK_REL },
  });
}

/** The heading with the ⋯ button beside it; the menu opens right under the pair. */
function buildTitleRow(deps, headingText, menuParts) {
  const { h } = deps.common;
  return h('div', { cls: 'rm-title-row' }, [
    h('h2', { cls: 'rm-wizard-title', text: headingText, attrs: { id: HEADING_ID, tabindex: '-1' } }),
    menuParts.button,
    menuParts.menu,
  ]);
}

function buildStep1(deps, state, callbacks, menuParts) {
  const { h } = deps.common;
  const topics = deps.engine.supportedTopics(state.rules);
  return [
    buildTitleRow(deps, STRINGS.step1Heading, menuParts),
    h('p', { cls: 'rm-intro', text: STRINGS.step1Intro }),
    deps.parts.citizenship.buildTopicListField(deps, state, callbacks),
    h('div', { cls: 'rm-topics' }, [
      ...topics.map((topic) => buildTopicButton(deps, state, topic, callbacks)),
      ...STRINGS.plannedTopics.map((planned) => buildPlannedTopic(deps, planned)),
    ]),
    deps.nextTopicUrl ? buildVoteLink(deps) : null,
  ];
}

/**
 * Step 2: the ⋯ button shares the Back link's line, because a topic title can fill the card's whole width
 * and a button beside it would push it onto a second line; the heading then keeps its single line.
 */
function buildStep2Header(deps, state, callbacks, menuParts) {
  const { h, backLink } = deps.common;
  const topic = deps.engine.findTopic(state.rules, state.topicId);
  return [
    h('div', { cls: 'rm-back-row' }, [
      backLink({ text: STRINGS.back, key: BACK_FOCUS_KEY, onClick: callbacks.onBack }),
      menuParts.button,
      menuParts.menu,
    ]),
    h('h2', { cls: 'rm-wizard-title', text: topic.title, attrs: { id: HEADING_ID, tabindex: '-1' } }),
    h('p', { cls: 'rm-intro', text: topic.summary }),
  ];
}

/**
 * Creates the wizard card.
 * @param {HTMLElement} rootElement the <section> to fill
 * @param {object} callbacks onPickTopic, onBack, onSetFact, onUnsetFact, onOpenProfile, onCloseProfile and the
 *   header callbacks (see ui-wizard-header.js)
 * @param {{common: object, engine: object, parts: object}} deps `parts` holds the create… functions
 *   of the header, profile, summary-tips, situation and shared-answers views plus the shared factControls
 * @returns {{render: function(object): void, focusCitizenshipEditor: function(): void}}
 */
export function createWizard(rootElement, callbacks, deps) {
  const { h, rebuild } = deps.common;
  rootElement.setAttribute('aria-labelledby', HEADING_ID);
  const stepLabel = h('p', { cls: 'rm-step-label rm-mono' });
  const head = h('div', { cls: 'rm-wizard-head' });
  // On a desktop the result card beside this one already shows these tips, so the CSS keeps them to the phone.
  const summaryTips = h('div', { cls: 'rm-summary-tips-slot rm-phone-only' });
  const situation = h('div', { cls: 'rm-situation' });
  const sharedAnswers = h('div', { cls: 'rm-shared' });
  const profile = h('div', { cls: 'rm-profile' });
  // The step content sits in one wrapper so the page switch has ONE element to hide. The situation and shared
  // slots decide for themselves whether they have anything to show; the page switch must never touch them,
  // or it un-hides what a view hid (the card of the last topic showed on the topic list).
  const stepBody = h('div', { cls: 'rm-step-body' }, [stepLabel, head, summaryTips, situation, sharedAnswers]);
  rootElement.append(stepBody, profile);
  let renderedStep = null;
  let renderedSheetView = null;
  let wasProfileOpen = false;
  const header = deps.parts.createWizardHeader(callbacks, deps);
  const profileView = deps.parts.createProfile(profile, callbacks, deps);
  const views = [
    header,
    deps.parts.createSummaryTips(summaryTips, callbacks, deps),
    deps.parts.createSituation(situation, callbacks, deps),
    deps.parts.createSharedAnswers(sharedAnswers, callbacks, deps),
    profileView,
  ];

  /**
   * Scrolls the card back to its top when the visitor reaches a different step or sheet view. On a phone the
   * answers are hidden while the result shows, and a hidden element ignores scrollTop, so the offset from an
   * earlier visit would survive; by the time this runs the sheet class is already applied, so the card is
   * visible exactly when its view is the answers.
   */
  function resetScrollWhenShown(state) {
    if (renderedStep === state.step && renderedSheetView === state.sheetView) return;
    rootElement.scrollTop = 0;
  }

  /** Shows the profile page or the step content, never both; the other slots stay mounted but hidden. */
  function showPage(state) {
    const isProfilePage = Boolean(state.profileOpen);
    stepBody.hidden = isProfilePage;
    profile.hidden = !isProfilePage;
    rootElement.setAttribute('aria-labelledby', isProfilePage ? profileView.headingId : HEADING_ID);
  }

  /** Moves focus to the profile heading when the page opens and back to the ⋯ button when it closes. */
  function moveFocusOnProfileChange(state) {
    const isProfilePage = Boolean(state.profileOpen);
    if (isProfilePage === wasProfileOpen) return;
    wasProfileOpen = isProfilePage;
    if (isProfilePage) deps.common.focusHeadingFromTop(rootElement, profile.querySelector('h2'));
    else header.button.focus();
  }

  return {
    /** Moves focus into the citizenship editor on the topic list (a locked topic was activated, or the guard left one). */
    focusCitizenshipEditor() {
      deps.parts.citizenship.focusCitizenshipEditor(deps.common, rootElement);
    },
    /** @param {object} state app state */
    render(state) {
      const isTopicStep = state.step === deps.common.STEP_TOPIC;
      const menuParts = { button: header.button, menu: header.menu };
      stepLabel.textContent = isTopicStep ? STRINGS.step1Label : STRINGS.step2Label;
      rebuild(head, () => (isTopicStep ? buildStep1(deps, state, callbacks, menuParts) : buildStep2Header(deps, state, callbacks, menuParts)));
      for (const view of views) view.render(state);
      showPage(state);
      // The control the user just pressed is gone after a step change; move focus to the new heading. Not while the ⋯ menu is
      // open: the visitor is working in it (a guard exit after Load answers), and focus stays there.
      if (renderedStep !== null && renderedStep !== state.step && !state.menuOpen) deps.common.focusHeadingFromTop(rootElement, head.querySelector('h2'));
      moveFocusOnProfileChange(state);
      resetScrollWhenShown(state);
      renderedStep = state.step;
      renderedSheetView = state.sheetView;
    },
  };
}
