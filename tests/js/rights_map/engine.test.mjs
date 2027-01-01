// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  evaluate, monthIndex, scopeFactSet, findTopic, supportedTopics, missingRequiredFacts, MAX_WARNINGS, defaultFactsFor,
  isAuthorityTopic, authorityIndex, formatMonthIndex, totalMonths, evaluateAuthority,
  COMMUNITY_MIN_REPORTS, implicitValue,
} from '../../../web/static/public/rights_map/engine.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const RULES = JSON.parse(readFileSync(join(HERE, '..', '..', '..', 'web', 'static', 'public', 'rights_map', 'data', 'rules.v1.json'), 'utf8'));
const CONFORMANCE_DIR = join(HERE, 'conformance');

function countStatuses(statuses) {
  const counts = {};
  for (const { status } of Object.values(statuses)) counts[status] = (counts[status] ?? 0) + 1;
  return counts;
}

/** Compare an authority-topic evaluation with the case's `expect` block. */
function assertAuthorityCase(suite, testCase) {
  const topic = findTopic(RULES, suite.topic);
  const result = evaluate(RULES, suite.topic, testCase.facts, testCase.today);
  const authority = suite.authorities?.[testCase.authority];
  const detail = evaluateAuthority(RULES, topic, authority, { factSet: testCase.facts, today: testCase.today });
  const { expect } = testCase;
  assert.deepEqual(result.statuses, {});
  if (expect.milestones) assert.deepEqual(detail.milestones, expect.milestones);
  if (expect.checkIds) assert.deepEqual(detail.checks.map((c) => c.id), expect.checkIds);
  if (expect.missing) assert.deepEqual(result.missing, expect.missing);
  for (const [id, state] of Object.entries(expect.requirements ?? {})) {
    assert.equal(result.requirements.find((r) => r.id === id)?.state, state, id);
  }
  for (const [id, note] of Object.entries(expect.requirementNotes ?? {})) {
    assert.equal(result.requirements.find((r) => r.id === id)?.note, note, id);
  }
}

for (const file of readdirSync(CONFORMANCE_DIR)) {
  const suite = JSON.parse(readFileSync(join(CONFORMANCE_DIR, file), 'utf8'));
  for (const testCase of suite.cases) {
    test(`${suite.topic}: ${testCase.name}`, () => {
      if (isAuthorityTopic(findTopic(RULES, suite.topic))) return assertAuthorityCase(suite, testCase);
      const result = evaluate(RULES, suite.topic, testCase.facts, testCase.today);
      const { expect } = testCase;
      if (expect.statusCounts) assert.deepEqual(countStatuses(result.statuses), expect.statusCounts);
      for (const [iso2, status] of Object.entries(expect.statuses ?? {})) assert.equal(result.statuses[iso2]?.status, status, iso2);
      for (const [iso2, ruleId] of Object.entries(expect.ruleIds ?? {})) assert.equal(result.statuses[iso2]?.ruleId, ruleId, iso2);
      if (expect.levers) assert.deepEqual(result.levers, expect.levers);
      if (expect.missing) assert.deepEqual(result.missing, expect.missing);
      if (expect.checks) assert.deepEqual(result.checks.map((c) => c.id), expect.checks);
      for (const tipId of expect.tipsInclude ?? []) assert.ok(result.tips.some((t) => t.id === tipId), tipId);
      for (const tipId of expect.tipsExclude ?? []) assert.ok(!result.tips.some((t) => t.id === tipId), tipId);
    });
  }
}

test('monthIndex orders months and years', () => {
  assert.equal(monthIndex('2026-10'), 2026 * 12 + 9);
  assert.equal(monthIndex('2026'), 2026 * 12);
  assert.ok(Number.isNaN(monthIndex('soon')));
});

test('a topic never evaluates a fact outside its uses (the citizenship answer is dropped; only implicit start values are added)', () => {
  const scoped = scopeFactSet(RULES, findTopic(RULES, 'eu-blue-card'), { citizenships: ['UA'], degree: 'uni' });
  // passport is start_unanswered, so it gets no implicit value.
  assert.deepEqual(scoped, { degree: 'uni', apostille: 'no', german: 'none', bc_job_offer: 'no' });
});

test('passport expired drops passport_until', () => {
  const scoped = scopeFactSet(RULES, findTopic(RULES, 'ua-tp'), { passport: 'expired', passport_until: '2030-01' });
  assert.equal(scoped.passport_until, undefined);
});

test('companion fact is in scope when its parent is in uses', () => {
  const scoped = scopeFactSet(RULES, findTopic(RULES, 'ua-tp'), { passport: 'valid', passport_until: '2030-01' });
  assert.equal(scoped.passport_until, '2030-01');
});

