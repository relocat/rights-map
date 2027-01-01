// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Site links on the map page. The map fills the whole window, so the site footer is not shown below it:
// the page template renders it visible, and this module hides it and opens it from an arrow button in the
// bottom-right corner. The footer is not moved: it stays the page's footer landmark, and the CSS floats it
// over the map as a panel (the page never grows). It closes with the button, Escape or a click outside.
// Placement beside the zoom buttons is decided by the CSS alone.

const STRINGS = Object.freeze({ buttonLabel: 'Site links' });
const ESCAPE_KEY = 'Escape';
/** Id the page template gives the footer panel. */
const PANEL_ID = 'rm-site-links';
/** An upward chevron; the CSS turns it round while the panel is open. */
const CHEVRON_PATH = 'M6 15l6-6 6 6';

function buildIcon(common) {
  return common.s('svg', {
    cls: 'rm-site-links-icon',
    attrs: { viewBox: common.ICON_VIEW_BOX, width: common.ICON_SIZE, height: common.ICON_SIZE, 'aria-hidden': 'true', focusable: 'false' },
  }, [common.s('path', { cls: 'rm-icon-stroke', attrs: { d: CHEVRON_PATH } })]);
}

/**
 * Adds the "Site links" button next to the footer panel and, as its last step, hides the panel. The footer is
 * rendered visible so the legal links stay reachable when this module never runs; hiding it last means a
 * failure above leaves the links shown.
 * Does nothing when the page carries no footer panel (the static demo page has none).
 * @param {object} common ui-common helpers (`h`, `s`, `ICON_VIEW_BOX`, `ICON_SIZE`)
 * @param {Document} documentRoot the page document
 * @returns {?{button: HTMLElement, panel: HTMLElement}} null when there is no panel to open
 */
export function createSiteLinks(common, documentRoot) {
  const panel = documentRoot.getElementById(PANEL_ID);
  if (panel === null) return null;
  let isOpen = false;
  const button = common.h('button', {
    cls: 'rm-map-button rm-site-links-button',
    attrs: { type: 'button', 'aria-label': STRINGS.buttonLabel, title: STRINGS.buttonLabel, 'aria-expanded': 'false', 'aria-controls': PANEL_ID },
  }, [buildIcon(common)]);

  const apply = () => {
    button.setAttribute('aria-expanded', String(isOpen));
    panel.hidden = !isOpen;
  };
  const close = () => {
    if (!isOpen) return;
    isOpen = false;
    apply();
  };
  const closeAndRefocus = () => {
    close();
    button.focus();
  };

  // Capture phase and preventDefault, like the other panels: the page's own Escape handler then
  // leaves an open country card alone.
  documentRoot.addEventListener('keydown', (event) => {
    if (event.key !== ESCAPE_KEY || !isOpen) return;
    event.preventDefault();
    closeAndRefocus();
  }, true);
  documentRoot.addEventListener('click', (event) => {
    if (!isOpen || panel.contains(event.target) || button.contains(event.target)) return;
    close();
  });
  button.addEventListener('click', () => { isOpen = !isOpen; apply(); });

  // The footer stays in its own place in the page (a page footer landmark, outside <main>); the button goes
  // right before it, so Tab from the button reaches the first link.
  panel.before(button);
  panel.hidden = true;
  return { button, panel };
}
