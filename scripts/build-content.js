#!/usr/bin/env node
'use strict';
/**
 * build-content.js — Study Buddy content generator (course template engine).
 *
 * Reads course.config.js and the authored content in content/src/ and (re)generates:
 *   content/study-spa/index.html   (regions between @@BEGIN/@@END markers, plus data-course text spans)
 *   index.html (root redirect page title)
 *   content/study-spa/quiz_data.js, explanations.js, labs.js (LABS data), question_images.js
 *   content/question-bank/questions.json
 *   db/seeds.sql (course/modules/labs block between -- @@BEGIN content / -- @@END content)
 *
 * Re-runnable and idempotent:  node scripts/build-content.js
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const src = path.join(root, 'content', 'src');
const spa = path.join(root, 'content', 'study-spa');

const meta = require(path.join(src, 'meta.js'));
const course = require(path.join(root, 'course.config.js'));
const chapters = meta.chapters.map((c) => {
  const f = path.join(src, c.id + '.js');
  const data = fs.existsSync(f) ? require(f) : {};
  return Object.assign({ topics: [], scenarios: [], labs: [], flashcards: [], quiz: [], practice: [], knowledgeChecks: [], numbers: [], learnLabs: [], numbersConfused: [] }, c, data);
});
// ms-template-v3: "Commonly confused" numbers. A chapter may export numbersConfused: [{ a, b, tip }]; a course may instead
// (or also) keep a course-level list in content/src/numbers_confused.js: [{ ch: ['ch1', ...], a, b, tip }].
const numbersConfused = (() => {
  const out = [];
  chapters.forEach((c) => (c.numbersConfused || []).forEach((x) => out.push(Object.assign({}, x, { ch: [c.id] }))));
  const f = path.join(src, 'numbers_confused.js');
  if (fs.existsSync(f)) (require(f) || []).forEach((x) => out.push(Object.assign({}, x, { ch: Array.isArray(x.ch) ? x.ch : (x.ch ? [x.ch] : []) })));
  return out;
})();
// ms-template-v3: a domain's official weight may be a range (meta.js `range: '25–30%'`); learners see the range, and
// `pct` still drives the exam deck maths.
const weightLabel = (d) => {
  if (d.range === undefined || d.range === null || !String(d.range).trim()) return `${d.pct}%`;
  const r = String(d.range).trim();
  return /%$/.test(r) ? r : r + '%';
};
// ms-template-v2 course vocabulary (course.config.js `vocab`): user-visible names for "Domain" and "Objective".
const V = (() => {
  const v = course.vocab || {};
  const domain = v.domain || 'Domain', objective = v.objective || 'Objective';
  const domains = v.domains || domain + 's', objectives = v.objectives || objective + 's';
  return { domain, domains, objective, objectives, domainLc: domain.toLowerCase(), domainsLc: domains.toLowerCase(), objectiveLc: objective.toLowerCase(), objectivesLc: objectives.toLowerCase() };
})();
// ms-template-v2 exam scoring: 'percent' (default, back-compat) or 'scaled' (Microsoft: 1-1000, 700 to pass).
// isc2-template-v1: 'isc2' (pass/fail plus domain proficiency; 700 of 1000 is the passing standard, no score is given) and
// exam.mode 'cat' (adaptive exam simulation, settings in exam.cat; 'linear' or absent keeps the fixed-length exam only).
const CAT_DEFAULTS = { minItems: 100, maxItems: 150, pretestItems: 25, minutes: 180, minOperationalForResult: 75, confidence: 0.95, passTheta: 0 };
function examPublic() {
  const e = Object.assign({}, course.exam);
  e.scoring = ['scaled', 'isc2'].includes(e.scoring) ? e.scoring : 'percent';
  if (e.scoring === 'scaled' || e.scoring === 'isc2') { e.passScaled = e.passScaled || 700; e.maxScaled = e.maxScaled || 1000; }
  if (e.mode === 'cat') {
    e.cat = Object.assign({}, CAT_DEFAULTS, e.cat || {});
    if (!(e.cat.minItems <= e.cat.maxItems) || e.cat.pretestItems >= e.cat.minItems) throw new Error('exam.cat: need pretestItems < minItems <= maxItems');
  } else if (e.mode !== undefined && e.mode !== 'linear') throw new Error(`exam.mode must be 'linear' or 'cat', not ${JSON.stringify(e.mode)}`);
  return e;
}
// ---------- isc2-template-v1: exam outline versions (meta.js `outlines`) ----------
// [{ id, label, effective: 'YYYY-MM-DD', until?, domainNames?: { '<domain id>': name }, weights: { '<domain id>': pct },
//    ranges?, changes?: { '<objective>': 'text' }, source?: https URL }]. Weights must cover every domain and sum to 100.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fmtDate = (s) => { const [y, m, d] = String(s).split('-').map(Number); return `${d} ${MONTH_NAMES[m - 1]} ${y}`; };
const outlines = (() => {
  if (meta.outlines === undefined) return [];
  if (!Array.isArray(meta.outlines)) throw new Error('meta.js outlines must be an array');
  const ids = meta.domains.map((d) => String(d.id));
  return meta.outlines.map((o, i) => {
    const at = `meta.js outlines[${i}]`;
    if (!o || !o.id || !o.label) throw new Error(`${at}: id and label are required`);
    if (!ISO_DATE.test(String(o.effective || ''))) throw new Error(`${at}: effective must be YYYY-MM-DD`);
    if (o.until !== undefined && !ISO_DATE.test(String(o.until))) throw new Error(`${at}: until must be YYYY-MM-DD`);
    const w = o.weights || {};
    const keys = Object.keys(w);
    if (keys.some((k) => !ids.includes(k)) || ids.some((k) => !(Number(w[k]) >= 0))) throw new Error(`${at}: weights must give every domain id (${ids.join(', ')}) and no others`);
    const sum = ids.reduce((n, k) => n + Number(w[k]), 0);
    if (Math.abs(sum - 100) > 0.01) throw new Error(`${at}: weights sum to ${sum}, not 100`);
    const out = { id: String(o.id), label: String(o.label), effective: String(o.effective), weights: Object.fromEntries(ids.map((k) => [k, Number(w[k])])) };
    if (o.until) out.until = String(o.until);
    if (o.domainNames) out.domainNames = Object.fromEntries(Object.entries(o.domainNames).filter(([k]) => ids.includes(k)).map(([k, v]) => [k, String(v)]));
    if (o.ranges) out.ranges = Object.fromEntries(Object.entries(o.ranges).filter(([k]) => ids.includes(k)).map(([k, v]) => [k, String(v)]));
    if (o.changes) out.changes = Object.fromEntries(Object.entries(o.changes).map(([k, v]) => [String(k), String(v)]));
    if (o.source && /^https:\/\//i.test(String(o.source))) out.source = String(o.source);
    return out;
  }).sort((a, b) => (a.effective < b.effective ? -1 : a.effective > b.effective ? 1 : 0));
})();
const pctText = (n) => `${Math.round(Number(n) * 100) / 100}%`;
// Exam Domains page: a weights table with a column per outline (the page script highlights the one in force for the
// learner's exam date) and a "What changes on <date>" list per outline that has `changes` or `domainNames`.
function outlinesHtml() {
  if (!outlines.length) return '';
  const q = (x) => esc(x).replace(/"/g, '&quot;');
  const head = outlines.map((o) => `<th scope="col" data-outline="${q(o.id)}">${esc(o.label)}<span class="outline-eff">from ${esc(fmtDate(o.effective))}</span></th>`).join('');
  const rows = meta.domains.map((d) => `            <tr><th scope="row">${esc(d.id)} <span data-domain-name="${q(d.id)}">${esc(d.name)}</span></th>${outlines.map((o) => `<td data-outline="${q(o.id)}">${esc(o.ranges && o.ranges[d.id] ? (/%$/.test(o.ranges[d.id]) ? o.ranges[d.id] : o.ranges[d.id] + '%') : pctText(o.weights[d.id]))}</td>`).join('')}</tr>`).join('\n');
  const prev = (i) => (i > 0 ? outlines[i - 1] : null);
  const changes = outlines.map((o, i) => {
    const items = [];
    Object.entries(o.domainNames || {}).forEach(([id, name]) => {
      const p = prev(i), base = meta.domains.find((d) => String(d.id) === id);
      const before = (p && p.domainNames && p.domainNames[id]) || (base && base.name) || id;
      if (before !== name) items.push(`          <li><strong>${esc(V.domain)} ${esc(id)}</strong> is renamed: ${esc(before)} becomes ${esc(name)}.</li>`);
    });
    const p = prev(i);
    if (p) meta.domains.forEach((d) => {
      const a = p.weights[d.id], b = o.weights[d.id];
      if (a !== b) items.push(`          <li><strong>${esc(V.domain)} ${esc(d.id)}</strong> weight: ${esc(pctText(a))} becomes ${esc(pctText(b))}.</li>`);
    });
    Object.entries(o.changes || {}).forEach(([obj, text]) => items.push(`          <li><strong>${esc(V.objective)} ${esc(obj)}</strong>: ${esc(text)}</li>`));
    if (!items.length) return '';
    return `        <div class="outline-changes" data-outline="${q(o.id)}">
          <h4 id="outline-changes-${q(o.id)}">What changes on ${esc(fmtDate(o.effective))}</h4>
          <ul class="topic-list" aria-labelledby="outline-changes-${q(o.id)}">
${items.join('\n')}
          </ul>
${o.source ? `          <p class="outline-source"><a href="${q(o.source)}" target="_blank" rel="noopener noreferrer">Source: ${esc(o.label)}</a></p>\n` : ''}        </div>`;
  }).filter(Boolean).join('\n');
  return `      <div class="card outlines-card" id="outlines-card">
        <h3><span class="icon">🗓️</span> Exam outline versions</h3>
        <p class="outline-status" id="outline-status" role="status" aria-live="polite">The outline in force is chosen from your exam date (Settings, "My exam date"), or today when no date is set.</p>
        <div class="numbers-wrap">
          <table class="numbers-table outlines-table">
            <caption class="gs-sr-only">${esc(V.domain)} weights in each exam outline version</caption>
            <thead><tr><th scope="col">${esc(V.domain)}</th>${head}</tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
${changes}
      </div>
`;
}
// ---------- answer-position rebalance ----------
// Authored sets sometimes put the correct answer in the same slot almost every time, which lets a learner pass by always
// picking that letter. If one slot holds more than 40% of a set's single-answer items, move each correct option to a
// deterministic, spread-out slot (others keep their relative order) and re-key `ans` / `a` and the per-option `w` notes.
// Multi-select items are left alone. Explanations must not refer to option letters.
function rebalanceSet(items, getPos, setPos) {
  const single = items.filter((it) => getPos(it) != null);
  if (single.length < 4) return;
  const cnt = {};
  single.forEach((it) => { const k = getPos(it); cnt[k] = (cnt[k] || 0) + 1; });
  if (Math.max(...Object.values(cnt)) / single.length <= 0.4) return;
  const order = [2, 0, 3, 1];
  single.forEach((it, i) => setPos(it, order[i % 4]));
}
// ms-template-v3: course.config.js quiz.rebalanceOptions: false keeps chapter-quiz options in their authored order (a ported
// course whose learners have saved per-answer choices must not have its options moved). Default: on.
const REBALANCE_QUIZ = !(course.quiz && course.quiz.rebalanceOptions === false);
chapters.forEach((c) => {
  if (REBALANCE_QUIZ) rebalanceSet(
    c.quiz || [],
    (q) => (Number.isInteger(q.ans) ? q.ans : null),
    (q, target) => {
      const t = Math.min(target, q.opts.length - 1);
      const correct = q.opts[q.ans];
      const rest = q.opts.filter((_, k) => k !== q.ans);
      rest.splice(t, 0, correct);
      q.opts = rest; q.ans = t;
    },
  );
  rebalanceSet(
    c.practice || [],
    (p) => (p.a && p.a.length === 1 ? 'ABCDEF'.indexOf(p.a) : null),
    (p, target) => {
      const L = 'ABCDEF';
      const t = Math.min(target, p.o.length - 1);
      const from = L.indexOf(p.a);
      const idx = p.o.map((_, k) => k).filter((k) => k !== from);
      idx.splice(t, 0, from); // idx[newPos] = old position
      const remap = {};
      idx.forEach((oldK, newK) => { remap[L[oldK]] = L[newK]; });
      p.o = idx.map((k) => p.o[k]);
      if (p.w) { const nw = {}; Object.keys(p.w).forEach((k) => { nw[remap[k]] = p.w[k]; }); p.w = nw; }
      p.a = L[t];
    },
  );
});

const termGroups = (fs.existsSync(path.join(src, 'terms.js')) ? require(path.join(src, 'terms.js')) : []).map((g) => Object.assign({}, g, { terms: g.terms.map((t) => Object.assign({ subtypes: [] }, t)) }));
const acronyms = fs.existsSync(path.join(src, 'acronyms.js')) ? require(path.join(src, 'acronyms.js')) : [];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const jsq = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const json = (v) => JSON.stringify(v, null, 2);

// ---------- marker splice ----------
function splice(text, name, body, html) {
  const b = html ? `<!--@@BEGIN ${name}@@-->` : `/*@@BEGIN ${name}@@*/`;
  const e = html ? `<!--@@END ${name}@@-->` : `/*@@END ${name}@@*/`;
  const i = text.indexOf(b);
  const j = text.indexOf(e);
  if (i < 0 || j < 0) throw new Error('marker not found: ' + name);
  return text.slice(0, i + b.length) + '\n' + body + '\n' + text.slice(j);
}

// ---------- HTML: nav ----------
function navHtml() {
  return chapters.map((c, i) => `    <div class="nav-ch-group" id="nav-group-${c.id}">
      <a href="#" id="nav-${c.id}" onclick="showPage('${c.id}', this); return false;">
        <span class="ch-num">${i + 1}</span> ${esc(c.title)}
        <span class="ch-progress" id="prog-${c.id}">0%</span>
        <span class="nav-ch-arrow">›</span>
      </a>
      <div class="nav-ch-sub" id="nav-sub-${c.id}">
        <a href="#" class="nav-sub-item" data-tab="0" onclick="navChTab('${c.id}',0); return false;">📋 Topics</a>
        <a href="#" class="nav-sub-item" data-tab="1" onclick="navChTab('${c.id}',1); return false;">🏋️ Scenarios</a>
        <a href="#" class="nav-sub-item" data-tab="6" onclick="navChTab('${c.id}',6); return false;">💡 Tips</a>
        <a href="#" class="nav-sub-item" data-tab="2" onclick="navChTab('${c.id}',2); return false;">🧪 Labs</a>
        <a href="#" class="nav-sub-item" data-tab="3" onclick="navChTab('${c.id}',3); return false;">🃏 Flashcards</a>
        <a href="#" class="nav-sub-item" data-tab="4" onclick="navChTab('${c.id}',4); return false;">❓ Quiz</a>
        <a href="#" class="nav-sub-item" data-tab="5" onclick="navChTab('${c.id}',5); return false;">📊 Summary</a>
      </div>
    </div>