test('undefined facts never match, so no colours until required facts are answered', () => {
  const result = evaluate(RULES, 'ua-tp', {}, '2026-10');
  assert.deepEqual(result.statuses, {});
  // ua_military_obligation is start_unanswered, so it stays missing until touched.
  assert.deepEqual(missingRequiredFacts(RULES, findTopic(RULES, 'ua-tp'), {}), ['citizenships', 'ua_military_obligation']);
});

// The citizenship is a profile fact: asked once on the topic list, never defaulted by a topic.
const TP_DEFAULTS = { ua_military_obligation: 'yes', ua_holds_tp: 'no' };
const TP_CITIZENSHIP = { citizenships: ['UA'] };

test('defaultFactsFor fills every unanswered default, and the topic then evaluates coloured once the citizenship is given', () => {
  const defaults = defaultFactsFor(RULES, 'ua-tp', {});
  assert.deepEqual(defaults, TP_DEFAULTS);
  assert.deepEqual(evaluate(RULES, 'ua-tp', defaults, '2026-10').missing, ['citizenships']);
  assert.deepEqual(evaluate(RULES, 'ua-tp', { ...defaults, ...TP_CITIZENSHIP }, '2026-10').missing, []);
});

test('defaultFactsFor keeps the visitor answer and returns only the rest', () => {
  assert.deepEqual(defaultFactsFor(RULES, 'ua-tp', { ua_military_obligation: 'no' }), { ua_holds_tp: 'no' });
  assert.deepEqual(defaultFactsFor(RULES, 'ua-tp', TP_DEFAULTS), {});
});

const ASKED_ON_TOPIC_LIST = ['citizenships'];

test('defaultFactsFor never returns a fact asked on the topic list, even one a default names', () => {
  const rules = structuredClone(RULES);
  findTopic(rules, 'ua-tp').defaults = { ...TP_CITIZENSHIP, ...TP_DEFAULTS };
  assert.deepEqual(defaultFactsFor(rules, 'ua-tp', {}, ASKED_ON_TOPIC_LIST), TP_DEFAULTS);
  assert.deepEqual(defaultFactsFor(rules, 'ua-tp', {}), { ...TP_CITIZENSHIP, ...TP_DEFAULTS }, 'without the list, the default applies as before');
});

test('defaultFactsFor still applies a default for another profile fact (Blue Card degree) when citizenships are excluded', () => {
  assert.deepEqual(defaultFactsFor(RULES, 'eu-blue-card', {}, ASKED_ON_TOPIC_LIST), { degree: 'uni', bc_job_offer: 'no' });
});

test('defaultFactsFor never judges a child fact on a default that is not written (no such child exists in the shipped rules)', () => {
  const rules = structuredClone(RULES);
  rules.facts.push({ id: 'tp_child', scope: 'topic', type: 'enum', label: 'Child', options: [['a', 'A']], parent: { fact: 'citizenships', equals: 'UA' } });
  const topic = findTopic(rules, 'ua-tp');
  topic.uses.push({ fact: 'tp_child', role: 'about' });
  topic.defaults = { citizenships: 'UA', tp_child: 'a' };
  assert.deepEqual(defaultFactsFor(rules, 'ua-tp', {}, ASKED_ON_TOPIC_LIST), {}, 'the parent default is dropped first, so the child is out of scope');
  assert.deepEqual(defaultFactsFor(rules, 'ua-tp', {}), { citizenships: 'UA', tp_child: 'a' });
});

test('defaultFactsFor ignores facts the topic does not use and topics without defaults', () => {
  const rules = structuredClone(RULES);
  findTopic(rules, 'eu-blue-card').defaults.citizenships = ['UA'];
  assert.deepEqual(defaultFactsFor(rules, 'eu-blue-card', {}), { degree: 'uni', bc_job_offer: 'no' });
  assert.deepEqual(defaultFactsFor(RULES, 'de-naturalisation', {}), {});
});

test('defaultFactsFor never applies a child fact whose parent condition fails', () => {
  const rules = structuredClone(RULES);
  const topic = findTopic(rules, 'ua-tp');
  topic.defaults.ua_holds_tp = 'yes';
  rules.facts.find((fact) => fact.id === 'ua_holds_tp').parent = { fact: 'ua_military_obligation', equals: 'no' };
  assert.equal(Object.hasOwn(defaultFactsFor(rules, 'ua-tp', {}), 'ua_holds_tp'), false);
  assert.equal(defaultFactsFor(rules, 'ua-tp', { ua_military_obligation: 'no' }).ua_holds_tp, 'yes');
});

