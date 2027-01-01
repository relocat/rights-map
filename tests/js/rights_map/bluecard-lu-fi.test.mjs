// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// Two points of the EU Blue Card topic: Luxembourg does not always require a university degree
// (without one, a job offer leads to "not researched yet", not to "conditions missing"), and Finland's degree route to permanent
// residence starts at a master's degree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate } from '../../../web/static/public/rights_map/engine.js';

const rules = JSON.parse(readFileSync(new URL('../../../web/static/public/rights_map/data/rules.v1.json', import.meta.url), 'utf8'));
const TOPIC_ID = 'eu-blue-card';
const TODAY = '2026-12';
const DEGREES_BELOW_UNIVERSITY = ['none', 'voc'];
const LUXEMBOURG_NO_DEGREE = 'In Luxembourg a degree is not always required: you must show the professional qualifications for the activity '
  + 'in your contract, or that you meet the conditions for the profession. Check with the authority.';
const JOB_OFFER_REQUIRED = 'A binding job offer or employment contract above the salary threshold is required before you can apply.';
const LUXEMBOURG_PAGE = 'https://guichet.public.lu/en/citoyens/immigration/vivre/non-luxembourg/immigration/pays-tiers/hautement-qualifie/'
  + 'salarie-hautement-qualifie.html';
const FINNISH_DEGREE_PAGE = 'https://migri.fi/en/permanent-residence-permit-degree-abroad';
const FINNISH_DEGREE_ROUTE = "a master's, licentiate or doctoral degree completed outside Finland and recognised in Finland plus 2 years "
  + 'of work history';

const luxembourg = (facts) => evaluate(rules, TOPIC_ID, facts, TODAY).statuses.LU;
const fastResidenceTip = rules.topics.find(({ id }) => id === TOPIC_ID).tips.find(({ id }) => id === 'bc-tip-fast-pr');

test('Luxembourg without a university degree but with a job offer is not researched yet, with its own sentence', () => {
  for (const degree of DEGREES_BELOW_UNIVERSITY) {
    const { status, detail } = luxembourg({ degree, bc_job_offer: 'yes' });
    assert.equal(status, 'unknown', degree);
    assert.equal(detail.reason, LUXEMBOURG_NO_DEGREE, degree);
    assert.ok(!detail.caveat.includes(JOB_OFFER_REQUIRED), degree);
  }
});

// An untouched job-offer switch counts as "not yet", so an unanswered offer reads like "no".
test('Luxembourg without a degree and without a job offer is missing conditions, and says a degree is not always required', () => {
  for (const degree of DEGREES_BELOW_UNIVERSITY) {
    for (const offer of [{ bc_job_offer: 'no' }, {}]) {
      const { status, detail } = luxembourg({ degree, ...offer });
      const label = `${degree}/${offer.bc_job_offer ?? 'unanswered'}`;
      assert.equal(status, 'restricted', label);
      assert.equal(detail.reason, luxembourg({ degree: 'uni', bc_job_offer: 'no' }).detail.reason, label);
      assert.ok(detail.reason.startsWith(JOB_OFFER_REQUIRED), label);
      assert.equal(detail.caveat, `${LUXEMBOURG_NO_DEGREE} ${luxembourg({ degree: 'uni', bc_job_offer: 'no' }).detail.caveat}`, label);
    }
  }
});

test('Luxembourg with a university degree answers as before', () => {
  assert.equal(luxembourg({ degree: 'uni', bc_job_offer: 'yes' }).status, 'ok');
  assert.equal(luxembourg({ degree: 'uni', bc_job_offer: 'no' }).status, 'restricted');
});

test('the Luxembourg answers cite the official page that was read', () => {
  assert.equal(rules.sources['lu-guichet-blue-card-en'].url, LUXEMBOURG_PAGE);
});

test('the Finnish degree route to permanent residence starts at a master\'s degree and cites its page', () => {
  assert.ok(fastResidenceTip.text.includes(FINNISH_DEGREE_ROUTE));
  assert.ok(fastResidenceTip.sources.includes('pr-fi-degabr'));
  assert.equal(rules.sources['pr-fi-degabr'].url, FINNISH_DEGREE_PAGE);
});
