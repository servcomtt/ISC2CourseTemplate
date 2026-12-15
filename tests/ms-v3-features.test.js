'use strict';
// ms-template-v3 engine features: legacyStorage toKey, topic block pass-through, topic code samples + walkthrough,
// flashcard notes / learnModule, skill-area weight ranges, Hands-on on Microsoft Learn card, commonly confused numbers,
// seed lab titles, course-owned question-images.json and quiz.rebalanceOptions.
// Page helpers are sliced out of index.html (MS-V2-LOGIC / MS-V3-RENDER blocks) and run in a vm sandbox; build behaviour
// is checked by running scripts/build-content.js on a throwaway copy of the course in the OS temp folder.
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
const course = require(path.join(root, 'course.config.js'));
const B = require(path.join(root, 'scripts', 'build-content.js')); // exports helpers, builds nothing when required

function slice(from, to) {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `block not found: ${from}`);
  return html.slice(a, b);
}
const ctx = vm.createContext({});
vm.runInContext(slice('/* MS-V2-LOGIC-BEGIN', '/* MS-V2-LOGIC-END */')
  + slice('function sbEscHtml', '\n') + '\n'
  + slice('/* MS-V3-RENDER-BEGIN', '/* MS-V3-RENDER-END */')
  + '\nthis.L = { sbMigrateLegacyStorage, topicBlockHtml, topicCodeHtml, codeExplainItems, fcExtraHtml };', ctx);
const L = ctx.L;

function fakeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, dump: () => Object.fromEntries(m) };
}

// ---------------------------------------------------------------- 2. legacyStorage toKey
test('legacyStorage: { from, toKey } writes the full key (e.g. the engine settings key); { from, to } still prefixes', () => {
  const s = fakeStorage({ dsb_settings: '{"theme":"dark"}', old_state: 'S' });
  const w = L.sbMigrateLegacyStorage(s, 'ai103', [{ from: 'dsb_settings', toKey: 'sx_settings' }, { from: 'old_state', to: 'state' }]);
  assert.deepEqual([...w], ['sx_settings', 'ai103_state']);
  assert.equal(s.getItem('sx_settings'), '{"theme":"dark"}');
  assert.equal(s.getItem('dsb_settings'), '{"theme":"dark"}', 'old key kept');
  // existing target is never overwritten; toKey equal to from is a no-op
  const t = fakeStorage({ a: '1', sx_settings: 'mine' });
  assert.equal(L.sbMigrateLegacyStorage(t, 'p', [{ from: 'a', toKey: 'sx_settings' }, { from: 'a', toKey: 'a' }]).length, 0);
  assert.equal(t.getItem('sx_settings'), 'mine');
  // toKey wins over to
  const u = fakeStorage({ a: '1' });
  L.sbMigrateLegacyStorage(u, 'p', [{ from: 'a', to: 'x', toKey: 'full' }]);
  assert.equal(u.getItem('full'), '1'); assert.equal(u.getItem('p_x'), null);
});

test('the engine settings key is sx_settings (documented for legacyStorage toKey)', () => {
  assert.match(html, /const SETTINGS_KEY = 'sx_settings';/);
  assert.match(fs.readFileSync(path.join(root, 'docs', 'TEMPLATE.md'), 'utf8'), /sx_settings/);
});

test('build: legacyStorage pairs keep { from, to } and pass { from, toKey } through', () => {
  const m = /var COURSE = window\.COURSE = (\{.*?\});<\/script>/.exec(html);
  const pub = JSON.parse(m[1]);
  assert.deepEqual(pub.legacyStorage, B.legacyPairs());
});

// ---------------------------------------------------------------- 7. topic block pass-through
test('topic renderer passes top-level ul/ol/figure/table/div/pre/h4/h5/blockquote through and wraps the rest in <p>', () => {
  for (const tag of ['ul', 'ol', 'figure', 'table', 'div', 'pre', 'h4', 'h5', 'blockquote']) {
    const p = `<${tag} class="x">y</${tag}>`;
    assert.equal(L.topicBlockHtml(p), p, tag);
    assert.equal(L.topicBlockHtml('  ' + p), '  ' + p, tag + ' with leading space');
  }
  assert.equal(L.topicBlockHtml('Plain <strong>text</strong>'), '<p>Plain <strong>text</strong></p>');
  assert.equal(L.topicBlockHtml('<strong>Bold</strong> start'), '<p><strong>Bold</strong> start</p>');
  assert.equal(L.topicBlockHtml('<h3>x</h3>'), '<p><h3>x</h3></p>', 'h3 is the topic title level; not passed through');
  assert.equal(L.topicBlockHtml('<preface>'), '<p><preface></p>', 'tag name must end');
  assert.match(slice('function renderTopics', '// ===== READ ON'), /t\.paragraphs\.map\(topicBlockHtml\)/);
});

