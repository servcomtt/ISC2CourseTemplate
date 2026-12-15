'use strict';
// isc2-template-v1 F3 + F5 + question fields: "Think like a manager" callouts, qualifier highlighting (escaping first, so no HTML
// injection), the Manager-style practice filter, level/diff/manager/obj in the practice bank, ISC2 result wording and the
// configurable further-reading labels.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const spa = path.join(root, 'content', 'study-spa');
const html = fs.readFileSync(path.join(spa, 'index.html'), 'utf8');
const B = require(path.join(root, 'scripts', 'build-content.js'));

function slice(from, to) {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `block not found: ${from}`);
  return html.slice(a, b);
}
const ctx = vm.createContext({});
vm.runInContext(slice('/* MS-V2-LOGIC-BEGIN', '/* MS-V2-LOGIC-END */') + slice('/* ISC2-LOGIC-BEGIN', '/* ISC2-LOGIC-END */')
  + '\nthis.L = { sbHighlightQualifiers, sbStemHtml, sbManagerHtml, sbIsManagerStyle, sbEscText, sbScoring, sbLinearBand };', ctx);
const L = ctx.L;
const bank = (() => { const c = vm.createContext({}); vm.runInContext(fs.readFileSync(path.join(spa, 'quiz_data.js'), 'utf8') + '\nthis.B = QUIZ_BANK;', c); return c.B; })();

test('manager callout: plain text is escaped; nothing for missing or blank notes', () => {
  const h = L.sbManagerHtml('Risk <script>alert(1)</script> & "policy" first');
  assert.match(h, /^<div class="manager-callout" role="note"><span class="mc-title">🧭 Think like a manager<\/span><p>/);
  assert.ok(h.includes('Risk &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;policy&quot; first'));
  assert.ok(!/<script/i.test(h));
  assert.equal(L.sbManagerHtml(''), '');
  assert.equal(L.sbManagerHtml('   '), '');
  assert.equal(L.sbManagerHtml(undefined), '');
  assert.equal(L.sbManagerHtml({ toString: () => '<b>' }), '', 'only strings');
});

test('qualifier highlight: whole upper-case words, after escaping, cannot inject HTML', () => {
  assert.equal(L.sbStemHtml('Which is the BEST control?', true), 'Which is the <mark class="qualifier">BEST</mark> control?');
  assert.equal(L.sbStemHtml('Which is the BEST control?', false), 'Which is the BEST control?');
  assert.equal(L.sbStemHtml('What is MOST LIKELY the cause?', true), 'What is <mark class="qualifier">MOST LIKELY</mark> the cause?');
  assert.equal(L.sbStemHtml('best, Best, NOTE, BESTOW, FIRSTLY, NOTABLE', true), 'best, Best, NOTE, BESTOW, FIRSTLY, NOTABLE', 'lower case and parts of words are left alone');
  for (const w of ['BEST', 'MOST', 'FIRST', 'PRIMARY', 'LEAST', 'NOT', 'EXCEPT', 'MAIN', 'GREATEST']) assert.ok(L.sbStemHtml(`a ${w} b`, true).includes(`<mark class="qualifier">${w}</mark>`), w);
  const evil = L.sbStemHtml('<img src=x onerror=alert(1)> BEST "q" \'s & <mark>NOT</mark>', true);
  assert.ok(!/<img|<mark>NOT/.test(evil), evil);
  assert.ok(evil.startsWith('&lt;img src=x onerror=alert(1)&gt; <mark class="qualifier">BEST</mark> &quot;q&quot; &#39;s &amp; &lt;mark&gt;<mark class="qualifier">NOT</mark>&lt;/mark&gt;'));
  // the highlighter only ever adds <mark class="qualifier"> tags to escaped text
  const tags = evil.match(/<[^>]*>/g) || [];
  assert.ok(tags.every((t) => t === '<mark class="qualifier">' || t === '</mark>'), tags.join(' '));
  // the page renders stems through sbStemHtml, not raw HTML
  assert.match(html, /getElementById\('pq-question-text'\)\.innerHTML = sbStemHtml\(q\.q, sbQualifiersOn\(\)\)/);
  assert.match(slice('function catRender', 'function catPick'), /qt\.innerHTML = sbStemHtml\(q\.q, sbQualifiersOn\(\)\)/);
  assert.match(slice('function sbQualifiersOn', '\n'), /!!COURSE\.isc2 && loadSettings\(\)\.highlightQualifiers === '1'/);
  assert.match(slice('const SETTINGS_DEFAULTS', '};'), /highlightQualifiers: \(COURSE\.isc2 && COURSE\.isc2\.highlightQualifiers === false\) \? '0' : '1'/);
  assert.match(html, /id="tog-qualifiers"[^>]*onchange="setSetting\('highlightQualifiers', this\.checked \? '1' : '0'\)"/);
});

test('manager-style filter: items with a manager note or a qualifier in the stem', () => {
  assert.equal(L.sbIsManagerStyle({ q: 'Which is BEST?' }), true);
  assert.equal(L.sbIsManagerStyle({ q: 'Which is best?' }), false);
  assert.equal(L.sbIsManagerStyle({ q: 'Which port?', manager: 'Think risk.' }), true);
  assert.equal(L.sbIsManagerStyle({ q: 'Which port?', manager: ' ' }), false);
  assert.equal(L.sbIsManagerStyle(null), false);
  // stateless regex: repeated calls give the same answer (no lastIndex carry-over from the /g regex)
  assert.equal([1, 2, 3].map(() => L.sbIsManagerStyle({ q: 'NOT this' })).join(), 'true,true,true');
  assert.match(slice('function pqFilterBySource', 'function pqWeightedSample'), /if \(source === 'manager'\) return pool\.filter\(sbIsManagerStyle\)/);
  assert.match(html, /id="pq-src-manager" onclick="pqSetSource\('manager'\)" style="display:none">🧭 Manager-style questions/);
});

