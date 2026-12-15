'use strict';
// ms-template-v2 engine features (content/study-spa/index.html): progress carry-over (legacyStorage), knowledge-check grading,
// course vocabulary, Microsoft scaled-score note, "Read on Microsoft Learn" links and knowledge-check markup.
// The pure helpers are sliced out of the page (MS-V2-LOGIC block) and run in a vm sandbox, like tests/search-engine.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'content', 'study-spa', 'index.html'), 'utf8');
const course = require(path.join(root, 'course.config.js'));
function slice(from, to) {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `block not found: ${from}`);
  return html.slice(a, b);
}
const ctx = vm.createContext({});
vm.runInContext(slice('/* MS-V2-LOGIC-BEGIN', '/* MS-V2-LOGIC-END */') + '\nthis.L = { sbMigrateLegacyStorage, kcGrade, kcKey, sbVocab, sbScoring };', ctx);
const L = ctx.L;

function fakeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    dump: () => Object.fromEntries(m),
  };
}

test('legacyStorage: copies old keys to <prefix>_<to> when the new key is absent, keeps the old key, sets the flag', () => {
  const s = fakeStorage({ old_state: '{"progress":{"ch1":40}}', old_pq: '{"domains":{}}' });
  const w = L.sbMigrateLegacyStorage(s, 'ai103', [{ from: 'old_state', to: 'state' }, { from: 'old_pq', to: 'pq_stats' }]);
  assert.deepEqual([...w], ['ai103_state', 'ai103_pq_stats']);
  assert.deepEqual(s.dump(), {
    old_state: '{"progress":{"ch1":40}}', old_pq: '{"domains":{}}',
    ai103_state: '{"progress":{"ch1":40}}', ai103_pq_stats: '{"domains":{}}', ai103_migrated: '1',
  });
});

test('legacyStorage: never overwrites an existing new key; skips a missing old key', () => {
  const s = fakeStorage({ old_state: 'OLD', ai103_state: 'NEW' });
  const w = L.sbMigrateLegacyStorage(s, 'ai103', [{ from: 'old_state', to: 'state' }, { from: 'gone', to: 'pq_stats' }]);
  assert.equal(w.length, 0);
  assert.equal(s.getItem('ai103_state'), 'NEW');
  assert.equal(s.getItem('ai103_pq_stats'), null);
  assert.equal(s.getItem('old_state'), 'OLD');
  assert.equal(s.getItem('ai103_migrated'), '1');
});

test('legacyStorage: runs once (flag set), and does nothing without pairs', () => {
  const s = fakeStorage({ ai103_migrated: '1', old_state: 'OLD' });
  assert.equal(L.sbMigrateLegacyStorage(s, 'ai103', [{ from: 'old_state', to: 'state' }]).length, 0);
  assert.equal(s.getItem('ai103_state'), null);
  const e = fakeStorage({ old_state: 'OLD' });
  L.sbMigrateLegacyStorage(e, 'ai103', []);
  L.sbMigrateLegacyStorage(e, 'ai103', undefined);
  assert.deepEqual(e.dump(), { old_state: 'OLD' }, 'no flag and no copies without pairs');
  // A second run after a successful one changes nothing even if the old value changed.
  const t = fakeStorage({ old_state: 'v1' });
  L.sbMigrateLegacyStorage(t, 'p', [{ from: 'old_state', to: 'state' }]);
  t.setItem('old_state', 'v2'); t.removeItem('p_state');
  L.sbMigrateLegacyStorage(t, 'p', [{ from: 'old_state', to: 'state' }]);
  assert.equal(t.getItem('p_state'), null);
});

test('legacyStorage: malformed pairs are ignored, an empty string value is still copied', () => {
  const s = fakeStorage({ a: '' , p_x: 'keep' });
  L.sbMigrateLegacyStorage(s, 'p', [null, { from: '', to: 'state' }, { from: 'a' }, { from: 'p_x', to: 'x' }, { from: 'a', to: 'notes' }]);
  assert.equal(s.getItem('p_notes'), '');
  assert.equal(s.getItem('p_x'), 'keep');
  assert.equal(s.getItem('p_state'), null);
});

test('the page runs the carry-over before it reads saved state', () => {
  const call = html.indexOf('sbMigrateLegacyStorage(window.localStorage, COURSE.storagePrefix, COURSE.legacyStorage)');
  const read = html.indexOf("let state = JSON.parse(localStorage.getItem(COURSE.storagePrefix + '_state')");
  assert.ok(call > 0 && read > call);
  const m = /var COURSE = window\.COURSE = (\{.*?\});<\/script>/.exec(html);
  const pub = JSON.parse(m[1]);
  assert.deepEqual(pub.legacyStorage, (course.legacyStorage || []).filter((p) => p && p.from).map((p) => (p.toKey ? { from: p.from, toKey: p.toKey } : { from: p.from, to: p.to })));
});

