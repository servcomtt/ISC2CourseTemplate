# ISC2CourseTemplate — ISC2 Study Buddy engine

Shared code for the ISC2 Study Buddy exam-prep apps (CC, SSCP, CCSP, CISSP), with a small ISC2-style sample course so the
engine can be built and tested on its own. Each course keeps its own content and syncs this engine. Forked from
MSCourseTemplate at ms-template-v9 (its history is kept, so Microsoft and CompTIA fixes can be cherry-picked); it is a
separate engine from then on, versioned `isc2-template-vN`. Repository: github.com/servcomtt/ISC2CourseTemplate
(local copy H:\COURSES\ISC2\ISC2CourseTemplate). See [docs/TEMPLATE.md](docs/TEMPLATE.md).

ISC2 features (isc2-template-v1): computerized adaptive exam simulation (CAT), exam outline versions by exam date,
"Think like a manager" callouts and qualifier highlighting, a Certification Journey page and ISC2 pass/fail wording.

```bash
npm install
node scripts/build-content.js && npm run check:question-sync && npm test
npm run dev   # http://localhost:3001 shows the sample course
```
