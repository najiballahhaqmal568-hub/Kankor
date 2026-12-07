# Project state

Single source of truth for multi-account Codex Cloud handoffs. Always cross-check file markers against the repo.

## Sprint A — Core Hardening, Dexie v2, Offline Backup/Restore & CI Gate

- [ ] Not yet merged into this branch.
- Ground-truth markers to verify:
  - `src/db/backup.ts`
  - `src/db/db.test.ts`
  - `src/data/bank/bank.test.ts`
  - Dexie `version(2)` in `src/db/db.ts`
  - `npm run test` in `.github/workflows/deploy-pages.yml`
  - `ADR-021` in `DECISIONS.md`

## Sprint B — Curriculum Backbone & Ticket 004 Closure

- [x] Step 1. Added `src/data/curriculum.json` with 155 nodes across 10 subjects and grades 10–12, including canonical `علوم دینی`. Added `src/data/curriculum.ts` and `src/data/curriculum.test.ts`.
- [ ] Step 2. Add `curriculum_node_id` to `Question`, remap all 116 questions in `src/data/bank/questions.json`, bump `BANK_VERSION`, and add Ingest Gate #3 to `scripts/merge-batch.mjs`.
- [ ] Step 3. Sort topics in pedagogical order in `subjects.ts`, add a subtle grade badge to `QuestionView`, close Wayfinder Ticket 004, align Ticket 007, and append ADR-022 and ADR-023.

## Sprint C — Offline Planner (v0.2) & 1405 Cutoff Goal Card

- [ ] Not started. Depends on Sprint A, Sprint B, and growing the bank toward 300+ questions.

## Current Ground Truth Snapshot

| Marker | Observed value |
|---|---|
| `BANK_VERSION` | 8 |
| Question bank | 116 total, 115 verified |
| Curriculum | 155 nodes |
| `npm run test` | 26 passed across 4 files, 0 failures |
| `npm run build` | 1 successful production PWA build, 0 errors |

**Next Recommended Action** — Merge Sprint A or re-run Sprint A cleanly, then run Sprint B Step 2.
