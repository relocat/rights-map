// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The answers card's "⋯" button and the menu it opens: "Your profile", then export, load and forget
// answers. The wizard places the button on the title line and the menu right under it. The menu is an
// ordinary disclosure, not a modal: it closes on Escape, on a click outside it, and after an
// action completes, and focus returns to the button.

const STRINGS = Object.freeze({
  profile: 'Your profile',
  menuLabel: 'Your answers menu',
  menuIntro: 'Your answers stay in this browser.',
});
const ESCAPE_KEY = 'Escape';
const MENU_ID = 'rm-answers-menu';
const MENU_BUTTON_FOCUS_KEY = 'answers-menu-button';
const PROFILE_FOCUS_KEY = 'answers-profile';
const ICON_VIEW_BOX = '0 0 24 24';
const ICON_DOT_CENTRE_Y = 12;
const ICON_DOT_RADIUS = 1.75;
const ICON_DOT_CENTRES_X = Object.freeze([5, 12, 19]);

/** Decorative "⋯" icon; the button's accessible name is its aria-label. */
function ellipsisIcon(deps) {
  const { s } = deps.common;
  const dots = ICON_DOT_CENTRES_X.map((centreX) => s('circle', {
    attrs: { cx: centreX, cy: ICON_DOT_CENTRE_Y, r: ICON_DOT_RADIUS },
  }));
  return s('svg', {
    cls: 'rm-icon-fill rm-answers-menu-icon',
    attrs: { viewBox: ICON_VIEW_BOX, 'aria-hidden': 'true', focusable: 'false' },
  }, dots);
}

/**
 * Closes the open menu on Escape and on a click outside it. Capture phase and preventDefault for Escape:
 * the page's Escape handler then leaves an open place card alone. The click uses the composed path, not
 * event.target: pressing Forget re-renders the menu, so by the time this document-level listener runs the
 * pressed button is already detached and `contains` would say "outside".
 * @param {{menu: HTMLElement, button: HTMLElement, callbacks: {onCloseAnswersMenu: function(): void}, isOpen: function(): boolean}} parts
 */
function listenForMenuDismiss({ menu, button, callbacks, isOpen }) {
  document.addEventListener('keydown', (event) => {
    if (event.key !== ESCAPE_KEY || !isOpen()) return;
    event.preventDefault();
    callbacks.onCloseAnswersMenu();
    button.focus();
  }, true);
  document.addEventListener('click', (event) => {
    const path = event.composedPath();
    if (!isOpen() || path.includes(menu) || path.includes(button)) return;
    callbacks.onCloseAnswersMenu();
  });
}

/**
 * Creates the ⋯ button and its floating menu, which holds the answer actions and the notice about the last one.
 * Unlike the other views it takes no container: it returns its own button and menu for the wizard to place on the
 * title line, because the title is rebuilt per step.
 * @param {{onOpenProfile: function, onToggleAnswersMenu: function, onCloseAnswersMenu: function}} callbacks
 *   plus the answer-action callbacks (see ui-wizard-answers.js)
 * @param {{common: object, parts: {createAnswerActions: function, createAnswerNotice: function}}} deps
 * @returns {{render: function(object): void, button: HTMLElement, menu: HTMLElement}}
 */
export function createWizardHeader(callbacks, deps) {
  const { h, focusKey } = deps.common;
  const button = h('button', {
    cls: 'rm-answers-menu-button',
    attrs: {
      type: 'button', 'aria-label': STRINGS.menuLabel, 'aria-expanded': 'false', 'aria-controls': MENU_ID,
      ...focusKey(MENU_BUTTON_FOCUS_KEY),
    },
    on: { click: () => callbacks.onToggleAnswersMenu() },
  }, [ellipsisIcon(deps)]);
  const profileButton = h('button', {
    cls: 'rm-button rm-button-outline rm-answers-profile',
    text: STRINGS.profile,
    attrs: { type: 'button', ...focusKey(PROFILE_FOCUS_KEY) },
    on: { click: () => callbacks.onOpenProfile() },
  });
  const answersBody = h('div', { cls: 'rm-answers-body' });
  // The notice about a Load lives in the floating menu, after the actions: in the card it pushed the whole form down.
  // It is ONE live region (role=status, implicitly polite) that is always in the menu; only its text changes, so
  // assistive technology announces the change reliably (a region inserted together with its text is announced unreliably).
  // Its class belongs to the notice view (createAnswerNotice sets it), so the two modules cannot disagree about it.
  const notice = h('div', { attrs: { role: 'status' } });
  const menu = h('div', { cls: 'rm-answers-menu', attrs: { id: MENU_ID, hidden: true } }, [
    profileButton, h('p', { cls: 'rm-note', text: STRINGS.menuIntro }), answersBody, notice,
  ]);
  const views = [deps.parts.createAnswerActions(answersBody, callbacks, deps), deps.parts.createAnswerNotice(notice, callbacks, deps)];
  let isMenuOpen = false;
  listenForMenuDismiss({ menu, button, callbacks, isOpen: () => isMenuOpen });

  return {
    button,
    menu,
    /** @param {object} state app state; `menuOpen` drives the menu */
    render(state) {
      const isFocusInMenu = menu.contains(document.activeElement);
      isMenuOpen = Boolean(state.menuOpen);
      menu.hidden = !isMenuOpen;
      button.setAttribute('aria-expanded', String(isMenuOpen));
      for (const view of views) view.render(state);
      // The menu closed under the focused control (an action finished, or Escape): keep focus on screen.
      if (!isMenuOpen && isFocusInMenu) button.focus();
    },
  };
}