`).join('\n');
}

// ---------- HTML: dashboard cards ----------
function dashHtml() {
  const cards = chapters.map((c, i) => `        <div class="chapter-card" onclick="showPage('${c.id}', null)">
          <div class="ch-header"><span class="ch-badge">Ch ${i + 1}</span><span class="ch-title">${esc(c.title)}</span></div>
          <div class="ch-desc">${esc(c.desc)}</div>
          <div class="ch-topics">
            ${c.tags.map((t, k) => `<span class="tag${k === 0 ? ' primary' : ''}">${esc(t)}</span>`).join('')}
          </div>
          <div class="ch-footer"><div class="progress-bar-wrap"><div class="progress-bar" id="bar-${c.id}" style="width:0%"></div></div><span class="progress-label" id="lbl-${c.id}">0%</span></div>
          <div class="ch-actions" onclick="event.stopPropagation()">
            <button id="dash-btn-${c.id}" class="btn btn-primary" onclick="dashChAction('${c.id}')">Continue</button>
            <button class="btn btn-notes" onclick="openChNotes('${c.id}','Ch ${i + 1} — ${jsq(esc(c.title))}')">📝 Notes</button>
          </div>
        </div>`).join('\n');
  return `      <div class="section-title">All Chapters</div>
      <div class="chapters-grid">
