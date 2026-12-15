'use strict';
// isc2-template-v1 F1: computerized adaptive testing (content/study-spa/assets/cat-engine.js) and its Practice Exam wiring.
// The maths module is UMD, so it is required directly; page markup and helpers are read from index.html.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const spa = path.join(root, 'content', 'study-spa');
const Cat = require(path.join(spa, 'assets', 'cat-engine.js'));
const html = fs.readFileSync(path.join(spa, 'index.html'), 'utf8');
const course = require(path.join(root, 'course.config.js'));

function slice(from, to) {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `block not found: ${from}`);
  return html.slice(a, b);
}

const WEIGHTS = { D1: 16, D2: 10, D3: 13, D4: 13, D5: 13, D6: 12, D7: 13, D8: 10 };
/** Synthetic pool: n items spread over the domains, difficulties roughly normal (sd ~1.5) from a seeded generator. */
function pool(n, seed, domains) {
  const r = Cat.rng(seed), doms = domains || Object.keys(WEIGHTS), out = [];
  for (let i = 0; i < n; i++) out.push({ id: i, domain: doms[i % doms.length], b: (r() + r() + r() + r() - 2) * 1.7 });
  return out;
}
/** Run one simulated candidate of ability theta to the end; answers follow the Rasch probability. */
function simulate(items, theta, seed, config, weights) {
  const r = Cat.rng(seed);
  const s = Cat.createSession({ items, weights: weights || WEIGHTS, config, rng: r });
  let res = null;
  while (!res) {
    const c = s.next();
    if (!c) { res = s.result; break; }
    res = s.answer(r() < Cat.prob(theta, c.item.b));
  }
  return { res, s };
}
/** Feed a fixed answer pattern (fn(k) -> correct) and stop after `count` answers without an end rule firing. */
function feed(items, config, count, fn, seed) {
  const s = Cat.createSession({ items, weights: WEIGHTS, config, rng: Cat.rng(seed || 3) });
  for (let k = 0; k < count; k++) { assert.ok(s.next(), 'item available'); const r = s.answer(fn(k, s.current)); if (r) return { s, res: r }; }
  return { s, res: null };
}

test('EAP on a grid -4..4 step 0.05 with a N(0,1) prior; SE shrinks with more items', () => {
  assert.equal(Cat.GRID.length, 161);
  assert.equal(Cat.GRID[0], -4); assert.equal(Cat.GRID[160], 4); assert.equal(Cat.GRID[80], 0);
  const e0 = Cat.eap([]);
  assert.ok(Math.abs(e0.theta) < 1e-9 && Math.abs(e0.se - 1) < 0.01, 'prior only: mean 0, sd about 1');
  const up = Cat.eap([{ b: 0, correct: true }]), down = Cat.eap([{ b: 0, correct: false }]);
  assert.ok(up.theta > 0 && down.theta < 0 && Math.abs(up.theta + down.theta) < 1e-9, 'symmetric');
  const many = Cat.eap(Array.from({ length: 60 }, (_, i) => ({ b: 0, correct: i % 2 === 0 })));
  assert.ok(Math.abs(many.theta) < 0.05 && many.se < 0.3 && many.se < up.se);
  assert.ok(Math.abs(Cat.zFor(0.95) - 1.96) < 0.001);
  assert.ok(Math.abs(Cat.prob(1, 1) - 0.5) < 1e-12);
});

test('item difficulty: diff wins, then level 1/2/3 -> -1/0/+1, then vote share -> -ln(p/(1-p)) clipped, else 0', () => {
  assert.equal(Cat.itemDifficulty({ diff: 1.25, level: 1 }), 1.25);
  assert.equal(Cat.itemDifficulty({ diff: 9 }), 4, 'clamped to the grid');
  assert.equal(Cat.itemDifficulty({ level: 1 }), -1);
  assert.equal(Cat.itemDifficulty({ level: 2 }), 0);
  assert.equal(Cat.itemDifficulty({ level: 3 }), 1);
  assert.ok(Math.abs(Cat.itemDifficulty({ voteShare: 0.8 }) + Math.log(4)) < 1e-12, 'easy when most picked the key');
  assert.equal(Cat.itemDifficulty({ voteShare: 0.001 }), 2.5);
  assert.equal(Cat.itemDifficulty({ voteShare: 0.999 }), -2.5);
  assert.equal(Cat.itemDifficulty({}), 0);
  assert.equal(Cat.itemDifficulty({ level: 7 }), 0);
  assert.equal(Cat.levelToDiff(3), 1); assert.equal(Cat.levelToDiff('x'), undefined);
});

