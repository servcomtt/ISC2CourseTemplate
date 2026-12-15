'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const spa = path.join(root, 'content', 'study-spa');
const meta = require(path.join(root, 'content', 'src', 'meta.js'));
const course = require(path.join(root, 'course.config.js'));
const MIN = course.contentMinimums;

function loadBank() {
  const sandbox = { module: { exports: {} } };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(spa, 'quiz_data.js'), 'utf8') + '\nthis.QUIZ_BANK = QUIZ_BANK;', sandbox);
  vm.runInContext(fs.readFileSync(path.join(spa, 'explanations.js'), 'utf8') + '\nthis.EXPL = EXPLANATIONS;', sandbox);
  return { bank: sandbox.QUIZ_BANK, expl: sandbox.EXPL };
}

test('course outline matches course.config.js (chapters, domains, objectives)', () => {
  assert.equal(meta.chapters.length, course.outline.chapters);
  assert.equal(meta.domains.length, course.outline.domains);
  assert.equal(meta.domains.reduce((n, d) => n + d.objectives.length, 0), course.outline.objectives);
  assert.equal(meta.domains.reduce((n, d) => n + d.pct, 0), 100);
  const mapped = meta.chapters.flatMap((c) => c.objectives.map((o) => o.num)).sort();
  assert.deepEqual(mapped, Object.keys(meta.objectives).sort());
});

test('every chapter has all six study sections of content', () => {
  for (const c of meta.chapters) {
    const d = require(path.join(root, 'content', 'src', c.id + '.js'));
    assert.ok(d.topics.length >= MIN.topics, `${c.id} topics`);
    assert.ok(d.scenarios.length >= MIN.scenarios, `${c.id} scenarios`);
    assert.ok(d.labs.length >= MIN.labs, `${c.id} labs`);
    assert.ok(d.flashcards.length >= MIN.flashcards, `${c.id} flashcards`);
    assert.ok(d.quiz.length >= MIN.quiz, `${c.id} quiz`);
    for (const q of d.quiz) {
      assert.ok(q.ans >= 0 && q.ans < q.opts.length, `${c.id} quiz answer index`);
      assert.ok(q.topicIdx >= 0 && q.topicIdx < d.topics.length, `${c.id} quiz topicIdx`);
      assert.ok(q.exp && q.exp.length > 10, `${c.id} quiz explanation`);
    }
    for (const l of d.labs) {
      if (l.type === 'click-match') for (const it of l.items) assert.ok(l.categories.includes(it.category), `${l.id} category`);
      if (l.type === 'click-order') assert.deepEqual([...l.items].sort(), [...l.answer].sort(), `${l.id} order set`);
      if (l.type === 'fill-blank') for (const q of l.questions) assert.ok(q.prompt.includes('_____') && q.answer, `${l.id} blank`);
    }
  }
});

test('practice bank: unique numbers, valid answer keys, explanation for each', () => {
  const { bank, expl } = loadBank();
  assert.ok(bank.length >= MIN.practiceBank);
  const seen = new Set();
  for (const q of bank) {
    assert.ok(!seen.has(q.num), 'duplicate num ' + q.num);
    seen.add(q.num);
    const letters = q.opts.map((o) => o[0]);
    for (const L of q.ans.split('')) assert.ok(letters.includes(L), `Q${q.num} answer ${L} not in options`);
    assert.ok(meta.domains.some((d) => d.name === q.topic), `Q${q.num} unknown domain ${q.topic}`);
    assert.ok(expl[String(q.num)], `Q${q.num} missing explanation`);
  }
});

// Names and exam codes of the other Study Buddy courses; the course's own (course.config.js) are skipped.
const OWN = [course.examCode, course.name, course.shortName, course.slug].map((x) => String(x).toLowerCase());
const OTHER_COURSES = ['DA0-00', 'SY0-7', 'CAS-00', 'CV0-00', 'SK0-00', 'CY0-00', 'DataPlus', 'Data+ ', 'SecurityX', 'Security+ ', 'Server+ ', 'Cloud+ ', 'SecAI+', 'dsb_settings']
  .filter((m) => !OWN.some((o) => o.includes(m.trim().toLowerCase())));
