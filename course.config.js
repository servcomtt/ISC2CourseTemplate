'use strict';
// course.config.js — everything that makes this app ONE course. The engine (server, routes, scripts, tests,
// index.html outside generated regions) is shared by every course and synced from the CourseTemplate folder;
// this file and content/src/ are never overwritten by a sync.
//
// The values below describe the template's SAMPLE course ("Example+", an ISC2-style sample). A real course replaces them.
// ISC2 exams: pass/fail with 700 of 1000 as the passing standard and no numeric score (so passPct is only this app's
// practice readiness line). CC, SSCP, CCSP and CISSP are computerized adaptive tests (exam.mode 'cat').
// After editing, run: node scripts/build-content.js
module.exports = {
  // Template version this course's engine files were last synced from (written by scripts/sync-template.js).
  templateVersion: 'isc2-template-v3',

  // Identity
  slug: 'example',                 // lowercase; db course slug, window.SB_COURSE, docker names
  storagePrefix: 'example',        // localStorage key prefix (<prefix>_state, <prefix>_pq_stats, ...). Never change it
                                   // after learners have used the app, or their saved progress is orphaned.
  name: 'Example Certification',   // full name, e.g. 'CompTIA SecurityX'
  shortName: 'Example+',           // short name, e.g. 'SecurityX'
  examCode: 'EX0-001',
  vendor: 'ISC2',
  description: 'ISC2-style sample course that ships with the Study Buddy template: two domains, two chapters, one item of every question type, an adaptive (CAT) exam, two outline versions and a certification journey.',

  // Practice exam simulation
  exam: {
    maxQuestions: 30,  // questions in an exam-mode deck
    minutes: 45,       // exam-mode countdown
    passPct: 70,       // practice readiness line for the PASS/NOT YET verdict
    // ms-template-v2: 'scaled' shows Microsoft's 1-1000 scaled-score note (passScaled to pass) on the exam result screen.
    // isc2-template-v1: 'isc2' says pass/fail plus domain proficiency (Above / Near / Below), that ISC2 uses passScaled of
    // maxScaled as the passing standard and gives no numeric score. Default 'percent' keeps the older wording.
    scoring: 'isc2',
    passScaled: 700,
    maxScaled: 1000,
    // isc2-template-v1: mode 'cat' adds "Adaptive exam (CAT)" next to the fixed-length exam ('linear' or absent: linear only).
    // A real CISSP-sized exam is { minItems: 100, maxItems: 150, pretestItems: 25, minutes: 180, minOperationalForResult: 75,
    // confidence: 0.95, passTheta: 0 } (the defaults). The sample's numbers fit its 15-item pool.
    mode: 'cat',
    cat: { minItems: 6, maxItems: 10, pretestItems: 2, minutes: 15, minOperationalForResult: 4, confidence: 0.95, passTheta: 0 },
  },

  // isc2-template-v1 (optional): "Highlight qualifiers" setting (BEST, MOST, FIRST, ... in question stems) and the
  // "Manager-style questions" practice filter. highlightQualifiers: false makes the setting default to off.
  isc2: { highlightQualifiers: true },

  // isc2-template-v1 (optional): labels for topic learnLinks (default 'Read on Microsoft Learn') and the chapter learnLabs
  // card (default 'Hands-on on Microsoft Learn'; labsNote is the line under it).
  links: { label: 'Further reading', labsLabel: 'Hands-on practice' },

  // isc2-template-v1 (optional): "Certification Journey" page (experience calculator, endorsement checklist, CPE tracker,
  // retake planner). Values below are CISSP's, checked on isc2.org on `checked`.
  certification: {
    title: 'Example+ certification journey',
    checked: '2026-12-15',
    experienceYears: 5,
    domainsRequired: 2,
    waiverYears: 1,
    waiverCredentials: ['A bachelor\'s or master\'s degree in computer science, IT or a related field', 'A credential from the ISC2 approved list (for example CompTIA Security+, CCSP, CISM)'],
    associateYears: 6,
    endorsementMonths: 9,
    fullTimeHoursPerWeek: 35,
    partTimeMinHours: 20,
    partTimeMaxHours: 34,
    hoursPerYear: 2080,
    cpe: { cycleYears: 3, total: 120, groupAMin: 90, amf: 135 },
    retake: { waits: [30, 60, 90], maxPer12Months: 4 },
    sources: [
      { title: 'ISC2: CISSP experience requirements', url: 'https://www.isc2.org/certifications/cissp/cissp-experience-requirements' },
      { title: 'ISC2: Endorsement', url: 'https://www.isc2.org/endorsement' },
      { title: 'ISC2: Certification maintenance (CPE) handbook', url: 'https://edge.sitecorecloud.io/internationf173-xmc4e73-prodbc0f-9660/media/Project/ISC2/Main/Media/documents/members/MEM-Certification-Maintenance-Handbook-Digital.pdf' },
      { title: 'ISC2: CAT FAQ (exam rules and retake policy)', url: 'https://www.isc2.org/certifications/computerized-adaptive-testing' },
    ],
  },

  // ms-template-v2: user-visible names for "Domain" and "Objective" (defaults 'Domain' / 'Objective'; plurals add "s"
  // unless `domains` / `objectives` are given). Microsoft skills outlines say "Skill area" and "Skill"; ISC2 says "Domain".
  vocab: { domain: 'Domain', objective: 'Objective' },

  // ms-template-v2 (optional): carry saved progress over from older localStorage keys on first load. `to` is appended to
  // `${storagePrefix}_`. Copied only when the new key is absent and the old key exists; old keys are never deleted.
  // ms-template-v3: `toKey` names a full key instead, e.g. the engine's display settings key 'sx_settings' (not prefixed).
  // legacyStorage: [{ from: 'oldcourse_state', to: 'state' }, { from: 'oldcourse_pq_stats', to: 'pq_stats' }, { from: 'old_settings', toKey: 'sx_settings' }],

  // ms-template-v3 (optional): rebalanceOptions: false keeps chapter-quiz options in their authored order (default true:
  // build-content.js moves keys when one position holds more than 40%). Turn it off when porting a course whose learners
  // have saved per-answer quiz choices.
  // quiz: { rebalanceOptions: false },

  // Code labs (lab type 'code-lab') run Python in the browser with Skulpt from jsDelivr. true adds that origin to the CSP.
  codeLabs: { skulpt: false },

  // Study Buddy AI: the subject area the tutor may discuss besides the exam itself ("related <topicArea>").
  ai: { topicArea: 'IT concepts' },

  // Optional: domain name -> chapter ids. Default: derived from each chapter's `domain` in content/src/meta.js.
  // domainChapters: { 'Domain name': ['ch1', 'ch2'] },

  // Database seed (db/seeds.sql content block)
  seed: {
    courseId: 'c-example-000-000000000001',
    version: 'V1',
    passingScore: 70,
  },

  // Content gates used by tests/content-integrity.test.js. A real course raises these.
  outline: { chapters: 2, domains: 2, objectives: 4 },
  contentMinimums: { topics: 2, scenarios: 2, labs: 2, flashcards: 4, quiz: 2, practiceBank: 9 },

  // Optional allowlists for tests/bank-quality.test.js (question numbers with intentional exceptions).
  // strictProvided: true = the provided set (quiz_data_full.js, nums >= 1000) must pass the explanation, multi-select stem
  // count, answer-letter spread, repeated-sentence and hyphen-space checks (else each is a CI warning listing the numbers).
  // The older name strictProvidedExplanations is still accepted. Original practice questions are always strict.
  bankQuality: { strictProvided: true, bestAnswer: [], duplicateSentence: [], duplicateOption: [], hyphenSpace: [] },
};