test('supportedTopics lists every topic, including the authority topic', () => {
  assert.deepEqual(supportedTopics(RULES).map((t) => t.id), ['ua-tp', 'eu-blue-card', 'de-naturalisation']);
  assert.deepEqual(supportedTopics(RULES).filter(isAuthorityTopic).map((t) => t.id), ['de-naturalisation']);
});

test('authorityIndex maps each covered AGS and rejects a duplicate', () => {
  const index = authorityIndex([{ id: 'a', covers: ['14713', '14729'] }, { id: 'b', covers: ['11000'] }]);
  assert.deepEqual(Object.keys(index).sort(), ['11000', '14713', '14729']);
  assert.equal(index['14729'].id, 'a');
  assert.throws(() => authorityIndex([{ id: 'a', covers: ['11000'] }, { id: 'b', covers: ['11000'] }]), RangeError);
});

test('formatMonthIndex inverts monthIndex', () => {
  assert.equal(formatMonthIndex(monthIndex('2030-02')), '2030-02');
  assert.equal(formatMonthIndex(monthIndex('2027-12')), '2027-12');
});

test('totalMonths: upper bound, lo when open-ended, undefined without data', () => {
  assert.equal(totalMonths({ times: { total: { lo: 37, partial: true } } }), 37);
  assert.equal(totalMonths({ times: { total: { lo: 7, hi: 9 } } }), 9);
  assert.equal(totalMonths({ times: { total: { src: 'none' } } }), undefined);
  assert.equal(totalMonths({ times: { total: { src: 'official' } } }), undefined);
  assert.equal(totalMonths(undefined), undefined);
});

test('evaluate on an authority topic returns requirements and milestones but no statuses', () => {
  const result = evaluate(RULES, 'de-naturalisation', { de_residence_since: '2022' }, '2026-10');
  assert.deepEqual([result.statuses, result.levers, result.checks], [{}, {}, []]);
  assert.equal(result.milestones.apply, '2027-01');
  assert.equal(result.milestones.decision, undefined);
  assert.equal(result.requirements.length, findTopic(RULES, 'de-naturalisation').requirements.length);
});

const NATURALISATION = findTopic(RULES, 'de-naturalisation');
const BERLIN = { covers: ['11000'], times: { total: { lo: 7, hi: 9, src: 'estimate' } } };
const ESTIMATE_FACTS = { de_residence_since: '2022' };

test('a fact outside uses never reaches a requirement', () => {
  const facts = { de_residence_since: '2015', degree: 'uni', citizenships: ['UA'] };
  const { requirements } = evaluate(RULES, 'de-naturalisation', facts, '2026-10');
  assert.deepEqual(requirements.map((r) => r.state), evaluate(RULES, 'de-naturalisation', { de_residence_since: '2015' }, '2026-10')
    .requirements.map((r) => r.state));
  const probe = structuredClone(RULES);
  findTopic(probe, 'de-naturalisation').requirements[1].met = { degree: ['uni'] };
  assert.equal(evaluate(probe, 'de-naturalisation', { de_residence_since: '2015', degree: 'uni' }, '2026-10').requirements[1].state, 'unanswered');
});

test('a milestone:decision check never matches without an authority', () => {
  const detail = evaluateAuthority(RULES, NATURALISATION, undefined, {
    factSet: { de_residence_since: '2022', passport: 'valid', passport_until: '2026-12' }, today: '2026-10',
  });
  assert.ok(!detail.checks.some((check) => check.id === 'nat-passport-before-decision'));
  assert.equal(detail.estimate.window, null);
  assert.equal(detail.estimate.isConfirmed, false);
});

test('estimate: window spans apply+lo to apply+hi and confirmation comes from the context helper', () => {
  const context = { factSet: ESTIMATE_FACTS, today: '2026-10', isConfirmed: (value, todayIndex) => value.hi === 9 && todayIndex === monthIndex('2026-10') };
  const { estimate } = evaluateAuthority(RULES, NATURALISATION, BERLIN, context);
  assert.deepEqual(estimate, {
    earliestApply: '2027-01', canApplyNow: false, window: { from: '2027-08', to: '2027-10', isOpenEnded: false }, isConfirmed: true,
  });
  assert.equal(evaluateAuthority(RULES, NATURALISATION, BERLIN, { ...context, isConfirmed: undefined }).estimate.isConfirmed, false);
});

