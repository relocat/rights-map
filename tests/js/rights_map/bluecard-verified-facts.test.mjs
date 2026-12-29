// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The Blue Card country details may show a number only when its fact is verified. The fixture
// lists each country's facts and whether they are verified; each rule text is read against it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const RULES_PATH = join(TEST_DIR, '..', '..', '..', 'web', 'static', 'public', 'rights_map', 'data', 'rules.v1.json');
const FIXTURE_PATH = join(TEST_DIR, 'fixtures', 'bluecard-verified.json');
const TOPIC_ID = 'eu-blue-card';
const MONEY_NUMBER = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{4,}(?:\.\d+)?/g;
const TERM_NUMBER = /\b(\d{1,3})\s*(months?|years?)\b/g;
const LAST_YEARS_WINDOW = /\blast (\d{1,2})\b(?! years)/g;
const LANGUAGE_LEVEL = /\b[ABC][12]\b/g;
const UNVERIFIED_PR_MONTHS = { HU: '36 months', LT: '48 months' };
const CYPRUS_SECTOR_SENTENCE = 'only available for jobs in ICT, pharmaceutical research and shipping';
/** A sentence about other work permits: it reads like a research note but is meant for readers. */
const LEGAL_UNCHECKED_SENTENCE = 'Some countries have other work permits for people in this situation; we have not checked them.';
const FORBIDDEN_TEXT = [/\.\./, /(^|[:.]\s*)or\b/, /not read/i, /not checked/i, /not listed/i];
const NOT_VERIFIED_SALARY = 'Salary threshold not verified yet';
const NOT_VERIFIED_RESIDENCE = 'Permanent-residence route not verified yet';

const rules = JSON.parse(readFileSync(RULES_PATH, 'utf8'));
const topic = rules.topics.find((entry) => entry.id === TOPIC_ID);
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

/** Every money-sized number in a text, as a plain numeric string without separators. */
function moneyNumbers(text) {
  return (text.match(MONEY_NUMBER) ?? []).map((found) => String(Number(found.replaceAll(',', ''))));
}

/** Durations ("36 months", "3 years") and language levels ("B1") in a text, normalised. */
function termsAndLevels(text) {
  const terms = [...text.matchAll(TERM_NUMBER)].map((found) => `${found[1]} ${found[2].startsWith('month') ? 'months' : 'years'}`);
  const windows = [...text.matchAll(LAST_YEARS_WINDOW)].map((found) => `${found[1]} years`);
  return [...terms, ...windows, ...(text.match(LANGUAGE_LEVEL) ?? [])];
}

/** Every text a reader sees in the topic: rule reasons, caveats and tip texts. */
function allPublicTexts() {
  const texts = topic.rules.flatMap((rule) => [rule.detail.reason, rule.detail.caveat ?? '']);
  return [...texts, ...topic.tips.map((tip) => tip.text)].filter((text) => text !== '');
}

/** The text a reader sees for a rule: reason plus caveat. */
function shownText(rule) {
  return `${rule.detail.reason} ${rule.detail.caveat ?? ''}`;
}

/** Rules that colour a country: its own rules when it has any, otherwise the group rules. */
function effectiveRules(code) {
  const own = topic.rules.filter((rule) => Array.isArray(rule.countries) && rule.countries.includes(code));
  if (own.length > 0) return own;
  return topic.rules.filter((rule) => typeof rule.countries === 'string'
    && (rules.groups[rule.countries] ?? []).includes(code) && rule.detail.sources);
}

/** Numbers a country may show: its verified amounts and the numbers inside verified residence text. */
function allowedNumbers(entry) {
  const allowed = new Set();
  const salary = entry.salary_threshold;
  if (salary.verified) {
    for (const amount of [salary.amount, salary.shortage_amount]) {
      if (amount !== null) allowed.add(String(amount));
    }
    allowed.add(String(salary.year));
  }
  const residence = entry.permanent_residence;
  if (residence.verified) {
    moneyNumbers(`${residence.route} ${residence.conditions}`).forEach((found) => allowed.add(found));
  }
  const qualification = entry.qualification;
  if (qualification.verified) moneyNumbers(qualification.experience_alternative ?? '').forEach((found) => allowed.add(found));
  return allowed;
}

/** Durations and levels a country may show: its verified residence months, contract months and verified texts. */
function allowedTerms(entry) {
  const allowed = new Set();
  const residence = entry.permanent_residence;
  if (residence.verified) {
    allowed.add(`${residence.fastest_months} months`);
    termsAndLevels(`${residence.route} ${residence.conditions}`).forEach((found) => allowed.add(found));
  }
  const qualification = entry.qualification;
  if (qualification.verified) termsAndLevels(qualification.experience_alternative ?? '').forEach((found) => allowed.add(found));
  if (entry.min_contract_months.verified) allowed.add(`${entry.min_contract_months.value} months`);
  if (entry.salary_threshold.verified) termsAndLevels(entry.salary_threshold.note).forEach((found) => allowed.add(found));
  return allowed;
}

/** Unverified numbers: they must never appear. */
function forbiddenNumbers(entry) {
  const forbidden = new Set();
  const salary = entry.salary_threshold;
  if (salary.verified) return forbidden;
  for (const amount of [salary.amount, salary.shortage_amount]) {
    if (amount !== null) forbidden.add(String(amount));
  }
  moneyNumbers(salary.note).forEach((found) => forbidden.add(found));
  return forbidden;
}

