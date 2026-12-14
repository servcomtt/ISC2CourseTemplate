'use strict';
// ms-template-v9: interactive items do not print their plain-choice fallback as "The correct answer is".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'content', 'study-spa', 'index.html'), 'utf8');

test('pqFormatExplanationForDisplay skips the answer-letter header for interactive items', () => {
  const fn = html.slice(html.indexOf('function pqFormatExplanationForDisplay'), html.indexOf('function pqNormalizeExplanation'));
  assert.match(fn, /const head = pqTypeHandler\(q\) \? '' :/);
});