test('estimate ignores a community total from fewer than five reports (privacy)', () => {
  const total = { lo: 10, hi: 12, src: 'community' };
  const authorityWith = (n) => ({ covers: ['14729'], times: { total: n === undefined ? total : { ...total, n } } });
  const context = { factSet: ESTIMATE_FACTS, today: '2026-10' };
  for (const n of [undefined, 1, COMMUNITY_MIN_REPORTS - 1]) {
    assert.equal(totalMonths(authorityWith(n)), undefined, `n=${n}`);
    assert.equal(evaluateAuthority(RULES, NATURALISATION, authorityWith(n), context).estimate.window, null, `n=${n}`);
  }
  assert.equal(totalMonths(authorityWith(COMMUNITY_MIN_REPORTS)), 12);
});

test('estimate: canApplyNow once five years are complete, and an open-ended total is flagged', () => {
  const open = { covers: ['14713'], times: { total: { lo: 37, partial: true, src: 'official' } } };
  const { estimate } = evaluateAuthority(RULES, NATURALISATION, open, { factSet: { de_residence_since: '2015' }, today: '2026-10' });
  assert.equal(estimate.canApplyNow, true);
  assert.deepEqual(estimate.window, { from: '2029-11', to: '2029-11', isOpenEnded: true });
});

test('at most MAX_WARNINGS checks are returned', () => {
  const rules = structuredClone(RULES);
  const topic = findTopic(rules, 'ua-tp');
  topic.checks = [0, 1, 2, 3].map((n) => ({ id: `always-${n}`, when: {}, severity: 'warning', text: 'x' }));
  const result = evaluate(rules, 'ua-tp', { citizenships: ['UA'], ua_military_obligation: 'no', ua_holds_tp: 'no' }, '2026-10');
  assert.equal(result.checks.length, MAX_WARNINGS);
});

test('evaluate is pure: the input fact set is not mutated', () => {
  const facts = Object.freeze({ citizenships: ['UA'], ua_military_obligation: 'yes', ua_exit_proof: 'no', ua_holds_tp: 'no' });
  assert.doesNotThrow(() => evaluate(RULES, 'ua-tp', facts, '2026-10'));
});

const BASE_UA_FACTS = { citizenships: ['UA'], ua_military_obligation: 'no', ua_holds_tp: 'no', passport: 'valid' };

/** Evaluate ua-tp on a clone whose only check has `when`; returns the matched check ids. */
function matchedChecks(when, facts, today = '2026-10') {
  const rules = structuredClone(RULES);
  findTopic(rules, 'ua-tp').checks = [{ id: 'probe', when, severity: 'warning', text: 'x' }];
  return evaluate(rules, 'ua-tp', { ...BASE_UA_FACTS, ...facts }, today).checks.map((c) => c.id);
}

test('an inherited operator name such as "constructor" never matches', () => {
  assert.deepEqual(matchedChecks({ passport_until: { constructor: '2027-01' } }, { passport_until: '2026-12' }), []);
});

test('relative operands: today-Nm and today+Ny', () => {
  assert.deepEqual(matchedChecks({ passport_until: { gt: 'today-6m' } }, { passport_until: '2026-05' }), ['probe']);
  assert.deepEqual(matchedChecks({ passport_until: { gt: 'today-6m' } }, { passport_until: '2026-04' }), []);
  assert.deepEqual(matchedChecks({ passport_until: { gte: 'today+2y' } }, { passport_until: '2028-10' }), ['probe']);
  assert.deepEqual(matchedChecks({ passport_until: { gte: 'today+2y' } }, { passport_until: '2028-09' }), []);
});

test('an unparseable fact value never matches a comparison', () => {
  assert.deepEqual(matchedChecks({ passport_until: { lt: '2030-01' } }, { passport_until: 'soon' }), []);
});

test('an enum value outside the options never matches an ordered comparison', () => {
  const rules = structuredClone(RULES);
  findTopic(rules, 'eu-blue-card').checks = [{ id: 'probe', when: { german: { lt: 'B1' } }, severity: 'warning', text: 'x' }];
  const facts = { degree: 'uni', bc_job_offer: 'yes', german: 'C2' };
  assert.deepEqual(evaluate(rules, 'eu-blue-card', facts, '2026-10').checks, []);
});

test('a missing milestone never matches', () => {
  assert.deepEqual(matchedChecks({ passport_until: { lt: 'milestone:unknown' } }, { passport_until: '2026-12' }), []);
});

test('every status entry has a null detail rather than undefined when the rule has none', () => {
  const rules = structuredClone(RULES);
  for (const rule of findTopic(rules, 'ua-tp').rules) delete rule.detail;
  const { statuses } = evaluate(rules, 'ua-tp', { ...BASE_UA_FACTS }, '2026-10');
  assert.ok(Object.values(statuses).every((entry) => entry.detail === null));
});