test('knowledge-check grading: single letter and multi-answer (order-free, exact set)', () => {
  assert.equal(L.kcGrade('B', ['B']), true);
  assert.equal(L.kcGrade('B', 'B'), true);
  assert.equal(L.kcGrade('B', ['A']), false);
  assert.equal(L.kcGrade(['A', 'C'], ['C', 'A']), true);
  assert.equal(L.kcGrade(['A', 'C'], ['A']), false);
  assert.equal(L.kcGrade(['A', 'C'], ['A', 'C', 'D']), false);
});

test('vocabulary defaults to Domain/Objective and follows course.config.js vocab', () => {
  const d = L.sbVocab(undefined);
  assert.equal(d.domain, 'Domain'); assert.equal(d.domains, 'Domains'); assert.equal(d.objective, 'Objective'); assert.equal(d.objectivesLc, 'objectives');
  const m = L.sbVocab({ domain: 'Skill area', objective: 'Skill' });
  assert.equal(m.domains, 'Skill areas'); assert.equal(m.domainLc, 'skill area'); assert.equal(m.objectives, 'Skills');
  if (course.vocab && course.vocab.domain) {
    assert.ok(html.includes(`Exam <span data-course="vocabDomains">${L.sbVocab(course.vocab).domains}</span>`), 'sidebar uses the course vocabulary');
  }
});

test('scoring: percent by default, scaled adds 700/1000 defaults (isc2-template-v1: the sample course uses isc2)', () => {
  assert.equal(L.sbScoring({ passPct: 75 }).scaled, false);
  const s = L.sbScoring({ scoring: 'scaled', passPct: 75 });
  assert.equal(s.scaled, true); assert.equal(s.passScaled, 700); assert.equal(s.maxScaled, 1000);
  assert.ok(['scaled', 'isc2'].includes(course.exam.scoring));
  const results = slice('function pqShowResults', '// Score boxes');
  assert.match(results, /scaled score from 1 to \$\{SCORING\.maxScaled\}/);
  assert.match(results, /only a practice readiness line, not a predicted scaled score/);
  assert.match(html, /id="pq-results-scoring-note" hidden/);
});

test('Read on Microsoft Learn links and knowledge-check markup', () => {
  const c = vm.createContext({});
  vm.runInContext(slice('/* MS-V2-LOGIC-BEGIN', '/* MS-V2-LOGIC-END */') + slice('function sbEscHtml', '/*@@BEGIN KNOWLEDGE_CHECKS@@*/')
    + `\nvar KNOWLEDGE_CHECKS = { ch1: [[{ q: 'Pick <b>', opts: [['A', 'One'], ['B', 'Two']], ans: 'B', explain: 'Because.' }], [], [{ q: 'Pick two', opts: [['A','x'],['B','y'],['C','z']], ans: ['A','C'], explain: 'Both.' }]] };
this.R = { learnLinksHtml, kcBlockHtml };`, c);
  const links = c.R.learnLinksHtml([{ title: 'Doc <x>', url: 'https://learn.microsoft.com/a' }, { title: 'Bad', url: 'http://example.com' }, { title: 'JS', url: 'javascript:alert(1)' }]);
  assert.match(links, /Read on Microsoft Learn/);
  assert.match(links, /<a href="https:\/\/learn\.microsoft\.com\/a" target="_blank" rel="noopener noreferrer">Doc &lt;x&gt;<\/a>/);
  assert.doesNotMatch(links, /example\.com|javascript:/);
  assert.equal(c.R.learnLinksHtml(undefined), '');
  assert.equal(c.R.learnLinksHtml([]), '');
  const kc = c.R.kcBlockHtml('ch1', 0);
  assert.match(kc, /Check your understanding/);
  assert.match(kc, /<button type="button" class="kc-opt" data-letter="B" aria-pressed="false"/);
  assert.match(kc, /aria-live="polite"/);
  assert.match(kc, /Pick &lt;b&gt;/);
  assert.doesNotMatch(kc, /Check answer/, 'single-answer items grade on pick');
  assert.equal(c.R.kcBlockHtml('ch1', 1), '');
  assert.equal(c.R.kcBlockHtml('ch2', 0), '');
  assert.match(c.R.kcBlockHtml('ch1', 2), /Check answer/);
});

test('every inline script in index.html compiles', () => {
  const re = /<script>([\s\S]*?)<\/script>/g;
  let m, n = 0;
  while ((m = re.exec(html))) { new vm.Script(m[1]); n++; }
  assert.ok(n > 3);
});