test('simulation: 300 candidates on a 600-item pool; theta -1 passes < 10%, theta +1 passes > 90%, most end within 100-150 items', () => {
  const items = pool(600, 11);
  let lowPass = 0, highPass = 0, inRange = 0;
  for (let k = 0; k < 150; k++) {
    const lo = simulate(items, -1, 1000 + k).res, hi = simulate(items, 1, 5000 + k).res;
    if (lo.pass) lowPass++;
    if (hi.pass) highPass++;
    for (const r of [lo, hi]) if (r.answered >= 100 && r.answered <= 150) inRange++;
  }
  assert.ok(lowPass / 150 < 0.10, `theta -1 pass rate ${lowPass / 150}`);
  assert.ok(highPass / 150 > 0.90, `theta +1 pass rate ${highPass / 150}`);
  assert.ok(inRange / 300 >= 0.9, `${inRange} of 300 ended within 100-150 items`);
});

test('end rule 1 (confidence): checked only after minItems; a clearly weak candidate stops at minItems and fails', () => {
  const items = pool(600, 12);
  const { s, res } = feed(items, {}, 150, () => false);
  assert.equal(res.rule, 'confidence');
  assert.equal(res.pass, false);
  assert.equal(res.answered, 100, 'not before minItems');
  assert.equal(res.operational, 75); assert.equal(res.pretest, 25);
  assert.ok(Math.abs(s.estimate.theta) > Cat.zFor(0.95) * s.estimate.se);
  const strong = feed(items, {}, 150, () => true).res;
  assert.equal(strong.rule, 'confidence'); assert.equal(strong.pass, true); assert.equal(strong.answered, 100);
});

test('end rule 2 (max length): a candidate at the passing point runs to maxItems', () => {
  // every item at the pass point, answers alternate right/wrong: the interval never clears the pass point
  const items = pool(600, 13).map((it) => Object.assign(it, { b: 0 }));
  const { res } = feed(items, {}, 150, (k) => k % 2 === 0);
  assert.equal(res.rule, 'max-length');
  assert.equal(res.answered, 150);
  assert.equal(res.pass, res.theta > 0);
});

test('end rule 3 (time): fewer than 75 operational + 25 pretest answered is an automatic fail, even when all correct', () => {
  const items = pool(600, 14);
  const cfg = { minItems: 120 }; // keep the confidence rule out of the way
  const a = feed(items, cfg, 99, () => true);
  assert.equal(a.res, null);
  const r = a.s.timeUp(180 * 60);
  assert.equal(r.rule, 'time'); assert.equal(r.pass, false); assert.equal(r.incomplete, true); assert.equal(r.answered, 99);
  // the same rule applies when an answer arrives after the time limit
  const b = feed(items, cfg, 30, () => true);
  const late = b.s.answer(true, 180 * 60 + 5);
  assert.equal(late.rule, 'time'); assert.equal(late.incomplete, true); assert.equal(late.pass, false);
});