const fact = (id) => RULES.facts.find((candidate) => candidate.id === id);

test('implicitValue: bool is its no code, two-option enum is the other code than switch_on, ordered enum is the first option', () => {
  assert.equal(implicitValue(fact('ua_holds_tp')), 'no');
  // The two-option enum branch, shown on the passport definition without its start_unanswered flag.
  assert.equal(implicitValue({ ...fact('passport'), start_unanswered: undefined }), 'expired');
  assert.equal(implicitValue(fact('apostille')), 'no');
  assert.equal(implicitValue(fact('degree')), 'none');
  assert.equal(implicitValue(fact('german')), 'none');
});

test('implicitValue: facts without a start value give undefined', () => {
  assert.equal(implicitValue(fact('citizenships')), undefined);
});

test('implicitValue: facts marked start_unanswered get no start value (passport, military obligation)', () => {
  assert.equal(implicitValue(fact('passport')), undefined);
  assert.equal(implicitValue(fact('ua_military_obligation')), undefined);
});

test('implicit values fill scoping, so an untouched switch evaluates as off', () => {
  const scoped = scopeFactSet(RULES, findTopic(RULES, 'ua-tp'), { citizenships: ['UA'] });
  assert.equal(scoped.ua_holds_tp, 'no');
});

test('a stored answer beats the implicit value', () => {
  const scoped = scopeFactSet(RULES, findTopic(RULES, 'ua-tp'), { citizenships: ['UA'], ua_holds_tp: 'yes' });
  assert.equal(scoped.ua_holds_tp, 'yes');
});

test('implicit values never leave scoping: the input fact set is not mutated', () => {
  const input = { citizenships: ['UA'] };
  scopeFactSet(RULES, findTopic(RULES, 'ua-tp'), input);
  assert.deepEqual(input, { citizenships: ['UA'] });
});

test('missing lists only facts without an implicit value', () => {
  assert.deepEqual(evaluate(RULES, 'ua-tp', {}, '2026-10').missing.includes('ua_holds_tp'), false);
});

test('ua-tp: without Ukrainian citizenship no country says yes, and the text says who is covered', () => {
  const facts = { citizenships: ['BY'], ua_military_obligation: 'no', ua_holds_tp: 'yes' };
  const { statuses } = evaluate(RULES, 'ua-tp', facts, '2026-12');
  assert.deepEqual([...new Set(Object.values(statuses).map((result) => result.status))], ['unknown']);
  assert.match(statuses.DE.detail.reason, /including stateless people, who had to leave Ukraine from 24 February 2022/);
  assert.match(statuses.DE.detail.caveat, /international or similar national protection in Ukraine before 24 February 2022/);
  assert.match(statuses.DK.detail.reason, /^Denmark is not bound by the EU decision/);
  assert.match(statuses.CH.detail.reason, /National rules are not researched yet\.$/);
});

test('ua-tp: an EU citizen reads that the protection is not for EU citizens', () => {
  const facts = { citizenships: ['PL'], ua_military_obligation: 'no', ua_holds_tp: 'no' };
  const { statuses } = evaluate(RULES, 'ua-tp', facts, '2026-12');
  assert.match(statuses.DE.detail.reason, /^EU temporary protection is not for EU citizens\./);
  assert.equal(statuses.DE.status, 'na');
});

test('ua-tp: with no citizenship chosen nothing is claimed about any country', () => {
  const result = evaluate(RULES, 'ua-tp', {}, '2026-12');
  assert.deepEqual(result.statuses, {});
  assert.ok(result.missing.includes('citizenships'));
});


test('ua-tp: the other answers never turn a non-Ukrainian visitor into a yes or a restriction', () => {
  const statusAnswers = ['yes', 'no'];
  for (const [citizenship, expected] of [['BY', 'unknown'], ['KZ', 'unknown'], ['PL', 'na']]) {
    for (const holds of statusAnswers) {
      for (const obligation of statusAnswers) {
        for (const exitProof of statusAnswers) {
          const facts = { citizenships: [citizenship], ua_holds_tp: holds, ua_military_obligation: obligation, ua_exit_proof: exitProof };
          const { statuses } = evaluate(RULES, 'ua-tp', facts, '2026-12');
          assert.deepEqual([statuses.DE.status, statuses.HU.status, statuses.DK.status, statuses.CH.status], [expected, expected, 'unknown', 'unknown'], `${citizenship} ${holds} ${obligation} ${exitProof}`);
        }
      }
    }
  }
});

const UA_RESIDENCE_SENTENCE = 'This is for Ukrainians who lived in Ukraine before 24 February 2022 and had to leave on or after that day because of the Russian invasion. A country may also cover others: ask its authority.';

