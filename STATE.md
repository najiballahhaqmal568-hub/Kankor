# Project state

Single source of truth for multi-account Codex Cloud handoffs. Always cross-check file markers against the repo.

## Sprint A — Core Hardening, Dexie v2, Offline Backup/Restore & CI Gate

- [x] Step 1. Dexie v2 migration, atomic seeding, offline backup and restore, and core runtime hardening.
- [x] Step 2. Hardened the batch merge pipeline, added database and bank regression tests and the GitHub Pages test gate, and recorded ADR-021.
- Ground-truth markers:
  - `src/db/backup.ts` and Dexie `version(2)` in `src/db/db.ts` are present.
  - `src/db/db.test.ts` and `src/data/bank/bank.test.ts` cover progress storage and bank ingestion.
  - `.github/workflows/deploy-pages.yml` runs `npm run test` before the build.
  - `ADR-021` is recorded in `DECISIONS.md`.

## Sprint B — Curriculum Backbone & Ticket 004 Closure

- [x] Step 1. Added `src/data/curriculum.json` with 155 nodes across 10 subjects and grades 10–12, including canonical `علوم دینی`. Added `src/data/curriculum.ts` and `src/data/curriculum.test.ts`.
- [x] Step 2. Mapped all 116 questions to canonical curriculum nodes and titles. Upgraded the bank to schema 0.5.0 and enabled Ingest Gate #3.
- [ ] Step 3. Sort topics in pedagogical order in `subjects.ts`, add a subtle grade badge to `QuestionView`, close Wayfinder Ticket 004, align Ticket 007, and append ADR-022 and ADR-023.

## Sprint C — Offline Planner (v0.2) & 1405 Cutoff Goal Card

- [ ] Not started. Depends on Sprint A, Sprint B, and growing the bank toward 300+ questions.

## Current Ground Truth Snapshot

| Marker | Observed value |
|---|---|
| `BANK_VERSION` | 9 |
| Question bank | 116 total, 115 verified |
| Curriculum | 155 nodes |
| Distinct bank topics | 44, down from 75 before remapping |
| `npm run test` | 81 passed across 6 files, 0 failures |
| `npm run build` | 1 successful production PWA build, 0 errors |

**Next Recommended Action** — Run Sprint B Step 3 for pedagogical topic sorting, the grade badge, Wayfinder updates, and ADR-022 and ADR-023.
