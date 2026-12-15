# CLAUDE.md

ISC2CourseTemplate (H:\COURSES\ISC2\ISC2CourseTemplate, github.com/servcomtt/ISC2CourseTemplate) — the master engine
for the ISC2 Study Buddy apps (CC, SSCP, CCSP, CISSP). Forked from MSCourseTemplate at ms-template-v9 (history kept; tag
`ms-template-v9-fork` marks the fork point), which itself was forked from the CompTIA CourseTemplate at template-v11 (tag
`coursetemplate-v11`). Separate engine, versioned `isc2-template-vN`: Microsoft (MSCourseTemplate) and CompTIA fixes are
ported by hand or cherry-picked, and each one is listed under "Ported from other templates" below. It ships a small
ISC2-style SAMPLE course ("Example+", EX0-001: 2 domains, 2 chapters, one item of every question type, an adaptive (CAT)
exam, two outline versions and a certification journey). Express + SQLite API serving a single-page study app, plus the
question-importer service. Node >= 20, CommonJS, no build step, no framework.

Read `docs/TEMPLATE.md` first: it says which files are engine (shared, synced into every course) and which are
course-owned. **Change engine code here, never inside a course**, then sync it out.

## Commands

```bash
npm install
cp .env.example .env            # then edit secrets
npm run db:init && npm run db:seed
npm run dev                     # nodemon server.js -> http://localhost:3001
npm test                        # scripts/run-tests.js (tests/**/*.test.js + importer tests)
node scripts/build-content.js   # regenerate index.html regions, quiz_data.js, explanations.js, labs.js data, questions.json, seeds
npm run check:question-sync
node scripts/sync-template.js --write-manifest        # after any engine change (bump templateVersion first)
node scripts/sync-template.js "../CISSP"   # dry run of a sync into a course; add --apply to write
```

DB-backed tests need the native `better-sqlite3` build for the OS they run on (run `npm test` where `npm install` ran).

## How a course is described

- `course.config.js`: identity (slug, storagePrefix, name, shortName, examCode, vendor), exam simulation (maxQuestions,
  minutes, passPct, scoring 'isc2', mode 'cat' + cat settings), AI topic area, seed ids, outline counts and content
  minimums for tests, bank-quality allowlists; isc2-template-v1 options `isc2`, `links`, `certification`.
- `content/src/meta.js`: domains (weights, colours, objectives), chapters (id, domain, objectives), exam details/tips,
  optional `outlines` (exam outline versions with dated weights and change notes).
- Engine modules with pure, node-testable maths: `content/study-spa/assets/cat-engine.js` (adaptive exam) and
  `assets/journey.js` (certification journey).
- `content/src/chN.js`: topics, scenarios, labs, flashcards, chapter quiz, practice questions. `terms.js`, `acronyms.js`.
- `content/study-spa/quiz_data_full.js`: optional full provided bank (nums 1000+), generated per course by
  `scripts/import-private-qa.py` (course-owned).

Do not hand-edit generated regions (`@@BEGIN/@@END`), `data-course` spans, `quiz_data.js`, `explanations.js`,
`questions.json` or the seeds content block: edit the sources and rebuild.

## Engine rules

- No course names, exam codes, chapter counts or domain names in engine code. Read them from `COURSE` (browser,
  generated from `course.config.js`), from `course.config.js` (server, tests) or from `meta.js`.
- Any schema or query change must work on SQLite and PostgreSQL and update both `schema.*.sql` files.
- Every security fix gets a test in `tests/security-regression.test.js`.
- Never commit or deploy `content/private/` or `materials/`.
- Sign in with GitHub (template-v9): `routes/github-auth.js`, off unless `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and
  `PUBLIC_BASE_URL` are set; server deployments only (not GitHub Pages). See `docs/GITHUB_SIGN_IN.md`.
- After an engine change: sample course builds, `npm test` passes, bump `templateVersion`, `--write-manifest`.

## Ported from other templates

MSCourseTemplate (after ms-template-v9) and CompTIA CourseTemplate fixes copied in after the fork (source tag and commit,
and the isc2-template version that took it):

- (none yet)