// ---------------------------------------------------------------- 8. code samples
test('topic code: escaped monospace block with language label, copy button and scroll; nothing without code', () => {
  const h = L.topicCodeHtml({ code: 'if a < b:\n    print("<x>")' }, 'ch1-0');
  assert.match(h, /<pre class="topic-code" id="code-ch1-0" tabindex="0"/);
  assert.match(h, /<code class="language-python">if a &lt; b:\n    print\(&quot;&lt;x&gt;&quot;\)<\/code>/);
  assert.match(h, /<span class="topic-code-lang">Python<\/span>/);
  assert.match(h, /<button type="button" class="btn btn-outline topic-code-copy"[^>]*onclick="sbCopyCode\('code-ch1-0', this\)">Copy<\/button>/);
  assert.match(h, /role="status" aria-live="polite"/);
  assert.doesNotMatch(h, /Walk through the code/);
  assert.equal(L.topicCodeHtml({}, 'x'), '');
  assert.equal(L.topicCodeHtml({ code: '   ' }, 'x'), '');
  assert.equal(L.topicCodeHtml(undefined, 'x'), '');
  const ps = L.topicCodeHtml({ code: 'Get-Item .', codeLang: 'powershell' }, 'c');
  assert.match(ps, /language-powershell/); assert.match(ps, /PowerShell/);
  const odd = L.topicCodeHtml({ code: 'x', codeLang: 'My"Lang<' }, 'c');
  assert.doesNotMatch(odd, /My"Lang</); assert.match(odd, /language-mylang/);
  assert.match(html, /\.topic-code \{[^}]*overflow-x: auto[^}]*white-space: pre[^}]*monospace/);
  assert.match(html, /function sbCopyCode\(id, btn\)/);
});

test('topic code walkthrough: { line, text } and plain strings (entry i = line i + 1), escaped, `code` spans', () => {
  const objs = L.topicCodeHtml({ code: 'a\nb\nc', codeExplain: [{ line: 3, text: 'Calls `run()` <now>' }, { line: 1, text: 'Start' }] }, 'k');
  assert.match(objs, /Walk through the code/);
  assert.match(objs, /<li><span class="code-line">Line 3<\/span> Calls <code>run\(\)<\/code> &lt;now&gt;<\/li>/);
  assert.match(objs, /<li><span class="code-line">Line 1<\/span> Start<\/li>/);
  const strs = L.topicCodeHtml({ code: 'a\nb', codeExplain: ['First line', 'Second line'] }, 'k');
  assert.match(strs, /Line 1<\/span> First line.*Line 2<\/span> Second line/s);
  assert.deepEqual(JSON.parse(JSON.stringify(L.codeExplainItems([{ text: 'no line' }, '', null, 5, { line: 2, text: 'ok' }]))), [{ line: null, text: 'no line' }, { line: 2, text: 'ok' }]);
  assert.match(L.topicCodeHtml({ code: 'x', codeExplain: [{ text: 'Unnumbered' }] }, 'k'), /<li>Unnumbered<\/li>/);
});

// ---------------------------------------------------------------- 10. flashcard backs
test('flashcard back: notes and learnModule (https only), escaped; page and build markup agree', () => {
  const card = { term: 'T', def: 'D', notes: 'Note <b> & "q"', learnModule: { title: 'Mod <1>', url: 'https://learn.microsoft.com/training/modules/x/' } };
  const h = L.fcExtraHtml(card);
  assert.match(h, /<p class="fc-notes">Note &lt;b&gt; &amp; &quot;q&quot;<\/p>/);
  assert.match(h, /<a href="https:\/\/learn\.microsoft\.com\/training\/modules\/x\/" target="_blank" rel="noopener noreferrer" onclick="event\.stopPropagation\(\)">Mod &lt;1&gt;<\/a>/);
  assert.equal(h, B.fcExtraHtml(card), 'index.html fcExtraHtml and build-content.js fcExtraHtml give the same markup');
  assert.equal(L.fcExtraHtml({ term: 'T', def: 'D' }), '');
  assert.equal(L.fcExtraHtml({ learnModule: { title: 'x', url: 'javascript:alert(1)' } }), '');
  assert.equal(B.fcExtraHtml({ learnModule: { title: 'x', url: 'http://example.com' } }), '');
  assert.match(slice('function updateCard', 'function nextCard'), /extra\.innerHTML = fcExtraHtml\(cards\[idx\]\)/);
});