test('end rule 3 (time): with enough items, pass only when the estimate stayed above the pass point for the last 75 scored items', () => {
  const items = pool(600, 15);
  const cfg = { minItems: 120 };
  const good = feed(items, cfg, 100, () => true);
  assert.equal(good.res, null);
  const g = good.s.timeUp(180 * 60);
  assert.equal(g.rule, 'time'); assert.equal(g.incomplete, false); assert.equal(g.pass, true);
  const bad = feed(items, cfg, 100, () => false).s.timeUp(180 * 60);
  assert.equal(bad.pass, false); assert.equal(bad.incomplete, false);
  // right first, then wrong: the running estimate falls below the pass point inside the last 75 scored items
  const lateRun = feed(items, cfg, 110, (k) => k < 15).s;
  assert.ok(lateRun.history.slice(-75).some((t) => t <= 0));
  const late = lateRun.timeUp(180 * 60);
  assert.equal(late.incomplete, false); assert.equal(late.pass, false);
  // the decision is exactly "every running estimate over the last 75 scored items was above passTheta"
  for (let seed = 1; seed <= 6; seed++) {
    const r = Cat.rng(seed), run = feed(items, cfg, 105, () => r() < 0.55, seed).s;
    assert.equal(run.timeUp(180 * 60).pass, run.history.slice(-75).every((t) => t > 0));
  }
});

test('pretest items: pretestItems random positions inside the first minItems, excluded from every estimate', () => {
  const items = pool(600, 16);
  const s = Cat.createSession({ items, weights: WEIGHTS, rng: Cat.rng(9) });
  const pos = s.pretestPositions();
  assert.equal(pos.length, 25);
  assert.ok(pos.every((p) => p >= 0 && p < 100));
  const r = Cat.rng(10);
  for (let k = 0; k < 100 && !s.ended; k++) { const c = s.next(); s.answer(c.pretest ? r() < 0.5 : k % 3 !== 0); }
  assert.equal(s.log.filter((x) => x.pretest).length, 25);
  assert.deepEqual(s.log.map((x, i) => (x.pretest ? i : -1)).filter((i) => i >= 0), pos);
  const op = s.log.filter((x) => !x.pretest);
  const e = Cat.eap(op);
  assert.ok(Math.abs(e.theta - s.estimate.theta) < 1e-9 && Math.abs(e.se - s.estimate.se) < 1e-9, 'estimate uses operational items only');
  // two runs with the same seed and operational answers but opposite pretest answers: same items, same estimate
  const run = (pre) => { const t = Cat.createSession({ items, weights: WEIGHTS, rng: Cat.rng(33) }); for (let k = 0; k < 100; k++) { const c = t.next(); t.answer(c.pretest ? pre : k % 3 !== 0); } return t; };
  const a = run(true), b = run(false);
  assert.deepEqual(a.log.map((x) => x.id), b.log.map((x) => x.id));
  assert.equal(a.estimate.theta, b.estimate.theta);
});

test('selection: first scored item aims at passTheta - 1.5; domain balance within +-2 of target in a 150-item deck', () => {
  const items = pool(600, 17);
  const s = Cat.createSession({ items, weights: WEIGHTS, rng: Cat.rng(4) });
  let first = s.next();
  while (first.pretest) { s.answer(true); first = s.next(); }
  const dom = items.filter((i) => i.domain === first.domain).map((i) => Math.abs(i.b + 1.5)).sort((a, b) => a - b);
  assert.ok(Math.abs(first.item.b + 1.5) <= dom[4] + 1e-12, 'one of the 5 closest to -1.5');
  for (let seed = 1; seed <= 5; seed++) {
    const { res, s: run } = feed(items, { minItems: 150 }, 150, (k) => k % 2 === 0, seed);
    assert.equal(res.answered, 150);
    const target = Cat.domainTargets(WEIGHTS, 150), got = run.counts();
    for (const d of Object.keys(WEIGHTS)) assert.ok(Math.abs(got[d] - target[d]) <= 2, `${d}: ${got[d]} vs ${target[d]}`);
  }
});

test('small pools: an empty domain borrows from the nearest-weight domain and the result says so; pool end is a result', () => {
  const items = pool(40, 18, ['D1', 'D2', 'D3']); // D4..D8 have no items
  const { res } = simulate(items, 0, 21, { minItems: 6, maxItems: 10, pretestItems: 2, minOperationalForResult: 4, minutes: 15 });
  assert.ok(res.borrowed.length > 0);
  assert.ok(res.borrowed.every((b) => ['D1', 'D2', 'D3'].includes(b.to) && !['D1', 'D2', 'D3'].includes(b.from)));
  const tiny = simulate(pool(5, 19, ['D1']), 0, 22, { minItems: 6, maxItems: 10, pretestItems: 2, minOperationalForResult: 4, minutes: 15 }).res;
  assert.equal(tiny.rule, 'pool'); assert.equal(tiny.answered, 5);
});

