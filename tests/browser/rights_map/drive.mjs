// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// README: browser test for the Rights Map page. Run `scripts/test-rights-map-browser.sh` from the
// repository root; it starts tests/browser/rights_map/server.mjs on a free port, runs this driver
// with the pinned Playwright from scripts/test-web-e2e and exits non-zero if any assertion fails.
// Asserts the strict CSP (no console/CSP errors), that no request URL carries a fact value or id,
// and the map, wizard, detail card, finder, keyboard and phone-sheet behaviour.
// Environment: RM_BASE_URL (required, set by the script), RM_SHOTS_DIR (screenshots, default is a
// fresh directory under the OS temp dir), RM_STATIC_SHELL=1 (the static demo page is the shell: the
// groups that need a server switch, endpoint or the site header are skipped and each is logged),
// RM_BLUECARD_SHOTS_ONLY=1 (take only the four bluecard-*.png pictures and run nothing else).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(HERE, '..', '..', '..');
const PLAYWRIGHT_ENTRY = path.join(REPO_ROOT, 'scripts', 'test-web-e2e', 'node_modules', 'playwright', 'index.mjs');
const { chromium } = await import(pathToFileURL(PLAYWRIGHT_ENTRY).href);
const RULES_PATH = path.join(REPO_ROOT, 'web', 'static', 'public', 'rights_map', 'data', 'rules.v1.json');
const WORK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rights-map-browser-'));
/** Countries that gain from a job offer in the Blue Card topic: the 24 added states plus Germany. */
const BLUE_CARD_PARTICIPANTS = 25;
const ANSWERS_FILE = path.join(WORK_DIR, 'answers.json');
const BAD_FILE = path.join(WORK_DIR, 'bad.json');
const BASE = process.env.RM_BASE_URL;
if (!BASE) throw new Error('RM_BASE_URL is required; run scripts/test-rights-map-browser.sh');
const SHOTS = process.env.RM_SHOTS_DIR || path.join(WORK_DIR, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
// 39 covered + context countries of the geo pack, Kosovo included as its own region.
const EXPECTED_COUNTRY_PATHS = 74;
const NOTICE_TIMEOUT_MS = 5000;
const KOSOVO_ZOOM_STEPS = 4;
const WHEEL_ZOOM_DELTA = 600;
const PHONE_WIDTH = 390;
const MESSAGE_MIN_HEIGHT_PX = 24;
const TOUCH_TARGET_PX = 44;
const WCAG_MIN_TARGET_PX = 24; // WCAG 2.5.8 target size (minimum)
const CITIZENSHIP_EMPTY_TEXT = 'Not set'; // the profile page's chip line while no citizenship is chosen
const CITIZENSHIP_LOCKED_REASON_TEXT = 'Set a citizenship above to open this topic.'; // what locked topic buttons are described by (a hidden node)
const CITIZENSHIP_REASON_SELECTOR = '#rm-citizenship-locked-reason[hidden]'; // the node that holds that text
const CITIZENSHIP_HINT_TEXT = 'Not set · needed for the greyed topics'; // the step-1 chip line while no citizenship is chosen (every such state locks a topic)
const ROW_GAP_PX = 8; // --rm-row-gap (= --rm-space-2): the visible gap between neighbouring rows of a group
const LAYOUT_TOLERANCE_PX = 1;
const NARROW_PHONE = { width: 360, height: 740 };
const NAV_LABELS = ['Rights map', 'Why Relocat?'];
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  [' + detail + ']' : ''}`); };
/** True when the static demo page is the shell, so only the groups that need no Relocat server run. */
const IS_STATIC_SHELL = process.env.RM_STATIC_SHELL === '1';
const SKIP_REASON = 'needs server';
/** Names a group and tells whether to skip it; in static-shell mode every skip is printed by name. */
const shouldSkipGroup = (groupName) => {
  if (IS_STATIC_SHELL) console.log(`SKIP ${groupName} (${SKIP_REASON})`);
  return IS_STATIC_SHELL;
};
const requests = [];
const consoleProblems = [];
const MIN_TEXT_CONTRAST = 4.5;
const BRAND_INK_RGB = 'rgb(18, 24, 31)';
// As on a selected option button: an "on" switch is filled with the primary colour, its thumb takes the ink colour.
const ON_SWITCH_TRACK_SELECTOR = '.rm-switch[aria-checked="true"] .rm-switch-track';
const ON_SWITCH_THUMB_SELECTOR = '.rm-switch[aria-checked="true"] .rm-switch-thumb';
const INK_RGB = 'rgb(26, 26, 26)';
const WHITE_RGB = 'rgb(255, 255, 255)';
const BRAND_RGB = 'rgb(242, 184, 32)';
const DARK_CARD_RGB = 'rgb(18, 18, 18)';
const DARK_SEA_RGB = 'rgb(10, 15, 20)';
const LIGHT_SEA_RGB = 'rgb(220, 230, 239)';
const CAVEAT_BG_RGB = 'rgb(255, 244, 229)';
const CAVEAT_INK_RGB = 'rgb(106, 58, 6)';
const TRANSPARENT_RGBA = 'rgba(0, 0, 0, 0)';
const SRGB_CHANNEL_MAX = 255;
/** Red, green and blue (0-255) of a computed colour: `rgb()`/`rgba()`, or `color(srgb r g b / a)` as color-mix() computes to. */
const rgbChannels = (colour) => (colour.startsWith('color(srgb')
  ? colour.match(/[\d.]+/g).slice(0, 3).map((channel) => Math.round(Number(channel) * SRGB_CHANNEL_MAX))
  : colour.match(/\d+/g).slice(0, 3).map(Number));
const relativeLuminance = (rgb) => {
  const [r, g, b] = rgbChannels(rgb).map((c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrastRatio = (first, second) => {
  const [light, dark] = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};
/** Computed style properties of the first match, read in the page. */
const styleOf = (pg, selector, ...properties) => pg.locator(selector).first().evaluate(
  (element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element)[name]])), properties);

/**
 * The driver's "now" for every browser context: inside the 30-day stale window of every `last_verified` date in the data
 * (2026-10-22, 11-16, 11-17), and later than the passport and year values the driver types. With the real clock the data
 * goes stale one day and a second "Last verified N days ago" warning appears. Groups that need their own
 * clock (the staleness group, the naturalisation pages) set it after this and win.
 */
const DRIVER_NOW_MS = Date.UTC(2026, 10, 18, 12);
const MS_PER_DAY = 86400000;
/** How many days after `last_verified` the app calls a rule stale (the staleness group pins both sides of it). */
const STALE_AFTER_DAYS = 30;
const LAST_VERIFIED_DATE_PATTERN = /"last_verified":\s*"(\d{4}-\d{2}-\d{2})"/g;

/**
 * Page-side init script: `new Date()` and `Date.now()` both return `fixedMs`. A Date subclass instead of the Playwright
 * clock, which also fakes timers and animation frames. Passed to `addInitScript`, so it must stay self-contained.
 */
const installFixedDate = (fixedMs) => {
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fixedMs])); }
    static now() { return fixedMs; }
  };
};
/** Pins the clock of every context a browser creates, in this one place. */
const pinContextClock = (launched) => {
  const createContext = launched.newContext.bind(launched);
  launched.newContext = async (options) => {
    const created = await createContext(options);
    await created.addInitScript(installFixedDate, DRIVER_NOW_MS);
    return created;
  };
  return launched;
};
// A data refresh moves `last_verified` dates; the pinned clock must still sit inside every date's fresh window, or the
// run would fail mysteriously (a second "Last verified N days ago" warning). Say so plainly instead.
{
  const verifiedMs = [...fs.readFileSync(RULES_PATH, 'utf8').matchAll(LAST_VERIFIED_DATE_PATTERN)].map((match) => Date.parse(match[1]));
  const newestMs = Math.max(...verifiedMs);
  const oldestMs = Math.min(...verifiedMs);
  // A date AFTER the pinned clock is harmless (the card shows no age for a future date), so only the oldest date is bounded: the
  // 2026-12-17 re-check of the exemption rule and the after_tp block sits after the clock, while rules not re-checked yet keep the
  // 2026-10-22 date. Moving the clock past 2026-11-21 would make those older rules stale; that needs a data refresh, not a clock move.
  check('driver clock: no last_verified date in the rules is more than the stale limit before DRIVER_NOW_MS (a later date is harmless)',
    verifiedMs.length > 0 && DRIVER_NOW_MS - oldestMs <= STALE_AFTER_DAYS * MS_PER_DAY,
    `newest ${new Date(newestMs).toISOString().slice(0, 10)}, oldest ${new Date(oldestMs).toISOString().slice(0, 10)}, now ${new Date(DRIVER_NOW_MS).toISOString().slice(0, 10)}`);
}
const browser = pinContextClock(await chromium.launch());
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on('request', (r) => requests.push(r.url()));
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleProblems.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => consoleProblems.push(`pageerror: ${e.message}`));
// A keepalive topic-open beacon is aborted by the browser when its page closes or navigates away before the
// response is read; the server still receives it (asserted in the "topic stats" group). Only that exact
// endpoint with that exact failure is exempt, so every other failed request still fails the run.
const TOPIC_OPEN_REQUEST_PATH = '/map/topic-open/';
const ABORTED_REQUEST_ERROR = 'net::ERR_ABORTED';
const isAbortedTopicOpenBeacon = (r) => r.method() === 'POST' && new URL(r.url()).pathname === TOPIC_OPEN_REQUEST_PATH
  && r.failure()?.errorText === ABORTED_REQUEST_ERROR;
const reportFailedRequest = (r) => { if (!isAbortedTopicOpenBeacon(r)) consoleProblems.push(`requestfailed: ${r.url()}`); };
page.on('requestfailed', reportFailedRequest);


const MAX_ZOOM_IN_FRACTION = 0.1;
const EUROPE_BBOX = [-25, 34, 45, 71];
const EUROPE_WIDTH_TOLERANCE = 0.05;
const ZOOM_OUT_CLICKS = 12;
const SETTLE_MS = 400;
const POLL_INTERVAL_MS = 50;
// Resolves with the first log reading that satisfies `isReady`, or the last reading after NOTICE_TIMEOUT_MS.
const pollLog = async (readLog, isReady) => {
  const deadline = Date.now() + NOTICE_TIMEOUT_MS;
  let reading = await readLog();
  while (!isReady(reading) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    reading = await readLog();
  }
  return reading;
};
/** The page keeps this gap between the fitted map and the cards (VIEW_PADDING_PX in ui-map-area.js). */
const VIEW_PADDING_PX = 16;
const SOUTH_AMERICA_POINT = [-60, -15];
const AUSTRALIA_POINT = [135, -25];
const MERCATOR_WORLD_UNITS = 1024;
const MERCATOR_MAX_LATITUDE = 85.05112878;
const DEGREES_PER_TURN = 360;
/** Web Mercator in the page's WORLD_UNITS, written independently of the page code. */
const mercator = ([lon, lat]) => {
  const radians = (Math.max(-MERCATOR_MAX_LATITUDE, Math.min(MERCATOR_MAX_LATITUDE, lat)) * Math.PI) / 180;
  return [((lon + 180) / DEGREES_PER_TURN) * MERCATOR_WORLD_UNITS,
    MERCATOR_WORLD_UNITS / 2 - (Math.log(Math.tan(Math.PI / 4 + radians / 2)) / (2 * Math.PI)) * MERCATOR_WORLD_UNITS];
};
const readViewBox = async (pg) => (await pg.locator('.rm-svg').getAttribute('viewBox')).split(' ').map(Number);
// BKG's Quellenvermerk (VG250 terms of use, section 2), verbatim, plus the change note.
const BKG_FOOTER_TEXT = 'Districts: © BKG (2026) dl-de/by-2-0, Datenquellen: https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_vg_nuts.pdf · Data changed: geometry simplified and reprojected.';
const BKG_DATASOURCES_URL = 'https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_vg_nuts.pdf';
const BKG_FOOTER_LINK_REL = 'noopener noreferrer';
const BKG_FOOTER_LINKS = [
  ['BKG', 'https://www.bkg.bund.de', BKG_FOOTER_LINK_REL],
  ['dl-de/by-2-0', 'https://www.govdata.de/dl-de/by-2-0', BKG_FOOTER_LINK_REL],
  [BKG_DATASOURCES_URL, BKG_DATASOURCES_URL, BKG_FOOTER_LINK_REL],
];
/** Records two checks: the footer holds the exact BKG credit, and its links are the three required ones. */
const checkBkgFooter = async (pg, label) => {
  const footer = pg.locator('.rm-attribution');
  const footerText = await footer.innerText();
  check(`${label}: the footer holds the exact BKG credit and change note`, footerText.includes(BKG_FOOTER_TEXT), footerText);
  const links = await footer.locator('a').evaluateAll((nodes) => nodes.map((node) => [node.textContent, node.getAttribute('href'), node.getAttribute('rel')]));
  check(`${label}: the footer has the three BKG links, each rel noopener noreferrer`, JSON.stringify(links) === JSON.stringify(BKG_FOOTER_LINKS), JSON.stringify(links));
};
const viewBoxContains =([x, y, width, height], [px, py]) => px >= x && px <= x + width && py >= y && py <= y + height;
/** Visible rect (page px) between the cards, and the boxes of PT/FI marks, evaluated in the page. */
const fitReport = (pg, phoneMode) => pg.evaluate((isPhone) => {
  const rectOf = (sel) => { const e = document.querySelector(sel); return e && !e.hidden && e.getClientRects().length ? e.getBoundingClientRect() : null; };
  const map = document.querySelector('.rm-map').getBoundingClientRect();
  const top = rectOf('.rm-topbar'); const wiz = rectOf('.rm-wizard'); const det = rectOf('.rm-result'); const fin = rectOf('.rm-legend-block');
  // Desktop: the result card is the right column; with no result card (topic step) the map runs to its edge.
  const area = isPhone
    ? { left: map.left, top: map.top, right: map.right, bottom: det ? det.top : map.bottom }
    : { left: wiz.right, top: top.bottom, right: det ? det.left : map.right, bottom: fin.top };
  const box = (sel) => document.querySelector(sel).getBoundingClientRect();
  const inside = (r) => r.left >= area.left - 1 && r.right <= area.right + 1 && r.top >= area.top - 1 && r.bottom <= area.bottom + 1;
  const lisbon = document.querySelector('.rm-layer-cities .rm-capital-dot[cx]');
  const pt = [...document.querySelectorAll('.rm-layer-covered .rm-country')].find((e) => e.getAttribute('aria-label').startsWith('Portugal'));
  const fi = [...document.querySelectorAll('.rm-layer-covered .rm-country')].find((e) => e.getAttribute('aria-label').startsWith('Finland'));
  const ptBox = pt.getBoundingClientRect();
  return { area, fi: inside(fi.getBoundingClientRect()), ptMainland: ptBox.right <= area.right + 1 && ptBox.top >= area.top - 1 && ptBox.right > area.left,
    ptCentreInside: ptBox.left + 200 >= area.left, fiBox: fi.getBoundingClientRect().toJSON(), ptBox: ptBox.toJSON() };
}, phoneMode);

const country = (name) => page.locator(`.rm-layer-covered [aria-label^="${name}:"]`).first();
const cls = async (name) => (await country(name).getAttribute('class')) ?? '';
const fact = (id, code) => page.locator(`[data-focus-key="fact:${id}:${code}"]`);
// Two-option facts are switches keyed `fact:<id>` (no option code); the on option is the literal below.
// A click on a switch toggles, so answers go through setFact.
const SWITCH_ON_CODES = Object.freeze({
  passport: 'valid', apostille: 'yes', ua_military_obligation: 'yes', ua_holds_tp: 'yes', ua_exit_proof: 'yes',
  bc_job_offer: 'yes', de_nat_test: 'yes', de_own_livelihood: 'yes',
});
// Ordered facts are sliders keyed `fact:<id>`; their option codes in slider order.
const SLIDER_OPTION_CODES = Object.freeze({ degree: ['none', 'voc', 'uni'], german: ['none', 'A1', 'A2', 'B1', 'B2'] });
const sliderOf = (pg, id) => pg.locator(`[data-focus-key="fact:${id}"]`);
const sliderCode = async (pg, id) => SLIDER_OPTION_CODES[id][Number(await sliderOf(pg, id).inputValue())];
const switchOf = (pg, id) => pg.locator(`[data-focus-key="fact:${id}"]`);
const isSwitchOn = async (pg, id) => (await switchOf(pg, id).getAttribute('aria-checked')) === 'true';
/** Sets a fact to an option: toggles a switch only when needed, clicks the option button otherwise. */
const setFact = async (pg, id, code) => {
  if (SLIDER_OPTION_CODES[id] !== undefined) { await sliderOf(pg, id).fill(String(SLIDER_OPTION_CODES[id].indexOf(code))); return; }
  const onCode = SWITCH_ON_CODES[id];
  if (onCode === undefined) { await pg.locator(`[data-focus-key="fact:${id}:${code}"]`).click(); return; }
  if (code === onCode) { if (!(await isSwitchOn(pg, id))) await switchOf(pg, id).click(); return; }
  // An untouched switch reads "off" without storing it, so turn it on first: the off click then stores the answer.
  if (!(await isSwitchOn(pg, id))) await switchOf(pg, id).click();
  await switchOf(pg, id).click();
};
/** True when the fact currently shows the option (switch: on/off state; button: aria-pressed). */
const factIsSet = async (pg, id, code) => {
  if (SLIDER_OPTION_CODES[id] !== undefined) return (await sliderCode(pg, id)) === code;
  const onCode = SWITCH_ON_CODES[id];
  if (onCode === undefined) return (await pg.locator(`[data-focus-key="fact:${id}:${code}"]`).getAttribute('aria-pressed')) === 'true';
  return (await isSwitchOn(pg, id)) === (code === onCode);
};
/** The "+N now" badge text of a switch fact. */
/** The "+N now" badge of the stop for one option of a slider fact. */
const sliderGain = (pg, id, code) => pg.locator(`.rm-slider-field:has([data-focus-key="fact:${id}"]) .rm-slider-stop:nth-child(${SLIDER_OPTION_CODES[id].indexOf(code) + 1}) .rm-gain`);
const switchGain = (pg, id) => pg.locator(`.rm-switch-field:has([data-focus-key="fact:${id}"]) .rm-gain`);
// The citizenships list control: a remove button per chosen entry and one select that adds an entry.
const citizenshipRemoveSelector = (code) => `[data-focus-key="fact:citizenships:remove:${code}"]`;
const citizenshipRemove = (pg, code) => pg.locator(citizenshipRemoveSelector(code));
const citizenshipSelectSelector = '[data-focus-key="fact:citizenships"]';
const citizenshipSelect = (pg) => pg.locator(citizenshipSelectSelector);
const FACTSET_STORAGE_KEY = 'relocat.factset.v1';
/** The stored citizenship codes: where the visitor's answer lives, whichever view (topic list, profile page, line) shows it. */
const storedCitizenships = (pg) => pg.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').facts?.citizenships ?? [], FACTSET_STORAGE_KEY);
/** From a topic's answers card to the topic list and back into the topic: where the citizenship is edited now. */
const editOnTopicList = async (pg, topicTitle, edit) => {
  await pg.getByRole('button', { name: 'All topics', exact: true }).click();
  await edit();
  await pg.locator('.rm-topic:not(.rm-topic-planned)', { hasText: topicTitle }).click();
  if (await pg.locator('.rm-sheet-pill').isVisible()) await showSheetView(pg, 'answers');
};
/** A topic no longer pre-fills the citizenship: tests that need a coloured TP map choose Ukraine on the topic list first (once). */
const ensureUkrainianCitizenship = async (pg) => {
  if (!(await hasCitizenship(pg, 'UA'))) await citizenshipSelect(pg).selectOption('UA');
};
/**
 * Opens a topic from the topic list the way a visitor must: TP and Naturalisation stay locked until a citizenship is set on
 * step 1, so one is chosen first (Ukraine) when none is stored. Every test that needs such a topic opened goes through here.
 */
const openTopicOnList = async (pg, topic) => {
  // The chips, not the store: an old stored {nat} answer is migrated in memory and shows as a chip before anything is written.
  if ((await pg.locator('.rm-citizenship-field .rm-list-chip').count()) === 0) await citizenshipSelect(pg).selectOption('UA');
  await pg.getByRole('button', { name: topic }).first().click();
};
const ANSWERS_MENU_NAME = 'Your answers menu';
/** Opens the ⋯ answers menu unless it is already open; the answer actions live inside it. */
const openAnswersMenu = async (pg) => {
  const menuButton = pg.getByRole('button', { name: ANSWERS_MENU_NAME });
  if ((await menuButton.getAttribute('aria-expanded')) !== 'true') await menuButton.click();
};
const isAnswersMenuOpen = (pg) => pg.locator('.rm-answers-menu').isVisible();
const isFocusOnAnswersMenuButton = (pg) => pg.evaluate((name) => document.activeElement?.getAttribute('aria-label') === name, ANSWERS_MENU_NAME);
const PROFILE_MENU_ITEM_NAME = 'Your profile';
const PROFILE_HEADING_ID = 'rm-profile-title';
const NEXT_TOPIC_URL = 'https://fider.relocat.org/posts/9/the-rights-map-what-should-come-next';
const TITLE_LINE_TOLERANCE_PX = 1;
const TAP_CORNER_INSET_PX = 1;
const WIZARD_BACK_SELECTOR = '[data-focus-key="wizard-back"]';
/** Opens the profile page of the answers card through the ⋯ menu. */
const openProfilePage = async (pg) => {
  await openAnswersMenu(pg);
  await pg.getByRole('button', { name: PROFILE_MENU_ITEM_NAME, exact: true }).click();
  await pg.locator('.rm-profile h2').waitFor({ state: 'visible' });
};
const closeProfilePage = (pg) => pg.getByRole('button', { name: 'Back', exact: true }).click();
const isProfilePageOpen = (pg) => pg.locator('.rm-profile h2').isVisible();
const isFocusOnProfileHeading = (pg) => pg.evaluate((id) => document.activeElement?.id === id, PROFILE_HEADING_ID);
/** Back to the topic list and into the named topic: the only way to switch topics now. */
const switchTopic = async (pg, title) => {
  await pg.getByRole('button', { name: 'All topics' }).click();
  await pg.locator('.rm-topic:not(.rm-topic-planned)', { hasText: title }).click();
};
/** ⋯ sits on the header line (`rowSelector`): vertically centred in it, flush right, no border, and the line adds no height beyond `anchorSelector`. */
const measureHeaderLine = (pg, rowSelector, anchorSelector) => pg.evaluate(({ row: rowQuery, anchor: anchorQuery }) => {
  const rowElement = document.querySelector(rowQuery);
  const anchorElement = document.querySelector(anchorQuery);
  const buttonElement = document.querySelector('.rm-answers-menu-button');
  const [row, anchor, button] = [rowElement, anchorElement, buttonElement].map((element) => element.getBoundingClientRect());
  return {
    centreOffset: Math.abs((button.top + button.height / 2) - (row.top + row.height / 2)),
    gapToAnchor: button.left - anchor.right,
    rightOffset: Math.abs(row.right - button.right),
    extraHeight: row.height - anchor.height - parseFloat(getComputedStyle(anchorElement).marginBottom),
    borderWidth: getComputedStyle(buttonElement).borderTopWidth,
  };
}, { row: rowSelector, anchor: anchorSelector });
/** The elements a tap just inside each corner of the ⋯ button's box lands on, except those that are the button or its icon (empty when every corner reaches the button). */
const menuButtonTapMisses = (pg) => pg.evaluate(({ inset }) => {
  const button = document.querySelector('.rm-answers-menu-button');
  // The header line sits at the top of the card; answering questions may have scrolled it out of view.
  button.closest('.rm-wizard').scrollTop = 0;
  const box = button.getBoundingClientRect();
  // A rounded box is only hit inside its curve: step in from the corner by the depth of the corner arc, plus the margin.
  const arcDepth = parseFloat(getComputedStyle(button).borderTopLeftRadius) * (1 - Math.SQRT1_2);
  const offset = arcDepth + inset;
  const corners = [[box.left + offset, box.top + offset], [box.right - offset, box.top + offset], [box.left + offset, box.bottom - offset], [box.right - offset, box.bottom - offset]];
  return corners.map(([x, y]) => document.elementFromPoint(x, y)).filter((hit) => !button.contains(hit)).map((hit) => `${hit.tagName}.${hit.className}`);
}, { inset: TAP_CORNER_INSET_PX });
const checkHeaderLine = async (pg, label, rowSelector, anchorSelector) => {
  const tapMisses = await menuButtonTapMisses(pg);
  check(`${label}: a tap at every inner corner of the 44x44 ⋯ area reaches the button`, tapMisses.length === 0, tapMisses.join(' | '));
  const line = await measureHeaderLine(pg, rowSelector, anchorSelector);
  check(`${label}: ⋯ is on the header line, flush right, borderless, and adds no height`,
    line.centreOffset <= TITLE_LINE_TOLERANCE_PX && line.gapToAnchor >= -TITLE_LINE_TOLERANCE_PX && line.rightOffset <= TITLE_LINE_TOLERANCE_PX
    && line.borderWidth === '0px' && line.extraHeight <= TITLE_LINE_TOLERANCE_PX, JSON.stringify(line));
};
const TOPIC_LIST_LINE = ['.rm-title-row', '.rm-wizard-title'];
const TOPIC_ANSWERS_LINE = ['.rm-back-row', WIZARD_BACK_SELECTOR];
const activeFocusKey = (pg) => pg.evaluate(() => document.activeElement?.getAttribute('data-focus-key') ?? null);
const hasCitizenship = async (pg, code) => (await storedCitizenships(pg)).includes(code);

/** Pill action text per sheet view: the pill says "Edit" while the result shows and "Done" while the answers show. */
const PILL_ACTION_TEXT = { result: 'Edit', answers: 'Done' };
/** The view the phone sheet shows, read from the pill's action. */
const currentSheetView = async (pg) => (await pg.locator('.rm-sheet-pill-action').innerText()) === PILL_ACTION_TEXT.result ? 'result' : 'answers';
/** Switches the phone sheet to a view by tapping the pill, only when it is not already showing that view. */
const showSheetView = async (pg, view) => { if ((await currentSheetView(pg)) !== view) await pg.locator('.rm-sheet-pill').click(); };

// ---- EU Blue Card: the protection wording ----
// The warning (1a) stands once beside the open-country count and, on a phone, above the questions; the condition (1b)
// stands directly under "Eligible". RM_BLUECARD_SHOTS_ONLY takes only the pictures and touches nothing that the page
// before the correction lacks, so the same driver can photograph that page through its own server.
const IS_BLUE_CARD_SHOTS_ONLY = process.env.RM_BLUECARD_SHOTS_ONLY === '1';
const BLUE_CARD_RULES = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8')).topics.find((topic) => topic.id === 'eu-blue-card');
const BLUE_CARD_WARNING_TEXT = BLUE_CARD_RULES.tips.find((tip) => tip.id === 'bc-tip-protection')?.text; // absent before the correction
const BLUE_CARD_PASSPORT_TEXT = BLUE_CARD_RULES.checks.find((rule) => rule.id === 'bc-passport-expired')?.text;
const BLUE_CARD_CONDITION_TEXT = 'Qualifies, if you do not have temporary or national protection and are not waiting for a decision on a protection application.';
const BLUE_CARD_VERDICT_TEXT = 'Eligible';
const BLUE_CARD_COUNTRY = 'DE';
const BLUE_CARD_QUALIFYING_FACTS = Object.freeze({ degree: 'uni', bc_job_offer: 'yes' });
const LARGE_TEXT_SCALE = 2;
/** The page's text sizes. They are in px, so a larger root font size alone leaves the map's text as it was. */
const TEXT_SIZE_TOKENS = ['--rm-text-xs', '--rm-text-sm', '--rm-text-md', '--rm-text-lg', '--rm-text-xl', '--rm-text-2xl', '--rm-gain-font-size'];
const BLUE_CARD_SIZES = [
  { name: 'wide', width: 1440, height: 900, shot: 'bluecard-wide' },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'phone', width: 360, height: 740, isPhone: true, shot: 'bluecard-narrow', answersShot: 'bluecard-narrow-answers' },
  { name: 'phone-320', width: 320, height: 640, isPhone: true },
  { name: 'phone-large-text', width: 360, height: 740, isPhone: true, textScale: LARGE_TEXT_SCALE, shot: 'bluecard-narrow-large-text' },
];

/** A fresh page of the given size with the stored answers, on the EU Blue Card topic. */
const openBlueCardPage = async (size, facts) => {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: size.isPhone === true });
  const pg = await context.newPage();
  pg.on('request', (request) => requests.push(request.url()));
  pg.on('console', (message) => { if (['error', 'warning'].includes(message.type())) consoleProblems.push(`blue card ${message.type()}: ${message.text()}`); });
  pg.on('pageerror', (error) => consoleProblems.push(`blue card pageerror: ${error.message}`));
  await pg.goto(`${BASE}/map/`);
  await pg.waitForSelector('.rm-country');
  await pg.evaluate(([key, value]) => localStorage.setItem(key, value), [FACTSET_STORAGE_KEY, JSON.stringify({ fact_schema: 1, facts })]);
  await pg.reload();
  await pg.waitForSelector('.rm-country');
  await pg.getByRole('button', { name: /EU Blue Card/ }).first().click();
  return { pg, context };
};
/** Enlarges the text as a reader does who zooms the text only: the root font size and the page's px sizes, doubled. */
const enlargeText = (pg, scale) => pg.evaluate(({ factor, tokens }) => {
  document.documentElement.style.fontSize = `${factor * 100}%`;
  const root = document.querySelector('.rm-root');
  const sizes = tokens.map((token) => [token, parseFloat(getComputedStyle(root).getPropertyValue(token))]);
  for (const [token, size] of sizes) root.style.setProperty(token, `${size * factor}px`);
}, { factor: scale, tokens: TEXT_SIZE_TOKENS });
/** A fresh page with Germany chosen (the phone then shows the result), at the size's text scale. */
const openBlueCardGermany = async (size, facts) => {
  const opened = await openBlueCardPage(size, facts);
  // The select is hidden while the phone shows the answers; force drives it as a setup shortcut.
  await opened.pg.selectOption('#rm-finder-select', BLUE_CARD_COUNTRY, { force: true });
  await opened.pg.locator('.rm-country-place').waitFor({ state: 'visible' });
  if (size.isPhone) await showSheetView(opened.pg, 'result');
  if (size.textScale) await enlargeText(opened.pg, size.textScale);
  await opened.pg.waitForTimeout(SETTLE_MS);
  return opened;
};
const shootBlueCard = async () => {
  for (const size of BLUE_CARD_SIZES.filter((entry) => entry.shot)) {
    const { pg, context } = await openBlueCardGermany(size, BLUE_CARD_QUALIFYING_FACTS);
    await pg.screenshot({ path: `${SHOTS}/${size.shot}.png` });
    if (size.answersShot) {
      await showSheetView(pg, 'answers');
      await pg.waitForTimeout(SETTLE_MS);
      await pg.screenshot({ path: `${SHOTS}/${size.answersShot}.png` });
    }
    await context.close();
  }
};

/** How many elements show exactly this text. */
const visibleCopies = (pg, text) => pg.evaluate((wanted) => [...document.querySelectorAll('#rights-map span, #rights-map p')]
  .filter((element) => element.textContent === wanted && element.checkVisibility()).length, text);
/** The first text of the result card that is laid out below the verdict line. */
const textBelowVerdict = (pg) => pg.evaluate((tolerance) => {
  const card = document.querySelector('.rm-result');
  const floor = card.querySelector('.rm-verdict').getBoundingClientRect().bottom - tolerance;
  const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  let nearest = null;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const owner = node.parentElement;
    if (!node.textContent.trim() || owner.closest('.rm-visually-hidden, select') || !owner.checkVisibility()) continue;
    const range = document.createRange();
    range.selectNode(node);
    const line = range.getClientRects()[0];
    if (line && line.top >= floor && (nearest === null || line.top < nearest.top)) nearest = { top: line.top, text: node.textContent };
  }
  return nearest?.text ?? '';
}, LAYOUT_TOLERANCE_PX);
/** Scrolls to every line of the element's text and names each place where something else, or nothing, is on top. */
const hiddenTextPlaces = (pg, selector) => pg.locator(selector).first().evaluate((element, tolerance) => {
  let host = element.parentElement;
  while (host && !(/auto|scroll/.test(getComputedStyle(host).overflowY) && host.scrollHeight > host.clientHeight)) host = host.parentElement;
  const hostScroll = host?.scrollTop;
  const range = document.createRange();
  range.selectNodeContents(element);
  const places = [];
  for (let index = 0; index < range.getClientRects().length; index += 1) {
    const lineNow = () => range.getClientRects()[index];
    if (host) host.scrollTop += lineNow().top - (host.getBoundingClientRect().top + host.clientHeight / 2);
    window.scrollBy(0, lineNow().top - window.innerHeight / 2);
    const line = lineNow();
    for (const x of [line.left + tolerance, line.left + line.width / 2, line.right - tolerance]) {
      const hit = document.elementFromPoint(x, line.top + line.height / 2);
      if (!element.contains(hit)) places.push(`line ${index} x=${Math.round(x)}: ${hit ? hit.className || hit.tagName : 'off screen'}`);
    }
  }
  if (host) host.scrollTop = hostScroll;
  window.scrollTo(0, 0);
  return places;
}, LAYOUT_TOLERANCE_PX);
/** The page and the shown cards that can be scrolled sideways. */
const sidewaysScrollers = (pg) => pg.evaluate((tolerance) => [document.documentElement, ...document.querySelectorAll('.rm-wizard, .rm-result')]
  .filter((element) => element.checkVisibility() && element.scrollWidth > element.clientWidth + tolerance)
  .map((element) => element.className || element.tagName), LAYOUT_TOLERANCE_PX);
/** True when `lower` starts at or below the end of `upper`; false when either is not laid out. */
const isBelow = async (pg, lower, upper) => {
  const [lowerBox, upperBox] = await Promise.all([lower, upper].map(async (selector) => {
    const found = pg.locator(selector);
    return (await found.count()) === 0 ? null : found.first().boundingBox();
  }));
  return lowerBox !== null && upperBox !== null && lowerBox.y >= upperBox.y + upperBox.height - LAYOUT_TOLERANCE_PX;
};
/** The warning is shown once, uncovered, in the given slot; nothing scrolls sideways. */
const checkBlueCardWarning = async (pg, label, slot) => {
  check(`${label}: the protection warning is visible exactly once`, (await visibleCopies(pg, BLUE_CARD_WARNING_TEXT)) === 1);
  const warning = `${slot} .rm-tip > span:last-child`;
  const hidden = (await pg.locator(warning).count()) === 0 ? ['not there'] : await hiddenTextPlaces(pg, warning);
  check(`${label}: no line of the warning is cut off or covered`, hidden.length === 0, hidden.join(' | '));
  const wide = await sidewaysScrollers(pg);
  check(`${label}: nothing scrolls sideways`, wide.length === 0, wide.join(' | '));
};

/** Result card: "Eligible", the condition as the next text, and the warning after the open-country count. */
const checkBlueCardResult = async (pg, label) => {
  const verdict = pg.locator('.rm-result .rm-verdict');
  check(`${label}: the verdict "Eligible" is visible`, await verdict.isVisible() && (await verdict.innerText()) === BLUE_CARD_VERDICT_TEXT);
  const next = await textBelowVerdict(pg);
  check(`${label}: the condition is the next visible text below "Eligible"`, next.startsWith(BLUE_CARD_CONDITION_TEXT), next);
  for (const [part, selector] of [['verdict', '.rm-result .rm-verdict'], ['condition', '.rm-country-place .rm-reason']]) {
    const hidden = await hiddenTextPlaces(pg, selector);
    check(`${label}: no line of the ${part} is cut off or covered`, hidden.length === 0, hidden.join(' | '));
  }
  check(`${label}: the warning stands below the open-country count`, await isBelow(pg, '.rm-result .rm-summary-tips-slot', '.rm-result .rm-result-summary'));
  await checkBlueCardWarning(pg, `${label} result`, '.rm-result .rm-summary-tips-slot');
};
/** Phone answers view: the warning above the questions, and the first question within reach. */
const checkBlueCardAnswers = async (pg, label) => {
  await showSheetView(pg, 'answers');
  await checkBlueCardWarning(pg, `${label} answers`, '.rm-wizard .rm-summary-tips-slot');
  check(`${label} answers: the warning stands above the questions`, await isBelow(pg, '.rm-wizard .rm-situation', '.rm-wizard .rm-summary-tips-slot'));
  const firstQuestion = pg.locator('.rm-wizard .rm-situation').locator('input, button, select').first();
  const problem = await firstQuestion.click({ trial: true, timeout: NOTICE_TIMEOUT_MS }).then(() => '', (error) => error.message);
  check(`${label} answers: the first question can be scrolled to and clicked`, problem === '', problem);
};
const checkBlueCardWording = async (size) => {
  const label = `blue card ${size.name}`;
  const { pg, context } = await openBlueCardGermany(size, BLUE_CARD_QUALIFYING_FACTS);
  await checkBlueCardResult(pg, label);
  if (size.isPhone) await checkBlueCardAnswers(pg, label);
  await context.close();
};
const checkBlueCardExpiredPassport = async (size) => {
  const { pg, context } = await openBlueCardGermany(size, { ...BLUE_CARD_QUALIFYING_FACTS, passport: 'expired' });
  const warning = pg.locator('.rm-country-place .rm-warning', { hasText: BLUE_CARD_PASSPORT_TEXT });
  const [warningBox, conditionBox] = [(await warning.count()) === 0 ? null : await warning.first().boundingBox(),
    await pg.locator('.rm-country-place .rm-reason').boundingBox()];
  check(`blue card ${size.name}: the expired-passport warning stands below the condition`,
    warningBox !== null && conditionBox !== null && warningBox.y >= conditionBox.y + conditionBox.height - LAYOUT_TOLERANCE_PX,
    JSON.stringify({ warningBox, conditionBox }));
  await context.close();
};
/** Switching from EU Blue Card to another topic leaves the warning behind, in both cards. */
const checkBlueCardOtherTopic = async (size) => {
  const { pg, context } = await openBlueCardPage(size, { ...BLUE_CARD_QUALIFYING_FACTS, citizenships: ['UA'] });
  if (size.isPhone) await showSheetView(pg, 'answers');
  await pg.getByRole('button', { name: 'All topics', exact: true }).click();
  await openTopicOnList(pg, /Ukrainian temporary protection/);
  await pg.locator('.rm-wizard-title', { hasText: 'Ukrainian temporary protection' }).waitFor({ state: 'attached' });
  const pageText = await pg.locator('#rights-map').textContent();
  check(`blue card ${size.name}: another topic does not carry the protection warning`, !pageText.includes(BLUE_CARD_WARNING_TEXT));
  await context.close();
};
/** The pictures, then (unless only pictures are wanted) every size's checks. */
const runBlueCardProtection = async () => {
  await shootBlueCard();
  if (IS_BLUE_CARD_SHOTS_ONLY) return;
  for (const size of BLUE_CARD_SIZES) {
    await checkBlueCardWording(size);
    await checkBlueCardExpiredPassport(size);
    await checkBlueCardOtherTopic(size);
  }
};
if (IS_BLUE_CARD_SHOTS_ONLY) {
  await runBlueCardProtection();
  check('blue card pictures: no console or page error', consoleProblems.length === 0, consoleProblems.join(' | '));
  await browser.close();
  process.exit(results.every(Boolean) ? 0 : 1);
}

await page.goto(`${BASE}/map/`);
await page.waitForSelector('.rm-country');
check('page loads, map built', (await page.locator('.rm-country').count()) === EXPECTED_COUNTRY_PATHS);
// The loading message is painted while borders load and only hidden afterwards, so its text stays in
// the DOM; a null child passed to replaceChildren would render as the literal word "null" there.
check('the map message never renders a stray "null"',
  !(await page.locator('.rm-map-message').evaluate((node) => [...node.childNodes].some((child) => child.textContent === 'null'))));
{ const r = await fitReport(page, false);
  check('desktop initial view: FI inside visible rect', r.fi, JSON.stringify(r.area) + ' FI ' + JSON.stringify(r.fiBox));
  check('desktop initial view: PT mainland (right/top/bottom) inside, Azores allowed outside left', r.ptMainland, JSON.stringify(r.ptBox));
  check('PT west edge clear of the wizard card', r.ptBox.right > r.area.left + 20 && (await page.locator('.rm-layer-covered [aria-label^="Portugal"]').boundingBox()).x + 120 > r.area.left - 200, 'Azores extend west of the 25W frame; mainland checked above'); }
{ await page.waitForTimeout(SETTLE_MS);
  check('at load no admin-1 request was made', !requests.some((u) => u.includes('/admin1/')));
  const area = (await fitReport(page, false)).area;
  const [west, north] = mercator([EUROPE_BBOX[0], EUROPE_BBOX[3]]);
  const [east, south] = mercator([EUROPE_BBOX[2], EUROPE_BBOX[1]]);
  const mapBox = await page.locator('.rm-svg').boundingBox();
  const unitsPerPixel = Math.max((east - west) / (area.right - area.left - 2 * VIEW_PADDING_PX),
    (south - north) / (area.bottom - area.top - 2 * VIEW_PADDING_PX));
  const expectedWidth = mapBox.width * unitsPerPixel;
  const [, , loadWidth] = await readViewBox(page);
  check('at load the viewBox is the Europe fit (within 5%)', Math.abs(loadWidth - expectedWidth) / expectedWidth <= EUROPE_WIDTH_TOLERANCE,
    `${loadWidth.toFixed(1)} vs ${expectedWidth.toFixed(1)}`);
  check('land layer exists and its paths have no stroke', await page.evaluate(() => {
    const paths = [...document.querySelectorAll('.rm-layer-land path')];
    return paths.length > 0 && paths.every((p) => getComputedStyle(p).stroke === 'none');
  }));
  check('context neighbours have no border stroke, covered countries keep theirs', await page.evaluate(() => {
    const stroke = (sel) => getComputedStyle(document.querySelector(sel)).stroke;
    return stroke('.rm-layer-context .rm-country') === 'none' && stroke('.rm-layer-covered .rm-country') !== 'none';
  }));
  const landRequests = requests.filter((u) => u.includes('/land.json'));
  check('land.json fetched once, versioned', landRequests.length === 1 && landRequests[0].includes('?v='), landRequests.join(' '));
  await page.screenshot({ path: `${SHOTS}/desktop-load-1440x900.png` });
  if (!shouldSkipGroup('site header navigation')) { const navLinks = await page.locator('.top .nav-links a').allTextContents();
    check('header nav order: Rights map / Why Relocat?', JSON.stringify(navLinks) === JSON.stringify(NAV_LABELS), navLinks.join(' | '));
    const mapLink = page.locator('.top .nav-links a', { hasText: 'Rights map' });
    check('header Rights map link points to /map/ and is the current page', (await mapLink.getAttribute('href')) === '/map/'
      && (await mapLink.getAttribute('aria-current')) === 'page');
    const otherCurrent = await page.locator('.top .nav-links a:not([aria-current])').count();
    check('header: only the Rights map link is marked current', otherCurrent === NAV_LABELS.length - 1);
    await page.locator('.top').screenshot({ path: `${SHOTS}/desktop-header-map.png` }); }
{ const pill = page.locator('.rm-pill-privacy');
  const panel = page.locator('#rm-privacy-panel');
  const title = page.getByText('Your answers stay on this device', { exact: true });
  const beforeCount = requests.length;
  check('privacy pill is a button, collapsed, with an aria-hidden icon', (await pill.evaluate((el) => el.tagName)) === 'BUTTON'
    && (await pill.getAttribute('aria-expanded')) === 'false' && (await pill.getAttribute('aria-controls')) === 'rm-privacy-panel'
    && (await pill.locator('svg').getAttribute('aria-hidden')) === 'true' && !(await title.isVisible()));
  await pill.click();
  check('clicking the privacy pill opens the panel', (await pill.getAttribute('aria-expanded')) === 'true' && (await title.isVisible())
    && (await panel.getByRole('link', { name: 'How we store them' }).getAttribute('href')) === '/cookies/');
  const panelBox = await panel.boundingBox();
  check('privacy panel is at most 360px wide', panelBox !== null && panelBox.width <= 360, JSON.stringify(panelBox));
  await page.screenshot({ path: `${SHOTS}/desktop-privacy-panel.png` });
  await panel.getByRole('link', { name: 'How we store them' }).focus();
  await page.keyboard.press('Escape');
  check('Escape closes the privacy panel and focus returns to the pill', (await pill.getAttribute('aria-expanded')) === 'false'
    && !(await title.isVisible()) && (await pill.evaluate((el) => el === document.activeElement)));
  await pill.press('Enter');
  check('Enter on the pill opens the panel', (await pill.getAttribute('aria-expanded')) === 'true');
  await page.locator('.rm-title').click();
  check('clicking outside closes the privacy panel', (await pill.getAttribute('aria-expanded')) === 'false' && !(await title.isVisible()));
  check('opening and closing the privacy panel makes no request', requests.length === beforeCount, requests.slice(beforeCount).join(' ')); }
  for (let i = 0; i < ZOOM_OUT_CLICKS; i += 1) await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.waitForTimeout(SETTLE_MS);
  const world = await readViewBox(page);
  check('fully zoomed out covers South America and Australia',
    viewBoxContains(world, mercator(SOUTH_AMERICA_POINT)) && viewBoxContains(world, mercator(AUSTRALIA_POINT)), world.join(' '));
  await page.screenshot({ path: `${SHOTS}/desktop-world-zoomed-out.png` });
  await page.getByRole('button', { name: 'Reset view' }).click(); }
check('neutral map before topic', (await cls('Hungary')).includes('rm-status-neutral'));
{ const kosovo = page.locator('.rm-layer-context .rm-country', { has: page.locator('title', { hasText: /^Kosovo$/ }) });
  check('Kosovo is its own grey context region, not selectable', (await kosovo.count()) === 1
    && (await kosovo.getAttribute('role')) === null && (await kosovo.getAttribute('tabindex')) === null);
  check('Serbia stays a covered, selectable country', (await country('Serbia').getAttribute('role')) === 'button');
  const kosovoBox = await kosovo.boundingBox();
  await page.mouse.move(kosovoBox.x + kosovoBox.width / 2, kosovoBox.y + kosovoBox.height / 2);
  for (let i = 0; i < KOSOVO_ZOOM_STEPS; i += 1) await page.mouse.wheel(0, -WHEEL_ZOOM_DELTA);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/desktop-balkans-kosovo.png` });
  await page.getByRole('button', { name: 'Reset view' }).click(); }
check('non-covered countries not focusable', (await page.locator('.rm-layer-context [tabindex]').count()) === 0);
check('covered countries are role=button + tabindex', (await page.locator('.rm-layer-covered [role=button]').count()) >= 39
  && (await country('Germany').getAttribute('tabindex')) === '0');

// Step 1 -> TP
// supportedTopics includes the authority topic (the pilot switch can hide it).
check('topics listed', (await page.locator('.rm-topic').count()) === 6);
check('planned topics disabled', (await page.locator('.rm-topic-planned[disabled]').count()) === 3);
check('topic list: the profile is no longer a block among the topics (no profile heading or editor while the page is closed)',
  !(await isProfilePageOpen(page)) && (await page.locator('.rm-wizard h2', { hasText: PROFILE_MENU_ITEM_NAME }).count()) === 0
  && (await page.locator('.rm-profile-editor').count()) === 0 && (await page.locator('.rm-topics').isVisible()));
await checkHeaderLine(page, 'topic list', ...TOPIC_LIST_LINE);
await page.screenshot({ path: `${SHOTS}/desktop-step1-topics.png` });
{ await openAnswersMenu(page);
  const firstMenuItem = await page.locator('.rm-answers-menu').evaluate((menu) => menu.firstElementChild.textContent);
  check('topic list: "Your profile" is the first item of the ⋯ menu', firstMenuItem === PROFILE_MENU_ITEM_NAME, firstMenuItem);
  await page.getByRole('button', { name: PROFILE_MENU_ITEM_NAME, exact: true }).click();
  await page.locator('.rm-profile h2').waitFor({ state: 'visible' });
  check('profile page: choosing it closes the menu, hides the topic list and focuses the heading',
    !(await isAnswersMenuOpen(page)) && (await page.locator('.rm-topics').isHidden()) && await isFocusOnProfileHeading(page));
  check('profile page: heading, note, editor and a Back link are shown',
    (await page.locator('.rm-profile h2').innerText()) === 'Your profile'
    && (await page.locator('.rm-profile .rm-note').first().innerText()) === 'Set once. Every topic uses the parts it needs.'
    && (await page.locator('.rm-profile .rm-profile-editor').isVisible()) && (await page.getByRole('button', { name: 'Back', exact: true }).isVisible()));
  await page.screenshot({ path: `${SHOTS}/desktop-profile-page.png` });
  await closeProfilePage(page);
  check('profile page: Back returns to the topic list and focus returns to ⋯',
    !(await isProfilePageOpen(page)) && (await page.locator('.rm-topics').isVisible()) && await isFocusOnAnswersMenuButton(page)); }
await openTopicOnList(page, /Ukrainian temporary protection/);
check('step 2 shown', (await page.locator('.rm-step-label').textContent()).includes('STEP 2'));
// The citizenship is never pre-filled by a topic; TP stays locked until the visitor sets it (checked in the lock group below).
check('opening TP with the citizenship chosen on step 1 does not change it, and every required question is answered by the defaults',
  (await storedCitizenships(page)).join() === 'UA' && (await page.locator('.rm-prompt-done').count()) === 1 && (await page.locator('.rm-prompt').count()) === 0);
check('the other defaults still apply and show as selected options', (await factIsSet(page, 'ua_military_obligation', 'yes')) && (await factIsSet(page, 'ua_holds_tp', 'no')));
await page.getByRole('button', { name: 'All topics', exact: true }).click();
check('after opening TP and going back, the topic list still shows the chosen chip', (await citizenshipRemove(page, 'UA').count()) === 1);
await openTopicOnList(page, /Ukrainian temporary protection/);
check('the citizenship chosen on the topic list is not asked again on the topic', (await citizenshipSelect(page).count()) === 0 && (await hasCitizenship(page, 'UA')));
check('HU is ok once the citizenship is set and nothing else clicked', (await cls('Hungary')).includes('rm-status-ok'));
check('DE is restricted once the citizenship is set and nothing else clicked', (await cls('Germany')).includes('rm-status-restricted'));
check('UA is origin once the citizenship is set and nothing else clicked', (await cls('Ukraine')).includes('rm-status-origin'));
const defaultBadge = await switchGain(page, 'ua_exit_proof').textContent();
check('exit lever badge is +25 now once the citizenship is set', defaultBadge === '+25 now', defaultBadge);
// The citizenship is edited on the topic list only.
await page.getByRole('button', { name: 'All topics', exact: true }).click();
check('the topic list holds the citizenship editor with the chosen chip', (await citizenshipRemove(page, 'UA').count()) === 1);
await citizenshipRemove(page, 'UA').click();
check('removing the only citizenship moves focus to the add select', (await activeFocusKey(page)) === 'fact:citizenships', String(await activeFocusKey(page)));
await citizenshipSelect(page).selectOption('RU');
await openTopicOnList(page, /Ukrainian temporary protection/);
check('visitor can change a default', (await hasCitizenship(page, 'RU')) && !(await hasCitizenship(page, 'UA'))
  && (await cls('Hungary')).includes('rm-status-neutral') === false);
await page.getByRole('button', { name: 'All topics' }).click();
await openTopicOnList(page, /Ukrainian temporary protection/);
check('own answer survives reopening the topic', (await hasCitizenship(page, 'RU')) && !(await hasCitizenship(page, 'UA')));
await editOnTopicList(page, 'Ukrainian temporary protection', async () => {
  await citizenshipRemove(page, 'RU').click();
  await citizenshipSelect(page).selectOption('UA');
});
await setFact(page, 'ua_exit_proof', 'no');
check('aria-label carries status label', (await country('Hungary').getAttribute('aria-label')) === 'Hungary: Protection available',
  await country('Hungary').getAttribute('aria-label'));
const badge = await switchGain(page, 'ua_exit_proof').textContent();
check('exit lever badge is +25 now', badge === '+25 now', badge);
check('focus survives re-render', await page.evaluate(() => document.activeElement?.getAttribute('data-focus-key') === 'fact:ua_exit_proof'));
check('legend shows counts', (await page.locator('.rm-legend-item').count()) >= 3, await page.locator('.rm-legend').innerText());
check('live region announces', (await page.locator('.rm-visually-hidden[role=status]').textContent()).startsWith('Map updated: 1 Protection available'),
  await page.locator('.rm-visually-hidden[role=status]').textContent());
{ const sharedIcon = page.locator('.rm-fact:has([data-focus-key="fact:passport"]) .rm-shared-icon');
  check('shared icon on profile fact: one icon with the accessible text "Shared across topics"', (await sharedIcon.count()) === 1
    && (await sharedIcon.textContent()) === 'Shared across topics' && (await sharedIcon.locator('svg[aria-hidden="true"]').count()) === 1
    && (await page.locator('.rm-fact .rm-tag').count()) === 0); }
check('tips rendered', (await page.locator('.rm-tip').count()) >= 1, await page.locator('.rm-tip').first().innerText());
{ const tipTag = await styleOf(page, '.rm-tip > .rm-tag-tip', 'backgroundColor', 'color');
  const tipCard = await styleOf(page, '.rm-tip', 'backgroundColor');
  const [red, green, blue] = rgbChannels(tipTag.backgroundColor);
  check('tip tag badge is yellow with dark text, the card is not', red > green && green > blue && red > 200 && tipTag.color === BRAND_INK_RGB
    && tipCard.backgroundColor !== tipTag.backgroundColor, JSON.stringify({ tipTag, tipCard })); }
{ const back = page.locator('.rm-back');
  check('back link: one aria-hidden svg arrow before the text', (await back.locator('svg[aria-hidden="true"]').count()) === 1
    && await back.evaluate((el) => el.firstElementChild.tagName.toLowerCase() === 'svg' && el.textContent.trim() === 'All topics'));
  check('back link keeps the accessible name "All topics"', (await page.getByRole('button', { name: 'All topics', exact: true }).count()) === 1); }

/**
 * Opens the privacy panel and reports what `elementFromPoint` finds at its title and at the centre of
 * the centre of every area where it overlaps a finder or detail card (or at its lower edge when it overlaps none).
 */
const privacyPanelHits = async (pg) => {
  await pg.locator('.rm-pill-privacy').click();
  const report = await pg.evaluate(() => {
    const panel = document.querySelector('#rm-privacy-panel');
    const rect = panel.getBoundingClientRect();
    const overlaps = [...document.querySelectorAll('.rm-result')].map((card) => card.getBoundingClientRect()).map((other) => ({
      left: Math.max(rect.left, other.left), right: Math.min(rect.right, other.right), top: Math.max(rect.top, other.top), bottom: Math.min(rect.bottom, other.bottom),
    })).filter((box) => box.right > box.left && box.bottom > box.top);
    const title = document.querySelector('.rm-privacy-title').getBoundingClientRect();
    const inside = (point) => panel.contains(document.elementFromPoint(point.x, point.y));
    const centres = overlaps.length > 0 ? overlaps.map((box) => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 })) : [{ x: rect.left + rect.width / 2, y: rect.bottom - 1 }];
    return { titleOnTop: inside({ x: title.left + title.width / 2, y: title.top + title.height / 2 }), overlapOnTop: centres.every(inside), overlapCount: overlaps.length };
  });
  await pg.screenshot({ path: `${SHOTS}/${pg === page ? 'desktop' : 'phone'}-privacy-panel-over-cards.png` });
  await pg.keyboard.press('Escape');
  return report;
};

// Finder -> Hungary -> detail card
const resultCardBox = () => page.locator('.rm-result').boundingBox();
const resultBoxClosed = await resultCardBox();
await page.selectOption('#rm-finder-select', 'HU');
const detail = page.locator('.rm-country-place');
check('detail card visible', await detail.isVisible());
{ const resultBoxOpen = await resultCardBox();
  const selectBox = await page.locator('#rm-finder-select').boundingBox();
  const placeBox = await detail.boundingBox();
  check('desktop: the country select is inside the result card, above the place block', await page.locator('.rm-result #rm-finder-select').count() === 1
    && selectBox.y + selectBox.height <= placeBox.y && selectBox.x >= resultBoxOpen.x && selectBox.x + selectBox.width <= resultBoxOpen.x + resultBoxOpen.width, JSON.stringify({ selectBox, placeBox }));
  check('desktop: the result card keeps its column and width when a place opens', Math.abs(resultBoxClosed.x - resultBoxOpen.x) < 1
    && Math.abs(resultBoxClosed.y - resultBoxOpen.y) < 1 && Math.abs(resultBoxClosed.width - resultBoxOpen.width) < 1, JSON.stringify({ resultBoxClosed, resultBoxOpen })); }
check('result card shows Protection available (the verdict line)', (await page.locator('.rm-result').textContent()).includes('Protection available'));
{ const legalFold = detail.locator('details.rm-legal');
  const sourceLink = legalFold.locator('a[target=_blank][rel="noopener noreferrer"]').first();
  check('detail: the "Legal basis & sources" fold is closed by default and hides its sources',
    (await legalFold.count()) === 1 && (await legalFold.getAttribute('open')) === null && !(await sourceLink.isVisible()));
  await legalFold.locator('summary').click();
  check('detail has legal basis + sources inside the opened fold', (await legalFold.locator('a[target=_blank][rel="noopener noreferrer"]').count()) >= 1
    && await sourceLink.isVisible() && (await legalFold.locator('.rm-dates').isVisible()) && (await legalFold.locator('summary').innerText()) === 'Legal basis & sources'); }
// Report dialog (proof of work + anonymous post) against the stub endpoints in server.mjs
if (!shouldSkipGroup('report dialog (proof of work, anonymous post)')) { const REPORT_BUTTON_NAME = 'Report outdated info';
  const MODE_ACCEPT = 'accept';
  const MODE_PROOF_REJECTED_ONCE = 'proof-rejected-once';
  const MODE_PROOF_REJECTED_ALWAYS = 'proof-rejected-always';
  const WIRE_KEYS = ['topic_id', 'country', 'kind', 'source_url', 'description', 'since_month', 'token', 'counter'];
  const DESCRIPTION_LIMIT = 1000;
  const STUB_BITS = 4;
  const SOURCE_URL = 'https://example.org/law';
  const SEPARATOR = ':';
  const BITS_PER_BYTE = 8;
  const UINT32_BITS = 32;
  const setMode = (mode) => fetch(`${BASE}/__test/report-mode?mode=${mode}`);
  const stubLog = async () => (await fetch(`${BASE}/__test/reports`)).json();
  const storageSnapshot = () => page.evaluate(async () => JSON.stringify({
    local: Object.keys(localStorage).sort(), session: Object.keys(sessionStorage).sort(), cookie: document.cookie,
    databases: (await indexedDB.databases()).map((database) => database.name).sort(),
  }));
  const leadingZeroBits = (bytes) => { let bits = 0; for (const byte of bytes) { if (byte === 0) { bits += BITS_PER_BYTE; continue; } return bits + Math.clz32(byte) - (UINT32_BITS - BITS_PER_BYTE); } return bits; };
  const reportButton = detail.getByRole('button', { name: REPORT_BUTTON_NAME });
  const dialog = page.locator('.rm-report-dialog');
  const openDialog = async () => { await reportButton.click(); await dialog.waitFor(); };
  const submitButton = () => dialog.getByRole('button', { name: 'Send report' });
  const fillValid = async () => { await dialog.locator('input[type=url]').fill(SOURCE_URL); await dialog.locator('textarea').fill('Threshold changed'); };
  const crypto = await import('node:crypto');

  check('no mailto link; the report button is shown', (await detail.locator('a[href^="mailto:"]').count()) === 0 && await reportButton.isVisible());
  const storageBefore = await storageSnapshot();
  await setMode(MODE_ACCEPT);
  await openDialog();
  await page.waitForTimeout(SETTLE_MS);
  const openedOnly = await stubLog();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.waitForTimeout(SETTLE_MS);
  check('solve-ahead: opening and cancelling the dialog requests no challenge',
    openedOnly.challenges === 0 && (await stubLog()).challenges === 0, JSON.stringify(openedOnly));
  await openDialog();
  await dialog.locator('textarea').focus();
  const aheadLog = await pollLog(stubLog, (log) => log.challenges >= 1);
  await page.waitForTimeout(SETTLE_MS);
  check('solve-ahead: the challenge is requested at the first input, before Send, exactly once',
    aheadLog.challenges === 1 && aheadLog.submissions.length === 0 && (await stubLog()).challenges === 1, JSON.stringify(aheadLog));
  check('report dialog: role dialog, aria-modal, labelled by its heading', await dialog.getAttribute('role') === 'dialog' && await dialog.getAttribute('aria-modal') === 'true'
    && await page.locator(`#${await dialog.getAttribute('aria-labelledby')}`).textContent() === REPORT_BUTTON_NAME);
  check('report dialog: focus moves into the dialog', await page.evaluate(() => document.activeElement?.closest('.rm-report-dialog') !== null));
  check('report dialog: four kinds, textarea limit 1000, month input', (await dialog.locator('input[type=radio]').count()) === 4
    && await dialog.locator('textarea').getAttribute('maxlength') === String(DESCRIPTION_LIMIT) && (await dialog.locator('input[type=month]').count()) === 1);
  check('report dialog: names the privacy note and the disputed explanation', (await dialog.textContent()).includes('No answers or personal data are sent') && (await dialog.textContent()).includes('disputed'));
  check('report dialog: the form notice links /map/report-privacy/ on "privacy notice for reports"',
    await dialog.locator('.rm-report-notice a').getAttribute('href') === '/map/report-privacy/'
    && (await dialog.locator('.rm-report-notice a').textContent()) === 'privacy notice for reports');
  await dialog.locator('textarea').fill('abc');
  check('report dialog: live character counter', (await dialog.locator('.rm-report-counter').textContent()) === `3 / ${DESCRIPTION_LIMIT}`);
  check('report dialog: link required for "rule changed"', await dialog.locator('input[type=url]').evaluate((input) => input.required));
  await dialog.getByLabel('The colour is wrong for my case').check();
  check('report dialog: link optional for other kinds', !(await dialog.locator('input[type=url]').evaluate((input) => input.required)));
  await dialog.getByLabel('The rule has changed').check();
  await submitButton().click();
  check('report dialog: missing link blocks the send, no request made', (await stubLog()).submissions.length === 0 && (await dialog.locator('.rm-notice-error').isVisible()));
  await page.screenshot({ path: `${SHOTS}/desktop-report-dialog.png` });
  await fillValid();
  await submitButton().dblclick();
  await dialog.getByRole('heading', { name: 'Thank you' }).waitFor();
  const sent = await stubLog();
  check('report: a double click sends exactly one request', sent.submissions.length === 1, String(sent.submissions.length));
  check('solve-ahead: Send after the solve finished posts the proof without a second challenge', sent.challenges === 1, String(sent.challenges));
  const [payload] = sent.submissions;
  check('report: payload has exactly the eight allowed keys', JSON.stringify(Object.keys(payload).sort()) === JSON.stringify([...WIRE_KEYS].sort()), Object.keys(payload).join(','));
  check('report: payload names topic and country only', payload.topic_id === 'ua-tp' && payload.country === 'HU' && payload.kind === 'rule_changed' && payload.source_url === SOURCE_URL);
  const hash = crypto.createHash('sha256').update(`${payload.token}${SEPARATOR}${payload.counter}`).digest();
  check('report: the counter solves the stub challenge', leadingZeroBits(hash) >= STUB_BITS, String(payload.counter));
  check('report: no fact id or value in the posted body', !JSON.stringify(payload).includes('ua_military_obligation') && !JSON.stringify(payload).includes('"citizenships"'));
  await dialog.getByRole('button', { name: 'Close' }).click();
  check('report dialog closes after done and focus returns to the report button', (await dialog.count()) === 0
    && await page.evaluate(() => document.activeElement?.getAttribute('data-focus-key') === 'detail-report'));
  await openDialog();
  await page.keyboard.press('Escape');
  check('Escape closes the dialog only; the detail card stays open', (await dialog.count()) === 0 && await detail.isVisible()
    && await page.evaluate(() => document.activeElement?.getAttribute('data-focus-key') === 'detail-report'));
  await openDialog();
  await dialog.getByRole('button', { name: 'Cancel' }).focus();
  await page.keyboard.press('Tab');
  check('report dialog: Tab from the last control stays inside the dialog', await page.evaluate(() => document.activeElement?.closest('.rm-report-dialog') !== null));
  await page.keyboard.press('Escape');
  const problemsBefore = consoleProblems.length;
  await setMode(MODE_PROOF_REJECTED_ONCE);
  await openDialog();
  await fillValid();
  await submitButton().click();
  await dialog.getByRole('heading', { name: 'Thank you' }).waitFor();
  const retried = await stubLog();
  check('E-RM02 once: one retry with a fresh challenge, then success', retried.challenges === 2 && retried.submissions.length === 2
    && retried.submissions[0].token !== retried.submissions[1].token, JSON.stringify({ challenges: retried.challenges, submissions: retried.submissions.length }));
  await dialog.getByRole('button', { name: 'Close' }).click();
  await setMode(MODE_PROOF_REJECTED_ALWAYS);

  await openDialog();
  await fillValid();
  await submitButton().click();
  await dialog.locator('.rm-notice-error').filter({ hasText: 'E-RM02' }).waitFor();
  const rejected = await stubLog();
  check('E-RM02 twice: exactly one retry, then an error state (no loop)', rejected.challenges === 2 && rejected.submissions.length === 2, JSON.stringify({ challenges: rejected.challenges, submissions: rejected.submissions.length }));
  check('E-RM02 twice: the form stays open and can be sent again', await submitButton().isEnabled());
  // Chromium logs every 4xx fetch as a console error by itself; these are the stub's deliberate rejections.
  await page.waitForTimeout(SETTLE_MS);
  consoleProblems.splice(problemsBefore).filter((problem) => !problem.includes('status of 400')).forEach((problem) => consoleProblems.push(problem));
  await page.keyboard.press('Escape');
  check('a full report flow leaves storage, cookies and databases untouched', (await storageSnapshot()) === storageBefore);
}
// Solve time at the shipped difficulty, measured in the page (no network); logged so a slowdown shows in the run output.
{ const SHIPPED_BITS = 14;
  const MEASURE_TOKENS = ['measure-a.sig', 'measure-b.sig', 'measure-c.sig'];
  const POW_MODULE_URL = '/static/public/rights_map/pow.js';
  const solved = await page.evaluate(async ({ url, bits, tokens }) => {
    const pow = await import(url);
    const runs = [];
    for (const token of tokens) {
      const startedAt = performance.now();
      const counter = await pow.solveProofOfWork({ token, bits });
      runs.push({ counter, ms: Math.round(performance.now() - startedAt) });
    }
    return runs;
  }, { url: POW_MODULE_URL, bits: SHIPPED_BITS, tokens: MEASURE_TOKENS });
  console.log(`MEASURE  solve time at ${SHIPPED_BITS} bits (ms per token): ${JSON.stringify(solved)}`);
  const crypto = await import('node:crypto');
  const bitsOk = (token, counter) => { const d = crypto.createHash('sha256').update(`${token}:${counter}`).digest(); let n = 0; for (const b of d) { if (b === 0) { n += 8; continue; } return n + Math.clz32(b) - 24 >= SHIPPED_BITS; } return true; };
  check('pow measure: every measured counter solves 14 bits', solved.every((run, index) => bitsOk(MEASURE_TOKENS[index], run.counter)), JSON.stringify(solved));
}
{ const r = await fitReport(page, false);
  check('desktop with detail open: FI inside rect between cards', r.fi, JSON.stringify(r.area) + ' FI ' + JSON.stringify(r.fiBox)); }
{ const hits = await privacyPanelHits(page);
  check('desktop: privacy panel is above the result card with the Hungary detail', hits.overlapCount === 1 && hits.titleOnTop && hits.overlapOnTop, JSON.stringify(hits)); }
await page.screenshot({ path: `${SHOTS}/desktop-tp-hungary.png` });

// Keyboard: Escape closes, focus returns to the country
await page.keyboard.press('Escape');
check('Escape closes detail', !(await detail.isVisible()));
check('focus returned to selected country', await page.evaluate(() => document.activeElement?.getAttribute('aria-label')?.startsWith('Hungary')));
await country('Germany').focus();
await page.keyboard.press('Enter');
check('Enter selects focused country', (await detail.textContent()).includes('Germany'));
// The passport is start_unanswered: untouched, it is not "expired", so no warning and nothing stored.
check('untouched passport is not treated as expired: no DE warning, and no passport answer is stored', (await detail.locator('.rm-warning').count()) === 0
  && !(await page.evaluate(() => localStorage.getItem('relocat.factset.v1') ?? '')).includes('passport'));

// Passport check badge
check('untouched passport switch reads "Not answered" (start_unanswered)', (await page.locator('.rm-fact:has([data-focus-key="fact:passport"]) .rm-switch-state').textContent()) === 'Not answered');
// The month field is no longer inserted by Valid; it is always there, disabled until then.
check('the month input exists before Valid is chosen, disabled', (await page.locator('.rm-month-input').count()) === 1 && await page.locator('.rm-month-input').isDisabled());
await setFact(page, 'passport', 'valid');
const monthInput = page.locator('.rm-month-input');
const saveDate = page.getByRole('button', { name: 'Save date' });
{ const [validBox, inputBox, saveBox] = await Promise.all([switchOf(page, 'passport').boundingBox(), monthInput.boundingBox(), saveDate.boundingBox()]);
  const centreY = (box) => box.y + box.height / 2;
  // The month entry is the compact line directly under the switch's row.
  check('month input and Save button share one line, under the passport switch row',
    Math.abs(centreY(inputBox) - centreY(saveBox)) < 2 && inputBox.y >= validBox.y + validBox.height - 1 && saveBox.x > inputBox.x, JSON.stringify({ validBox, inputBox, saveBox }));
  const saveStyle = await styleOf(page, '.rm-month-save', 'backgroundColor');
  check('Save button is an ink square with an aria-hidden icon (light mode)', saveStyle.backgroundColor === INK_RGB && Math.abs(saveBox.width - saveBox.height) < 1
    && (await saveDate.locator('svg[aria-hidden="true"]').count()) === 1, JSON.stringify({ saveStyle, saveBox })); }
check('month input is a numeric text field with placeholder and aria-label, no separate hint', (await monthInput.getAttribute('aria-label')) === 'Valid until'
  && (await monthInput.getAttribute('placeholder')) === 'until MM/YYYY' && (await monthInput.getAttribute('inputmode')) === 'numeric'
  && (await monthInput.getAttribute('type')) === 'text' && (await page.locator('.rm-month-hint').count()) === 0
  && (await page.locator('.rm-month-label').count()) === 0 && (await page.locator('.rm-fact:has(.rm-month-input) .rm-fact-legend > span').first().textContent()) === 'Passport'
  && !(await page.locator('.rm-fact:has(.rm-month-input)').innerText()).includes('Valid until'));
{ const [validBox, inputBox, saveBox, expiredBox] = await Promise.all([switchOf(page, 'passport').boundingBox(), monthInput.boundingBox(), saveDate.boundingBox(), page.locator('.rm-fact:has([data-focus-key="fact:passport"]) .rm-switch-state').boundingBox()]);
  await monthInput.fill('03/2028');
  const fit = await monthInput.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
  const ROW_CENTRE_TOLERANCE_PX = 4;
  const centreOf = (box) => box.y + box.height / 2;
  check('passport row: switch and state text share one row (centres within 4 px); input and save share the line under it',
    Math.abs(centreOf(validBox) - centreOf(expiredBox)) <= ROW_CENTRE_TOLERANCE_PX && Math.abs(centreOf(inputBox) - centreOf(saveBox)) <= ROW_CENTRE_TOLERANCE_PX
    && inputBox.y >= validBox.y + validBox.height - 1, JSON.stringify({ expiredBox, validBox, inputBox, saveBox }));
  check('passport date input is not truncated', fit.scrollWidth <= fit.clientWidth, JSON.stringify(fit)); }
await monthInput.fill('2027-06');
check('typing a month does not commit it', (await detail.locator('.rm-warning').count()) === 0);
await saveDate.click();
check('Save button commits the month', (await detail.locator('.rm-warning').textContent()).includes('Jun 2027'), await detail.locator('.rm-warning').textContent());
await monthInput.fill('2027-08');
await monthInput.press('Enter');
check('Enter in the month input saves it', (await detail.locator('.rm-warning').textContent()).includes('Aug 2027'));
await monthInput.fill('03/2028');
await monthInput.press('Enter');
await page.reload();
await page.waitForSelector('.rm-country');
await openTopicOnList(page, /Ukrainian temporary protection/);
check('MM/YYYY + Enter stores 2028-03 and shows 03/2028 after reload', (await monthInput.inputValue()) === '03/2028', await monthInput.inputValue().catch(() => 'no input'));
await monthInput.fill('');
await monthInput.press('Enter');
check('saving an empty date shows the red message and keeps 2028-03 stored', (await page.locator('.rm-month-message-error').count()) === 1
  && (await page.evaluate(() => localStorage.getItem('relocat.factset.v1') ?? '')).includes('2028-03'));
await monthInput.click();
await page.keyboard.type('062029');
check('typing 062029 shows 06/2029', (await monthInput.inputValue()) === '06/2029', await monthInput.inputValue());
await page.keyboard.press('Enter');
check('typed 062029 + Enter stores 2029-06', (await page.evaluate(() => localStorage.getItem('relocat.factset.v1') ?? '')).includes('2029-06'));
await page.reload();
await page.waitForSelector('.rm-country');
await openTopicOnList(page, /Ukrainian temporary protection/);
check('reload shows 06/2029 for the typed date', (await monthInput.inputValue()) === '06/2029');
await monthInput.fill('');
await monthInput.click();
await page.keyboard.type('3');
check('typing 3 shows 3, uncorrected', (await monthInput.inputValue()) === '3', await monthInput.inputValue());
await page.keyboard.type('3');
check('typing 33 shows 33/', (await monthInput.inputValue()) === '33/', await monthInput.inputValue());
await page.keyboard.press('Backspace');
check('Backspace after the auto slash removes slash and digit', (await monthInput.inputValue()) === '3', await monthInput.inputValue());
await monthInput.fill('03/2028');
await monthInput.press('Enter');
await country('Germany').focus();
await page.keyboard.press('Enter');
await monthInput.fill('2027-06');
await monthInput.press('Enter');
await monthInput.fill('09/2027');
await page.locator('.rm-wizard').screenshot({ path: `${SHOTS}/desktop-passport-row.png` });
await monthInput.fill('13/2027');
await saveDate.click();
check('month 13 shows a red message, stays in the field and keeps the saved one', (await page.locator('.rm-month-message-error').isVisible())
  && (await monthInput.inputValue()) === '13/2027' && (await detail.locator('.rm-warning').textContent()).includes('Jun 2027'), await page.locator('.rm-month-message').textContent());
check('warning badge with formatted month', (await detail.locator('.rm-warning').textContent()).includes('Jun 2027'), await detail.locator('.rm-warning').textContent());

// Passport date: validation happens on Save only, with a reserved message line
const storedFacts = () => page.evaluate(() => localStorage.getItem('relocat.factset.v1') ?? '');
const apostilleTop = async () => (await page.locator('.rm-fact:has([data-focus-key="fact:apostille"]) .rm-fact-legend').boundingBox()).y;
const messageLine = page.locator('.rm-month-message');
await monthInput.fill('03/2028');
await monthInput.press('Enter');
await monthInput.fill('');
await monthInput.click();
const topWithoutMessage = await apostilleTop();
await page.keyboard.type('552025');
check('typing 552025 shows 55/2025 uncorrected', (await monthInput.inputValue()) === '55/2025', await monthInput.inputValue());
await saveDate.click();
const topWithRed = await apostilleTop();
check('invalid month: red message, text kept, nothing stored', (await messageLine.textContent()) === 'Month must be 01–12.'
  && (await monthInput.inputValue()) === '55/2025' && !(await storedFacts()).includes('2025-55')
  && (await styleOf(page, '.rm-month-message', 'color')).color === 'rgb(138, 31, 31)');
await monthInput.fill('03/2028');
check('typing clears the message but keeps the line reserved', (await messageLine.textContent()) === '' && (await messageLine.boundingBox()).height >= MESSAGE_MIN_HEIGHT_PX);
await monthInput.press('Enter');
const topWithGreen = await apostilleTop();
check('valid month: green message and 2028-03 stored', (await messageLine.textContent()) === 'Saved: March 2028.'
  && (await storedFacts()).includes('2028-03') && (await messageLine.getAttribute('aria-live')) === 'polite'
  && (await styleOf(page, '.rm-month-message', 'color')).color === 'rgb(30, 91, 58)');
check('Apostille heading does not move with no message, red message or green message',
  Math.abs(topWithRed - topWithoutMessage) <= LAYOUT_TOLERANCE_PX && Math.abs(topWithGreen - topWithoutMessage) <= LAYOUT_TOLERANCE_PX, JSON.stringify({ topWithoutMessage, topWithRed, topWithGreen }));
await setFact(page, 'passport', 'expired');
// The date entry and its message line stay when the passport is Expired, so the line keeps its
// reserved height and is empty (switching off drops a message about a month that no longer counts).
check('Expired keeps the empty message element at its reserved height', (await page.locator('.rm-month-message').count()) === 1
  && (await page.locator('.rm-month-message').textContent()) === '' && (await page.locator('.rm-month-message').boundingBox()).height >= MESSAGE_MIN_HEIGHT_PX);
await setFact(page, 'passport', 'valid');
await monthInput.fill('06/2027');
await monthInput.press('Enter');
await page.keyboard.press('Escape');
// Regression: Valid -> date -> Expired -> Valid used to leave no date field to fill in.
await setFact(page, 'passport', 'expired');
check('Expired disables the month input and Save instead of hiding them', (await monthInput.count()) === 1 && await monthInput.isDisabled() && await saveDate.isDisabled());
await setFact(page, 'passport', 'valid');
{ const wizardBox = await page.locator('.rm-wizard').boundingBox();
  const inputBox = await monthInput.boundingBox();
  check('passport Valid -> Expired -> Valid: date input visible again, inside the wizard card', (await monthInput.isVisible()) && inputBox !== null
    && inputBox.y >= wizardBox.y && inputBox.y + inputBox.height <= wizardBox.y + wizardBox.height, JSON.stringify({ wizardBox, inputBox })); }
check('previously saved month is restored from the store', (await monthInput.inputValue()) === '06/2027');

// Persistence
await page.reload();
await page.waitForSelector('.rm-country');
await openTopicOnList(page, /Ukrainian temporary protection/);
check('answers persisted across reload', (await hasCitizenship(page, 'UA'))
  && (await cls('Hungary')).includes('rm-status-ok'));

// Answers menu (⋯): opens, closes on Escape / outside click, and focus returns to the button
{ const menuButton = page.getByRole('button', { name: ANSWERS_MENU_NAME });
  check('answers menu: closed by default, button collapsed', !(await isAnswersMenuOpen(page)) && (await menuButton.getAttribute('aria-expanded')) === 'false');
  await menuButton.click();
  check('answers menu: ⋯ opens it with the privacy line', (await isAnswersMenuOpen(page)) && (await menuButton.getAttribute('aria-expanded')) === 'true'
    && (await page.locator('.rm-answers-menu').innerText()).includes('Your answers stay in this browser.'));
  await page.locator(WIZARD_BACK_SELECTOR).focus(); // focus away from ⋯: Escape must still bring it back
  await page.keyboard.press('Escape');
  check('answers menu: Escape closes it and focus returns to ⋯', !(await isAnswersMenuOpen(page)) && await isFocusOnAnswersMenuButton(page));
  check('answers menu: Escape did not clear the open topic', (await page.locator('.rm-wizard-title').innerText()) === 'Ukrainian temporary protection');
  await menuButton.click();
  await page.locator('.rm-step-label').click();
  check('answers menu: a click outside closes it', !(await isAnswersMenuOpen(page)));
  await menuButton.click();
  await page.locator('.rm-answers-menu .rm-note').click();
  check('answers menu: a click inside keeps it open', await isAnswersMenuOpen(page)); }

// Step 2: ⋯ on the Back link line, no Topic dropdown, and the profile page returns to this topic's answers
{ await page.keyboard.press('Escape'); // the title line is measured with the menu closed
  await checkHeaderLine(page, 'topic answers', ...TOPIC_ANSWERS_LINE);
  check('topic answers: there is no Topic dropdown any more (no select in the header, the Back line or the menu)',
    (await page.locator('.rm-wizard-head select, .rm-back-row select').count()) === 0 && (await page.locator(WIZARD_BACK_SELECTOR).count()) === 1);
  await openProfilePage(page);
  check('profile page from a topic: shows the profile editor with the saved citizenship, the topic answers are hidden',
    (await page.locator('.rm-profile').locator(citizenshipRemoveSelector('UA')).count()) === 1 && (await page.locator('.rm-situation').isHidden()) && await isFocusOnProfileHeading(page));
  await closeProfilePage(page);
  check('profile page from a topic: Back returns to the same topic answers and focus returns to ⋯',
    (await page.locator('.rm-wizard-title').innerText()) === 'Ukrainian temporary protection' && (await page.locator('.rm-situation').isVisible())
    && !(await isProfilePageOpen(page)) && await isFocusOnAnswersMenuButton(page)); }

// Download / load
{ await openAnswersMenu(page);
  const exportBox = await page.getByRole('button', { name: 'Export answers' }).boundingBox();
  const rowBoxes = await Promise.all(['Load answers', 'Forget my answers'].map((name) => page.getByRole('button', { name }).boundingBox()));
  const rowLeft = Math.min(...rowBoxes.map((box) => box.x));
  const rowRight = Math.max(...rowBoxes.map((box) => box.x + box.width));
  check('Export button spans the width of the Load + Forget row', Math.abs(exportBox.x - rowLeft) < 1 && Math.abs(exportBox.x + exportBox.width - rowRight) < 1,
    JSON.stringify({ exportBox, rowLeft, rowRight }));
  check('Load and Forget labels stay on one line', rowBoxes.every((box) => box.height < 2 * 44), JSON.stringify(rowBoxes.map((box) => box.height)));
  check('Export button is above the Load + Forget row', exportBox.y + exportBox.height <= Math.min(...rowBoxes.map((box) => box.y)));
  const exportStyle = await styleOf(page, '[data-focus-key="answers-export"]', 'backgroundColor', 'color');
  check('Export button is ink with white text in light mode', exportStyle.backgroundColor === INK_RGB && exportStyle.color === WHITE_RGB, JSON.stringify(exportStyle));
  const forgetStyle = await styleOf(page, '[data-focus-key="answers-forget"]', 'backgroundColor', 'color');
  const [forgetRed, forgetGreen] = rgbChannels(forgetStyle.backgroundColor);
  check('Forget button is red with white text', forgetRed > 150 && forgetGreen < 80 && forgetStyle.color === WHITE_RGB, JSON.stringify(forgetStyle));
  check('Forget button contrast is at least 4.5:1', contrastRatio(forgetStyle.backgroundColor, forgetStyle.color) >= MIN_TEXT_CONTRAST,
    contrastRatio(forgetStyle.backgroundColor, forgetStyle.color).toFixed(2)); }
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export answers' }).click()]);
check('download filename', download.suggestedFilename() === 'relocat-answers.json');
check('answers menu: Export closes it and focus returns to ⋯', !(await isAnswersMenuOpen(page)) && await isFocusOnAnswersMenuButton(page));
await openAnswersMenu(page);
await download.saveAs(ANSWERS_FILE);
fs.writeFileSync(BAD_FILE, '{"nope":1}');
await page.locator('.rm-answers-menu input[type=file]').setInputFiles(BAD_FILE);
// The import is asynchronous (file read), so wait for the notice instead of sampling once.
const badImportNoticeShown = await page.locator('.rm-notice-error').waitFor({ timeout: NOTICE_TIMEOUT_MS }).then(() => true, () => false);
check('bad import shows inline error', badImportNoticeShown, await page.locator('.rm-notice-error').textContent().catch(() => ''));

// Forget
await page.getByRole('button', { name: 'Forget my answers' }).click();
await page.getByRole('button', { name: 'Cancel' }).click();
check('cancel keeps answers', await hasCitizenship(page, 'UA'));
await page.getByRole('button', { name: 'Forget my answers' }).click();
await page.getByRole('button', { name: 'Forget', exact: true }).click();
check('forget clears answers and neutralises map', (await cls('Hungary')).includes('rm-status-neutral')
  && !(await hasCitizenship(page, 'UA')));
// TP was open, and without a citizenship it is locked, so Forgetting leaves it for the topic list and focuses the citizenship select (not ⋯).
check('answers menu: Forget closes it, leaves the locked topic for step 1 and focuses the citizenship select', !(await isAnswersMenuOpen(page)) && (await page.locator('.rm-step-label').innerText()).includes('STEP 1') && (await activeFocusKey(page)) === 'fact:citizenships');
await page.locator('.rm-answers-menu input[type=file]').setInputFiles(ANSWERS_FILE);
// The load is asynchronous (file read): the success notice appears together with the restored answers.
await page.locator('.rm-notice-ok').waitFor({ timeout: NOTICE_TIMEOUT_MS });
check('load restores answers: the citizenship is back', await hasCitizenship(page, 'UA'));
// The notice lives in the floating menu and goes when the menu closes, so it never pushes the card.
check('answers menu: the load notice shows in the open menu', await isAnswersMenuOpen(page) && await page.locator('.rm-answers-menu .rm-notice-ok').isVisible());
await page.keyboard.press('Escape');
check('answers menu: closing the menu clears the notice', !(await isAnswersMenuOpen(page)) && (await page.locator('.rm-notice-ok').count()) === 0);
// The load happened on the topic list (TP was left when the answers were forgotten); open it again to see the restored map.
await openTopicOnList(page, /Ukrainian temporary protection/);
check('load restores answers: the map colours again once the topic is opened', (await cls('Hungary')).includes('rm-status-ok'));

// Switching topics goes through "All topics" (the Topic dropdown was removed): step 2 again, the map recolours
{ const hungaryBefore = await cls('Hungary');
  await switchTopic(page, 'EU Blue Card');
  const hungaryAfter = await cls('Hungary');
  check('topic switch: All topics then EU Blue Card shows step 2 with the new topic', (await page.locator('.rm-step-label').innerText()).includes('STEP 2')
    && (await page.locator('.rm-wizard-title').innerText()) === 'EU Blue Card');
  check('topic switch: the map recolours for the new topic', hungaryAfter !== hungaryBefore, `${hungaryBefore} -> ${hungaryAfter}`);
  await switchTopic(page, 'Ukrainian temporary protection');
  check('topic switch: going back restores the first topic colours', (await cls('Hungary')) === hungaryBefore); }

// Shared answers fold: citizenships are asked on the topic list, so no topic's fold ever lists them. (The fold's own
// behaviour is covered by tests/js/rights_map/ui-shared-answers.test.mjs; its old browser example was the citizenship.)
{ await switchTopic(page, 'EU Blue Card'); // the only topic that does not use citizenship: the other two never listed it anyway
  check('shared answers fold (EU Blue Card): citizenships are answered but never listed as an answer the topic ignores',
    (await storedCitizenships(page)).length > 0 && (await page.locator('.rm-shared-row', { hasText: 'citizenship' }).count()) === 0);
  await switchTopic(page, 'Ukrainian temporary protection'); }

// Blue Card neutral prompt
await page.getByRole('button', { name: 'All topics' }).click();
check('result card: on step 1 (All topics) it shows only the place select, no result parts', await page.locator('.rm-result #rm-finder-select').isVisible()
  && await page.locator('.rm-result .rm-requirements-slot, .rm-result .rm-next-step-slot, .rm-result .rm-origin-slot, .rm-result .rm-tips-slot').evaluateAll((nodes) => nodes.every((node) => node.getBoundingClientRect().height === 0)));
await page.getByRole('button', { name: /EU Blue Card/ }).click();
await openAnswersMenu(page);
await page.getByRole('button', { name: 'Forget my answers' }).click();
await page.getByRole('button', { name: 'Forget', exact: true }).click();
// Untouched controls count as off / lowest, so Blue Card (slider + switch only) opens coloured with nothing stored.
check('Blue Card start state: no prompt, the map is coloured, no answer is stored', (await page.locator('.rm-prompt').count()) === 0
  && (await cls('Germany')).includes('rm-status-')
  && !(await page.evaluate(() => localStorage.getItem('relocat.factset.v1') ?? '')).includes('degree'));
check('Blue Card start state: the slider reads None and the job-offer switch is off', await factIsSet(page, 'degree', 'none') && await factIsSet(page, 'bc_job_offer', 'no'));
// The prompt counts only facts without a start value; the citizenship is set on step 1 first (the helper), so it is never in the count.
await page.getByRole('button', { name: 'All topics' }).click();
await openTopicOnList(page, /Ukrainian temporary protection/);
const missingPrompt = await page.locator('.rm-prompt').textContent();
{ const promptStyle = await styleOf(page, '.rm-prompt', 'backgroundColor', 'color', 'borderTopColor');
  check('missing-questions prompt is a slim status line: caveat ink, no box, no border', promptStyle.backgroundColor === TRANSPARENT_RGBA && promptStyle.color === CAVEAT_INK_RGB && (await styleOf(page, '.rm-prompt', 'borderTopWidth')).borderTopWidth === '0px', JSON.stringify(promptStyle)); }
// The prompt is a count only, on one line; the missing questions read "Not answered" where they are.
check('missing-questions prompt counts only the questions without a start value, and names none',
  // ua_military_obligation is start_unanswered, so it counts; the citizenship (set on step 1) does not.
  missingPrompt === 'Answer 1 more question', missingPrompt);
// Defaults are applied once per topic per page view (a visitor who forgot them must not get them back).
check('reopening Blue Card does not apply the defaults a second time', await (async () => {
  await page.getByRole('button', { name: 'All topics' }).click();
  await page.getByRole('button', { name: /EU Blue Card/ }).click();
  const storedFacts = await page.evaluate(() => localStorage.getItem('relocat.factset.v1') ?? '');
  const isStillUnanswered = !storedFacts.includes('degree') && !(await factIsSet(page, 'degree', 'uni'));
  await setFact(page, 'degree', 'uni');
  await setFact(page, 'bc_job_offer', 'no');
  return isStillUnanswered;
})());
check('touching a control stores its answer (and only then)', (await page.evaluate(() => localStorage.getItem('relocat.factset.v1') ?? '')).includes('degree'));
check('Blue Card opens with DE restricted', (await cls('Germany')).includes('rm-status-restricted'), await cls('Germany'));
{ const slider = sliderOf(page, 'degree');
  const field = page.locator('.rm-slider-field:has([data-focus-key="fact:degree"])');
  check('degree slider: native range 0..2, valuetext University, current name shown',
    (await slider.getAttribute('type')) === 'range' && (await slider.getAttribute('max')) === '2' && (await slider.getAttribute('aria-valuetext')) === 'University'
    && (await field.locator('.rm-slider-value').textContent()) === 'University'
    && (await field.locator('.rm-slider-stop-label').allTextContents()).join('|') === 'None|Vocational|University');
  await setFact(page, 'bc_job_offer', 'yes');
  await slider.focus();
  await page.keyboard.press('Home');
  check('degree slider: Home steps to None and the Blue Card result follows', (await slider.getAttribute('aria-valuetext')) === 'None'
    && !(await cls('Germany')).includes('rm-status-ok'), await cls('Germany'));
  // The badge sits on the title line left of the value, in a reserved slot, not over the University stop.
  const badge = field.locator('.rm-slider-gain-slot .rm-gain');
  check('degree slider: the +25 now badge is on the title line, once', (await badge.textContent()) === `+${BLUE_CARD_PARTICIPANTS} now`
    && (await field.locator('.rm-gain').count()) === 1, await field.locator('.rm-gain').allTextContents().then((texts) => texts.join('|')));
  const geometry = await field.evaluate((root) => {
    const rect = (selector) => root.querySelector(selector).getBoundingClientRect();
    const [gain, value, range] = [rect('.rm-gain'), rect('.rm-slider-value'), rect('.rm-slider')];
    return { gainCentre: gain.top + gain.height / 2, valueCentre: value.top + value.height / 2, gainRight: gain.right, valueLeft: value.left, valueRight: value.right, gainBottom: gain.bottom, rangeTop: range.top };
  });
  check('degree slider: the badge shares the value\'s line, left of it, above the track',
    Math.abs(geometry.gainCentre - geometry.valueCentre) <= LAYOUT_TOLERANCE_PX * 4 && geometry.gainRight <= geometry.valueLeft + LAYOUT_TOLERANCE_PX && geometry.gainBottom <= geometry.rangeTop + LAYOUT_TOLERANCE_PX, JSON.stringify(geometry));
  await page.keyboard.press('ArrowRight');
  check('degree slider: ArrowRight steps one stop (None to Vocational)', (await slider.getAttribute('aria-valuetext')) === `Vocational, next: University +${BLUE_CARD_PARTICIPANTS} now`);
  await page.keyboard.press('ArrowRight');
  check('degree slider: University opens the Blue Card countries and the badge leaves',
    (await slider.getAttribute('aria-valuetext')) === 'University' && (await cls('Germany')).includes('rm-status-ok')
    && (await page.locator('.rm-country.rm-status-ok').count()) === BLUE_CARD_PARTICIPANTS && (await field.locator('.rm-gain').count()) === 0);
  check('degree slider keeps keyboard focus after the re-render', (await activeFocusKey(page)) === 'fact:degree', String(await activeFocusKey(page)));
  await setFact(page, 'bc_job_offer', 'no'); }
const jobOfferBadge = await switchGain(page, 'bc_job_offer').textContent();
check(`job-offer switch shows +${BLUE_CARD_PARTICIPANTS} now while off`, jobOfferBadge === `+${BLUE_CARD_PARTICIPANTS} now`, jobOfferBadge);
{ const jobOffer = switchOf(page, 'bc_job_offer');
  const beforeToggle = { role: await jobOffer.getAttribute('role'), checked: await jobOffer.getAttribute('aria-checked') };
  await jobOffer.focus();
  await page.keyboard.press('Space');
  const afterToggle = await jobOffer.getAttribute('aria-checked');
  check('job-offer switch: role=switch, off to start, Space turns it on and the +N now badge leaves',
    beforeToggle.role === 'switch' && beforeToggle.checked === 'false' && afterToggle === 'true' && (await switchGain(page, 'bc_job_offer').count()) === 0,
    JSON.stringify({ beforeToggle, afterToggle }));
  check('job-offer switch keeps keyboard focus after the re-render', (await activeFocusKey(page)) === 'fact:bc_job_offer', String(await activeFocusKey(page))); }
const blueCardOkNames = ['France', 'Poland', 'Sweden', 'Germany'];
const blueCardOkClasses = await Promise.all(blueCardOkNames.map(cls));
check('Blue Card with a job offer colours the 24 added countries and DE ok', blueCardOkClasses.every((value) => value.includes('rm-status-ok')), blueCardOkClasses.join(' | '));
check('Blue Card keeps Denmark blocked and Switzerland no card', (await cls('Denmark')).includes('rm-status-blocked') && (await cls('Switzerland')).includes('rm-status-na'));
{ const summary = (await page.locator('.rm-result-summary').innerText()).trim();
  const okCount = await page.locator('.rm-country.rm-status-ok').count();
  check('result card: Blue Card summary equals the number of open countries on the map', summary === `${okCount} countries open to you` && okCount === BLUE_CARD_PARTICIPANTS, `${summary} / ${okCount}`); }
await page.screenshot({ path: `${SHOTS}/desktop-bluecard-map.png` });
await setFact(page, 'bc_job_offer', 'no'); // back to the default the later checks expect

// Next-step box in the result card (country lever, authority requirement, Find help link)
{ const nextStepBox = page.locator('.rm-result .rm-next-step');
  check('next step: Blue Card without a job offer names the +25 countries lever',
    (await nextStepBox.count()) === 1 && (await nextStepBox.innerText()).includes(`Binding job offer above the salary threshold (I have it): +${BLUE_CARD_PARTICIPANTS} countries`),
    await nextStepBox.allInnerTexts().then((texts) => texts.join('|')));
  await setFact(page, 'bc_job_offer', 'yes');
  check('next step: the box leaves once no lever opens more countries', (await page.locator('.rm-result .rm-next-step').count()) === 0);
  await setFact(page, 'bc_job_offer', 'no'); }
if (!shouldSkipGroup('next step: Find help link follows the page shell')) {
  const FIND_HELP_PATH = '/help/';
  const helpPageFor = async (findHelpUrl, colorScheme = 'light') => {
    const helpContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme });
    const helpPage = await helpContext.newPage();
    await helpPage.route('**/map/', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/data-find-help-url="[^"]*"/, `data-find-help-url="${findHelpUrl}"`);
      await route.fulfill({ response, body });
    });
    await helpPage.goto(`${BASE}/map/`);
    await helpPage.waitForSelector('.rm-country');
    await helpPage.getByRole('button', { name: /EU Blue Card/ }).click();
    return { helpPage, helpContext };
  };
  const withHelp = await helpPageFor(FIND_HELP_PATH);
  const helpLink = withHelp.helpPage.locator('.rm-next-step a.rm-button-ink');
  check('next step: Find help links to the help page when the shell carries its URL',
    (await helpLink.count()) === 1 && (await helpLink.innerText()) === 'Find help' && (await helpLink.getAttribute('href')) === FIND_HELP_PATH);
  await withHelp.helpContext.close();
  // The link is a button (a.rm-button-ink): its label must use the button ink, not the site link colour.
  for (const colorScheme of ['light', 'dark']) {
    const themed = await helpPageFor(FIND_HELP_PATH, colorScheme);
    const linkStyle = await styleOf(themed.helpPage, '.rm-next-step a.rm-button-ink', 'color', 'backgroundColor');
    check(`next step (${colorScheme}): the Find help label has at least 4.5:1 contrast on its button`,
      contrastRatio(linkStyle.color, linkStyle.backgroundColor) >= MIN_TEXT_CONTRAST, JSON.stringify(linkStyle));
    await themed.helpContext.close();
  }
  const withoutHelp = await helpPageFor('');
  check('next step: no Find help link when the host page supplies no help link',
    (await withoutHelp.helpPage.locator('.rm-next-step').count()) === 1 && (await withoutHelp.helpPage.locator('.rm-next-step a').count()) === 0);
  await withoutHelp.helpContext.close();
  const authorityPage = await helpPageFor(FIND_HELP_PATH);
  await authorityPage.helpPage.getByRole('button', { name: 'All topics' }).click();
  await openTopicOnList(authorityPage.helpPage, /Naturalisation/);
  // The other requirements are met so the identity requirement is the first one not yet met.
  await setFact(authorityPage.helpPage, 'german', 'B1');
  await setFact(authorityPage.helpPage, 'de_nat_test', 'yes');
  await setFact(authorityPage.helpPage, 'de_own_livelihood', 'yes');
  await setFact(authorityPage.helpPage, 'passport', 'expired');
  const authorityBox = authorityPage.helpPage.locator('.rm-result .rm-next-step');
  check('next step: an expired passport in naturalisation names the identity requirement and its note',
    (await authorityBox.count()) === 1 && (await authorityBox.innerText()).includes('Next step · Clarified identity and nationality')
    && (await authorityBox.innerText()).includes('passport expired, see tips'), await authorityBox.allInnerTexts().then((texts) => texts.join('|')));
  await authorityPage.helpContext.close(); }

// Zoom + detail layers
await page.getByRole('button', { name: 'All topics' }).click();
await ensureUkrainianCitizenship(page);
await openTopicOnList(page, /Ukrainian temporary protection/);
const before = requests.length;
for (let i = 0; i < 6; i += 1) await page.getByRole('button', { name: 'Zoom in' }).click();
await page.waitForTimeout(1500);
const zoomRequests = requests.slice(before);
check('zoom triggers admin1 requests', zoomRequests.some((u) => u.includes('/admin1/')), zoomRequests.length + ' reqs');
check('city dots appear', (await page.locator('.rm-city').count()) > 0, String(await page.locator('.rm-city').count()));
check('level class set', /rm-level-[12]/.test(await page.locator('.rm-svg').getAttribute('class')));
await page.screenshot({ path: `${SHOTS}/desktop-zoomed.png` });
for (let i = 0; i < 20; i += 1) await page.getByRole('button', { name: 'Zoom in' }).click();
await page.mouse.move(900, 400); for (let i = 0; i < 10; i += 1) await page.mouse.wheel(0, -600);
await page.waitForTimeout(300);
const deepWidth = Number((await page.locator('.rm-svg').getAttribute('viewBox')).split(' ')[2]);
await page.getByRole('button', { name: 'Reset view' }).click();
await page.waitForTimeout(200);
const initialWidth = Number((await page.locator('.rm-svg').getAttribute('viewBox')).split(' ')[2]);
check('max zoom-in stops at initial x MAX_ZOOM_IN_FRACTION', deepWidth >= initialWidth * MAX_ZOOM_IN_FRACTION * 0.99 && deepWidth < initialWidth * 0.15, `${deepWidth.toFixed(2)} vs ${(initialWidth * MAX_ZOOM_IN_FRACTION).toFixed(2)}`);
check('reset returns to level 0', (await page.locator('.rm-svg').getAttribute('class')).includes('rm-level-0'));
const viewBoxBefore = await page.locator('.rm-svg').getAttribute('viewBox');
await page.mouse.move(900, 400);
await page.mouse.wheel(0, -400);
await page.waitForTimeout(200);
check('wheel zoom changes viewBox', (await page.locator('.rm-svg').getAttribute('viewBox')) !== viewBoxBefore);
const viewBoxZoomed = await page.locator('.rm-svg').getAttribute('viewBox');
await page.mouse.move(900, 400); await page.mouse.down(); await page.mouse.move(800, 350, { steps: 6 }); await page.mouse.up();
check('drag pans viewBox', (await page.locator('.rm-svg').getAttribute('viewBox')) !== viewBoxZoomed);
check('drag did not select a country', (await page.locator('.rm-country-place').isHidden()));
await page.getByRole('button', { name: 'Reset view' }).click();

// Main screenshot state: TP, HU selected
await setFact(page, 'ua_military_obligation', 'yes');
await setFact(page, 'ua_holds_tp', 'no');
await setFact(page, 'ua_exit_proof', 'no');
await page.selectOption('#rm-finder-select', 'HU');
await page.waitForTimeout(300);
await page.screenshot({ path: `${SHOTS}/desktop-1440x900.png` });

// Phone

const phone = await browser.newContext({ viewport: { width: PHONE_WIDTH, height: 844 }, hasTouch: true });
const mobile = await phone.newPage();
mobile.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleProblems.push(`mobile ${m.type()}: ${m.text()}`); });
mobile.on('request', (r) => requests.push(r.url()));
await mobile.goto(`${BASE}/map/`);
await mobile.waitForSelector('.rm-country');
{ const r = await fitReport(mobile, true);
  check('phone initial view: FI inside map area', r.fi, JSON.stringify(r.area) + ' FI ' + JSON.stringify(r.fiBox));
  check('phone initial view: PT mainland inside', r.ptMainland, JSON.stringify(r.ptBox)); }
await mobile.screenshot({ path: `${SHOTS}/phone-step1.png` });
{ const pill = mobile.locator('.rm-pill-privacy');
  await pill.click();
  const box = await mobile.locator('#rm-privacy-panel').boundingBox();
  check('phone: privacy panel is open and fits the screen width', (await pill.getAttribute('aria-expanded')) === 'true' && box !== null
    && box.x >= 0 && box.x + box.width <= PHONE_WIDTH, JSON.stringify(box));
  await mobile.screenshot({ path: `${SHOTS}/phone-privacy-panel.png` });
  await mobile.keyboard.press('Escape'); }
await ensureUkrainianCitizenship(mobile);
await openTopicOnList(mobile, /Ukrainian temporary protection/);
await showSheetView(mobile, 'answers'); // a topic with every required question answered opens on the result
for (const [id, code] of [['ua_military_obligation', 'yes'], ['ua_holds_tp', 'no'], ['ua_exit_proof', 'no']]) {
  await setFact(mobile, id, code);
}
await mobile.waitForTimeout(300);
await mobile.screenshot({ path: `${SHOTS}/phone-390x844.png` });
{ const barBox = await mobile.locator('.rm-back-row').boundingBox();
  const wizardBox = await mobile.locator('.rm-wizard').boundingBox();
  check('phone: Back link and ⋯ fit inside the answers card', barBox !== null && barBox.x >= wizardBox.x && barBox.x + barBox.width <= wizardBox.x + wizardBox.width, JSON.stringify({ barBox, wizardBox }));
  await checkHeaderLine(mobile, 'phone topic answers', ...TOPIC_ANSWERS_LINE);
  await mobile.getByRole('button', { name: ANSWERS_MENU_NAME }).click();
  const menuBox = await mobile.locator('.rm-answers-menu').boundingBox();
  check('phone: ⋯ opens the menu inside the card width', menuBox !== null && menuBox.x + menuBox.width <= PHONE_WIDTH, JSON.stringify(menuBox));
  await mobile.keyboard.press('Escape');
  check('phone: Escape closes the menu and focus returns to ⋯', !(await isAnswersMenuOpen(mobile)) && await isFocusOnAnswersMenuButton(mobile)); }
await setFact(mobile, 'passport', 'valid');
await mobile.locator('.rm-month-input').fill('03/2028');
{ const phoneFit = await mobile.locator('.rm-month-input').evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
  check('phone: passport date input is not truncated', phoneFit.scrollWidth <= phoneFit.clientWidth, JSON.stringify(phoneFit)); }
await mobile.screenshot({ path: `${SHOTS}/phone-step2-passport.png` });
await setFact(mobile, 'passport', 'expired');
// The finder is hidden on a phone (the map is the way in); force drives the hidden select as a setup shortcut.
await mobile.selectOption('#rm-finder-select', 'HU', { force: true });
await mobile.waitForTimeout(300);
await mobile.waitForTimeout(300);
{ const r = await fitReport(mobile, true);
  check('phone with sheet open: FI inside area above sheet', r.fi, JSON.stringify(r.area) + ' FI ' + JSON.stringify(r.fiBox)); }
{ const hits = await privacyPanelHits(mobile);
  check('phone: privacy panel is above the finder and detail sheet', hits.titleOnTop && hits.overlapOnTop, JSON.stringify(hits)); }
check('phone detail card takes the wizard card\'s place in the page flow',
  await mobile.locator('.rm-result').isVisible() && await mobile.evaluate(() => getComputedStyle(document.querySelector('.rm-result')).position === 'static'));
await mobile.screenshot({ path: `${SHOTS}/phone-sheet-open.png` });


// Phone first view: a visitor with no stored answer opens a topic on the answers, even when every required
// fact has a start value; after one stored answer, reopening opens on the result. The pill's second
// separator is not drawn (it stays in the accessible name), also on the narrowest screen.
{ const firstVisitContext = await browser.newContext({ viewport: { width: PHONE_WIDTH, height: 844 }, hasTouch: true });
  const fresh = await firstVisitContext.newPage();
  await fresh.goto(`${BASE}/map/`);
  await fresh.waitForSelector('.rm-country');
  await fresh.getByRole('button', { name: /EU Blue Card/ }).click();
  check('phone first visit: a fresh Blue Card opens on the answers', (await currentSheetView(fresh)) === 'answers');
  await setFact(fresh, 'bc_job_offer', 'yes');
  await fresh.getByRole('button', { name: 'All topics' }).click();
  await fresh.getByRole('button', { name: /EU Blue Card/ }).click();
  check('phone return visit: after one stored answer Blue Card opens on the result', (await currentSheetView(fresh)) === 'result');
  await fresh.screenshot({ path: `${SHOTS}/phone-pill-bluecard-result.png` });
  const narrowestPhoneWidth = 320;
  await fresh.setViewportSize({ width: narrowestPhoneWidth, height: 844 });
  await fresh.waitForTimeout(SETTLE_MS);
  const pillLayout = await fresh.locator('.rm-sheet-pill').evaluate((pill) => {
    const separator = pill.querySelector('.rm-visually-hidden');
    const rect = (element) => element.getBoundingClientRect();
    return { separatorWidth: separator ? rect(separator).width : Infinity, pillHeight: rect(pill).height, overflow: pill.scrollWidth - pill.clientWidth,
      actionTop: rect(pill.querySelector('.rm-sheet-pill-action')).top, topicTop: rect(pill.querySelector('.rm-sheet-pill-topic')).top };
  });
  check('phone 320: the pill shows no dangling separator, does not overflow, and stays on one line',
    pillLayout.separatorWidth <= 1 && pillLayout.overflow <= 0 && Math.abs(pillLayout.actionTop - pillLayout.topicTop) <= 2, JSON.stringify(pillLayout));
  await fresh.screenshot({ path: `${SHOTS}/phone-320-pill.png` });
  await firstVisitContext.close(); }

// Phone header at 360x740: logo, Support pill and menu button fit on one line; the links live in the menu.
if (!shouldSkipGroup('phone header at 360x740')) { const narrowContext = await browser.newContext({ viewport: NARROW_PHONE, hasTouch: true });
  const narrow = await narrowContext.newPage();
  await narrow.goto(`${BASE}/map/`);
  const boxes = await narrow.evaluate(() => ['.top .logo', '.top .nav-support', '.top .nav-menu > summary']
    .map((selector) => [...document.querySelectorAll(selector)].filter((el) => el.offsetParent !== null)
      .map((el) => { const r = el.getBoundingClientRect(); return { selector, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; })).flat());
  const sameLine = boxes.length === 3 && boxes.every((b) => b.top < boxes[0].bottom && b.bottom > boxes[0].top);
  check('phone 360: logo, Support pill and menu button share one line', sameLine, JSON.stringify(boxes));
  const barLinksShown = await narrow.locator('.top .nav-links').isVisible();
  check('phone 360: the desktop link bar is hidden', !barLinksShown, String(barLinksShown));
  await narrow.locator('.top').screenshot({ path: `${SHOTS}/phone-header-360x740.png` });
  const overflow = await narrow.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('phone 360: no horizontal overflow', overflow <= 0, String(overflow));
  const headerOverflow = await narrow.locator('.top .wrap').evaluate((el) => el.scrollWidth - el.clientWidth);
  check('phone 360: header content does not overflow its bar', headerOverflow <= 0, String(headerOverflow));
  await narrow.locator('.top .nav-menu > summary').click();
  check('phone 360: the menu button opens the menu', await narrow.locator('.top .nav-menu').evaluate((el) => el.open));
  const menuLinks = await narrow.locator('.top .nav-menu-links a:visible').allTextContents();
  check('phone 360: the menu lists Rights map and Why Relocat?', JSON.stringify(menuLinks.map((text) => text.trim())) === JSON.stringify(['Rights map', 'Why Relocat?']), menuLinks.join(' | '));
  check('phone 360: the open menu panel is on top at the screen centre', await narrow.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.nav-menu-panel')));
  await narrow.screenshot({ path: `${SHOTS}/phone-header-menu-open-360x740.png` });
  await narrow.keyboard.press('Escape');
  check('phone 360: Escape closes the menu', await narrow.locator('.top .nav-menu').evaluate((el) => !el.open));
  check('phone 360: focus returns to the menu button after Escape', await narrow.evaluate(() => document.activeElement === document.querySelector('.nav-menu > summary')));
  await narrowContext.close(); }

// Tab order: topbar -> wizard -> map -> finder/legend -> detail
const tabPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
tabPage.on('request', (r) => requests.push(r.url()));
await tabPage.goto(`${BASE}/map/`);
await tabPage.waitForSelector('.rm-country');
await ensureUkrainianCitizenship(tabPage);
await openTopicOnList(tabPage, /Ukrainian temporary protection/);
for (const [id, code] of [['ua_military_obligation', 'yes'], ['ua_holds_tp', 'no'], ['ua_exit_proof', 'no']]) {
  await setFact(tabPage, id, code);
}
await tabPage.selectOption('#rm-finder-select', 'HU');
// The click sets the Tab starting point: the site header on the site page. The static demo has no site
// header, so it starts from the Rights map bar, which is the first thing on that page.
const tabStartPoint = IS_STATIC_SHELL ? tabPage.locator('.rm-topbar') : tabPage.locator('body');
await tabStartPoint.click({ position: { x: 5, y: 5 } });
await tabPage.evaluate(() => document.activeElement?.blur());
const regionOrder = [];
let firstResultStopId = null;
for (let i = 0; i < 160; i += 1) {
  await tabPage.keyboard.press('Tab');
  const { region, id } = await tabPage.evaluate(() => {
    const el = document.activeElement;
    const rootEl = document.getElementById('rights-map');
    const at = (name) => ({ region: name, id: el.id });
    // The footer's button sits after the map root in the page, so it is recognised before the outside test.
    if (el?.closest('.rm-site-links-button')) return at('site links');
    if (!el || !rootEl.contains(el)) return { region: 'outside', id: '' };
    if (el.closest('.rm-topbar')) return at('topbar');
    if (el.closest('.rm-wizard')) return at('wizard');
    if (el.closest('.rm-finder-cluster')) return at('finder');
    if (el.closest('.rm-result')) return at('detail');
    if (el.closest('.rm-map')) return at('map');
    return at('other');
  });
  if (region === 'detail' && firstResultStopId === null) firstResultStopId = id;
  if (regionOrder.at(-1) !== region) regionOrder.push(region);
  if (region === 'outside' && regionOrder.length > 2) break;
}
// The "Site links" button is the first stop after the map root; it is the site footer's, not a map region, so it is
// kept out of the region order and pinned separately.
const mapRegionOrder = regionOrder.filter((r) => r !== 'outside' && r !== 'site links').join('>');
check('tab order topbar>wizard>map>result', mapRegionOrder === 'wizard>map>detail' || mapRegionOrder === 'topbar>wizard>map>detail', regionOrder.join('>'));
check('tab order: the "Site links" button comes after the result card', IS_STATIC_SHELL || regionOrder.indexOf('site links') > regionOrder.indexOf('detail'), regionOrder.join('>'));
check('tab order: the place select is the first stop in the result card', firstResultStopId === 'rm-finder-select', String(firstResultStopId));
const ringSizes = await tabPage.evaluate(() => ['Malta', 'Luxembourg', 'Liechtenstein'].map((n) => {
  const r = document.querySelector(`.rm-ring-hit[aria-label^="${n}:"]`).getBoundingClientRect();
  return `${n} ${r.width.toFixed(1)}x${r.height.toFixed(1)}`;
}));
check('MT/LU/LI hit targets >= 44x44 px', ringSizes.every((t) => { const [w, h] = t.split(' ')[1].split('x').map(Number); return w >= 43.9 && h >= 43.9; }), ringSizes.join(', '));
const ringTarget = tabPage.locator('.rm-ring-hit[aria-label^="Malta"]');
await ringTarget.focus();
await tabPage.keyboard.press('Space');
check('micro-state ring is focusable and selects on Space', (await tabPage.locator('.rm-country-place').textContent()).includes('Malta'));
check('detail heading focused after selection', await tabPage.evaluate(() => document.activeElement?.tagName === 'H2' && document.activeElement.closest('.rm-result') !== null));

const focusStyle = await tabPage.evaluate(() => { const b = document.querySelector('.rm-switch'); b.focus(); return getComputedStyle(b).outlineStyle + ' ' + getComputedStyle(b).outlineWidth; });
check('visible focus ring on buttons', /solid 3px/.test(focusStyle), focusStyle);
const smallTargets = await tabPage.evaluate(() => [...document.querySelectorAll('#rights-map button, #rights-map select, #rights-map input:not([type=file]), #rights-map a.rm-button')]
  .filter((e) => e.offsetParent !== null).map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5 || r.width < 43.5).map(([e]) => e.className + ':' + e.textContent.slice(0, 20)));
check('touch targets >= 44px', smallTargets.length === 0, smallTargets.join(' | '));
// Pinch (synthetic two-pointer sequence)
const pinchBefore = (await tabPage.locator('.rm-svg').getAttribute('viewBox')).split(' ').map(Number)[2];
await tabPage.evaluate(() => {
  const svg = document.querySelector('.rm-svg');
  const fire = (type, id, x, y) => svg.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch' }));
  fire('pointerdown', 1, 700, 450); fire('pointerdown', 2, 800, 450);
  fire('pointermove', 2, 900, 450); fire('pointermove', 2, 1000, 450);
  fire('pointerup', 2, 1000, 450); fire('pointerup', 1, 700, 450);
});
const pinchAfter = (await tabPage.locator('.rm-svg').getAttribute('viewBox')).split(' ').map(Number)[2];
check('pinch out zooms in', pinchAfter < pinchBefore, `${pinchBefore} -> ${pinchAfter}`);

// Export completeness: every answered fact of every topic (profile, topic facts, the passport month) and nothing else
{ const exportRules = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
  const exportPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  exportPage.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleProblems.push(`export ${m.type()}: ${m.text()}`); });
  await exportPage.goto(`${BASE}/map/`);
  await exportPage.waitForSelector('.rm-country');
  const answered = {};
  const answer = async (id, code) => { await setFact(exportPage, id, code); answered[id] = code; };
  await openTopicOnList(exportPage, /Ukrainian temporary protection/);
  await editOnTopicList(exportPage, 'Ukrainian temporary protection', async () => {
    await citizenshipSelect(exportPage).selectOption('BY');
  });
  // The helper chose Ukraine on step 1 (the topic is locked without one); Belarus is added to it.
  answered.citizenships = ['UA', 'BY'];
  for (const [id, code] of [['ua_military_obligation', 'no'], ['ua_holds_tp', 'yes'], ['ua_exit_proof', 'yes'], ['apostille', 'yes'], ['passport', 'valid']]) await answer(id, code);
  await exportPage.locator('.rm-month-input').fill('06/2027');
  await exportPage.getByRole('button', { name: 'Save date' }).click();
  answered.passport_until = '2027-06';
  await exportPage.getByRole('button', { name: 'All topics' }).click();
  await exportPage.getByRole('button', { name: /EU Blue Card/ }).click();
  for (const [id, code] of [['degree', 'voc'], ['german', 'B1'], ['bc_job_offer', 'yes']]) await answer(id, code);
  const [exported] = await Promise.all([exportPage.waitForEvent('download'), openAnswersMenu(exportPage).then(() => exportPage.getByRole('button', { name: 'Export answers' }).click())]);
  const exportedJson = JSON.parse(fs.readFileSync(await exported.path(), 'utf8'));
  const missing = Object.entries(answered).filter(([id, code]) => JSON.stringify(exportedJson.facts[id]) !== JSON.stringify(code)).map(([id]) => id);
  check('export lists every answered fact of both topics with its value (incl. passport_until)', missing.length === 0, `missing/wrong: ${missing.join(',')}`);
  check('export sets fact_schema to the rules version', exportedJson.fact_schema === exportRules.fact_schema, String(exportedJson.fact_schema));
  const topicDefaults = exportRules.topics.filter((topic) => ['ua-tp', 'eu-blue-card'].includes(topic.id)).flatMap((topic) => Object.keys(topic.defaults ?? {}));
  const unexpected = Object.keys(exportedJson.facts).filter((id) => !(id in answered) && !topicDefaults.includes(id));
  check('export holds nothing but answers and the defaults of the opened topics', unexpected.length === 0
    && Object.keys(exportedJson).sort().join() === 'fact_schema,facts', unexpected.join(',')); }

// Geo failure: finder still works, map says so, Retry recovers
const failContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const failPage = await failContext.newPage();
await failPage.route('**/static/geo/**', (route) => route.abort());
await failPage.goto(`${BASE}/map/`);
await failPage.waitForSelector('.rm-map-message button');
check('geo failure shows message + Retry', (await failPage.locator('.rm-map-message').textContent()).includes('Map could not be loaded'));
// The place select lives in the result card, which opens with a topic.
await openTopicOnList(failPage, /Ukrainian temporary protection/);
check('finder list works without geo', (await failPage.locator('#rm-finder-select option').count()) === 40);
await failPage.selectOption('#rm-finder-select', 'HU');
check('detail card opens without geo', (await failPage.locator('.rm-country-place').textContent()).includes('Hungary'));
await failPage.unroute('**/static/geo/**');
await failPage.locator('.rm-map-message button').click();
await failPage.waitForSelector('.rm-country');
check('Retry loads the map', (await failPage.locator('.rm-country').count()) === EXPECTED_COUNTRY_PATHS);

// Rules failure: banner + Retry
const rulesPage = await (await browser.newContext()).newPage();
await rulesPage.route('**/data/rules.v1.json*', (route) => route.abort());
await rulesPage.goto(`${BASE}/map/`);
await rulesPage.waitForSelector('.rm-banner');
check('rules failure shows banner', (await rulesPage.locator('.rm-banner').textContent()).includes('Rules could not be loaded.'));
check('no colours on rules failure', (await rulesPage.locator('.rm-country').count()) === 0);
await rulesPage.unroute('**/data/rules.v1.json*');
await rulesPage.locator('.rm-banner button').click();
await rulesPage.waitForSelector('.rm-country');
check('rules Retry recovers', true);

// Module import failure: Retry must ask the server again under a fresh URL (a failed dynamic
// import is cached per URL), and the first attempt must keep the plain ?v= URL.
const moduleContext = await browser.newContext();
const modulePage = await moduleContext.newPage();
const moduleUrls = [];
modulePage.on('request', (r) => { if (r.url().includes('/ui-topbar.js')) moduleUrls.push(r.url()); });
await modulePage.route('**/ui-topbar.js*', (route) => route.abort());
await modulePage.goto(`${BASE}/map/`);
await modulePage.waitForSelector('.rm-banner');
await modulePage.unroute('**/ui-topbar.js*');
await modulePage.locator('.rm-banner button').click();
await modulePage.waitForSelector('.rm-country');
check('module retry uses a fresh URL and recovers',
  moduleUrls.length === 2 && !moduleUrls[0].includes('retry=') && moduleUrls[1].includes('&retry=1'), moduleUrls.join(' | '));

// Non-persistent storage notice
const memoryPage = await (await browser.newContext()).newPage();
await memoryPage.addInitScript(() => {
  Storage.prototype.setItem = () => { throw new DOMException('blocked', 'QuotaExceededError'); };
});
await memoryPage.goto(`${BASE}/map/`);
await memoryPage.waitForSelector('.rm-country');
check("non-persistent notice shown", (await memoryPage.locator('.rm-pill-warning').textContent()).includes("won't be remembered"));

// Theme: the page follows the host page's theme tokens (demo/demo.css in the public demo) in both ways the host decides it
const THEME_STORAGE_KEY = 'relocat-theme';
const MIN_GRAPHIC_CONTRAST = 3;
const MIN_STATUS_LIGHTNESS_RATIO = 1.3;
const OPAQUE_STATUSES = ['rm-status-ok', 'rm-status-restricted', 'rm-status-blocked', 'rm-status-na', 'rm-status-origin'];
const FILLED_STATUSES = ['rm-status-ok', 'rm-status-restricted', 'rm-status-blocked'];
const SEA_SELECTOR = '.rm-svg';

const openThemedMap = async (contextOptions, storedTheme) => {
  const themedContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...contextOptions });
  const themed = await themedContext.newPage();
  themed.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleProblems.push(`theme ${m.type()}: ${m.text()}`); });
  if (storedTheme) await themed.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_STORAGE_KEY, storedTheme]);
  await themed.goto(`${BASE}/map/`);
  await themed.waitForSelector('.rm-country');
  return themed;
};
/** Opens the Ukrainian TP topic and selects Hungary, so the card, the legend and the detail card are all on screen. */
const showTopicWithHungary = async (pg) => {
  await ensureUkrainianCitizenship(pg);
  await openTopicOnList(pg, /Ukrainian temporary protection/);
  await pg.selectOption('#rm-finder-select', 'HU');
  await pg.waitForTimeout(SETTLE_MS);
};
/** Colours a status badge gets, measured on a probe element built with DOM calls. */
const probeBadge = (pg, statusClass) => pg.evaluate((statusName) => {
  const probe = document.createElement('span');
  probe.className = `rm-badge ${statusName}`;
  document.querySelector('.rm-root').append(probe);
  const computed = getComputedStyle(probe);
  const result = { color: computed.color, background: computed.backgroundColor };
  probe.remove();
  return result;
}, statusClass);
const countryFill = (pg, statusClass) => pg.evaluate((statusName) => {
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  probe.setAttribute('class', `rm-country ${statusName}`);
  document.querySelector('.rm-layer-covered').append(probe);
  const { fill } = getComputedStyle(probe);
  probe.remove();
  return fill;
}, statusClass);
const hatchFills = (pg) => pg.evaluate(() => ['.rm-hatch-base', '.rm-hatch-stripe'].map((selector) => getComputedStyle(document.querySelector(selector)).fill));

/** Every dark-mode assertion for one way of turning the dark theme on; `label` names the mode. */
const checkDarkTheme = async (pg, label) => {
  await showTopicWithHungary(pg);
  const wizard = await styleOf(pg, '.rm-wizard', 'backgroundColor');
  const sea = await styleOf(pg, SEA_SELECTOR, 'backgroundColor');
  const exportStyle = await styleOf(pg, '[data-focus-key="answers-export"]', 'backgroundColor', 'color');
  check(`${label}: wizard card is the dark site surface`, rgbChannels(wizard.backgroundColor).join() === rgbChannels(DARK_CARD_RGB).join(), wizard.backgroundColor);
  check(`${label}: the sea is dark`, sea.backgroundColor === DARK_SEA_RGB, sea.backgroundColor);
  check(`${label}: Export button is brand yellow with dark text`, exportStyle.backgroundColor === BRAND_RGB && exportStyle.color === BRAND_INK_RGB, JSON.stringify(exportStyle));
  const onTrack = await styleOf(pg, ON_SWITCH_TRACK_SELECTOR, 'backgroundColor');
  const onThumb = await styleOf(pg, ON_SWITCH_THUMB_SELECTOR, 'backgroundColor');
  check(`${label}: an on switch is brand yellow with a dark thumb`, onTrack.backgroundColor === BRAND_RGB && onThumb.backgroundColor === BRAND_INK_RGB, JSON.stringify({ onTrack, onThumb }));
  const bodyText = await styleOf(pg, '.rm-wizard .rm-fact-legend', 'color');
  const forget = await styleOf(pg, '[data-focus-key="answers-forget"]', 'backgroundColor', 'color');
  const legendText = await styleOf(pg, '.rm-legend-item', 'color');
  const legendBox = await styleOf(pg, '.rm-legend', 'backgroundColor');
  const ratios = {
    'card body text': contrastRatio(wizard.backgroundColor, bodyText.color),
    'Export text': contrastRatio(exportStyle.backgroundColor, exportStyle.color),
    'Forget text': contrastRatio(forget.backgroundColor, forget.color),
    'legend labels': contrastRatio(legendBox.backgroundColor, legendText.color),
  };
  for (const status of OPAQUE_STATUSES) { const badge = await probeBadge(pg, status); ratios[`${status} badge`] = contrastRatio(badge.background, badge.color); }
  const [hatchLight, hatchDark] = await hatchFills(pg);
  const unknownInk = (await probeBadge(pg, 'rm-status-unknown')).color;
  ratios['unknown badge on light stripe'] = contrastRatio(hatchLight, unknownInk);
  ratios['unknown badge on dark stripe'] = contrastRatio(hatchDark, unknownInk);
  const weak = Object.entries(ratios).filter(([, ratio]) => ratio < MIN_TEXT_CONTRAST).map(([name, ratio]) => `${name} ${ratio.toFixed(2)}`);
  check(`${label}: text contrast is at least 4.5:1 (card, Export, Forget, legend, every status badge)`, weak.length === 0,
    weak.join('; ') || Object.entries(ratios).map(([name, ratio]) => `${name} ${ratio.toFixed(1)}`).join('; '));
  const fills = await Promise.all(FILLED_STATUSES.map((status) => countryFill(pg, status)));
  const lightness = fills.map(relativeLuminance);
  const pairRatios = [[0, 1], [0, 2], [1, 2]].map(([first, second]) => contrastRatio(fills[first], fills[second]));
  check(`${label}: ok, restricted and blocked differ in lightness, not only hue`, pairRatios.every((ratio) => ratio >= MIN_STATUS_LIGHTNESS_RATIO),
    `${fills.join(' ')} L=${lightness.map((value) => value.toFixed(3)).join('/')} pairs=${pairRatios.map((ratio) => ratio.toFixed(2)).join('/')}`);
  const seaContrasts = fills.map((fill) => contrastRatio(fill, sea.backgroundColor));
  check(`${label}: ok, restricted and blocked stand out from the sea (3:1)`, seaContrasts.every((ratio) => ratio >= MIN_GRAPHIC_CONTRAST), seaContrasts.map((ratio) => ratio.toFixed(2)).join('/'));
  const symbols = await pg.locator('.rm-legend .rm-swatch').allTextContents();
  check(`${label}: legend swatches keep their symbols`, symbols.length >= 3 && symbols.every((symbol) => symbol.trim() !== ''), symbols.join(','));
  check(`${label}: the result card header shows the verdict text`, (await pg.locator('.rm-result .rm-verdict').textContent()).trim().length > 1);
};

{ const emulated = await openThemedMap({ colorScheme: 'dark' });
  await checkDarkTheme(emulated, 'prefers-color-scheme dark');
  await emulated.screenshot({ path: `${SHOTS}/dark-desktop-tp-hungary.png` });
  await emulated.locator('.rm-pill-privacy').click();
  await emulated.screenshot({ path: `${SHOTS}/dark-desktop-privacy-panel.png` });
  await emulated.keyboard.press('Escape');
  const kosovo = emulated.locator('.rm-layer-context .rm-country', { has: emulated.locator('title', { hasText: /^Kosovo$/ }) });
  const kosovoBox = await kosovo.boundingBox();
  await emulated.mouse.move(kosovoBox.x + kosovoBox.width / 2, kosovoBox.y + kosovoBox.height / 2);
  for (let i = 0; i < KOSOVO_ZOOM_STEPS; i += 1) await emulated.mouse.wheel(0, -WHEEL_ZOOM_DELTA);
  await emulated.waitForTimeout(SETTLE_MS);
  await emulated.screenshot({ path: `${SHOTS}/dark-desktop-balkans.png` });
  const step1 = await openThemedMap({ colorScheme: 'dark' });
  await step1.screenshot({ path: `${SHOTS}/dark-desktop-step1.png` });
  const phoneDarkContext = await browser.newContext({ viewport: { width: PHONE_WIDTH, height: 844 }, hasTouch: true, colorScheme: 'dark' });
  const phoneDark = await phoneDarkContext.newPage();
  await phoneDark.goto(`${BASE}/map/`);
  await phoneDark.waitForSelector('.rm-country');
  await openTopicOnList(phoneDark, /Ukrainian temporary protection/);
  await phoneDark.waitForTimeout(SETTLE_MS);
  await phoneDark.screenshot({ path: `${SHOTS}/dark-phone-step2.png` }); }
if (!shouldSkipGroup('stored site theme (data-theme)')) { const stored = await openThemedMap({ colorScheme: 'light' }, 'dark');
  check('data-theme="dark" is set by the site script', (await stored.locator('html').getAttribute('data-theme')) === 'dark');
  await checkDarkTheme(stored, 'data-theme dark'); }
{ const lightPage = await openThemedMap({ colorScheme: 'light' });
  await showTopicWithHungary(lightPage);
  const lightSea = await styleOf(lightPage, SEA_SELECTOR, 'backgroundColor');
  const lightExport = await styleOf(lightPage, '[data-focus-key="answers-export"]', 'backgroundColor', 'color');
  check('light mode: light sea and ink Export button with white text', lightSea.backgroundColor === LIGHT_SEA_RGB && lightExport.backgroundColor === INK_RGB && lightExport.color === WHITE_RGB, JSON.stringify({ lightSea, lightExport }));
  const lightTrack = await styleOf(lightPage, ON_SWITCH_TRACK_SELECTOR, 'backgroundColor');
  const lightThumb = await styleOf(lightPage, ON_SWITCH_THUMB_SELECTOR, 'backgroundColor');
  check('light mode: an on switch is ink with a white thumb', lightTrack.backgroundColor === INK_RGB && lightThumb.backgroundColor === WHITE_RGB, JSON.stringify({ lightTrack, lightThumb }));
  await lightPage.screenshot({ path: `${SHOTS}/light-desktop-tp-hungary.png` });
  if (!shouldSkipGroup('header theme toggle')) {
  await lightPage.evaluate(() => { window.rmNoReloadMarker = true; });
  await lightPage.locator('#theme-toggle').click();
  const toggledSea = await styleOf(lightPage, SEA_SELECTOR, 'backgroundColor');
  const toggledCard = await styleOf(lightPage, '.rm-wizard', 'backgroundColor');
  check('header theme toggle flips the map to dark without a reload', toggledSea.backgroundColor === DARK_SEA_RGB
    && rgbChannels(toggledCard.backgroundColor).join() === rgbChannels(DARK_CARD_RGB).join() && (await lightPage.evaluate(() => window.rmNoReloadMarker === true)));
  await lightPage.locator('#theme-toggle').click();
  check('header theme toggle flips the map back to light without a reload', (await styleOf(lightPage, SEA_SELECTOR, 'backgroundColor')).backgroundColor === LIGHT_SEA_RGB
    && (await lightPage.evaluate(() => window.rmNoReloadMarker === true))); } }

// Focus: a pointer click leaves only the selection stroke; keyboard focus gets a stroke, never a box outline
const MAX_TAB_PRESSES = 300;
const NO_OUTLINE = 'none';
const MAP_SHAPE_SELECTOR = '.rm-country, .rm-ring-hit';
/** Computed outline-style of every focusable map shape that is not `none`. */
const shapesWithOutline = (pg) => pg.evaluate((selector) => [...document.querySelectorAll(selector)]
  .filter((shape) => getComputedStyle(shape).outlineStyle !== 'none').map((shape) => shape.getAttribute('aria-label')), MAP_SHAPE_SELECTOR);
{ const focusPage = await openThemedMap({ colorScheme: 'light' });
  const germany = focusPage.locator('.rm-layer-covered [aria-label^="Germany:"]');
  await germany.click();
  await focusPage.waitForTimeout(SETTLE_MS);
  check('mouse click on DE: the path has outline-style none', (await styleOf(focusPage, '.rm-layer-covered [aria-label^="Germany:"]', 'outlineStyle')).outlineStyle === NO_OUTLINE);
  check('mouse click on DE: no map shape has an outline', (await shapesWithOutline(focusPage)).length === 0, (await shapesWithOutline(focusPage)).join());
  check('mouse click on DE: no focus stroke, the selection stroke is drawn', await focusPage.evaluate(() => !document.querySelector('.rm-outline-focus').hasAttribute('d')
    && document.querySelector('.rm-outline-selected').hasAttribute('d')));
  await focusPage.screenshot({ path: `${SHOTS}/desktop-de-selected-by-click.png` });
  await focusPage.close(); }
{ const keyPage = await openThemedMap({ colorScheme: 'dark' });
  const isGermanyFocused = () => keyPage.evaluate(() => document.activeElement?.getAttribute('aria-label')?.startsWith('Germany:') === true);
  let presses = 0;
  while (!(await isGermanyFocused()) && presses < MAX_TAB_PRESSES) { await keyPage.keyboard.press('Tab'); presses += 1; }
  check('Tab reaches DE', await isGermanyFocused(), `${presses} presses`);
  check('keyboard focus on DE: outline-style none and the focus stroke follows the shape', await keyPage.evaluate(() => {
    const path = document.activeElement;
    const stroke = document.querySelector('.rm-outline-focus');
    return getComputedStyle(path).outlineStyle === 'none' && stroke.getAttribute('d') === path.getAttribute('d')
      && parseFloat(getComputedStyle(stroke).strokeWidth) > parseFloat(getComputedStyle(document.querySelector('.rm-outline-selected')).strokeWidth);
  }));
  check('keyboard focus on DE: no map shape has an outline', (await shapesWithOutline(keyPage)).length === 0);
  await keyPage.screenshot({ path: `${SHOTS}/dark-desktop-de-focused-by-keyboard.png` });
  await keyPage.close(); }

// City labels: colliding labels are hidden, their dots stay
const RUHR_POINT = [7.2, 51.45];
const RUHR_ZOOM_ATTEMPTS = 20;
const RUHR_WHEEL_DELTA = -300;
const ALL_CITIES_LEVEL_CLASS = 'rm-level-2';
const VISIBLE_LABELS_MIN = 2;
/** Screen boxes of the city labels that are drawn (not display:none, not visibility:hidden), plus the HTML capital label. */
const visibleLabelBoxes = (pg) => pg.evaluate(() => [...document.querySelectorAll('.rm-city-label, .rm-capital-label')]
  .filter((element) => !element.hidden && getComputedStyle(element).display !== 'none' && getComputedStyle(element).visibility !== 'hidden')
  .map((element) => ({ text: element.textContent, ...element.getBoundingClientRect().toJSON() })));
const boxesOverlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const overlappingPairs = (boxes) => boxes.flatMap((box, index) => boxes.slice(index + 1)
  .filter((other) => boxesOverlap(box, other)).map((other) => `${box.text}/${other.text}`));
{ const labelPage = await openThemedMap({ colorScheme: 'light' });
  for (let attempt = 0; attempt < RUHR_ZOOM_ATTEMPTS; attempt += 1) {
    const [x, y, width, height] = await readViewBox(labelPage);
    const svgBox = await labelPage.locator('.rm-svg').boundingBox();
    const [ruhrX, ruhrY] = mercator(RUHR_POINT);
    await labelPage.mouse.move(svgBox.x + ((ruhrX - x) / width) * svgBox.width, svgBox.y + ((ruhrY - y) / height) * svgBox.height);
    await labelPage.mouse.wheel(0, RUHR_WHEEL_DELTA);
    await labelPage.waitForTimeout(SETTLE_MS);
    const isDeepEnough = (await labelPage.locator('.rm-svg').getAttribute('class')).includes(ALL_CITIES_LEVEL_CLASS)
      && (await labelPage.locator('.rm-city-t3').count()) > 0;
    if (isDeepEnough) break;
  }
  await labelPage.waitForTimeout(SETTLE_MS);
  const labelCount = await labelPage.locator('.rm-city-label').count();
  const boxes = await visibleLabelBoxes(labelPage);
  check('Ruhr zoom reaches the level where tier-3 cities show', (await labelPage.locator('.rm-city-t3').count()) > 0);
  check('Ruhr: some city labels are hidden by collision avoidance, some stay', boxes.length >= VISIBLE_LABELS_MIN && boxes.length < labelCount, `${boxes.length} of ${labelCount}`);
  check('Ruhr: no two visible city labels intersect', overlappingPairs(boxes).length === 0, overlappingPairs(boxes).join(', '));
  check('Ruhr: every city keeps its dot when its label is hidden', (await labelPage.locator('.rm-city').count()) > labelCount);
  await labelPage.screenshot({ path: `${SHOTS}/desktop-ruhr-labels.png` });
  await labelPage.close(); }

// Operator default overrides (/map/defaults.json): an override wins over the rules file; a failing endpoint keeps the file defaults
{ const DEFAULTS_FIXTURE = process.env.RM_DEFAULTS_FIXTURE;
  if (!DEFAULTS_FIXTURE) throw new Error('RM_DEFAULTS_FIXTURE is required; run scripts/test-rights-map-browser.sh');
  const OVERRIDDEN_CODE = 'no';
  const FILE_CODE = 'yes';
  const SERVER_FAILURE_FIXTURE = 'FAIL';
  const openTpTopic = async (serverError) => {
    const defaultsPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    // A 500 makes Chromium log "Failed to load resource" by itself, so only the override page joins the console audit.
    if (!serverError) defaultsPage.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleProblems.push(`defaults ${m.type()}: ${m.text()}`); });
    const pageErrors = [];
    defaultsPage.on('pageerror', (error) => pageErrors.push(error.message));
    await defaultsPage.goto(`${BASE}/map/`);
    await defaultsPage.waitForSelector('.rm-country');
    // Poland, not Ukraine: the override below names Ukraine, so it shows if the override overwrote the visitor's answer.
    await citizenshipSelect(defaultsPage).selectOption('PL');
    await openTopicOnList(defaultsPage, /Ukrainian temporary protection/);
    const pressed = (code) => factIsSet(defaultsPage, 'ua_military_obligation', code);
    const result = { overridden: await pressed(OVERRIDDEN_CODE), fromFile: await pressed(FILE_CODE), isCitizenshipPrefilled: await hasCitizenship(defaultsPage, 'UA'), pageErrors };
    await defaultsPage.context().close();
    return result;
  };
  fs.writeFileSync(DEFAULTS_FIXTURE, JSON.stringify({ 'ua-tp': { citizenships: ['UA'], ua_military_obligation: OVERRIDDEN_CODE } }));
  const overridden = await openTpTopic(false);
  check('operator default overrides the rules-file default on topic open', overridden.overridden && !overridden.fromFile);
  check('an operator override that names the citizenship does not pre-fill it', !overridden.isCitizenshipPrefilled);
  fs.writeFileSync(DEFAULTS_FIXTURE, SERVER_FAILURE_FIXTURE);
  const failed = await openTpTopic(true);
  check('endpoint 500: rules-file defaults still apply and the map works', failed.fromFile && !failed.overridden && failed.pageErrors.length === 0, failed.pageErrors.join(' | '));
  fs.rmSync(DEFAULTS_FIXTURE, { force: true }); }

// Disputed overlay and staleness: a stub status endpoint and a fixed browser clock
if (!shouldSkipGroup('disputed overlay and staleness')) { const STATUS_MODE_DISPUTED = 'disputed';
  const STATUS_MODE_EMPTY = 'empty';
  const STATUS_MODE_FAILING = 'failing';
  // Read from the data, so that a re-check of the Hungary rule cannot leave the fixed clock before its date.
  const tpRules = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8')).topics.find((topic) => topic.id === 'ua-tp').rules;
  const HU_LAST_VERIFIED_MS = Date.parse(tpRules.find((rule) => rule.id === 'ua-hu-discretion').detail.last_verified);
  const FAILING_TEXT = /could not|error|failed/i;
  const setStatusMode = (mode) => fetch(`${BASE}/__test/status-mode?mode=${mode}`);
  /** Opens a fresh page (own context, optional fixed clock), picks the TP topic and selects Hungary. */
  const openHungary = async ({ nowMs } = {}) => {
    const pageContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pg = await pageContext.newPage();
    const problems = [];
    pg.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
    pg.on('pageerror', (error) => problems.push(error.message));
    if (nowMs !== undefined) await pg.addInitScript(installFixedDate, nowMs);
    await pg.goto(`${BASE}/map/`);
    await pg.waitForSelector('.rm-country');
    await ensureUkrainianCitizenship(pg);
    await openTopicOnList(pg, /Ukrainian temporary protection/);
    await pg.locator('.rm-layer-covered [aria-label^="Hungary:"]').first().click();
    return { pg, problems, pageContext, hungary: pg.locator('.rm-layer-covered [aria-label^="Hungary:"]').first() };
  };

  await setStatusMode(STATUS_MODE_DISPUTED);
  const disputed = await openHungary();
  check('disputed overlay: the HU path carries rm-disputed', ((await disputed.hungary.getAttribute('class')) ?? '').includes('rm-disputed'));
  check('disputed overlay: the status fill class is unchanged', ((await disputed.hungary.getAttribute('class')) ?? '').includes('rm-status-ok'));
  check('disputed overlay: only Hungary is marked', (await disputed.pg.locator('.rm-layer-covered .rm-disputed').count()) === 1);
  check('disputed overlay: dotted outline paths are drawn', (await disputed.pg.locator('.rm-outline-disputed[d]').count()) === 1
    && (await disputed.pg.locator('.rm-outline-disputed-under[d]').count()) === 1);
  check('disputed overlay: aria-label names the open report', (await disputed.hungary.getAttribute('aria-label')).endsWith('open report'));
  check('disputed overlay: legend entry "Open report" exists', (await disputed.pg.locator('.rm-legend-item', { hasText: 'Open report' }).count()) === 1);
  check('disputed overlay: the detail card shows the moderator-review note', (await disputed.pg.locator('.rm-disputed-note').textContent()).includes('Open reports about this rule are waiting for moderator review'));
  check('disputed overlay: no stale warning for a fresh rule', (await disputed.pg.locator('.rm-result .rm-warning', { hasText: 'out of date' }).count()) === 0);
  await disputed.pg.screenshot({ path: `${SHOTS}/desktop-disputed-overlay.png` });
  await disputed.pg.getByRole('button', { name: 'All topics' }).click();
  await disputed.pg.getByRole('button', { name: /Blue Card/ }).click();
  check('disputed overlay: another topic shows no overlay or legend entry', (await disputed.pg.locator('.rm-layer-covered .rm-disputed').count()) === 0
    && (await disputed.pg.locator('.rm-legend-item', { hasText: 'Open report' }).count()) === 0);
  check('disputed overlay: no console problems', disputed.problems.length === 0, disputed.problems.join(' | '));
  await disputed.pageContext.close();

  await setStatusMode(STATUS_MODE_FAILING);
  const failing = await openHungary();
  check('status fetch failing: the map renders with no overlay and no error text', (await failing.pg.locator('.rm-layer-covered .rm-disputed').count()) === 0
    && (await failing.hungary.getAttribute('class')).includes('rm-status-ok')
    && !FAILING_TEXT.test(await failing.pg.locator('.rm-result, .rm-legend, .rm-map-message').allTextContents().then((texts) => texts.join(' '))));
  // Chromium logs the 500 itself; anything else (a thrown error) would be a real problem.
  check('status fetch failing: no page error', failing.problems.every((problem) => problem.includes('status of 500')), failing.problems.join(' | '));
  await failing.pageContext.close();

  await setStatusMode(STATUS_MODE_EMPTY);
  const boundaryDays = (days) => HU_LAST_VERIFIED_MS + days * MS_PER_DAY;
  const atBoundary = await openHungary({ nowMs: boundaryDays(STALE_AFTER_DAYS) });
  check('staleness: exactly 30 days old shows no warning (boundary)', (await atBoundary.pg.locator('.rm-result', { hasText: 'out of date' }).count()) === 0);
  await atBoundary.pageContext.close();
  const pastBoundary = await openHungary({ nowMs: boundaryDays(STALE_AFTER_DAYS + 1) });
  const staleWarning = pastBoundary.pg.locator('.rm-result .rm-warning[role=status]', { hasText: 'out of date' });
  check('staleness: 31 days old shows the warning with the day count', (await staleWarning.textContent()).includes('Last verified 31 days ago — may be out of date'));
  await pastBoundary.pg.screenshot({ path: `${SHOTS}/desktop-stale-warning.png` });
  await pastBoundary.pageContext.close(); }

// Smoke: choosing the authority topic swaps the country map for the district layer.
{ const MIN_DISTRICT_PATHS = 380;
  const districtContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const districtPage = await districtContext.newPage();
  districtPage.on('request', (r) => requests.push(r.url()));
  districtPage.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleProblems.push(`${m.type()}: ${m.text()}`); });
  districtPage.on('pageerror', (e) => consoleProblems.push(`pageerror: ${e.message}`));
  districtPage.on('requestfailed', reportFailedRequest);
  await districtPage.goto(`${BASE}/map/`);
  await districtPage.waitForSelector('.rm-country');
  await openTopicOnList(districtPage, /Naturalisation/);
  await districtPage.waitForSelector('.rm-layer-districts .rm-district');
  const districtCount = await districtPage.locator('.rm-layer-districts .rm-district').count();
  check('districts: about 400 district paths after choosing the topic', districtCount >= MIN_DISTRICT_PATHS, String(districtCount));
  check('districts: svg is in district mode', (await districtPage.locator('svg.rm-mode-districts').count()) === 1);
  check('districts: the other countries are inert context',
    (await districtPage.locator('.rm-layer-covered .rm-country-context[role]').count()) === 0);
  const METRIC_RADIO_COUNT = 3;
  const LEGEND_ROW_COUNT = 7;
  const radios = districtPage.getByRole('radio');
  check('districts: the metric switch has three radios with the first checked',
    (await radios.count()) === METRIC_RADIO_COUNT && (await radios.first().getAttribute('aria-checked')) === 'true');
  await radios.first().focus();
  await districtPage.keyboard.press('ArrowRight');
  check('districts: ArrowRight checks the next metric and keeps focus on it',
    (await radios.nth(1).getAttribute('aria-checked')) === 'true' && (await radios.nth(1).evaluate((node) => node === document.activeElement)));
  check('districts: the legend lists five buckets, no data and unconfirmed', (await districtPage.locator('.rm-legend .rm-legend-item').count()) === LEGEND_ROW_COUNT);
  check('districts: the finder says "Find a district" and lists the districts',
    (await districtPage.locator('.rm-result-finder').innerText()).includes('District') && (await districtPage.locator('#rm-finder-select option').count()) > MIN_DISTRICT_PATHS);
  await checkBkgFooter(districtPage, 'districts');
  await districtPage.screenshot({ path: `${SHOTS}/desktop-districts-smoke.png` });
  // Authority card: opens on a click, takes focus, lists the figures, and Escape hands focus back to the path.
  const authorityCard = districtPage.locator('.rm-authority-card');
  const berlinPath = districtPage.locator('.rm-layer-districts .rm-district[aria-label^="Berlin"]');
  check('authority card: hidden until a district is selected', !(await authorityCard.isVisible()));
  await berlinPath.click();
  await authorityCard.waitFor({ state: 'visible' });
  check('authority card: click opens it with the authority name in the focused heading',
    await districtPage.evaluate(() => document.activeElement?.tagName === 'H2' && document.activeElement.closest('.rm-authority-card') !== null
      && document.activeElement.textContent.includes('Landesamt')));
  check('authority card: three time rows, evidence and the disclaimer',
    (await authorityCard.locator('.rm-time-row').count()) === 3 && (await authorityCard.locator('.rm-evidence-item').count()) >= 1
    && (await authorityCard.innerText()).includes('General information, not legal advice.'));
  check('authority card: the country card stays hidden', !(await districtPage.locator('.rm-country-place').isVisible()));
  await districtPage.screenshot({ path: `${SHOTS}/desktop-authority-card.png` });
  await districtPage.keyboard.press('Escape');
  check('authority card: Escape closes it and focus returns to the district path',
    !(await authorityCard.isVisible())
    && await districtPage.evaluate(() => document.activeElement?.getAttribute('aria-label')?.startsWith('Berlin') === true));
  await districtContext.close(); }

// Colours: bucket ramp, no-data hatch, unconfirmed stripes, focus ring and phone layout, light and dark
const MIN_BUCKET_LUMINANCE_STEP = 0.04;
const BUCKET_COUNT = 5;
const BUCKET_INDEXES = [...Array(BUCKET_COUNT).keys()];
const PHONE_VIEWPORT = { width: PHONE_WIDTH, height: 844 };
const URL_FILL_PREFIX = 'url(';
const DISTRICT_LAYER_SELECTOR = '.rm-layer-districts';
/** Computed fill of a probe district path carrying `classes`, built with DOM calls inside the district layer. */
const districtFill = (pg, classes) => pg.evaluate(([layerSelector, className]) => {
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  probe.setAttribute('class', `rm-district ${className}`);
  document.querySelector(layerSelector).append(probe);
  const { fill } = getComputedStyle(probe);
  probe.remove();
  return fill;
}, [DISTRICT_LAYER_SELECTOR, classes]);
const openDistrictMap = async (contextOptions) => {
  const districtColourContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...contextOptions });
  const districtColourPage = await districtColourContext.newPage();
  districtColourPage.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleProblems.push(`colours ${m.type()}: ${m.text()}`); });
  await districtColourPage.goto(`${BASE}/map/`);
  await districtColourPage.waitForSelector('.rm-country');
  await openTopicOnList(districtColourPage, /Naturalisation/);
  await districtColourPage.waitForSelector('.rm-layer-districts .rm-district');
  return districtColourPage;
};
/** Bucket 0 to 4 fills are strictly darker and each step is visible; no-data and unconfirmed are patterns, not flat colours. */
const checkBucketColours = async (pg, label) => {
  const fills = await Promise.all(BUCKET_INDEXES.map((bucket) => districtFill(pg, `rm-bucket-${bucket}`)));
  const luminances = fills.map(relativeLuminance);
  const steps = luminances.slice(1).map((value, index) => luminances[index] - value);
  check(`${label}: bucket fills 0 to 4 get strictly darker by at least ${MIN_BUCKET_LUMINANCE_STEP}`,
    steps.every((step) => step >= MIN_BUCKET_LUMINANCE_STEP), `${fills.join(' ')} steps=${steps.map((step) => step.toFixed(3)).join('/')}`);
  const noDataFill = await districtFill(pg, 'rm-nodata');
  check(`${label}: no-data is a hatch pattern, distinguishable from bucket 0`, noDataFill.startsWith(URL_FILL_PREFIX) && noDataFill !== fills[0], noDataFill);
  const unconfirmedFills = await Promise.all(BUCKET_INDEXES.map((bucket) => districtFill(pg, `rm-bucket-${bucket} rm-unconfirmed`)));
  check(`${label}: every unconfirmed bucket is its own stripe pattern`,
    unconfirmedFills.every((fill) => fill.startsWith(URL_FILL_PREFIX)) && new Set(unconfirmedFills).size === BUCKET_COUNT, unconfirmedFills.join(' '));
};
{ const lightColours = await openDistrictMap({ colorScheme: 'light' });
  await checkBucketColours(lightColours, 'light districts');
  await lightColours.keyboard.press('Tab');
  await lightColours.locator('.rm-layer-districts .rm-district').first().focus();
  check('light districts: the focus ring on a district path is a visible stroke', await lightColours.evaluate(() => {
    const style = getComputedStyle(document.activeElement);
    return document.activeElement.classList.contains('rm-district') && style.outlineStyle === 'none'
      && parseFloat(style.strokeWidth) > parseFloat(getComputedStyle(document.querySelector('.rm-outline-selected')).strokeWidth);
  }));
  await lightColours.screenshot({ path: `${SHOTS}/desktop-districts-light.png` });
  await lightColours.context().close(); }
{ const darkColours = await openDistrictMap({ colorScheme: 'dark' });
  check('dark districts: the dark theme is on', (await styleOf(darkColours, SEA_SELECTOR, 'backgroundColor')).backgroundColor === DARK_SEA_RGB);
  await checkBucketColours(darkColours, 'dark districts');
  await darkColours.screenshot({ path: `${SHOTS}/desktop-districts-dark.png` });
  await darkColours.context().close(); }
{ const phoneColours = await openDistrictMap({ viewport: PHONE_VIEWPORT });
  const layout = await phoneColours.evaluate(() => {
    const mapBox = document.querySelector('.rm-svg').getBoundingClientRect();
    const legendBox = document.querySelector('.rm-legend')?.getBoundingClientRect();
    return { mapRight: mapBox.right, legendRight: legendBox?.right ?? 0, viewportWidth: window.innerWidth, pageWidth: document.documentElement.scrollWidth };
  });
  check('phone districts: the map fits the screen width and the page does not scroll sideways',
    layout.mapRight <= layout.viewportWidth + LAYOUT_TOLERANCE_PX && layout.pageWidth <= layout.viewportWidth + LAYOUT_TOLERANCE_PX, JSON.stringify(layout));
  check('phone districts: the legend, when drawn, stays inside the screen width', layout.legendRight <= layout.viewportWidth + LAYOUT_TOLERANCE_PX, JSON.stringify(layout));
  await phoneColours.screenshot({ path: `${SHOTS}/phone-districts.png` });
  await phoneColours.context().close(); }

// End to end: topic switching, the pilot switch, back to Europe, keyboard, finder, checklist and phone sheet.
const NATURALISATION_TOPIC = /Naturalisation/;
const PILOT_BADGE_TEXT = 'Germany pilot';
const DISTRICT_DATA_FILES = ['l2/DE.json', 'authorities.de.v1.json'];
const TOPIC_BUTTONS_WITH_PILOT = 6;
const TOPIC_BUTTONS_WITHOUT_PILOT = 5;
const DISTRICT_PATHS_MIN = 390;
const DISTRICT_PATHS_MAX = 410;
const ACTIVE_METRIC = 'total';
const PUBLISHABLE_SOURCES = ['official', 'press', 'estimate'];
const COMMUNITY_SOURCE = 'community';
const COMMUNITY_MIN_REPORTS = 5;
const AUTHORITIES_PATH = path.join(REPO_ROOT, 'web', 'static', 'public', 'rights_map', 'data', 'authorities.de.v1.json');
const DISTRICTS_PATH = path.join(REPO_ROOT, 'web', 'static', 'geo', 'v1', 'l2', 'DE.json');
const DUPLICATE_NAME_SUFFIX = { city: 'city', district: 'district' };

/** Whether a figure may colour a district: a number from a published source, or a community figure from enough reports. */
const isPublishableFigure = (figure) => Number.isFinite(figure?.upper_only === true ? figure.hi : figure?.lo)
  && (PUBLISHABLE_SOURCES.includes(figure.src) || (figure.src === COMMUNITY_SOURCE && figure.n >= COMMUNITY_MIN_REPORTS));

/**
 * Titles of the districts that must have a non-hatch fill, computed from the shipped files the page loads:
 * every district covered by an authority with a publishable figure for the metric. A district name shared by
 * a city and a district carries its type in brackets, as on the map.
 */
function expectedPaintedDistrictLabels(metric) {
  const { authorities } = JSON.parse(fs.readFileSync(AUTHORITIES_PATH, 'utf8'));
  const { features } = JSON.parse(fs.readFileSync(DISTRICTS_PATH, 'utf8'));
  const paintedAgs = new Set(authorities.filter((a) => isPublishableFigure(a.times?.[metric])).flatMap((a) => a.covers));
  const nameCounts = new Map();
  for (const { properties } of features) nameCounts.set(properties.name, (nameCounts.get(properties.name) ?? 0) + 1);
  return features.filter(({ properties }) => paintedAgs.has(properties.ags)).map(({ properties }) => {
    const suffix = DUPLICATE_NAME_SUFFIX[properties.type];
    return nameCounts.get(properties.name) > 1 && suffix ? `${properties.name} (${suffix})` : properties.name;
  });
}
const NO_DATA_CLASS = 'rm-nodata';
const BUCKET_ZERO_CLASS = 'rm-bucket-0';
const BKG_CREDIT = '© BKG (2026)';
const METRIC_NAME = { total: 'Total', wait: 'Wait to apply', proc: 'Processing' };
const FIXED_TODAY = '2026-10-15T12:00:00Z';
const RESIDENCE_YEAR = '2022';
const PASSPORT_VALID_UNTIL = '03/2028';
const LEIPZIG_CITY_AGS = '14713';
const BERLIN_AGS = '11000';
const LEIPZIG_CITY_LABEL = 'Leipzig (city)';
const LEIPZIG_CARD_HEADING = 'Stadt Leipzig';
const BERLIN_CARD_HEADING = 'Landesamt für Einwanderung';
const STALE_FIGURE_PATTERN = /Official figure \d+ months? old/;
const PASSPORT_DECISION_WARNING = 'before the expected decision';
const SHEET_BOTTOM_TOLERANCE_PX = 2;
const GERMAN_REQUIREMENT_TITLE = 'German B1';
// Shipped authorities: one with only a Total figure, one with Wait or Processing but no Total (finder option text).
const TOTAL_ONLY_DISTRICT = 'Dresden';
const TOTAL_EMPTY_DISTRICT = 'Rostock (district)';
const AUTHORITY_REPORT_BUTTON_NAME ='Report outdated info';
const REPORT_WIRE_KEYS = ['topic_id', 'country', 'kind', 'source_url', 'description', 'since_month', 'token', 'counter'];
// Spelled as in web/static/geo/v1/cities-t1.json (Natural Earth names: English Munich, German Köln).
const GERMANY_BIG_CITY_LABELS = ['Munich', 'Hamburg', 'Köln', 'Berlin'];

const openNaturalisationPage = async (contextOptions, { pilotAttribute, experiencesAttribute, communityAttribute } = {}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...contextOptions });
  await context.addInitScript(installFixedDate, Date.parse(FIXED_TODAY));
  const pg = await context.newPage();
  const own = [];
  pg.on('request', (r) => { requests.push(r.url()); own.push(r.url()); });
  pg.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleProblems.push(`e2e ${m.type()}: ${m.text()}`); });
  pg.on('pageerror', (e) => consoleProblems.push(`e2e pageerror: ${e.message}`));
  if (pilotAttribute !== undefined || experiencesAttribute !== undefined || communityAttribute !== undefined) {
    await pg.route(`${BASE}/map/`, async (route) => {
      const response = await route.fetch();
      let body = await response.text();
      if (pilotAttribute !== undefined) body = body.replace('data-de-pilot-enabled="true"', `data-de-pilot-enabled="${pilotAttribute}"`);
      if (experiencesAttribute !== undefined) body = body.replace('data-experiences-enabled="true"', `data-experiences-enabled="${experiencesAttribute}"`);
      if (communityAttribute !== undefined) body = body.replace('data-community-enabled="true"', `data-community-enabled="${communityAttribute}"`);
      await route.fulfill({ response, body });
    });
  }
  await pg.goto(`${BASE}/map/`);
  await pg.waitForSelector('.rm-country');
  return { pg, context, own };
};
const requestedDistrictData = (own) => own.filter((url) => DISTRICT_DATA_FILES.some((file) => url.includes(file)));

{ // Pilot switch off: the topic is unreachable and nothing of it is requested.
  const off = await openNaturalisationPage({}, { pilotAttribute: 'false' });
  check('pilot off: the shell publishes the switch as false', (await off.pg.locator('#rights-map').getAttribute('data-de-pilot-enabled')) === 'false');
  check('pilot off: no naturalisation topic and five topic buttons', (await off.pg.locator('.rm-topic').count()) === TOPIC_BUTTONS_WITHOUT_PILOT
    && (await off.pg.getByRole('button', { name: NATURALISATION_TOPIC }).count()) === 0);
  check('pilot off: no district data was requested', requestedDistrictData(off.own).length === 0, requestedDistrictData(off.own).join(' '));
  await off.context.close(); }

{ const { pg, context, own } = await openNaturalisationPage({});
  const europeWidth = (await readViewBox(pg))[2];
  // Naturalisation opens only once a citizenship is set on step 1, so choose Ukraine before the click below.
  await citizenshipSelect(pg).selectOption('UA');
  const topicButton = pg.getByRole('button', { name: NATURALISATION_TOPIC });
  check('pilot on: step 1 lists six topics, naturalisation carries the "Germany pilot" badge',
    (await pg.locator('.rm-topic').count()) === TOPIC_BUTTONS_WITH_PILOT && (await topicButton.innerText()).includes(PILOT_BADGE_TEXT));
  check('before the topic is picked no district data is requested', requestedDistrictData(own).length === 0, requestedDistrictData(own).join(' '));
  check('before the topic is picked the footer has no BKG credit', !(await pg.locator('.rm-attribution').innerText()).includes(BKG_CREDIT));
  await topicButton.click();
  await pg.waitForSelector('.rm-layer-districts .rm-district');
  await pg.waitForTimeout(SETTLE_MS);
  const districtPaths = pg.locator('.rm-layer-districts .rm-district');
  const pathCount = await districtPaths.count();
  check('after the pick the map shows about 400 district paths', pathCount >= DISTRICT_PATHS_MIN && pathCount <= DISTRICT_PATHS_MAX, String(pathCount));
  const germanyBox = await readViewBox(pg);
  check('after the pick the view is Germany (viewBox width under half of Europe)', germanyBox[2] < europeWidth / 2, `${germanyBox[2]} vs ${europeWidth}`);
  const visibleCityLabels = await pg.evaluate(() => [...document.querySelectorAll('.rm-layer-cities .rm-city-label')]
    .filter((node) => { const style = getComputedStyle(node); return style.display !== 'none' && style.visibility !== 'hidden'; })
    .map((node) => node.textContent));
  check(`Germany view: the million-plus cities and the capital are labelled (${GERMANY_BIG_CITY_LABELS.join(', ')})`,
    GERMANY_BIG_CITY_LABELS.every((name) => visibleCityLabels.includes(name)), visibleCityLabels.join(', '));
  check('after the pick the footer carries the BKG credit', (await pg.locator('.rm-attribution').innerText()).includes(BKG_CREDIT));
  await checkBkgFooter(pg, 'after the pick');
  const withData = await districtPaths.evaluateAll((paths, noData) => paths.filter((p) => !p.classList.contains(noData)).map((p) => p.querySelector('title').textContent), NO_DATA_CLASS);
  const expectedPainted = expectedPaintedDistrictLabels(ACTIVE_METRIC);
  check('shipped data gives the map something to paint (the expectation below is not vacuous)', expectedPainted.length > 0, String(expectedPainted.length));
  check('exactly the districts covered by a publishable figure have a non-hatch fill, every other district has the hatch (a community figure under five reports never colours)',
    JSON.stringify([...withData].sort()) === JSON.stringify([...expectedPainted].sort()), `${withData.length} painted, ${expectedPainted.length} expected`);

  const berlin = pg.locator('.rm-layer-districts .rm-district[aria-label^="Berlin"]');
  const leipzigCity = pg.locator(`.rm-layer-districts .rm-district[aria-label^="${LEIPZIG_CITY_LABEL}"]`);
  const fillOf = (locator) => locator.evaluate((node) => getComputedStyle(node).fill);
  const classOf = async (locator) => (await locator.getAttribute('class')) ?? '';
  const metricRadio = (key) => pg.getByRole('radio', { name: METRIC_NAME[key] });
  const berlinFills = {};
  const leipzigClasses = {};
  for (const key of Object.keys(METRIC_NAME)) {
    await metricRadio(key).click();
    berlinFills[key] = await fillOf(berlin);
    leipzigClasses[key] = await classOf(leipzigCity);
    if (key === 'wait') check('metric Wait: Berlin is bucket 0', (await classOf(berlin)).includes(BUCKET_ZERO_CLASS), await classOf(berlin));
  }
  check('the metric switch changes the fill of Berlin (Wait differs from Total and Processing)',
    berlinFills.wait !== berlinFills.total && berlinFills.wait !== berlinFills.proc, JSON.stringify(berlinFills));
  check('the metric switch changes Leipzig city: Processing has no data, Total has', leipzigClasses.proc.includes(NO_DATA_CLASS)
    && !leipzigClasses.total.includes(NO_DATA_CLASS), JSON.stringify(leipzigClasses));
  await metricRadio('total').click();

  // Leipzig city: the view narrows, the card shows the stale text and, with the passport and residence inputs, the passport warning.
  const overviewWidth = (await readViewBox(pg))[2];
  await leipzigCity.click();
  await pg.waitForTimeout(SETTLE_MS);
  const card = pg.locator('.rm-authority-card');
  check('clicking Leipzig city keeps the zoom', (await readViewBox(pg))[2] === overviewWidth);
  check('the card shows "Stadt Leipzig" and the stale official figure', (await card.locator('h2').innerText()) === LEIPZIG_CARD_HEADING
    && STALE_FIGURE_PATTERN.test(await card.innerText()), await card.innerText());
  check('no passport warning before the passport is answered (start_unanswered), and nothing stored',
    (await card.locator('.rm-warning').count()) === 0 && !(await page.evaluate(() => localStorage.getItem('relocat.factset.v1') ?? '')).includes('passport'));

  // Report button on the authority card: same dialog, authority named in heading and description, same wire keys.
  if (!shouldSkipGroup('authority card report dialog')) { const leipzigId = JSON.parse(fs.readFileSync(AUTHORITIES_PATH, 'utf8')).authorities.find((entry) => entry.name === LEIPZIG_CARD_HEADING).id;
    const expectedPrefill = `Authority: ${LEIPZIG_CARD_HEADING} (${leipzigId})\n\n`;
    const reportDialog = pg.locator('.rm-report-dialog');
    await fetch(`${BASE}/__test/report-mode?mode=accept`);
    const authorityReport = card.getByRole('button', { name: AUTHORITY_REPORT_BUTTON_NAME });
    check('authority card: the "Report outdated info" button is present', await authorityReport.isVisible());
    await authorityReport.click();
    await reportDialog.waitFor();
    check('authority card report: the dialog heading names the authority', (await reportDialog.locator('h2').innerText()).includes(LEIPZIG_CARD_HEADING));
    check('authority card report: the description starts with the pre-fill line and a blank line', (await reportDialog.locator('textarea').inputValue()) === expectedPrefill
      && (await reportDialog.locator('.rm-report-counter').innerText()) === `${expectedPrefill.length} / 1000`, JSON.stringify(await reportDialog.locator('textarea').inputValue()));
    await pg.screenshot({ path: `${SHOTS}/desktop-authority-report-dialog.png` });
    await reportDialog.locator('textarea').press('Control+End');
    await reportDialog.locator('textarea').pressSequentially('Processing took 9 months');
    await reportDialog.getByLabel('I experienced it differently').check();
    await reportDialog.getByRole('button', { name: 'Send report' }).click();
    await reportDialog.getByRole('heading', { name: 'Thank you' }).waitFor();
    const [sentReport] = (await (await fetch(`${BASE}/__test/reports`)).json()).submissions;
    check('authority card report: payload keys are exactly the allowed set', JSON.stringify(Object.keys(sentReport).sort()) === JSON.stringify([...REPORT_WIRE_KEYS].sort()), Object.keys(sentReport).join(','));
    check('authority card report: topic de-naturalisation, country DE, description keeps the pre-fill line then the typed text',
      sentReport.topic_id === 'de-naturalisation' && sentReport.country === 'DE' && sentReport.kind === 'experienced_differently'
      && sentReport.description === `${expectedPrefill}Processing took 9 months`, JSON.stringify(sentReport));
    await reportDialog.getByRole('button', { name: 'Close' }).click(); }

  // Time blocks: Total is the main block, Wait and Processing hide behind its "Details" button.
  { const selectByOptionText = async (text) => {
      const value = await pg.locator('#rm-finder-select option').evaluateAll((options, wanted) => options.find((option) => option.textContent.includes(wanted))?.value, text);
      await pg.selectOption('#rm-finder-select', value);
      await pg.waitForTimeout(SETTLE_MS);
    };
    const detailsButton = card.getByRole('button', { name: 'Details' });
    const detailsPanel = card.locator('.rm-time-details');
    const detailsState = async () => ({ expanded: await detailsButton.getAttribute('aria-expanded'), shown: await detailsPanel.isVisible(),
      controls: await detailsButton.getAttribute('aria-controls'), panelId: await detailsPanel.getAttribute('id'), totalText: await card.locator('.rm-time-total > .rm-time-value').innerText() });
    await selectByOptionText(TOTAL_ONLY_DISTRICT);
    const collapsed = await detailsState();
    check('time blocks: Total only is collapsed by default, Wait and Processing are hidden', collapsed.expanded === 'false' && !collapsed.shown
      && collapsed.controls === collapsed.panelId && collapsed.totalText !== 'No data', JSON.stringify(collapsed));
    await pg.screenshot({ path: `${SHOTS}/desktop-authority-details-collapsed.png` });
    await detailsButton.click();
    const expanded = await detailsState();
    check('time blocks: clicking Details shows Wait and Processing and sets aria-expanded=true', expanded.expanded === 'true' && expanded.shown
      && (await detailsPanel.locator('.rm-time-row').count()) === 2 && (await detailsPanel.innerText()).includes('No data'), JSON.stringify(expanded));
    await pg.screenshot({ path: `${SHOTS}/desktop-authority-details-open.png` });
    await pg.keyboard.press('Enter');
    check('time blocks: Enter on the focused Details button collapses it again', (await detailsState()).expanded === 'false');
    await selectByOptionText(TOTAL_EMPTY_DISTRICT);
    const opened = await detailsState();
    check('time blocks: Total empty with Wait or Processing known opens Details by default', opened.expanded === 'true' && opened.shown
      && opened.totalText === 'No data', JSON.stringify(opened));
    await pg.screenshot({ path: `${SHOTS}/desktop-authority-details-default-open.png` });
    await pg.selectOption('#rm-finder-select', LEIPZIG_CITY_AGS);
    await pg.waitForTimeout(SETTLE_MS); }
  const residenceInput = pg.locator('[data-focus-key="fact:de_residence_since"]');
  await residenceInput.fill(RESIDENCE_YEAR);
  await residenceInput.press('Enter');
  await setFact(pg, 'passport', 'valid');
  const passportMonth = pg.locator('[data-focus-key="fact:passport_until"]');
  await passportMonth.fill(PASSPORT_VALID_UNTIL);
  await passportMonth.press('Enter');
  const warning = card.locator('.rm-warning');
  check('Leipzig city: the passport warning names the expected decision', (await warning.count()) === 1
    && (await warning.innerText()).includes(PASSPORT_DECISION_WARNING), await warning.allInnerTexts().then((texts) => texts.join(' | ')));
  await pg.screenshot({ path: `${SHOTS}/desktop-leipzig-warning.png` });

  // Finder: Berlin has no warning for the same answers.
  await pg.selectOption('#rm-finder-select', BERLIN_AGS);
  await pg.waitForTimeout(SETTLE_MS);
  check('the finder selects Berlin and its card shows no warning', (await card.locator('h2').innerText()) === BERLIN_CARD_HEADING
    && (await card.locator('.rm-warning').count()) === 0);

  // Checklist and estimate follow `german`.
  const germanRequirement = pg.locator('.rm-requirement', { hasText: GERMAN_REQUIREMENT_TITLE });
  const germanSlider = sliderOf(pg, 'german');
  await germanSlider.focus();
  await pg.keyboard.press('Home');
  await pg.keyboard.press('ArrowRight');
  check('german slider: ArrowRight from None reaches A1', (await germanSlider.getAttribute('aria-valuetext')) === 'A1' && (await sliderCode(pg, 'german')) === 'A1');
  await pg.keyboard.press('ArrowRight');
  const unmetClass = await classOf(germanRequirement);
  await pg.keyboard.press('ArrowRight');
  check('german slider: A2 then B1 by arrow keys', (await germanSlider.getAttribute('aria-valuetext')) === 'B1' && (await sliderCode(pg, 'german')) === 'B1');
  const metClass = await classOf(germanRequirement);
  check('the checklist flips the German requirement when `german` changes', unmetClass.includes('rm-requirement-unmet') && metClass.includes('rm-requirement-met'), `${unmetClass} -> ${metClass}`);
  check('the estimate card shows an earliest application date', (await pg.locator('.rm-estimate-headline').innerText()).length > 0);

  // Keyboard: Tab reaches a district, Enter opens the card, Escape closes it and returns focus.
  await pg.keyboard.press('Escape');
  await pg.evaluate(() => document.activeElement?.blur());
  let reachedDistrict = false;
  for (let press = 0; press < MAX_TAB_PRESSES && !reachedDistrict; press += 1) {
    await pg.keyboard.press('Tab');
    reachedDistrict = await pg.evaluate(() => document.activeElement?.classList.contains('rm-district') === true);
  }
  check('Tab reaches a district path', reachedDistrict);
  const focusedLabel = await pg.evaluate(() => document.activeElement.getAttribute('aria-label'));
  await pg.keyboard.press('Enter');
  await card.waitFor({ state: 'visible' });
  check('Enter on a district opens the authority card', await card.isVisible());
  await pg.keyboard.press('Escape');
  check('Escape closes the card and focus returns to the same district',
    !(await card.isVisible()) && (await pg.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === focusedLabel, focusedLabel);

  // Back to Europe.
  await pg.getByRole('button', { name: 'All topics' }).click();
  await pg.waitForTimeout(SETTLE_MS);
  const backWidth = (await readViewBox(pg))[2];
  check('All topics returns to the Europe view', Math.abs(backWidth - europeWidth) / europeWidth <= EUROPE_WIDTH_TOLERANCE, `${backWidth} vs ${europeWidth}`);
  check('after the way back the country paths are focusable again and the 74-country assertion holds',
    (await pg.locator('.rm-country').count()) === EXPECTED_COUNTRY_PATHS && (await country('Germany').getAttribute('tabindex')) === '0'
    && (await country('Germany').getAttribute('role')) === 'button');
  check('after the way back no district path is visible', await pg.evaluate(() => [...document.querySelectorAll('.rm-layer-districts .rm-district')]
    .every((p) => p.getClientRects().length === 0 && p.getAttribute('tabindex') === null)));
  check('after the way back the BKG credit is gone', !(await pg.locator('.rm-attribution').innerText()).includes(BKG_CREDIT));
  await context.close(); }

{ // Result card (desktop): answers and result sit side by side, a district fills its top slot, answers update it live.
  const { pg, context } = await openNaturalisationPage({});
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await pg.waitForSelector('.rm-layer-districts .rm-district');
  const resultCard = pg.locator('.rm-result');
  const [wizardBox, resultBox] = await Promise.all([pg.locator('.rm-wizard').boundingBox(), resultCard.boundingBox()]);
  check('result card: wizard and result are both visible and do not overlap in naturalisation',
    wizardBox !== null && resultBox !== null && wizardBox.x + wizardBox.width <= resultBox.x, JSON.stringify([wizardBox, resultBox]));
  const identity = resultCard.locator('.rm-requirement', { hasText: 'Clarified identity and nationality' });
  const identitySymbol = async () => (await identity.locator('.rm-requirement-symbol').innerText()).trim();
  const wizardScrollBefore = await pg.locator('.rm-wizard').evaluate((node) => node.scrollTop);
  await setFact(pg, 'passport', 'valid');
  const validSymbol = await identitySymbol();
  await setFact(pg, 'passport', 'expired');
  const expiredSymbol = await identitySymbol();
  const inViewport = (box) => box !== null && box.y >= 0 && box.y + box.height <= pg.viewportSize().height;
  const wizardScrollAfter = await pg.locator('.rm-wizard').evaluate((node) => node.scrollTop);
  const headlineBox = await pg.locator('.rm-estimate-headline').boundingBox();
  // click() scrolls its target into view, so only an unchanged scrollTop proves nothing had to scroll.
  check('result card: flipping Passport updates the identity requirement without scrolling the answers',
    validSymbol !== expiredSymbol && wizardScrollAfter === wizardScrollBefore && inViewport(headlineBox),
    `${validSymbol} -> ${expiredSymbol} scrollTop ${wizardScrollBefore} -> ${wizardScrollAfter} ${JSON.stringify(headlineBox)}`);
  await pg.locator('.rm-layer-districts .rm-district[aria-label^="Berlin"]').click();
  const placeCard = resultCard.locator('.rm-authority-card');
  await placeCard.waitFor({ state: 'visible' });
  const [placeBox, slotBox] = await Promise.all([placeCard.boundingBox(), resultCard.locator('.rm-requirements-slot').boundingBox()]);
  check('result card: the district card sits inside the result above the requirements', placeBox.y + placeBox.height <= slotBox.y, JSON.stringify([placeBox, slotBox]));
  await resultCard.getByRole('button', { name: /close/i }).first().click();
  check('result card: closing the district card hides it and keeps the estimate', !(await placeCard.isVisible()) && (await pg.locator('.rm-estimate').first().isVisible()));
  check('phone pill: the summary pill is hidden on desktop', await pg.locator('.rm-sheet-pill-row').isHidden());
  await pg.screenshot({ path: `${SHOTS}/desktop-result-card.png` });
  await context.close(); }

{ // Phone pill: the summary pill sits under the top bar; Edit opens the answers, Done returns to the result.
  const phone = await openNaturalisationPage({ viewport: PHONE_VIEWPORT, hasTouch: true });
  const { pg } = phone;
  const pill = pg.locator('.rm-sheet-pill');
  check('phone pill: no pill on the topic step', await pg.locator('.rm-sheet-pill-row').isHidden());
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await pg.waitForSelector('.rm-layer-districts .rm-district');
  check('phone pill: the pill is visible in step 2', await pill.isVisible());
  const [topbarBox, pillBox, mapBox] = await Promise.all([pg.locator('.rm-topbar').boundingBox(), pill.boundingBox(), pg.locator('.rm-map').boundingBox()]);
  check('phone pill: the pill sits under the top bar and above the map',
    topbarBox.y + topbarBox.height <= pillBox.y && pillBox.y + pillBox.height <= mapBox.y, JSON.stringify({ topbarBox, pillBox, mapBox }));
  check('phone pill: the first visit (required questions open) shows the answers and the pill says Done',
    (await currentSheetView(pg)) === 'answers' && await pg.locator('.rm-wizard').isVisible() && await pg.locator('.rm-result').isHidden());
  await setFact(pg, 'passport', 'valid');
  const textBefore = (await pill.innerText()).replace(/\s+/g, ' ').trim();
  await setFact(pg, 'passport', 'expired');
  const textAfter = (await pill.innerText()).replace(/\s+/g, ' ').trim();
  check('phone pill: the status changes when Passport flips and the text reads "<topic> · <status> · Done"',
    textBefore !== textAfter && /^Naturalisation.* · (Apply now|\d+ not met)( · \d+ to check)? · Done$/.test(textAfter), `${textBefore} -> ${textAfter}`);
  await pill.click();
  check('phone pill: Done shows the result, hides the wizard and the pill now says Edit',
    (await currentSheetView(pg)) === 'result' && await pg.locator('.rm-result').isVisible() && await pg.locator('.rm-wizard').isHidden());
  await pill.click();
  check('phone pill: Edit opens the answers again',
    (await currentSheetView(pg)) === 'answers' && await pg.locator('.rm-wizard').isVisible() && await pg.locator('.rm-result').isHidden());
  await pill.focus();
  await pg.keyboard.press('Enter');
  check('phone pill: Enter on the focused pill toggles the sheet and keeps focus on the pill',
    (await currentSheetView(pg)) === 'result' && await pill.evaluate((node) => document.activeElement === node));
  await showSheetView(pg, 'answers');
  await pg.locator('.rm-layer-districts .rm-district[aria-label^="Berlin"]').click();
  check('phone pill: tapping a district on the map shows the result with the district card',
    (await currentSheetView(pg)) === 'result' && await pg.locator('.rm-result .rm-authority-card').isVisible() && await pg.locator('.rm-wizard').isHidden());
  check('phone pill: the pill stays visible with the topic while a place is open', await pill.isVisible() && (await pill.innerText()).includes('Naturalisation'));
  await phone.context.close(); }

{ // Phone, topic step: a clicked country shows its card in place of the wizard; no pill.
  const { pg, context } = await openNaturalisationPage({ viewport: PHONE_VIEWPORT, hasTouch: true });
  await pg.locator('.rm-country[aria-label^="Germany"]').first().click();
  await pg.locator('.rm-result .rm-country-place').waitFor({ state: 'visible' });
  check('phone pill: on the topic step an open country card replaces the wizard, with no pill',
    await pg.locator('.rm-wizard').isHidden() && await pg.locator('.rm-sheet-pill-row').isHidden());
  await pg.locator('.rm-result').getByRole('button', { name: /close/i }).first().click();
  check('phone pill: closing it brings the wizard back', await pg.locator('.rm-wizard').isVisible() && await pg.locator('.rm-result').isHidden());
  await context.close(); }

{ // Phone: the card is a bottom sheet and the metric switch is reachable.
  const phone = await openNaturalisationPage({ viewport: PHONE_VIEWPORT });
  const { pg } = phone;
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await pg.waitForSelector('.rm-layer-districts .rm-district');
  await pg.getByRole('button', { name: 'Legend & sources' }).click();
  const radio = pg.getByRole('radio', { name: METRIC_NAME.wait });
  await radio.click();
  check('phone: the metric switch is reachable and switches', (await radio.getAttribute('aria-checked')) === 'true');
  await pg.keyboard.press('Escape');
  await pg.selectOption('#rm-finder-select', LEIPZIG_CITY_AGS, { force: true });
  await pg.locator('.rm-authority-card').waitFor({ state: 'visible' });
  const box = await pg.locator('.rm-result').boundingBox(); // the sheet chrome belongs to the result card
  const viewport = pg.viewportSize();
  check('phone: the authority card is a bottom sheet spanning the screen width', box !== null && box.x <= LAYOUT_TOLERANCE_PX
    && box.width >= viewport.width - LAYOUT_TOLERANCE_PX && Math.abs(box.y + box.height - viewport.height) <= SHEET_BOTTOM_TOLERANCE_PX, JSON.stringify(box));
  await pg.screenshot({ path: `${SHOTS}/phone-authority-sheet.png` });
  await phone.context.close(); }

// "Share my experience" on the authority card: button position and colour, dialog, validation and the exact wire keys.
const EXPERIENCE_BUTTON_NAME = 'Share my experience';
const EXPERIENCE_PRIVACY_LINK_LABEL = 'privacy notice for experiences';
const EXPERIENCE_PRIVACY_PATH = '/map/experience-privacy/';
const EXPERIENCE_FORM_NOTICE = 'We use your answer only for the waiting times shown on the map, and only once at least 5 people have answered for this authority. '
  + `Please don't add anything that identifies you. Details: ${EXPERIENCE_PRIVACY_LINK_LABEL}.`;
const EXPERIENCE_WIRE_KEYS = ['topic_id', 'authority_id', 'certificate_month', 'wait_months', 'processing_months', 'token', 'counter'];
const EXPERIENCE_FACT_IDS = new Set(JSON.parse(fs.readFileSync(RULES_PATH, 'utf8')).facts.map((fact) => fact.id));
const EXPERIENCE_SENT_MONTH = '2026-03';
const EXPERIENCE_TYPED_MONTH_DIGITS = '032026';
const EXPERIENCE_SHOWN_MONTH = '03/2026';
const EXPERIENCE_INVALID_MONTH_DIGITS = '132026';
const EXPERIENCE_SENT_WAIT = 3;
const EXPERIENCE_SENT_PROCESSING = 11;
const HEX_COLOUR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const HEX_RADIX = 16;
const BRAND_INK_HEX = '#12181F';
const brandToRgb = (hex) => {
  const match = HEX_COLOUR.exec(hex);
  return match ? `rgb(${match.slice(1).map((part) => Number.parseInt(part, HEX_RADIX)).join(', ')})` : hex;
};
const experienceState = async () => (await fetch(`${BASE}/__test/experiences`)).json();
const experienceLog = async () => (await experienceState()).submissions;
const openAuthorityCard = async (ags, contextOptions, options) => {
  const opened = await openNaturalisationPage(contextOptions, options);
  await openTopicOnList(opened.pg, NATURALISATION_TOPIC);
  await opened.pg.waitForSelector('.rm-layer-districts .rm-district');
  await opened.pg.selectOption('#rm-finder-select', ags, { force: true }); // force: the finder is hidden on a phone
  await opened.pg.locator('.rm-authority-card').waitFor({ state: 'visible' });
  return opened;
};
const openLeipzigCard = (contextOptions, options) => openAuthorityCard(LEIPZIG_CITY_AGS, contextOptions, options);
const checkExperienceButton = async (pg, scheme) => {
  const card = pg.locator('.rm-authority-card');
  const button = card.getByRole('button', { name: EXPERIENCE_BUTTON_NAME });
  check(`experience (${scheme}): the "Share my experience" button is visible`, await button.isVisible());
  const [header, buttonBox, verification] = await Promise.all([
    card.locator('.rm-authority-covers').boundingBox(), button.boundingBox(), card.locator('.rm-authority-mode').boundingBox()]);
  check(`experience (${scheme}): the button sits under the title block and above the verification row`,
    header.y + header.height <= buttonBox.y + LAYOUT_TOLERANCE_PX && buttonBox.y + buttonBox.height <= verification.y + LAYOUT_TOLERANCE_PX,
    JSON.stringify({ header, buttonBox, verification }));
  const colours = await pg.evaluate(() => {
    const element = document.querySelector('.rm-experience-button');
    return { fill: getComputedStyle(element).backgroundColor, ink: getComputedStyle(element).color,
      brand: getComputedStyle(document.querySelector('.rm-root')).getPropertyValue('--brand').trim() };
  });
  check(`experience (${scheme}): the button fill is the brand yellow token and its text is dark`,
    colours.fill === brandToRgb(colours.brand) && colours.ink === brandToRgb(BRAND_INK_HEX), JSON.stringify(colours));
  await pg.screenshot({ path: `${SHOTS}/desktop-authority-experience-button-${scheme}.png` });
};
const checkExperienceDialog = async (pg, scheme) => {
  const card = pg.locator('.rm-authority-card');
  const dialog = pg.locator('.rm-report-dialog');
  await fetch(`${BASE}/__test/experience-mode?mode=accept`);
  await card.getByRole('button', { name: EXPERIENCE_BUTTON_NAME }).click();
  await dialog.waitFor();
  await pg.waitForTimeout(SETTLE_MS);
  const experienceOpened = await experienceState();
  check(`experience (${scheme}): opening the dialog requests no challenge`, experienceOpened.challenges === 0, JSON.stringify(experienceOpened));
  await dialog.locator('input').first().focus();
  const experienceAhead = await pollLog(experienceState, (state) => state.challenges >= 1);
  check(`experience (${scheme}): the challenge is requested at the first input, before Send, exactly once`,
    experienceAhead.challenges === 1 && experienceAhead.submissions.length === 0, JSON.stringify(experienceAhead));
  check(`experience (${scheme}): the dialog heading names the authority`, (await dialog.locator('h2').innerText()) === `Your experience: ${LEIPZIG_CARD_HEADING}`);
  const notice = dialog.locator('.rm-report-notice');
  check(`experience (${scheme}): the form notice is the reviewed text`, (await notice.innerText()) === EXPERIENCE_FORM_NOTICE, await notice.innerText());
  check(`experience (${scheme}): only "privacy notice for experiences" links to the experience privacy page`,
    (await notice.locator('a').count()) === 1 && (await notice.locator('a').innerText()) === EXPERIENCE_PRIVACY_LINK_LABEL
    && (await notice.locator('a').getAttribute('href')) === EXPERIENCE_PRIVACY_PATH);
  await pg.screenshot({ path: `${SHOTS}/desktop-experience-dialog-${scheme}.png` });
  await dialog.getByRole('button', { name: 'Send' }).click();
  const monthError = dialog.locator('.rm-report-error').first();
  check(`experience (${scheme}): the required month blocks Send with a message under the field`, (await monthError.isVisible())
    && (await monthError.innerText()).includes('Choose the month') && (await experienceLog()).length === 0, await monthError.innerText());
  const monthField = dialog.getByLabel('I received my naturalisation certificate in');
  check(`experience (${scheme}): the month field is a numeric text field with the MM/YYYY placeholder, not a month picker`,
    (await monthField.getAttribute('type')) === 'text' && (await monthField.getAttribute('inputmode')) === 'numeric'
    && (await monthField.getAttribute('placeholder')) === 'MM/YYYY');
  await monthField.pressSequentially(EXPERIENCE_INVALID_MONTH_DIGITS);
  check(`experience (${scheme}): typing 132026 shows 13/2026 uncorrected`, (await monthField.inputValue()) === '13/2026', await monthField.inputValue());
  await dialog.getByRole('button', { name: 'Send' }).click();
  check(`experience (${scheme}): an invalid month shows the message under the field and sends nothing`, (await monthError.isVisible())
    && (await monthError.innerText()).includes('like 03/2026') && (await monthField.inputValue()) === '13/2026' && (await experienceLog()).length === 0);
  await monthField.fill('');
  await monthField.pressSequentially(EXPERIENCE_TYPED_MONTH_DIGITS);
  check(`experience (${scheme}): typing 032026 inserts the slash and shows 03/2026`, (await monthField.inputValue()) === EXPERIENCE_SHOWN_MONTH, await monthField.inputValue());
  check(`experience (${scheme}): typing clears the month message`, !(await monthError.isVisible()));
  await pg.screenshot({ path: `${SHOTS}/experience-month-typed-${scheme}.png` });
  await dialog.getByLabel('Waiting to apply took (months)').fill(String(EXPERIENCE_SENT_WAIT));
  await dialog.getByLabel('Processing took (months)').fill(String(EXPERIENCE_SENT_PROCESSING));
  await dialog.getByRole('button', { name: 'Send' }).click();
  await dialog.getByText('Thank you. Your experience counts once at least 5 people have shared theirs for this office.').waitFor();
  check(`experience (${scheme}): the success state shows`, true);
  const [sent] = await experienceLog();
  check(`experience (${scheme}): Send after the solve finished uses the proof solved ahead, no second challenge`,
    (await experienceState()).challenges === 1);
  check(`experience (${scheme}): the request body keys are exactly the allowed set`,
    JSON.stringify(Object.keys(sent).sort()) === JSON.stringify([...EXPERIENCE_WIRE_KEYS].sort()), Object.keys(sent).join(','));
  check(`experience (${scheme}): the body holds the typed figures and no fact id as a key`, sent.certificate_month === EXPERIENCE_SENT_MONTH
    && sent.wait_months === EXPERIENCE_SENT_WAIT && sent.processing_months === EXPERIENCE_SENT_PROCESSING
    && !Object.keys(sent).some((key) => EXPERIENCE_FACT_IDS.has(key)), JSON.stringify(sent));
  await dialog.getByRole('button', { name: 'Close' }).click();
};

for (const scheme of shouldSkipGroup('experience button and dialog') ? [] : ['light', 'dark']) { // Both colour schemes: the button, then the dialog end to end.
  const { pg, context } = await openLeipzigCard({ colorScheme: scheme });
  await checkExperienceButton(pg, scheme);
  await checkExperienceDialog(pg, scheme);
  await context.close();
}

if (!shouldSkipGroup('experience dialog switched off')) { // Switch off: the shell says false, so the card has no button.
  const { pg, context } = await openLeipzigCard({}, { experiencesAttribute: 'false' });
  check('experience off: no "Share my experience" button on the card', (await pg.getByRole('button', { name: EXPERIENCE_BUTTON_NAME }).count()) === 0);
  await context.close(); }

if (!shouldSkipGroup('experience phone sheet')) { // Phone: the button and the dialog fit the sheet.
  const { pg, context } = await openLeipzigCard({ viewport: PHONE_VIEWPORT });
  await pg.screenshot({ path: `${SHOTS}/phone-authority-experience-sheet.png` });
  await pg.locator('.rm-authority-card').getByRole('button', { name: EXPERIENCE_BUTTON_NAME }).click();
  await pg.locator('.rm-report-dialog').waitFor();
  const box = await pg.locator('.rm-report-dialog').boundingBox();
  check('experience phone: the dialog fits the viewport width', box.x >= -LAYOUT_TOLERANCE_PX && box.x + box.width <= PHONE_VIEWPORT.width + LAYOUT_TOLERANCE_PX, JSON.stringify(box));
  await pg.screenshot({ path: `${SHOTS}/phone-experience-dialog.png` });
  await context.close(); }

// Invitation on offices without any figure: shown above the button only when experiences are on.
// Barnim has no figure at all and Frankfurt (Oder) an official total in the shipped data; both cases are proven here.
const NO_FIGURE_AGS = '12060';
const OFFICIAL_FIGURE_AGS = '12053';
const GAP_LINE_SELECTOR = '[data-testid="experience-gap"]';
const GAP_LINE_TEXT = 'No waiting time known for this office yet. Went through naturalisation here? Your experience fills the map.';
const SHARE_TOOLTIP_SUFFIX = ' · Share your experience';
const gapLineCount = (pg) => pg.locator('.rm-authority-card').locator(GAP_LINE_SELECTOR).count();
const checkGapLineAboveButton = async (pg, label) => {
  const card = pg.locator('.rm-authority-card');
  const line = card.locator(GAP_LINE_SELECTOR);
  check(`gap line (${label}): visible with the exact text`, await line.isVisible() && (await line.textContent()) === GAP_LINE_TEXT);
  const [lineBox, buttonBox] = await Promise.all([line.boundingBox(), card.getByRole('button', { name: EXPERIENCE_BUTTON_NAME }).boundingBox()]);
  check(`gap line (${label}): sits above the button`, lineBox.y + lineBox.height <= buttonBox.y + LAYOUT_TOLERANCE_PX, JSON.stringify({ lineBox, buttonBox }));
};
const districtTitles = (pg) => pg.locator('.rm-layer-districts .rm-district').evaluateAll(
  (paths) => paths.map((path) => ({ isNoData: path.classList.contains('rm-nodata'), title: path.querySelector('title').textContent })));
for (const scheme of shouldSkipGroup('experience gap line and tooltip') ? [] : ['light', 'dark']) {
  const { pg, context } = await openAuthorityCard(NO_FIGURE_AGS, { colorScheme: scheme });
  await checkGapLineAboveButton(pg, scheme);
  await pg.screenshot({ path: `${SHOTS}/desktop-authority-gap-line-${scheme}.png` });
  const titles = await districtTitles(pg);
  const noData = titles.filter((entry) => entry.isNoData);
  check(`gap tooltip (${scheme}): both kinds of district exist in the fixture`, noData.length > 0 && noData.length < titles.length);
  check(`gap tooltip (${scheme}): every no-data district invites, no other district does`,
    titles.every((entry) => entry.title.endsWith(SHARE_TOOLTIP_SUFFIX) === entry.isNoData));
  await context.close();
}
if (!shouldSkipGroup('experience gap line, official figure')) { const { pg, context } = await openAuthorityCard(OFFICIAL_FIGURE_AGS);
  check('gap line: an office with an official figure still shows the button', await pg.getByRole('button', { name: EXPERIENCE_BUTTON_NAME }).isVisible());
  check('gap line: absent on an office with an official figure', (await gapLineCount(pg)) === 0);
  await context.close(); }
if (!shouldSkipGroup('experience gap line switched off')) { const { pg, context } = await openAuthorityCard(NO_FIGURE_AGS, {}, { experiencesAttribute: 'false' });
  check('gap line: absent on a no-figure office when experiences are off', (await gapLineCount(pg)) === 0);
  check('gap tooltip: no invitation when experiences are off', (await districtTitles(pg)).every((entry) => !entry.title.includes(SHARE_TOOLTIP_SUFFIX)));
  await context.close(); }
if (!shouldSkipGroup('experience gap line phone')) { const { pg, context } = await openAuthorityCard(NO_FIGURE_AGS, { viewport: PHONE_VIEWPORT });
  await checkGapLineAboveButton(pg, 'phone');
  await pg.screenshot({ path: `${SHOTS}/phone-authority-gap-line.png` });
  await context.close(); }

// Selecting never moves the map: the visitor compares many districts and zooms by hand.
const OFFSCREEN_ZOOM_CLICKS = 4;
const SCALE_TOLERANCE = 1e-6;
const SELECTION_PROBES = ['Leipzig (city)', 'Berlin'];
const DROPDOWN_PROBE = 'Stuttgart';
const SELECTED_DISTRICT_CLASS = 'rm-selected';
const OFFSCREEN_PROBE = 'Görlitz';
const readViewBoxText = (pg) => pg.locator('.rm-svg').getAttribute('viewBox');
const districtOptionValue = (pg, namePrefix) => pg.evaluate((prefix) => [...document.querySelectorAll('#rm-finder-select option')]
  .find((option) => option.textContent.startsWith(prefix))?.value, namePrefix);
const districtIntersectsMap = (pg, namePrefix) => pg.evaluate((prefix) => {
  const path = [...document.querySelectorAll('.rm-layer-districts .rm-district')].find((node) => node.getAttribute('aria-label').startsWith(prefix));
  const box = path.getBoundingClientRect();
  const map = document.querySelector('.rm-svg').getBoundingClientRect();
  return box.right > map.left && box.left < map.right && box.bottom > map.top && box.top < map.bottom;
}, namePrefix);
const openGermanyView = async (contextOptions) => {
  const opened = await openNaturalisationPage(contextOptions);
  await openTopicOnList(opened.pg, NATURALISATION_TOPIC);
  await opened.pg.waitForSelector('.rm-layer-districts .rm-district');
  await opened.pg.waitForTimeout(SETTLE_MS);
  return opened;
};
const checkThreeSelectionsKeepView = async (pg, label, { canClick }) => {
  const home = await readViewBoxText(pg);
  const card = pg.locator('.rm-authority-card');
  for (const name of SELECTION_PROBES) {
    const path = pg.locator(`.rm-layer-districts .rm-district[aria-label^="${name}"]`);
    if (canClick) await path.click();
    else await pg.selectOption('#rm-finder-select', await districtOptionValue(pg, name), { force: true });
    await card.waitFor({ state: 'visible' });
    await pg.waitForTimeout(SETTLE_MS);
    check(`selection (${label}): ${name} is highlighted and the view is unchanged`, (await path.getAttribute('class')).includes(SELECTED_DISTRICT_CLASS)
      && (await readViewBoxText(pg)) === home, `${home} -> ${await readViewBoxText(pg)}`);
  }
  await pg.selectOption('#rm-finder-select', await districtOptionValue(pg, DROPDOWN_PROBE), { force: true });
  await pg.waitForTimeout(SETTLE_MS);
  check(`selection (${label}): ${DROPDOWN_PROBE} from the dropdown, visible, leaves the view unchanged`,
    (await card.locator('h2').innerText()).includes(DROPDOWN_PROBE) && (await readViewBoxText(pg)) === home, await readViewBoxText(pg));
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(SETTLE_MS);
  check(`selection (${label}): closing the card does not move the map`, (await readViewBoxText(pg)) === home);
  await pg.selectOption('#rm-finder-select', await districtOptionValue(pg, DROPDOWN_PROBE), { force: true });
  await pg.waitForTimeout(SETTLE_MS);
};
{ const { pg, context } = await openGermanyView({});
  await checkThreeSelectionsKeepView(pg, 'desktop', { canClick: true });
  await pg.screenshot({ path: `${SHOTS}/desktop-germany-three-selections.png` });
  await context.close(); }
{ const { pg, context } = await openGermanyView({ viewport: PHONE_VIEWPORT, hasTouch: true });
  await checkThreeSelectionsKeepView(pg, 'phone', { canClick: false });
  await pg.screenshot({ path: `${SHOTS}/phone-germany-three-selections.png` });
  await context.close(); }
{ const { pg, context } = await openGermanyView({});
  for (let i = 0; i < OFFSCREEN_ZOOM_CLICKS; i += 1) await pg.getByRole('button', { name: 'Zoom in' }).click();
  await pg.waitForTimeout(SETTLE_MS);
  const before = await readViewBox(pg);
  check(`off-screen: ${OFFSCREEN_PROBE} starts outside the zoomed view`, !(await districtIntersectsMap(pg, OFFSCREEN_PROBE)));
  await pg.selectOption('#rm-finder-select', await districtOptionValue(pg, OFFSCREEN_PROBE), { force: true });
  await pg.locator('.rm-authority-card').waitFor({ state: 'visible' });
  await pg.waitForTimeout(SETTLE_MS);
  const after = await readViewBox(pg);
  check('off-screen: the dropdown pick pans (translation changed) without zooming (scale unchanged)',
    Math.abs(after[2] - before[2]) < SCALE_TOLERANCE && Math.abs(after[3] - before[3]) < SCALE_TOLERANCE && (after[0] !== before[0] || after[1] !== before[1]),
    `${before.join(' ')} -> ${after.join(' ')}`);
  check(`off-screen: ${OFFSCREEN_PROBE} is in the map after the pan`, await districtIntersectsMap(pg, OFFSCREEN_PROBE));
  await context.close(); }
{ const opened = await openNaturalisationPage({});
  const { pg, context } = opened;
  await pg.waitForSelector('.rm-country');
  // No topic yet: clicking a country on the topic step still opens its card in the result card.
  await pg.waitForTimeout(SETTLE_MS);
  const europe = await readViewBoxText(pg);
  for (const name of ['France', 'Germany']) {
    await pg.locator(`.rm-layer-covered [aria-label^="${name}:"]`).first().click();
    await pg.locator('.rm-result-place > :visible').first().waitFor();
    await pg.waitForTimeout(SETTLE_MS);
    check(`selection (Europe): clicking ${name} opens the card and the view is unchanged`, (await readViewBoxText(pg)) === europe, `${europe} -> ${await readViewBoxText(pg)}`);
  }
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(SETTLE_MS);
  check('selection (Europe): closing the country card does not move the map', (await readViewBoxText(pg)) === europe);
  await context.close(); }

// Bottom-right controls: the zoom group, metric switch, legend and finder never overlap and stay on screen.
const LAYOUT_VIEWPORTS = [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }, PHONE_VIEWPORT];
const DARK_LAYOUT_VIEWPORTS = [LAYOUT_VIEWPORTS[1], PHONE_VIEWPORT];
const CONTROL_SELECTORS = { zoom: '.rm-zoom-controls', metric: '.rm-metric-switch', legend: '.rm-legend', finder: '.rm-result-finder', sources: '.rm-sources-button' };
const OVERLAP_TOLERANCE_PX = 0.5;
/** The phone breakpoint of rights_map.css (`@media (max-width: 720px)`). */
const PHONE_MAX_WIDTH = 720;
const GERMANY_VIEW_SHOT_VIEWPORTS = ['1280x720', '1440x900'];
const boxesIntersect = (a, b) => a.x < b.x + b.width - OVERLAP_TOLERANCE_PX && b.x < a.x + a.width - OVERLAP_TOLERANCE_PX
  && a.y < b.y + b.height - OVERLAP_TOLERANCE_PX && b.y < a.y + a.height - OVERLAP_TOLERANCE_PX;

const checkControlLayout = async (pg, label) => {
  const viewport = pg.viewportSize();
  const boxes = {};
  for (const [name, selector] of Object.entries(CONTROL_SELECTORS)) {
    const locator = pg.locator(selector);
    if (await locator.count() && await locator.first().isVisible()) boxes[name] = await locator.first().boundingBox();
  }
  const names = Object.keys(boxes);
  const clashes = names.flatMap((a, i) => names.slice(i + 1).filter((b) => boxesIntersect(boxes[a], boxes[b])).map((b) => `${a}/${b}`));
  check(`${label}: zoom, metric switch, legend and finder do not intersect`, clashes.length === 0 && names.includes('zoom'),
    clashes.length ? clashes.join(' ') : names.join(','));
  const outside = names.filter((n) => boxes[n].x < 0 || boxes[n].y < 0 || boxes[n].x + boxes[n].width > viewport.width || boxes[n].y + boxes[n].height > viewport.height);
  check(`${label}: every control is inside the viewport`, outside.length === 0, outside.join(',') + ' ' + JSON.stringify(boxes));
  return names;
};

const layoutScenarios = [
  ...LAYOUT_VIEWPORTS.map((viewport) => ({ viewport, colorScheme: 'light' })),
  ...DARK_LAYOUT_VIEWPORTS.map((viewport) => ({ viewport, colorScheme: 'dark' })),
];
for (const { viewport, colorScheme } of layoutScenarios) {
  const size = `${viewport.width}x${viewport.height}`;
  const { pg, context } = await openNaturalisationPage({ viewport, colorScheme });
  await pg.waitForTimeout(SETTLE_MS);
  const europeNames = await checkControlLayout(pg, `Europe ${size} ${colorScheme}`);
  check(`Europe ${size} ${colorScheme}: no metric switch`, !europeNames.includes('metric'));
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await pg.waitForSelector('.rm-layer-districts .rm-district');
  await pg.waitForTimeout(SETTLE_MS);
  const germanyNames = await checkControlLayout(pg, `Germany ${size} ${colorScheme}`);
  const isPhone = viewport.width <= PHONE_MAX_WIDTH;
  check(`Germany ${size} ${colorScheme}: the metric switch and legend are ${isPhone ? 'behind "Legend & sources"' : 'shown'}`,
    germanyNames.includes('metric') === !isPhone && germanyNames.includes('legend') === !isPhone && germanyNames.includes('sources') === isPhone);
  if (colorScheme === 'light' && GERMANY_VIEW_SHOT_VIEWPORTS.includes(size)) await pg.screenshot({ path: `${SHOTS}/desktop-germany-controls-${size}.png` });
  await context.close();
}

// "Your current citizenship": one row per listed citizenship in the naturalisation panel (Ukraine and
// Georgia carry rule badges, primary-source links and a check date; Russia is not checked yet and
// shows neither), in light, dark and on a phone.
const ORIGIN_FACTSET = { fact_schema: 1, facts: { citizenships: ['UA', 'GE', 'RU'], de_residence_since: '2015' } };
const ORIGIN_UKRAINE_SOURCE_COUNT = 3;
const ORIGIN_GEORGIA_SOURCE_COUNT = 2;
const ORIGIN_SCENARIOS = [
  { name: 'desktop-light', options: { viewport: { width: 1440, height: 900 } } },
  { name: 'desktop-dark', options: { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' } },
  { name: 'phone-light', options: { viewport: PHONE_VIEWPORT, hasTouch: true }, isPhone: true },
];
for (const { name, options, isPhone } of ORIGIN_SCENARIOS) {
  const originContext = await browser.newContext(options);
  const originPage = await originContext.newPage();
  const originErrors = [];
  originPage.on('pageerror', (error) => originErrors.push(error.message));
  await originPage.addInitScript(([key, value]) => localStorage.setItem(key, value), ['relocat.factset.v1', JSON.stringify(ORIGIN_FACTSET)]);
  await originPage.goto(`${BASE}/map/`);
  await originPage.waitForSelector('.rm-country');
  await openTopicOnList(originPage, NATURALISATION_TOPIC);
  if (isPhone) await showSheetView(originPage, 'result');
  await originPage.waitForSelector('.rm-origin-row');
  const rows = originPage.locator('.rm-origin-row');
  check(`origin (${name}): one row per listed citizenship, in order`, (await rows.count()) === 3
    && (await rows.nth(0).getAttribute('data-origin')) === 'UA' && (await rows.nth(1).getAttribute('data-origin')) === 'GE'
    && (await rows.nth(2).getAttribute('data-origin')) === 'RU');
  const ukraineText = await rows.nth(0).innerText();
  check(`origin (${name}): Ukraine reads "Kept (since 16 January 2026)" with its https sources and a check date`,
    ukraineText.includes('Kept (since 16 January 2026)') && ukraineText.includes('Last checked:')
    && (await rows.nth(0).locator('a[href^="https://"]').count()) === ORIGIN_UKRAINE_SOURCE_COUNT);
  check(`origin (${name}): Georgia reads "Lost unless Georgia consents first" with its https source links`,
    (await rows.nth(1).innerText()).includes('Lost unless Georgia consents first')
    && (await rows.nth(1).locator('a[href^="https://"]').count()) === ORIGIN_GEORGIA_SOURCE_COUNT);
  const russiaText = await rows.nth(2).innerText();
  check(`origin (${name}): Russia reads "Not checked yet" with no link, check date or caution colour`,
    russiaText.includes('Not checked yet') && !russiaText.includes('Last checked')
    && (await rows.nth(2).locator('a').count()) === 0
    && !(await rows.nth(2).getAttribute('class')).includes('rm-origin-caution'));
  const overflow = await originPage.locator('.rm-origin').evaluate((node) => node.scrollWidth > node.clientWidth);
  check(`origin (${name}): the rows do not overflow their card`, !overflow);
  check(`origin (${name}): no page error`, originErrors.length === 0, originErrors.join(' | '));
  await originPage.locator('.rm-origin').scrollIntoViewIfNeeded();
  await originPage.screenshot({ path: `${SHOTS}/nat-origin-${name}.png` });
  await originContext.close();
}

// Regression: opening the authority topic with every required answer already stored crashed renderCountries
// (country legend built from labels the authority topic lacks) and left the map on "Loading borders…".
const PREFILLED_VIEWPORT = { width: 1137, height: 1180 };
const PREFILLED_FACTSET = { fact_schema: 1, facts: { de_residence_since: '2015', passport: 'expired', apostille: 'no', german: 'B2' } };
const LOADING_TEXT = 'Loading borders';
{ const prefilledContext = await browser.newContext({ viewport: PREFILLED_VIEWPORT });
  const prefilledPage = await prefilledContext.newPage();
  const prefilledErrors = [];
  prefilledPage.on('pageerror', (error) => prefilledErrors.push(error.message));
  await prefilledPage.addInitScript(([key, value]) => localStorage.setItem(key, value), [FACTSET_STORAGE_KEY, JSON.stringify(PREFILLED_FACTSET)]);
  await prefilledPage.goto(`${BASE}/map/`);
  await prefilledPage.waitForSelector('.rm-country');
  await openTopicOnList(prefilledPage, NATURALISATION_TOPIC);
  await prefilledPage.waitForSelector('.rm-layer-districts .rm-district');
  await prefilledPage.waitForTimeout(SETTLE_MS);
  check('pre-filled answers: no page error while opening Naturalisation', prefilledErrors.length === 0, prefilledErrors.join(' | '));
  const prefilledDistricts = await prefilledPage.locator('.rm-layer-districts .rm-district').count();
  check('pre-filled answers: the district layer has at least 390 paths', prefilledDistricts >= DISTRICT_PATHS_MIN, String(prefilledDistricts));
  check('pre-filled answers: the loading placeholder is gone', !(await prefilledPage.getByText(LOADING_TEXT).isVisible()));
  check('pre-filled answers: the metric switch and legend are visible',
    await prefilledPage.locator('.rm-metric-switch').isVisible() && await prefilledPage.locator('.rm-legend').isVisible());
  await prefilledContext.close(); }


// Phone layout: one fixed-height bottom card; the finder, metric switch and legend hide behind "Legend & sources".
const PHONE_SIZES = [{ width: 390, height: 844 }, { width: 455, height: 820 }];
const PHONE_SCHEMES = ['light', 'dark'];
const PHONE_SHEET_MAX_FRACTION = 0.45;
const SHEET_HEIGHT_TOLERANCE_PX = 1;
const SOURCES_BUTTON_NAME = 'Legend & sources';
const SOURCES_CLOSE_NAME = 'Close legend and sources';
const SOURCES_PANEL = '#rm-sources-panel';
const TP_TOPIC = /Ukrainian temporary protection/;
const TP_ANSWERS = [['ua_military_obligation', 'yes'], ['ua_holds_tp', 'no'], ['ua_exit_proof', 'no']];
const DESKTOP_SIZE = { width: 1440, height: 900 };
const PHONE_HIDDEN_CONTROLS = { 'metric switch': '.rm-metric-switch', legend: '.rm-legend' };
/** Box of whichever bottom card is showing (topic/wizard card or info card). */
const visibleCardBox = (pg) => pg.evaluate(() => {
  const card = [...document.querySelectorAll('.rm-wizard, .rm-result')].find((element) => element.getClientRects().length > 0);
  const { x, y, width, height } = card.getBoundingClientRect();
  return { x, y, width, height };
});
/** The step eyebrow must sit inside the card, below its top padding, with the card scrolled to the top. */
const checkCardStartsAtTop = async (pg, label) => {
  const layout = await pg.evaluate(() => {
    const card = [...document.querySelectorAll('.rm-wizard, .rm-result')].find((element) => element.getClientRects().length > 0);
    const eyebrow = card.querySelector('.rm-step-label');
    const cardBox = card.getBoundingClientRect();
    const eyebrowBox = eyebrow.getBoundingClientRect();
    return {
      scrollTop: card.scrollTop, paddingTop: parseFloat(getComputedStyle(card).paddingTop), eyebrowOffset: eyebrowBox.top - cardBox.top,
      eyebrowInside: eyebrowBox.top >= cardBox.top && eyebrowBox.bottom <= cardBox.bottom && eyebrowBox.height > 0,
    };
  });
  check(`${label}: the card is scrolled to the top`, layout.scrollTop === 0, JSON.stringify(layout));
  check(`${label}: the step eyebrow is inside the card`, layout.eyebrowInside, JSON.stringify(layout));
  check(`${label}: the eyebrow is at least the card's top padding below its top edge`, layout.eyebrowOffset >= layout.paddingTop - SHEET_HEIGHT_TOLERANCE_PX, JSON.stringify(layout));
};
const checkPhoneChrome = async (pg, label) => {
  for (const [name, selector] of Object.entries(PHONE_HIDDEN_CONTROLS)) {
    check(`${label}: the ${name} is not visible on the map`, !(await pg.locator(selector).first().isVisible()));
  }
  check(`${label}: the "${SOURCES_BUTTON_NAME}" button is visible`, await pg.getByRole('button', { name: SOURCES_BUTTON_NAME }).isVisible());
  const boxes = {
    topbar: await pg.locator('.rm-topbar').boundingBox(), card: await visibleCardBox(pg),
    zoom: await pg.locator('.rm-zoom-controls').boundingBox(), sources: await pg.locator('.rm-sources-button').boundingBox(),
  };
  const names = Object.keys(boxes);
  const clashes = names.flatMap((a, i) => names.slice(i + 1).filter((b) => boxesIntersect(boxes[a], boxes[b])).map((b) => `${a}/${b}`));
  check(`${label}: top bar, card, zoom group and button do not intersect`, clashes.length === 0, clashes.join(' ') || JSON.stringify(boxes));
  const zoomButton = await pg.locator('.rm-zoom-controls button').first().boundingBox();
  check(`${label}: the button is the size of a zoom button`, Math.abs(boxes.sources.width - zoomButton.width) <= SHEET_HEIGHT_TOLERANCE_PX
    && Math.abs(boxes.sources.height - zoomButton.height) <= SHEET_HEIGHT_TOLERANCE_PX, JSON.stringify([boxes.sources, zoomButton]));
};
/** Opens the panel, runs the checks that need it open, then closes it with Esc, a tap outside and ×. */
const checkSourcesPanel = async (pg, label, { hasMetricSwitch, hasLinks, shot }) => {
  const button = pg.getByRole('button', { name: SOURCES_BUTTON_NAME });
  await button.click();
  check(`${label}: the panel opens and the button reports it`, (await pg.locator(SOURCES_PANEL).isVisible()) && (await button.getAttribute('aria-expanded')) === 'true');
  check(`${label}: the panel shows the legend`, await pg.locator(`${SOURCES_PANEL} .rm-legend`).isVisible());
  check(`${label}: the panel ${hasMetricSwitch ? 'shows' : 'hides'} the metric switch`, (await pg.locator(`${SOURCES_PANEL} .rm-metric-switch`).isVisible()) === hasMetricSwitch);
  const attribution = pg.locator(`${SOURCES_PANEL} .rm-attribution`);
  check(`${label}: the panel shows the attribution text`, (await attribution.isVisible()) && (await attribution.innerText()).includes('Natural Earth'));
  if (hasLinks) check(`${label}: the attribution links are visible`, (await attribution.locator('a:visible').count()) >= 2);
  const panelBox = await pg.locator(SOURCES_PANEL).boundingBox();
  const viewport = pg.viewportSize();
  check(`${label}: the panel stays on screen and within 45% of the screen height`, panelBox.x >= 0 && panelBox.x + panelBox.width <= viewport.width
    && panelBox.height <= viewport.height * PHONE_SHEET_MAX_FRACTION + SHEET_HEIGHT_TOLERANCE_PX, JSON.stringify(panelBox));
  await pg.screenshot({ path: shot });
  await pg.keyboard.press('Escape');
  check(`${label}: Esc closes the panel and returns focus to the button`, !(await pg.locator(SOURCES_PANEL).isVisible())
    && (await pg.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === SOURCES_BUTTON_NAME);
  await button.click();
  await pg.locator('.rm-title').click();
  check(`${label}: a tap outside closes the panel`, !(await pg.locator(SOURCES_PANEL).isVisible()));
  await button.click();
  await pg.getByRole('button', { name: SOURCES_CLOSE_NAME }).click();
  check(`${label}: the × button closes the panel`, !(await pg.locator(SOURCES_PANEL).isVisible()));
};
for (const viewport of PHONE_SIZES) {
  for (const colorScheme of PHONE_SCHEMES) {
    const size = `${viewport.width}x${viewport.height}`;
    const tag = `phone ${size} ${colorScheme}`;
    const shotBase = `${SHOTS}/phone-${size}-${colorScheme}`;
    const maxHeight = viewport.height * PHONE_SHEET_MAX_FRACTION;
    const europe = await openNaturalisationPage({ viewport, colorScheme, hasTouch: true });
    await europe.pg.waitForTimeout(SETTLE_MS);
    const europeTopicBox = await visibleCardBox(europe.pg);
    await ensureUkrainianCitizenship(europe.pg);
    await openTopicOnList(europe.pg, TP_TOPIC);
    await showSheetView(europe.pg, 'answers'); // a topic with every required question answered opens on the result
    for (const [id, code] of TP_ANSWERS) await setFact(europe.pg, id, code);
    await europe.pg.waitForTimeout(SETTLE_MS);
    await europe.pg.screenshot({ path: `${shotBase}-europe.png` });
    const europeAnswerBox = await visibleCardBox(europe.pg);
    check(`${tag} Europe: the card is at most 45% of the screen and keeps its height from topic list to answers`,
      europeTopicBox.height <= maxHeight && Math.abs(europeAnswerBox.height - europeTopicBox.height) <= SHEET_HEIGHT_TOLERANCE_PX,
      `${europeTopicBox.height} / ${europeAnswerBox.height} <= ${maxHeight}`);
    await checkPhoneChrome(europe.pg, `${tag} Europe`);
    await checkSourcesPanel(europe.pg, `${tag} Europe`, { hasMetricSwitch: false, hasLinks: false, shot: `${shotBase}-sources-europe.png` });
    await europe.context.close();

    const { pg, context } = await openNaturalisationPage({ viewport, colorScheme, hasTouch: true });
    await openTopicOnList(pg, NATURALISATION_TOPIC);
    await pg.waitForSelector('.rm-layer-districts .rm-district');
    await pg.waitForTimeout(SETTLE_MS);
    const topicBox = await visibleCardBox(pg);
    const mapBefore = await pg.locator('.rm-svg').boundingBox();
    await pg.screenshot({ path: `${shotBase}-germany-topic.png` });
    await checkPhoneChrome(pg, `${tag} Germany`);
    await checkCardStartsAtTop(pg, `${tag} Germany step 2`);
    await pg.selectOption('#rm-finder-select', LEIPZIG_CITY_AGS, { force: true }); // force: the finder is hidden on a phone
    await pg.locator('.rm-authority-card').waitFor({ state: 'visible' });
    await pg.waitForTimeout(SETTLE_MS);
    const authorityBox = await visibleCardBox(pg);
    const mapDuring = await pg.locator('.rm-svg').boundingBox();
    await pg.screenshot({ path: `${shotBase}-germany-authority.png` });
    await checkPhoneChrome(pg, `${tag} Germany authority card`);
    await pg.keyboard.press('Escape');
    await pg.locator('.rm-authority-card').waitFor({ state: 'hidden' });
    await pg.waitForTimeout(SETTLE_MS);
    // Closing a place leaves the sheet on the result; the pill's Edit brings the answers card back.
    await showSheetView(pg, 'answers');
    await checkCardStartsAtTop(pg, `${tag} Germany back from the authority card`);
    const heights = [topicBox.height, authorityBox.height, (await visibleCardBox(pg)).height];
    check(`${tag} Germany: the topic card and the authority card have the same height (±1px), before and after`,
      heights.every((height) => Math.abs(height - topicBox.height) <= SHEET_HEIGHT_TOLERANCE_PX), heights.join(' / '));
    check(`${tag} Germany: the bottom card is at most 45% of the screen`, heights.every((height) => height <= maxHeight), `${heights.join(' / ')} <= ${maxHeight}`);
    check(`${tag} Germany: the card keeps its edge and the map its area when a district opens`,
      Math.abs(authorityBox.y - topicBox.y) <= SHEET_HEIGHT_TOLERANCE_PX && Math.abs(mapDuring.height - mapBefore.height) <= SHEET_HEIGHT_TOLERANCE_PX,
      JSON.stringify({ topicBox, authorityBox, mapBefore, mapDuring }));
    await checkSourcesPanel(pg, `${tag} Germany`, { hasMetricSwitch: true, hasLinks: true, shot: `${shotBase}-sources-germany.png` });
    await context.close();
  }
}
{ // Desktop is unchanged: finder, metric switch and legend show, and the phone button does not.
  const { pg, context } = await openNaturalisationPage({ viewport: DESKTOP_SIZE });
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await pg.waitForSelector('.rm-layer-districts .rm-district');
  await pg.waitForTimeout(SETTLE_MS);
  for (const [name, selector] of Object.entries(PHONE_HIDDEN_CONTROLS)) {
    check(`desktop 1440x900: the ${name} is visible`, await pg.locator(selector).first().isVisible());
  }
  check('desktop 1440x900: the place select (result card header) is visible', await pg.locator('#rm-finder-select').isVisible());
  check('desktop 1440x900: the "Legend & sources" button is hidden', !(await pg.getByRole('button', { name: SOURCES_BUTTON_NAME }).isVisible()));
  await context.close(); }

// Demand tracking: the topic-open counter and the vote link
const TOPIC_OPEN_LOG_URL = `${BASE}/__test/topic-opens`;
const TOPIC_OPEN_RESET_URL = `${BASE}/__test/topic-opens-reset`;
const TOPIC_STATS_ATTRIBUTE_ON = 'data-topic-stats-enabled="true"';
const TOPIC_STATS_ATTRIBUTE_OFF = 'data-topic-stats-enabled="false"';
const RETENTION_ATTRIBUTE_PATTERN = /data-request-log-retention-days="[^"]*"/;
const RETENTION_DAYS_SHOWN = '14';
const RETENTION_ATTRIBUTE_SHOWN = `data-request-log-retention-days="${RETENTION_DAYS_SHOWN}"`;
const INVALID_RETENTION_ATTRIBUTES = ['', '0', '-3', 'abc', '1.5'].map((value) => `data-request-log-retention-days="${value}"`);
const REQUEST_LOG_SENTENCE = `and deletes it after ${RETENTION_DAYS_SHOWN} days.`;
const INTRO_PHRASE = 'none of your answers stored on our servers';
const BACK_TO_TOPICS_NAME = 'All topics';
const TOPIC_COUNTER_NOTICE_PHRASE = 'counted without any answer';
const privacyPanelText = (pg) => pg.locator('#rm-privacy-panel').textContent();
const VOTE_LINK_NAME = 'Vote for the next topic →';
const TOPIC_REVISIT_ORDER = [0, 1, 2, 0, 1, 2];
const TOPIC_REVISIT_DISTINCT_TOPICS = 3;
const topicOpenBodies = async () => (await (await fetch(TOPIC_OPEN_LOG_URL)).json()).bodies;
const openTopicStatsPage = async (attribute, retentionAttribute = RETENTION_ATTRIBUTE_SHOWN) => {
  await fetch(TOPIC_OPEN_RESET_URL);
  const pg = await context.newPage();
  await pg.route(`${BASE}/map/`, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(TOPIC_STATS_ATTRIBUTE_ON, attribute)
      .replace(RETENTION_ATTRIBUTE_PATTERN, retentionAttribute);
    await route.fulfill({ response, body });
  });
  await pg.goto(`${BASE}/map/`);
  await pg.waitForSelector('.rm-topic');
  return pg;
};
if (!shouldSkipGroup('topic stats')) {
  const offPage = await openTopicStatsPage(TOPIC_STATS_ATTRIBUTE_OFF);
  await offPage.locator('.rm-topic:not(.rm-topic-planned)').first().click();
  await offPage.waitForTimeout(SETTLE_MS);
  check('topic stats off: opening a topic sends no counter request', (await topicOpenBodies()).length === 0);
  check('topic stats off: the privacy panel does not mention the counter', !(await privacyPanelText(offPage)).includes(TOPIC_COUNTER_NOTICE_PHRASE));
  check('topic stats off: the intro says none of your answers are stored on our servers', (await privacyPanelText(offPage)).includes(INTRO_PHRASE));
  await offPage.close();

  for (const invalidAttribute of INVALID_RETENTION_ATTRIBUTES) {
    const invalidPage = await openTopicStatsPage(TOPIC_STATS_ATTRIBUTE_ON, invalidAttribute);
    await invalidPage.locator('.rm-topic:not(.rm-topic-planned)').first().click();
    await invalidPage.waitForTimeout(SETTLE_MS);
    check(`topic stats on, retention ${invalidAttribute}: no counter request`, (await topicOpenBodies()).length === 0);
    check(`topic stats on, retention ${invalidAttribute}: no counter paragraph`, !(await privacyPanelText(invalidPage)).includes(TOPIC_COUNTER_NOTICE_PHRASE));
    await invalidPage.close();
  }

  const onPage = await openTopicStatsPage(TOPIC_STATS_ATTRIBUTE_ON);
  const onPanelText = await privacyPanelText(onPage);
  check('topic stats on: the privacy panel states the counter', onPanelText.includes(TOPIC_COUNTER_NOTICE_PHRASE));
  check('topic stats on: the request-log sentence carries the days from the page', onPanelText.includes(REQUEST_LOG_SENTENCE));
  const voteLink = onPage.getByRole('link', { name: VOTE_LINK_NAME });
  const voteRel = (await voteLink.getAttribute('rel')) ?? '';
  check('vote link: points at the ideas-board post for the next topic, opens a new tab, rel has noopener',
    (await voteLink.getAttribute('href')) === NEXT_TOPIC_URL
    && (await onPage.locator('#rights-map').getAttribute('data-next-topic-url')) === NEXT_TOPIC_URL
    && (await voteLink.getAttribute('target')) === '_blank' && voteRel.split(' ').includes('noopener'), voteRel);
  const topicButtons = onPage.locator('.rm-topic:not(.rm-topic-planned)');
  await topicButtons.nth(0).click();
  await onPage.getByRole('button', { name: BACK_TO_TOPICS_NAME }).click();
  await topicButtons.nth(0).click();
  await onPage.getByRole('button', { name: BACK_TO_TOPICS_NAME }).click();
  await topicButtons.nth(1).click();
  await onPage.waitForTimeout(SETTLE_MS);
  const sentBodies = await topicOpenBodies();
  check('topic stats on: one request per topic per load (three opens of two topics send two)', sentBodies.length === 2, String(sentBodies.length));
  check('topic stats on: every body has exactly the key topic_id',
    sentBodies.every((body) => JSON.stringify(Object.keys(JSON.parse(body))) === JSON.stringify(['topic_id'])), sentBodies.join(' '));
  // Going through "All topics" into each topic again and again: still one request per topic.
  for (const index of TOPIC_REVISIT_ORDER) {
    await onPage.getByRole('button', { name: BACK_TO_TOPICS_NAME }).click();
    await topicButtons.nth(index).click();
  }
  await onPage.waitForTimeout(SETTLE_MS);
  const revisitTopicIds = (await topicOpenBodies()).map((body) => JSON.parse(body).topic_id);
  check('topic stats on: revisiting topics through All topics sends at most one request per topic',
    new Set(revisitTopicIds).size === revisitTopicIds.length && revisitTopicIds.length === TOPIC_REVISIT_DISTINCT_TOPICS, revisitTopicIds.join(' '));
  await onPage.close();
}

// Network audit
const origin =new URL(BASE).origin;
const offOrigin = requests.filter((u) => new URL(u).origin !== origin && !u.startsWith('data:'));
check('no off-origin requests', offOrigin.length === 0, offOrigin.join(','));
const rules = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
// The sticky site header and the Rights map bar never overlap, at any scroll position.
const STICKY_VIEWPORTS = [{ width: 1440, height: 900 }, { width: PHONE_WIDTH, height: 844 }];
const STICKY_SCROLL_FRACTIONS = [0, 0.5, 1];
const STICKY_SCHEMES = ['light', 'dark'];
const isBoxInViewport = (box, viewport) => box.y + box.height > 0 && box.y < viewport.height;
for (const viewport of shouldSkipGroup('sticky site header') ? [] : STICKY_VIEWPORTS) {
  for (const colorScheme of STICKY_SCHEMES) {
    const stickyContext = await browser.newContext({ viewport, colorScheme });
    const stickyPage = await stickyContext.newPage();
    await stickyPage.goto(`${BASE}/map/`);
    await stickyPage.waitForSelector('.rm-country');
    const maxScroll = await stickyPage.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    const overlaps = [];
    for (const fraction of STICKY_SCROLL_FRACTIONS) {
      await stickyPage.evaluate((y) => window.scrollTo(0, y), Math.round(maxScroll * fraction));
      await stickyPage.waitForTimeout(SETTLE_MS);
      const header = await stickyPage.locator('.top').boundingBox();
      const bar = await stickyPage.locator('.rm-topbar').boundingBox();
      if (isBoxInViewport(header, viewport) && isBoxInViewport(bar, viewport) && boxesIntersect(header, bar)) {
        overlaps.push(`${fraction}: ${JSON.stringify({ header, bar })}`);
      }
      if (fraction === 1) await stickyPage.screenshot({ path: `${SHOTS}/sticky-${viewport.width}x${viewport.height}-${colorScheme}-scrolled.png` });
    }
    check(`sticky header: never overlaps the Rights map bar (${viewport.width}x${viewport.height}, ${colorScheme})`, overlaps.length === 0, overlaps.join(' | '));
    await stickyContext.close();
  }
}

if (!shouldSkipGroup('community figures')) { // Community figures: fetched only while the shell says so, fail quietly, fill gaps but never beat a sourced figure.
  const COMMUNITY_HITS_URL = `${BASE}/__test/community-hits`;
  const setCommunityMode = (mode) => fetch(`${BASE}/__test/community-mode?mode=${mode}`);
  const communityHits = async () => (await (await fetch(COMMUNITY_HITS_URL)).json()).hits;
  const BARNIM = '.rm-layer-districts .rm-district[aria-label^="Barnim"]';
  const FRANKFURT = '.rm-layer-districts .rm-district[aria-label^="Frankfurt (Oder)"]';
  const NO_DATA_CLASS = 'rm-nodata';
  const COMMUNITY_HEADLINE = 'About 12 months';
  const COMMUNITY_SUMMARY = '5–9 reports · typically 9–15';
  const FRANKFURT_COMMUNITY_ROW_TEXT = 'Community · 10–19 reports: about 60 months (typically 54–63)';
  const FAILING_TEXT = /could not|error|failed/i;
  const open = async (communityAttribute) => {
    const opened = await openNaturalisationPage({}, { communityAttribute });
    await openTopicOnList(opened.pg, /Naturalisation/);
    await opened.pg.waitForSelector('.rm-layer-districts .rm-district');
    return opened;
  };
  const snapshot = async (pg) => ({
    barnim: { cls: await pg.locator(BARNIM).getAttribute('class'), label: await pg.locator(BARNIM).getAttribute('aria-label') },
    frankfurt: { cls: await pg.locator(FRANKFURT).getAttribute('class'), label: await pg.locator(FRANKFURT).getAttribute('aria-label') },
  });

  await setCommunityMode('ok');
  const hitsBeforeOff = await communityHits();
  const off = await open('false');
  const offSnapshot = await snapshot(off.pg);
  check('community off: the shell publishes the switch as false and nothing is fetched',
    (await off.pg.locator('#rights-map').getAttribute('data-community-enabled')) === 'false' && (await communityHits()) === hitsBeforeOff);
  check('community off: the gap district stays "no data"', offSnapshot.barnim.cls.includes(NO_DATA_CLASS), offSnapshot.barnim.cls);
  await off.context.close();

  const hitsBeforeOn = await communityHits();
  const problemsBeforeOn = consoleProblems.length;
  const on = await open('true');
  await on.pg.waitForFunction((selector) => !document.querySelector(selector).classList.contains('rm-nodata'), BARNIM);
  const onSnapshot = await snapshot(on.pg);
  check('community on: fetched exactly once', (await communityHits()) === hitsBeforeOn + 1);
  check('community on: the gap district gets a bucket fill, not the no-data hatch',
    !onSnapshot.barnim.cls.includes(NO_DATA_CLASS) && /rm-bucket-\d/.test(onSnapshot.barnim.cls), onSnapshot.barnim.cls);
  check('community on: a district with an official figure keeps its official class and label',
    JSON.stringify(onSnapshot.frankfurt) === JSON.stringify(offSnapshot.frankfurt), JSON.stringify(onSnapshot.frankfurt));
  await on.pg.locator(BARNIM).click();
  const card = on.pg.locator('.rm-authority-card');
  await card.waitFor({ state: 'visible' });
  const cardText = await card.innerText();
  const totalBlock = card.locator('.rm-time-total').first();
  const totalHeadline = await totalBlock.locator('.rm-time-value').first().innerText();
  check('community on: with no sourced total the headline is "About M months", not "No data"', totalHeadline === COMMUNITY_HEADLINE, totalHeadline);
  check('community on: the Community badge and the count line follow the headline',
    (await totalBlock.locator('.rm-time-meta .rm-source-community').first().innerText()) === 'Community'
    && (await totalBlock.locator('.rm-time-community').first().innerText()) === COMMUNITY_SUMMARY, cardText);
  check('community on: the card shows the Community badge and no exact report count',
    (await card.locator('.rm-source-community').count()) >= 1 && !/\b\d+ reports\b/.test(cardText.replace(/5–9 reports/g, '')));
  await on.pg.getByRole('button', { name: 'Details' }).click();
  check('community on: Details carry the wait and processing community rows', (await card.locator('.rm-time-details .rm-time-community').count()) === 2);
  const processingValue = await card.locator('.rm-time-details .rm-time-proc .rm-time-value').innerText();
  check('community on: Details show "About M months" for processing instead of "No data"', processingValue === 'About 6 months', processingValue);
  check('community on: no console problems', consoleProblems.length === problemsBeforeOn, consoleProblems.slice(problemsBeforeOn).join(' | '));
  await on.pg.screenshot({ path: `${SHOTS}/desktop-community-card-light.png` });
  await on.pg.locator('.rm-layer-districts').screenshot({ path: `${SHOTS}/desktop-community-map.png` });
  await on.pg.locator(FRANKFURT).click();
  await card.getByText(/Frankfurt/).first().waitFor({ state: 'visible' });
  const sourcedText = (await card.innerText()).replace(/\s+/g, ' ');
  check('community on: a sourced total keeps its headline and the community line sits under it',
    sourcedText.includes(FRANKFURT_COMMUNITY_ROW_TEXT) && !sourcedText.includes(COMMUNITY_HEADLINE), sourcedText);
  await on.context.close();

  const darkContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const darkPage = await darkContext.newPage();
  await darkPage.goto(`${BASE}/map/`);
  await darkPage.waitForSelector('.rm-country');
  await openTopicOnList(darkPage, /Naturalisation/);
  await darkPage.waitForSelector('.rm-layer-districts .rm-district');
  await darkPage.waitForFunction((selector) => !document.querySelector(selector).classList.contains('rm-nodata'), BARNIM);
  await darkPage.locator(BARNIM).click();
  await darkPage.locator('.rm-authority-card .rm-time-community').first().waitFor({ state: 'visible' });
  await darkPage.screenshot({ path: `${SHOTS}/desktop-community-card-dark.png` });
  await darkContext.close();

  await setCommunityMode('failing');
  const problemsBeforeFailing = consoleProblems.length;
  const failing = await open('true');
  await failing.pg.locator(BARNIM).click();
  const failingCard = failing.pg.locator('.rm-authority-card');
  await failingCard.waitFor({ state: 'visible' });
  check('community 500: no error text, no community row, the gap district stays "no data"',
    !FAILING_TEXT.test(await failing.pg.locator('#rights-map').innerText()) && (await failingCard.locator('.rm-time-community').count()) === 0
    && (await failing.pg.locator(BARNIM).getAttribute('class')).includes(NO_DATA_CLASS));
  // Chromium itself logs the 500 as "Failed to load resource"; that is the browser, not page code. Anything else stays a problem.
  const browserLoggedFailure = /status of 500/;
  const ownProblems = consoleProblems.splice(problemsBeforeFailing).filter((text) => !browserLoggedFailure.test(text));
  consoleProblems.push(...ownProblems);
  check('community 500: the map still works and the page raised no error of its own',
    (await failing.pg.locator('.rm-layer-districts .rm-district').count()) > 0 && ownProblems.length === 0, ownProblems.join(' | '));
  await failing.context.close();
  await setCommunityMode('empty');
}

// Citizenships list control: stored single-choice answers keep working, a second entry is possible, the limit holds.
{ const CITIZENSHIPS_LIMIT = 4;
  const LEGACY_NATIONALITY_FACTSET = { fact_schema: 1, facts: { nat: 'UA', ua_military_obligation: 'yes', ua_holds_tp: 'no', ua_exit_proof: 'no' } };
  const PHONE_VIEWPORT = { width: 390, height: 844 };
  const COUNTRY_STATUS = /rm-status-\w+/;
  /** Country name -> status class of every covered country: the colouring the visitor sees. */
  const colouredCountries = (pg) => pg.evaluate((statusPattern) => Object.fromEntries(
    [...document.querySelectorAll('.rm-layer-covered .rm-country')].map((element) => [
      element.getAttribute('aria-label').split(':')[0], (element.getAttribute('class').match(new RegExp(statusPattern)) ?? [''])[0],
    ])), COUNTRY_STATUS.source);
  const openTemporaryProtection = async (contextOptions, storedFactset) => {
    const citizenshipContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...contextOptions });
    const pg = await citizenshipContext.newPage();
    const pageErrors = [];
    pg.on('pageerror', (error) => pageErrors.push(error.message));
    if (storedFactset) await pg.addInitScript(([key, value]) => localStorage.setItem(key, value), [FACTSET_STORAGE_KEY, JSON.stringify(storedFactset)]);
    await pg.goto(`${BASE}/map/`);
    await pg.waitForSelector('.rm-country');
    // Read before any topic opens: a topic's defaults would otherwise fill in a citizenship the migration lost.
    await openProfilePage(pg);
    // The chip, not the store: the old {nat} answer is migrated in memory and written back only on the first change.
    const profileCitizenshipBeforeTopic = (await pg.locator('.rm-profile').locator(citizenshipRemoveSelector('UA')).count()) === 1;
    await closeProfilePage(pg);
    await openTopicOnList(pg, /Ukrainian temporary protection/);
    // On a phone a topic whose required questions are all answered opens on the result; these checks drive the answers card.
    if (await pg.locator('.rm-sheet-pill').isVisible()) await showSheetView(pg, 'answers');
    return { pg, citizenshipContext, pageErrors, profileCitizenshipBeforeTopic };
  };

  const baseline = await openTemporaryProtection({});
  // The topic no longer pre-fills the citizenship: the helper chose Ukraine on the topic list first.
  for (const [id, code] of TP_ANSWERS) await setFact(baseline.pg, id, code);
  const baselineColours = await colouredCountries(baseline.pg);
  check('citizenships baseline: Hungary ok, Germany restricted, Ukraine origin',
    baselineColours.Hungary === 'rm-status-ok' && baselineColours.Germany === 'rm-status-restricted' && baselineColours.Ukraine === 'rm-status-origin', JSON.stringify(baselineColours));
  await baseline.citizenshipContext.close();

  const legacy = await openTemporaryProtection({}, LEGACY_NATIONALITY_FACTSET);
  check('old stored {nat: "UA"}: the profile page already shows Ukraine before any topic is opened', legacy.profileCitizenshipBeforeTopic);
  check('old stored {nat: "UA"}: Temporary protection gives the same coloured countries as before',
    JSON.stringify(await colouredCountries(legacy.pg)) === JSON.stringify(baselineColours));
  check('old stored {nat: "UA"}: no page error', legacy.pageErrors.length === 0, legacy.pageErrors.join(' | '));

  const openTopicList = () => legacy.pg.getByRole('button', { name: 'All topics', exact: true }).click();
  const reopenTopic = async () => {
    await openTopicOnList(legacy.pg, /Ukrainian temporary protection/);
    if (await legacy.pg.locator('.rm-sheet-pill').isVisible()) await showSheetView(legacy.pg, 'answers');
  };
  await openTopicList();
  await citizenshipSelect(legacy.pg).selectOption('BY');
  check('adding a second citizenship shows both chips', (await citizenshipRemove(legacy.pg, 'UA').count()) === 1 && (await citizenshipRemove(legacy.pg, 'BY').count()) === 1);
  await reopenTopic();
  check('adding a second citizenship keeps Temporary protection working', JSON.stringify(await colouredCountries(legacy.pg)) === JSON.stringify(baselineColours));
  await openTopicList();
  const offered = await citizenshipSelect(legacy.pg).locator('option').evaluateAll((options) => options.map((option) => option.value));
  check('a chosen citizenship is not offered again (no duplicates)', !offered.includes('UA') && !offered.includes('BY') && offered.includes('RU'), offered.join(','));
  await citizenshipSelect(legacy.pg).selectOption('RU');
  await citizenshipSelect(legacy.pg).selectOption('KZ');
  check(`at ${CITIZENSHIPS_LIMIT} citizenships the select is gone and a note explains the limit`,
    (await legacy.pg.locator('.rm-list-chip').count()) === CITIZENSHIPS_LIMIT && (await citizenshipSelect(legacy.pg).count()) === 0
    && (await legacy.pg.locator('.rm-list-limit').count()) === 1);
  check('reaching the limit moves focus to the last chip remove button', (await activeFocusKey(legacy.pg)) === 'fact:citizenships:remove:KZ', String(await activeFocusKey(legacy.pg)));
  check('the limit note is a status message', (await legacy.pg.locator('.rm-list-limit').getAttribute('role')) === 'status');
  await citizenshipRemove(legacy.pg, 'KZ').focus();
  await legacy.pg.keyboard.press('Enter');
  check('a remove button works from the keyboard and brings the select back', !(await hasCitizenship(legacy.pg, 'KZ')) && (await citizenshipSelect(legacy.pg).count()) === 1);
  check('removing the last chip moves focus to the previous chip remove button', (await activeFocusKey(legacy.pg)) === 'fact:citizenships:remove:RU', String(await activeFocusKey(legacy.pg)));
  await citizenshipRemove(legacy.pg, 'BY').focus();
  await legacy.pg.keyboard.press('Enter');
  check('removing a middle chip moves focus to the next chip remove button', (await activeFocusKey(legacy.pg)) === 'fact:citizenships:remove:RU', String(await activeFocusKey(legacy.pg)));
  await citizenshipSelect(legacy.pg).selectOption('BY');
  check('each chip has an accessible remove name', (await citizenshipRemove(legacy.pg, 'UA').getAttribute('aria-label')) === 'Remove Ukraine');
  const stored = await legacy.pg.evaluate((key) => JSON.parse(localStorage.getItem(key)), FACTSET_STORAGE_KEY);
  check('the store holds the list and the old nat answer is gone', JSON.stringify(stored.facts.citizenships) === JSON.stringify(['UA', 'RU', 'BY']) && !('nat' in stored.facts) && stored.fact_schema === rules.fact_schema, JSON.stringify(stored));
  await legacy.citizenshipContext.close();

  const SCREENSHOT_CASES = [['light', {}, 'desktop'], ['dark', { colorScheme: 'dark' }, 'desktop'], ['phone', { viewport: PHONE_VIEWPORT, isMobile: true, hasTouch: true }, 'phone']];
  for (const [label, contextOptions, layout] of SCREENSHOT_CASES) {
    const shot = await openTemporaryProtection(contextOptions, LEGACY_NATIONALITY_FACTSET);
    await openProfilePage(shot.pg);
    await shot.pg.locator('.rm-profile').locator(citizenshipSelectSelector).selectOption('BY');
    await shot.pg.waitForTimeout(SETTLE_MS);
    const box = await shot.pg.locator('.rm-profile').boundingBox();
    const selectBox = await shot.pg.locator('.rm-profile').locator(citizenshipSelectSelector).boundingBox();
    const chipBoxes = await shot.pg.locator('.rm-profile .rm-list-chip').evaluateAll((chips) => chips.map((chip) => chip.getBoundingClientRect().toJSON()));
    const viewportWidth = (contextOptions.viewport ?? { width: 1440 }).width;
    check(`citizenships field (${label}): compact chips and the touch-sized select stay inside the screen`,
      chipBoxes.length === 2 && chipBoxes.every((chip) => chip.left >= 0 && chip.right <= viewportWidth && chip.height >= WCAG_MIN_TARGET_PX)
      && selectBox.x >= 0 && selectBox.x + selectBox.width <= viewportWidth && selectBox.height >= TOUCH_TARGET_PX, JSON.stringify({ chipBoxes, selectBox }));
    if (layout === 'phone') check('citizenships field (phone): the profile panel fits the screen width', box.x >= 0 && box.x + box.width <= viewportWidth, JSON.stringify(box));
    await shot.pg.locator('.rm-profile').screenshot({ path: `${SHOTS}/citizenships-field-${label}.png` });
    await shot.citizenshipContext.close();
  }
}


// Result card sweep: per layout and colour scheme, no page errors, no horizontal overflow in the wizard or
// the result card, no overlap with the finder / legend on wide layouts; writes the result-* screenshot set.
const RESULT_SWEEP_LAYOUTS = [
  ['desktop', { viewport: DESKTOP_SIZE }],
  ['tablet', { viewport: { width: 1024, height: 768 } }],
  ['phone', { viewport: PHONE_VIEWPORT, isMobile: true, hasTouch: true }],
];
const RESULT_SWEEP_SCHEMES = ['light', 'dark'];
const BLUE_CARD_TOPIC = /EU Blue Card/;
const RESULT_SWEEP_COLUMN_SELECTORS = ['.rm-wizard', '.rm-result'];
const RESULT_SWEEP_NEIGHBOUR_SELECTORS = ['.rm-legend-block'];

/** Selectors of the checked columns whose content is wider than their box (empty when none overflows). */
const overflowingColumns = (pg, selectors) => pg.evaluate((columnSelectors) => columnSelectors
  .filter((selector) => { const node = document.querySelector(selector); return node !== null && node.scrollWidth > node.clientWidth; }), selectors);

/** Sheet view that shows each checked column on a phone, where only the card of the shown view has a box. */
const RESULT_SWEEP_PHONE_VIEWS = [['answers', '.rm-wizard'], ['result', '.rm-result']];

/** Overflowing columns; on a phone each card is checked in its own sheet view and the original view is restored. */
const overflowingColumnsPerView = async (pg, isPhone) => {
  if (!isPhone) return overflowingColumns(pg, RESULT_SWEEP_COLUMN_SELECTORS);
  const originalView = await currentSheetView(pg);
  const found = [];
  for (const [view, selector] of RESULT_SWEEP_PHONE_VIEWS) {
    await showSheetView(pg, view);
    found.push(...await overflowingColumns(pg, [selector]));
  }
  await showSheetView(pg, originalView);
  return found;
};

/** Selectors of the visible finder / legend boxes that intersect the result card. */
const resultOverlaps = async (pg) => {
  const resultBox = await pg.locator('.rm-result').boundingBox();
  const found = [];
  for (const selector of RESULT_SWEEP_NEIGHBOUR_SELECTORS) {
    const neighbour = pg.locator(selector).first();
    const box = await neighbour.isVisible() ? await neighbour.boundingBox() : null;
    if (resultBox !== null && box !== null && resultBox.x < box.x + box.width && resultBox.x + resultBox.width > box.x
      && resultBox.y < box.y + box.height && resultBox.y + resultBox.height > box.y) found.push(selector);
  }
  return found;
};

/** Opens a fresh page for one layout and scheme, collecting its page errors and naming its screenshots. */
const openSweepPage = async (layout, scheme, contextOptions) => {
  const opened = await openNaturalisationPage({ ...contextOptions, colorScheme: scheme });
  const errors = [];
  opened.pg.on('pageerror', (error) => errors.push(error.message));
  return { ...opened, errors, label: `${layout}, ${scheme}`, shot: (scenario) => opened.pg.screenshot({ path: `${SHOTS}/result-${layout}-${scheme}-${scenario}.png` }) };
};

/** Checks one settled state: no sideways overflow, and (wide layouts) no overlap with the finder or legend. */
const checkResultLayout = async (sweep, what, { isPhone }) => {
  const overflowing = await overflowingColumnsPerView(sweep.pg, isPhone);
  check(`result sweep (${sweep.label}): ${what} does not overflow sideways`, overflowing.length === 0, overflowing.join(', '));
  if (isPhone) return;
  const overlapping = await resultOverlaps(sweep.pg);
  check(`result sweep (${sweep.label}): ${what} does not overlap the finder or the legend`, overlapping.length === 0, overlapping.join(', '));
};

for (const [layout, contextOptions] of RESULT_SWEEP_LAYOUTS) {
  for (const scheme of RESULT_SWEEP_SCHEMES) {
    const phoneOption = { isPhone: layout === 'phone' };
    const natural = await openSweepPage(layout, scheme, contextOptions);
    await openTopicOnList(natural.pg, NATURALISATION_TOPIC);
    await natural.pg.waitForSelector('.rm-layer-districts .rm-district');
    await natural.pg.waitForTimeout(SETTLE_MS);
    await checkResultLayout(natural, 'the naturalisation answers', phoneOption);
    await natural.shot('nat');
    await natural.pg.locator('.rm-layer-districts .rm-district[aria-label^="Berlin"]').click();
    await natural.pg.locator('.rm-result .rm-authority-card').waitFor({ state: 'visible' });
    await natural.pg.waitForTimeout(SETTLE_MS);
    await checkResultLayout(natural, 'the district result', phoneOption);
    await natural.shot('nat-district');
    check(`result sweep (${natural.label}): naturalisation raised no page error`, natural.errors.length === 0, natural.errors.join(' | '));
    await natural.context.close();

    const blueCard = await openSweepPage(layout, scheme, contextOptions);
    await blueCard.pg.getByRole('button', { name: BLUE_CARD_TOPIC }).click();
    if (phoneOption.isPhone) await showSheetView(blueCard.pg, 'answers');
    await setFact(blueCard.pg, 'bc_job_offer', 'yes');
    if (phoneOption.isPhone) await showSheetView(blueCard.pg, 'result');
    await blueCard.pg.waitForTimeout(SETTLE_MS);
    check(`result sweep (${blueCard.label}): Blue Card shows a summary line`, await blueCard.pg.locator('.rm-result-summary').isVisible());
    await checkResultLayout(blueCard, 'the Blue Card result', phoneOption);
    await blueCard.shot('bluecard');
    check(`result sweep (${blueCard.label}): Blue Card raised no page error`, blueCard.errors.length === 0, blueCard.errors.join(' | '));
    await blueCard.context.close();
  }
}

// Spacing: the checklist follows the estimate by the slot's flex gap alone (no extra cascade margin).
{ const { pg, context } = await openNaturalisationPage({ viewport: DESKTOP_SIZE });
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await pg.locator('.rm-estimate').waitFor({ state: 'visible' });
  const spacing = await pg.evaluate(() => {
    const slot = document.querySelector('.rm-requirements-slot');
    const estimate = slot.querySelector('.rm-estimate').getBoundingClientRect();
    const checklist = slot.querySelector('.rm-checklist').getBoundingClientRect();
    return { gap: checklist.top - estimate.bottom, flexGap: parseFloat(getComputedStyle(slot).rowGap) };
  });
  check('result card: the gap between the estimate and the checklist equals the slot flex gap', Math.abs(spacing.gap - spacing.flexGap) <= LAYOUT_TOLERANCE_PX && spacing.flexGap > 0, JSON.stringify(spacing));
  await context.close(); }

// Phone summary pill: the longest status ("Apply now · N to check") stays on one line inside the pill, and
// neither the pill nor anything around it is wider than the screen, down to the narrowest supported phone width.
const BADGE_CHECK_WIDTHS = [390, 320];
const BADGE_CHECK_HEIGHT = 844;
const APPLY_NOW_WITH_CHECK_FACTS = {
  citizenships: ['UA'], de_residence_since: '2015', german: 'B1', de_nat_test: 'yes', de_own_livelihood: 'yes', passport: 'expired',
};
for (const width of BADGE_CHECK_WIDTHS) {
  const context = await browser.newContext({ viewport: { width, height: BADGE_CHECK_HEIGHT }, hasTouch: true });
  const pg = await context.newPage();
  await pg.addInitScript((facts) => localStorage.setItem('relocat.factset.v1', JSON.stringify({ fact_schema: 1, facts })), APPLY_NOW_WITH_CHECK_FACTS);
  await pg.goto(`${BASE}/map/`);
  await pg.waitForSelector('.rm-country');
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await pg.locator('.rm-sheet-badge').waitFor({ state: 'visible' });
  const fit = await pg.evaluate(() => {
    const badge = document.querySelector('.rm-sheet-badge');
    const pill = document.querySelector('.rm-sheet-pill').getBoundingClientRect();
    const box = badge.getBoundingClientRect();
    return {
      text: badge.textContent, height: box.height, pageWidth: document.documentElement.scrollWidth, viewportWidth: window.innerWidth,
      rootWidth: document.querySelector('.rm-root').getBoundingClientRect().width, pillWidth: pill.width,
      topbarRight: document.querySelector('.rm-topbar').getBoundingClientRect().right, pillRight: pill.right,
      lineHeight: parseFloat(getComputedStyle(badge).lineHeight),
      inside: box.left >= pill.left && box.right <= pill.right && box.top >= pill.top && box.bottom <= pill.bottom,
    };
  });
  check(`phone pill (${width}px): the "Apply now · 1 to check" status is one line inside the pill`,
    fit.text === 'Apply now · 1 to check' && fit.height < fit.lineHeight * 1.5 && fit.inside, JSON.stringify(fit));
  // "Fits inside its bar" alone is vacuous when the bar grows, so the page, root, pill and top bar are bounded by the screen too.
  check(`phone pill (${width}px): nothing is wider than the screen (page, root, pill, top bar)`,
    fit.pageWidth <= fit.viewportWidth && fit.rootWidth <= fit.viewportWidth && fit.pillWidth <= fit.viewportWidth
      && fit.pillRight <= fit.viewportWidth && fit.topbarRight <= fit.viewportWidth, JSON.stringify(fit));
  await pg.screenshot({ path: `${SHOTS}/phone-${width}-badge.png` });
  await context.close();
}

{ // Phone, every required question answered: the sheet opens on the result with the pill saying Edit.
  const context = await browser.newContext({ viewport: PHONE_VIEWPORT, hasTouch: true });
  const pg = await context.newPage();
  await pg.addInitScript((facts) => localStorage.setItem('relocat.factset.v1', JSON.stringify({ fact_schema: 1, facts })), APPLY_NOW_WITH_CHECK_FACTS);
  await pg.goto(`${BASE}/map/`);
  await pg.waitForSelector('.rm-country');
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await pg.locator('.rm-sheet-pill').waitFor({ state: 'visible' });
  check('phone pill: with every required question answered the sheet opens on the result',
    (await currentSheetView(pg)) === 'result' && await pg.locator('.rm-result').isVisible() && await pg.locator('.rm-wizard').isHidden());
  await context.close(); }

// The place select moved into the result card, which is the bottom sheet on a phone: it must be
// reachable there (the old finder card was hidden) and fit the sheet at the narrowest supported width.
const MIN_PHONE_SELECT_WIDTH_PX = 120;
for (const width of BADGE_CHECK_WIDTHS) {
  const context = await browser.newContext({ viewport: { width, height: BADGE_CHECK_HEIGHT }, hasTouch: true });
  const pg = await context.newPage();
  await pg.addInitScript((facts) => localStorage.setItem('relocat.factset.v1', JSON.stringify({ fact_schema: 1, facts })), APPLY_NOW_WITH_CHECK_FACTS);
  await pg.goto(`${BASE}/map/`);
  await pg.waitForSelector('.rm-country');
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  // The select switches to District once the district layer has loaded; measure after that.
  await pg.waitForSelector('.rm-layer-districts .rm-district');
  await showSheetView(pg, 'result');
  const fit = await pg.evaluate(() => {
    const select = document.querySelector('#rm-finder-select');
    const label = select.closest('label').getBoundingClientRect();
    const box = select.getBoundingClientRect();
    const sheet = document.querySelector('.rm-result').getBoundingClientRect();
    return {
      isVisible: select.getClientRects().length > 0, width: box.width, labelText: select.closest('label').firstElementChild.textContent,
      insideSheet: box.left >= sheet.left && box.right <= sheet.right && label.right <= sheet.right,
      pageWidth: document.documentElement.scrollWidth, viewportWidth: window.innerWidth,
    };
  });
  check(`phone result sheet (${width}px): the District select is visible, fits the sheet and does not widen the page`,
    fit.isVisible && fit.labelText === 'District' && fit.insideSheet && fit.width >= MIN_PHONE_SELECT_WIDTH_PX && fit.pageWidth <= fit.viewportWidth, JSON.stringify(fit));
  await pg.screenshot({ path: `${SHOTS}/phone-${width}-result-select.png` });
  await context.close();
}

// Layout sweep: no horizontal overflow at four widths in both themes, no page error, keyboard reach of the
// ⋯ menu and the folds, and the before/after screenshot set (`redesign-<size>-<theme>-<state>.png`).
const SWEEP_SIZES = [
  { name: 'desktop', width: 1440, height: 900, isShot: true },
  { name: 'tablet', width: 1024, height: 768, isShot: true },
  { name: 'phone', width: PHONE_WIDTH, height: 844, isShot: true, hasTouch: true },
  { name: 'phone-narrow', width: 320, height: 740, isShot: false, hasTouch: true },
];
const SWEEP_SCHEMES = ['light', 'dark'];
const SWEEP_NATURALISATION_FACTS = { citizenships: ['UA'], de_residence_since: '2015', german: 'B1', de_nat_test: 'yes', de_own_livelihood: 'yes', passport: 'expired' };
// de_residence_since is a shared answer Blue Card does not use, so the shared-answers fold shows (it used to be the citizenship, now asked on the topic list).
const SWEEP_BLUE_CARD_FACTS = { degree: 'uni', bc_job_offer: 'no', german: 'B1', citizenships: ['UA'], de_residence_since: '2015' };
const SWEEP_BLUE_CARD_COUNTRY = 'FR';
const SWEEP_PHONE_MAX_WIDTH = 720;
const SWEEP_VIEW = { answers: 'answers', result: 'result' };
/** Elements whose box must sit inside the viewport: the page root, every card, the phone pill and the open menu. */
const SWEEP_BOX_SELECTORS = ['#rights-map', '.rm-wizard', '.rm-result', '.rm-sheet-pill', '.rm-authority-card', '.rm-answers-menu'];

/** Page, root and every visible card/pill compared with the viewport (a parent-relative check is vacuous when the parent grows). */
const measureOverflow = (pg) => pg.evaluate(({ selectors, tolerance }) => {
  const viewportWidth = window.innerWidth;
  const overflowing = [];
  for (const selector of selectors) {
    for (const node of document.querySelectorAll(selector)) {
      const box = node.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      if (box.left < -tolerance || box.right > viewportWidth + tolerance) overflowing.push(`${selector}[${Math.round(box.left)},${Math.round(box.right)}]`);
    }
  }
  const widest = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  return { viewportWidth, widest, overflowing, isPageWide: widest > viewportWidth + tolerance };
}, { selectors: SWEEP_BOX_SELECTORS, tolerance: LAYOUT_TOLERANCE_PX });

const checkNoOverflow = async (pg, label) => {
  const measured = await measureOverflow(pg);
  check(`sweep ${label}: page, root, cards and pill fit the viewport width`, !measured.isPageWide && measured.overflowing.length === 0, JSON.stringify(measured));
};

/** The first control of the answers card: Tabbing starts here because hundreds of district shapes precede it in the page. */
const SWEEP_TAB_START_SELECTOR = WIZARD_BACK_SELECTOR;

/** Tabs from the start of the answers card until `selector` has focus; false if it is never reached. */
const isReachableByTab = async (pg, selector) => {
  await pg.locator(SWEEP_TAB_START_SELECTOR).focus();
  for (let press = 0; press < MAX_TAB_PRESSES; press += 1) {
    await pg.keyboard.press('Tab');
    if (await pg.evaluate((query) => document.activeElement?.matches(query) ?? false, selector)) return true;
  }
  return false;
};

const SWEEP_FOLDS = [
  { key: 'hasSharedFold', selector: 'details.rm-shared-answers > summary', name: 'shared answers' },
  { key: 'hasLegalFold', selector: 'details.rm-legal > summary', name: 'legal basis' },
];

const checkKeyboardReach = async (pg, label, presentFolds) => {
  check(`sweep ${label}: the ⋯ answers menu button is reachable by Tab`, await isReachableByTab(pg, '.rm-answers-menu-button'));
  await pg.keyboard.press('Enter');
  await pg.keyboard.press('Tab');
  check(`sweep ${label}: Enter opens the menu and Tab moves focus into it`,
    await pg.evaluate(() => document.activeElement?.closest('.rm-answers-menu') != null));
  await pg.keyboard.press('Escape');
  check(`sweep ${label}: Escape closes the menu and returns focus to the ⋯ button`, !(await isAnswersMenuOpen(pg)) && await isFocusOnAnswersMenuButton(pg));
  for (const fold of SWEEP_FOLDS.filter((candidate) => presentFolds[candidate.key])) {
    check(`sweep ${label}: the ${fold.name} fold summary is reachable by Tab`, await isReachableByTab(pg, fold.selector));
    await pg.keyboard.press('Enter');
    check(`sweep ${label}: Enter opens the ${fold.name} fold`, await pg.evaluate((query) => document.querySelector(query).parentElement.open, fold.selector));
    await pg.keyboard.press('Enter');
  }
};

const openRedesignPage = async (size, scheme, facts) => {
  const opened = await openNaturalisationPage({ viewport: { width: size.width, height: size.height }, colorScheme: scheme, hasTouch: size.hasTouch === true });
  const errors = [];
  opened.pg.on('pageerror', (error) => errors.push(error.message));
  await opened.pg.evaluate(([key, value]) => localStorage.setItem(key, value), [FACTSET_STORAGE_KEY, JSON.stringify({ fact_schema: 1, facts })]);
  await opened.pg.reload();
  await opened.pg.waitForSelector('.rm-country');
  return { ...opened, errors };
};

const shootSweepState = async (pg, size, scheme, state) => {
  await pg.waitForTimeout(SETTLE_MS);
  if (size.isShot) await pg.screenshot({ path: `${SHOTS}/redesign-${size.name}-${scheme}-${state}.png` });
};

/** Phone shows one sheet at a time: pick which one the state is about (no-op on wider screens). */
const showSweepView = async (pg, size, view) => { if (size.width <= SWEEP_PHONE_MAX_WIDTH) await showSheetView(pg, view); };

/** Naturalisation: answers on the phone, then the Berlin district picked from the result header. */
const sweepNaturalisation = async (size, scheme, label) => {
  const { pg, context, errors } = await openRedesignPage(size, scheme, SWEEP_NATURALISATION_FACTS);
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await pg.waitForSelector('.rm-layer-districts .rm-district');
  await showSweepView(pg, size, SWEEP_VIEW.answers);
  await checkNoOverflow(pg, `${label} nat`);
  await shootSweepState(pg, size, scheme, 'nat');
  if (scheme === 'light' && size.name === 'desktop') await checkKeyboardReach(pg, `${label} nat`, {});
  await showSweepView(pg, size, SWEEP_VIEW.result);
  await pg.selectOption('#rm-finder-select', BERLIN_AGS, { force: true });
  await pg.locator('.rm-authority-card').waitFor({ state: 'visible' });
  await checkNoOverflow(pg, `${label} nat-district`);
  await checkDistrictNamedOnce(pg, `sweep ${label} nat-district`);
  await shootSweepState(pg, size, scheme, 'nat-district');
  check(`sweep ${label} nat: no page error`, errors.length === 0, errors.join(' | '));
  await context.close();
};

/** EU Blue Card: the result, then France picked from the result header. */
const sweepBlueCard = async (size, scheme, label) => {
  const { pg, context, errors } = await openRedesignPage(size, scheme, SWEEP_BLUE_CARD_FACTS);
  await pg.getByRole('button', { name: /EU Blue Card/ }).click();
  await showSweepView(pg, size, SWEEP_VIEW.result);
  await checkNoOverflow(pg, `${label} bluecard`);
  await shootSweepState(pg, size, scheme, 'bluecard');
  await pg.selectOption('#rm-finder-select', SWEEP_BLUE_CARD_COUNTRY, { force: true });
  await pg.locator('.rm-country-place').waitFor({ state: 'visible' });
  await checkNoOverflow(pg, `${label} bluecard-country`);
  await checkCountryNamedOnce(pg, `sweep ${label} bluecard-country`);
  await shootSweepState(pg, size, scheme, 'bluecard-country');
  if (scheme === 'light' && size.name === 'desktop') await checkKeyboardReach(pg, `${label} blue card`, { hasSharedFold: true, hasLegalFold: true });
  check(`sweep ${label} bluecard: no page error`, errors.length === 0, errors.join(' | '));
  await context.close();
};

// The result card names a place once (not in an eyebrow, a heading, a badge and the select),
// the phone answers sheet opens at its top, the topic step still offers the answers menu and the place select.
const FRANCE_NAME = 'France';
const FRANCE_VERDICT = 'Conditions missing';
const BERLIN_SELECT_PREFIX = 'Berlin';
const SHORT_PHONE = { width: PHONE_WIDTH, height: 520 };
const SELECT_HU = 'HU';

/**
 * How many times `wanted` shows in the result card: leaf elements that are really visible (a visually-hidden
 * heading is 1 px) plus the place select's shown option, which is the text the visitor reads in the select.
 */
const countVisibleResultText = (pg, wanted) => pg.evaluate((text) => {
  const isShown = (node) => { const box = node.getBoundingClientRect(); return box.width > 2 && box.height > 2; };
  const leaves = [...document.querySelectorAll('.rm-result *')].filter((node) => node.tagName !== 'OPTION' && node.tagName !== 'SELECT'
    && node.children.length === 0 && node.textContent.trim() === text && isShown(node));
  const select = document.querySelector('#rm-finder-select');
  const isSelectShowing = select !== null && isShown(select) && select.selectedOptions[0]?.textContent.trim() === text;
  return leaves.length + (isSelectShowing ? 1 : 0);
}, wanted);
const countVisible = (pg, selector) => pg.locator(selector).evaluateAll((nodes) => nodes.filter((node) => {
  const box = node.getBoundingClientRect();
  return box.width > 2 && box.height > 2;
}).length);

/** Blue Card with France open: one visible "France", one visible verdict, one × and no eyebrow in the result card. */
const checkCountryNamedOnce = async (pg, label) => {
  const verdict = ((await pg.locator('.rm-verdict').innerText()) ?? '').trim();
  check(`${label}: the verdict reads "${FRANCE_VERDICT}"`, verdict === FRANCE_VERDICT, verdict);
  check(`${label}: exactly one visible "${FRANCE_NAME}" in the result card`, (await countVisibleResultText(pg, FRANCE_NAME)) === 1, String(await countVisibleResultText(pg, FRANCE_NAME)));
  check(`${label}: exactly one visible "${FRANCE_VERDICT}" in the result card`, (await countVisibleResultText(pg, FRANCE_VERDICT)) === 1, String(await countVisibleResultText(pg, FRANCE_VERDICT)));
  check(`${label}: one visible × and no visible eyebrow in the result card`,
    (await countVisible(pg, '.rm-result .rm-icon-button')) === 1 && (await countVisible(pg, '.rm-result .rm-eyebrow')) === 0);
  check(`${label}: the hidden country heading is still the region's label`,
    (await pg.locator('.rm-country-place').getAttribute('aria-labelledby')) === (await pg.locator('.rm-country-place h2').getAttribute('id')));
};

/** Naturalisation with Berlin open: the district is named by the select only; heading and eyebrow are not repeated. */
const checkDistrictNamedOnce = async (pg, label) => {
  const heading = await pg.locator('.rm-authority-card h2').innerText();
  const headingBox = await pg.locator('.rm-authority-card h2').boundingBox();
  check(`${label}: the district heading is visually hidden (the unit line and the select name the district)`, headingBox.width <= 2 && headingBox.height <= 2, heading);
  check(`${label}: the select shows the district`, (await pg.locator('#rm-finder-select').evaluate((select) => select.selectedOptions[0].textContent)).startsWith(BERLIN_SELECT_PREFIX));
  check(`${label}: one visible × and no visible eyebrow in the result card`,
    (await countVisible(pg, '.rm-result .rm-icon-button')) === 1 && (await countVisible(pg, '.rm-result .rm-eyebrow')) === 0);
  check(`${label}: the unit and covers lines stay`, (await countVisible(pg, '.rm-authority-unit')) === 1 && (await countVisible(pg, '.rm-authority-covers')) === 1);
};

{ // Phone: tapping Edit after a topic opened on its complete result shows the answers from their top.
  const { pg, context } = await openRedesignPage({ ...SHORT_PHONE, hasTouch: true }, 'light', SWEEP_NATURALISATION_FACTS);
  const scrolledBefore = await pg.locator('.rm-wizard').evaluate((node) => { node.scrollTop = node.scrollHeight; return node.scrollTop; });
  check('phone answers sheet: the topic list scrolls, so the test is meaningful', scrolledBefore > 0, String(scrolledBefore));
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  check('phone answers sheet: complete answers open the result view', (await currentSheetView(pg)) === 'result');
  await pg.locator('.rm-sheet-pill').click();
  const [wizardBox, labelBox, scrollTop] = await Promise.all([
    pg.locator('.rm-wizard').boundingBox(), pg.locator('.rm-step-label').boundingBox(), pg.locator('.rm-wizard').evaluate((node) => node.scrollTop)]);
  check('phone answers sheet: Edit shows the answers scrolled to the top', scrollTop === 0, String(scrollTop));
  check('phone answers sheet: the step label is inside the sheet', labelBox !== null && wizardBox !== null && labelBox.y >= wizardBox.y - LAYOUT_TOLERANCE_PX,
    JSON.stringify({ wizardBox, labelBox }));
  await context.close(); }

{ // Desktop, topic step: the place select and the answers menu are available before a topic is chosen.
  const { pg, context } = await openNaturalisationPage({});
  check('topic step: the place select is visible in the result card', await pg.locator('.rm-result #rm-finder-select').isVisible());
  await pg.selectOption('#rm-finder-select', SELECT_HU);
  await pg.locator('.rm-country-place').waitFor({ state: 'visible' });
  check('topic step: choosing a country in the select opens it, named once', (await countVisibleResultText(pg, 'Hungary')) === 1
    && (await countVisible(pg, '.rm-result .rm-icon-button')) === 1 && (await countVisible(pg, '.rm-result .rm-eyebrow')) === 0);
  await pg.selectOption('#rm-finder-select', '');
  check('topic step: choosing the placeholder closes the country', await pg.locator('.rm-country-place').isHidden());
  check('topic step: the ⋯ answers menu button is visible', await pg.getByRole('button', { name: ANSWERS_MENU_NAME }).isVisible());
  await openAnswersMenu(pg);
  await pg.locator('.rm-answers-menu input[type=file]').setInputFiles(ANSWERS_FILE);
  await pg.locator('.rm-notice-ok').waitFor({ timeout: NOTICE_TIMEOUT_MS });
  const storedFactCount = () => pg.evaluate((key) => Object.keys(JSON.parse(localStorage.getItem(key) ?? '{"facts":{}}').facts).length, FACTSET_STORAGE_KEY);
  check('topic step: Load restores an answers file', (await storedFactCount()) > 0);
  await openAnswersMenu(pg);
  await pg.getByRole('button', { name: 'Forget my answers' }).click();
  await pg.getByRole('button', { name: 'Forget', exact: true }).click();
  check('topic step: Forget clears every answer', (await storedFactCount()) === 0);
  await context.close(); }

for (const size of SWEEP_SIZES) {
  for (const scheme of SWEEP_SCHEMES) {
    await sweepNaturalisation(size, scheme, `${size.name} ${scheme}`);
    await sweepBlueCard(size, scheme, `${size.name} ${scheme}`);
  }
}

// Controls sweep: switches and sliders stay inside their field and the viewport, Space toggles a switch,
// ArrowRight/Home step a slider, and the "+N now" badge sits in its reserved slot on the title line.
const SWEEP_CONTROL_FACTS = { citizenships: ['UA'], degree: 'none', bc_job_offer: 'yes' };
const SWEEP_CONTROL_SWITCH_ID = 'bc_job_offer';
const SWEEP_CONTROL_SLIDER_ID = 'degree';
const SWEEP_CONTROL_PARTS = '.rm-switch, input.rm-slider, .rm-slider-stop-label, .rm-gain';

/** Every control part must sit inside its own field box and inside the viewport; returns offenders. */
const measureControlFit = (pg) => pg.evaluate(({ parts, tolerance }) => {
  const offenders = [];
  const viewportWidth = window.innerWidth;
  for (const field of document.querySelectorAll('.rm-switch-field, .rm-slider-field')) {
    const fieldBox = field.getBoundingClientRect();
    for (const part of field.querySelectorAll(parts)) {
      const box = part.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      const isInsideField = box.left >= fieldBox.left - tolerance && box.right <= fieldBox.right + tolerance;
      const isInsideViewport = box.left >= -tolerance && box.right <= viewportWidth + tolerance;
      if (!isInsideField || !isInsideViewport) offenders.push(`${part.className}[${Math.round(box.left)},${Math.round(box.right)}]`);
    }
  }
  return { count: document.querySelectorAll('.rm-switch-field, .rm-slider-field').length, offenders };
}, { parts: SWEEP_CONTROL_PARTS, tolerance: LAYOUT_TOLERANCE_PX });

/** The badge must be fully inside the slider field, on the title line with the value, and above the track. */
const measureBadgeBand = (pg) => pg.evaluate((id) => {
  const field = document.querySelector(`.rm-slider-field:has([data-focus-key="fact:${id}"])`);
  const gain = field.querySelector('.rm-gain')?.getBoundingClientRect();
  const value = field.querySelector('.rm-slider-value').getBoundingClientRect();
  const range = field.querySelector('.rm-slider').getBoundingClientRect();
  const fieldBox = field.getBoundingClientRect();
  return gain ? { gainTop: gain.top, gainBottom: gain.bottom, gainRight: gain.right, valueLeft: value.left, valueTop: value.top, valueBottom: value.bottom, fieldTop: fieldBox.top, rangeTop: range.top } : null;
}, SWEEP_CONTROL_SLIDER_ID);

const sweepControls = async (size, scheme, label) => {
  const { pg, context, errors } = await openRedesignPage(size, scheme, SWEEP_CONTROL_FACTS);
  await pg.getByRole('button', { name: /EU Blue Card/ }).click();
  await showSweepView(pg, size, SWEEP_VIEW.answers);
  const fit = await measureControlFit(pg);
  check(`sweep ${label} controls: switches and sliders are present`, fit.count > 0, String(fit.count));
  check(`sweep ${label} controls: switch, slider, stop labels and badges stay inside their field and the viewport`, fit.offenders.length === 0, fit.offenders.join(' | '));
  const band = await measureBadgeBand(pg);
  check(`sweep ${label} controls: the +N badge sits on the title line left of the value, inside the field, above the track`,
    band !== null && band.gainTop >= band.fieldTop - LAYOUT_TOLERANCE_PX && band.gainRight <= band.valueLeft + LAYOUT_TOLERANCE_PX
    && band.gainTop >= band.valueTop - LAYOUT_TOLERANCE_PX && band.gainBottom <= band.valueBottom + LAYOUT_TOLERANCE_PX && band.gainBottom <= band.rangeTop + LAYOUT_TOLERANCE_PX, JSON.stringify(band));
  const toggle = switchOf(pg, SWEEP_CONTROL_SWITCH_ID);
  await toggle.focus();
  const wasChecked = await toggle.getAttribute('aria-checked');
  await pg.keyboard.press('Space');
  check(`sweep ${label} controls: Space toggles the switch`, (await switchOf(pg, SWEEP_CONTROL_SWITCH_ID).getAttribute('aria-checked')) !== wasChecked);
  const slider = sliderOf(pg, SWEEP_CONTROL_SLIDER_ID);
  await slider.focus();
  await pg.keyboard.press('Home');
  const lowest = await slider.getAttribute('aria-valuetext');
  await pg.keyboard.press('ArrowRight');
  const stepped = await sliderOf(pg, SWEEP_CONTROL_SLIDER_ID).getAttribute('aria-valuetext');
  check(`sweep ${label} controls: Home then ArrowRight step the slider one stop`, lowest !== stepped && stepped === 'Vocational', `${lowest} -> ${stepped}`);
  await pg.keyboard.press('Home');
  const labelFit = await measureControlFit(pg);
  check(`sweep ${label} controls: stop labels stay inside the field after stepping`, labelFit.offenders.length === 0, labelFit.offenders.join(' | '));
  check(`sweep ${label} controls: no page error`, errors.length === 0, errors.join(' | '));
  await context.close();
};

for (const size of SWEEP_SIZES) {
  for (const scheme of SWEEP_SCHEMES) await sweepControls(size, scheme, `${size.name} ${scheme}`);
}

// Place and layout follow-ups: the place × sits beside the select, and on a tablet the result card
// runs down towards the bottom (legend and zoom move into the middle column).
const TABLET_CARD_SIZE = { width: 1024, height: 768 };
const TABLET_CARD_MAX_GAP_PX = 25;
for (const size of [DESKTOP_SIZE, TABLET_CARD_SIZE]) {
  const { pg, context } = await openRedesignPage(size, 'light', { degree: 'uni', bc_job_offer: 'no', citizenships: ['UA'] });
  await pg.getByRole('button', { name: /EU Blue Card/ }).first().click();
  await pg.locator('#rm-finder-select').selectOption('FR');
  await pg.waitForTimeout(SETTLE_MS);
  const layout = await pg.evaluate(() => {
    const box = (selector) => document.querySelector(selector)?.getBoundingClientRect();
    const select = box('#rm-finder-select');
    const close = [...document.querySelectorAll('.rm-result-header-row .rm-icon-button')].find((node) => !node.hidden)?.getBoundingClientRect();
    const card = box('.rm-result');
    const legend = box('.rm-legend-block');
    const zoom = box('.rm-zoom-controls');
    const overlaps = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    return {
      sameRow: Boolean(close) && Math.abs((close.top + close.height / 2) - (select.top + select.height / 2)) <= 4 && close.left >= select.right,
      cardHeight: card.height, cardMax: parseFloat(getComputedStyle(document.querySelector('.rm-result')).maxHeight), viewportHeight: innerHeight,
      clearOfLegend: !overlaps(card, legend), clearOfZoom: !overlaps(card, zoom),
      // Gap between the (long, France) card's bottom and the legend's top.
      gapToLegend: legend.top - card.bottom,
      boxes: { card: [Math.round(card.left), Math.round(card.right), Math.round(card.top), Math.round(card.bottom)], zoom: zoom && [Math.round(zoom.left), Math.round(zoom.right), Math.round(zoom.top), Math.round(zoom.bottom)] },
    };
  });
  check(`place × (${size.width}px): sits beside the Country select, on the same row`, layout.sameRow, JSON.stringify(layout));
  check(`result card (${size.width}px): overlaps neither the legend nor the zoom buttons`, layout.clearOfLegend && layout.clearOfZoom, JSON.stringify(layout));
  if (size === TABLET_CARD_SIZE) {
    // The card now reaches down to the legend: it no longer stops above a reserved zoom row (44 px + gap).
    check('tablet: the long France card reaches down to the legend (no zoom row reserved under it)', layout.gapToLegend <= TABLET_CARD_MAX_GAP_PX, JSON.stringify(layout));
  }
  await pg.screenshot({ path: `${SHOTS}/followup-${size.width}-france.png` });
  await context.close();
}

// Layout stability ("no springs"): toggling or stepping any control of an answers card must
// not move or resize any row, nor re-wrap any label; nothing is inserted or removed. Boxes are taken relative to the
// card's scrolled content, so a scroll position cannot fake or hide a move.
const STABILITY_TOLERANCE_PX = 0.5;
const STABILITY_SCENARIOS = [
  { name: 'blue card', topic: /EU Blue Card/, facts: { citizenships: ['UA'], degree: 'none', german: 'A1', bc_job_offer: 'yes' } },
  { name: 'temporary protection', topic: /Ukrainian temporary protection/, facts: { citizenships: ['UA'], ua_holds_tp: 'yes', ua_military_obligation: 'no' } }, // complete, so no "answer N questions" prompt can vanish
  { name: 'naturalisation', topic: NATURALISATION_TOPIC, facts: { citizenships: ['UA'], de_residence_since: '2015', german: 'B1' } },
];
const STABILITY_SWITCH_SELECTOR = '.rm-wizard .rm-situation .rm-switch';
const STABILITY_SLIDER_SELECTOR = '.rm-wizard .rm-situation input.rm-slider';
const STABILITY_YEAR_KEY = 'fact:de_residence_since';
const STABILITY_INVALID_YEAR = '12';
const STABILITY_INVALID_MONTH = '13/2027';
const STABILITY_VALID_MONTH = '03/2028';
const STORED_VALID_MONTH = '2028-03';
const MONTH_INPUT_SELECTOR = '[data-focus-key="fact:passport_until"]';
const MONTH_SAVE_SELECTOR = '[data-focus-key="fact:passport_until:save"]';
const GAIN_SELECTOR = '.rm-wizard .rm-situation .rm-gain';
const STABILITY_SHOT_SIZES = ['desktop', 'phone'];
const STABILITY_LINE_GAP_PX = 8;

/** Every answer row of the card: its box and its label box, relative to the card's scrolled content, keyed by its first control. */
const measureCardLayout = (pg) => pg.evaluate(() => {
  const wizard = document.querySelector('.rm-wizard');
  const origin = wizard.getBoundingClientRect();
  const relative = (node) => {
    const box = node.getBoundingClientRect();
    return { x: box.left - origin.left, y: box.top - origin.top + wizard.scrollTop, width: box.width, height: box.height };
  };
  const rows = {};
  for (const field of wizard.querySelectorAll('.rm-situation .rm-fact')) {
    const box = field.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) continue;
    const key = field.querySelector('[data-focus-key]')?.getAttribute('data-focus-key') ?? `row-${Object.keys(rows).length}`;
    const label = field.querySelector('.rm-switch-label, .rm-slider-label, .rm-fact-legend > span');
    // The state text is as wide as its words, so its fixed column (the readout) is measured instead. An empty badge slot
    // has no height of its own and is centred on the line, so only its place along the line (x, width) counts.
    const measured = (node) => (node.matches('.rm-slider-gain-slot') ? { ...relative(node), y: 0, height: 0 } : relative(node));
    const parts = [...field.querySelectorAll('.rm-switch, .rm-switch-readout, .rm-slider-value, .rm-slider-gain-slot, .rm-month-entry')].map(measured);
    rows[key] = { box: relative(field), label: label === null ? null : relative(label), parts };
  }
  const prompt = wizard.querySelector('.rm-situation .rm-prompt, .rm-situation .rm-prompt-done');
  if (prompt !== null) rows.prompt = { box: relative(prompt), label: null, parts: [] };
  return rows;
});

/** What moved, resized, appeared or vanished between two layouts of the same card (tolerance in px). */
const diffCardLayouts = (before, after) => {
  const problems = [];
  const moved = (a, b) => ['x', 'y', 'width', 'height'].some((side) => Math.abs(a[side] - b[side]) > STABILITY_TOLERANCE_PX);
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[key] === undefined || after[key] === undefined) { problems.push(`${key}: ${before[key] === undefined ? 'appeared' : 'vanished'}`); continue; }
    if (moved(before[key].box, after[key].box)) problems.push(`${key}: row ${JSON.stringify(before[key].box)} -> ${JSON.stringify(after[key].box)}`);
    if (before[key].label !== null && after[key].label !== null && moved(before[key].label, after[key].label)) problems.push(`${key}: label ${JSON.stringify(before[key].label)} -> ${JSON.stringify(after[key].label)}`);
    const partCount = before[key].parts.length;
    if (partCount !== after[key].parts.length) problems.push(`${key}: ${partCount} parts -> ${after[key].parts.length}`);
    else before[key].parts.forEach((part, index) => { if (moved(part, after[key].parts[index])) problems.push(`${key}: part ${index} ${JSON.stringify(part)} -> ${JSON.stringify(after[key].parts[index])}`); });
  }
  return problems;
};

/** Runs `action`, measures, runs `undo`, measures; returns every difference from the baseline. */
const measureAroundAction = async (pg, baseline, action, undo) => {
  await action();
  await pg.waitForTimeout(SETTLE_MS);
  const changed = diffCardLayouts(baseline, await measureCardLayout(pg));
  await undo();
  await pg.waitForTimeout(SETTLE_MS);
  const restored = diffCardLayouts(baseline, await measureCardLayout(pg));
  return [...changed.map((problem) => `acting: ${problem}`), ...restored.map((problem) => `undoing: ${problem}`)];
};

/** Left edges of all switches in the card. A state text longer than its column would widen the column, so the edges would differ. */
const measureSwitchColumn = (pg) => pg.evaluate((selector) => ({
  switches: [...document.querySelectorAll(selector)].map((node) => {
    const box = node.getBoundingClientRect();
    const readout = node.parentElement.querySelector('.rm-switch-readout').getBoundingClientRect();
    return { right: box.right, left: box.left, rowRight: node.parentElement.getBoundingClientRect().right, readoutRight: readout.right };
  }),
}), STABILITY_SWITCH_SELECTOR);

const checkSwitchColumn = async (pg, label) => {
  const column = await measureSwitchColumn(pg);
  const rights = column.switches.map((entry) => entry.right);
  const spread = Math.max(...rights) - Math.min(...rights);
  check(`stability ${label}: all ${column.switches.length} switches of the card sit flush with the right edge of their row, in one column`,
    column.switches.length > 1 && spread <= STABILITY_TOLERANCE_PX && column.switches.every((entry) => Math.abs(entry.right - entry.rowRight) <= STABILITY_TOLERANCE_PX), JSON.stringify(column));
  check(`stability ${label}: every state text is left of its switch`, column.switches.every((entry) => entry.readoutRight <= entry.left + STABILITY_TOLERANCE_PX), JSON.stringify(column));
};

/** Toggle every switch and step every slider (both ways), then misuse the year field: nothing in the card may move. */
const checkEveryControlIsStable = async (pg, label) => {
  const baseline = await measureCardLayout(pg);
  const keysOf = (selector) => pg.locator(selector).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-focus-key')));
  for (const key of await keysOf(STABILITY_SWITCH_SELECTOR)) {
    const toggle = pg.locator(`[data-focus-key="${key}"]`);
    const problems = await measureAroundAction(pg, baseline, () => toggle.click(), () => toggle.click());
    check(`stability ${label}: toggling ${key} moves and resizes nothing`, problems.length === 0, problems.join(' | '));
  }
  for (const key of await keysOf(STABILITY_SLIDER_SELECTOR)) {
    const slider = pg.locator(`[data-focus-key="${key}"]`);
    const start = await slider.inputValue();
    const other = start === '0' ? '1' : '0';
    const problems = await measureAroundAction(pg, baseline, () => slider.fill(other), () => slider.fill(start));
    check(`stability ${label}: stepping ${key} moves and resizes nothing`, problems.length === 0, problems.join(' | '));
  }
  const yearInput = pg.locator(`[data-focus-key="${STABILITY_YEAR_KEY}"]`);
  if (await yearInput.count() === 1) {
    const problems = await measureAroundAction(pg, baseline, async () => { await yearInput.fill(STABILITY_INVALID_YEAR); await yearInput.press('Enter'); }, () => yearInput.fill(''));
    check(`stability ${label}: an invalid year and its message move nothing`, problems.length === 0, problems.join(' | '));
  }
};

const isShotSize = (size) => size.isShot && STABILITY_SHOT_SIZES.includes(size.name);
const SHOT_SCENARIO = 'blue card'; // the reference screenshots show this card

/** The passport row is the same with the switch off and on; the month line under it is always there. */
const checkPassportCompanion = async (pg, label, size, shouldShoot) => {
  const monthInput = pg.locator(MONTH_INPUT_SELECTOR);
  const monthSave = pg.locator(MONTH_SAVE_SELECTOR);
  check(`stability ${label}: the month field and Save exist before the passport is valid, both disabled`,
    (await monthInput.count()) === 1 && (await monthSave.count()) === 1 && await monthInput.isDisabled() && await monthSave.isDisabled());
  await switchOf(pg, 'passport').focus();
  await pg.keyboard.press('Tab');
  const tabbedKey = await pg.evaluate(() => document.activeElement?.getAttribute('data-focus-key'));
  check(`stability ${label}: Tab from the passport switch skips the disabled month field and Save`, tabbedKey !== null && !tabbedKey.startsWith('fact:passport_until'), String(tabbedKey));
  if (shouldShoot) await pg.screenshot({ path: `${SHOTS}/jumps-passport-off-${size.width}x${size.height}.png` });
  const baseline = await measureCardLayout(pg);
  await switchOf(pg, 'passport').focus();
  await pg.keyboard.press('Space');
  await pg.waitForTimeout(SETTLE_MS);
  check(`stability ${label}: focus stays on the passport switch after it turns on`, await pg.evaluate(() => document.activeElement?.getAttribute('data-focus-key')) === 'fact:passport');
  check(`stability ${label}: the month field and Save are enabled once the passport is valid`, await monthInput.isEnabled() && await monthSave.isEnabled());
  const placeholderFit = await monthInput.evaluate((input) => {
    const style = getComputedStyle(input);
    const context = document.createElement('canvas').getContext('2d');
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const contentWidth = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return { placeholder: input.placeholder, textWidth: context.measureText(input.placeholder).width, contentWidth, scrollWidth: input.scrollWidth, clientWidth: input.clientWidth };
  });
  check(`stability ${label}: the whole month placeholder fits in the empty field`,
    placeholderFit.textWidth <= placeholderFit.contentWidth + STABILITY_TOLERANCE_PX && placeholderFit.scrollWidth <= placeholderFit.clientWidth, JSON.stringify(placeholderFit));
  const problems = diffCardLayouts(baseline, await measureCardLayout(pg));
  check(`stability ${label}: switching the passport on moves and resizes nothing`, problems.length === 0, problems.join(' | '));
  if (shouldShoot) await pg.screenshot({ path: `${SHOTS}/jumps-passport-on-${size.width}x${size.height}.png` });
  const rowBoxes = await pg.evaluate(() => {
    const field = document.querySelector('.rm-switch-field:has([data-focus-key="fact:passport"])');
    const rect = (selector) => field.querySelector(selector).getBoundingClientRect().toJSON();
    return { row: rect('.rm-switch-row'), entry: rect('.rm-month-entry') };
  });
  const gap = rowBoxes.entry.top - rowBoxes.row.bottom;
  check(`stability ${label}: the month entry sits on the line directly under the passport row`, gap >= -STABILITY_TOLERANCE_PX && gap <= STABILITY_LINE_GAP_PX, JSON.stringify(rowBoxes));
  const entryWidth = await pg.evaluate(() => {
    const entry = document.querySelector('.rm-switch-field:has([data-focus-key="fact:passport"]) .rm-month-entry');
    return { width: entry.getBoundingClientRect().width, compactWidth: parseFloat(getComputedStyle(entry).minWidth) };
  });
  check(`stability ${label}: the month line is compact, not the full card width`, entryWidth.width <= entryWidth.compactWidth + STABILITY_TOLERANCE_PX, JSON.stringify(entryWidth));
  await monthInput.fill(STABILITY_INVALID_MONTH);
  await monthInput.press('Enter');
  const messageProblems = diffCardLayouts(baseline, await measureCardLayout(pg));
  check(`stability ${label}: an invalid month and its message move nothing`, messageProblems.length === 0, messageProblems.join(' | '));
  await monthInput.fill(STABILITY_VALID_MONTH);
  await monthInput.press('Enter');
  check(`stability ${label}: a valid month is still stored`, (await pg.evaluate((key) => localStorage.getItem(key) ?? '', FACTSET_STORAGE_KEY)).includes(STORED_VALID_MONTH));
  await checkDisabledMonthShowsNoStaleValue(pg, label, monthInput);
};

/** With the passport off again, the stored month is not shown (and the field says why it is off); back on, it returns. */
const checkDisabledMonthShowsNoStaleValue = async (pg, label, monthInput) => {
  await switchOf(pg, 'passport').click();
  await pg.waitForTimeout(SETTLE_MS);
  const whileOff = { value: await monthInput.inputValue(), isDisabled: await monthInput.isDisabled() };
  const describedBy = await monthInput.getAttribute('aria-describedby');
  const stateText = describedBy === null ? null : await pg.locator(`[id="${describedBy}"]`).textContent();
  const passportState = await pg.locator('.rm-fact:has([data-focus-key="fact:passport"]) .rm-switch-state').textContent();
  await switchOf(pg, 'passport').click();
  await pg.waitForTimeout(SETTLE_MS);
  check(`stability ${label}: a disabled month field shows no stale month, and the stored month returns when it is enabled`,
    whileOff.isDisabled && whileOff.value === '' && (await monthInput.inputValue()) === STABILITY_VALID_MONTH, JSON.stringify(whileOff));
  check(`stability ${label}: the disabled month field is described by the passport state text`, stateText !== null && stateText === passportState, `${describedBy} ${stateText} ${passportState}`);
};

/** Apostille off and on: the state text changes, the label keeps its width and lines (with screenshots). */
const checkApostilleShots = async (pg, size) => {
  if (!isShotSize(size)) return;
  await pg.screenshot({ path: `${SHOTS}/jumps-apostille-off-${size.width}x${size.height}.png` });
  await setFact(pg, 'apostille', 'yes');
  await pg.waitForTimeout(SETTLE_MS);
  await pg.screenshot({ path: `${SHOTS}/jumps-apostille-on-${size.width}x${size.height}.png` });
  await setFact(pg, 'apostille', 'no');
};

/** The ⋯ menu floats over the card: opening it must not push the form down, and it must stay inside the card. */
const checkMenuIsStable = async (pg, label) => {
  const baseline = await measureCardLayout(pg);
  await openAnswersMenu(pg);
  await pg.waitForTimeout(SETTLE_MS);
  const wizardBox = await pg.locator('.rm-wizard').boundingBox();
  const menuBox = await pg.locator('.rm-answers-menu').boundingBox();
  const problems = diffCardLayouts(baseline, await measureCardLayout(pg));
  check(`stability ${label}: opening the ⋯ menu moves and resizes nothing in the form`, problems.length === 0, problems.join(' | '));
  const gapAboveMenu = await pg.evaluate(() => {
    const menu = document.querySelector('.rm-answers-menu');
    return menu.getBoundingClientRect().top - menu.parentElement.getBoundingClientRect().bottom;
  });
  check(`stability ${label}: the open ⋯ menu leaves no see-through gap under its row`, gapAboveMenu <= STABILITY_TOLERANCE_PX, String(gapAboveMenu));
  check(`stability ${label}: the open ⋯ menu stays inside the card width`, menuBox !== null && menuBox.x >= wizardBox.x - STABILITY_TOLERANCE_PX
    && menuBox.x + menuBox.width <= wizardBox.x + wizardBox.width + STABILITY_TOLERANCE_PX, JSON.stringify({ wizardBox, menuBox }));
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(SETTLE_MS);
};

const JOBOFFER_SHOT_SIZES = ['desktop', 'phone-narrow'];
const isJobOfferShotSize = (size) => JOBOFFER_SHOT_SIZES.includes(size.name);

/** Every state text and slider value is one line: its text has one line box and nothing is cut off. Returns offenders. */
const measureMultiLineTexts = (pg) => pg.evaluate(() => [...document.querySelectorAll('.rm-wizard .rm-switch-state, .rm-wizard .rm-slider-value')].filter((node) => {
  const range = document.createRange();
  range.selectNodeContents(node);
  return range.getClientRects().length > 1 || node.scrollWidth > node.clientWidth + 1;
}).map((node) => node.textContent));

/** Every badge lies inside its own row and touches no other row (a row's box ignores what overflows it, so this looks at the badge). */
const measureBadgeOverlaps = (pg) => pg.evaluate((tolerance) => {
  const offenders = [];
  const fields = [...document.querySelectorAll('.rm-wizard .rm-situation .rm-fact')];
  for (const badge of document.querySelectorAll('.rm-wizard .rm-situation .rm-gain')) {
    const box = badge.getBoundingClientRect();
    const own = badge.closest('.rm-fact').getBoundingClientRect();
    if (box.top < own.top - tolerance || box.bottom > own.bottom + tolerance || box.left < own.left - tolerance || box.right > own.right + tolerance) offenders.push(`${badge.textContent} leaves its row`);
    for (const other of fields.filter((field) => field !== badge.closest('.rm-fact'))) {
      const otherBox = other.getBoundingClientRect();
      if (box.left < otherBox.right && box.right > otherBox.left && box.top < otherBox.bottom - tolerance && box.bottom > otherBox.top + tolerance) offenders.push(`${badge.textContent} overlaps another row`);
    }
  }
  return offenders;
}, STABILITY_TOLERANCE_PX);

const checkTextsAndBadges = async (pg, label) => {
  const multiLine = await measureMultiLineTexts(pg);
  check(`stability ${label}: every state text and slider value is one line, none cut off`, multiLine.length === 0, JSON.stringify(multiLine));
  const overlaps = await measureBadgeOverlaps(pg);
  check(`stability ${label}: every +N now badge stays inside its own row and overlaps no other row`, overlaps.length === 0, JSON.stringify(overlaps));
};

/** A badge that appears and disappears (the job offer's "+N now") must move nothing; guards against a vacuous pass. */
const checkBadgeToggle = async (pg, label, size) => {
  const baseline = await measureCardLayout(pg);
  const badgesBefore = await pg.locator(GAIN_SELECTOR).count();
  const offer = switchOf(pg, 'bc_job_offer');
  const slider = sliderOf(pg, 'degree');
  await offer.click();
  await pg.waitForTimeout(SETTLE_MS);
  const badgesAfter = await pg.locator(GAIN_SELECTOR).count();
  const problems = diffCardLayouts(baseline, await measureCardLayout(pg));
  await checkTextsAndBadges(pg, `${label} (badges showing)`);
  await offer.click();
  await pg.waitForTimeout(SETTLE_MS);
  check(`stability ${label}: toggling the job offer changes the badges (the check is not vacuous)`, badgesBefore !== badgesAfter, `${badgesBefore} -> ${badgesAfter}`);
  check(`stability ${label}: a badge appearing or disappearing moves and resizes nothing`, problems.length === 0, problems.join(' | '));
  await checkSliderBadgeIsStable(pg, label, size, slider);
  await checkSwitchBadgeIsStable(pg, label, size, slider);
};

/** The job-offer switch's own badge (it shows while the offer is off and the degree is University): on and off move nothing and stay in the row. */
const checkSwitchBadgeIsStable = async (pg, label, size, slider) => {
  await slider.fill('2');
  await pg.waitForTimeout(SETTLE_MS);
  const baseline = await measureCardLayout(pg);
  const switchBadges = () => pg.locator('.rm-switch-field .rm-gain').count();
  const badgesBefore = await switchBadges();
  const offer = switchOf(pg, 'bc_job_offer');
  await offer.click();
  await pg.waitForTimeout(SETTLE_MS);
  const badgesAfter = await switchBadges();
  const onProblems = diffCardLayouts(baseline, await measureCardLayout(pg));
  await checkTextsAndBadges(pg, `${label} (job-offer badge showing)`);
  if (isJobOfferShotSize(size)) await pg.screenshot({ path: `${SHOTS}/jumps-joboffer-off-${size.width}x${size.height}.png` });
  await offer.click();
  await pg.waitForTimeout(SETTLE_MS);
  const offProblems = diffCardLayouts(baseline, await measureCardLayout(pg));
  check(`stability ${label}: the job-offer switch badge shows while the offer is off (the check is not vacuous)`, badgesBefore === 0 && badgesAfter === 1, `${badgesBefore} -> ${badgesAfter}`);
  check(`stability ${label}: the job-offer switch badge appearing and vanishing moves nothing`, onProblems.length === 0 && offProblems.length === 0, [...onProblems, ...offProblems].join(' | '));
};

/** The slider's title-line badge: on at None, off at University; moving between them changes no box of the card. */
const checkSliderBadgeIsStable = async (pg, label, size, slider) => {
  const baseline = await measureCardLayout(pg);
  const shotName = (state) => `${SHOTS}/jumps-slider-badge-${state}-${size.width}x${size.height}.png`;
  await slider.fill('0');
  await pg.waitForTimeout(SETTLE_MS);
  const badgesOn = await pg.locator('.rm-slider-gain-slot .rm-gain').count();
  const onProblems = diffCardLayouts(baseline, await measureCardLayout(pg));
  if (isJobOfferShotSize(size)) await pg.screenshot({ path: shotName('on') });
  await slider.fill('2');
  await pg.waitForTimeout(SETTLE_MS);
  const badgesOff = await pg.locator('.rm-slider-gain-slot .rm-gain').count();
  const offProblems = diffCardLayouts(baseline, await measureCardLayout(pg));
  if (isJobOfferShotSize(size)) await pg.screenshot({ path: shotName('off') });
  check(`stability ${label}: the slider title-line badge is on at None and off at University (the check is not vacuous)`, badgesOn > badgesOff, `${badgesOn} -> ${badgesOff}`);
  check(`stability ${label}: the slider badge appearing, vanishing or changing number moves nothing on the title line or below`, onProblems.length === 0 && offProblems.length === 0, [...onProblems, ...offProblems].join(' | '));
  const flush = await pg.evaluate((id) => {
    const field = document.querySelector(`.rm-slider-field:has([data-focus-key="fact:${id}"])`);
    return { valueRight: field.querySelector('.rm-slider-value').getBoundingClientRect().right, fieldRight: field.getBoundingClientRect().right };
  }, 'degree');
  check(`stability ${label}: the slider value stays flush with the right edge, badge or not`, Math.abs(flush.valueRight - flush.fieldRight) <= STABILITY_TOLERANCE_PX, JSON.stringify(flush));
  const edges = await pg.evaluate(() => ({
    switchRight: document.querySelector('.rm-wizard .rm-situation .rm-switch').getBoundingClientRect().right,
    valueRight: document.querySelector('.rm-wizard .rm-situation .rm-slider-value').getBoundingClientRect().right,
  }));
  check(`stability ${label}: the switches' right edge matches the slider value's right edge`, Math.abs(edges.switchRight - edges.valueRight) <= STABILITY_TOLERANCE_PX, JSON.stringify(edges));
  await slider.fill('1');
  await pg.waitForTimeout(SETTLE_MS);
  const midProblems = diffCardLayouts(baseline, await measureCardLayout(pg));
  check(`stability ${label}: the slider badge at another position moves nothing`, midProblems.length === 0, midProblems.join(' | '));
};

/** A Load problem shows its notice in the floating menu: nothing in the card moves, the Back link stays uncovered, closing clears it. */
const checkNoticeStaysInMenu = async (pg, label) => {
  const baseline = await measureCardLayout(pg);
  await pg.evaluate(() => { window.noticeRegionBefore = document.querySelector('.rm-answers-menu .rm-answers-notice'); });
  await openAnswersMenu(pg);
  await pg.locator('.rm-answers-menu input[type=file]').setInputFiles(BAD_FILE);
  await pg.locator('.rm-answers-menu .rm-notice-error').waitFor({ timeout: NOTICE_TIMEOUT_MS });
  await pg.waitForTimeout(SETTLE_MS);
  const problems = diffCardLayouts(baseline, await measureCardLayout(pg));
  const boxes = await pg.evaluate(() => {
    const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect().toJSON() ?? null;
    return { notice: rect('.rm-notice-error'), menu: rect('.rm-answers-menu'), back: rect('.rm-back') };
  });
  const isBelow = (box, other) => other === null || box.top >= other.bottom - STABILITY_TOLERANCE_PX;
  check(`stability ${label}: a Load notice moves nothing in the card`, problems.length === 0, problems.join(' | '));
  check(`stability ${label}: the Load notice is inside the menu and does not cover the Back link`,
    boxes.notice !== null && boxes.notice.top >= boxes.menu.top - STABILITY_TOLERANCE_PX && boxes.notice.bottom <= boxes.menu.bottom + STABILITY_TOLERANCE_PX && isBelow(boxes.notice, boxes.back), JSON.stringify(boxes));
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(SETTLE_MS);
  check(`stability ${label}: closing the menu clears the notice`, (await pg.locator('.rm-notice').count()) === 0);
  const region = await pg.evaluate(() => {
    const now = document.querySelector('.rm-answers-menu .rm-answers-notice');
    return { isSameNode: now === window.noticeRegionBefore && now.isConnected, role: now.getAttribute('role'), text: now.textContent };
  });
  check(`stability ${label}: the notice is one persistent live region whose text alone changes`, region.isSameNode && region.role === 'status' && region.text === '', JSON.stringify(region));
};

/**
 * On Naturalisation with a required question missing the prompt is one short line that fits its box. As on TP: the
 * citizenship (set on step 1 before any topic opens) no longer counts, and TP's other required answers are defaulted on open.
 */
const checkPromptFits = async (size) => {
  const { pg, context } = await openRedesignPage(size, 'light', { citizenships: ['UA'], german: 'B1' });
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await showSweepView(pg, size, SWEEP_VIEW.answers);
  await pg.waitForTimeout(SETTLE_MS);
  const prompt = await pg.evaluate(() => {
    const node = document.querySelector('.rm-situation .rm-prompt');
    return node === null ? null : { text: node.textContent, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth, scrollHeight: node.scrollHeight, clientHeight: node.clientHeight, hasTitle: node.hasAttribute('title') };
  });
  if (size.name === 'desktop' || size.name === 'phone-narrow') await pg.screenshot({ path: `${SHOTS}/review-prompt-pending-nat-${size.width}x${size.height}.png` });
  check(`stability ${size.name} prompt: the pending prompt counts the missing questions and names none`, prompt !== null && /^Answer \d+ more questions?$/.test(prompt.text) && !prompt.hasTitle, JSON.stringify(prompt));
  check(`stability ${size.name} prompt: the pending prompt fits its box on one line (nothing cut off)`,
    prompt !== null && prompt.scrollWidth <= prompt.clientWidth && prompt.scrollHeight <= prompt.clientHeight, JSON.stringify(prompt));
  await context.close();
};

/** Giving the last required answer turns the "Answer N questions" line into the "All set" line of the same height; nothing moves. */
const checkPromptKeepsItsPlace = async (size) => {
  const { pg, context } = await openRedesignPage(size, 'light', { citizenships: ['UA'], german: 'B1' });
  await openTopicOnList(pg, NATURALISATION_TOPIC);
  await showSweepView(pg, size, SWEEP_VIEW.answers);
  await pg.waitForTimeout(SETTLE_MS);
  const baseline = await measureCardLayout(pg);
  const wasPending = (await pg.locator('.rm-prompt').count()) === 1;
  if (isShotSize(size) && size.name === 'desktop') await pg.screenshot({ path: `${SHOTS}/review-prompt-before-answer-${size.width}x${size.height}.png` });
  const yearInput = pg.locator(`[data-focus-key="${STABILITY_YEAR_KEY}"]`);
  await yearInput.fill('2015');
  await yearInput.press('Enter');
  await pg.waitForTimeout(SETTLE_MS);
  const isDone = (await pg.locator('.rm-prompt-done').count()) === 1 && (await pg.locator('.rm-prompt').count()) === 0;
  const doneFit = await pg.locator('.rm-prompt-done').evaluate((node) => ({ text: node.textContent, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth, scrollHeight: node.scrollHeight, clientHeight: node.clientHeight }));
  check(`stability ${size.name} prompt: the All set line fits its box on one line (nothing cut off)`, doneFit.scrollWidth <= doneFit.clientWidth && doneFit.scrollHeight <= doneFit.clientHeight, JSON.stringify(doneFit));
  const problems = diffCardLayouts(baseline, await measureCardLayout(pg));
  if (isShotSize(size) && size.name === 'desktop') await pg.screenshot({ path: `${SHOTS}/review-prompt-after-answer-${size.width}x${size.height}.png` });
  check(`stability ${size.name} prompt: the pending line becomes the All set line (the check is not vacuous)`, wasPending && isDone, `${wasPending} ${isDone}`);
  check(`stability ${size.name} prompt: answering the last required question moves and resizes nothing`, problems.length === 0, problems.join(' | '));
  await context.close();
};

for (const size of SWEEP_SIZES) {
  for (const scenario of STABILITY_SCENARIOS) {
    const label = `${size.name} ${scenario.name}`;
    const { pg, context, errors } = await openRedesignPage(size, 'light', scenario.facts);
    await pg.getByRole('button', { name: scenario.topic }).first().click();
    await showSweepView(pg, size, SWEEP_VIEW.answers);
    await pg.waitForTimeout(SETTLE_MS);
    await checkSwitchColumn(pg, label);
    if (scenario.name === SHOT_SCENARIO) await checkApostilleShots(pg, size);
    if (scenario.name === SHOT_SCENARIO) await checkBadgeToggle(pg, label, size);
    await checkTextsAndBadges(pg, label);
    if (await switchOf(pg, 'passport').count() === 1) await checkPassportCompanion(pg, label, size, isShotSize(size) && scenario.name === SHOT_SCENARIO);
    await checkMenuIsStable(pg, label);
    await checkNoticeStaysInMenu(pg, label);
    await checkEveryControlIsStable(pg, label);
    check(`stability ${label}: no page error`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
}

for (const size of SWEEP_SIZES) await checkPromptKeepsItsPlace(size);
for (const size of SWEEP_SIZES) await checkPromptFits(size);

// Result header: the place select keeps its box when a place opens and closes (the × used to take room from it).
const RESULT_HEADER_COUNTRY = 'FR';
for (const size of SWEEP_SIZES) {
  const { pg, context } = await openRedesignPage(size, 'light', SWEEP_BLUE_CARD_FACTS);
  await pg.getByRole('button', { name: /EU Blue Card/ }).click();
  await showSweepView(pg, size, SWEEP_VIEW.result);
  await pg.waitForTimeout(SETTLE_MS);
  const selectBox = () => pg.locator('#rm-finder-select').boundingBox();
  const before = await selectBox();
  await pg.selectOption('#rm-finder-select', RESULT_HEADER_COUNTRY, { force: true });
  await pg.waitForTimeout(SETTLE_MS);
  const opened = await selectBox();
  await pg.selectOption('#rm-finder-select', '', { force: true });
  await pg.waitForTimeout(SETTLE_MS);
  const closed = await selectBox();
  const isSame = (a, b) => ['x', 'y', 'width', 'height'].every((side) => Math.abs(a[side] - b[side]) <= STABILITY_TOLERANCE_PX);
  check(`stability ${size.name} result header: the place select keeps its box when a place opens and closes`, isSame(before, opened) && isSame(before, closed), JSON.stringify({ before, opened, closed }));
  await context.close();
}

// Compact left card: the answer cards fit 1440x900 without scrolling, the slider's
// stop labels never overdraw each other or the thumb, and every scrolling card keeps its scroll to itself.
const COMPACT_CARD_FACTS = { citizenships: ['UA'], degree: 'uni', german: 'A2', bc_job_offer: 'no', passport: 'expired', apostille: 'no' };
const COMPACT_CARD_TOPICS = [/EU Blue Card/, /Ukrainian temporary protection/];
const SCROLL_CARDS = ['.rm-wizard', '.rm-result'];
const OVERSCROLL_CONTAIN = 'contain';
const STOP_LABEL_SELECTOR = '.rm-slider-stop-label';
/**
 * The wizard's scroll extent against its box, so "needs no scrolling" reads as scrollHeight <= clientHeight.
 * `reservedHeight` is what the no-jump rule keeps permanently: the always-built month line with
 * its message line, and the "All set" line of a topic whose required questions are answered. Nothing else is
 * excused: the card is accepted to scroll a little at 1440x900, but only by these lines.
 */
const wizardExtent = (pg) => pg.evaluate(() => {
  const card = document.querySelector('.rm-wizard');
  const heightOf = (node) => node.getBoundingClientRect().height;
  const marginTopOf = (node) => parseFloat(getComputedStyle(node).marginTop);
  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const entries = [...card.querySelectorAll('.rm-switch-field > .rm-month-entry')];
  const messages = [...card.querySelectorAll('.rm-switch-field > .rm-month-message')];
  const doneLines = [...card.querySelectorAll('.rm-prompt-done')];
  const marginBottomOf = (node) => parseFloat(getComputedStyle(node).marginBottom);
  const reservedHeight = sum(entries.map((node) => heightOf(node) + marginTopOf(node))) + sum(messages.map(heightOf))
    + sum(doneLines.map((node) => heightOf(node) + marginBottomOf(node)));
  return { scrollHeight: card.scrollHeight, clientHeight: card.clientHeight, reservedHeight };
});
/** Every stop label box of one slider, plus the thumb box at each position (the thumb is a pseudo-element, so derived). */
const sliderPartBoxes = (pg, id) => pg.evaluate((focusKey) => {
  const range = document.querySelector(`[data-focus-key="${focusKey}"]`);
  const field = range.closest('.rm-slider-field');
  const rect = (node) => node.getBoundingClientRect().toJSON();
  const thumbSize = parseFloat(getComputedStyle(range).getPropertyValue('--rm-slider-thumb-size'));
  const input = rect(range);
  const stops = [...field.querySelectorAll('.rm-slider-stop')];
  const labels = stops.map((stop) => ({ text: stop.querySelector('.rm-slider-stop-label').textContent, box: rect(stop.querySelector('.rm-slider-stop-label')) }));
  const travel = input.width - thumbSize;
  const thumbs = stops.map((_, index) => {
    const left = input.left + (index / (stops.length - 1)) * travel;
    return { left, right: left + thumbSize, top: input.top + (input.height - thumbSize) / 2, bottom: input.top + (input.height + thumbSize) / 2 };
  });
  const badges = [...field.querySelectorAll('.rm-gain')].map(rect);
  return { labels, thumbs, badges };
}, `fact:${id}`);
for (const topic of COMPACT_CARD_TOPICS) {
  const { pg, context } = await openRedesignPage(DESKTOP_SIZE, 'light', COMPACT_CARD_FACTS);
  await pg.getByRole('button', { name: topic }).first().click();
  await pg.waitForTimeout(SETTLE_MS);
  const extent = await wizardExtent(pg);
  check(`compact card: the ${topic.source} answer card needs no scrolling at 1440x900, not counting the month line and the All set line`, extent.scrollHeight - extent.reservedHeight <= extent.clientHeight, JSON.stringify(extent));
  await context.close();
}
{ const { pg, context } = await openRedesignPage(DESKTOP_SIZE, 'light', COMPACT_CARD_FACTS);
  await pg.getByRole('button', { name: COMPACT_CARD_TOPICS[0] }).first().click();
  await pg.waitForTimeout(SETTLE_MS);
  const parts = await sliderPartBoxes(pg, 'german');
  const last = parts.labels[parts.labels.length - 1];
  const others = parts.labels.slice(0, -1).filter((other) => boxesOverlap(other.box, last.box)).map((other) => other.text);
  check('German slider: the last stop label "B2 or higher" overlaps no other stop label', last.text === 'B2 or higher' && others.length === 0, JSON.stringify({ last, others }));
  const thumbHits = parts.thumbs.map((thumb, index) => [index, boxesOverlap(thumb, last.box)]).filter(([, hit]) => hit).map(([index]) => index);
  check('German slider: the last stop label is clear of the thumb at every position, its own stop included', thumbHits.length === 0 && !parts.badges.some((badge) => boxesOverlap(badge, last.box)), JSON.stringify({ thumbHits, last }));
  const labelsAreWithinCard = await pg.evaluate((selector) => {
    const card = document.querySelector('.rm-wizard').getBoundingClientRect();
    return [...document.querySelectorAll(selector)].every((label) => { const box = label.getBoundingClientRect(); return box.left >= card.left && box.right <= card.right; });
  }, STOP_LABEL_SELECTOR);
  check('slider stop labels stay inside the card', labelsAreWithinCard);
  const containment = await pg.evaluate((selectors) => selectors.map((selector) => [selector, getComputedStyle(document.querySelector(selector)).overscrollBehaviorY]), SCROLL_CARDS);
  check('scrolling cards (.rm-wizard, .rm-result) contain their overscroll', containment.every(([, value]) => value === OVERSCROLL_CONTAIN), JSON.stringify(containment));
  await context.close(); }

// Site footer behind an arrow: the page fills the viewport exactly, the footer links open
// as a panel over the map from a "Site links" button, and the button overlaps nothing else in the corner.
const FOOTER_SIZES = SWEEP_SIZES;
const FOOTER_BUTTON = 'button[aria-controls="rm-site-links"]';
const FOOTER_PANEL = '#rm-site-links';
const FOOTER_BUTTON_NAME = 'Site links';
const FOOTER_LINK_NAME = 'Privacy';
const LEGAL_LINK_NAME = 'Imprint';
const FOOTER_BANNER_SELECTOR = '.rm-banner';
const SERVER_ERROR_STATUS = 500;
const FOOTER_NEIGHBOUR_SELECTORS = ['.rm-zoom-controls', '.rm-legend-block > *', '.rm-sources-button', '.rm-topbar', '.rm-wizard', '.rm-result', '.rm-sheet-pill'];
const ESCAPE_KEY_NAME = 'Escape';

/** Page height against the viewport, and the footer button's box against every visible neighbour in the corner. */
const measureFooterLayout = (pg) => pg.evaluate(({ neighbours, tolerance, buttonSelector }) => {
  const button = document.querySelector(buttonSelector).getBoundingClientRect();
  const hits = [];
  for (const selector of neighbours) {
    for (const node of document.querySelectorAll(selector)) {
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const isOverlapping = button.left < box.right - tolerance && box.left < button.right - tolerance
        && button.top < box.bottom - tolerance && box.top < button.bottom - tolerance;
      if (isOverlapping) hits.push(`${selector}:${node.className}`);
    }
  }
  return {
    scrollHeight: document.documentElement.scrollHeight, innerHeight: window.innerHeight,
    button: { left: button.left, top: button.top, right: button.right, bottom: button.bottom }, hits,
    isButtonInside: button.left >= 0 && button.top >= 0 && button.right <= window.innerWidth && button.bottom <= window.innerHeight,
  };
}, { neighbours: FOOTER_NEIGHBOUR_SELECTORS, tolerance: OVERLAP_TOLERANCE_PX, buttonSelector: FOOTER_BUTTON });

for (const size of shouldSkipGroup('site footer arrow') ? [] : FOOTER_SIZES) {
  const label = `site footer ${size.width}x${size.height}`;
  const { pg, context, errors } = await openRedesignPage(size, 'light', { degree: 'uni', bc_job_offer: 'no', citizenships: ['UA'] });
  const isPhoneSize = size.width <= PHONE_MAX_WIDTH;
  const button = pg.locator(FOOTER_BUTTON);
  const panel = pg.locator(FOOTER_PANEL);
  const closedLayout = await measureFooterLayout(pg);
  check(`${label}: the page does not scroll (it fills the viewport exactly)`, closedLayout.scrollHeight <= closedLayout.innerHeight, JSON.stringify(closedLayout));
  check(`${label}: the "Site links" button is named, collapsed and controls the footer panel`,
    (await pg.getByRole('button', { name: FOOTER_BUTTON_NAME }).count()) === 1 && (await button.getAttribute('aria-expanded')) === 'false' && (await panel.count()) === 1);
  check(`${label}: the footer is hidden until the button is used`, !(await panel.isVisible()) && !(await panel.getByRole('link', { name: FOOTER_LINK_NAME }).first().isVisible()));
  check(`${label}: the button sits inside the viewport and overlaps no zoom, legend, card or bar`, closedLayout.isButtonInside && closedLayout.hits.length === 0, JSON.stringify(closedLayout));
  await button.click();
  await pg.waitForTimeout(SETTLE_MS);
  const openLayout = await measureFooterLayout(pg);
  const panelBox = await panel.boundingBox();
  const buttonBox = await button.boundingBox();
  check(`${label}: the button opens the footer over the map without moving the page`,
    (await button.getAttribute('aria-expanded')) === 'true' && (await panel.getByRole('link', { name: FOOTER_LINK_NAME }).first().isVisible()) && openLayout.scrollHeight <= openLayout.innerHeight, JSON.stringify(openLayout));
  check(`${label}: the open footer stays inside the viewport and does not cover the button`,
    panelBox !== null && panelBox.x >= 0 && panelBox.y >= 0 && panelBox.x + panelBox.width <= size.width && panelBox.y + panelBox.height <= size.height && !boxesIntersect(panelBox, buttonBox), JSON.stringify({ panelBox, buttonBox }));
  check(`${label}: the open footer is still the page footer landmark, not part of the main content`,
    (await pg.getByRole('contentinfo').count()) === 1 && await pg.evaluate((selector) => document.querySelector(`${selector} footer`).closest('main') === null, FOOTER_PANEL));
  await pg.keyboard.press('Tab');
  check(`${label}: Tab from the button reaches the first footer link`, await pg.evaluate((selector) => document.querySelector(selector).contains(document.activeElement) && document.activeElement.tagName === 'A', FOOTER_PANEL));
  await pg.keyboard.press(ESCAPE_KEY_NAME);
  check(`${label}: Escape closes the footer and returns focus to the button`,
    (await button.getAttribute('aria-expanded')) === 'false' && !(await panel.isVisible()) && await button.evaluate((node) => node === document.activeElement));
  await button.click();
  await pg.locator('.rm-step-label').click();
  check(`${label}: a click outside the open footer closes it`, (await button.getAttribute('aria-expanded')) === 'false' && !(await panel.isVisible()));
  await button.click();
  await button.click();
  check(`${label}: the button toggles the footer closed again`, (await button.getAttribute('aria-expanded')) === 'false' && !(await panel.isVisible()));
  await pg.getByRole('button', { name: /EU Blue Card/ }).first().click();
  if (!isPhoneSize) await pg.locator('#rm-finder-select').selectOption('FR');
  await pg.waitForTimeout(SETTLE_MS);
  const cardLayout = await measureFooterLayout(pg);
  check(`${label}: with a topic and a country open the page still does not scroll and the button overlaps nothing`,
    cardLayout.scrollHeight <= cardLayout.innerHeight && cardLayout.isButtonInside && cardLayout.hits.length === 0, JSON.stringify(cardLayout));
  await button.click();
  await pg.waitForTimeout(SETTLE_MS);
  await pg.screenshot({ path: `${SHOTS}/footer-open-${size.width}x${size.height}.png` });
  await button.click();
  check(`${label}: no page error`, errors.length === 0, errors.join(' | '));
  await context.close();
}

// The legal links must stay reachable when the map app does not start (the Imprint is always reachable).
// Each case breaks a different part of the start-up; the page is the real shell, so the footer is rendered by the server.
const FOOTER_FAILURE_CASES = [
  { name: 'the rules request fails with a server error', pattern: '**/data/rules.v1.json*', waitFor: FOOTER_BANNER_SELECTOR, isFulfilled: true },
  { name: 'the footer module cannot be imported', pattern: '**/ui-site-links.js*', waitFor: '.rm-country', isFulfilled: false },
  { name: 'another map module cannot be imported', pattern: '**/ui-topbar.js*', waitFor: FOOTER_BANNER_SELECTOR, isFulfilled: false },
];
/** True when the Imprint link is visible, or becomes visible after the "Site links" button is used. */
const isImprintReachable = async (pg) => {
  const imprint = pg.locator(FOOTER_PANEL).getByRole('link', { name: LEGAL_LINK_NAME });
  if (await imprint.isVisible()) return true;
  const button = pg.locator(FOOTER_BUTTON);
  if ((await button.count()) === 0) return false;
  await button.click();
  return imprint.isVisible();
};
for (const failure of shouldSkipGroup('footer reachable without the app') ? [] : FOOTER_FAILURE_CASES) {
  const failureContext = await browser.newContext();
  const failurePage = await failureContext.newPage();
  await failurePage.route(failure.pattern, (route) => (failure.isFulfilled ? route.fulfill({ status: SERVER_ERROR_STATUS, body: '' }) : route.abort()));
  await failurePage.goto(`${BASE}/map/`);
  await failurePage.waitForSelector(failure.waitFor, { state: failure.waitFor === '.rm-country' ? 'attached' : 'visible' });
  check(`footer reachable when ${failure.name}: the Imprint link can be seen or opened`, await isImprintReachable(failurePage));
  await failureContext.close();
}

// The footer panel's text sits on the map's grey panel colour: every text colour clears 4.5:1 in both themes.
// The "relocat" wordmark is a logotype, which WCAG 1.4.3 exempts from the contrast minimum; it is left out.
const FOOTER_TEXT_SELECTOR = `${FOOTER_PANEL} a, ${FOOTER_PANEL} span:not(.logo), ${FOOTER_PANEL} p`;
const MIN_FOOTER_TEXT_ELEMENTS = 3;
for (const scheme of shouldSkipGroup('footer panel contrast') ? [] : SWEEP_SCHEMES) {
  const { pg, context } = await openRedesignPage(DESKTOP_SIZE, scheme, { degree: 'uni', citizenships: ['UA'] });
  // The Google Play line only exists where the store is available; add it when absent so its colour is measured too.
  await pg.evaluate((selector) => {
    const wrap = document.querySelector(`${selector} .site-footer .wrap`);
    if (wrap.querySelector('.footer-attribution') === null) {
      const note = document.createElement('p');
      note.className = 'footer-attribution';
      note.textContent = 'Google Play and the Google Play logo are trademarks of Google LLC.';
      wrap.append(note);
    }
  }, FOOTER_PANEL);
  await pg.locator(FOOTER_BUTTON).click();
  const colours = await pg.evaluate(({ selector, panelSelector }) => ({
    background: getComputedStyle(document.querySelector(panelSelector)).backgroundColor,
    texts: [...document.querySelectorAll(selector)].filter((node) => node.textContent.trim() !== '' && node.getClientRects().length > 0)
      .map((node) => [node.className || node.tagName, getComputedStyle(node).color]),
  }), { selector: FOOTER_TEXT_SELECTOR, panelSelector: FOOTER_PANEL });
  const weak = colours.texts.filter(([, colour]) => contrastRatio(colour, colours.background) < MIN_TEXT_CONTRAST).map(([name]) => name);
  check(`footer panel (${scheme}): all ${colours.texts.length} text colours reach ${MIN_TEXT_CONTRAST}:1 on the panel`, colours.texts.length >= MIN_FOOTER_TEXT_ELEMENTS && weak.length === 0, JSON.stringify({ weak, colours }));
  await context.close();
}

// The profile page belongs to the card's current context: on the phone, switching to the result closes it.
{ const { pg, context } = await openRedesignPage(SWEEP_SIZES[2], 'light', { degree: 'uni', citizenships: ['UA'] });
  await pg.getByRole('button', { name: /EU Blue Card/ }).first().click();
  await showSheetView(pg, SWEEP_VIEW.answers);
  await openProfilePage(pg);
  await showSheetView(pg, SWEEP_VIEW.result);
  await showSheetView(pg, SWEEP_VIEW.answers);
  check('phone: switching to the result closes the profile page; coming back shows the topic answers', !(await isProfilePageOpen(pg)) && (await pg.locator('.rm-situation').isVisible()));
  await context.close(); }

// Legal requirement (section 5 DDG, Art. 12(1) GDPR): "Imprint · Privacy" stay visible as text links at all times,
// outside the collapsible footer panel — at every size, and even when the map script never runs. The static demo shell
// is the standalone map without the Relocat site around it, so it has neither the footer nor these links.
const LEGAL_STRIP = '#rm-legal-strip';
const readLegalStrip = (pg) => pg.evaluate((selector) => {
  const strip = document.querySelector(selector);
  if (!strip) return null;
  const box = strip.getBoundingClientRect();
  const links = [...strip.querySelectorAll('a')].map((link) => {
    const linkBox = link.getBoundingClientRect();
    const style = getComputedStyle(link);
    return {
      text: link.textContent.trim(), path: new URL(link.href).pathname,
      isVisible: link.getClientRects().length > 0 && style.visibility !== 'hidden' && style.display !== 'none' && linkBox.width > 0,
      insideViewport: linkBox.left >= 0 && linkBox.right <= innerWidth && linkBox.top >= 0 && linkBox.bottom <= innerHeight,
    };
  });
  return { links, inPanel: strip.closest('#rm-site-links') !== null, inTopbar: strip.closest('.rm-topbar') !== null, height: box.height };
}, LEGAL_STRIP);
const legalStripIsShown = (strip) => strip !== null && !strip.inPanel
  && strip.links.map((link) => `${link.text} ${link.path}`).join(' | ') === 'Imprint /imprint/ | Privacy /privacy/'
  && strip.links.every((link) => link.isVisible && link.insideViewport);
const shouldSkipLegalStrip = shouldSkipGroup('legal strip (Imprint · Privacy always visible)');
for (const size of shouldSkipLegalStrip ? [] : FOOTER_SIZES) {
  const { pg, context } = await openRedesignPage(size, 'light', {});
  const strip = await readLegalStrip(pg);
  await pg.screenshot({ path: `${SHOTS}/legal-strip-${size.width}x${size.height}.png` });
  check(`legal strip (${size.width}px): Imprint and Privacy are visible text links in the title bar, outside the footer panel`,
    legalStripIsShown(strip) && strip.inTopbar, JSON.stringify(strip));
  await context.close();
}
if (!shouldSkipLegalStrip) { // Map script blocked: the server-rendered links still show.
  const blockedContext = await browser.newContext({ viewport: PHONE_SIZES[0], hasTouch: true });
  const blockedPage = await blockedContext.newPage();
  await blockedPage.route('**/map-app.js*', (route) => route.abort());
  await blockedPage.goto(`${BASE}/map/`);
  await blockedPage.waitForTimeout(SETTLE_MS);
  const strip = await readLegalStrip(blockedPage);
  await blockedPage.screenshot({ path: `${SHOTS}/legal-strip-script-blocked-${PHONE_SIZES[0].width}x${PHONE_SIZES[0].height}.png` });
  check('legal strip: with the map script blocked, Imprint and Privacy are still visible links on /map/', legalStripIsShown(strip), JSON.stringify(strip));
  await blockedContext.close();
}

// Citizenship on step 1, the stale step-2 card, and the TP / Naturalisation cards in Blue Card's style.
const CITIZENSHIP_TOPICS = [
  { name: 'temporary protection', topic: TP_TOPIC, title: 'Ukrainian temporary protection' },
  { name: 'blue card', topic: BLUE_CARD_TOPIC, title: 'EU Blue Card' },
  { name: 'naturalisation', topic: NATURALISATION_TOPIC, title: 'Naturalisation' },
];
const CITIZENSHIP_ADDED_CODE = 'BY';
const CITIZENSHIP_ADDED_NAME = 'Belarus';
const CITIZENSHIP_LIMIT_CODES = ['UA', 'BY', 'RU', 'KZ'];
const CITIZENSHIP_STEP_ONE_LABEL = 'STEP 1';
const CITIZENSHIP_MAX_CHIP_HEIGHT_PX = 30;
const CITIZENSHIP_BLOCK_GAP_PX = 16; // --rm-block-gap: the space between the field and the topic list
const HEADING_TEXT_TOLERANCE_PX = 1; // the line and a note differ by a pixel of font size
// Every required answer except the citizenship is given, so "not set" leaves exactly ONE question open on both topics that ask it.
const CITIZENSHIP_STEP_TWO_ANSWER_FACTS = { citizenships: ['UA'], de_residence_since: '2015', german: 'B1', ua_military_obligation: 'yes', ua_holds_tp: 'no' };
/** Elements of a topic's answers card that must not be on screen on the topic list (the citizenship field is the only fact there). */
const STALE_STEP_TWO_SELECTOR = '.rm-wizard :is(.rm-fact, .rm-group, .rm-shared-answers, .rm-shared-row, .rm-prompt, .rm-prompt-done, .rm-situation)';

/** Names of the step-2 elements that are visible on the topic list, outside the citizenship field. */
const visibleStaleStepTwoParts = (pg) => pg.evaluate((selector) => [...document.querySelectorAll(selector)]
  .filter((node) => !node.closest('.rm-citizenship-field') && node.getClientRects().length > 0)
  .map((node) => node.className), STALE_STEP_TWO_SELECTOR);

const openCitizenshipCard = async (size, facts, topic) => {
  const opened = await openRedesignPage(size, 'light', facts);
  if (topic !== undefined) {
    await opened.pg.getByRole('button', { name: topic }).first().click();
    await showSweepView(opened.pg, size, SWEEP_VIEW.answers);
    await opened.pg.waitForTimeout(SETTLE_MS);
  }
  return opened;
};

/** After a topic, "All topics" (also through the profile page) leaves nothing of the topic's card on the topic list. */
const checkNoStaleCardOnTopicList = async (size) => {
  for (const entry of CITIZENSHIP_TOPICS) {
    for (const viaProfile of [false, true]) {
      const { pg, context } = await openCitizenshipCard(size, CITIZENSHIP_STEP_TWO_ANSWER_FACTS, entry.topic);
      if (viaProfile) { await openProfilePage(pg); await closeProfilePage(pg); }
      await pg.getByRole('button', { name: BACK_TO_TOPICS_NAME, exact: true }).click();
      await pg.waitForTimeout(SETTLE_MS);
      const stale = await visibleStaleStepTwoParts(pg);
      const slotChildren = await pg.locator('.rm-situation').evaluate((node) => node.childElementCount);
      check(`citizenship ${size.name} ${entry.name}${viaProfile ? ' via the profile page' : ''}: the topic list shows nothing of the topic's card`,
        stale.length === 0 && slotChildren === 0 && (await pg.locator('.rm-step-label').textContent()).includes(CITIZENSHIP_STEP_ONE_LABEL), JSON.stringify({ stale, slotChildren }));
      await context.close();
    }
  }
};

/** Top of the topic list relative to the scrolled card, so a scroll cannot fake or hide a move. */
const topicListTop = (pg) => pg.evaluate(() => {
  const card = document.querySelector('.rm-wizard');
  return document.querySelector('.rm-topics').getBoundingClientRect().top - card.getBoundingClientRect().top + card.scrollTop;
});

/** Step 1, nothing chosen: the field sits between the intro and the topic list, shows "Not set", and does not touch the first topic. */
const checkStepOneCitizenshipPlacement = async (size) => {
  const { pg, context } = await openCitizenshipCard(size, {});
  const boxes = await pg.evaluate(() => {
    const rect = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON();
    return { intro: rect('.rm-intro'), field: rect('.rm-citizenship-field'), topics: rect('.rm-topics') };
  });
  check(`citizenship ${size.name} step 1: the field is under the intro and above the topic list`, boxes.field.top >= boxes.intro.bottom - STABILITY_TOLERANCE_PX && boxes.field.bottom <= boxes.topics.top + STABILITY_TOLERANCE_PX, JSON.stringify(boxes));
  check(`citizenship ${size.name} step 1: the field exists once`, (await pg.locator('.rm-citizenship-field').count()) === 1);
  const emptyLine = await pg.locator('.rm-citizenship-field .rm-list-chips').evaluate((node) => ({
    text: node.textContent, height: node.getBoundingClientRect().height, color: getComputedStyle(node).color,
    mutedColor: getComputedStyle(document.querySelector('.rm-topic .rm-note')).color,
  }));
  check(`citizenship ${size.name} step 1: with nothing chosen the chip line reads "${CITIZENSHIP_HINT_TEXT}" (muted), not an empty band`,
    emptyLine.text === CITIZENSHIP_HINT_TEXT && emptyLine.height > 0 && emptyLine.color === emptyLine.mutedColor, JSON.stringify(emptyLine));
  const gapBelow = await pg.evaluate(() => ({
    field: document.querySelector('.rm-topics').getBoundingClientRect().top - document.querySelector('.rm-citizenship-field').getBoundingClientRect().bottom,
    select: document.querySelector('.rm-topics').getBoundingClientRect().top - document.querySelector('.rm-list-select').getBoundingClientRect().bottom,
  }));
  check(`citizenship ${size.name} step 1: the select does not touch the first topic (a block gap below the field)`,
    gapBelow.field >= CITIZENSHIP_BLOCK_GAP_PX - STABILITY_TOLERANCE_PX && gapBelow.select >= CITIZENSHIP_BLOCK_GAP_PX - STABILITY_TOLERANCE_PX, JSON.stringify(gapBelow));
  await citizenshipSelect(pg).selectOption('UA');
  await pg.waitForTimeout(SETTLE_MS);
  const chip = await pg.locator('.rm-list-chip').first().boundingBox();
  const removeBox = await citizenshipRemove(pg, 'UA').boundingBox();
  const chipLineHeight = (await pg.locator('.rm-citizenship-field .rm-list-chips').boundingBox()).height;
  const select = await citizenshipSelect(pg).boundingBox();
  check(`citizenship ${size.name} step 1: the remove button is at least ${WCAG_MIN_TARGET_PX} x ${WCAG_MIN_TARGET_PX} px and the chip stays compact`,
    removeBox.width >= WCAG_MIN_TARGET_PX && removeBox.height >= WCAG_MIN_TARGET_PX && chip.height <= CITIZENSHIP_MAX_CHIP_HEIGHT_PX, JSON.stringify({ removeBox, chip }));
  check(`citizenship ${size.name} step 1: the chip line keeps its height when the first chip replaces the hint`,
    Math.abs(chipLineHeight - emptyLine.height) <= STABILITY_TOLERANCE_PX, `${emptyLine.height} -> ${chipLineHeight}`);
  check(`citizenship ${size.name} step 1: the chip is compact and the select keeps the field height`,
    chip.height <= CITIZENSHIP_MAX_CHIP_HEIGHT_PX && Math.abs(select.height - TOUCH_TARGET_PX) <= STABILITY_TOLERANCE_PX, JSON.stringify({ chip, select }));
  await context.close();
};

/** Step 1: adding and removing chips moves the topic list nothing (two chips fit on their own line at every width). */
const checkStepOneCitizenshipStability = async (size) => {
  const { pg, context } = await openCitizenshipCard(size, {});
  const baseline = await topicListTop(pg);
  await citizenshipSelect(pg).selectOption('UA');
  await pg.waitForTimeout(SETTLE_MS);
  const afterOne = await topicListTop(pg);
  check(`citizenship ${size.name} step 1: adding the first citizenship moves the topic list nothing`, Math.abs(afterOne - baseline) <= STABILITY_TOLERANCE_PX, `${baseline} -> ${afterOne}`);
  await citizenshipSelect(pg).selectOption(CITIZENSHIP_ADDED_CODE);
  await pg.waitForTimeout(SETTLE_MS);
  const afterTwo = await topicListTop(pg);
  check(`citizenship ${size.name} step 1: adding a second citizenship moves the topic list nothing`, Math.abs(afterTwo - afterOne) <= STABILITY_TOLERANCE_PX, `${afterOne} -> ${afterTwo}`);
  await citizenshipRemove(pg, CITIZENSHIP_ADDED_CODE).click();
  await citizenshipRemove(pg, 'UA').click();
  await pg.waitForTimeout(SETTLE_MS);
  check(`citizenship ${size.name} step 1: removing the citizenships returns the topic list to where it was`, Math.abs((await topicListTop(pg)) - baseline) <= STABILITY_TOLERANCE_PX, `${baseline} -> ${await topicListTop(pg)}`);
  await context.close();
};

/** The positive fold example, with a shared answer other than the citizenship: Blue Card lists the residence year, not the citizenship. */
const checkSharedFoldAfterChange = async (size) => {
  const { pg, context } = await openCitizenshipCard(size, { citizenships: ['UA'], de_residence_since: '2015' }, BLUE_CARD_TOPIC);
  const rows = await pg.locator('details.rm-shared-answers .rm-shared-row').allTextContents();
  check(`citizenship ${size.name} blue card: the shared fold lists the residence year ("matters for Naturalisation") and no citizenship`,
    rows.length === 1 && rows[0].includes('This answer matters for Naturalisation.') && !rows[0].toLowerCase().includes('citizenship'), JSON.stringify(rows));
  await context.close();
};

/** Step 2 never asks for the citizenship: no line, no editor, no "Citizenship:" text; "About you" still has its rows. */
const checkStepTwoHasNoCitizenshipLine = async (size, entry) => {
  const label = `${size.name} ${entry.name}`;
  const { pg, context } = await openCitizenshipCard(size, CITIZENSHIP_STEP_TWO_ANSWER_FACTS, entry.topic);
  const parts = await pg.evaluate(() => {
    const situation = document.querySelector('.rm-situation');
    const groups = [...situation.querySelectorAll('.rm-group')];
    return {
      lines: situation.querySelectorAll('.rm-citizenship-line').length,
      editors: situation.querySelectorAll('.rm-list-chip, .rm-list-select').length,
      hasLabelText: situation.textContent.includes('Citizenship:') || situation.textContent.includes('Citizenships:'),
      emptyHeadings: groups.filter((group) => group.querySelectorAll(':scope > :not(.rm-section-heading)').length === 0).length,
      hasAboutYou: groups.some((group) => group.querySelector('.rm-section-heading')?.textContent === 'About you'),
    };
  });
  check(`citizenship ${label}: no citizenship line, no editor and no "Citizenship:" text on step 2, and no group is left with only a heading`,
    parts.lines === 0 && parts.editors === 0 && !parts.hasLabelText && parts.emptyHeadings === 0, JSON.stringify(parts));
  if (entry.name !== 'blue card') check(`citizenship ${label}: "About you" keeps its heading because it still has rows`, parts.hasAboutYou, JSON.stringify(parts));
  await context.close();
};

/** Phone first visit: a citizenship set on the topic list is not a topic answer, so TP opens on the answers (and Blue Card does too). */
const checkFirstVisitWithCitizenship = async () => {
  const phone = { name: 'phone', width: PHONE_WIDTH, height: 844, hasTouch: true };
  const { pg, context } = await openRedesignPage(phone, 'light', {});
  await citizenshipSelect(pg).selectOption('UA');
  await openTopicOnList(pg, TP_TOPIC);
  check('citizenship phone first visit: with only the citizenship set, Ukrainian temporary protection opens on the answers', (await currentSheetView(pg)) === 'answers', String(await currentSheetView(pg)));
  await setFact(pg, 'ua_exit_proof', 'yes');
  await pg.getByRole('button', { name: BACK_TO_TOPICS_NAME, exact: true }).click();
  await openTopicOnList(pg, TP_TOPIC);
  check('citizenship phone return visit: after a stored topic answer TP opens on the result', (await currentSheetView(pg)) === 'result', String(await currentSheetView(pg)));
  await context.close();
};

/** The year entry has the passport month entry's width and left edge, and does not fill the card. */
const checkYearEntryIsCompact = async (size) => {
  const { pg, context } = await openCitizenshipCard(size, CITIZENSHIP_STEP_TWO_ANSWER_FACTS, NATURALISATION_TOPIC);
  const boxes = await pg.evaluate(() => {
    const rect = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON();
    return { year: rect('.rm-year-field .rm-month-entry'), month: rect('.rm-switch-field:has([data-focus-key="fact:passport"]) .rm-month-entry'), card: rect('.rm-situation') };
  });
  check(`citizenship ${size.name} naturalisation: the year field has the compact month-entry width and left edge`,
    Math.abs(boxes.year.width - boxes.month.width) <= STABILITY_TOLERANCE_PX && Math.abs(boxes.year.left - boxes.month.left) <= STABILITY_TOLERANCE_PX && boxes.year.width < boxes.card.width, JSON.stringify(boxes));
  await context.close();
};

/**
 * Gaps between consecutive rows of every group (a row is a fact), box to box. A row's label sits
 * inside its box, so the visible gap is never smaller than this one.
 */
const measureRowGaps = (pg) => pg.evaluate(() => [...document.querySelectorAll('.rm-situation .rm-group')].flatMap((group) => {
  const rows = [...group.children].filter((child) => child.matches('.rm-fact'));
  return rows.slice(1).map((row, index) => ({
    gap: row.getBoundingClientRect().top - rows[index].getBoundingClientRect().bottom,
  }));
}));

/**
 * From each group's heading: the gap to the first element after it (any kind, box to box) and, when that element is a
 * note, to the top of its first text. Fact rows are measured by box only: their label's
 * vertical centring depends on its length.
 */
const measureHeadingGaps = (pg) => pg.evaluate(() => [...document.querySelectorAll('.rm-situation .rm-group')].flatMap((group) => {
  const [heading, next] = group.children;
  if (!next) return [];
  const boxGap = next.getBoundingClientRect().top - heading.getBoundingClientRect().bottom;
  if (!next.matches('.rm-note')) return [{ kind: 'row', boxGap, textGap: null }];
  const range = document.createRange();
  range.selectNodeContents(next);
  return [{ kind: 'note', boxGap, textGap: range.getBoundingClientRect().top - heading.getBoundingClientRect().bottom }];
}));

const spreadOf = (numbers) => Math.max(...numbers) - Math.min(...numbers);

/** Rows of a group, and a group's heading and its first element, are the pinned row gap apart on every topic, Blue Card included. */
const checkRowSpacing = async (size) => {
  const allGaps = [];
  const headingGaps = [];
  for (const entry of CITIZENSHIP_TOPICS) {
    const { pg, context } = await openCitizenshipCard(size, CITIZENSHIP_STEP_TWO_ANSWER_FACTS, entry.topic);
    const gaps = await measureRowGaps(pg);
    check(`citizenship ${size.name} ${entry.name}: consecutive rows of every group are ${ROW_GAP_PX} px apart`,
      gaps.length > 0 && gaps.every(({ gap }) => Math.abs(gap - ROW_GAP_PX) <= STABILITY_TOLERANCE_PX), JSON.stringify(gaps));
    allGaps.push(...gaps.map(({ gap }) => gap));
    const topicHeadingGaps = await measureHeadingGaps(pg);
    check(`citizenship ${size.name} ${entry.name}: every group heading is ${ROW_GAP_PX} px above its first element`,
      topicHeadingGaps.length > 0 && topicHeadingGaps.every(({ boxGap }) => Math.abs(boxGap - ROW_GAP_PX) <= STABILITY_TOLERANCE_PX), JSON.stringify(topicHeadingGaps));
    headingGaps.push(...topicHeadingGaps);
    await context.close();
  }
  const textGaps = headingGaps.filter(({ kind }) => kind !== 'row').map(({ textGap }) => textGap);
  check(`citizenship ${size.name}: the gap from a group heading to its first text is the same in every group that starts with a note`,
    textGaps.length > 0 && spreadOf(textGaps) <= HEADING_TEXT_TOLERANCE_PX, JSON.stringify(headingGaps));
  check(`citizenship ${size.name}: the row gap is the same on all three topics`, spreadOf(allGaps) <= STABILITY_TOLERANCE_PX, JSON.stringify(allGaps));
};

/** Both prompt states are a slim status line: no tinted box, no border. */
const checkSlimPrompt = async (size) => {
  const { pg, context } = await openCitizenshipCard(size, { citizenships: ['UA'], german: 'B1' }, NATURALISATION_TOPIC);
  const slim = (selector) => pg.locator(selector).evaluate((node) => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, border: style.borderTopWidth, height: node.getBoundingClientRect().height };
  });
  const pending = await slim('.rm-prompt');
  const yearInput = pg.locator(`[data-focus-key="${STABILITY_YEAR_KEY}"]`);
  await yearInput.fill('2015');
  await yearInput.press('Enter');
  await pg.waitForTimeout(SETTLE_MS);
  const done = await slim('.rm-prompt-done');
  check(`citizenship ${size.name}: the prompt is a slim status line (no box, no border) in both states, one height`,
    [pending, done].every((state) => state.background === TRANSPARENT_RGBA && state.border === '0px') && Math.abs(pending.height - done.height) <= STABILITY_TOLERANCE_PX, JSON.stringify({ pending, done }));
  await context.close();
};

const CITIZENSHIP_SECOND_CODE = 'AM';
const SELECT_WIDTH_TOLERANCE_PX = 1; // sub-pixel rounding of a percentage width

/** Geometry of one list editor: select and chips line boxes, DOM order, and the select's width against the field's content width. */
const measureListEditor = (pg, scopeSelector) => pg.evaluate((scope) => {
  const root = document.querySelector(scope);
  const select = root.querySelector('.rm-list-select');
  const chips = root.querySelector('.rm-list-chips');
  const fieldset = select.closest('fieldset');
  const fieldStyle = getComputedStyle(fieldset);
  const fieldContentWidth = fieldset.clientWidth - parseFloat(fieldStyle.paddingLeft) - parseFloat(fieldStyle.paddingRight);
  // Relative to the card, like topicListTop, so a scroll (focus() scrolls) cannot fake or hide a move.
  const card = document.querySelector('.rm-wizard');
  const cardTop = card.getBoundingClientRect().top - card.scrollTop;
  return {
    selectTop: select.getBoundingClientRect().top - cardTop,
    selectWidth: select.getBoundingClientRect().width,
    chipsTop: chips.getBoundingClientRect().top - cardTop,
    fieldContentWidth,
    isSelectFirstInDom: Boolean(select.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING),
  };
}, scopeSelector);

/** One editor (step 1 or profile page) in one state: select above the chips line in layout and DOM, as wide as the field. */
const checkListEditorOrder = async (pg, size, where, scopeSelector, state) => {
  const box = await measureListEditor(pg, scopeSelector);
  const label = `citizenship ${size.name} ${where} (${state})`;
  check(`${label}: the select is above the chips line`, box.selectTop < box.chipsTop, JSON.stringify(box));
  check(`${label}: the select comes before the chips line in the DOM`, box.isSelectFirstInDom, JSON.stringify(box));
  check(`${label}: the select is as wide as the field's content`, Math.abs(box.selectWidth - box.fieldContentWidth) <= SELECT_WIDTH_TOLERANCE_PX, JSON.stringify(box));
};

/** Step 1 and the profile page: select on top and full width, empty and with chips; adding never moves the select. */
const checkSelectOnTop = async (size) => {
  const dims = `${size.width}x${size.height}`;
  const { pg, context } = await openCitizenshipCard(size, {});
  await checkListEditorOrder(pg, size, 'step 1', '.rm-citizenship-field', 'empty');
  await pg.screenshot({ path: `${SHOTS}/citsel-step1-none-${dims}.png` });
  const baselineTop = (await measureListEditor(pg, '.rm-citizenship-field')).selectTop;
  await citizenshipSelect(pg).selectOption('UA');
  await pg.waitForTimeout(SETTLE_MS);
  const afterOneTop = (await measureListEditor(pg, '.rm-citizenship-field')).selectTop;
  await citizenshipSelect(pg).selectOption(CITIZENSHIP_SECOND_CODE);
  await pg.waitForTimeout(SETTLE_MS);
  const afterTwoTop = (await measureListEditor(pg, '.rm-citizenship-field')).selectTop;
  check(`citizenship ${size.name} step 1: adding Ukraine and then Armenia does not move the select`,
    Math.abs(afterOneTop - baselineTop) <= STABILITY_TOLERANCE_PX && Math.abs(afterTwoTop - baselineTop) <= STABILITY_TOLERANCE_PX, `${baselineTop} -> ${afterOneTop} -> ${afterTwoTop}`);
  await checkListEditorOrder(pg, size, 'step 1', '.rm-citizenship-field', 'with chips');
  await pg.screenshot({ path: `${SHOTS}/citsel-step1-ukraine-armenia-${dims}.png` });
  await context.close();
  await checkSelectOnTopOnProfilePage(size, dims);
};

/** The limit note replaces the select on top: reaching the entry limit must not move the chips line (nor the topic list below). */
const checkLimitNoteKeepsChipsLine = async (size) => {
  const chipsTopWith = async (codes) => {
    const { pg, context } = await openCitizenshipCard(size, { citizenships: codes });
    const top = await pg.evaluate(() => {
      const card = document.querySelector('.rm-wizard');
      return document.querySelector('.rm-citizenship-field .rm-list-chips').getBoundingClientRect().top - card.getBoundingClientRect().top + card.scrollTop;
    });
    await context.close();
    return top;
  };
  const belowLimit = await chipsTopWith(CITIZENSHIP_LIMIT_CODES.slice(0, -1));
  const atLimit = await chipsTopWith(CITIZENSHIP_LIMIT_CODES);
  check(`citizenship ${size.name} step 1: the limit note takes the select's place, the chips line does not move`,
    Math.abs(atLimit - belowLimit) <= STABILITY_TOLERANCE_PX, `${belowLimit} -> ${atLimit}`);
};

/** The profile page shares the editor, so it gets the same order and width. */
const checkSelectOnTopOnProfilePage = async (size, dims) => {
  const empty = await openCitizenshipCard(size, {});
  await openProfilePage(empty.pg);
  await checkListEditorOrder(empty.pg, size, 'profile page', '.rm-profile', 'empty');
  await empty.context.close();
  const { pg, context } = await openCitizenshipCard(size, { citizenships: ['UA'] });
  await openProfilePage(pg);
  await checkListEditorOrder(pg, size, 'profile page', '.rm-profile', 'with chips');
  await pg.screenshot({ path: `${SHOTS}/citsel-profile-ukraine-${dims}.png` });
  await context.close();
};

// Topics that need the citizenship open only after it is set: TP and Naturalisation lock, Blue Card stays open.
const LOCKED_SELECTOR = '.rm-topic[aria-disabled="true"]';
// `opensWithDefaults`: opening the topic would store its operator defaults (the "nothing was written" check can fail only then;
// Naturalisation has no defaults in the rules, so a leaked open would write nothing there).
const LOCKED_TOPICS = [
  { name: 'temporary protection', topic: TP_TOPIC, opensWithDefaults: true },
  { name: 'naturalisation', topic: NATURALISATION_TOPIC, opensWithDefaults: false },
];
const TOPIC_BUTTON_SELECTOR = '.rm-topic:not(.rm-topic-planned)';
const LOCK_ACTIVATIONS = ['click', 'enter', 'space', 'tap'];
const LOCK_GUARD_FACTS = { citizenships: ['UA'], german: 'B1' };
const LOCK_LOAD_FILE = path.join(WORK_DIR, 'no-citizenship-answers.json');
fs.writeFileSync(LOCK_LOAD_FILE, JSON.stringify({ fact_schema: rules.fact_schema, facts: { german: 'B1' } }));

/**
 * Every topic button (planned ones included): box card-relative, text column width, summary height, how many lines the title
 * and the summary wrap to, and the badge texts, so a lock change that moves, re-wraps or re-badges anything shows.
 */
const measureTopicButtons = (pg) => pg.evaluate(() => {
  const card = document.querySelector('.rm-wizard');
  const cardTop = card.getBoundingClientRect().top - card.scrollTop;
  const lineCount = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
  };
  return [...document.querySelectorAll('.rm-topic')].map((button) => ({
    title: button.querySelector('.rm-topic-title').textContent,
    top: button.getBoundingClientRect().top - cardTop,
    height: button.getBoundingClientRect().height,
    width: button.getBoundingClientRect().width,
    textWidth: button.querySelector('.rm-topic-text').getBoundingClientRect().width,
    summaryHeight: button.querySelector('.rm-note').getBoundingClientRect().height,
    titleLines: lineCount(button.querySelector('.rm-topic-title')),
    summaryLines: lineCount(button.querySelector('.rm-note')),
    badges: [...button.querySelectorAll('.rm-badge-small')].map((badge) => badge.textContent),
  }));
});

/** What the topic list shows for one topic button: lock attributes, what describes it, its badges, the title colour. */
const readTopicLock = (pg, topic) => pg.getByRole('button', { name: topic }).first().evaluate((button) => {
  const describedBy = button.getAttribute('aria-describedby');
  return {
    ariaDisabled: button.getAttribute('aria-disabled'),
    tag: button.tagName,
    describedText: describedBy === null ? null : document.getElementById(describedBy)?.textContent ?? null,
    badges: [...button.querySelectorAll('.rm-badge-small')].map((badge) => badge.textContent),
    titleColor: getComputedStyle(button.querySelector('.rm-topic-title')).color,
  };
});

/**
 * The topic buttons in the layout before the topic lock, measured at
 * 1440x900 and 320x740: height, text column width, the lines the title and the summary wrap to, and the badge. Keyed by size name, then title. Locked or not, every button must still match.
 */
const TOPIC_BASELINE = Object.freeze({
  desktop: Object.freeze({
    'Ukrainian temporary protection': { height: 85.5, textWidth: 220, titleLines: 1, summaryLines: 2, badges: ['Verified'] },
    'EU Blue Card': { height: 105, textWidth: 206, titleLines: 1, summaryLines: 3, badges: ['Draft data'] },
    'Naturalisation': { height: 85.5, textWidth: 185, titleLines: 1, summaryLines: 2, badges: ['Germany pilot'] },
    'Student visa': { height: 85.5, textWidth: 248, titleLines: 1, summaryLines: 2, badges: ['Soon'] },
    'Family reunification': { height: 66, textWidth: 175, titleLines: 1, summaryLines: 1, badges: ['Soon'] },
    'Job-seeker permits': { height: 66, textWidth: 218, titleLines: 1, summaryLines: 1, badges: ['Soon'] },
  }),
  'phone-narrow': Object.freeze({
    'Ukrainian temporary protection': { height: 127.5, textWidth: 180, titleLines: 2, summaryLines: 3, badges: ['Verified'] },
    'EU Blue Card': { height: 124.5, textWidth: 166, titleLines: 1, summaryLines: 4, badges: ['Draft data'] },
    'Naturalisation': { height: 105, textWidth: 145, titleLines: 1, summaryLines: 3, badges: ['Germany pilot'] },
    'Student visa': { height: 85.5, textWidth: 208, titleLines: 1, summaryLines: 2, badges: ['Soon'] },
    'Family reunification': { height: 66, textWidth: 175, titleLines: 1, summaryLines: 1, badges: ['Soon'] },
    'Job-seeker permits': { height: 85.5, textWidth: 208, titleLines: 1, summaryLines: 2, badges: ['Soon'] },
  }),
});

/** The step-1 hint line: its text, how many lines it takes, whether assistive tech is spared it. */
const readStepOneHint = (pg) => pg.locator('.rm-citizenship-field .rm-list-chips-empty').evaluate((node) => {
  const range = document.createRange();
  range.selectNodeContents(node);
  return {
    text: node.textContent, ariaHidden: node.getAttribute('aria-hidden'),
    lines: new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size,
  };
});

const isOnStepOne = async (pg) => (await pg.locator('.rm-step-label').textContent()).includes(CITIZENSHIP_STEP_ONE_LABEL)
  && (await pg.locator('.rm-situation').evaluate((node) => node.childElementCount)) === 0;
const isFocusOnCitizenshipSelect = async (pg) => (await activeFocusKey(pg)) === 'fact:citizenships';

/** Step 1, no citizenship: TP and Naturalisation are greyed and described by the hidden reason; Blue Card is as before. */
const checkLockedTopicsOnStepOne = async (size) => {
  const { pg, context } = await openCitizenshipCard(size, {});
  const blueCard = await readTopicLock(pg, BLUE_CARD_TOPIC);
  const hint = await readStepOneHint(pg);
  check(`lock ${size.name}: the hint under the field is "${CITIZENSHIP_HINT_TEXT}", on one line, hidden from assistive tech (it has a visual-only wording)`,
    hint.text === CITIZENSHIP_HINT_TEXT && hint.lines === 1 && hint.ariaHidden === 'true', JSON.stringify(hint));
  for (const { name, topic } of LOCKED_TOPICS) {
    const lock = await readTopicLock(pg, topic);
    check(`lock ${size.name} ${name}: a focusable button with aria-disabled, described by "${CITIZENSHIP_LOCKED_REASON_TEXT}", with its own single data badge and no lock badge`,
      lock.tag === 'BUTTON' && lock.ariaDisabled === 'true' && lock.describedText === CITIZENSHIP_LOCKED_REASON_TEXT && lock.badges.length === 1, JSON.stringify(lock));
    check(`lock ${size.name} ${name}: the title is muted (not Blue Card's ink)`, lock.titleColor !== blueCard.titleColor, `${lock.titleColor} vs ${blueCard.titleColor}`);
  }
  check(`lock ${size.name} blue card: not locked, not described by the reason, its data badge stays`,
    blueCard.ariaDisabled === null && blueCard.describedText === null && blueCard.badges.length === 1, JSON.stringify(blueCard));
  const reasonNodes = await pg.locator(`.rm-citizenship-field ${CITIZENSHIP_REASON_SELECTOR}`).count();
  check(`lock ${size.name}: exactly one hidden reason node next to the field`, reasonNodes === 1, String(reasonNodes));
  const lockedButton = pg.locator(LOCKED_SELECTOR).first();
  // Counted first: a missing lock fails here instead of aborting the whole driver on a locator that never resolves.
  check(`lock ${size.name}: step 1 has exactly the ${LOCKED_TOPICS.length} locked topics`, (await pg.locator(LOCKED_SELECTOR).count()) === LOCKED_TOPICS.length);
  if ((await pg.locator(LOCKED_SELECTOR).count()) > 0) {
    const borderBefore = await lockedButton.evaluate((button) => getComputedStyle(button).borderTopColor);
    await lockedButton.hover();
    check(`lock ${size.name}: a locked topic has no hover lift`, (await lockedButton.evaluate((button) => getComputedStyle(button).borderTopColor)) === borderBefore);
  }
  await context.close();
};

/** Activates the locked topic the way a visitor can: mouse, Enter, Space or a tap. */
const activateLockedTopic = async (pg, topic, how) => {
  const button = pg.getByRole('button', { name: topic }).first();
  if (how === 'click') await button.click({ force: true });
  else if (how === 'tap') await button.tap({ force: true });
  else { await button.focus(); await pg.keyboard.press(how === 'enter' ? 'Enter' : 'Space'); }
};

/** A locked topic never opens: the list stays, focus lands on the citizenship select, nothing was stored. */
const checkLockedTopicDoesNotOpen = async (size) => {
  for (const { name, topic, opensWithDefaults } of LOCKED_TOPICS) {
    for (const how of LOCK_ACTIVATIONS) {
      if (how === 'tap' && size.hasTouch !== true) continue;
      const { pg, context } = await openCitizenshipCard(size, {});
      const readStored = () => pg.evaluate((key) => localStorage.getItem(key) ?? '', FACTSET_STORAGE_KEY);
      const storedBefore = await readStored();
      await activateLockedTopic(pg, topic, how);
      await pg.waitForTimeout(SETTLE_MS);
      const storedAfter = await readStored();
      check(`lock ${size.name} ${name} (${how}): the topic does not open and focus is on the citizenship select`,
        (await isOnStepOne(pg)) && (await isFocusOnCitizenshipSelect(pg)), String(await activeFocusKey(pg)));
      if (opensWithDefaults) check(`lock ${size.name} ${name} (${how}): the stored answers are unchanged (no defaults written)`, storedAfter === storedBefore, storedAfter);
      await context.close();
    }
  }
};

/** Adding the first citizenship unlocks both topics in place: badges back, nothing moves or re-wraps, focus stays; removing it locks again. */
const checkUnlockDoesNotJump = async (size) => {
  const { pg, context } = await openCitizenshipCard(size, {});
  const locked = await measureTopicButtons(pg);
  await citizenshipSelect(pg).selectOption('UA');
  await pg.waitForTimeout(SETTLE_MS);
  const unlocked = await measureTopicButtons(pg);
  for (const { name, topic } of LOCKED_TOPICS) {
    const lock = await readTopicLock(pg, topic);
    check(`lock ${size.name} ${name}: after adding Ukraine it is unlocked (no aria-disabled, no longer described by the reason)`,
      lock.ariaDisabled === null && lock.describedText === null && lock.badges.length === 1, JSON.stringify(lock));
  }
  check(`lock ${size.name}: the hint is shown only while a topic is locked (gone once the first chip is there)`, (await pg.locator('.rm-citizenship-field .rm-list-chips-empty').count()) === 0
    && !(await pg.locator('.rm-citizenship-field').textContent()).includes(CITIZENSHIP_HINT_TEXT));
  check(`lock ${size.name}: locking or unlocking changes no badge of any topic button`, JSON.stringify(locked.map(({ badges }) => badges)) === JSON.stringify(unlocked.map(({ badges }) => badges)),
    JSON.stringify([locked.map(({ badges }) => badges), unlocked.map(({ badges }) => badges)]));
  check(`lock ${size.name}: unlocking keeps focus where it was (the citizenship select)`, await isFocusOnCitizenshipSelect(pg), String(await activeFocusKey(pg)));
  const moved = locked.flatMap((before, index) => ['top', 'height', 'width', 'textWidth', 'summaryHeight']
    .filter((side) => Math.abs(before[side] - unlocked[index][side]) > STABILITY_TOLERANCE_PX).map((side) => `${before.title} ${side} ${before[side]} -> ${unlocked[index][side]}`));
  check(`lock ${size.name}: unlocking moves no topic button, changes no height or width and re-wraps no summary (+-${STABILITY_TOLERANCE_PX} px)`, moved.length === 0, moved.join(' | '));
  await citizenshipRemove(pg, 'UA').click();
  await pg.waitForTimeout(SETTLE_MS);
  const relocked = await measureTopicButtons(pg);
  const movedBack = locked.flatMap((before, index) => ['top', 'height', 'textWidth', 'summaryHeight']
    .filter((side) => Math.abs(before[side] - relocked[index][side]) > STABILITY_TOLERANCE_PX).map((side) => `${before.title} ${side}`));
  check(`lock ${size.name}: removing the citizenship locks them again, in the same places`, (await pg.locator(LOCKED_SELECTOR).count()) === LOCKED_TOPICS.length && movedBack.length === 0, movedBack.join(' | '));
  await context.close();
};

/** Compares measured topic buttons with the layout before the topic lock: same height and wrapping, same badge. */
const topicsDifferFromBaseline = (measured, baseline) => measured.flatMap((button) => {
  const expected = baseline[button.title];
  if (expected === undefined) return [`${button.title}: no baseline`];
  return [
    ...(Math.abs(button.height - expected.height) > STABILITY_TOLERANCE_PX ? [`height ${button.height} vs ${expected.height}`] : []),
    ...(Math.abs(button.textWidth - expected.textWidth) > STABILITY_TOLERANCE_PX ? [`text width ${button.textWidth} vs ${expected.textWidth}`] : []),
    ...(button.titleLines !== expected.titleLines ? [`title lines ${button.titleLines} vs ${expected.titleLines}`] : []),
    ...(button.summaryLines !== expected.summaryLines ? [`summary lines ${button.summaryLines} vs ${expected.summaryLines}`] : []),
    ...(button.badges.join() !== expected.badges.join() ? [`badges ${button.badges.join()} vs ${expected.badges.join()}`] : []),
  ].map((problem) => `${button.title}: ${problem}`);
});

/** Locked or unlocked, every topic button (planned ones too) has exactly the layout, wrapping and badge it had before any lock. */
const checkTopicButtonsMatchBaseline = async (size) => {
  const baseline = TOPIC_BASELINE[size.name];
  for (const [state, facts] of [['locked', {}], ['unlocked', { citizenships: ['UA'] }]]) {
    const { pg, context } = await openCitizenshipCard(size, facts);
    const measured = await measureTopicButtons(pg);
    // One line per state: how the baseline constants were measured.
    console.log(`INFO  topic buttons ${size.name} ${state}: ${JSON.stringify(Object.fromEntries(measured.map(({ title, height, titleLines, summaryLines, badges }) => [title, { height, titleLines, summaryLines, badges }])))}`);
    if (baseline !== undefined) {
      const problems = topicsDifferFromBaseline(measured, baseline);
      check(`lock ${size.name} (${state}): every topic button has the height, title and summary wrapping and badge of the layout before the topic lock`, measured.length > 0 && problems.length === 0, problems.join(' | '));
    }
    await context.close();
  }
};

/** The profile page keeps the plain, hidden "Not set" line: the hint belongs to the topic list only. */
const checkProfileKeepsPlainNotSet = async (size) => {
  const { pg, context } = await openCitizenshipCard(size, {});
  await openProfilePage(pg);
  const line = await pg.locator('.rm-profile .rm-list-chips-empty').evaluate((node) => ({ text: node.textContent, ariaHidden: node.getAttribute('aria-hidden') }));
  const reasonCount = await pg.locator(`.rm-profile ${CITIZENSHIP_REASON_SELECTOR}`).count();
  check(`lock ${size.name}: the profile page keeps the plain "${CITIZENSHIP_EMPTY_TEXT}" line (hidden from assistive tech) and no locked-topic reason`, line.text === CITIZENSHIP_EMPTY_TEXT && line.ariaHidden === 'true' && reasonCount === 0, JSON.stringify(line));
  await context.close();
};

/** Where focus must be after a guard exit: on the citizenship select, or (Load answers) still in the open ⋯ menu. */
const GUARD_FOCUS = Object.freeze({ SELECT: 'select', MENU: 'menu' });

/** Whether the focused element is inside `containerSelector` (the whole document when omitted). */
const isFocusInside = (pg, containerSelector) => pg.evaluate((selector) => document.activeElement?.closest(selector) != null, containerSelector);

/** Whether the focused element is visible and not covered: the topmost element at its centre is it or inside it. */
const isFocusedElementUncovered = (pg) => pg.evaluate(() => {
  const focused = document.activeElement;
  const box = focused.getBoundingClientRect();
  // Focus lost to the page itself covers nothing and shows nothing: the body's centre always hits some descendant.
  if (focused === document.body || focused === document.documentElement) return false;
  if (box.width === 0 || box.height === 0) return false;
  const topmost = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return topmost !== null && focused.contains(topmost);
});

/** Opens TP with Ukraine, then asserts that `leave` takes the visitor to step 1 with focus where `expectedFocus` says, visible. */
const checkGuardPath = async (size, name, leave, expectedFocus = GUARD_FOCUS.SELECT) => {
  const { pg, context } = await openCitizenshipCard(size, LOCK_GUARD_FACTS, TP_TOPIC);
  await leave(pg);
  await pg.waitForTimeout(SETTLE_MS);
  const isFocusPlaced = expectedFocus === GUARD_FOCUS.MENU
    ? (await isAnswersMenuOpen(pg)) && (await isFocusInside(pg, '.rm-answers-menu'))
    : await isFocusOnCitizenshipSelect(pg);
  check(`lock ${size.name} guard (${name}): lands on step 1, no step-2 body left, focus ${expectedFocus === GUARD_FOCUS.MENU ? 'stays in the open menu' : 'on the citizenship select'}`,
    (await isOnStepOne(pg)) && isFocusPlaced, `${await activeFocusKey(pg)}`);
  check(`lock ${size.name} guard (${name}): the focused element is visible and not covered by anything`, await isFocusedElementUncovered(pg), `${await activeFocusKey(pg)}`);
  await context.close();
};

/** Every way a locked topic's step 2 could stay on screen without a citizenship goes to step 1 instead. */
const checkLockGuards = async (size) => {
  await checkGuardPath(size, 'removing the last citizenship on the profile page, then closing it', async (pg) => {
    await openProfilePage(pg);
    await pg.locator('.rm-profile').locator(citizenshipRemoveSelector('UA')).click();
    check(`lock ${size.name} guard: while the profile page is open the visitor stays on it`, await isProfilePageOpen(pg));
    await closeProfilePage(pg);
  });
  await checkGuardPath(size, 'Forget my answers', async (pg) => {
    await openAnswersMenu(pg);
    await pg.getByRole('button', { name: 'Forget my answers…' }).click();
    await pg.getByRole('button', { name: 'Forget', exact: true }).click();
  });
  await checkGuardPath(size, 'Load answers from a file without a citizenship', async (pg) => {
    await openAnswersMenu(pg);
    await pg.getByRole('button', { name: 'Load answers' }).focus();
    await pg.locator('.rm-answers-menu input[type="file"]').setInputFiles(LOCK_LOAD_FILE);
  }, GUARD_FOCUS.MENU);
  // No page-load or address path exists to guard: the app starts with no open topic, nothing stores one and nothing reads
  // the address, so a check for them could not fail (a unit test pins the initial state instead).
};

for (const size of SWEEP_SIZES) {
  await checkLockedTopicsOnStepOne(size);
  await checkLockedTopicDoesNotOpen(size);
  await checkUnlockDoesNotJump(size);
  await checkTopicButtonsMatchBaseline(size);
  await checkProfileKeepsPlainNotSet(size);
  await checkLockGuards(size);
  await checkNoStaleCardOnTopicList(size);
  await checkStepOneCitizenshipPlacement(size);
  await checkStepOneCitizenshipStability(size);
  for (const entry of CITIZENSHIP_TOPICS) await checkStepTwoHasNoCitizenshipLine(size, entry);
  await checkSharedFoldAfterChange(size);
  await checkYearEntryIsCompact(size);
  await checkRowSpacing(size);
  await checkSlimPrompt(size);
  await checkSelectOnTop(size);
  await checkLimitNoteKeepsChipsLine(size);
}
await checkFirstVisitWithCitizenship();

// Citizenship on step 1: the screenshot set of the before/after comparison, same names in both runs.
const CITIZENSHIP_SHOT_SIZES = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'phone', width: PHONE_WIDTH, height: 844, hasTouch: true }];
const CITIZENSHIP_SHOT_TOPICS = [['tp', TP_TOPIC], ['nat', NATURALISATION_TOPIC]];
const CITIZENSHIP_SHOT_FACTS = { none: {}, ukraine: { citizenships: ['UA'] } };

/** Step 1 without and with Ukraine, then each shot topic's answers card. */
const shootCitizenshipSizeSet = async (size) => {
  const dims = `${size.width}x${size.height}`;
  for (const [state, facts] of Object.entries(CITIZENSHIP_SHOT_FACTS)) {
    const { pg, context } = await openRedesignPage(size, 'light', facts);
    await pg.waitForTimeout(SETTLE_MS);
    await pg.screenshot({ path: `${SHOTS}/cit-step1-${state}-${dims}.png` });
    await context.close();
  }
  for (const [name, topic] of CITIZENSHIP_SHOT_TOPICS) {
    const { pg, context } = await openRedesignPage(size, 'light', CITIZENSHIP_SHOT_FACTS.ukraine);
    await pg.getByRole('button', { name: topic }).first().click();
    await showSweepView(pg, size, SWEEP_VIEW.answers);
    await pg.waitForTimeout(SETTLE_MS);
    await pg.screenshot({ path: `${SHOTS}/cit-${name}-${dims}.png` });
    await context.close();
  }
};

/** Desktop only: step 1 after topic -> All topics (the card of the topic must be gone), and the Blue Card card. */
const shootCitizenshipDesktopSet = async (size) => {
  const dims = `${size.width}x${size.height}`;
  const { pg, context } = await openRedesignPage(size, 'light', CITIZENSHIP_SHOT_FACTS.ukraine);
  await pg.getByRole('button', { name: BLUE_CARD_TOPIC }).first().click();
  await pg.waitForTimeout(SETTLE_MS);
  await pg.screenshot({ path: `${SHOTS}/cit-bluecard-${dims}.png` });
  await pg.getByRole('button', { name: BACK_TO_TOPICS_NAME, exact: true }).click();
  await pg.waitForTimeout(SETTLE_MS);
  await pg.screenshot({ path: `${SHOTS}/cit-step1-after-all-topics-${dims}.png` });
  await context.close();
};

/** Three and four citizenships on the narrowest phone: the chip line may wrap; the shot and the log line show what it does to the topic list. */
const shootManyCitizenships = async (size) => {
  const dims = `${size.width}x${size.height}`;
  const { pg, context } = await openRedesignPage(size, 'light', { citizenships: ['UA'] });
  const oneChipTop = await topicListTop(pg);
  await context.close();
  for (const [name, codes] of [['three', ['UA', 'BY', 'RU']], ['four', ['UA', 'BY', 'RU', 'KZ']]]) {
    const many = await openRedesignPage(size, 'light', { citizenships: codes });
    await many.pg.waitForTimeout(SETTLE_MS);
    console.log(`INFO  citizenship ${name} chips at ${dims}: the topic list moves ${((await topicListTop(many.pg)) - oneChipTop).toFixed(1)} px compared with one chip`);
    await many.pg.screenshot({ path: `${SHOTS}/cit-step1-${name}-${dims}.png` });
    await many.context.close();
  }
};

for (const size of CITIZENSHIP_SHOT_SIZES) await shootCitizenshipSizeSet(size);
await shootManyCitizenships(SWEEP_SIZES[3]);
await shootCitizenshipDesktopSet(CITIZENSHIP_SHOT_SIZES[0]);

// Locked topics: the screenshot set of the before/after comparison, same names in both runs.
const LOCK_SHOT_SIZES = [SWEEP_SIZES[0], SWEEP_SIZES[2], SWEEP_SIZES[3]];
const LOCK_CARD_SHOT_SIZES = [SWEEP_SIZES[0], SWEEP_SIZES[2]];
const LOCK_TOPICS_SHOT_SIZES = [SWEEP_SIZES[2], SWEEP_SIZES[3]];

/** Step 1 without and with Ukraine at three sizes, then the TP and Naturalisation cards (with Ukraine) at two. */
const shootLockSet = async () => {
  for (const size of LOCK_SHOT_SIZES) {
    const dims = `${size.width}x${size.height}`;
    for (const [state, facts] of Object.entries(CITIZENSHIP_SHOT_FACTS)) {
      const { pg, context } = await openRedesignPage(size, 'light', facts);
      await pg.waitForTimeout(SETTLE_MS);
      await pg.screenshot({ path: `${SHOTS}/lock-step1-${state}-${dims}.png` });
      await context.close();
    }
  }
  // The topic buttons themselves, scrolled into view (below the fold at phone sizes in the shots above).
  for (const size of LOCK_TOPICS_SHOT_SIZES) {
    const dims = `${size.width}x${size.height}`;
    for (const [state, facts] of Object.entries(CITIZENSHIP_SHOT_FACTS)) {
      const { pg, context } = await openRedesignPage(size, 'light', facts);
      // The topic list's top edge at the card's top, so the first topics (the locked ones) are what the shot shows.
      await pg.locator('.rm-topics').evaluate((list) => list.scrollIntoView({ block: 'start' }));
      await pg.waitForTimeout(SETTLE_MS);
      await pg.screenshot({ path: `${SHOTS}/lock-step1-topics-${state}-${dims}.png` });
      await context.close();
    }
  }
  for (const size of LOCK_CARD_SHOT_SIZES) {
    const dims = `${size.width}x${size.height}`;
    for (const [name, topic] of CITIZENSHIP_SHOT_TOPICS) {
      const { pg, context } = await openRedesignPage(size, 'light', CITIZENSHIP_SHOT_FACTS.ukraine);
      await pg.getByRole('button', { name: topic }).first().click();
      await showSweepView(pg, size, SWEEP_VIEW.answers);
      await pg.waitForTimeout(SETTLE_MS);
      await pg.screenshot({ path: `${SHOTS}/lock-${name}-${dims}.png` });
      await context.close();
    }
  }
};
await shootLockSet();

await runBlueCardProtection();

const factIds = rules.facts.map((f) => f.id);
// The only query a request may carry is the cache buster the real shell publishes in data-version.
const pageVersion = await page.locator('#rights-map').getAttribute('data-version');
const leaks = requests.filter((u) => {
  const { pathname, search } = new URL(u);
  const queryOk = search === '' || search === `?v=${pageVersion}`;
  return !queryOk || factIds.some((id) => pathname.includes(id));
});
check('no request URL contains a fact value or id', leaks.length === 0, leaks.join(' | '));
check('console + CSP errors: none', consoleProblems.length === 0, consoleProblems.join(' | '));
console.log('\nALL REQUEST URLS (unique):');
for (const u of [...new Set(requests)]) console.log('  ' + u);
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