test('ua-tp: every "available" answer for new Ukrainian applicants names the residence condition (Decision 2022/382 art. 2(1)(a))', () => {
  const { rules } = RULES.topics.find((topic) => topic.id === 'ua-tp');
  for (const id of ['ua-not-affected', 'ua-exit-proof', 'ua-hu-discretion']) {
    const { detail } = rules.find((rule) => rule.id === id);
    assert.ok(detail.caveat.includes(UA_RESIDENCE_SENTENCE), id);
    assert.ok(detail.sources.includes('eurlex-2022-382'), id);
    assert.equal(detail.last_verified, '2026-12-23', id);
  }
});

const COLUMNS = ['DE', 'HU', 'DK', 'CH', 'UA'];
const statusLine = (facts) => {
  const { statuses } = evaluate(RULES, 'ua-tp', facts, '2026-12');
  return COLUMNS.map((code) => statuses[code]?.status).join(' ');
};
// [holds, obligation, exit proof (null: unanswered)] => statuses of DE, HU, DK, CH, UA for a Ukrainian citizen.
const UA_TABLE = [
  ['yes', 'yes', 'yes', 'ok ok unknown unknown origin'],
  ['yes', 'yes', 'no', 'unknown ok unknown unknown origin'],
  ['yes', 'yes', null, 'unknown ok unknown unknown origin'],
  ['yes', 'no', 'yes', 'ok ok unknown unknown origin'],
  ['yes', 'no', 'no', 'ok ok unknown unknown origin'],
  ['yes', 'no', null, 'ok ok unknown unknown origin'],
  ['no', 'yes', 'yes', 'ok ok unknown unknown origin'],
  ['no', 'yes', 'no', 'restricted ok restricted unknown origin'],
  ['no', 'yes', null, 'restricted ok restricted unknown origin'],
  ['no', 'no', 'yes', 'ok ok unknown unknown origin'],
  ['no', 'no', 'no', 'ok ok unknown unknown origin'],
  ['no', 'no', null, 'ok ok unknown unknown origin'],
];
const uaFacts = (citizenships, holds, obligation, exitProof) => ({
  citizenships, ua_holds_tp: holds, ua_military_obligation: obligation, ...(exitProof === null ? {} : { ua_exit_proof: exitProof }),
});

test('ua-tp: Ukrainian citizenship, alone or beside a non-EU one', () => {
  for (const citizenships of [['UA'], ['UA', 'KZ'], ['UA', 'BY'], ['UA', 'GB']]) {
    for (const [holds, obligation, exitProof, expected] of UA_TABLE) {
      assert.equal(statusLine(uaFacts(citizenships, holds, obligation, exitProof)), expected, `${citizenships} ${holds} ${obligation} ${exitProof}`);
    }
  }
});

test('ua-tp: Ukrainian and EU citizenship reads "not applicable" in EU countries; Denmark stays neutral and outside the EU as before', () => {
  for (const eu of ['PL', 'DE', 'RO']) {
    for (const citizenships of [['UA', eu], [eu, 'UA']]) {
      for (const [holds, obligation, exitProof, uaOnly] of UA_TABLE) {
        const [, , , switzerland, ukraine] = uaOnly.split(' ');
        const germany = eu === 'DE' ? 'origin' : 'na';
        assert.equal(statusLine(uaFacts(citizenships, holds, obligation, exitProof)), `${germany} na unknown ${switzerland} ${ukraine}`, `${citizenships} ${holds} ${obligation} ${exitProof}`);
      }
    }
  }
});

test('ua-tp: nothing is coloured while the military question is unanswered', () => {
  assert.equal(Object.keys(evaluate(RULES, 'ua-tp', { citizenships: ['UA'], ua_holds_tp: 'yes' }, '2026-12').statuses).length, 0);
});

test('ua-tp: the holder answer names the one country and never says available (Decision 2026/1912 art. 2)', () => {
  const { statuses } = evaluate(RULES, 'ua-tp', uaFacts(['UA'], 'yes', 'yes', null), '2026-12');
  assert.equal(statuses.DE.detail.reason, 'In the EU country where you held protection on 4 August 2026, and have kept it without a break since, you keep it until 4 March 2028 without the new proof.');
  assert.equal(statuses.DE.detail.caveat, 'In another EU country that applies the new requirement, it applies to you: you may need proof that you met your Ukrainian military obligations.');
});