test('no leftover branding from other courses in shipped frontend files', () => {
  const files = ['index.html', 'labs.js', 'db-client.js', 'quiz_data.js', 'explanations.js'].map((f) => path.join(spa, f));
  files.push(path.join(root, 'db', 'seeds.sql'), path.join(root, 'index.html'));
  for (const f of files) {
    // A course's own legacyStorage pairs (window.COURSE in index.html) may name an old key such as 'dsb_settings'.
    const t = fs.readFileSync(f, 'utf8').replace(/"legacyStorage":\[[^\]]*\]/g, '');
    for (const m of OTHER_COURSES) assert.ok(!t.toLowerCase().includes(m.toLowerCase()), `stale "${m}" in ${path.basename(f)}`);
  }
});

test('chapter counts agree between content, seeds and dashboard', () => {
  const html = fs.readFileSync(path.join(spa, 'index.html'), 'utf8');
  const seeds = fs.readFileSync(path.join(root, 'db', 'seeds.sql'), 'utf8');
  for (const c of meta.chapters) {
    const d = require(path.join(root, 'content', 'src', c.id + '.js'));
    assert.ok(html.includes(`Topic 1 of ${d.topics.length}`), `${c.id} topic count in html`);
    assert.ok(seeds.includes(`'${c.id}', ${JSON.stringify(c.title).replace(/"/g, "'")}`) || seeds.includes(`${d.topics.length}, ${d.flashcards.length}, ${d.quiz.length}`), `${c.id} seeds counts`);
  }
});

// ms-template-v2 optional content: knowledge checks, numbers to know, Microsoft Learn links. A chapter without them passes.
const LETTERS = /^[A-H]$/;
const isHttps = (u) => typeof u === 'string' && /^https:\/\/[^\s/]+\.[^\s/]+/.test(u);
test('knowledgeChecks: one array per topic, items { q, opts [[letter, text]], ans letter(s), explain }', () => {
  for (const c of meta.chapters) {
    const d = require(path.join(root, 'content', 'src', c.id + '.js'));
    if (d.knowledgeChecks === undefined) continue;
    assert.ok(Array.isArray(d.knowledgeChecks), `${c.id} knowledgeChecks must be an array`);
    assert.ok(d.knowledgeChecks.length <= d.topics.length, `${c.id} knowledgeChecks has more entries than topics`);
    d.knowledgeChecks.forEach((items, ti) => {
      assert.ok(Array.isArray(items), `${c.id} knowledgeChecks[${ti}] must be an array`);
      items.forEach((it, qi) => {
        const at = `${c.id} knowledgeChecks[${ti}][${qi}]`;
        assert.ok(typeof it.q === 'string' && it.q.trim().length > 5, `${at} q`);
        assert.ok(Array.isArray(it.opts) && it.opts.length >= 2, `${at} opts`);
        const letters = it.opts.map((o) => {
          assert.ok(Array.isArray(o) && o.length === 2 && LETTERS.test(o[0]) && typeof o[1] === 'string' && o[1].trim(), `${at} option ${JSON.stringify(o)}`);
          return o[0];
        });
        assert.equal(new Set(letters).size, letters.length, `${at} duplicate option letters`);
        const ans = Array.isArray(it.ans) ? it.ans : [it.ans];
        assert.ok(ans.length >= 1 && ans.length < letters.length, `${at} ans count`);
        assert.equal(new Set(ans).size, ans.length, `${at} duplicate answer letters`);
        for (const L of ans) assert.ok(letters.includes(L), `${at} answer ${L} not in options`);
        assert.ok(typeof it.explain === 'string' && it.explain.trim().length > 10, `${at} explain`);
      });
    });
  }
});

test('numbers: rows { concept, value, meaning, exam, caveat?, source (https) }', () => {
  for (const c of meta.chapters) {
    const d = require(path.join(root, 'content', 'src', c.id + '.js'));
    if (d.numbers === undefined) continue;
    assert.ok(Array.isArray(d.numbers), `${c.id} numbers must be an array`);
    d.numbers.forEach((n, i) => {
      const at = `${c.id} numbers[${i}]`;
      for (const k of ['concept', 'value', 'meaning', 'exam']) assert.ok(typeof n[k] === 'string' && n[k].trim(), `${at} ${k}`);
      if (n.caveat !== undefined) assert.ok(typeof n.caveat === 'string' && n.caveat.trim(), `${at} caveat`);
      assert.ok(isHttps(n.source), `${at} source must be an https URL (learn.microsoft.com preferred): ${n.source}`);
      const extra = Object.keys(n).filter((k) => !['concept', 'value', 'meaning', 'exam', 'caveat', 'source'].includes(k));
      assert.deepEqual(extra, [], `${at} unknown fields`);
    });
  }
});