test('callouts appear after answering (practice quiz), in the practice exam review, the adaptive exam review and knowledge checks', () => {
  assert.match(html, /<div id="pq-manager"><\/div>/);
  assert.match(slice('function pqPaintAnswered', 'function pqNext'), /getElementById\('pq-manager'\); if \(mgr\) mgr\.innerHTML = sbManagerHtml\(q\.manager\)/);
  assert.match(slice('function pqShowResults', 'function pqToggleReview'), /const mgrHtml = sbManagerHtml\(q\.manager\)/);
  assert.match(slice('function catFinish', 'function catToggleReview'), /const mgr = sbManagerHtml\(q\.manager\)/);
  assert.match(slice('function kcCheck', 'function kcReset'), /sbManagerHtml\(it\.manager\)/);
});

test('practice bank fields: level -> diff (-1/0/+1) unless diff is given; manager and obj kept; bad values fail the build', () => {
  const c = { id: 'chX' };
  assert.deepEqual(B.practiceExtras({ q: 'x', level: 1 }, c), { diff: -1 });
  assert.deepEqual(B.practiceExtras({ q: 'x', level: 3, diff: 0.4 }, c), { diff: 0.4 });
  assert.deepEqual(B.practiceExtras({ q: 'x', manager: 'Policy first.', obj: ['1.1', '2.2'] }, c), { manager: 'Policy first.', obj: ['1.1', '2.2'] });
  assert.deepEqual(B.practiceExtras({ q: 'x', obj: '1.2' }, c), { obj: '1.2' });
  assert.deepEqual(B.practiceExtras({ q: 'x' }, c), {}, 'nothing added when absent (back-compatible bank)');
  assert.throws(() => B.practiceExtras({ q: 'x', level: 4 }, c), /level/);
  assert.throws(() => B.practiceExtras({ q: 'x', diff: 'hard' }, c), /diff/);
  assert.throws(() => B.practiceExtras({ q: 'x', manager: '' }, c), /manager/);
  assert.throws(() => B.practiceExtras({ q: 'x', obj: 'abc' }, c), /obj/);
  // the shipped bank: every item from content/src carries what its source gave
  const meta = require(path.join(root, 'content', 'src', 'meta.js'));
  const src = meta.chapters.flatMap((ch) => (require(path.join(root, 'content', 'src', ch.id + '.js')).practice || []));
  assert.equal(src.length, bank.length);
  bank.forEach((q, i) => {
    const p = src[i];
    if (p.diff !== undefined) assert.equal(q.diff, p.diff); else if (p.level !== undefined) assert.equal(q.diff, p.level - 2); else assert.equal(q.diff, undefined);
    assert.equal(q.manager, p.manager);
    assert.equal(JSON.stringify(q.obj), JSON.stringify(p.obj));
  });
});

test('ISC2 result wording: pass/fail, 700 of 1000 passing standard, no numeric score, proficiency per domain', () => {
  const s = L.sbScoring({ scoring: 'isc2', passPct: 70 });
  assert.equal(s.isc2, true); assert.equal(s.scaled, false); assert.equal(s.passScaled, 700); assert.equal(s.maxScaled, 1000);
  assert.equal(L.sbScoring({ scoring: 'scaled' }).isc2, false);
  const res = slice('function pqShowResults', '// Wrong answers summary list');
  assert.match(res, /ISC2 reports a pass or fail result, not a score: \$\{SCORING\.passScaled\} out of \$\{SCORING\.maxScaled\} is the passing standard, and no numeric score is given/);
  assert.match(res, /scoringNote\.hidden = !\(SCORING\.scaled \|\| SCORING\.isc2\)/);
  assert.match(res, /sbLinearBand\(p, PQ_PRACTICE_PASS_PCT\)/);
  assert.match(slice('function catFinish', 'function catToggleReview'), /no numeric score is given; candidates who fail see Above \/ Near \/ Below proficiency/);
  assert.equal(L.sbLinearBand(80, 70), 'Above'); assert.equal(L.sbLinearBand(79, 70), 'Near'); assert.equal(L.sbLinearBand(60, 70), 'Near'); assert.equal(L.sbLinearBand(59, 70), 'Below');
});

test('further-reading labels: links.label / links.labsLabel replace the Microsoft Learn headings; defaults unchanged', () => {
  const run = (COURSE) => {
    const c = vm.createContext({ COURSE });
    vm.runInContext(slice('function sbEscHtml', '// ===== CHECK YOUR UNDERSTANDING') + '\nthis.f = learnLinksHtml;', c);
    return c.f([{ title: 'Doc', url: 'https://example.org/a' }]);
  };
  assert.match(run({}), /<h4>📘 Read on Microsoft Learn<\/h4>/);
  assert.match(run({ links: { label: 'Further <reading>' } }), /<h4>📘 Further &lt;reading&gt;<\/h4>/);
  const course = require(path.join(root, 'course.config.js'));
  const card = B.learnLabsHtml({ id: 'chX', learnLabs: [{ title: 'Lab', url: 'https://example.org/l' }] });
  assert.ok(card.includes((course.links && course.links.labsLabel) || 'Hands-on on Microsoft Learn'));
});
