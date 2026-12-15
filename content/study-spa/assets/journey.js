/* journey.js — certification journey maths for the Study Buddy engine (isc2-template-v1).
 *
 * UMD: the page gets window.SbJourney; node tests require() it. Pure functions, no DOM, no course data: the rules come
 * from course.config.js `certification` (experienceYears, domainsRequired, waiverYears, associateYears,
 * endorsementMonths, fullTimeHoursPerWeek, partTimeMinHours, partTimeMaxHours, hoursPerYear, cpe, retake).
 * Dates are 'YYYY-MM-DD' strings, handled in UTC so a learner's time zone never shifts a day.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SbJourney = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY = 86400000;
  const DEFAULTS = {
    experienceYears: 5, domainsRequired: 2, waiverYears: 1, associateYears: 6, endorsementMonths: 9,
    fullTimeHoursPerWeek: 35, partTimeMinHours: 20, partTimeMaxHours: 34, hoursPerYear: 2080,
    cpe: { cycleYears: 3, total: 120, groupAMin: 90, amf: 0 },
    retake: { waits: [30, 60, 90], maxPer12Months: 4 },
  };
  function rules(c) {
    c = c || {};
    const o = Object.assign({}, DEFAULTS, c);
    o.cpe = Object.assign({}, DEFAULTS.cpe, c.cpe || {});
    o.retake = Object.assign({}, DEFAULTS.retake, c.retake || {});
    if (!Array.isArray(o.retake.waits) || !o.retake.waits.length) o.retake.waits = DEFAULTS.retake.waits.slice();
    return o;
  }

  const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
  /** 'YYYY-MM-DD' -> UTC milliseconds, or NaN. */
  function parse(s) {
    const m = ISO.exec(String(s || '').trim());
    if (!m) return NaN;
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(t);
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t : NaN;
  }
  const valid = (s) => Number.isFinite(parse(s));
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const today = () => iso(Date.now());
  function addDays(s, n) { const t = parse(s); return Number.isFinite(t) ? iso(t + n * DAY) : ''; }
  /** Calendar months; the day is clamped to the month's end (31 Jan + 1 month = 28/29 Feb). */
  function addMonths(s, n) {
    const t = parse(s);
    if (!Number.isFinite(t)) return '';
    const d = new Date(t);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return iso(Date.UTC(y, m, Math.min(day, last)));
  }
  const addYears = (s, n) => addMonths(s, 12 * n);
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  /** '2027-04-15' -> '15 April 2027'. */
  function fmt(s) { const t = parse(s); if (!Number.isFinite(t)) return ''; const d = new Date(t); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }

  /**
   * Experience credited from jobs [{ title, start, end ('' = asOf), hoursPerWeek, internship, domains: [ids] }].
   * Full time (hoursPerWeek >= fullTimeHoursPerWeek) counts calendar time. Part time (partTimeMinHours..partTimeMaxHours)
   * counts by hours, hoursPerYear hours = 12 months. Below partTimeMinHours counts nothing. An internship counts by the
   * same hours rules (ISC2 asks for proof on the organization's letterhead). Days covered by more than one job are
   * credited once: per day the credit is the sum of the jobs' hours, capped at one full-time day.
   * waiver: true claims the degree / approved-credential waiver, worth waiverYears (never more, however many you hold).
   */
  function experience(jobs, cfg, opts) {
    const R = rules(cfg);
    opts = opts || {};
    const asOf = valid(opts.asOf) ? opts.asOf : today();
    const fullDay = 12 / 365.25; // months credited by one full-time day
    const perHour = 12 / R.hoursPerYear; // months credited by one hour
    const credit = new Map(); // day -> months
    const domains = new Set();
    const notes = [];
    (jobs || []).forEach((j, idx) => {
      const s = parse(j && j.start), e = parse(j && j.end ? j.end : asOf);
      const h = Number(j && j.hoursPerWeek) || 0;
      if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) { notes.push({ job: idx, note: 'dates' }); return; }
      let daily;
      if (h >= R.fullTimeHoursPerWeek) daily = fullDay;
      else if (h >= R.partTimeMinHours) daily = (h / 7) * perHour;
      else { notes.push({ job: idx, note: 'hours' }); return; }
      if (j.internship) notes.push({ job: idx, note: 'internship' });
      for (let t = s; t <= e; t += DAY) credit.set(t, Math.min(fullDay, (credit.get(t) || 0) + daily));
      (Array.isArray(j.domains) ? j.domains : []).forEach((d) => domains.add(String(d)));
    });
    let months = 0;
    credit.forEach((v) => { months += v; });
    months = Math.round(months * 10) / 10;
    const requiredMonths = R.experienceYears * 12;
    const waiverMonths = opts.waiver ? Math.min(R.waiverYears, R.experienceYears) * 12 : 0;
    const needMonths = requiredMonths - waiverMonths;
    const domainsCovered = Array.from(domains).sort();
    const eligible = months >= needMonths && domainsCovered.length >= R.domainsRequired;
    return { months, requiredMonths, waiverMonths, needMonths, shortMonths: Math.max(0, Math.round((needMonths - months) * 10) / 10),
      domainsCovered, domainsRequired: R.domainsRequired, eligible, notes };
  }
  /** Associate path: the experience must be finished within associateYears of passing the exam. */
  const associateDeadline = (passDate, cfg) => addYears(passDate, rules(cfg).associateYears);
  /** Endorsement must be completed within endorsementMonths of passing the exam. */
  const endorsementDeadline = (passDate, cfg) => addMonths(passDate, rules(cfg).endorsementMonths);

  /**
   * CPE progress. entries [{ date, activity, group: 'A'|'B', credits, note }] inside the cycle that starts on
   * cycleStart (cycleYears long). Group B counts toward the total only up to groupBMax (default total - groupAMin).
   */
  function cpeSummary(entries, cfg, cycleStart, asOf) {
    const C = rules(cfg).cpe;
    const start = valid(cycleStart) ? cycleStart : '';
    const end = start ? addDays(addYears(start, C.cycleYears), -1) : '';
    const inCycle = (e) => !start || (valid(e.date) && parse(e.date) >= parse(start) && parse(e.date) <= parse(end));
    let a = 0, b = 0, skipped = 0;
    (entries || []).forEach((e) => {
      const n = Number(e && e.credits);
      if (!Number.isFinite(n) || n <= 0) return;
      if (!inCycle(e)) { skipped++; return; }
      if (String(e.group).toUpperCase() === 'B') b += n; else a += n;
    });
    const groupBMax = Number.isFinite(C.groupBMax) ? C.groupBMax : Math.max(0, C.total - C.groupAMin);
    const counted = a + Math.min(b, groupBMax);
    const r1 = (x) => Math.round(x * 100) / 100;
    const out = { groupA: r1(a), groupB: r1(b), groupBCounted: r1(Math.min(b, groupBMax)), total: r1(counted), required: C.total, groupAMin: C.groupAMin,
      groupBMax, remaining: r1(Math.max(0, C.total - counted)), groupARemaining: r1(Math.max(0, C.groupAMin - a)), complete: counted >= C.total && a >= C.groupAMin,
      cycleStart: start, cycleEnd: end, skipped, amf: C.amf || 0 };
    if (start) {
      const now = valid(asOf) ? asOf : today();
      let due = addYears(start, 1);
      while (parse(due) < parse(now) && parse(due) <= parse(end)) due = addYears(due, 1);
      out.nextAmfDue = due;
      out.daysLeft = Math.max(0, daysBetween(now, end));
    }
    return out;
  }
  const csvCell = (v) => { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) || /^[=+\-@]/.test(s) ? '"' + s.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"' : s; };
  /** CSV with a header row; cells that could be read as spreadsheet formulas are prefixed with '. */
  function cpeToCsv(entries) {
    const rows = [['date', 'activity', 'group', 'credits', 'note']];
    (entries || []).forEach((e) => rows.push([e.date, e.activity, e.group, e.credits, e.note]));
    return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
  /** Parse an exported JSON file (an array, or { entries: [...] }); keeps only well-formed entries. Throws on bad JSON. */
  function cpeFromJson(text) {
    const raw = JSON.parse(text);
    const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.entries) ? raw.entries : null);
    if (!list) throw new Error('Expected a list of CPE entries');
    return list.filter((e) => e && valid(e.date) && Number(e.credits) > 0).map((e) => ({
      date: String(e.date), activity: String(e.activity || '').slice(0, 200), group: String(e.group).toUpperCase() === 'B' ? 'B' : 'A',
      credits: Math.round(Number(e.credits) * 100) / 100, note: String(e.note || '').slice(0, 500),
    }));
  }

  /**
   * Retake planner. attempts: past (failed) attempt dates. After the 1st, 2nd and 3rd attempt the waits are
   * retake.waits[0..2] days (the last wait repeats), and at most maxPer12Months attempts fit in any 12 months.
   * Returns { earliest, wait, attemptsInWindow, attemptsLeft } for the next attempt (attemptsLeft counts that one too).
   */
  function retakePlan(attempts, cfg, asOf) {
    const R = rules(cfg).retake;
    const list = (attempts || []).filter(valid).sort();
    const now = valid(asOf) ? asOf : today();
    if (!list.length) return { earliest: now, wait: 0, attemptsInWindow: 0, attemptsLeft: R.maxPer12Months };
    const last = list[list.length - 1];
    const inWindowBefore = (d) => list.filter((a) => parse(a) > parse(addYears(d, -1)) && parse(a) <= parse(d)).length;
    const k = inWindowBefore(last);
    const wait = R.waits[Math.min(k, R.waits.length) - 1];
    let earliest = addDays(last, wait);
    if (list.length >= R.maxPer12Months) {
      const nth = list[list.length - R.maxPer12Months]; // the attempt that must leave the 12-month window
      const free = addYears(nth, 1); // the window is (date - 12 months, date], so nth drops out on its anniversary
      if (parse(free) > parse(earliest)) earliest = free;
    }
    if (parse(earliest) < parse(now)) earliest = now;
    const used = inWindowBefore(earliest) - (list.includes(earliest) ? 1 : 0);
    return { earliest, wait, attemptsInWindow: used, attemptsLeft: Math.max(0, R.maxPer12Months - used) };
  }

  return { DEFAULTS, rules, parse, valid, iso, today, addDays, addMonths, addYears, daysBetween, fmt, experience, associateDeadline, endorsementDeadline, cpeSummary, cpeToCsv, cpeFromJson, retakePlan };
}));
