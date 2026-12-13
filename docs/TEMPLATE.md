# Study Buddy course template

`MSCourseTemplate` is the master copy of the code every Microsoft Study Buddy app shares (the **engine**). Each course
folder (AI-103, SC-200, …) holds its own **content and settings** and gets the engine by syncing from here.

## What is engine and what is course

| Engine (synced from the template, never edited in a course) | Course-owned (never overwritten by a sync) |
|---|---|
| `server.js`, `routes/`, `middleware/` | `course.config.js` (except its `templateVersion` line) |
| `scripts/build-content.js`, `check-question-sync.js`, `run-tests.js`, verification scripts, `sync-template.js`, `template-lib.js` | `content/src/` (meta, chapters, terms, acronyms, manifest) |
| `tests/*.test.js` (top level) | `tests/course/` (course-specific regression tests) |
| `content/study-spa/index.html` (outside generated regions), `labs.js` (engine part), `db-client.js`, `assets/` | `content/study-spa/quiz_data_full.js`, `quiz_images/`, `content/private/`, `materials/` |
| `db/schema.*.sql`, `db/seeds.sql` (outside the content block) | `scripts/import-private-qa.py` (domain keywords differ per exam) |
| `Dockerfile.lms`, `docker-compose.yml`, `.github/workflows/`, `.env.example`, `.dockerignore`, `.gitignore` | `README.md`, `CLAUDE.md`, course docs |
| `package.json` keys `main`, `scripts`, `engines`, `dependencies`, `optionalDependencies`, `devDependencies`; `package-lock.json` | `package.json` `name`, `description`, `version` |

The full list is `ENGINE` in `scripts/template-lib.js`. Generated files (`quiz_data.js`, `explanations.js`,
`question_images.js`, `content/question-bank/questions.json`, the generated regions of `index.html`, the LABS data in
`labs.js`, the content block of `seeds.sql`) are rebuilt from the course's own content by `build-content.js`.

## Course settings

Everything that names or sizes a course lives in `course.config.js`: slug, storage prefix, names, exam code, exam
length and question cap, practice pass line, AI topic area, code-lab runtime (Skulpt, which also widens the CSP), seed ids, outline counts and content minimums for the
tests, and bank-quality allowlists. Domains, weights, objectives and chapters live in `content/src/meta.js`.
`build-content.js` writes them into `index.html` (`window.COURSE`, sidebar brand, exam constants, `data-course`
text) and `routes/ai.js` reads them for the server-side AI prompts.

Never change `storagePrefix` after learners have used a course: their saved progress is keyed by it.

## Start a new course

1. Copy this folder, delete `.git`, `node_modules`, and replace `course.config.js` values and `content/src/` with the course's own.
2. `node scripts/build-content.js`, `npm run check:question-sync`, `npm test`.

## Change the engine

1. Make the change here, in `CourseTemplate`, with tests. The sample course must still build and pass.
2. Bump `templateVersion` in this folder's `course.config.js` (for example `template-v2`), run
   `node scripts/sync-template.js --write-manifest`, commit and tag.
3. For each course: `node scripts/sync-template.js ../<Course>` (dry run), then `--apply`, then in the course
   `npm run check:question-sync && npm test`, review the diff, commit.

`tests/template-drift.test.js` fails in a course whose engine files no longer match the template version it records,
so an edit made directly in a course is caught. Move that edit into the template instead.

## ms-template-v2

Every field below is optional. A course without it shows nothing new. `build-content.js` reads them; the shapes are checked
by `tests/content-integrity.test.js` and the engine behaviour by `tests/ms-v2-features.test.js`.

- **Knowledge checks**: `content/src/chN.js` may export `knowledgeChecks`, an array indexed like the chapter's `topics`.
  Each entry is an array of items `{ q, opts: [['A', 'text'], ...], ans: 'B', explain }`; `ans` may be an array of letters
  (`['A', 'C']`) for a multi-answer item. Text is plain (escaped, no HTML). Built into the generated
  `KNOWLEDGE_CHECKS` region of `index.html` (one array per topic; chapters without items are left out). Each topic with
  items ends with a "Check your understanding" block: single-answer items grade on pick, multi-answer items have a
  "Check answer" button; right/wrong, the key and `explain` are announced in a live region, and "Try again" resets.
- **Numbers to know**: a chapter may export `numbers: [{ concept, value, meaning, exam, caveat, source }]` (`caveat`
  optional, `source` an https URL, learn.microsoft.com preferred). Rendered as a "Numbers to know" table on the
  chapter's Topics tab and, for all chapters together, at the end of the Exam Domains page.
- **Microsoft Learn links**: a topic may have `learnLinks: [{ title, url }]` (https only). Rendered under the topic as
  "Read on Microsoft Learn" links that open in a new tab (`rel="noopener noreferrer"`).
- **Scoring**: `course.config.js` `exam.scoring: 'scaled'` (default `'percent'`, the v1 wording) with `passScaled: 700`
  and `maxScaled: 1000` (those are the defaults). The exam result screen then shows the percent correct plus a note that
  Microsoft reports a scaled score from 1 to `maxScaled` with `passScaled` to pass, and that the PASS/NOT YET line
  (`passPct`) is only a practice readiness line, not a predicted score.
- **Vocabulary**: `course.config.js` `vocab: { domain: 'Skill area', objective: 'Skill' }` (defaults `'Domain'` /
  `'Objective'`; plurals add "s" unless `domains` / `objectives` are given). Used for the user-visible labels in the
  generated regions, the `data-course="vocab…"` spans and `VOCAB` in the page script.
- **Progress carry-over**: `course.config.js` `legacyStorage: [{ from: 'oldKey', to: 'state' }]`. On first load, for each
  pair, if `${storagePrefix}_${to}` is absent and `from` exists, the value is copied (the old key is never deleted); then
  `${storagePrefix}_migrated = '1'` is set so it runs once. Use it when a course moves to a new `storagePrefix`.

`sync-template.js` does not write `course.config.js` (except `templateVersion`), so a course adds `scoring`, `vocab` and
`legacyStorage` itself.