test('topic learnLinks: [{ title, url (https) }]', () => {
  for (const c of meta.chapters) {
    const d = require(path.join(root, 'content', 'src', c.id + '.js'));
    d.topics.forEach((t, ti) => {
      if (t.learnLinks === undefined) return;
      assert.ok(Array.isArray(t.learnLinks), `${c.id} topic ${ti} learnLinks must be an array`);
      t.learnLinks.forEach((l, i) => {
        assert.ok(typeof l.title === 'string' && l.title.trim(), `${c.id} topic ${ti} learnLinks[${i}] title`);
        assert.ok(isHttps(l.url), `${c.id} topic ${ti} learnLinks[${i}] url must be https: ${l.url}`);
      });
    });
  }
});

test('generated KNOWLEDGE_CHECKS region matches the chapter sources', () => {
  const html = fs.readFileSync(path.join(spa, 'index.html'), 'utf8');
  const a = html.indexOf('/*@@BEGIN KNOWLEDGE_CHECKS@@*/');
  const b = html.indexOf('/*@@END KNOWLEDGE_CHECKS@@*/');
  assert.ok(a >= 0 && b > a, 'KNOWLEDGE_CHECKS region missing');
  const ctx = vm.createContext({});
  vm.runInContext(html.slice(a, b) + '\nthis.KC = KNOWLEDGE_CHECKS;', ctx);
  for (const c of meta.chapters) {
    const d = require(path.join(root, 'content', 'src', c.id + '.js'));
    const src = d.knowledgeChecks || [];
    if (!src.some((x) => x && x.length)) { assert.equal(ctx.KC[c.id], undefined, `${c.id} should have no knowledge checks`); continue; }
    assert.equal(ctx.KC[c.id].length, d.topics.length, `${c.id} one entry per topic`);
    d.topics.forEach((_, i) => assert.equal(JSON.stringify(ctx.KC[c.id][i]), JSON.stringify((src[i] || []).map((it) => Object.assign({ q: it.q, opts: it.opts, ans: it.ans, explain: it.explain }, it.manager ? { manager: it.manager } : {}))), `${c.id} topic ${i} rebuilt`));
  }
  for (const c of meta.chapters) {
    const d = require(path.join(root, 'content', 'src', c.id + '.js'));
    assert.equal(html.includes(`id="numbers-${c.id}"`), !!(d.numbers && d.numbers.length), `${c.id} numbers card present only with numbers`);
  }
});