test('sample course: rich flashcard chapter has the extra slot, plain chapters keep the v2 markup', () => {
  for (const c of meta.chapters) {
    const d = require(path.join(root, 'content', 'src', c.id + '.js'));
    const rich = d.flashcards.some((f) => f.notes || f.learnModule);
    assert.equal(html.includes(`id="fc-${c.id}-extra"`), rich, c.id);
  }
});

// ---------------------------------------------------------------- 3. weight ranges
test('skill-area weight ranges: learners see range, pct still drives the exam maths', () => {
  assert.equal(B.weightLabel({ pct: 28, range: '25–30%' }), '25–30%');
  assert.equal(B.weightLabel({ pct: 28, range: '25-30' }), '25-30%');
  assert.equal(B.weightLabel({ pct: 45 }), '45%');
  assert.equal(B.weightLabel({ pct: 45, range: ' ' }), '45%');
  const m = /const PQ_DOMAIN_WEIGHTS = (\{.*\});/.exec(html);
  assert.deepEqual(JSON.parse(m[1]), Object.fromEntries(meta.domains.map((d) => [d.name, d.pct])));
  const lab = JSON.parse(/const PQ_DOMAIN_WEIGHT_LABELS = (\{.*\});/.exec(html)[1]);
  for (const d of meta.domains) {
    assert.equal(lab[d.name], B.weightLabel(d));
    assert.ok(html.includes(`— ${B.weightLabel(d)} of exam</span>`), `${d.name} accordion label`);
  }
  assert.ok(html.includes(`<span data-course="weightsSummary">${meta.domains.map((d) => `${d.name} ${B.weightLabel(d)}`).join(', ')}</span>`));
  assert.match(html, /PQ_DOMAIN_WEIGHT_LABELS\[topic\]\) \|\| \(PQ_DOMAIN_WEIGHTS\[topic\] \+ '%'\)/);
});