test('ua-tp: the texts for non-Ukrainians in full', () => {
  const { detail } = evaluate(RULES, 'ua-tp', uaFacts(['BY'], 'no', 'no', null), '2026-12').statuses.DE;
  assert.match(detail.reason, /Protection runs to 4 March 2028\./);
  assert.ok(detail.caveat.includes('It also covers certain family members of Ukrainians or of those people, if the family already lived in Ukraine before 24 February 2022: a spouse, or an unmarried partner where the country treats couples alike, minor unmarried children, and other close relatives who lived in the household and depended on them.'));
  assert.ok(detail.caveat.includes('People who can prove that they lived legally in Ukraine before 24 February 2022 with a valid permanent residence permit, and who cannot safely return to their home country or region, get it or adequate protection under national law.'));
});

test('ua-tp: tips and checks that speak of the protection say they are not for EU citizens', () => {
  const { tips, checks } = RULES.topics.find((topic) => topic.id === 'ua-tp');
  for (const id of ['ua-tip-asylum', 'ua-tip-move']) assert.match(tips.find((tip) => tip.id === id).text, /^If you have no EU citizenship: /, id);
  assert.match(checks.find((check) => check.id === 'ua-passport-before-tp-end').text, /If you have no EU citizenship, a renewal/);
});

test('ua-tp: the holder tip in full (Decision 2026/1912 art. 2, Directive 2001/55 art. 11)', () => {
  const tip = RULES.topics.find((topic) => topic.id === 'ua-tp').tips.find((entry) => entry.id === 'ua-tip-move');
  assert.equal(tip.text, 'If you have no EU citizenship: the exemption applies only in the EU country where you held protection on 4 August 2026 and have kept it without a break since. If you apply in another EU country that applies the new requirement, the exemption does not carry over. If you have military obligations, you may need the proof there. Moving to another EU country can affect your protection: ask the authority there before you move.');
  assert.deepEqual(tip.sources, ['eurlex-2001-55', 'eurlex-2026-1912', 'eurlex-2026-90680']);
});

// Every country of the topic that a visitor can hold the citizenship of.
const ORIGIN_CODES = ['AL', 'AT', 'BA', 'BE', 'BG', 'CH', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GB', 'GR', 'HR', 'HU', 'IE', 'IS', 'IT',
  'LI', 'LT', 'LU', 'LV', 'MD', 'ME', 'MK', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'RS', 'SE', 'SI', 'SK', 'UA'];

test('ua-tp: the own country of every citizenship reads "your nationality", alone or beside a Ukrainian one', () => {
  const options = RULES.facts.find((fact) => fact.id === 'citizenships').options.map(([code]) => code);
  assert.deepEqual([...RULES.groups.COVERED].filter((code) => options.includes(code)).sort(), ORIGIN_CODES);
  for (const code of ORIGIN_CODES) {
    for (const citizenships of [[code], [...new Set(['UA', code])]]) {
      const answer = evaluate(RULES, 'ua-tp', uaFacts(citizenships, 'no', 'yes', null), '2026-12').statuses[code];
      assert.equal(answer.status, 'origin', `${citizenships} ${code}`);
      assert.equal(answer.detail.reason, 'Your country of nationality.', code);
    }
  }
});

test('ua-tp: another EU citizenship reads a neutral sentence of its own for Denmark', () => {
  for (const citizenships of [['PL'], ['UA', 'PL'], ['PL', 'UA'], ['DE', 'KZ']]) {
    const answer = evaluate(RULES, 'ua-tp', uaFacts(citizenships, 'no', 'yes', null), '2026-12').statuses.DK;
    assert.equal(answer.status, 'unknown', `${citizenships}`);
    assert.equal(answer.detail.reason, "As an EU citizen you have your own right to move and live in Denmark, with conditions. Denmark's special rules for Ukrainians are not researched for EU citizens.");
  }
});

test('ua-tp: four citizenships give four "your nationality" countries', () => {
  const { statuses } = evaluate(RULES, 'ua-tp', uaFacts(['UA', 'PL', 'DK', 'GB'], 'no', 'yes', null), '2026-12');
  assert.deepEqual(Object.keys(statuses).filter((code) => statuses[code].status === 'origin').sort(), ['DK', 'GB', 'PL', 'UA']);
});

test('ua-tp: the closing sentences of the answers for non-Ukrainians', () => {
  const answers = (citizenship) => evaluate(RULES, 'ua-tp', uaFacts([citizenship], 'no', 'no', null), '2026-12').statuses;
  assert.ok(answers('KZ').DE.detail.caveat.endsWith('A country may also cover other people who lived legally in Ukraine and cannot safely return.'));
  assert.ok(answers('KZ').DK.detail.reason.endsWith('Its rules for people who are not Ukrainian citizens are not researched yet.'));
  assert.ok(answers('PL').DE.detail.reason.endsWith('As an EU citizen you have your own right to move and live in EU countries, with conditions.'));
});

