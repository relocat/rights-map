// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Unit tests for the topic-open counter client: off by default, once per topic, topic id only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MODULE_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '..', '..', '..', 'web', 'static', 'public', 'rights_map',
);
const { createTopicOpenReporter, parseRequestLogRetentionDays, resolveTopicCounter } = await import(pathToFileURL(join(MODULE_DIR, 'topic-stats-client.js')).href);

const URL_PATH = '/map/topic-open/';
const TOPIC = 'ua-tp';
const OTHER_TOPIC = 'eu-blue-card';

function recordingFetch() {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    return { ok: true };
  };
  return { calls, fetchFn };
}

test('sends nothing while the counter is off', () => {
  const { calls, fetchFn } = recordingFetch();
  createTopicOpenReporter({ isEnabled: false, url: URL_PATH, fetchFn }).report(TOPIC);
  assert.equal(calls.length, 0);
});

test('sends one request per topic per load', () => {
  const { calls, fetchFn } = recordingFetch();
  const reporter = createTopicOpenReporter({ isEnabled: true, url: URL_PATH, fetchFn });
  reporter.report(TOPIC);
  reporter.report(TOPIC);
  reporter.report(OTHER_TOPIC);
  assert.deepEqual(calls.map((call) => JSON.parse(call.init.body).topic_id), [TOPIC, OTHER_TOPIC]);
});

test('the body carries exactly the topic id, without credentials', () => {
  const { calls, fetchFn } = recordingFetch();
  createTopicOpenReporter({ isEnabled: true, url: URL_PATH, fetchFn }).report(TOPIC);
  assert.equal(calls[0].url, URL_PATH);
  assert.deepEqual(Object.keys(JSON.parse(calls[0].init.body)), ['topic_id']);
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.keepalive, true);
});

test('a failed request is swallowed', async () => {
  const reporter = createTopicOpenReporter({
    isEnabled: true, url: URL_PATH, fetchFn: () => Promise.reject(new TypeError('offline')),
  });
  assert.doesNotThrow(() => reporter.report(TOPIC));
  await new Promise((resolve) => setImmediate(resolve));
});

const VALID_DAYS = '30';
const INVALID_RAW_DAYS = [undefined, '', '0', '-3', 'abc', '1.5', ' 30', '30 ', '030', '1e2', '99999999999999999999'];

test('a positive whole number of days is accepted', () => {
  assert.equal(parseRequestLogRetentionDays(VALID_DAYS), 30);
  assert.equal(parseRequestLogRetentionDays('1'), 1);
});

test('a missing or invalid retention is rejected', () => {
  for (const raw of INVALID_RAW_DAYS) assert.equal(parseRequestLogRetentionDays(raw), null, String(raw));
});

test('the counter is off for this page view when the retention is missing or invalid, even with the switch on', () => {
  for (const raw of INVALID_RAW_DAYS) {
    const counter = resolveTopicCounter({ isSwitchOn: true, rawRetentionDays: raw });
    assert.equal(counter.isEnabled, false, String(raw));
    const { calls, fetchFn } = recordingFetch();
    createTopicOpenReporter({ isEnabled: counter.isEnabled, url: URL_PATH, fetchFn }).report(TOPIC);
    assert.equal(calls.length, 0, String(raw));
  }
});

test('the counter runs only with the switch on and a valid retention', () => {
  assert.deepEqual(resolveTopicCounter({ isSwitchOn: true, rawRetentionDays: VALID_DAYS }), { isEnabled: true, requestLogRetentionDays: 30 });
  assert.equal(resolveTopicCounter({ isSwitchOn: false, rawRetentionDays: VALID_DAYS }).isEnabled, false);
});