${cards}
      </div>
    </div>
`;
}

// Text colour for a domain: the AA-safe `text` shade when the domain has one, routed through a CSS variable so the dark theme
// (which defines --dtext-N as the original bright hue) keeps its current look. Fills (bars, borders) keep `color`.
const textRef = (d) => (d.text ? `var(--dtext-${String(d.id).replace(/\D.*$/, '').slice(-1)},${d.text})` : d.color);

// ---------- course text (from course.config.js + meta.js) ----------
const NUM_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const numWord = (n) => NUM_WORDS[n] || String(n);
const objectiveCount = () => meta.domains.reduce((n, d) => n + d.objectives.length, 0);
function domainsIntro() {
  const heaviest = meta.domains.slice().sort((a, b) => b.pct - a.pct)[0];
  return `The ${esc(course.examCode)} exam covers ${numWord(meta.domains.length)} ${esc(V.domainsLc)} and ${objectiveCount()} ${esc(V.objectivesLc)}. Use the weightings to prioritise your study time — ${esc(heaviest.name)} is the heaviest.`;
}
// Domain -> chapters whose lessons cover it; course.config.js can override the mapping derived from each chapter's domain.
function domainChapters() {
  if (course.domainChapters) return course.domainChapters;
  return Object.fromEntries(meta.domains.map((d) => [d.name, chapters.filter((c) => c.domain === d.id).map((c) => c.id)]));
}
// Values filled into <span data-course="key">…</span> in index.html at build time.
function courseText() {
  return {
    name: course.name,
    shortName: course.shortName,
    examCode: course.examCode,
    examMaxQuestions: course.exam.maxQuestions,
    examMinutes: course.exam.minutes,
    acronymCount: acronyms.length,
    chapterCount: chapters.length,
    weightsSummary: meta.domains.map((d) => `${d.name} ${weightLabel(d)}`).join(', '),
    domainCount: meta.domains.length,
    vocabDomain: V.domain, vocabDomains: V.domains, vocabDomainLc: V.domainLc, vocabDomainsLc: V.domainsLc,
    vocabObjective: V.objective, vocabObjectives: V.objectives, vocabObjectiveLc: V.objectiveLc, vocabObjectivesLc: V.objectivesLc,
  };
}
// legacyStorage pairs for the page: { from, to } (suffix after `${storagePrefix}_`) or { from, toKey } (a full key, ms-template-v3).
function legacyPairs() {
  return (course.legacyStorage || []).filter((p) => p && p.from).map((p) => (p.toKey ? { from: String(p.from), toKey: String(p.toKey) } : { from: String(p.from), to: String(p.to) }));
}
// Public, non-secret course settings for the browser (window.COURSE). Never put keys or private paths here.
function coursePublic() {
  return Object.assign({
    slug: course.slug,
    name: course.name,
    shortName: course.shortName,
    examCode: course.examCode,
    storagePrefix: course.storagePrefix || course.slug,
    exam: examPublic(),
    vocab: { domain: V.domain, domains: V.domains, objective: V.objective, objectives: V.objectives },
    legacyStorage: legacyPairs(),
    ai: { topicArea: (course.ai && course.ai.topicArea) || 'concepts' },
    templateVersion: course.templateVersion,
    chapters: chapters.map((c) => c.id),
  }, isc2Public());
}
// isc2-template-v1 public settings, each only when the course configures it (a course without them gets none of these keys).
const safeHttps = (u) => (/^https:\/\//i.test(String(u || '')) ? String(u) : '');
function isc2Public() {
  const out = {};
  if (course.vendor) out.vendor = String(course.vendor);
  if (course.links && typeof course.links === 'object') {
    const l = {};
    if (course.links.label) l.label = String(course.links.label);
    if (course.links.labsLabel) l.labsLabel = String(course.links.labsLabel);
    if (Object.keys(l).length) out.links = l;
  }
  if (course.isc2 && typeof course.isc2 === 'object') out.isc2 = { highlightQualifiers: course.isc2.highlightQualifiers !== false };
  if (outlines.length || course.certification || (course.exam && course.exam.mode === 'cat')) out.domains = meta.domains.map((d) => ({ id: String(d.id), name: d.name, pct: d.pct }));
  if (outlines.length) out.outlines = outlines;
  if (course.certification && typeof course.certification === 'object') {
    const c = JSON.parse(JSON.stringify(course.certification));
    c.sources = (Array.isArray(c.sources) ? c.sources : []).filter((x) => x && safeHttps(x.url)).map((x) => ({ title: String(x.title || x.url), url: String(x.url) }));
    out.certification = c;
  }
  return out;
}
// Dark and high-contrast themes show domain text in the domain's own (bright) colour; light themes use the AA `text` shade.
function domainThemeCss() {
  const vars = meta.domains.filter((d) => d.text).map((d) => `--dtext-${String(d.id).replace(/\D.*$/, '').slice(-1)}: ${d.color};`).join(' ');
  return vars ? `<style id="course-theme">body.theme-dark, body.theme-contrast { ${vars} }</style>` : '';
}
// Content-Security-Policy for hosts that cannot set headers (GitHub Pages). Code labs (course.config.js codeLabs.skulpt)
// load the in-browser Python runtime from jsDelivr, so that origin is added to script-src only for those courses.
const SKULPT = ['https://cdn.jsdelivr.net/npm/skulpt@1.2.0/dist/skulpt.min.js', 'https://cdn.jsdelivr.net/npm/skulpt@1.2.0/dist/skulpt-stdlib.js'];
function cspHtml() {
  const skulpt = !!(course.codeLabs && course.codeLabs.skulpt);
  const script = "script-src 'self' 'unsafe-inline'" + (skulpt ? ' https://cdn.jsdelivr.net' : '');
  return `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; ${script}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'">`
    + (skulpt ? '\n' + SKULPT.map((u) => `<script src="${u}" defer></script>`).join('\n') : '');
}
function courseHeadHtml() {
  return `<title>${esc(course.name)} Study Buddy</title>
${cspHtml()}
<script>var COURSE = window.COURSE = ${JSON.stringify(coursePublic())};</script>
${domainThemeCss()}`.trimEnd();
}
function brandHtml() {
  return `    <div class="book-badge">${esc(course.examCode)}</div>
    <h1>${esc(course.shortName)} Study Buddy</h1>
    <p>${esc(course.name)} ${esc(course.examCode)} Exam Prep</p>`;
}
function examConstantsJs() {
  const weights = Object.fromEntries(meta.domains.map((d) => [d.name, d.pct]));
  return `// ${course.examCode} exam constants (generated from course.config.js and content/src/meta.js)
const PQ_EXAM_SECONDS = ${course.exam.minutes * 60};
const PQ_EXAM_MAX_Q = ${course.exam.maxQuestions};
const PQ_DOMAIN_WEIGHTS = ${JSON.stringify(weights)};
// What learners see for each weight (the official range when meta.js gives one, else "<pct>%")
const PQ_DOMAIN_WEIGHT_LABELS = ${JSON.stringify(Object.fromEntries(meta.domains.map((d) => [d.name, weightLabel(d)])))};
// A practice-readiness line for the pass/fail verdict (Microsoft exams pass at a scaled 700 of 1000, which is not a percentage of questions right).
const PQ_PRACTICE_PASS_PCT = ${course.exam.passPct};
// Domain -> chapters whose lessons cover it (used to link missed questions back to lessons)
const PQ_DOMAIN_CHAPTERS = ${JSON.stringify(domainChapters())};
const PQ_STATS_KEY = '${jsq(coursePublic().storagePrefix)}_pq_stats';`;
}

