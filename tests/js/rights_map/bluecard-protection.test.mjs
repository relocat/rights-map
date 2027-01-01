// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The EU Blue Card topic and temporary protection (legal requirement: Directive (EU) 2021/1883,
// art. 3(2)(a) and (b)): the page never asks about protection, so every green answer states the condition first, and every
// answer of the topic is accompanied by the three warning sentences.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate, STATUS } from '../../../web/static/public/rights_map/engine.js';

const rules = JSON.parse(readFileSync(new URL('../../../web/static/public/rights_map/data/rules.v1.json', import.meta.url), 'utf8'));
const TOPIC_ID = 'eu-blue-card';
const TODAY = '2026-12';
const GREEN_CONDITION = 'Qualifies, if you do not have temporary or national protection and are not waiting for a decision on a '
  + 'protection application. ';
const PROTECTION_WARNING = 'If you have temporary protection or a protection status under a country\'s own law, or are waiting for a '
  + 'decision on an asylum or other protection application, you cannot get an EU Blue Card while that lasts. Some countries have other work permits for people in this situation; we have not '
  + 'checked them. Get legal advice before you give up protection or withdraw an application.';
const DIRECTIVE_BASIS = 'Art. 3(2)(a) and (b) Directive (EU) 2021/1883';
const DIRECTIVE_SOURCE_ID = 'eurlex-2021-1883';
/** Words for the statuses the directive still covers: naming them as excluded would turn away people who may apply. */
const INTERNATIONAL_PROTECTION = /international protection|refugee|subsidiary protection/i;
/** Answer sets that together reach every answer the topic's two required facts can give. */
const ANSWER_SETS = [{}, ...['uni', 'voc', 'none'].flatMap((degree) => ['yes', 'no'].map((offer) => ({ degree, bc_job_offer: offer })))];

const topic = rules.topics.find(({ id }) => id === TOPIC_ID);
const greenRules = topic.rules.filter(({ status }) => status === STATUS.OK);

test('every green rule states the protection condition first and cites the directive article', () => {
  assert.ok(greenRules.length > 0);
  for (const { id, detail } of greenRules) {
    assert.ok(detail.reason.startsWith(GREEN_CONDITION), `${id} does not start with the condition`);
    assert.ok(detail.basis?.includes(DIRECTIVE_BASIS), `${id} lacks the basis`);
    assert.ok(detail.sources.includes(DIRECTIVE_SOURCE_ID), `${id} lacks the source`);
  }
});

test('no sentence of a green reason promises a card without pointing back to the condition', () => {
  for (const { id, detail } of greenRules) {
    for (const sentence of detail.reason.slice(GREEN_CONDITION.length).split('. ')) {
      if (/\bqualifies\b/i.test(sentence)) assert.ok(sentence.startsWith('In that case, '), `${id}: ${sentence}`);
    }
  }
});

test('every answer of the topic comes with the protection warning, whatever its status', () => {
  for (const facts of ANSWER_SETS) {
    const { tips } = evaluate(rules, TOPIC_ID, facts, TODAY);
    const warning = tips.find(({ text }) => text === PROTECTION_WARNING);
    assert.ok(warning, `no warning for ${JSON.stringify(facts)}`);
    assert.deepEqual(warning.sources, [DIRECTIVE_SOURCE_ID]);
    assert.equal(tips[0], warning, `the warning is not the first tip for ${JSON.stringify(facts)}`);
  }
});

test('no text of the topic names holders of international protection as excluded', () => {
  const texts = [
    ...topic.rules.flatMap(({ detail }) => [detail.reason, detail.caveat ?? '']),
    ...topic.tips.filter(({ id }) => id === 'bc-tip-protection').map(({ text }) => text),
  ];
  for (const text of texts) {
    // Bulgaria's residence route counts time as a beneficiary of international protection; it excludes nobody.
    const exclusion = text.split('. ').find((sentence) => INTERNATIONAL_PROTECTION.test(sentence) && /cannot|not eligible|excluded/i.test(sentence));
    assert.equal(exclusion, undefined);
  }
});