// ---------------------------------------------------------------- 9. learnLabs card
test('chapter learnLabs: "Hands-on on Microsoft Learn" card, https only, optional minutes', () => {
  const c = { id: 'chX', learnLabs: [{ title: 'Lab <1>', url: 'https://learn.microsoft.com/a', minutes: 30 }, { title: 'Bad', url: 'http://x.com' }, { title: 'JS', url: 'javascript:1' }, { title: 'No min', url: 'https://learn.microsoft.com/b' }] };
  const h = B.learnLabsHtml(c);
  assert.match(h, /id="learnlabs-chX"/);
  // isc2-template-v1: course.config.js links.labsLabel replaces the default heading
  const label = (course.links && course.links.labsLabel) || 'Hands-on on Microsoft Learn';
  assert.ok(h.includes(label.replace(/&/g, '&amp;')), label);
  assert.match(h, /<a href="https:\/\/learn\.microsoft\.com\/a" target="_blank" rel="noopener noreferrer">Lab &lt;1&gt;<\/a> <span class="ll-min">\(about 30 min\)<\/span>/);
  assert.match(h, /learn\.microsoft\.com\/b" target="_blank" rel="noopener noreferrer">No min<\/a><\/li>/);
  assert.doesNotMatch(h, /x\.com|javascript:/);
  assert.equal(B.learnLabsHtml({ id: 'c', learnLabs: [] }), '');
  assert.equal(B.learnLabsHtml({ id: 'c', learnLabs: [{ title: 'x', url: 'http://x' }] }), '');
  for (const mc of meta.chapters) {
    const d = require(path.join(root, 'content', 'src', mc.id + '.js'));
    assert.equal(html.includes(`id="learnlabs-${mc.id}"`), !!(d.learnLabs && d.learnLabs.length), mc.id);
  }
});

// ---------------------------------------------------------------- 11. commonly confused
test('numbersConfused: "Commonly confused" table in the chapter card and under the combined Numbers to know', () => {
  const h = B.confusedHtml([{ ch: ['ch1'], a: 'A <1>', b: 'B', tip: 'Tip' }], true, 'confused-t');
  assert.match(h, /<h4 class="confused-title" id="confused-t">Commonly confused<\/h4>/);
  assert.match(h, /<th scope="col">Chapter<\/th><th scope="col">This<\/th><th scope="col">Not to be confused with<\/th><th scope="col">How to tell them apart<\/th>/);
  assert.match(h, /<strong>A &lt;1&gt;<\/strong>/);
  assert.equal(B.confusedHtml([], true, 'x'), '');
  // This course: chapter exports plus the optional course-level content/src/numbers_confused.js.
  const f = path.join(root, 'content', 'src', 'numbers_confused.js');
  const courseList = fs.existsSync(f) ? require(f) : [];
  const has = (id) => !!((require(path.join(root, 'content', 'src', id + '.js')).numbersConfused || []).length
    || courseList.some((x) => [].concat(x.ch || []).includes(id)));
  const any = meta.chapters.some((c) => has(c.id)) || courseList.length > 0;
  assert.equal(html.includes('id="confused-all"'), any);
  if (any) assert.ok(html.indexOf('id="confused-all"') > html.indexOf('id="numbers-all"'), 'listed under the combined Numbers to know');
  for (const c of meta.chapters) assert.equal(html.includes(`id="confused-${c.id}"`), has(c.id), c.id);
});

// ---------------------------------------------------------------- 4. seed lab titles
test('seed lab titles drop a leading emoji only', () => {
  assert.equal(B.seedLabTitle('🎯 Match the Service'), 'Match the Service');
  assert.equal(B.seedLabTitle('✏️ Security Terms'), 'Security Terms');
  assert.equal(B.seedLabTitle('🧑‍💻 Build it'), 'Build it');
  assert.equal(B.seedLabTitle('🇺🇸 Flags'), 'Flags');
  assert.equal(B.seedLabTitle('Match the ports'), 'Match the ports');
  assert.equal(B.seedLabTitle('Lab 1: Deploy'), 'Lab 1: Deploy');
  assert.equal(B.seedLabTitle('🎯'), '🎯', 'an emoji-only title is kept');
});

// ---------------------------------------------------------------- build runs on a throwaway copy
function tmpCourse(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ms-v3-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cp = (rel) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.cpSync(path.join(root, rel), path.join(dir, rel), { recursive: true }); };
  ['course.config.js', 'content/src', 'content/study-spa/index.html', 'content/study-spa/labs.js', 'db/seeds.sql', 'index.html', 'scripts/build-content.js'].forEach(cp);
  return dir;
}
const build = (dir) => spawnSync(process.execPath, [path.join(dir, 'scripts', 'build-content.js')], { cwd: dir, encoding: 'utf8' });
const withChapter = (dir, id, extra) => {
  fs.renameSync(path.join(dir, 'content', 'src', id + '.js'), path.join(dir, 'content', 'src', id + '-base.js'));
  fs.writeFileSync(path.join(dir, 'content', 'src', id + '.js'), `module.exports = Object.assign({}, require('./${id}-base.js'), ${extra});\n`);
};
const quizOf = (dir) => {
  const h = fs.readFileSync(path.join(dir, 'content', 'study-spa', 'index.html'), 'utf8');
  const a = h.indexOf('/*@@BEGIN quizzes@@*/'), b = h.indexOf('/*@@END quizzes@@*/');
  const c = vm.createContext({}); vm.runInContext(h.slice(a, b).replace('const quizzes', 'this.quizzes'), c);
  return JSON.parse(JSON.stringify(c.quizzes));
};
const FOUR = `{ quiz: [0, 1, 2, 3].map((i) => ({ q: 'Q' + i + '?', opts: ['right' + i, 'w1', 'w2', 'w3'], ans: 0, topicIdx: 0, exp: 'Explanation number ' + i })) }`;

test('build: chapter-quiz options are rebalanced by default, kept as authored with quiz.rebalanceOptions: false', (t) => {
  const on = tmpCourse(t);
  fs.appendFileSync(path.join(on, 'course.config.js'), '\ndelete module.exports.quiz;\n'); // default, whatever the course sets
  withChapter(on, 'ch1', FOUR);
  assert.equal(build(on).status, 0);
  const qa = quizOf(on).ch1;
  assert.notDeepEqual(qa.map((q) => q.ans), [0, 0, 0, 0], 'default: rebalanced');
  qa.forEach((q, i) => assert.equal(q.opts[q.ans], 'right' + i, 'key follows its option'));
  const off = tmpCourse(t);
  withChapter(off, 'ch1', FOUR);
  fs.appendFileSync(path.join(off, 'course.config.js'), '\nmodule.exports.quiz = { rebalanceOptions: false };\n');
  assert.equal(build(off).status, 0);
  const qb = quizOf(off).ch1;
  assert.deepEqual(qb.map((q) => q.ans), [0, 0, 0, 0]);
  assert.deepEqual(qb[2].opts, ['right2', 'w1', 'w2', 'w3']);
});