test('ua-tp: the Hungary answer ends with the holder sentence, after the residence condition it must not seem limited by', () => {
  const { detail } = evaluate(RULES, 'ua-tp', uaFacts(['UA'], 'yes', 'yes', null), '2026-12').statuses.HU;
  assert.ok(detail.caveat.endsWith(`${UA_RESIDENCE_SENTENCE} In the EU country where you held protection on 4 August 2026, and have kept it without a break since, you keep it until 4 March 2028 without the new proof.`));
});

const PROTECTION_ADVICE = 'If you have asylum, refugee status or another protection status, get legal advice before you contact the authorities of your home country.';

test('passport tips in full: advice for people with protection comes before the advice on renewal (AufenthG s. 3 and 5)', () => {
  const tipOf = (topicId, tipId) => RULES.topics.find((topic) => topic.id === topicId).tips.find((tip) => tip.id === tipId);
  const blueCard = tipOf('eu-blue-card', 'bc-tip-reiseausweis');
  assert.equal(blueCard.text, `If you apply for an EU Blue Card or have one: The card usually needs a valid passport or a recognised replacement document, so renewal is the normal route. ${PROTECTION_ADVICE} If renewal is impossible or unreasonable for you, the foreigners’ authority can issue a Reiseausweis für Ausländer (§ 5 AufenthV). Applying too late does not count as unreasonable.`);
  assert.deepEqual(blueCard.sources, ['aufenthg-3', 'aufenthg-5', 'aufenthv-5']);
  assert.equal(tipOf('de-naturalisation', 'nat-tip-identity').text, `A passport is the expected proof of identity. ${PROTECTION_ADVICE} If renewal is impossible or unreasonable for you, identity can be proven step by step: other official photo ID, then other official documents such as a birth certificate, then other evidence such as witnesses. A sworn affidavit does not count.`);
});

test('no tip speaks of renewing a passport without the advice for people with protection', () => {
  const renewalTips = RULES.topics.flatMap((topic) => topic.tips ?? []).filter((tip) => /\brenewal\b/.test(tip.text));
  assert.deepEqual(renewalTips.map((tip) => tip.id).sort(), ['bc-tip-reiseausweis', 'nat-tip-identity']);
  for (const tip of renewalTips) assert.ok(tip.text.includes(PROTECTION_ADVICE), tip.id);
});

test('notes on a passport that expires soon carry the advice for people with protection; temporary protection does not', () => {
  const checksOf = (topicId) => RULES.topics.find((topic) => topic.id === topicId).checks.map((check) => check.text);
  const withAdvice = (topicId) => checksOf(topicId).filter((text) => text.endsWith(PROTECTION_ADVICE));
  assert.deepEqual(withAdvice('eu-blue-card'), [
    `Your passport expires in {passport_until}. A residence title is normally not issued beyond your passport’s validity, so a passport renewed before the application allows a longer validity. ${PROTECTION_ADVICE}`,
  ]);
  assert.deepEqual(withAdvice('de-naturalisation'), [
    `Your passport expires in {passport_until}, before you can apply. A passport valid on the application date is normally required. ${PROTECTION_ADVICE}`,
    `Your passport expires in {passport_until}, before the expected decision ({decision}). A renewal would fall within the procedure. ${PROTECTION_ADVICE}`,
  ]);
  assert.deepEqual(withAdvice('ua-tp'), []);
});

test('the note on losing your citizenship sends nobody to the home authorities without the advice', () => {
  const source = readFileSync(join(HERE, '..', '..', '..', 'web', 'static', 'public', 'rights_map', 'ui-wizard-origin.js'), 'utf8').replace(/'\s*\+\s*'/g, '');
  assert.ok(source.includes(`disclaimer: 'General information, not legal advice. Check the rules of your country before you apply. ${PROTECTION_ADVICE}'`));
  assert.ok(!source.includes('Check with the authorities'));
});

test('ua-tp: people who had protection in Ukraine read the advice wherever a new passport is mentioned', () => {
  const advice = 'If you had refugee status or similar protection in Ukraine, get legal advice before you contact the authorities of your country of nationality.';
  const topic = RULES.topics.find((entry) => entry.id === 'ua-tp');
  const notes = [...topic.checks, ...topic.tips].filter((entry) => /renewal|new passport/.test(entry.text));
  assert.deepEqual(notes.map((entry) => entry.id), ['ua-passport-before-tp-end', 'ua-tip-passport-expired']);
  for (const note of notes) assert.ok(note.text.endsWith(` ${advice}`), note.id);
});
