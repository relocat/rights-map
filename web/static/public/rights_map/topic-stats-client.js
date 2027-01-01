// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Anonymous topic-open counter. When the operator has switched it on, opening a topic sends
// the topic id and nothing else: no answer, no identifier, no credentials.

const CREDENTIALS_MODE = 'omit';
const METHOD = 'POST';
const CONTENT_TYPE_HEADER = 'Content-Type';
const JSON_CONTENT_TYPE = 'application/json';
/** The one key of the request body. */
export const BODY_KEY_TOPIC_ID = 'topic_id';

const POSITIVE_INTEGER_PATTERN = /^[1-9][0-9]*$/;

/**
 * Reads the request-log retention the page shell carries (a trust boundary: it is shown to the visitor).
 * @param {string|undefined} rawDays the attribute value
 * @returns {number|null} a positive whole number of days, or null when missing or invalid
 */
export function parseRequestLogRetentionDays(rawDays) {
  if (typeof rawDays !== 'string' || !POSITIVE_INTEGER_PATTERN.test(rawDays)) return null;
  const days = Number(rawDays);
  return Number.isSafeInteger(days) ? days : null;
}

/**
 * Decides whether the counter may run on this page view. Fails closed: without a valid retention
 * period the notice cannot be true, so the counter is off (no request and no notice paragraph).
 * @param {{isSwitchOn: boolean, rawRetentionDays: string|undefined}} input switch and raw attribute
 * @returns {{isEnabled: boolean, requestLogRetentionDays: number|null}}
 */
export function resolveTopicCounter({ isSwitchOn, rawRetentionDays }) {
  const requestLogRetentionDays = parseRequestLogRetentionDays(rawRetentionDays);
  return { isEnabled: isSwitchOn === true && requestLogRetentionDays !== null, requestLogRetentionDays };
}

/**
 * Builds the reporter for one page load.
 * @param {{isEnabled: boolean, url: string, fetchFn?: function}} options `fetchFn` is injectable for tests
 * @returns {{report: function(string): void}} `report(topicId)` counts the first open of each topic per
 *   page load and does nothing while the counter is off
 */
export function createTopicOpenReporter({ isEnabled, url, fetchFn = fetch }) {
  const reportedTopicIds = new Set();
  return {
    report(topicId) {
      if (!isEnabled || reportedTopicIds.has(topicId)) return;
      reportedTopicIds.add(topicId);
      // Fire and forget: the counter is an extra, so a failed request is dropped without any text.
      // `keepalive` lets the request finish if the visitor leaves the page right after opening a topic.
      fetchFn(url, {
        method: METHOD,
        credentials: CREDENTIALS_MODE,
        keepalive: true,
        headers: { [CONTENT_TYPE_HEADER]: JSON_CONTENT_TYPE },
        body: JSON.stringify({ [BODY_KEY_TOPIC_ID]: topicId }),
      }).catch(() => {});
    },
  };
}
