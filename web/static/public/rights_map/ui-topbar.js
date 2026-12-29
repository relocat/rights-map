// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Floating top bar: page title and the privacy pill. The site header around
// the page already carries the logo and navigation, so only map-specific
// content lives here. The pill is a button that opens a small panel explaining
// where the answers are kept.

const STRINGS = Object.freeze({
  title: 'Rights map',
  privacyPill: 'Answers stay in your browser',
  notRemembered: "Your answers won't be remembered after you close this page.",
  privacyTitle: 'Your answers stay on this device',
  privacyParagraphs: Object.freeze([
    'The map is worked out right here in your browser. Your answers are never sent to Relocat or to anyone else — no account, no tracking, none of your answers stored on our servers.',
    'They are saved only in this browser on this device, so they are still here next time. You can delete them at any time with “Forget my answers”, or keep a copy with “Export my answers”.',
    'Anyone who uses this browser on this device can see them. On a shared or borrowed device, use a private window.',
  ]),
  // Shown only while the counter switch is on. This is a privacy notice to visitors: tests pin it
  // word for word, so that it cannot drift from what the counter does.
  // {days} is the host page's request-log retention, substituted at render time.
  topicCounterParagraph: "The one exception: opening a topic is counted without any answer. Relocat adds one to a total for that topic and day, and keeps those totals for 400 days. Your answers never go with it, and a total does not show who opened the topic. Like any web request, it reaches us from your internet address. We use the address for up to two hours to stop abuse and never store it with the count. Our web server's request log also records the request, as it does for every page of relocat.org, and deletes it after {days} days.",
  privacyLink: 'How we store them',
});
const DAYS_PLACEHOLDER = '{days}';
const ESCAPE_KEY = 'Escape';
const COOKIES_PATH = '/cookies/';
const PRIVACY_PANEL_ID = 'rm-privacy-panel';
const PRIVACY_TITLE_ID = 'rm-privacy-title';
const PRIVACY_FOCUS_KEY = 'privacy-pill';
const ICON_VIEW_BOX = '0 0 24 24';
const INFO_CIRCLE = Object.freeze({ cx: '12', cy: '12', r: '10' });
const INFO_STROKE_PATH = 'M12 16v-4';
const INFO_DOT_PATH = 'M12 8h.01';

/** Decorative "i in a circle"; the button's text carries the meaning. */
function infoIcon(s) {
  return s('svg', {
    cls: 'rm-icon-stroke rm-pill-icon',
    attrs: { viewBox: ICON_VIEW_BOX, 'aria-hidden': 'true', focusable: 'false' },
  }, [
    s('circle', { attrs: INFO_CIRCLE }),
    s('path', { attrs: { d: INFO_STROKE_PATH } }),
    s('path', { attrs: { d: INFO_DOT_PATH } }),
  ]);
}

/** True for a positive whole number of days; anything else cannot be shown as a retention period. */
function isValidRetentionDays(days) {
  return Number.isSafeInteger(days) && days > 0;
}

/** The counter paragraph with the request-log retention filled in. */
function counterParagraph(requestLogRetentionDays) {
  return STRINGS.topicCounterParagraph.replace(DAYS_PLACEHOLDER, String(requestLogRetentionDays));
}

/**
 * The explanation card; static text only, no data from the visitor's answers. The counter paragraph
 * appears only while the counter is on AND the retention period is known, so the counter never runs
 * without its true notice.
 */
function buildPrivacyPanel(h, isOpen, topicCounter) {
  const [intro, ...rest] = STRINGS.privacyParagraphs;
  const isCounterShown = topicCounter.isEnabled === true && isValidRetentionDays(topicCounter.requestLogRetentionDays);
  const paragraphs = isCounterShown
    ? [intro, counterParagraph(topicCounter.requestLogRetentionDays), ...rest]
    : [intro, ...rest];
  return h('div', {
    cls: 'rm-privacy-panel',
    attrs: { id: PRIVACY_PANEL_ID, role: 'group', 'aria-labelledby': PRIVACY_TITLE_ID, hidden: !isOpen },
  }, [
    h('h2', { cls: 'rm-privacy-title', text: STRINGS.privacyTitle, attrs: { id: PRIVACY_TITLE_ID } }),
    ...paragraphs.map((paragraph) => h('p', { text: paragraph })),
    h('a', { cls: 'rm-privacy-link', text: STRINGS.privacyLink, attrs: { href: COOKIES_PATH } }),
  ]);
}

/**
 * Creates the top bar view.
 * @param {HTMLElement} rootElement the <header> element to fill
 * @param {object} callbacks unused; kept for the shared create…() signature
 * @param {{common: object, topicStatsEnabled: boolean, requestLogRetentionDays: ?number}} deps injected helpers;
 *   the counter paragraph needs both the switch and a positive whole `requestLogRetentionDays`
 * @returns {{render: function(object): void}}
 */
export function createTopbar(rootElement, callbacks, deps) {
  const { h, s, rebuild, focusKey } = deps.common;
  let isOpen = false;
  let current = null;

  /** Reflects `isOpen` on the live pill and panel without rebuilding them. */
  const apply = () => {
    if (current === null) return;
    current.pill.setAttribute('aria-expanded', String(isOpen));
    current.panel.hidden = !isOpen;
  };
  const close = (shouldRefocus) => {
    if (!isOpen) return;
    isOpen = false;
    apply();
    if (shouldRefocus) current?.pill.focus();
  };
  // Document-level so a click or Escape anywhere else closes the panel. Escape is marked handled
  // so the map's own Escape handler does not also close the open country card.
  document.addEventListener('keydown', (event) => {
    if (event.key !== ESCAPE_KEY || !isOpen) return;
    event.preventDefault();
    close(true);
  });
  document.addEventListener('click', (event) => {
    if (!isOpen || current === null || current.wrapper.contains(event.target)) return;
    // Give focus back only when the click did not move it to something else.
    close(document.activeElement === document.body || document.activeElement === null);
  });

  return {
    /** @param {{isPersistent: boolean}} state */
    render(state) {
      rebuild(rootElement, () => {
        const pill = h('button', {
          cls: 'rm-pill rm-pill-privacy',
          attrs: { type: 'button', 'aria-expanded': String(isOpen), 'aria-controls': PRIVACY_PANEL_ID, ...focusKey(PRIVACY_FOCUS_KEY) },
          on: { click: () => { isOpen = !isOpen; apply(); } },
        }, [infoIcon(s), h('span', { text: STRINGS.privacyPill })]);
        const panel = buildPrivacyPanel(h, isOpen, {
          isEnabled: deps.topicStatsEnabled, requestLogRetentionDays: deps.requestLogRetentionDays,
        });
        const wrapper = h('div', { cls: 'rm-privacy' }, [pill, panel]);
        current = { pill, panel, wrapper };
        return [
          h('h1', { cls: 'rm-title', text: STRINGS.title }),
          // The server-rendered "Imprint · Privacy" links (always visible, legal requirement): moved here, never rebuilt.
          deps.legalStrip ?? null,
          h('div', { cls: 'rm-topbar-notes' }, [
            wrapper,
            state.isPersistent ? null : h('span', {
              cls: 'rm-pill rm-pill-warning', text: STRINGS.notRemembered, attrs: { role: 'status' },
            }),
          ]),
        ];
      });
    },
  };
}
