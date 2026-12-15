'use strict';
// isc2-template-v1 F2: exam outline versions (meta.js `outlines`). Outline choice by date, weights, the Exam Domains table and
// "What changes on <date>" list, deck weights from the outline in force, and back-compat for a course without outlines.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const spa = path.join(root, 'content', 'study-spa');
const html = fs.readFileSync(path.join(spa, 'index.html'), 'utf8');
const meta = require(path.join(root, 'content', 'src', 'meta.js'));
const B = require(path.join(root, 'scripts', 'build-content.js'));

function slice(from, to, src) {
  const h = src || html;
  const a = h.indexOf(from), b = h.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `block not found: ${from}`);
  return h.slice(a, b);
}
const ctx = vm.createContext({});
vm.runInContext(slice('/* ISC2-LOGIC-BEGIN', '/* ISC2-LOGIC-END */') + '\nthis.L = { sbActiveOutline, sbOutlineWeights, sbOutlineDomainName };', ctx);
const L = ctx.L;
const coursePub = (h) => JSON.parse(/var COURSE = window\.COURSE = (\{.*?\});<\/script>/.exec(h)[1]);

const OUT = [
  { id: '2027', label: 'New', effective: '2027-04-15', weights: { '1.0': 40, '2.0': 60 }, domainNames: { '2.0': 'Renamed' } },
  { id: '2024', label: 'Old', effective: '2024-04-15', until: '2027-04-14', weights: { '1.0': 45, '2.0': 55 } },
];

test('outline choice: newest effective on or before the exam date; no date = today; before all = the earliest', () => {
  assert.equal(L.sbActiveOutline(OUT, '2027-04-14', '2026-12-15').id, '2024');
  assert.equal(L.sbActiveOutline(OUT, '2027-04-15', '2026-12-15').id, '2027');
  assert.equal(L.sbActiveOutline(OUT, '2030-01-01', '2026-12-15').id, '2027');
  assert.equal(L.sbActiveOutline(OUT, '', '2026-12-15').id, '2024', 'no exam date: the outline in force today');
  assert.equal(L.sbActiveOutline(OUT, '', '2027-05-01').id, '2027');
  assert.equal(L.sbActiveOutline(OUT, 'not a date', '2027-05-01').id, '2027');
  assert.equal(L.sbActiveOutline(OUT, '2020-01-01', '2026-12-15').id, '2024', 'before every outline: the earliest');
  assert.equal(L.sbActiveOutline([], '2027-01-01', '2026-12-15'), null);
  assert.equal(L.sbActiveOutline(undefined, '2027-01-01', '2026-12-15'), null);
});

test('deck weights by domain name from the outline in force; domain name override from domainNames', () => {
  const doms = [{ id: '1.0', name: 'Net' }, { id: '2.0', name: 'Sec' }];
  assert.deepEqual({ ...L.sbOutlineWeights(OUT[0], doms) }, { Net: 40, Sec: 60 });
  assert.deepEqual({ ...L.sbOutlineWeights(OUT[1], doms) }, { Net: 45, Sec: 55 });
  assert.equal(L.sbOutlineWeights(null, doms), null);
  assert.equal(L.sbOutlineDomainName(OUT[0], doms[1]), 'Renamed');
  assert.equal(L.sbOutlineDomainName(OUT[1], doms[1]), 'Sec');
  assert.equal(L.sbOutlineDomainName(OUT[0], doms[0]), 'Net');
  // the page wiring: practice exam and adaptive decks take pqDeckWeights(), which falls back to the meta.js pct weights
  assert.match(slice('function pqDeckWeights', '\n'), /sbOutlineWeights\(sbCurrentOutline\(\), COURSE\.domains\) \|\| PQ_DOMAIN_WEIGHTS/);
  assert.match(html, /pqWeightedSample\(QUIZ_BANK, Math\.min\(PQ_EXAM_MAX_Q, QUIZ_BANK\.length\), pqDeckWeights\(\)\)/);
  assert.match(slice('function catStart', 'function catTick'), /weights: pqDeckWeights\(\)/);
});

test('sample course outlines: every weight set covers each domain and sums to 100; sorted by date', () => {
  if (!meta.outlines) return;
  const ids = meta.domains.map((d) => d.id);
  for (const o of meta.outlines) {
    assert.deepEqual(Object.keys(o.weights).sort(), [...ids].sort(), o.id);
    assert.ok(Math.abs(Object.values(o.weights).reduce((a, b) => a + b, 0) - 100) < 0.01, `${o.id} sums to 100`);
    assert.match(o.effective, /^\d{4}-\d{2}-\d{2}$/);
  }
  const eff = B.outlines.map((o) => o.effective);
  assert.deepEqual(eff, [...eff].sort());
  assert.deepEqual(coursePub(html).outlines, JSON.parse(JSON.stringify(B.outlines)));
});

test('Exam Domains page: a weights column per outline and a "What changes on <date>" list with the source link', () => {
  const h = B.outlinesHtml();
  if (!meta.outlines) { assert.equal(h, ''); return; }
  assert.ok(html.includes('id="outlines-card"'));
  for (const o of meta.outlines) {
    assert.ok(h.includes(`<th scope="col" data-outline="${o.id}">`), `${o.id} column`);
    for (const d of meta.domains) assert.match(h, new RegExp(`<td data-outline="${o.id}">${o.weights[d.id]}%</td>`));
    if (o.changes) {
      assert.ok(h.includes(`What changes on ${B.fmtDate(o.effective)}`));
      const esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      for (const [obj, text] of Object.entries(o.changes)) assert.ok(h.includes(`${obj}</strong>: ${esc(text)}</li>`), obj);
      if (o.source) assert.ok(h.includes(`href="${o.source}" target="_blank" rel="noopener noreferrer"`));
    }
  }
  assert.equal(B.fmtDate('2027-04-15'), '15 April 2027');
  assert.match(h, /id="outline-status" role="status" aria-live="polite"/);
  // the page script highlights the outline in force and applies domain renames
  const apply = slice('function sbApplyOutline', 'function sbIsc2Init');
  assert.match(apply, /classList\.toggle\('outline-active', on\)/);
  assert.match(apply, /\[data-domain-name\]/);
  assert.match(html, /id="set-exam-date" onchange="setSetting\('examDate', this\.value\)"/);
  assert.match(slice('const SETTINGS_DEFAULTS', '};'), /examDate:\s*''/);
});

