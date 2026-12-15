'use strict';
// isc2-template-v1 F4: certification journey maths (content/study-spa/assets/journey.js, UMD) and the page wiring.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const spa = path.join(root, 'content', 'study-spa');
const J = require(path.join(spa, 'assets', 'journey.js'));
const html = fs.readFileSync(path.join(spa, 'index.html'), 'utf8');
const course = require(path.join(root, 'course.config.js'));

// CISSP's rules (isc2.org, checked 2026-12-15); the engine reads them from course.config.js certification.
const CFG = { experienceYears: 5, domainsRequired: 2, waiverYears: 1, associateYears: 6, endorsementMonths: 9, fullTimeHoursPerWeek: 35,
  partTimeMinHours: 20, partTimeMaxHours: 34, hoursPerYear: 2080, cpe: { cycleYears: 3, total: 120, groupAMin: 90, amf: 135 }, retake: { waits: [30, 60, 90], maxPer12Months: 4 } };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

test('dates: UTC, month arithmetic clamps to the month end, formatting', () => {
  assert.equal(J.addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(J.addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(J.addMonths('2027-04-15', 9), '2028-01-15');
  assert.equal(J.addYears('2028-02-29', 1), '2029-02-28');
  assert.equal(J.addDays('2027-12-31', 1), '2028-01-01');
  assert.equal(J.fmt('2027-04-15'), '15 April 2027');
  assert.equal(J.valid('2027-02-30'), false);
  assert.equal(J.valid('2027-02-28'), true);
  assert.equal(J.daysBetween('2027-01-01', '2027-02-01'), 31);
});

test('experience: full time counts calendar months; 5 years full time in 2 domains is eligible', () => {
  const e = J.experience([{ title: 'Analyst', start: '2020-01-01', end: '2024-12-31', hoursPerWeek: 40, domains: ['1.0', '3.0'] }], CFG, { asOf: '2026-01-01' });
  near(e.months, 60, 0.2, 'five years');
  assert.equal(e.requiredMonths, 60);
  assert.deepEqual(e.domainsCovered, ['1.0', '3.0']);
  assert.equal(e.eligible, true);
  const one = J.experience([{ title: 'A', start: '2020-01-01', end: '2024-12-31', hoursPerWeek: 40, domains: ['1.0'] }], CFG, { asOf: '2026-01-01' });
  assert.equal(one.eligible, false, 'one domain is not enough');
  const open = J.experience([{ title: 'A', start: '2025-01-01', end: '', hoursPerWeek: 35, domains: ['1.0'] }], CFG, { asOf: '2026-01-01' });
  near(open.months, 12, 0.1, 'an open job runs to asOf; 35 h/week is full time');
});

test('experience: part time counts by hours (2080 h = 12 months); under 20 h/week counts nothing', () => {
  const pt = J.experience([{ title: 'PT', start: '2020-01-01', end: '2020-12-31', hoursPerWeek: 20, domains: ['1.0'] }], CFG, { asOf: '2026-01-01' });
  near(pt.months, (366 / 7) * 20 * 12 / 2080, 0.05, 'one year at 20 h/week');
  near(pt.months, 6, 0.1);
  const p34 = J.experience([{ title: 'PT', start: '2021-01-01', end: '2021-12-31', hoursPerWeek: 34, domains: ['1.0'] }], CFG, { asOf: '2026-01-01' });
  near(p34.months, (365 / 7) * 34 * 12 / 2080, 0.05);
  const low = J.experience([{ title: 'PT', start: '2020-01-01', end: '2020-12-31', hoursPerWeek: 19, domains: ['1.0'] }], CFG, { asOf: '2026-01-01' });
  assert.equal(low.months, 0);
  assert.deepEqual(low.domainsCovered, [], 'a job that counts nothing adds no domain');
  assert.ok(low.notes.some((n) => n.note === 'hours'));
});

test('experience: overlapping jobs are not double counted (capped at one full-time day per day)', () => {
  const a = { title: 'A', start: '2020-01-01', end: '2021-12-31', hoursPerWeek: 40, domains: ['1.0'] };
  const b = { title: 'B', start: '2021-01-01', end: '2022-12-31', hoursPerWeek: 40, domains: ['2.0'] };
  const e = J.experience([a, b], CFG, { asOf: '2026-01-01' });
  near(e.months, 36, 0.1, 'three calendar years, not four');
  assert.deepEqual(e.domainsCovered, ['1.0', '2.0']);
  const two = J.experience([{ title: 'P1', start: '2020-01-01', end: '2020-12-31', hoursPerWeek: 25, domains: ['1.0'] }, { title: 'P2', start: '2020-01-01', end: '2020-12-31', hoursPerWeek: 25, domains: ['1.0'] }], CFG, { asOf: '2026-01-01' });
  near(two.months, 12, 0.1, 'two part-time jobs together are at most full time');
  const ftPt = J.experience([a, { title: 'Side', start: '2020-06-01', end: '2020-12-31', hoursPerWeek: 20, domains: ['3.0'] }], CFG, { asOf: '2026-01-01' });
  near(ftPt.months, 24, 0.1, 'a side job inside a full-time period adds nothing');
});

test('experience: an internship counts by its hours and is flagged for proof', () => {
  const e = J.experience([{ title: 'Intern', start: '2023-01-01', end: '2023-06-30', hoursPerWeek: 40, internship: true, domains: ['2.0'] }], CFG, { asOf: '2026-01-01' });
  near(e.months, 6, 0.1);
  assert.ok(e.notes.some((n) => n.note === 'internship'));
});

test('waiver: worth waiverYears and capped there (one waiver only); associate and endorsement deadlines', () => {
  const four = [{ title: 'A', start: '2021-01-01', end: '2024-12-31', hoursPerWeek: 40, domains: ['1.0', '2.0'] }];
  const no = J.experience(four, CFG, { asOf: '2026-01-01' });
  const yes = J.experience(four, CFG, { asOf: '2026-01-01', waiver: true });
  assert.equal(no.eligible, false);
  assert.equal(yes.waiverMonths, 12);
  assert.equal(yes.needMonths, 48);
  assert.equal(yes.eligible, true);
  assert.equal(J.experience(four, Object.assign({}, CFG, { waiverYears: 1 }), { asOf: '2026-01-01', waiver: 3 }).waiverMonths, 12, 'a truthy "3 credentials" still gives one year');
  assert.equal(J.experience([], Object.assign({}, CFG, { waiverYears: 9 }), { waiver: true }).waiverMonths, 60, 'never more than the requirement');
  assert.equal(J.associateDeadline('2027-03-10', CFG), '2033-03-10');
  assert.equal(J.endorsementDeadline('2027-03-10', CFG), '2027-12-10');
  assert.equal(J.endorsementDeadline('2027-05-31', CFG), '2028-02-29');
});

test('CPE: totals in the cycle, Group A minimum, Group B cap (total - groupAMin), AMF and cycle end', () => {
  const entries = [
    { date: '2027-02-01', activity: 'Course', group: 'A', credits: 40 },
    { date: '2028-03-01', activity: 'Conf', group: 'A', credits: 45 },
    { date: '2028-04-01', activity: 'Soft skills', group: 'B', credits: 50 },
    { date: '2026-12-31', activity: 'Before', group: 'A', credits: 10 },
    { date: '2027-05-01', activity: 'Bad', group: 'A', credits: -2 },
  ];
  const s = J.cpeSummary(entries, CFG, '2027-01-01', '2027-06-01');
  assert.equal(s.groupA, 85); assert.equal(s.groupB, 50); assert.equal(s.groupBMax, 30); assert.equal(s.groupBCounted, 30);
  assert.equal(s.total, 115); assert.equal(s.remaining, 5); assert.equal(s.groupARemaining, 5); assert.equal(s.complete, false);
  assert.equal(s.cycleEnd, '2029-12-31'); assert.equal(s.skipped, 1); assert.equal(s.amf, 135);
  assert.equal(s.nextAmfDue, '2028-01-01');
  const done = J.cpeSummary(entries.concat([{ date: '2029-01-01', activity: 'More', group: 'A', credits: 5 }]), CFG, '2027-01-01', '2029-06-01');
  assert.equal(done.complete, true); assert.equal(done.total, 120);
  assert.equal(done.nextAmfDue, '2030-01-01');
});

test('CPE export/import: CSV escapes quotes, commas and formula-looking cells; JSON import keeps only valid entries', () => {
  const csv = J.cpeToCsv([{ date: '2027-01-02', activity: 'Talk, "intro"', group: 'A', credits: 1.5, note: '=HYPERLINK("x")' }]);
  assert.equal(csv, 'date,activity,group,credits,note\r\n2027-01-02,"Talk, ""intro""",A,1.5,"\'=HYPERLINK(""x"")"\r\n');
  const back = J.cpeFromJson(JSON.stringify({ cycleStart: '2027-01-01', entries: [{ date: '2027-01-02', activity: 'A', group: 'b', credits: '2' }, { date: 'nope', credits: 1 }, { date: '2027-01-03', credits: 0 }, null] }));
  assert.deepEqual(back, [{ date: '2027-01-02', activity: 'A', group: 'B', credits: 2, note: '' }]);
  assert.throws(() => J.cpeFromJson('{"x":1}'));
  assert.throws(() => J.cpeFromJson('not json'));
});

test('retakes: 30 / 60 / 90 day waits, at most 4 attempts in 12 months', () => {
  assert.deepEqual(J.retakePlan([], CFG, '2027-01-01'), { earliest: '2027-01-01', wait: 0, attemptsInWindow: 0, attemptsLeft: 4 });
  const one = J.retakePlan(['2027-01-10'], CFG, '2027-01-11');
  assert.equal(one.earliest, '2027-02-09'); assert.equal(one.wait, 30); assert.equal(one.attemptsLeft, 3);
  const two = J.retakePlan(['2027-01-10', '2027-02-09'], CFG, '2027-02-10');
  assert.equal(two.wait, 60); assert.equal(two.earliest, '2027-04-10');
  const three = J.retakePlan(['2027-01-10', '2027-02-09', '2027-04-10'], CFG, '2027-04-11');
  assert.equal(three.wait, 90); assert.equal(three.earliest, '2027-07-09'); assert.equal(three.attemptsLeft, 1);
  const four = J.retakePlan(['2027-01-10', '2027-02-09', '2027-04-10', '2027-07-09'], CFG, '2027-07-10');
  assert.equal(four.wait, 90);
  assert.equal(four.earliest, '2028-01-10', 'the 12-month cap outlasts the 90-day wait');
  assert.equal(four.attemptsLeft, 1);
  const old = J.retakePlan(['2025-01-10'], CFG, '2027-01-01');
  assert.equal(old.earliest, '2027-01-01', 'never earlier than today');
});

test('page wiring: sidebar link and page only with certification; storage under storagePrefix; sources and checked date shown', () => {
  assert.match(html, /<a href="#" id="nav-journey" onclick="showPage\('journey', this\); return false;" style="display:none">/);
  assert.match(html, /<div id="page-journey" class="page">/);
  assert.match(html, /<script src="assets\/journey\.js"><\/script>/);
  const init = html.slice(html.indexOf('function sbIsc2Init'), html.indexOf('// ---------- Adaptive exam (CAT)'));
  assert.match(init, /nav\.style\.display = COURSE\.certification \? '' : 'none'/);
  const jr = html.slice(html.indexOf('function jrKey'), html.indexOf('function jrSet('));
  assert.match(jr, /COURSE\.storagePrefix \+ '_journey'/);
  assert.match(jr, /Rules checked on/);
  assert.match(jr, /target="_blank" rel="noopener noreferrer">\$\{E\(s\.title\)\}/);
  assert.match(jr, /Export JSON[\s\S]*Export CSV[\s\S]*Import JSON/);
  if (course.certification) {
    const pub = JSON.parse(/var COURSE = window\.COURSE = (\{.*?\});<\/script>/.exec(html)[1]);
    assert.equal(pub.certification.experienceYears, course.certification.experienceYears);
    assert.ok(pub.certification.sources.every((s) => /^https:\/\//.test(s.url)));
    assert.match(html, /journey: 'Certification Journey'/);
  }
});