// ms-template-v3 optional content. A course without these fields passes.
const chData = (c) => require(path.join(root, 'content', 'src', c.id + '.js'));
test('domain range (optional): "lo–hi%" string and pct inside it', () => {
  for (const d of meta.domains) {
    if (d.range === undefined) continue;
    const m = /^\s*(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*%?\s*$/.exec(String(d.range));
    assert.ok(typeof d.range === 'string' && m, `${d.id} range must look like '25–30%': ${d.range}`);
    assert.ok(Number(m[1]) <= Number(m[2]), `${d.id} range low > high`);
    assert.ok(d.pct >= Number(m[1]) && d.pct <= Number(m[2]), `${d.id} pct ${d.pct} outside range ${d.range}`);
  }
});

test('topic code (optional): code string, codeLang string, codeExplain [{ line, text }] or [string]', () => {
  for (const c of meta.chapters) {
    chData(c).topics.forEach((t, ti) => {
      const at = `${c.id} topic ${ti}`;
      if (t.code === undefined) {
        assert.equal(t.codeExplain, undefined, `${at} codeExplain without code`);
        return;
      }
      assert.ok(typeof t.code === 'string' && t.code.trim(), `${at} code must be a non-empty string`);
      if (t.codeLang !== undefined) assert.ok(typeof t.codeLang === 'string' && /^[A-Za-z0-9+#.-]{1,20}$/.test(t.codeLang), `${at} codeLang`);
      if (t.codeExplain === undefined) return;
      assert.ok(Array.isArray(t.codeExplain), `${at} codeExplain must be an array`);
      const lines = t.code.split('\n').length;
      t.codeExplain.forEach((x, i) => {
        if (typeof x === 'string') return;
        assert.ok(x && typeof x.text === 'string' && x.text.trim(), `${at} codeExplain[${i}] text`);
        if (x.line !== undefined) assert.ok(Number.isInteger(x.line) && x.line >= 1 && x.line <= lines, `${at} codeExplain[${i}] line ${x.line} not in 1..${lines}`);
      });
    });
  }
});

test('chapter learnLabs (optional): [{ title, url (https), minutes? }]', () => {
  for (const c of meta.chapters) {
    const d = chData(c);
    if (d.learnLabs === undefined) continue;
    assert.ok(Array.isArray(d.learnLabs), `${c.id} learnLabs must be an array`);
    d.learnLabs.forEach((l, i) => {
      assert.ok(typeof l.title === 'string' && l.title.trim(), `${c.id} learnLabs[${i}] title`);
      assert.ok(isHttps(l.url), `${c.id} learnLabs[${i}] url must be https: ${l.url}`);
      if (l.minutes !== undefined) assert.ok(Number.isFinite(l.minutes) && l.minutes > 0, `${c.id} learnLabs[${i}] minutes`);
    });
  }
});

test('flashcard notes / learnModule (optional): notes string, learnModule { title, url (https) }', () => {
  for (const c of meta.chapters) {
    chData(c).flashcards.forEach((f, i) => {
      if (f.notes !== undefined) assert.ok(typeof f.notes === 'string' && f.notes.trim(), `${c.id} flashcards[${i}] notes`);
      if (f.learnModule !== undefined) {
        assert.ok(f.learnModule && typeof f.learnModule.title === 'string' && f.learnModule.title.trim(), `${c.id} flashcards[${i}] learnModule.title`);
        assert.ok(isHttps(f.learnModule.url), `${c.id} flashcards[${i}] learnModule.url must be https`);
      }
    });
  }
});

test('numbersConfused (optional): chapter [{ a, b, tip }] and content/src/numbers_confused.js [{ ch: [ids], a, b, tip }]', () => {
  const ids = new Set(meta.chapters.map((c) => c.id));
  const check = (x, at, needCh) => {
    for (const k of ['a', 'b', 'tip']) assert.ok(typeof x[k] === 'string' && x[k].trim(), `${at} ${k}`);
    if (needCh || x.ch !== undefined) {
      const ch = Array.isArray(x.ch) ? x.ch : [x.ch];
      assert.ok(ch.length && ch.every((id) => ids.has(id)), `${at} ch must list known chapter ids: ${JSON.stringify(x.ch)}`);
    }
  };
  for (const c of meta.chapters) {
    const d = chData(c);
    if (d.numbersConfused === undefined) continue;
    assert.ok(Array.isArray(d.numbersConfused), `${c.id} numbersConfused must be an array`);
    d.numbersConfused.forEach((x, i) => check(x, `${c.id} numbersConfused[${i}]`, false));
  }
  const f = path.join(root, 'content', 'src', 'numbers_confused.js');
  if (fs.existsSync(f)) {
    const list = require(f);
    assert.ok(Array.isArray(list), 'numbers_confused.js must export an array');
    list.forEach((x, i) => check(x, `numbers_confused.js[${i}]`, true));
  }
});

test('question-images.json (optional): { "<num>": ["file.png", ...] } with relative image paths, rebuilt into question_images.js', () => {
  const f = path.join(root, 'content', 'src', 'question-images.json');
  if (!fs.existsSync(f)) return;
  const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.ok(raw && typeof raw === 'object' && !Array.isArray(raw));
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(spa, 'question_images.js'), 'utf8') + '\nthis.Q = QUESTION_IMAGES;', ctx);
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith('_')) continue;
    assert.match(k, /^\d+$/, `key ${k}`);
    for (const p of (Array.isArray(v) ? v : [v])) {
      assert.match(String(p), /^(?!.*\.\.)(?!\/)[A-Za-z0-9_][A-Za-z0-9_.\-/]*\.(?:png|jpe?g|gif|webp|svg)$/i, `${k}: ${p}`);
      const served = String(p).includes('/') ? p : 'quiz_images/' + p;
      assert.ok((ctx.Q[k] || []).includes(served), `${k}: ${served} missing from question_images.js (run build-content)`);
      assert.ok(fs.existsSync(path.join(spa, served)), `${k}: ${served} does not exist`);
    }
  }
});
