// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The naturalisation topic may state a claim about a citizenship, or a German rule, only when it
// is verified. The fixture lists the facts (verified flags, outcomes, source ids and primary
// URLs only); every shown claim is read against it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const RULES_PATH = join(TEST_DIR, '..', '..', '..', 'web', 'static', 'public', 'rights_map', 'data', 'rules.v1.json');
const FIXTURE_PATH = join(TEST_DIR, 'fixtures', 'nat-verified.json');
const TOPIC_ID = 'de-naturalisation';
const OUTCOMES_WITHOUT_CLAIM = ['unclear', 'unverified'];
const OUTCOME_KEPT = 'kept';
const OUTCOME_KEPT_WITH_NOTICE = 'kept_with_notice';
const EXPECTED_ORIGIN_COUNTRIES = 8;
const FORBIDDEN_TEXT = [/\.\./, /not read/i, /to verify/i, /search\s+snippet/i];
const MILITARY_TIP_ID = 'nat-tip-military';
/** A duty line that opens with a command reads as an instruction to the reader, not as what the law requires. */
const IMPERATIVE_OPENING = /^(inform|give|notify|tell|report|send|submit)\b/i;
/** Second-person wording turns a rule into a verdict on the reader. */
const READER_ADDRESS = /\byou(r)?\b/i;

const rules = JSON.parse(readFileSync(RULES_PATH, 'utf8'));
const topic = rules.topics.find((entry) => entry.id === TOPIC_ID);
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const verifiedByCountry = new Map(fixture.origin.map((entry) => [entry.country, entry]));

/** Outcome the rules file shows for a verified check result: a kept citizenship with a duty to notify. */
function expectedOutcome(entry) {
  return entry.outcome === OUTCOME_KEPT && entry.has_notify_duty ? OUTCOME_KEPT_WITH_NOTICE : entry.outcome;
}

test('the fixture and the rules file cover the same eight origin citizenships', () => {
  assert.equal(fixture.origin.length, EXPECTED_ORIGIN_COUNTRIES);
  assert.deepEqual(Object.keys(topic.origin_citizenship).sort(), [...verifiedByCountry.keys()].sort());
});

test('every origin entry that shows a claim is verified in the fixture', () => {
  for (const [country, shown] of Object.entries(topic.origin_citizenship)) {
    if (OUTCOMES_WITHOUT_CLAIM.includes(shown.outcome)) continue;
    assert.equal(verifiedByCountry.get(country)?.verified, true, `${country} shows a claim that is not verified`);
  }
});

test('an unverified origin shows no claim', () => {
  for (const entry of fixture.origin.filter((candidate) => !candidate.verified)) {
    const shown = topic.origin_citizenship[entry.country];
    assert.ok(OUTCOMES_WITHOUT_CLAIM.includes(shown.outcome), `${entry.country} shows ${shown.outcome}`);
    assert.deepEqual(shown.sources, [], `${entry.country} cites sources for no claim`);
    assert.equal(shown.notify, undefined, `${entry.country} shows an unverified duty to notify`);
  }
});

test('a verified origin matches the fixture: outcome, duty to notify and sources', () => {
  for (const entry of fixture.origin.filter((candidate) => candidate.verified)) {
    const shown = topic.origin_citizenship[entry.country];
    assert.equal(shown.outcome, expectedOutcome(entry), entry.country);
    assert.equal(shown.notify !== undefined, entry.has_notify_duty, `${entry.country} duty to notify`);
    assert.deepEqual(shown.sources, entry.source_ids, entry.country);
  }
});

test('every source cited for an origin or a German rule is a primary link listed in the fixture', () => {
  const cited = new Set([
    ...Object.values(topic.origin_citizenship).flatMap((entry) => entry.sources),
    ...topic.tips.flatMap((tip) => tip.sources ?? []),
  ]);
  for (const id of cited) {
    if (!(id in fixture.sources)) continue;
    assert.equal(rules.sources[id].url, fixture.sources[id], id);
    assert.equal(rules.sources[id].kind, 'primary', id);
  }
});

/** The text of every legal note, whether it is a plain string or a `{text, sources}` object. */
function legalNoteTexts() {
  return topic.legal_notes.map((note) => (typeof note === 'string' ? note : note.text));
}

test('the German legal notes carry the verified fee, fast-track and ius-soli facts', () => {
  const notes = legalNoteTexts().join('\n');
  const { fee, fast_track_abolition: fastTrack, ius_soli: iusSoli } = fixture.germany;
  assert.ok(fee.verified && fastTrack.verified && iusSoli.verified);
  assert.ok(notes.includes(`€${fee.adult_eur} per adult`));
  assert.ok(notes.includes(`€${fee.minor_eur} per minor child`));
  assert.ok(notes.includes(`${fee.minor_eur} per minor child naturalised together with a parent if the child has no income of its own`));
  assert.ok(notes.includes('§ 38 para. 2 StAG'));
  assert.equal(fastTrack.in_force, '2025-10-30');
  assert.ok(notes.includes('repealed by the Act of 27 Oct 2025, BGBl. 2025 I No. 256 (published 29 Oct 2025, in force 30 Oct 2025)'));
  assert.ok(notes.includes('five years'));
  assert.ok(!/to verify/i.test(notes));
});