// ---------- HTML: domains page ----------
// With outline versions, domain names are wrapped so the page can show an outline's renamed domain (domainNames).
const dname = (d) => (outlines.length ? `<span data-domain-name="${esc(String(d.id)).replace(/"/g, '&quot;')}">${esc(d.name)}</span>` : esc(d.name));
function domainsHtml() {
  const rows = meta.domains.map((d) => `        <div class="domain-row">
          <div class="domain-name">${d.id} ${dname(d)}</div>
          <div class="domain-bar-wrap"><div class="domain-bar" style="width:${d.pct}%;background:${d.color}"></div></div>
          <div class="domain-pct" style="color:${textRef(d)}">${esc(weightLabel(d))}</div>
        </div>`).join('\n');
  const acc = meta.domains.map((d) => `      <div class="accordion">
        <div class="accordion-header" onclick="toggleAccordion(this)">
          <div class="acc-left">
            <span class="acc-badge" style="background:${d.bg};color:${textRef(d)}">${d.id}</span>
            <span>${dname(d)}</span>
            <span class="acc-pct">— ${esc(weightLabel(d))} of exam</span>
          </div>
          <span class="acc-arrow">▶</span>
        </div>
        <div class="accordion-body">
          <div class="accordion-body-inner">
${d.objectives.map((o) => `            <div class="obj-block">
              <div class="obj-num">${esc(V.objective)} ${o.num}</div>
              <div class="obj-title">${esc(o.title)}</div>
              <div class="obj-cols">
                <ul>
${o.bullets.map((b) => `                  <li>${esc(b)}</li>`).join('\n')}
                </ul>
              </div>
            </div>`).join('\n')}
          </div>
        </div>
      </div>`).join('\n');
  return `    <div id="page-domains" class="page">
      <div class="dashboard-hero">
        <h2>Exam ${esc(V.domains)} &amp; Weightings</h2>
        <p>${domainsIntro()}</p>
      </div>
      <div class="card" style="margin-bottom:20px">
        <h3><span class="icon">🎯</span> ${esc(V.domain)} Weightings</h3>
${rows}
      </div>
${outlinesHtml()}      <div class="section-title">Exam ${esc(V.objectives)} — Click Any ${esc(V.domain)} to Expand</div>
${acc}
      <div class="card">
        <h3><span class="icon">📋</span> Exam Details</h3>
        <ul class="topic-list">
${meta.examDetails.map((x) => `          <li>${esc(x)}</li>`).join('\n')}
        </ul>
      </div>
      <div class="card">
        <h3><span class="icon">💡</span> Exam Tips</h3>
        <ul class="topic-list">
${meta.examTips.map((x) => `          <li>${esc(x)}</li>`).join('\n')}
        </ul>
      </div>
${allNumbersHtml()}
    </div>
`;
}

