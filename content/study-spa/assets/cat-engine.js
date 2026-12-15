/* cat-engine.js — computerized adaptive testing (CAT) simulation maths for the Study Buddy engine (isc2-template-v1).
 *
 * UMD: the page gets window.SbCat; node tests require() it. No DOM, no course data: the page passes items, weights and
 * the course.config.js `exam.cat` settings in.
 *
 * Model: Rasch (1PL). P(correct | theta, b) = 1 / (1 + exp(-(theta - b))).
 * Ability: EAP (expected a posteriori) on a grid from -4 to 4 in steps of 0.05 with a normal N(0, 1) prior;
 *   SE = the posterior standard deviation.
 * Selection: the domain furthest below its target share (weights), then among that domain's unused items the 5 whose
 *   difficulty is closest to the current estimate (the first operational item aims at passTheta + startOffset, default
 *   passTheta - 1.5), one of them at random. A domain with no items left borrows from the domain with the nearest weight.
 * Pretest: `pretestItems` random positions inside the first `minItems` are unscored (left out of every estimate).
 * End rules, in this order:
 *   1. confidence: after `minItems` answered, stop when the confidence interval theta +- z * SE excludes passTheta
 *      (z from `confidence`, two-sided; 0.95 -> 1.96). Pass when theta > passTheta.
 *   2. max-length: `maxItems` answered. Pass when the final theta > passTheta.
 *   3. time: `minutes` used. Fewer than `minOperationalForResult` operational items, or fewer than
 *      minOperationalForResult + pretestItems items in all, is an automatic fail. Otherwise pass only when the running
 *      estimate stayed above passTheta after each of the last `minOperationalForResult` operational items.
 *   (pool: the item pool ran out before an end rule; decided like max-length.)
 * Domain proficiency band: domain EAP (theta_d, SE_d) over that domain's operational items only, same prior.
 *   Above if theta_d > passTheta + 0.5 * SE_d, Below if theta_d < passTheta - 0.5 * SE_d, else Near.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SbCat = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULTS = { minItems: 100, maxItems: 150, pretestItems: 25, minutes: 180, minOperationalForResult: 75, confidence: 0.95, passTheta: 0, startOffset: -1.5, closest: 5 };
  const GRID = (() => { const g = []; for (let i = 0; i <= 160; i++) g.push(Math.round((-4 + i * 0.05) * 100) / 100); return g; })();
  const PRIOR = GRID.map((t) => -0.5 * t * t); // log N(0,1) up to a constant

  function config(c) {
    const o = Object.assign({}, DEFAULTS);
    Object.keys(c || {}).forEach((k) => { if (c[k] !== undefined && c[k] !== null) o[k] = c[k]; });
    ['minItems', 'maxItems', 'pretestItems', 'minutes', 'minOperationalForResult', 'closest'].forEach((k) => { o[k] = Math.max(0, Math.round(Number(o[k]) || 0)); });
    o.maxItems = Math.max(1, o.maxItems);
    o.minItems = Math.min(Math.max(1, o.minItems), o.maxItems);
    o.pretestItems = Math.min(o.pretestItems, Math.max(0, o.minItems - 1));
    o.closest = Math.max(1, o.closest || 5);
    o.passTheta = Number(o.passTheta) || 0;
    o.startOffset = Number.isFinite(Number(o.startOffset)) ? Number(o.startOffset) : -1.5;
    o.confidence = Math.min(0.9999, Math.max(0.5, Number(o.confidence) || 0.95));
    return o;
  }

  const prob = (theta, b) => 1 / (1 + Math.exp(-(theta - b)));

  /** Inverse standard normal CDF (Acklam's rational approximation, |error| < 1.2e-9). */
  function normInv(p) {
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const lo = 0.02425, hi = 1 - lo;
    let q, r;
    if (p < lo) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > hi) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  /** Two-sided z for a confidence level (0.95 -> 1.96). */
  const zFor = (confidence) => normInv(1 - (1 - confidence) / 2);

  /** Add one scored response to a log-posterior array (in place). */
  function addResponse(logp, b, correct) {
    for (let i = 0; i < GRID.length; i++) {
      const p = prob(GRID[i], b);
      logp[i] += Math.log(correct ? p : 1 - p);
    }
    return logp;
  }
  /** EAP and posterior SD from a log-posterior array. */
  function summarize(logp) {
    let m = -Infinity;
    for (const v of logp) if (v > m) m = v;
    let s = 0, s1 = 0;
    const w = logp.map((v) => Math.exp(v - m));
    for (let i = 0; i < GRID.length; i++) { s += w[i]; s1 += w[i] * GRID[i]; }
    const theta = s1 / s;
    let s2 = 0;
    for (let i = 0; i < GRID.length; i++) s2 += w[i] * (GRID[i] - theta) * (GRID[i] - theta);
    return { theta, se: Math.sqrt(s2 / s) };
  }
  /** EAP estimate from responses [{ b, correct }] (N(0,1) prior, grid -4..4 step 0.05). */
  function eap(responses) {
    const logp = PRIOR.slice();
    (responses || []).forEach((r) => addResponse(logp, Number(r.b) || 0, !!r.correct));
    return summarize(logp);
  }

  /** Item difficulty (logit): `diff` if given; else author `level` 1/2/3 -> -1/0/+1; else a community vote share
   *  p (`voteShare`, 0..1, the share that chose the final key) -> -ln(p / (1 - p)) clipped to -2.5..2.5; else 0. */
  function itemDifficulty(q) {
    if (!q) return 0;
    const d = Number(q.diff);
    if (q.diff !== undefined && q.diff !== null && q.diff !== '' && Number.isFinite(d)) return Math.max(-4, Math.min(4, d));
    const lv = Number(q.level);
    if ([1, 2, 3].includes(lv)) return lv - 2;
    const p = Number(q.voteShare);
    if (q.voteShare !== undefined && Number.isFinite(p) && p > 0 && p < 1) return Math.max(-2.5, Math.min(2.5, -Math.log(p / (1 - p))));
    return 0;
  }
  /** Author level (1-3) -> diff (-1, 0, +1); anything else -> undefined. */
  const levelToDiff = (level) => ([1, 2, 3].includes(Number(level)) ? Number(level) - 2 : undefined);

  /** Proficiency band for a domain estimate. */
  function band(theta, se, passTheta) {
    const h = 0.5 * (Number(se) || 0);
    if (theta > passTheta + h) return 'Above';
    if (theta < passTheta - h) return 'Below';
    return 'Near';
  }

  /** Seeded random numbers (mulberry32) for tests and reproducible decks. */
  function rng(seed) {
    let a = (Number(seed) >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Pretest positions (0-based): `count` distinct random positions in [0, window). */
  function planPretest(count, window, rand) {
    const pos = [];
    for (let i = 0; i < window; i++) pos.push(i);
    for (let i = pos.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = pos[i]; pos[i] = pos[j]; pos[j] = t; }
    return new Set(pos.slice(0, Math.min(count, window)));
  }

  /** Whole-item targets for n items from weights { domain: weight } (largest remainder). */
  function domainTargets(weights, n) {
    const doms = Object.keys(weights || {}).filter((d) => Number(weights[d]) > 0);
    const sum = doms.reduce((s, d) => s + Number(weights[d]), 0) || 1;
    const out = {}; let given = 0;
    const frac = doms.map((d) => { const x = n * Number(weights[d]) / sum; out[d] = Math.floor(x); given += out[d]; return [d, x - Math.floor(x)]; });
    frac.sort((a, b) => b[1] - a[1]);
    for (let i = 0; given < n && frac.length; i = (i + 1) % frac.length) { out[frac[i][0]]++; given++; }
    return out;
  }

  /**
   * A CAT session. opts: { items: [{ id, domain, b }], weights: { domain: weight }, config, rng }.
   * next() -> the current item record { item, position, pretest, domain, borrowedFrom } or null when ended;
   * answer(correct, seconds) records the response and applies the end rules; timeUp(seconds) applies the time rule.
   */
  function createSession(opts) {
    const cfg = config(opts && opts.config);
    const rand = (opts && opts.rng) || Math.random;
    const items = ((opts && opts.items) || []).map((it) => ({ id: it.id, domain: String(it.domain), b: Number.isFinite(Number(it.b)) ? Number(it.b) : 0, ref: it.ref }));
    const rawW = (opts && opts.weights) || {};
    const weights = {};
    Object.keys(rawW).forEach((d) => { if (Number(rawW[d]) > 0) weights[d] = Number(rawW[d]); });
    if (!Object.keys(weights).length) items.forEach((it) => { weights[it.domain] = 1; });
    const wsum = Object.values(weights).reduce((s, v) => s + v, 0);
    const doms = Object.keys(weights);
    const z = zFor(cfg.confidence);
    const pretestAt = planPretest(cfg.pretestItems, cfg.minItems, rand);
    const used = new Set();
    const count = {}; doms.forEach((d) => { count[d] = 0; });
    const logp = PRIOR.slice();
    const S = {
      config: cfg, z, log: [], current: null, ended: false, result: null, borrowed: {}, history: [],
      estimate: { theta: 0, se: summarize(PRIOR).se },
    };
    const avail = (d) => items.filter((it) => it.domain === d && !used.has(it.id));
    function nearestDomain(d) {
      const w = weights[d] || 0;
      const cands = doms.filter((x) => x !== d && avail(x).length);
      if (!cands.length) {
        const other = Array.from(new Set(items.filter((it) => !used.has(it.id)).map((it) => it.domain)));
        return other.length ? other[0] : null;
      }
      cands.sort((a, b) => Math.abs(weights[a] - w) - Math.abs(weights[b] - w) || weights[b] - weights[a]);
      return cands[0];
    }
    function pick() {
      const k = S.log.length;
      if (k >= cfg.maxItems) return null;
      // domain furthest below its target share after this item
      const ranked = doms.slice().sort((a, b) => ((weights[b] / wsum) * (k + 1) - count[b]) - ((weights[a] / wsum) * (k + 1) - count[a]) || weights[b] - weights[a]);
      let dom = ranked[0], borrowedFrom = null;
      if (!dom || !avail(dom).length) {
        const alt = nearestDomain(dom);
        if (!alt) return null;
        borrowedFrom = dom; dom = alt;
      }
      const pool = avail(dom);
      const pretest = pretestAt.has(k);
      let item;
      if (pretest) item = pool[Math.floor(rand() * pool.length)];
      else {
        const nOp = S.log.filter((r) => !r.pretest).length;
        const target = nOp === 0 ? cfg.passTheta + cfg.startOffset : S.estimate.theta;
        pool.sort((a, b) => Math.abs(a.b - target) - Math.abs(b.b - target));
        const top = pool.slice(0, cfg.closest);
        item = top[Math.floor(rand() * top.length)];
      }
      return { item, position: k, pretest, domain: dom, countsAs: borrowedFrom || dom, borrowedFrom };
    }
    function finish(rule, pass, seconds, extra) {
      S.ended = true; S.current = null;
      const op = S.log.filter((r) => !r.pretest);
      const bands = {};
      doms.concat(Array.from(new Set(op.map((r) => r.domain)))).forEach((d) => {
        if (bands[d]) return;
        const rs = op.filter((r) => r.domain === d);
        const e = eap(rs);
        bands[d] = { band: rs.length ? band(e.theta, e.se, cfg.passTheta) : 'Near', theta: e.theta, se: e.se, n: rs.length };
      });
      const borrowed = Object.keys(S.borrowed).map((k) => { const [from, to] = k.split('\u0000'); return { from, to, count: S.borrowed[k] }; });
      S.result = Object.assign({ pass: !!pass, rule, answered: S.log.length, operational: op.length, pretest: S.log.length - op.length,
        theta: S.estimate.theta, se: S.estimate.se, seconds: seconds || 0, bands, borrowed }, extra || {});
      return S.result;
    }
    function timeRule(seconds) {
      const op = S.log.filter((r) => !r.pretest).length;
      const need = cfg.minOperationalForResult;
      if (op < need || S.log.length < need + cfg.pretestItems) return finish('time', false, seconds, { incomplete: true });
      const last = S.history.slice(-need);
      return finish('time', last.length >= need && last.every((t) => t > cfg.passTheta), seconds, { incomplete: false });
    }
    S.next = function () {
      if (S.ended) return null;
      if (S.current) return S.current;
      S.current = pick();
      if (!S.current) { finish('pool', S.estimate.theta > cfg.passTheta, 0); return null; }
      return S.current;
    };
    S.answer = function (correct, seconds) {
      if (S.ended) return S.result;
      const cur = S.current || S.next();
      if (!cur) return S.result;
      used.add(cur.item.id);
      count[cur.countsAs] = (count[cur.countsAs] || 0) + 1;
      if (cur.borrowedFrom) { const key = cur.borrowedFrom + '\u0000' + cur.domain; S.borrowed[key] = (S.borrowed[key] || 0) + 1; }
      if (!cur.pretest) {
        addResponse(logp, cur.item.b, !!correct);
        S.estimate = summarize(logp);
        S.history.push(S.estimate.theta);
      }
      S.log.push({ id: cur.item.id, domain: cur.domain, b: cur.item.b, correct: !!correct, pretest: cur.pretest, theta: S.estimate.theta, se: S.estimate.se, ref: cur.item.ref });
      S.current = null;
      const n = S.log.length;
      if (seconds !== undefined && seconds >= cfg.minutes * 60) return timeRule(seconds);
      if (n >= cfg.minItems && Math.abs(S.estimate.theta - cfg.passTheta) > z * S.estimate.se) return finish('confidence', S.estimate.theta > cfg.passTheta, seconds);
      if (n >= cfg.maxItems) return finish('max-length', S.estimate.theta > cfg.passTheta, seconds);
      if (!S.next()) return S.result;
      return null;
    };
    S.timeUp = function (seconds) { return S.ended ? S.result : timeRule(seconds === undefined ? cfg.minutes * 60 : seconds); };
    S.isPretest = (position) => pretestAt.has(position);
    S.pretestPositions = () => Array.from(pretestAt).sort((a, b) => a - b);
    S.counts = () => Object.assign({}, count);
    return S;
  }

  const RULE_TEXT = {
    confidence: 'Confidence rule: the estimate was clearly above or below the passing standard',
    'max-length': 'Maximum-length rule: the last item was reached',
    time: 'Run-out-of-time rule: the time limit was reached',
    pool: 'The item pool ran out (practice bank too small for the full exam length)',
  };

  return { DEFAULTS, GRID, config, prob, normInv, zFor, eap, addResponse, summarize, itemDifficulty, levelToDiff, band, rng, planPretest, domainTargets, createSession, RULE_TEXT };
}));