test('the military tip is verified, shown to everyone, and cites only verified sources', () => {
  const tip = topic.tips.find((entry) => entry.id === MILITARY_TIP_ID);
  assert.deepEqual(tip.when, {});
  assert.equal(tip.status, 'verified');
  assert.equal(fixture.germany.military_service.verified, true);
  assert.deepEqual(tip.sources, fixture.germany.military_service.source_ids);
  for (const phrase of [
    '1 January 2026', 'men born in 2008 or later', 'must answer it', 'women and others may answer voluntarily',
    'Musterung) is again compulsory', 'including dual citizens', 'suspended while living permanently abroad',
    'remains voluntary unless the Bundestag', '§ 2a WPflG',
  ]) {
    assert.ok(tip.text.includes(phrase), phrase);
  }
  // Screening is compulsory for men born in 2008 or later, so the tip must not call it voluntary for them.
  assert.ok(!/only those willing/i.test(tip.text));
});

test('public text of the topic has no research-note artefacts', () => {
  const texts = [...Object.values(topic.origin_citizenship).map((entry) => entry.text), ...legalNoteTexts(), ...topic.tips.map((tip) => tip.text)];
  for (const text of texts) {
    for (const pattern of FORBIDDEN_TEXT) assert.ok(!pattern.test(text), `${pattern} in: ${text}`);
  }
});

test('the duty to notify is stated once, in the notify line, not repeated in the text', () => {
  for (const [country, shown] of Object.entries(topic.origin_citizenship)) {
    if (shown.notify === undefined) continue;
    assert.ok(!/\bnotify\b|\binform\b|\bnotice\b/i.test(shown.text), `${country} repeats the duty to notify in its text`);
  }
});

test('Georgia gives the restoration window of the 2026 amendment, checked on its day', () => {
  const georgia = topic.origin_citizenship.GE;
  assert.ok(georgia.text.includes('can apply for restoration before 1 January 2029 (Art. 32², as amended by Organic Law No. 1934 of 8 December 2026). Conditions apply, including knowledge of Georgian; people whose disability makes a language check impossible are exempt from it.'));
  assert.ok(georgia.text.endsWith('Georgian citizens for whom no decision on such a loss was taken before 15 August 2018 can apply before 1 January 2029 to keep their citizenship.'));
  assert.ok(georgia.sources.includes('ge-matsne-1934'));
  assert.equal(georgia.last_verified, '2026-12-22');
});

test('Belarus says its law does not list a foreign citizenship as a ground for loss', () => {
  const { text } = topic.origin_citizenship.BY;
  assert.ok(text.startsWith("Belarus's citizenship law does not list acquiring a foreign citizenship as a ground for losing Belarusian citizenship (Art. 19)."));
  assert.ok(text.endsWith('Belarus does not recognise the other citizenship (Art. 11).'));
  assert.ok(!/checked/i.test(text));
});

test('a duty to notify states what the law requires, never a command to the reader', () => {
  for (const [country, shown] of Object.entries(topic.origin_citizenship)) {
    if (shown.notify === undefined) continue;
    assert.ok(!IMPERATIVE_OPENING.test(shown.notify), `${country} notify opens with a command: ${shown.notify}`);
    assert.ok(!READER_ADDRESS.test(shown.notify), `${country} notify addresses the reader: ${shown.notify}`);
    assert.ok(/\blaw requires\b/.test(shown.notify), `${country} notify does not attribute the duty to the law`);
  }
});

test('a badge describes the rule and never addresses the reader', () => {
  for (const [country, shown] of Object.entries(topic.origin_citizenship)) {
    if (shown.badge === undefined) continue;
    assert.ok(!READER_ADDRESS.test(shown.badge), `${country} badge addresses the reader: ${shown.badge}`);
  }
});

test('Azerbaijan claims no criminal penalty for failing to notify', () => {
  const { notify } = topic.origin_citizenship.AZ;
  assert.ok(notify.includes('removed from the law in 2020'));
  assert.ok(!/is liable under the Criminal Code/i.test(notify));
});

test('Armenia shows no general duty to notify', () => {
  const armenia = topic.origin_citizenship.AM;
  assert.equal(armenia.outcome, OUTCOME_KEPT);
  assert.equal(armenia.notify, undefined);
});