// ---------- HTML: Numbers to know (chapter `numbers`, ms-template-v2) ----------
const safeUrl = (u) => (/^https:\/\//i.test(String(u || '')) ? String(u) : '');
function numbersRowsHtml(list, withChapter) {
  return list.map(({ n, c }) => `            <tr>
${withChapter ? `              <td>${esc(c.title)}</td>\n` : ''}              <td><strong>${esc(n.concept)}</strong></td>
              <td>${esc(n.value)}</td>
              <td>${esc(n.meaning)}${n.caveat ? `<span class="num-caveat">Caveat: ${esc(n.caveat)}</span>` : ''}</td>
              <td>${esc(n.exam)}</td>
              <td>${safeUrl(n.source) ? `<a href="${esc(safeUrl(n.source)).replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer">Source</a>` : ''}</td>
            </tr>`).join('\n');
}
function numbersTableHtml(list, withChapter) {
  return `        <div class="numbers-wrap">
          <table class="numbers-table">
            <thead><tr>${withChapter ? '<th scope="col">Chapter</th>' : ''}<th scope="col">Concept</th><th scope="col">Value</th><th scope="col">What it means</th><th scope="col">Why it matters on the exam</th><th scope="col">Source</th></tr></thead>
            <tbody>
${numbersRowsHtml(list, withChapter)}
            </tbody>
          </table>
        </div>`;
}
// ms-template-v3 "Commonly confused" pairs: a (one value), b (the value it is mixed up with), tip (how to tell them apart).
function confusedHtml(list, withChapter, id) {
  if (!list.length) return '';
  const chTitle = (cid) => { const c = chapters.find((x) => x.id === cid); return c ? c.title : cid; };
  return `        <h4 class="confused-title" id="${id}">Commonly confused</h4>
        <div class="numbers-wrap">
          <table class="numbers-table confused-table" aria-labelledby="${id}">
            <thead><tr>${withChapter ? '<th scope="col">Chapter</th>' : ''}<th scope="col">This</th><th scope="col">Not to be confused with</th><th scope="col">How to tell them apart</th></tr></thead>
            <tbody>
${list.map((x) => `            <tr>
${withChapter ? `              <td>${esc(x.ch.map(chTitle).join(', '))}</td>\n` : ''}              <td><strong>${esc(x.a)}</strong></td>
              <td><strong>${esc(x.b)}</strong></td>
              <td>${esc(x.tip)}</td>
            </tr>`).join('\n')}
            </tbody>
          </table>
        </div>`;
}
function chapterNumbersHtml(c) {
  const conf = numbersConfused.filter((x) => x.ch.includes(c.id));
  if (!c.numbers.length && !conf.length) return '';
  return `      <div class="card numbers-card" id="numbers-${c.id}">
        <h3><span class="icon">🔢</span> Numbers to know</h3>
${c.numbers.length ? numbersTableHtml(c.numbers.map((n) => ({ n, c })), false) + '\n' : ''}${conf.length ? confusedHtml(conf, false, `confused-${c.id}`) + '\n' : ''}      </div>
`;
}
function allNumbersHtml() {
  const list = chapters.flatMap((c) => c.numbers.map((n) => ({ n, c })));
  if (!list.length && !numbersConfused.length) return '';
  return `      <div class="card numbers-card" id="numbers-all">
        <h3><span class="icon">🔢</span> Numbers to know — all chapters</h3>
${list.length ? numbersTableHtml(list, true) + '\n' : ''}${numbersConfused.length ? confusedHtml(numbersConfused, true, 'confused-all') + '\n' : ''}      </div>`;
}
// ms-template-v3 chapter "Hands-on on Microsoft Learn" card: learnLabs [{ title, url (https), minutes? }].
// isc2-template-v1: course.config.js links.labsLabel replaces the heading (and links.labsNote the line under it).
function learnLabsHtml(c) {
  const ok = (c.learnLabs || []).filter((l) => l && safeUrl(l.url));
  if (!ok.length) return '';
  const L = course.links || {};
  const label = L.labsLabel ? String(L.labsLabel) : 'Hands-on on Microsoft Learn';
  const note = L.labsNote ? String(L.labsNote) : (L.labsLabel ? 'Hands-on exercises. They open in a new tab.' : 'Official exercises in your own Azure subscription. They open in a new tab.');
  return `      <div class="card learn-labs-card" id="learnlabs-${c.id}">
        <h3><span class="icon">🧑‍💻</span> ${esc(label)}</h3>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:10px">${esc(note)}</p>
        <ul class="topic-list learn-lab-list">
${ok.map((l) => `          <li><a href="${esc(safeUrl(l.url)).replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer">${esc(l.title || l.url)}</a>${Number.isFinite(l.minutes) && l.minutes > 0 ? ` <span class="ll-min">(about ${Math.round(l.minutes)} min)</span>` : ''}</li>`).join('\n')}
        </ul>
      </div>
`;
}
// ms-template-v3 flashcard back extras (same markup as fcExtraHtml in index.html): notes (plain text), learnModule { title, url }.
function fcExtraHtml(card) {
  if (!card) return '';
  const notes = typeof card.notes === 'string' && card.notes.trim() ? `<p class="fc-notes">${esc(card.notes).replace(/"/g, '&quot;').replace(/'/g, '&#39;')}</p>` : '';
  const m = card.learnModule;
  const u = m && safeUrl(m.url);
  const q = (x) => esc(x).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const link = u ? `<p class="fc-learn">📘 <a href="${q(u)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${q(m.title || u)}</a></p>` : '';
  return notes + link;
}
// Knowledge checks: one array of items per topic (index matches the chapter's topics). Chapters without any are left out.
function knowledgeChecksJs() {
  const out = {};
  chapters.forEach((c) => {
    const kc = c.knowledgeChecks || [];
    if (!kc.some((x) => Array.isArray(x) && x.length)) return;
    out[c.id] = c.topics.map((_, i) => (Array.isArray(kc[i]) ? kc[i] : []).map((it) => Object.assign({ q: it.q, opts: it.opts, ans: it.ans, explain: it.explain }, typeof it.manager === 'string' && it.manager.trim() ? { manager: it.manager } : {})));
  });
  return `const KNOWLEDGE_CHECKS = ${json(out)};`;
}

// ---------- HTML: chapter pages ----------
// An overview chapter with no objectives of its own lists every domain instead.
function objectivesListHtml(c) {
  if (c.objectives.length) return c.objectives.map((o) => `          <li><strong>${esc(V.objective)} ${o.num}</strong> — ${esc(o.title)}</li>`).join('\n');
  return meta.domains.map((d) => `          <li><strong>${esc(V.domain)} ${d.id}</strong> — ${esc(d.name)} (${esc(weightLabel(d))})</li>`).join('\n')
    + `\n          <li class="sub">This chapter introduces all ${meta.domains.length} ${esc(V.domainsLc)} at a high level</li>`;
}
const BADGE = {
  'click-match': ['badge-drag', 'Click &amp; Match'],
  'click-order': ['badge-drag', 'Click &amp; Order'],
  'fill-blank': ['badge-fill', 'Fill in Blank'],
  'code-lab': ['badge-code', 'Code Lab'],
};
function chapterHtml(c, i) {
  const n = i + 1;
  const last = i === chapters.length - 1;
  const labs = c.labs.map((a) => `        <div class="lab-card" id="lab-card-${a.id}">
          <div class="lab-card-header"><h3>${esc(a.title)}</h3><span class="lab-type-badge ${BADGE[a.type][0]}">${BADGE[a.type][1]}</span></div>
          <p class="lab-instructions">${esc(a.instructions)}</p>
          <div id="lab-body-${a.id}"></div>
        </div>`).join('\n');
  const scen = c.scenarios.map(([q, a]) => `          <div class="scenario-item"><div class="scenario-q" onclick="toggleScenario(this)"><span class="scenario-toggle-icon">▶</span><span class="sq-text">📌 ${esc(q)}</span></div><div class="scenario-a"><span class="sa-label">✅ Answer</span>${esc(a)}</div></div>`).join('\n');
  const fc0 = c.flashcards[0] || { term: '', def: '' };
  const richCards = c.flashcards.some((f) => (typeof f.notes === 'string' && f.notes.trim()) || (f.learnModule && safeUrl(f.learnModule.url)));
  const nextBtn = last
    ? `<button class="btn btn-success" onclick="markComplete('${c.id}');showPage('dashboard',null)" style="background:var(--accent-text);color:#fff;padding:10px 24px;border-radius:8px;font-size:14px;font-weight:700;border:none;cursor:pointer">Mark Complete &amp; Finish! 🎉</button>`
    : `<button class="btn btn-primary" onclick="markComplete('${c.id}');showPage('${chapters[i + 1].id}',null)">Mark Complete &amp; Next Chapter ▶</button>`;
  return `    <!-- ===== CHAPTER ${n} ===== -->
    <div id="page-${c.id}" class="page">
      <div class="chapter-hero">
        <div class="ch-num-big">Chapter ${n}</div>
        <h2>${esc(c.title)}</h2>
        <p>${esc(c.hero)}</p>
      </div>
      <div class="card">
        <h3><span class="icon">🎯</span> Exam ${esc(V.objectives)} Covered</h3>
        <ul class="topic-list">
${objectivesListHtml(c)}
        </ul>
      </div>
      <div class="card">
        <div class="topic-viewer-header">
          <h3><span class="icon">📖</span> Key Topics</h3>
          <span class="topic-counter" id="tc-${c.id}">Topic 1 of ${c.topics.length}</span>
        </div>
        <div class="topic-dots" id="tdots-${c.id}"></div>
        <div class="topic-viewer" id="topic-viewer-${c.id}"><div style="text-align:center;padding:30px;color:var(--text-muted)">Loading topics…</div></div>
        <div class="topic-progress-row" style="display:flex;align-items:center;gap:10px;margin:12px 0 6px">
          <span style="font-size:12px;color:var(--text-muted)" id="tp-label-${c.id}">0 of ${c.topics.length} topics covered</span>
          <div style="flex:1;height:6px;background:var(--border);border-radius:3px;overflow:hidden">
            <div id="tp-bar-${c.id}" style="height:100%;background:var(--accent);border-radius:3px;width:0%;transition:width 0.4s"></div>
          </div>
        </div>
        <div class="topic-nav-bar">
          <button class="btn btn-outline" id="tp-prev-${c.id}" onclick="prevTopic('${c.id}')" disabled>← Previous</button>
          <button class="btn btn-primary" id="tp-next-${c.id}" onclick="nextTopic('${c.id}')">Next Topic ▶</button>
        </div>
      </div>
${chapterNumbersHtml(c)}      <div class="card">
        <h3><span class="icon">🏋️</span> Training Scenarios</h3>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:12px">Click any scenario to reveal the answer.</p>
        <div class="scenarios-list">
${scen}
        </div>
      </div>
      <!-- PRACTICE LABS -->
      <div id="lab-section-${c.id}" class="lab-section">
        <h3 style="font-size:16px;font-weight:800;margin-bottom:14px">🧪 Practice Labs</h3>
${labs}
      </div>
${learnLabsHtml(c)}      <div class="card flashcard-section">
        <h3><span class="icon">🃏</span> Flashcards — Click to Flip</h3>
        <div class="flashcard-controls">
          <button class="btn btn-outline" onclick="prevCard('${c.id}')">◀ Prev</button>
          <span class="flashcard-counter" id="fc-${c.id}-counter">1 / ${c.flashcards.length}</span>
          <button class="btn btn-outline" onclick="nextCard('${c.id}')">Next ▶</button>
        </div>
        <div class="flashcard-wrap" onclick="flipCard('${c.id}')">
          <div class="flashcard" id="fc-${c.id}">
            <div class="flashcard-front"><div class="hint">Term</div><div class="term" id="fc-${c.id}-term">${esc(fc0.term)}</div></div>
            <div class="flashcard-back${richCards ? ' fc-rich' : ''}"><div class="hint">Definition</div><div class="definition" id="fc-${c.id}-def">${esc(fc0.def)}</div>${richCards ? `<div class="fc-extra" id="fc-${c.id}-extra">${fcExtraHtml(fc0)}</div>` : ''}</div>
          </div>
        </div>
      </div>
      <div class="card" style="margin-bottom:20px">
        <h3><span class="icon">❓</span> Knowledge Check</h3>
        <p class="quiz-inchapter-hint">After each run you can <strong>review highlighted topics</strong> (below your score) and use <strong>Retake quiz</strong> for another pass.</p>
        <div id="quiz-${c.id}"></div>
        <div id="quiz-remediation-${c.id}"></div>
      </div>
      <div class="card">
        <h3><span class="icon">📝</span> My Study Notes</h3>
        <textarea class="notes-area" id="notes-${c.id}" placeholder="Type your notes for Chapter ${n} here..."></textarea>
        <div class="notes-save"><button class="btn btn-primary" onclick="saveNotes('${c.id}')">Save Notes</button> <span id="notes-${c.id}-status" style="font-size:13px;color:var(--accent);margin-left:8px"></span></div>
      </div>
      <div style="margin-top:20px;text-align:right">
        ${nextBtn}
      </div>
    </div>
`;
}

// ---------- JS data blocks ----------
function titlesJs() {
  const ch = chapters.map((c, i) => `  ${c.id}: ${JSON.stringify(`Ch ${i + 1}: ${c.title}`)}`).join(',\n');
  return `const chapterTitles = {
  dashboard: 'Dashboard', domains: ${JSON.stringify('Exam ' + V.domains)}, acronyms: 'Acronym Flashcards', terminology: 'Terminology', practiceQuiz: 'Practice Quiz',
${ch},
  'admin-qbank-dashboard': 'Question Bank', 'admin-qbank-import': 'Import Questions',
  'admin-qbank-review': 'Review Studio', 'admin-qbank-drafts': 'Draft Queue',
  'admin-qbank-browse': 'Browse Question Bank'${course.certification ? ",\n  journey: 'Certification Journey'" : ''}
};`;
}
const byChapter = (fn) => `{\n${chapters.map((c) => `  ${c.id}: ${fn(c)}`).join(',\n')}\n}`;

function acronymQuizJs() {
  const list = acronyms.slice(0, Math.min(10, acronyms.length));
  const items = list.map((x, i) => {
    const pool = acronyms.filter((y) => y.a !== x.a);
    const d = [0, 1, 2].map((k) => pool[(i * 7 + k * 13 + 3) % pool.length].d);
    const pos = i % 4;
    const opts = d.slice();
    opts.splice(pos, 0, x.d);
    return { q: `What does ${x.a} stand for?`, opts, ans: pos };
  });
  return `const acronymQuiz = ${json(items)};`;
}

// ---------- practice bank ----------
// isc2-template-v1 optional item fields, copied only when given: `level` 1-3 -> `diff` -1/0/+1 (unless `diff` is given;
// a logit, about -3..3, used by the adaptive exam), `manager` (plain text, "Think like a manager"), `obj` (objective
// number string or array of them).
function practiceExtras(p, c) {
  const at = `${c.id} practice "${String(p.q).slice(0, 40)}"`;
  const x = {};
  if (p.diff !== undefined) {
    if (!Number.isFinite(Number(p.diff)) || Math.abs(Number(p.diff)) > 4) throw new Error(`${at}: diff must be a number from -4 to 4`);
    x.diff = Number(p.diff);
  } else if (p.level !== undefined) {
    if (![1, 2, 3].includes(Number(p.level))) throw new Error(`${at}: level must be 1, 2 or 3`);
    x.diff = Number(p.level) - 2;
  }
  if (p.manager !== undefined) {
    if (typeof p.manager !== 'string' || !p.manager.trim()) throw new Error(`${at}: manager must be non-empty plain text`);
    x.manager = p.manager;
  }
  if (p.obj !== undefined) {
    const list = Array.isArray(p.obj) ? p.obj.map(String) : [String(p.obj)];
    if (!list.length || list.some((o) => !Object.prototype.hasOwnProperty.call(meta.objectives || {}, o) && !/^\d+(\.\d+)*$/.test(o))) throw new Error(`${at}: obj must be objective numbers`);
    x.obj = Array.isArray(p.obj) ? list : list[0];
  }
  return x;
}
function buildPractice() {
  const topicOf = (c) => meta.domains.find((d) => d.id === c.domain).name;
  let num = 0;
  const bank = [];
  const expl = {};
  chapters.forEach((c) => {
    (c.practice || []).forEach((p) => {
      num++;
      const letters = 'ABCDEF'.slice(0, p.o.length).split('');
      const topic = topicOf(c);
      bank.push(Object.assign({ num, q: p.q, opts: letters.map((L, k) => [L, p.o[k]]), ans: p.a, topic }, practiceExtras(p, c)));
      const correct = p.a.split('');
      expl[String(num)] = {
        correct: correct.map((L) => `<strong>${L})</strong> <strong>${esc(p.o[letters.indexOf(L)])}</strong> is correct.`).join(' ') + ` <br>${p.e}`,
        wrong: letters.filter((L) => !correct.includes(L)).map((L) => `<strong>${L})</strong> <em>${esc(p.o[letters.indexOf(L)])}</em> — ${(p.w && p.w[L]) || 'This does not meet the requirements of the scenario.'}`).join('<br>'),
        domain: topic,
      };
    });
  });
  return { bank, expl };
}

// ---------- seeds ----------
// Lab titles in content carry a leading emoji ('🎯 Match the ports'); the seed keeps the words only. A title that does not
// start with an emoji or pictograph is kept whole (ms-template-v3; earlier versions always dropped the first word).
const LEAD_PICTO = /^(?:[\p{Extended_Pictographic}\p{Regional_Indicator}][\u{FE0F}\u{200D}\u{20E3}\p{Extended_Pictographic}\p{Emoji_Modifier}]*)+\s*/u;
function seedLabTitle(title) {
  const t = String(title);
  const out = t.replace(LEAD_PICTO, '');
  return out.trim() ? out : t;
}
function seedsSql() {
  const cid = course.seed.courseId;
  const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
  const mods = chapters.map((c, i) => `  ('m-ch${i + 1}-0000-0000-00000000000${i + 1}', '${cid}', '${c.id}', ${q(c.title)}, ${i + 1}, ${c.topics.length}, ${c.flashcards.length}, ${c.quiz.length}, 1)`).join(',\n');
  const labs = [];
  chapters.forEach((c, i) => c.labs.forEach((a, k) => {
    labs.push(`  ('l-ch${i + 1}-0${k + 1}', 'm-ch${i + 1}-0000-0000-00000000000${i + 1}', ${q(a.id)}, ${q(seedLabTitle(a.title))}, ${q(a.type)}, ${q(a.instructions)}, 100, 70, ${k + 1}, 1)`);
  }));
  return `INSERT INTO courses (id, slug, exam_code, title, description, vendor, version, chapter_count, passing_score, is_active)
VALUES (
  '${cid}',
  ${q(course.slug)},
  ${q(course.examCode)},
  ${q(course.name)},
  ${q(course.description)},
  ${q(course.vendor || 'Microsoft')},
  ${q(course.seed.version)},
  ${chapters.length},
  ${Number(course.seed.passingScore).toFixed(2)},
  1
);

INSERT INTO modules (id, course_id, slug, title, sort_order, topic_count, flashcard_count, quiz_question_count, is_active)
VALUES
${mods};

INSERT INTO labs (id, module_id, activity_id, title, lab_type, instructions, max_score, passing_score, sort_order, is_active)
VALUES
${labs.join(',\n')};

INSERT INTO course_enrollments (id, user_id, course_id, enrolled_by, is_active)
VALUES
  ('e-admin-sx-0000000000001', 'u-admin-0000-0000-000000000001', '${cid}', 'u-admin-0000-0000-000000000001', 1),
  ('e-demo-sx-00000000000001', 'u-demo-0000-0000-000000000002',  '${cid}', 'u-admin-0000-0000-000000000001', 1);

INSERT INTO user_lab_entitlements (id, user_id, lab_id, granted_by)
SELECT 'ent-demo-' || l.id, 'u-demo-0000-0000-000000000002', l.id, 'u-admin-0000-0000-000000000001'
FROM labs l
WHERE l.module_id IN (${chapters.map((c, i) => `'m-ch${i + 1}-0000-0000-00000000000${i + 1}'`).join(', ')});`;
}

// ---------- question images ----------
// ms-template-v3: course-owned content/src/question-images.json { "<num>": ["file.png", ...] } is written into
// question_images.js. A bare file name is served from quiz_images/; a relative path is kept. quiz_data_full.js may still
// add its own entries into QUESTION_IMAGES at load (that wins for the same number, as before).
const IMG_PATH = /^(?!.*\.\.)(?!\/)[A-Za-z0-9_][A-Za-z0-9_.\-\/]*\.(?:png|jpe?g|gif|webp|svg)$/i;
function questionImages() {
  const f = path.join(src, 'question-images.json');
  if (!fs.existsSync(f)) return {};
  const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('question-images.json must be an object { "<num>": ["file.png"] }');
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith('_')) continue; // comments
    if (!/^\d+$/.test(k)) throw new Error(`question-images.json: key "${k}" is not a question number`);
    const list = Array.isArray(v) ? v : [v];
    out[k] = list.map((x) => {
      const p = String(x).trim();
      if (!IMG_PATH.test(p)) throw new Error(`question-images.json: ${k}: "${p}" is not a relative image path`);
      return p.includes('/') ? p : 'quiz_images/' + p;
    });
  }
  return out;
}

