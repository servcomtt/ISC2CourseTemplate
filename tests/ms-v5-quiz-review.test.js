'use strict';
// ms-template-v5: chapter-quiz Previous/Review keeps recorded answers and never scores a question twice.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'content', 'study-spa', 'index.html'), 'utf8');
function fnSource(name) {
  const start = html.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name + ' missing');
  let i = html.indexOf('{', start), depth = 0;
  for (; i < html.length; i++) { if (html[i] === '{') depth++; else if (html[i] === '}' && --depth === 0) break; }
  return html.slice(start, i + 1);
}

function sandbox() {
  const ctx = {
    state: { quizIndex: {}, quizAnswered: {}, quizScore: {}, quizPerAnswer: {}, quizCorrect: {}, quizAttempted: {} },
    quizzes: { ch1: [{ q: 'a', ans: 0 }, { q: 'b', ans: 1 }, { q: 'c', ans: 2 }] },
    rendered: 0, saveState() {}, renderQuiz() { ctx.rendered++; }, syncChapterQuizRemediation() {}, queueMicrotask() {},
  };
  vm.createContext(ctx);
  vm.runInContext(['quizRecordedAnswer', 'answerQuiz', 'nextQuiz', 'prevQuiz'].map(fnSource).join('\n'), ctx);
  return ctx;
}

test('answering again after Previous does not count the question twice', () => {
  const c = sandbox();
  vm.runInContext("answerQuiz('ch1', 0); nextQuiz('ch1'); answerQuiz('ch1', 0); prevQuiz('ch1'); answerQuiz('ch1', 2);", c);
  assert.equal(c.state.quizAttempted.ch1, 2);
  assert.equal(c.state.quizCorrect.ch1, 1);
  assert.equal(c.state.quizAnswered.ch1, 0, 'recorded answer shown, not the new click');
});

test('Next onto an already answered question restores its answer', () => {
  const c = sandbox();
  vm.runInContext("answerQuiz('ch1', 0); nextQuiz('ch1'); answerQuiz('ch1', 1); prevQuiz('ch1'); nextQuiz('ch1');", c);
  assert.equal(c.state.quizIndex.ch1, 1);
  assert.equal(c.state.quizAnswered.ch1, 1);
  vm.runInContext("nextQuiz('ch1');", c);
  assert.equal(c.state.quizAnswered.ch1, null, 'unanswered question starts empty');
});

test('quiz markup offers Previous and Review answers', () => {
  assert.match(html, /onclick="prevQuiz\('\$\{ch\}'\)">◀ Previous</);
  assert.match(html, /Review answers/);
  assert.match(html, /\.topic-example \{/);
});

test('.gitignore does not hide engine or content files (glob character classes)', () => {
  const { execFileSync } = require('node:child_process');
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gi-'));
  fs.copyFileSync(path.join(__dirname, '..', '.gitignore'), path.join(dir, '.gitignore'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  const probe = ['server.js', 'routes/ai.js', 'content/src/ch1.js', 'content/study-spa/index.html', 'scripts/build-content.js', 'tests/x.test.js', 'course.config.js'];
  for (const p of probe) { fs.mkdirSync(path.join(dir, path.dirname(p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), ''); }
  let out = '';
  try { out = execFileSync('git', ['check-ignore', ...probe], { cwd: dir, encoding: 'utf8' }); } catch (e) { out = e.stdout || ''; }
  assert.equal(out.trim(), '', 'ignored by .gitignore: ' + out);
});