test('domain proficiency bands: Above / Below beyond half an SE from the pass point, else Near', () => {
  assert.equal(Cat.band(0.31, 0.6, 0), 'Above');
  assert.equal(Cat.band(0.29, 0.6, 0), 'Near');
  assert.equal(Cat.band(-0.29, 0.6, 0), 'Near');
  assert.equal(Cat.band(-0.31, 0.6, 0), 'Below');
  assert.equal(Cat.band(1.2, 0.4, 1), 'Near');
  const items = pool(600, 20);
  const { res } = feed(items, {}, 150, () => false);
  for (const d of Object.keys(WEIGHTS)) {
    const b = res.bands[d];
    assert.ok(b.n > 0);
    assert.equal(b.band, Cat.band(b.theta, b.se, 0));
    assert.equal(b.band, 'Below');
  }
});

test('Practice Exam UI: "Adaptive exam (CAT)" mode only when exam.mode is cat; one item at a time with no Previous, flag or review', () => {
  const screen = slice('<div id="cat-screen"', '<!-- isc2-template-v1: ADAPTIVE EXAM RESULT -->');
  assert.doesNotMatch(screen, /Previous|pqPrev|Flag|pq-qnav/i, 'no going back, no flag, no navigator');
  assert.match(screen, /id="cat-live"[^>]*role="status"[^>]*aria-live="polite"/, 'live region announces the item');
  assert.match(screen, /role="timer"/);
  assert.match(screen, /Breaks count against your time/);
  assert.match(screen, /<button type="button" class="btn btn-primary" id="cat-confirm"/);
  assert.match(html, /id="pq-qtype-cat" onclick="pqSetQuizType\('cat'\)" style="display:none">[\s\S]*?Adaptive exam \(CAT\)/);
  assert.match(slice('function catEnabled', '\n'), /COURSE\.exam\.mode === 'cat'/);
  assert.match(slice('function pqStart()', 'const isExam'), /pqState\.quizType === 'cat'[^\n]*catStart\(\)/);
  assert.match(slice('function catRender', 'function catPick'), /`Item \$\{n\}`/);
  assert.match(html, /<script src="assets\/cat-engine\.js"><\/script>/);
  assert.match(slice('function catHistoryKey', '\n'), /COURSE\.storagePrefix \+ '_cat_history'/);
  const m = /var COURSE = window\.COURSE = (\{.*?\});<\/script>/.exec(html);
  const pub = JSON.parse(m[1]);
  if (course.exam.mode === 'cat') {
    assert.equal(pub.exam.mode, 'cat');
    for (const k of ['minItems', 'maxItems', 'pretestItems', 'minutes', 'minOperationalForResult', 'confidence', 'passTheta']) assert.ok(Number.isFinite(pub.exam.cat[k]), k);
  }
});

test('saved attempt: date, result, rule, items, minutes, bands', () => {
  const ctx = vm.createContext({});
  vm.runInContext(slice('/* ISC2-LOGIC-BEGIN', '/* ISC2-LOGIC-END */') + '\nthis.L = { sbCatHistoryEntry };', ctx);
  const e = ctx.L.sbCatHistoryEntry({ pass: false, rule: 'time', answered: 99, seconds: 10800, bands: { A: { band: 'Near' }, B: { band: 'Below' } } }, '2027-01-02T10:00:00Z', (d) => 'Domain ' + d);
  assert.deepEqual(JSON.parse(JSON.stringify(e)), { date: '2027-01-02T10:00:00Z', result: 'FAIL', rule: 'time', items: 99, minutes: 180, bands: { 'Domain A': 'Near', 'Domain B': 'Below' } });
});