// ---------------------------------------------------------------- builds on a throwaway copy
function tmpCourse(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isc2-outline-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cp = (rel) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.cpSync(path.join(root, rel), path.join(dir, rel), { recursive: true }); };
  ['course.config.js', 'content/src', 'content/study-spa/index.html', 'content/study-spa/labs.js', 'db/seeds.sql', 'index.html', 'scripts/build-content.js'].forEach(cp);
  return dir;
}
const build = (dir) => spawnSync(process.execPath, [path.join(dir, 'scripts', 'build-content.js')], { cwd: dir, encoding: 'utf8' });
const metaWith = (dir, expr) => fs.writeFileSync(path.join(dir, 'content', 'src', 'meta.js'), `const m = require('${path.join(root, 'content', 'src', 'meta.js').replace(/\\/g, '/')}');\nmodule.exports = Object.assign({}, m, ${expr});\n`);

test('build: changes list and CISSP-style fractional weights (13.6 + 12 + ... = 100) render; bad weights fail the build', (t) => {
  const dir = tmpCourse(t);
  const ids = meta.domains.map((d) => d.id);
  const w = (a) => Object.fromEntries(ids.map((id, i) => [id, i === 0 ? a : (100 - a) / (ids.length - 1)])); // any number of domains
  metaWith(dir, `{ outlines: [
    { id: 'b', label: 'Later <outline>', effective: '2027-04-15', domainNames: { '${ids[0]}': 'New & improved' }, weights: ${JSON.stringify(w(13.6))}, changes: { '9.9': 'Adds <b>this</b>' }, source: 'https://example.org/x' },
    { id: 'a', label: 'Earlier', effective: '2024-04-15', weights: ${JSON.stringify(w(16))} } ] }`);
  const r = build(dir);
  assert.equal(r.status, 0, r.stderr);
  const h = fs.readFileSync(path.join(dir, 'content', 'study-spa', 'index.html'), 'utf8');
  const card = slice('<div class="card outlines-card"', '<div class="section-title">', h);
  assert.ok(card.indexOf('data-outline="a"') < card.indexOf('data-outline="b"'), 'columns in date order');
  assert.match(card, /Later &lt;outline&gt;/);
  assert.match(card, /<td data-outline="b">13\.6%<\/td>/);
  assert.match(card, /What changes on 15 April 2027/);
  assert.match(card, /is renamed: [^<]+ becomes New &amp; improved\./);
  assert.match(card, /weight: 16% becomes 13\.6%\./);
  assert.match(card, /Objective 9\.9<\/strong>: Adds &lt;b&gt;this&lt;\/b&gt;/);
  assert.match(card, /<a href="https:\/\/example\.org\/x" target="_blank" rel="noopener noreferrer">Source: Later &lt;outline&gt;<\/a>/);
  assert.deepEqual(coursePub(h).outlines.map((o) => o.id), ['a', 'b']);
  for (const bad of [`{ outlines: [{ id: 'x', label: 'X', effective: '2024-04-15', weights: ${JSON.stringify(Object.assign(w(10), { [ids[1]]: w(10)[ids[1]] - 1 }))} }] }`, // sums to 99
    `{ outlines: [{ id: 'x', label: 'X', effective: '15/04/2024', weights: ${JSON.stringify(w(50))} }] }`,
    `{ outlines: [{ id: 'x', label: 'X', effective: '2024-04-15', weights: { '${ids[0]}': 100 } }] }`]) {
    metaWith(dir, bad);
    assert.notEqual(build(dir).status, 0, `rejects ${bad}`);
  }
});

test('build: a course without outlines (and without the other isc2 settings) gets none of the new markup or COURSE keys', (t) => {
  const dir = tmpCourse(t);
  metaWith(dir, '{ outlines: undefined }');
  fs.appendFileSync(path.join(dir, 'course.config.js'), `
delete module.exports.isc2; delete module.exports.links; delete module.exports.certification;
module.exports.exam = Object.assign({}, module.exports.exam, { scoring: 'scaled' }); delete module.exports.exam.mode; delete module.exports.exam.cat;
`);
  const r = build(dir);
  assert.equal(r.status, 0, r.stderr);
  const h = fs.readFileSync(path.join(dir, 'content', 'study-spa', 'index.html'), 'utf8');
  const gen = h.slice(h.indexOf('<!--@@BEGIN domains@@-->'), h.indexOf('<!--@@END domains@@-->'));
  for (const marker of ['outlines-card', 'data-outline', 'data-domain-name', 'What changes on']) assert.ok(!gen.includes(marker), `no ${marker}`);
  const pub = coursePub(h);
  for (const k of ['outlines', 'domains', 'isc2', 'links', 'certification']) assert.equal(pub[k], undefined, `no COURSE.${k}`);
  assert.equal(pub.exam.mode, undefined);
  assert.ok(!/journey: 'Certification Journey'/.test(h), 'no journey title');
  for (const d of meta.domains) assert.ok(gen.includes(`<div class="domain-name">${d.id} ${d.name}</div>`), 'plain domain names as before');
});