// ---------- main ----------
function main() {
  // index.html
  const idxPath = path.join(spa, 'index.html');
  let h = fs.readFileSync(idxPath, 'utf8');
  h = splice(h, 'course', courseHeadHtml(), true);
  h = splice(h, 'brand', brandHtml(), true);
  h = splice(h, 'examConstants', examConstantsJs(), false);
  const ct = courseText();
  h = h.replace(/(<span data-course="(\w+)">)[^<]*(<\/span>)/g, (m, a, k, b) => {
    if (!(k in ct)) throw new Error('unknown data-course key: ' + k);
    return a + esc(ct[k]) + b;
  });
  h = splice(h, 'nav', navHtml(), true);
  h = splice(h, 'dashcards', dashHtml(), true);
  h = splice(h, 'domains', domainsHtml(), true);
  h = splice(h, 'chapters', chapters.map(chapterHtml).join('\n'), true);
  h = splice(h, 'acronymsList', `const acronymsList = ${json(acronyms.map((x) => ({ a: x.a, d: x.d, m: x.m })))};`, false);
  h = splice(h, 'acronymQuiz', acronymQuizJs(), false);
  h = splice(h, 'chapterTitles', titlesJs(), false);
  h = splice(h, 'flashcards', `const flashcards = ${byChapter((c) => json(c.flashcards))};`, false);
  h = splice(h, 'quizzes', `const quizzes = ${byChapter((c) => json(c.quiz))};`, false);
  h = splice(h, 'termGroups', `const termGroups = ${json(termGroups)};`, false);
  h = splice(h, 'KNOWLEDGE_CHECKS', knowledgeChecksJs(), false);
  h = splice(h, 'TOPICS', `const TOPICS = ${byChapter((c) => json(c.topics))};`, false);
  h = splice(h, 'CH_TOPIC_COUNTS', `const CH_TOPIC_COUNTS = { ${chapters.map((c) => `${c.id}:${c.topics.length}`).join(', ')} };`, false);
  h = splice(h, 'PQ_TOPICS', `const PQ_TOPICS = ${JSON.stringify(meta.domains.map((d) => d.name))};`, false);
  h = splice(h, 'PQ_TOPIC_COLORS', `const PQ_TOPIC_COLORS = ${JSON.stringify(Object.fromEntries(meta.domains.map((d) => [d.name, d.color])))};\nconst PQ_TOPIC_TEXT_COLORS = ${JSON.stringify(Object.fromEntries(meta.domains.map((d) => [d.name, textRef(d)])))};`, false);
  const cards = chapters.reduce((n, c) => n + c.flashcards.length, 0);
  h = h.replace(/(id="stat-cards">)[^<]*/, `$1${cards}`);
  fs.writeFileSync(idxPath, h);

  // practice bank
  const { bank, expl } = buildPractice();
  fs.writeFileSync(path.join(spa, 'quiz_data.js'), `const QUIZ_BANK = ${JSON.stringify(bank)};\n`);
  fs.writeFileSync(path.join(spa, 'explanations.js'), `// Generated by scripts/build-content.js — ${course.name} ${course.examCode} practice explanations\nconst EXPLANATIONS = ${json(expl)};\nif (typeof module !== 'undefined') module.exports = { EXPLANATIONS };\n`);
  fs.writeFileSync(path.join(spa, 'question_images.js'), `const QUESTION_IMAGES = ${JSON.stringify(questionImages())};\nif (typeof module !== 'undefined') module.exports = { QUESTION_IMAGES };\n`);
  fs.mkdirSync(path.join(root, 'content', 'question-bank'), { recursive: true });
  fs.writeFileSync(path.join(root, 'content', 'question-bank', 'questions.json'), JSON.stringify(bank, null, 2) + '\n');

  // labs.js
  const lp = path.join(spa, 'labs.js');
  let lj = fs.readFileSync(lp, 'utf8');
  const k = lj.indexOf('var LABS = {');
  if (k < 0) throw new Error('LABS marker missing');
  const labsObj = Object.fromEntries(chapters.map((c) => [c.id, { notebook: null, activities: c.labs }]));
  lj = lj.slice(0, k) + `var LABS = ${json(labsObj)};\n`;
  fs.writeFileSync(lp, lj);

  // root redirect page
  const rp = path.join(root, 'index.html');
  if (fs.existsSync(rp)) {
    let r = fs.readFileSync(rp, 'utf8');
    r = r.replace(/<title>[^<]*<\/title>/, `<title>${esc(course.shortName)} Study Buddy</title>`)
      .replace(/(<h1>Opening )[^<]*(<\/h1>)/, `$1${esc(course.shortName)} Study Buddy$2`);
    fs.writeFileSync(rp, r);
  }

  // seeds
  const sp = path.join(root, 'db', 'seeds.sql');
  let s = fs.readFileSync(sp, 'utf8');
  const B = '-- @@BEGIN content@@', E = '-- @@END content@@';
  if (!s.includes(B)) throw new Error('seeds markers missing');
  s = s.slice(0, s.indexOf(B) + B.length) + '\n' + seedsSql() + '\n' + s.slice(s.indexOf(E));
  fs.writeFileSync(sp, s);

  console.log(`Built: ${chapters.length} chapters, ${chapters.reduce((n, c) => n + c.topics.length, 0)} topics, ${cards} flashcards, ${chapters.reduce((n, c) => n + c.quiz.length, 0)} chapter quiz Qs, ${bank.length} practice Qs, ${chapters.reduce((n, c) => n + c.labs.length, 0)} labs.`);
}
// Run as a script: build. Required (tests): export the pure helpers without writing anything.
if (require.main === module) main();
else module.exports = { weightLabel, seedLabTitle, fcExtraHtml, learnLabsHtml, confusedHtml, legacyPairs, questionImages, outlines, outlinesHtml, fmtDate, practiceExtras, coursePublic, examPublic };