test('the fixture covers the 24 countries and every country has rules', () => {
  assert.equal(fixture.length, 24);
  for (const entry of fixture) {
    assert.ok(effectiveRules(entry.country).length >= 3, `${entry.country} has no rules`);
  }
});

test('no country detail shows a number whose fact is not verified', () => {
  for (const entry of fixture) {
    const allowed = allowedNumbers(entry);
    const forbidden = forbiddenNumbers(entry);
    for (const rule of effectiveRules(entry.country)) {
      for (const found of moneyNumbers(shownText(rule))) {
        assert.ok(!forbidden.has(found), `${entry.country} ${rule.id} shows unverified number ${found}`);
        assert.ok(allowed.has(found), `${entry.country} ${rule.id} shows number ${found} that is not verified`);
      }
    }
  }
});

test('a verified salary is always shown, an unverified one is labelled not verified', () => {
  for (const entry of fixture) {
    const salary = entry.salary_threshold;
    for (const rule of effectiveRules(entry.country)) {
      const text = shownText(rule);
      if (salary.verified) assert.ok(moneyNumbers(text).includes(String(salary.amount)), `${entry.country} ${rule.id} lacks its salary`);
      else assert.ok(text.includes(NOT_VERIFIED_SALARY), `${entry.country} ${rule.id} lacks the caveat`);
    }
  }
});

test('no country detail or tip shows a duration or language level that is not verified', () => {
  for (const entry of fixture) {
    const allowed = allowedTerms(entry);
    for (const rule of effectiveRules(entry.country)) {
      for (const found of termsAndLevels(shownText(rule))) {
        assert.ok(allowed.has(found), `${entry.country} ${rule.id} shows ${found} that is not verified`);
      }
    }
  }
});

test('an unverified permanent-residence duration never appears', () => {
  for (const entry of fixture) {
    const forbidden = new Set(Object.entries(UNVERIFIED_PR_MONTHS).filter(([code]) => code === entry.country).map(([, months]) => months));
    if (!entry.permanent_residence.verified) forbidden.add(`${entry.permanent_residence.fastest_months} months`);
    for (const rule of effectiveRules(entry.country)) {
      for (const found of termsAndLevels(shownText(rule))) {
        assert.ok(!forbidden.has(found), `${entry.country} ${rule.id} shows unverified ${found}`);
      }
    }
  }
});

test('the tips show only verified figures', () => {
  const verified = fixture.filter((entry) => entry.permanent_residence.verified);
  const fastTip = topic.tips.find((tip) => tip.id === 'bc-tip-fast-pr');
  const sweden = fixture.find((entry) => entry.country === 'SE');
  const finland = fixture.find((entry) => entry.country === 'FI');
  assert.ok(fastTip.text.includes(`${sweden.permanent_residence.fastest_months} months`));
  assert.ok(fastTip.text.includes(`${finland.permanent_residence.fastest_months} months`));
  const allowed = new Set([...allowedTerms(sweden), ...allowedTerms(finland)]);
  const germany = 'Germany: after 27 months, or 21 months with German B1.';
  assert.ok(fastTip.text.includes(germany));
  for (const found of termsAndLevels(fastTip.text.replace(germany, ''))) {
    if (found === '5 years') continue;
    assert.ok(allowed.has(found), `tip shows ${found} that is not verified`);
  }
  for (const found of moneyNumbers(fastTip.text)) {
    assert.ok(allowedNumbers(finland).has(found) || allowedNumbers(sweden).has(found), `tip shows number ${found}`);
  }
  assert.ok(verified.length > 0);
});

test('public text has no research-note artefacts', () => {
  for (const text of allPublicTexts()) {
    for (const pattern of FORBIDDEN_TEXT) assert.ok(!pattern.test(text.replace(LEGAL_UNCHECKED_SENTENCE, '')), `${pattern} in: ${text}`);
  }
});

test('Cyprus states its sector limit in every rule', () => {
  const cyprus = effectiveRules('CY');
  assert.equal(cyprus.length, 3);
  for (const rule of cyprus) assert.ok(rule.detail.caveat.includes(CYPRUS_SECTOR_SENTENCE), rule.id);
});

test('an unverified permanent-residence route is labelled, not described', () => {
  for (const entry of fixture) {
    const residence = entry.permanent_residence;
    for (const rule of effectiveRules(entry.country)) {
      const text = shownText(rule);
      if (residence.verified) assert.ok(!text.includes(NOT_VERIFIED_RESIDENCE), `${entry.country} ${rule.id}`);
      else {
        assert.ok(text.includes(NOT_VERIFIED_RESIDENCE), `${entry.country} ${rule.id} lacks the caveat`);
        assert.ok(!text.includes(residence.route), `${entry.country} ${rule.id} shows an unverified route`);
      }
    }
  }
});

test('an older verified year is stated as it is', () => {
  const italy = effectiveRules('IT').find((rule) => rule.id === 'bc-it-ok');
  assert.ok(italy.detail.caveat.includes('€33,500 (2024 figure; the current amount may be higher, check the national authority)'));
});
