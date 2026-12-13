# MSCourseTemplate — Microsoft Study Buddy engine

Shared code for the Microsoft Study Buddy exam-prep apps (AI-103, SC-200, AI-901, AZ-104, AZ-700, MD-102, SC-300),
with a small sample course so the engine can be built and tested on its own. Each course keeps its own content and
syncs this engine. Started from the CompTIA CourseTemplate at template-v11 (its history is kept, so CompTIA fixes can be
cherry-picked); it is a separate engine from then on, versioned `ms-template-vN`. See [docs/TEMPLATE.md](docs/TEMPLATE.md).

```bash
npm install
node scripts/build-content.js && npm run check:question-sync && npm test
npm run dev   # http://localhost:3001 shows the sample course
```