test('build: content/src/question-images.json fills question_images.js; quiz_data_full.js entries still merge in', (t) => {
  const dir = tmpCourse(t);
  const qi = path.join(dir, 'content', 'study-spa', 'question_images.js');
  fs.rmSync(path.join(dir, 'content', 'src', 'question-images.json'), { force: true }); // a course may ship its own
  assert.equal(build(dir).status, 0);
  assert.match(fs.readFileSync(qi, 'utf8'), /^const QUESTION_IMAGES = \{\};/, 'no json: empty map as before');
  fs.writeFileSync(path.join(dir, 'content', 'src', 'question-images.json'), JSON.stringify({ _comment: 'ignored', 1002: ['q2_img0.png', 'quiz_images/q2_img1.png'], 1007: 'diagrams/q7.svg' }));
  const r = build(dir);
  assert.equal(r.status, 0, r.stderr);
  const c = vm.createContext({});
  vm.runInContext(fs.readFileSync(qi, 'utf8') + `\nvar I = { "1009": ["quiz_images/q9.png"], "1007": ["quiz_images/override.png"] };
if (typeof QUESTION_IMAGES !== "undefined") { Object.keys(I).forEach(function (k) { QUESTION_IMAGES[k] = I[k]; }); }
this.Q = QUESTION_IMAGES;`, c);
  assert.deepEqual(JSON.parse(JSON.stringify(c.Q)), {
    1002: ['quiz_images/q2_img0.png', 'quiz_images/q2_img1.png'],
    1007: ['quiz_images/override.png'],
    1009: ['quiz_images/q9.png'],
  });
  for (const bad of [{ 1: ['../secret.png'] }, { 1: ['/abs.png'] }, { 1: ['https://x.com/a.png'] }, { 1: ['a.png" onerror="x'] }, { abc: ['a.png'] }, ['a.png']]) {
    fs.writeFileSync(path.join(dir, 'content', 'src', 'question-images.json'), JSON.stringify(bad));
    assert.notEqual(build(dir).status, 0, `rejects ${JSON.stringify(bad)}`);
  }
});

test('build: seeds keep a lab title without an emoji whole', (t) => {
  const c = meta.chapters.find((x) => (require(path.join(root, 'content', 'src', x.id + '.js')).labs || []).length);
  if (!c) return;
  const lab = require(path.join(root, 'content', 'src', c.id + '.js')).labs[0];
  const dir = tmpCourse(t);
  withChapter(dir, c.id, `{ labs: require('./${c.id}-base.js').labs.map((l, i) => Object.assign({}, l, { title: i === 0 ? 'Plain title without emoji' : l.title })) }`);
  assert.equal(build(dir).status, 0);
  const seeds = fs.readFileSync(path.join(dir, 'db', 'seeds.sql'), 'utf8');
  assert.ok(seeds.includes(`'${lab.id.replace(/'/g, "''")}', 'Plain title without emoji'`), 'title kept whole');
});

test('build: a course with none of the v3 fields renders none of the v3 markup', (t) => {
  const dir = tmpCourse(t);
  fs.rmSync(path.join(dir, 'content', 'src', 'numbers_confused.js'), { force: true });
  for (const id of meta.chapters.map((c) => c.id)) {
    withChapter(dir, id, `(() => { const b = require('./${id}-base.js'); return {
      numbersConfused: undefined, learnLabs: undefined,
      flashcards: b.flashcards.map(({ term, def }) => ({ term, def })),
      topics: b.topics.map(({ code, codeLang, codeExplain, ...rest }) => rest) }; })()`);
  }
  fs.writeFileSync(path.join(dir, 'content', 'src', 'meta.js'), `const m = require('${path.join(root, 'content', 'src', 'meta.js').replace(/\\/g, '/')}');
module.exports = Object.assign({}, m, { domains: m.domains.map(({ range, ...d }) => d) });\n`);
  const r = build(dir);
  assert.equal(r.status, 0, r.stderr);
  const h = fs.readFileSync(path.join(dir, 'content', 'study-spa', 'index.html'), 'utf8');
  const gen = h.slice(h.indexOf('<!--@@BEGIN domains@@-->'), h.indexOf('<!--@@END chapters@@-->'));
  for (const marker of ['learnlabs-', 'confused-', '-extra"', 'fc-rich', 'topic-code']) assert.ok(!gen.includes(marker), `no ${marker}`);
  assert.deepEqual(JSON.parse(/const PQ_DOMAIN_WEIGHT_LABELS = (\{.*\});/.exec(h)[1]), Object.fromEntries(meta.domains.map((d) => [d.name, `${d.pct}%`])));
  for (const d of meta.domains) assert.ok(h.includes(`— ${d.pct}% of exam</span>`), `${d.name} shows pct`);
  assert.ok(h.includes(`data-course="weightsSummary">${meta.domains.map((d) => `${d.name} ${d.pct}%`).join(', ')}<`));
});
