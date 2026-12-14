# Project state

Single source of truth for multi-account Codex Cloud handoffs. Always cross-check file markers against the repo.

## Sprint A — Core Hardening, Dexie v2, Offline Backup/Restore & CI Gate

- [x] Step 1. Dexie v2 migration, atomic seeding, offline backup and restore, and core runtime hardening.
- [x] Step 2. Hardened the batch merge pipeline, added database and bank regression tests and the GitHub Pages test gate, and recorded ADR-021.
- Ground-truth markers:
  - `src/db/backup.ts` and Dexie `version(2)` in `src/db/db.ts` are present.
  - `src/db/db.test.ts` and `src/data/bank/bank.test.ts` cover progress storage and bank ingestion.
  - `.github/workflows/deploy-pages.yml` runs `npm run test` before the build.
  - `ADR-021` is recorded in the [decision log](DECISIONS.md).

## Sprint B — Curriculum Backbone & Ticket 004 Closure

- [x] Step 1. Added `src/data/curriculum.json` with 155 nodes across 10 subjects and grades 10–12, including canonical `علوم دینی`. Added `src/data/curriculum.ts` and `src/data/curriculum.test.ts`.
- [x] Step 2. Mapped all 116 questions to canonical curriculum nodes and titles. Upgraded the bank to schema 0.5.0 and enabled Ingest Gate #3.
- [x] Step 3. Added curriculum-order topic sorting and grade labels. Closed Wayfinder Ticket 004, recorded Ticket 007 as deferred, and added ADR-022 and ADR-023.

## Sprint C — Offline Planner (v0.2) & 1405 Cutoff Goal Card

- [x] Step 1. Added the offline 1405 cutoff loader (334 programs, 13 fields), study strategy profiles, planner types, and pure scheduling, replanning, and progress logic.
- [x] Step 2. Added Dexie v3 planner persistence, history-preserving transactions, and backup v2 with legacy v1 restore support.
- [x] Step 3A. Added five-tab navigation, the 1405 Cutoff Goal Card, planner onboarding with diagnostic return, and a read-only daily plan preview. Settings reset now clears planner records in the same transaction as other progress.
- [x] Step 3B. Completed Sprint C (v0.2 Offline Planner and 1405 Goal Card), including daily task completion, course revisions, transparent replanning, Home integration, and the atomic six-table Settings reset.
- The bank growth target for the v0.2 rollout remains 300+ questions.

## Sprint D — Offline STEM rendering & public release polish

- [x] Step 1. Added offline BiDi isolation for math, chemistry, and physics in questions, answers, explanations, and study hints (ADR-026).
- [x] Step 2. Added adaptive final-month cycles, calm final-day review, the first-mock milestone, history-preserving activation, and release documentation (ADR-027).
- [x] Sprint D complete.

## Sprint E — Offline Dari and Pashto localization

- [x] Step 1. Added the offline locale store, 320 matching Dari and Pashto translation keys, canonical display-label maps, locale-aware formatters, and parity tests.
- [x] Step 2. Wired Dari and Pashto across the app, synchronized the header and Settings language controls, and localized planner history, final-month feedback, and backup validation.
- [x] Step 3. Added bilingual “Our Stars” with official 1405 aggregates, an empty consent-gated story catalog, and offline-safe PWA chunks (ADR-028 and ADR-029).
- [x] Sprint E complete.

## SRS usability mini-sprint

- [x] Added manual review saves from practice feedback and exam reports. Existing cards keep their SM-2 schedule, and new cards are due immediately.
- [x] Added bilingual due counts and subject filters, with a prompt to continue reviewing other subjects and a session count that persists when switching filters. This mini-sprint used Dexie schema v3.

## Sprint F — Scalable question packs

- [x] Step 1. Added Dexie v4 pack ownership and indexes, atomic chunked core and external pack installation, paginated query services, Gate #4 for duplicate stems, and the subject pack sharding CLI. Canonical topic lookup uses compound index keys, with support for older rows awaiting a core reseed.
- [x] Step 2. Paginated Bank, bilingual Offline Pack Manager, and DB-backed Exam, Report, Review, and Planner.
- [x] Sprint F complete (ADR-030 and ADR-031).

## Sprint G — Automated question verification

- [x] Step 1. Added Dari prompts for two independent Gemini chats, the blind stripper, a local consensus judge, automatic quarantine, and canonical pack publication through Gates #1–#4. The owner does not need to approve individual answers.
- [x] Step 2. Dev-only Automated Factory Console (`#/dev-factory`) generates blind prompts, runs and saves consensus, and publishes accepted rows from saved reports to offline packs.
- [x] Sprint G complete (ADR-032).

### Three-step workflow

1. **Chat 1 with the form and textbook PDF.** Use the Dari prompt to extract and solve questions, then paste or load its output into `#/dev-factory` and generate the stripped blind prompt.
2. **Brand-new Chat 2 with the same PDF.** Send the blind prompt alongside the PDF. Bring the blind auditor’s output back to the console and run automated consensus.
3. **Review the result and publish.** The console accepts unanimous, high-confidence responses with textbook evidence, quarantines every conflict, and blocks technical failures. Publish only accepted rows from the saved report into offline subject packs.

### High-Speed Bulk 500-Question workflow

- [x] Paste consecutive Gemini responses into one text file or collect them in a folder of `.json` and `.txt` files. The CLI reads folders in filename order, and the dev console accepts multiple pasted responses.
- [x] `factory:blind --out-dir` writes copy-ready Dari prompts in 85-question chunks by default. `factory:verify --publish --shard` processes both complete pass inputs in one run.
- Verified with 20 pasted responses and 520 synthetic questions in an isolated CLI run. The default produced six 85-question prompts and a final 10-question prompt. The CLI verified and published all 520 in the fixture. Chromium confirmed multi-response paste at 320 px in `#/dev-factory`.

## First factory-published subject pack

- [x] Grade 10 History batch `hist-10-b01` published to `history-001` v1. The automated factory accepted 12 of 15 questions by triple consensus, quarantined 3, and rejected 0 at technical gates.
- The raw Gemini inputs, consensus report, and quarantine file are retained under `content/factory/`. The canonical source and sharded pack contain the same 12 approved questions.
- Chromium at 320 px confirmed installation from Pack Manager, immediate History Bank availability, and offline reload with both answer explanations and the textbook reference.

## Grade 10 History batch 02

- [x] Validated one-to-one alignment of all 100 original question IDs across both passes. Remapped only the ID prefix to `hist-10-b02-` and saved both inputs under `content/factory/inbox/`.
- [x] Published 74 questions accepted by triple consensus and zero by double-blind consensus. The factory quarantined 14, rejected 12 pilot duplicates at Gate #4, and recorded zero other gate rejections.
- [x] Verified that the canonical source and public shard contain all 12 pilot rows and exactly the 74 accepted additions. Zero quarantined or gate-rejected rows appeared in pack files. `history-001` v2 contained 86 verified questions and was 121,626 bytes.
- [x] Confirmed the history shard and pack manifest are present in the production build and excluded from Workbox precache.

## Question sources and past Kankor forms

- [x] Step 1. Added canonical source metadata and Gate #1 form validation. Dexie v5 backfills legacy questions as bank content while preserving pack ownership and all progress. Indexed source filtering, installed-form summaries, and original booklet order are available to the app.
- [x] Factory CLI and dev console accept batch defaults with Pass 1 row values taking precedence. An isolated CLI run preserved form metadata through consensus and sharding, and Gate #4 rejected a stem already present in the bank.
- [x] `history-001` v3 contains the same 86 verified questions. Only `source_type` and the display `source` changed. The shard is 125,410 bytes and remains outside the Workbox precache.
- [x] Step 2. Added the bilingual `/forms` page, live year/province/round filters, direct ordered timed exams with titled reports, and form-scoped practice. Added the `/bank` source filter and form badge, and recorded ADR-033.
- [x] Production Chromium at 320 px verified the honest empty state, isolated fixture-pack installation, form filtering, Bank source counts and badges, both practice explanations, and the timed exam through reload and report in Dari and Pashto with both themes. First Forms visit, reload, and timed launch also worked offline with an installed fixture pack.

## Sprint H — Capacitor Android packaging

- [x] Step 1. Added Capacitor Android (`af.kankor.prep`, `کانکور`) with HTTPS local assets, RTL, safe-area handling, and Android Back navigation. Launcher and splash branding use the existing PWA artwork, with launcher assets from mdpi through xxxhdpi.
- [x] `npm run cap:sync` builds and synchronizes the Android app, local fonts, and the History pack. The native app uses its packaged assets and can install the bundled pack when offline. Web builds retain the relative base, manifest, and Workbox auto-update and pack exclusions. Both production outputs omit DevFactory.
- [x] Chromium verified web service worker registration under `/Kankor/`, pack installation, and an offline Bank reload. A simulated native bridge verified the Service Worker guard, local pack installation with the offline flag, 320 px safe areas, route back, and exit behavior.
- [x] Step 2. Added `Build Android APK` with test-gated debug artifacts and optional signed release builds on manual runs. The runner uses Node 20, Temurin JDK 21, Gradle Wrapper 8.11.1, AGP 8.7.2, and Android SDK 35. APKs are named by commit and retained for 30 days. Android is version `1.0.0` with `versionCode 1`.
- [x] Sprint H complete (ADR-034). Core engineering across Sprints A–H is complete. Ongoing work is content expansion through the factory for topic banks and authentic past Kankor forms.

## UX/UI redesign — Exam Paper & Ink

- [x] Pass 1. Added paper and forest green in light mode, charcoal and sage in dark mode, and neutral selection for ungraded answers. Restyled shared controls with flat surfaces, hairline borders, reduced-motion-aware 120 ms feedback, and quiet chips. Removed decorative emoji from student screens (ADR-035).
- [x] Added the slim bilingual header, inline desktop navigation, and four mobile tabs with safe-area and scroll clearance. Navigation hides while an exam, practice question, or review card is active. Exam, planner, review, and report links remain available from the dashboard.
- [x] Chromium checked Home, Bank, Forms, and Settings in Dari and Pashto with both themes at 320 px and 1280 px. No horizontal overflow in 32 combinations. Verified focus entry and exit, exam reload, neutral timed answers, dual practice explanations, settings deep link, and simulated safe areas. All four tabs fit at 320 px with large text, and Bank reloaded offline.
- [x] Pass 2. Added one-tap Home actions, compact Bank/Forms/Settings/Report rows, Planner and Stats shortcuts, focused exam and practice docks, progressive explanations, and the 160-question RTL map with keyboard, focus, and Android Back handling (ADR-035).
- [x] Motion polish. Added reduced-motion-aware CSS tokens, tactile controls, RTL question turns and progress, grading and disclosure feedback, animated map dismissal with focus restoration, and opacity-only route transitions (ADR-035). No npm dependencies added.

## Apple-Premium Redesign — Forest Green, Paper & Glass

- [x] Pass 1. Added solid paper and graphite groups, inset row separators, segmented controls, and a safe-area-aware four-tab capsule. The capsule and scrolled header support frosted glass and opaque fallbacks.
- [x] Pass 2. Home has three grouped study blocks. Practice and timed exams use a floating thumb dock, solid reading surfaces and progressive dual explanations. The RTL map fits eight 38–42 px cells per row at the audited widths. Report and Pack Manager use inset separators.
- [x] Pass 3. Shared motion tokens drive 100 ms tactile presses, 170 ms RTL question turns, 190 ms disclosures and explanations, and 260 ms progress and map entry. The header condenses after the title scrolls past it, map dismissal retains and restores focus, and both accessibility preferences have immediate or solid-surface treatments (ADR-035). No npm dependencies added.
- [x] Pass 4. Added native status-bar sync and haptics, forest-green launcher and day/night splash branding, a shared confirmation sheet, and a persisted reading-only text scale. Grouped secondary screens and first-run study links are complete (ADR-035).

## Current Ground Truth Snapshot

| Marker | Observed value |
|---|---|
| `BANK_VERSION` | 17 |
| Question bank | 116 total, 115 enabled by the existing verification flags. 55 numerical guides, 53 verbal guides and 7 pending upgrades. |
| Curriculum | 155 nodes |
| Distinct bank topics | 44, down from 75 before remapping |
| Ingest Gates #3 and #4 | Curriculum validation and normalized/near-duplicate stem checks active |
| Dexie and external pack manifest | Dexie v9 and progress backup v3. Voice notes stay outside JSON. Manifest schema 1 with SHA-256 and exact byte sizes. `history-001` v9 contains 312 questions in 454,969 bytes. Physics adds phys-10-lenses v3 (16 questions, 47,921 bytes) and phys-11-newton v3 (15 questions, 39,620 bytes). The manifest and all three shards stay outside precache. |
| Wayfinder Ticket 004 | Closed |
| `npm run test` | v17 passed 918 tests across 95 files, 0 failures |
| `npm run build` | v17 production PWA passed, 258 modules, 0 errors, 0 chunk-size warnings. Workbox precaches 48 entries (2,074.35 KiB). `packs/**` and `download.html` stay outside precache. Production assets exclude DevFactory. |
| `npm run cap:sync` | Default Android build and sync passed with 0 errors and 0 chunk-size warnings. The package check verified the landing page byte-for-byte, the History shard and SHA-256 manifest, and the absence of DevFactory and Workbox. Stage 2B separately verified slim packaging. |
| `npm run test:e2e` | v17 passed all 5 targeted offline solution tests. The last full local run passed 68 of 68 tests on v15 in Chrome at 320 px with Web Share disabled for the PNG fallback. Coverage includes offline forms, profiles, practice and report feedback, simulated local voices, saved notes and both languages. |
| Android Java compile | Gradle 8.11.1 `:app:compileDebugJavaWithJavac` passed on JDK 21 with Android SDK 35. The native toolchain reported existing `flatDir` warnings and a cloud metrics diagnostic. |
| Standalone download page | 8,621 UTF-8 bytes. Included in web and Android builds outside precache. |
| Android APK workflow | All 3 workflows passed actionlint 1.7.7 and YAML validation. All 15 Bash steps passed syntax checks. The synchronized Android assets passed the CI packaging gate. The missing-secrets check exited 1 for a version tag and preserved the optional manual debug path. A signed Android release awaits signing credentials and a version tag. |
| Forms verification | 6 page integration tests and 1 database regression for the 160-question cap and active-exam preservation. Workbox precaches the Forms chunk and excludes pack payloads. Production assets omit DevFactory and the temporary fixture pack. |
| Sprint F verification | v3 migration preserved all six progress tables, pack collision rolled back, Gate #4 CLI and override verified, and a temporary 2.3 MB shard stayed out of precache |
| Sprint G verification | 63 factory tests. Isolated Chromium verified the three-step workflow at 320 px with a synthetic unanimous item and a quarantined conflict, safe report paths, publication and duplicate retry, and Pack Manager installation. Production artifacts contain no factory route, bridge, badge, styles, or chunk. |
| Chromium Sprint F smoke check | Verified 20-row pagination and filters, Pack Manager in Dari/Pashto and both themes at 320 px, offline reload, fixture-pack download/update/removal, offline exams and planner diagnostics, report explanations, manual SRS, and recovery for an active exam after pack removal |
| Chromium UX/UI Pass 2 | Eight combinations of 320 px/1280 px, Dari/Pashto and light/dark. Verified Home, Bank, Forms, exam dock, map filters and jumps with a synthetic 160-question form, explanations, Report, Settings, Stats and offline Bank practice. |
| Chromium Apple-Premium Pass 2 | Passed at 320 px and 1280 px in Dari and Pashto with light and dark themes. Verified Home, Bank, Forms, focused practice and exam docks, dual explanations, 160-question map states and jumps, Report, Settings, Stats and offline practice reload. |
| Chromium Apple-Premium Pass 3 | Passed all 16 combinations of 320 px/1280 px, light/dark, full/reduced motion and glass/opaque surfaces. Checked stable header and dock geometry, unclipped edges, focus rings, RTL progress and turns, dual explanations, and 160-question map press, jump and dismissal. Offline Bank practice and pack progress with a 2,200-question fixture passed. Physical Android frame rate was not measured. |
| Chromium Apple-Premium Pass 4 | Passed all eight combinations of 320 px/1280 px, light/dark and Dari/Pashto. Checked animated and reduced-motion confirmations, Escape/backdrop and focus restoration, large text persistence and long Dari questions, zero-history Home and Stats, inset rows and subject accuracy bars. A simulated Android bridge passed theme, haptic and Back checks. The OS splash and vibration were not tested on a device. |
| Chromium Apple-Premium Pass 1 | All 32 combinations of Home, Bank, Forms and Settings at 320 px/1280 px in Dari/Pashto and light/dark passed. Checked overflow, tab alignment and clearance, header scroll state, reduced transparency and focus-mode hiding. The lowest tested text contrast was 5.81:1. |
| Chromium motion polish | All 16 combinations of 320 px/1280 px, Dari/Pashto, light/dark and both motion preferences passed. Verified unchanged option and navigation geometry during feedback, visible map focus rings, Escape/backdrop/native cancel, RTL progress and question turns, dual explanations and offline practice. Pack progress verified using a 2,200-question fixture. Physical Android frame rate was not measured. |
| Chromium SRS smoke check | Manual and automatic queueing, subject filters in both languages and themes, distinct answer explanations, cumulative completion, and offline queueing from Report verified at 320 px |
| Chromium Our Stars smoke check | 320 px Dari/Pashto, both themes, official figures, empty consent state, and first offline visit and reload with all nine split JS chunks verified |
| Chromium localization smoke check | 320 px Dari/Pashto RTL, both themes, synchronized controls, local Vazirmatn, dual explanations, planner and exam flows, and offline reload verified |
| Chromium planner smoke check | Dark and light Dari RTL, activation, completed rounds, offline reload and update, calm final day, and task history verified |

## Grade 11 History batch 01

- [x] Matched all 100 IDs across both passes of `hist-11-b01`. The factory accepted 82 by triple consensus, quarantined 18, and rejected none at technical gates or as duplicates.
- [x] Published the 82 accepted questions to `history-001` v4. The shard has 168 verified questions across grades 10 and 11 and is 241,557 bytes. Verified that the 86 existing Grade 10 questions retain their content and order and that the canonical source and public shard contain exactly the accepted additions.
- [x] All 382 tests passed across 18 files. The web build completed without errors or chunk-size warnings, and Workbox excludes the pack and its manifest from precache. Chromium at 320 px updated the installed History pack from v3 to v4 and found a new Grade 11 question after an offline reload.

## Grade 11 History batch 02

- [x] Audited all 51 matched IDs in `hist-11-b02` against the current bank. Both blind passes agreed at high confidence on 41 questions. Ten were quarantined, and no rows failed the technical gates.
- [x] Published 39 new questions to `history-001` v5. Excluded question 145 because it repeats `hist-11-b01-043` about the Barmakids, and question 146 because it repeats question 118 about Somnath. Both exclusions are documented in the saved factory report.
- [x] Verified that the public shard matches the canonical source and preserves all 168 earlier questions in order. The new shard holds 207 verified questions, with 86 in Grade 10 and 121 in Grade 11. Both production builds include the shard, and the web precache excludes packs.
- [x] Chromium at 320 px updated the installed History pack from v4 to v5, showed 121 Grade 11 History questions, and opened a new question with both answer explanations after an offline reload.

## Grade 11 History batch 02, questions 150–200

- [x] Audited all 51 matched IDs in `hist-11-b02-150-200`. Both blind passes agreed at high confidence on 37 questions. Fourteen were quarantined, and no rows failed the technical gates.
- [x] Published 34 new questions to `history-001` v6. Excluded question 167 because it repeats the birthplace of Abu Muslim, question 171 because it repeats the succession of Tughril Beg, and question 179 because its fourth option repeats the first by reference. The saved factory report records these exclusions.
- [x] Verified that the public shard matches the canonical source and preserves all 207 previous questions in order. The new shard holds 241 verified questions, with 86 in Grade 10 and 155 in Grade 11. Both production builds include the shard, and the web precache excludes packs.
- [x] Chromium at 320 px updated the installed History pack from v5 to v6, showed 155 Grade 11 History questions, and confirmed a new question and its explanations were available in IndexedDB after an offline reload.

## Grade 11 History batch 03, questions 200–250

- [x] Matched all 51 IDs and reproduced the blind prompt byte for byte. The factory accepted 33 by double-blind consensus, quarantined 17, and rejected question 200 at Gate #4 because it repeats `hist-11-b02-200`.
- [x] Added 29 questions to `history-001` v7. Questions 212, 225, 232, and 245 were held after editorial review. Both inputs, the consensus report, and all excluded rows are retained under `content/factory/`.
- [x] Verified that the public shard matches the canonical source and preserves all 241 previous questions in order. The shard has 270 verified questions, with 86 in Grade 10 and 184 in Grade 11. All 391 tests passed across 18 files. Both production builds include the shard, and the web precache has 26 entries and excludes packs.
- [x] Chromium at 320 px updated the installed History pack from v6 to v7, showed 184 Grade 11 questions, and confirmed a new question and its explanations were available in IndexedDB after an offline reload.

## Grade 11 History batch 03, questions 050–100

- [x] Prepared the Pass 1 review instructions and Pass 2 blind prompt in the shared `kankor-history-11` download folder. Verified all 51 IDs and four ordered options per question.
- [x] Matched 050, 060, 070, and 096 to published questions. Question 057 matches the previously quarantined question 237. Documented the shared stem of 076 and 077 and the bank key conflict in 091.
- [x] Received all 51 Pass 1 rows in chat. The pass marks 25 high, 3 medium, and 23 low. The pasted quotation for 081 requires JSON escaping around the quoted title. Recorded the Pass 1 answer indices and confidence for later reconciliation.
- [x] Matched Pass 2 to all 51 IDs. The passes selected the same option on 50 rows. Both identified problems in 076 and 081. Judged 076 independently so its malformed option set did not block the valid location choices in 077. The factory accepted 25, quarantined 24, and rejected 2 exact published duplicates at Gate #4.
- [x] Added 21 questions to `history-001` v8. Held 054, 055, 066, and 069 after historical review. Both inputs, the final report, and all excluded rows are retained under `content/factory/`.
- [x] Verified that the public shard matches the canonical source and preserves all 270 previous questions in order. The shard has 291 verified questions, with 86 in Grade 10 and 205 in Grade 11. All 391 tests passed across 18 files. Both production builds include the shard, and the web precache has 26 entries and excludes packs.
- [x] Chromium at 320 px updated the installed History pack from v7 to v8, showed 205 Grade 11 questions, and confirmed a new question and its explanations were available in IndexedDB after an offline reload.

## Grade 11 History batch 04, questions 300–350

- [x] Prepared the Pass 1 review instructions and Pass 2 blind prompt in the shared `kankor-history-11` download folder. Verified all 51 IDs and four ordered options per question.
- [x] Matched 300 to published question 100 and identified 316 as an alternate wording of previously quarantined question 223. Questions 317 and 337 have identical stems and options. Recorded historical and source issues for Pass 1.
- [x] Received all 51 Pass 1 rows in chat. Recorded the answer indices and 25 high, 13 medium, and 13 low confidence judgments. Flagged 322, 338, and 347 for editorial review after Pass 2.
- [x] Matched Pass 2 to all 51 IDs and reproduced the blind prompt byte for byte. Both passes selected the same option on all 51 rows. Pass 2 flagged 301, 308, 313, and 344. The factory accepted 25, quarantined 24, and rejected 300 and 337 as exact stem duplicates.
- [x] Added 21 questions to `history-001` v9. Held 309, 322, 338, and 347 after editorial review. Both inputs, the final report, and all excluded rows are retained under `content/factory/`.
- [x] Verified that the public shard matches the canonical source and preserves all 291 previous questions in order. The shard has 312 verified questions, with 86 in Grade 10 and 226 in Grade 11. All 391 tests passed across 18 files. Both production builds include the shard, and the web precache has 26 entries and excludes packs.
- [x] Chromium at 320 px updated the installed History pack from v8 to v9, showed 226 Grade 11 questions, and confirmed a new question and its explanations were available in IndexedDB after an offline reload.

## Grade 11 History batch 04, questions 050–100

- [x] Prepared the Pass 1 review instructions and Pass 2 blind prompt in the shared `kankor-history-11` download folder. Verified all 51 IDs and the order of the four options in each question.
- [x] Matched 050 to the previously quarantined question 350. Documented the bank key conflicts in 062 and 065, the missing options in 095 and 098, and the 31 rows without textbook quotations. No matches were found against published stems at the factory threshold.
- [ ] Obtain both independent passes with the complete textbook, including printed pages 111–112 and 115–120. Check the original bank for the two missing options before re-auditing any repaired question.

## Grade 11 History batch 05, questions 001–051

- [x] Prepared the Pass 1 review instructions and Pass 2 blind prompt in the shared `kankor-history-11` download folder. Verified all 51 IDs and the order of the four options in each question.
- [x] Matched 001 to pending question `hist-11-b04-100`. Found no matching published stem at the factory threshold. Recorded the bank key conflict in 019, the continent mismatch in 050, and historical and wording issues in the Pass 1 instructions.
- [ ] Obtain both reviews with the printed source and reconcile the results before publication. The working sources still need verbatim comparison with the textbook, particularly on printed pages 118–132.

## Bank browsing by grade and subject

- [x] The Bank opens with grade tiles, then shows subject tiles with live installed question counts for the selected grade and downloads available from the tiles.
- [x] Grade and subject scope applies to the question list, filters, and practice. All-question browsing, subject and topic links, and form practice remain available.
- [x] Chromium verified the flow at 320 px and 1280 px in Dari and Pashto with light and dark themes. Installing the real History pack from the tile showed 82 Grade 11 questions and 86 Grade 10 questions. Grade 11 History browsing and practice also passed after an offline reload at 320 px.

## Practice results and follow-up

- [x] Bank practice now shows a bilingual end-of-session report with counts, accuracy among submitted answers, duration, lesson and topic results, and answer explanations. Ending early keeps unanswered questions out of the accuracy denominator.
- [x] Recommendations prioritize incorrect answers by lesson, allow unfinished and flagged-question practice, and offer up to five questions from the same grade and topic that have not appeared in the current series. The retest compares the same answered questions from the prior round. Reports and comparisons are kept in the current Bank session.
- [x] Chromium verified the actual Grade 11 History pack at 320 px and 1280 px in Dari and Pashto with both themes. The 320 px Dari run completed the report, explanations, exact retest and fresh-question practice after reloading offline.

## Practice recall after two days

- [x] A learner can schedule three verified questions from the same lesson or topic from the practice result. The Bank shows the scheduled date, opens the recall when due and offers resume until completion. ADR-063 updates the original two-day interval for ordinary practice.
- [x] Progress backup v3 includes pending recalls and accepts v1 and v2 backups. Reset clears recalls in the same transaction as the other progress tables.
- [x] Chromium verified the real Grade 11 History pack at 320 px and 1280 px in Dari and Pashto across light and dark themes. Advancing the clock unlocked exactly three questions after the deadline, an interrupted recall resumed at question two after reload, and the final report showed two of three correct. The 320 px Dari run also passed offline.

## Stage 1 — Repository standardization and automated Android releases

- [x] Moved six internal documents to `docs/internal/`, updated startup instructions and references, and checked 32 local Markdown links and heading targets.
- [x] Configured automatic signed releases on `v*` tags. The build verifies the APK signature before copying both release filenames. Only the publishing job has repository write permission. Branch pushes still produce debug artifacts.
- [x] Verified 382 tests in 18 files, the web build, Android asset build and sync, workflow syntax, and the missing-secrets guard.
- [ ] First signed GitHub Release pending.

## Stage 2A — STEM diagrams and offline question reports

- [x] Added optional SVG diagrams with shared strict validation and an accessible zoom view (ADR-036). All 115 verified base questions and 157 History pack questions remain valid. Base schema `0.5.0`, `BANK_VERSION = 9`, and progress backup schema 2 still apply.
- [x] Added a separate Dexie v6 report queue, bilingual reporting and Settings counts, pending JSON export and copy, optional manual delivery, and sent-only cleanup.
- [x] Verified v5 migration, pending deduplication, and mocked sync success and failure. Passed 411 tests, the production build, and Android asset build, sync, and packaging checks.
- [x] Chromium at 320 px with the packaged Android web assets verified a fixture-pack installation, light and dark diagram zoom, Escape and focus restoration, offline report saving, and JSON download.
- [ ] PWA offline reload for Stage 2A remains unverified. The service worker failed to install in the headless web smoke run. The web build and precache inspection passed.

## Stage 2B — Verified pack delivery and offline sharing

- [x] Generated manifest SHA-256 and byte size fields. `history-001` remains version 4 with identical payload bytes.
- [x] Added optional CDN delivery with an eight-second timeout and local fallback. Invalid checksums fail before writes, and version comparison and replacement run in one transaction (ADR-037).
- [x] Added bilingual `.kankorpack` export and import for installed subject packs. Duplicate and older versions return separate statuses. The core stays under the bank seeder.
- [x] Verified both default and slim Android assets, 434 tests, and the production web build. Chromium at 320 px with Web Crypto disabled installed the real History shard, downloaded its portable file, removed the pack, and reimported all 157 questions offline.
- Remote CDN requests and Web Share were verified with mocks. No live CDN or physical Android device was used.

## Stage 3 — Resumable factory and human quarantine review

- [x] Added Gemini API Pass 1 generation and isolated Pass 2 solving, dry runs, pacing and retry, resumable JSONL checkpoints, run metadata, and Batch JSONL export and import (ADR-038).
- [x] Added automated consensus and the dev-only review form. Human decisions retain notes, timestamps, original evidence, and edited explanations. Approved rows pass the canonical and duplicate gates before publication.
- [x] Verified 450 tests across 22 files with mocked Gemini requests, the web build, and the Android asset sync and package gate. The production chunks exclude Dev Factory and triage.
- [x] Local dry runs and triage verified the factory paths. See the Grade 11 sections for the independently published history on the GitHub branch.

## Stage 4 — Readiness, timing, scratchpad, and rendering

- [x] Added the 16-question diagnostic preset, dismissible Home entry, and study-priority map with targeted practice (ADR-039).
- [x] Added visible millisecond timing, pace comparisons and explanation jumps, while preserving Dexie v6 and JSON backup v2.
- [x] Added the in-memory scratchpad and isolated exam countdown. Tests verify unchanged question, 160-tile map, and scratchpad commits on timer ticks. Bank debounces text input and renders 20 rows per page on a synthetic 5,000-question bank.
- [x] Passed 472 tests across 25 files, the web build, and the Android asset sync and package gate. Chromium at 320 px verified touch strokes, per-question scratch persistence, Escape focus restoration, light and dark layout, and jumping from timing to the explanation. Performance on a physical Android device remains unmeasured.

## Stage 5 — Download distribution, weekly challenge, and mobile CI

- [x] Shipped the standalone Dari/Pashto RTL download page and added Settings install and app sharing (ADR-040).
- [x] Added the offline 20-question weekly edition from the verified base bank and a local privacy-safe 1080 × 1350 PNG. Stage 5 kept Dexie v6, base schema 0.5.0, `BANK_VERSION = 9`, and JSON backup v2.
- [x] Gated Pages deployment on the 320 px production smoke job. Verified landing language and links, offline weekly exam and scratchpad, timing and PNG, and the Settings backup/reset/restore flow. A separate nested `/Kankor/` preview verified landing links, service-worker scope, and Settings clipboard sharing.
- [x] Passed 484 Vitest tests across 29 files, 3 Chromium smoke tests, both builds, Capacitor sync, and the packaged-assets gate. No runtime npm dependencies were added.

## Stage UX-1 — Welcome, Today’s Mission, and daily goal

- [x] Added a skippable Dari/Pashto welcome, daily target presets, optional goal setup, and the quick diagnostic or Home entry. Existing learners bypass the welcome (ADR-041).
- [x] Reordered Home around one primary mission. Preserved Weekly Challenge, Forms, readiness, Goal Card, statistics, and study shortcuts.
- [x] Added the accessible daily goal ring and local-calendar streak. Historical exam answers use the saved exam completion date. The new practice and graded review daily counts use the existing metadata table and an optional backup v2 field. Dexie remains v6. Targets and welcome state stay in device preferences.
- [x] Verified 499 Vitest tests across 31 files, 4 Chromium smoke tests at 320 px, the web build, Capacitor sync, and the Android asset check. Runtime dependencies remained unchanged.

## Stage UX-2 — Focused study controls and warm paper

- [x] Added per-question option elimination in timed exams and Bank practice (ADR-042). Striking a selected exam answer unselects it. Selecting a struck choice restores it. Session marks are excluded from saved progress.
- [x] Added the hidden countdown preference, deduplicated 30/10/5-minute reminders, and visible final minute. Countdown ticks and reminder updates stay isolated from the question, 160-tile map, and scratchpad.
- [x] Added Sepia tokens and pre-paint bootstrap. Verified WCAG AA contrast for the tested text and control pairs. Optional theme preferences round-trip through backup v2, and older backups still import. Dexie remains at v6.
- [x] Added guarded RTL swipes for exams and sequential practice, with an off switch in Settings.
- [x] Verified 515 Vitest tests across 35 files, 5 Chromium smoke tests at 320 px, the web build, Capacitor sync, and the Android asset check. Runtime dependencies remained unchanged.

## Stage UX-3 — Retry, review previews, and saved questions

- [x] Added one-tap retry practice from Report. It uses the original order of available wrong and unanswered questions and preserves any active timed exam (ADR-043).
- [x] Added Dari/Pashto SM-2 interval labels for each rating. A concurrent grade invalidates a stale preview before it can be saved.
- [x] Added bookmarks and personal notes in Dexie v7. Backup v2 carries the new records when present. Older v2 backups remain readable.
- [x] Added Saved and Recent Mistakes scopes to Bank. Recent Mistakes uses 30 days of incorrect exam answers and currently failed review cards. Tested the indexed candidate query against a 5,000-question bank.
- [x] Verified 530 Vitest tests across 36 files, 7 Chromium smoke tests at 320 px, the web build, Capacitor sync, and the Android asset check. Runtime dependencies remained unchanged.

## Stage UX-4 — Android Back and final interaction polish

- [x] Added LIFO sheet dismissal, save-before-exit exam protection, in-app Back navigation, and the two-second Home exit confirmation (ADR-044).
- [x] Applied shared viewport insets, 44 px study and navigation targets, contained modal scrolling, and reduced-motion behavior across the new animations.
- [x] Added actionable empty states to Forms, Review, Bank, Stats, and Plan. The UX-1 through UX-4 roadmap is complete. Dexie v7, backup v2, and runtime dependencies remain unchanged.
- [x] Verified 540 Vitest tests across 37 files, 9 Chromium smoke tests at 320 px, the web build, Capacitor sync, the Android asset check, and the Android debug Java compile.

## Stage UX-5 — Optical RTL typography, subject identity, paper depth, and loading

- [x] Applied Vazirmatn tabular digits to study and statistics counters, refined RTL question and formula spacing, and kept countdown ticks isolated (ADR-045).
- [x] Added accessible emblems for all ten canonical subjects and verified palette contrast in Light, Dark, and Sepia.
- [x] Tuned the paper elevation in all themes and applied a static grain to the document canvas.
- [x] Added accessible skeletons for Home, Bank, Stats, and Report. Chromium compared the pending and ready geometry at 320 px. Reduced motion keeps the placeholders static.
- [x] Verified 549 Vitest tests across 39 files, 11 Chromium smoke tests, the web build, Capacitor sync, and the Android asset check. Dexie v7, backup v2, bank schema `0.5.0`, `BANK_VERSION = 9`, and runtime dependencies stay unchanged.

## Stage UX-6 — Native feedback, finger tracking, and opt-in sound

- [x] Routed semantic haptics through the native Android bridge with browser vibration fallback. Haptics default on and synthesized audio defaults off in Dari and Pashto Settings (ADR-046).
- [x] Added boundary damping and commitment feedback to finger-tracked RTL swipes in exams and Bank practice. Overlay guards, reduced motion, and countdown isolation pass regression checks.
- [x] Added drag-to-dismiss to bottom sheets with scroll guards, backdrop fading, and focus restoration.
- [x] Verified 561 Vitest tests across 42 files, 13 Chromium smoke tests at 320 px, the web build, Capacitor sync, the Android asset check, and debug Java compilation. Dexie v7, backup v2, and bank versions stay unchanged. No audio files, runtime dependencies, or Android permissions were added.

## Stage UX-7 — Mistake reflection, editorial study charts, and coaching

- [x] Added four one-tap mistake causes in Report and Bank practice. Reflections survive reload and backup v2 restore, compose with the existing Bank filters, and stay capped at 1,000 entries (ADR-047).
- [x] Added the 84-cell Jalali heatmap, four-group chart with booklet counts, and stacked mistake-cause chart in Stats. Measured pending and loaded geometry at 320 px and verified Light, Dark, and Sepia layouts.
- [x] Added deterministic Dari/Pashto coaching based on observed pace, tagged causes, and streaks.
- [x] Verified 573 Vitest tests across 46 files, 15 Chromium smoke tests, production build, Capacitor sync, and packaged Android assets. Dexie v7, backup v2, bank versions, and runtime dependencies stay unchanged.

## Stage UX-8 — Booklet navigation, Afghan keyboard search, and reading comfort

- [x] Added the four-section OMR booklet view with original question numbers, section progress, and first-unanswered shortcuts. The unified grid remains the default. Countdown ticks leave both layouts isolated (ADR-048).
- [x] Added offline Afghan keyboard normalization and safe React highlights in Bank. The 5,000-question pagination regression passed.
- [x] Added 50/50 marks alongside regular flags. Active exams and saved attempts keep both sets. Report displays accuracy and total marks for each set, and backup v2 accepts older payloads.
- [x] Added outdoor contrast and relaxed spacing in Light, Dark, and Sepia, plus polite announcements for question navigation, option elimination, and Bank results.
- [x] Verified 584 Vitest tests across 49 files, 18 Chromium smoke tests at 320 px, the production build, Capacitor sync, the Android asset check, and debug Java compilation. Dexie v7, backup v2, bank schema `0.5.0`, and `BANK_VERSION = 9` stay unchanged. No runtime dependencies were added.
- [x] UX-1 through UX-8 are complete. The code is ready for field testing and release preparation.

## Phase 1 — Offline time autopsy and mistake DNA

- [x] Added periodic millisecond checkpoints, visibility-aware pausing, a long-gap guard, and timing for viewed unanswered questions. Older active timing fields remain readable.
- [x] Added the Report time autopsy with a median, costly misses, fast wrong answers, and direct jumps to review.
- [x] Added five optional per-answer tags below both explanations, plus current and all-exam summaries and Dari/Pashto study advice. Practice and review tags remain separate from exam totals. Legacy question-level reflections still work in Stats and Bank.
- [x] Verified backup v2 round-trips and rejection of invalid fields. Dexie remains v7. [ADR-049](DECISIONS.md#adr-049--کالبدشکافی-زمان-و-dna-اشتباهات)
- [x] Passed 596 Vitest tests across 50 files, 18 Chromium smoke tests at 320 px, and the production build with no TypeScript errors or chunk-size warnings.

## Web and PWA release integration

- [x] Reconciled the prepared PWA with the GitHub branch's grade browsing, practice reports, and delayed recall. Upgrade tests preserve partially answered recalls and bookmarks. Dexie is v8 and backup v3 reads v1 and v2. [ADR-050](DECISIONS.md#adr-050--reconcile-published-practice-data-for-the-web-release)
- [x] Preserved the 312-question History v9 payload byte-for-byte and added the checksum and byte count to the manifest. Unpublished candidates still need reconciliation before inclusion.
- [x] Verified 607 Vitest tests across 50 files, 18 Chromium smoke tests at 320 px, and the production build with zero chunk-size warnings. The `/Kankor/` test verified Service Worker scope, landing-page navigation, History pack installation, and offline Grade 11 browsing.
- [x] Practice recap keeps the original response's mistake tag and clears the same stored tag on a second tap. The follow-up passed 607 Vitest tests across 50 files and the production build with no chunk-size warnings.

## Phase 2 — Offline choice simulator and weekly study radar

- [x] Added a five-choice historical 1405 simulator linked from Home and the goal card. It reuses the 334 local programs, accepts a learner-entered what-if score, and explains annual variation and provincial quota limits.
- [x] Saved ranked choices in Dexie v8 metadata. JSON backup v3 includes the optional list and restores older v1, v2, and v3 files safely.
- [x] Added a seven-day study radar in Report. Ranked topics use recorded exam answers, mistake tags, and the Planner study strategy when configured. Each displayed priority opens immediate practice for its exact subject and topic. [ADR-051](DECISIONS.md#adr-051--شبیهساز-پنج-انتخاب-و-رادار-بازدهی-مطالعه)
- [x] Passed 628 Vitest tests across 53 files, the production build, and all 18 Chromium smoke tests. At 320 px on the GitHub Pages base path, choice order survived an offline reload and the three comparison groups accounted for all 334 programs.

## Offline curriculum mastery and last-day review

- [x] Added the lazy mastery map with installed coverage, canonical node and grade grouping, past-form markers, and a short repair session for overdue or inactive nodes.
- [x] Added the lazy survival booklet with the latest wrong-choice explanation, mistake DNA reminders, and an exact-question mastery check. Two correct responses in succession graduate a question. The Calm Final Day task links to the booklet, which supports offline text copying and printing.
- [x] Practice and Review save timestamped responses in the existing answers table. Dexie v8 and backup v3 are unchanged, with legacy restore support. [ADR-052](DECISIONS.md#adr-052--نقشه-فتح-نصاب-و-کتابچه-بقای-روز-آخر)
- [x] Passed 636 Vitest tests across 56 files and 19 Chromium smoke tests. At 320 px, the new smoke test opened both routes offline, repaired an overdue node, graduated a question after two correct answers, and checked both locales, print layout, and manual text copying. The production PWA built without TypeScript errors or chunk-size warnings.

## Calculator-free study club

- [x] Added the lazy `#/calc-club` route and links from Home and Bank. Six bilingual categories generate seeded ten-question rounds with four mathematically distinct options, an exact worked shortcut, and a specific reason for each wrong answer. All formulas use the shared MathText BiDi renderer. [ADR-053](DECISIONS.md#adr-053--باشگاه-محاسبه-بدون-ماشینحساب)
- [x] Reported correct answers, accuracy and active answer time after each round. The best round in each category uses correct answers first and elapsed time as the tiebreaker. Dexie v8 metadata stores those records and backup v3 can carry them. Legacy backups remain supported.
- [x] Across 4,800 generated questions, Vitest verified exact results, four distinct options, separate trap explanations in both languages and BiDi isolation. Chromium verified first offline entry, feedback, timer pausing and record persistence at 320 px in Dari Light and Pashto Dark.
- [x] The Bank source-switch integration test waits for both the count and the filtered rows before checking form badges.

## Offline support — Blackout, Family Report and SOS

- [x] Added the Blackout preference, pure-black viewport, opaque surfaces and disabled CSS animation and shadows. Preserved Sepia and verified the v3 round-trip and v1/v2 restore. Measured theme text and control-edge contrast against WCAG AA thresholds.
- [x] Added lazy Family Report and SOS routes, a local rolling-week report with copy and print, and calm practice using verified installed questions and actual study evidence. Undated calculator bests are labeled as lifetime records. [ADR-054](DECISIONS.md#adr-054--حالت-بیبرقی-گزارش-خانواده-و-تمرین-آرام)
- [x] Chromium at 320 px verified first offline entry, theme persistence, report clipboard and print, breathing and skip controls, and the five selected practice questions in Dari and Pashto.

## Offline duels and teacher exam packs

- [x] Added lazy `#/duel` with K5 challenge codes, R5 result codes, and bilingual local comparison. Rechecks the verified installed pool before starting.
- [x] Added ordered teacher exam packs with T5 copy/paste and JSON file transfer. Reports missing verified questions before replacing an active exam.
- [x] Reused the attempt, answer, and report flows. At that stage, Dexie stayed at v8. Backup v3 includes the new exam modes and continues to restore older backups. [ADR-055](DECISIONS.md#adr-055--دوئل-آفلاین-و-بسته-آزمون-استاد)
- [x] Verified 665 Vitest tests across 63 files, production build with no chunk-size warnings, and 25 Chromium smoke tests. The new offline checks covered changed duel pools, missing teacher questions, exact question order, JSON export/import, result comparison and both answer explanations.

## Learning hints and scratchpad

- [x] Added the three-step learning ladder in Bank practice and SM-2 Review. Full solution uses the existing explanations and skips recording an answer when opened before answering. Real form items and exam flows stay outside the ladder. Review caps assisted recall at quality 3 or 2.
- [x] Reused the Canvas sheet for exams, Bank practice, Review and Calculator Club. Proportional replay preserves the page geometry after rotation. Translucency is optional, and drawings live only in session memory. Dexie v8 and backup v3 are unchanged. [ADR-056](DECISIONS.md#adr-056--نردبان-سرنخ-و-چرکنویس-انگشتی)
- [x] Passed 671 Vitest tests across 65 files and 27 Chromium smoke tests. The new offline checks covered touch drawing and rotation, wrong-choice feedback after hints, and earlier SM-2 review after assisted recall. The production build passed with no chunk-size warnings.

## Field release integration

- [x] Home picks one action from six priorities, shows counts from this local study week, and groups the eight tools. A due review takes precedence over curriculum repair, and the repair CTA starts its session directly.
- [x] The shared export service uses Android's native chooser or Web Share, with clipboard and download fallbacks. Bank and Exam Setup consume the same installed-question facet calculation. The HANDOFF §12-D debt is closed.
- [x] Verified v3 backup co-existence for Blackout, timing, mistake tags, five choices, calculation records, duel history and OMR. Legacy v1 and v2 restore; installed questions and the separate issue-report queue are preserved. Dexie remained at v8 for that stage. [ADR-057](DECISIONS.md#adr-057--قدم-هوشمند-امروز-اشتراک-آفلاین-و-فیلترهای-مشترک)
- [x] Verified 679 Vitest tests across 68 files, 27 Chromium smoke tests, the production build, Capacitor sync, the Android packaged-asset gate, and debug Java compilation. Chromium covered the three Home groups at 320 px in Dari and Pashto with Blackout enabled while offline, Home-to-repair, the two explanation panels with mistake tags, and fallback clipboard flows.

## Device-local voice notes

- [x] Added one bounded recording per question in Dexie v9. Verified every v8 table through migration, transactional quotas and replacement, and v1/v2/v3 JSON restore with local audio preserved. [ADR-058](DECISIONS.md#adr-058--یادداشت-صوتی-شخصی-و-پخش-پی‌درپی)
- [x] Added offline recording below feedback, a single-player audio queue in Survival, and two-stage removal and storage totals in Settings. Chromium at 320 px tested denied microphone access, saved audio playback and deletion, print hiding and URL cleanup in both locales with Blackout. A Chromium MediaRecorder run verified actual capture and track release on save and cancel.
- [x] Validated the Android manifest and production Android web assets. The microphone prompt on a physical Android device is pending.

## Three-part Home and contextual navigation

- [x] Home shows Today’s Step, the goal/plan strip and two quiet actions. Weekly activity appears after recorded answers. Survival appears only with stubborn questions and the final exam window or an activated final-month plan.
- [x] Bank groups the list, Mastery and Survival. Forms share navigation with Duel, and the planner with Choices. Weekly exams remain in Exam Setup, Daily Goal and readiness in Stats, and spaced recall in Bank. Family Report remains in Settings and is linked from the exam report.
- [x] Kept the four mobile destinations, lazy routes, dual explanations and voice notes. Dexie v9 and JSON backup v3 are unchanged. [ADR-059](DECISIONS.md#adr-059--خانه-سه‌بخشی-و-دسترسی-ابزارها-از-جای-مرتبط)
- [x] Verified 698 Vitest tests across 72 files, 30 Chromium smoke tests, the production build and Capacitor sync with the Android asset check. Chromium followed the new routes offline at 320 px in Dari and Pashto with Blackout, checked the Survival badge and verified that voice controls stay out of print.

## Plain learner copy and numbered steps

- [x] Simplified the learner-facing Dari and Pashto titles and instructions. Added short reasons and localized step numbers to the shared exam tools, calm practice, hints and program choices.
- [x] Preserved the historical public admissions note and provincial quota exclusion, both answer explanations, all routes, Dexie v9 and JSON backup v3. [ADR-060](DECISIONS.md#adr-060--زبان-ساده-و-قدمهای-روشن)
- [x] Verified 699 Vitest tests across 72 files, the production build and 32 Chromium smoke tests. The new tests cover numbered guides offline at 320 px in Dari and Pashto with the battery-saving theme.

## The Tactile Exam Desk

- [x] Refined the header and four-tab dock, added the paper dossier and sized review batches, and displayed the local seven-day activity strip. Reused the current review route and scheduling.
- [x] Added grade covers with installed counts, shared contextual segments, the printed Forms empty state, and Settings with theme previews, a live reading sample, accessible switches and progressive disclosures.
- [x] Unified browser theme metadata and Android system bar colors with the active canvas. The Android web build and XML are checked. System bar appearance on a physical Android device is pending.
- [x] Checked 96 combinations of Home, Bank, Forms and Settings at 320, 390 and 1280 px in Dari and Pashto with all four themes. At 320 px, the default Settings scroll height is over 50% shorter in both languages than at the start of the redesign.
- [x] Passed 699 Vitest tests across 72 files and all 33 Chromium smoke tests, including the 15-card review cap and continuation. The production web and Android web asset builds passed without chunk-size warnings. The PWA precaches 32 entries.

## Offline lesson briefs

- [x] Added six data-driven, validated lesson briefs with seven formula cards and six comparison cards. Access follows canonical curriculum IDs from Bank, Mastery and the planner. A missing lesson opens the catalog.
- [x] Added bilingual blank recall and the two-choice comparison game. The answer view explains each of the three distractors and uses the existing offline math renderer.
- [x] Added transactional stars in Dexie v9 and optional `lessonStars` in JSON v3. Verified legacy v1, v2 and v3 restores and filtered duplicate or unknown stars. Starred formulas appear in Survival, printing and shared text. [ADR-061](DECISIONS.md#adr-061--خلاصه-درس-و-فورمولهای-ستارهدار-آفلاین)
- [x] Passed 706 Vitest tests across 74 files. The production PWA built without errors or chunk-size warnings and precaches 35 entries. Two new 320 px Chromium scenarios verified first offline entry, wrong-choice reasons, the comparison quiz, the bookmarked formula deep link, persistence, unstar, print and the missing-node fallback in Dari with Light and Pashto with Blackout. All 48 combinations of the six lessons, two languages and four themes fit at 320 px.

## Midnight Navy and Calm Surfaces

- [x] Added the cool light palette, navy visual hierarchy, matching dark surfaces and shared sizing tokens. Preserved Sepia and kept Blackout surfaces pure black with effects disabled.
- [x] Updated the three-part Home, conditional three-metric activity strip, Bank and Forms headers, the four-label dock, and the shared practice and feedback surfaces. Routes, Dexie v9, JSON backup v3 and content are unchanged. [ADR-062](DECISIONS.md#adr-062--سرمهای-نیمهشب-و-سطوح-تمیز)
- [x] Passed 706 Vitest tests across 74 files and all 35 Chromium tests. The production web build precaches 35 entries and passed without TypeScript errors or chunk-size warnings. An additional 88 offline checks covered 11 screens at 320 px in Dari and Pashto with all four themes, including the first-day activity gate, search, dock targets and Blackout effects.
- [x] Passed Capacitor sync and the CI packaged-asset check for Android, including the offline packs. The APK and system bar appearance on a physical Android device are pending.
- [x] Refined the Home mission and weekly summary, moved the Bank filter disclosure beside search, added layered detail sheets and percentage rings, and kept all four dock labels accessible at narrow widths. The summary describes the existing Saturday–Friday period. [ADR-062](DECISIONS.md#adr-062--سرمهای-نیمهشب-و-سطوح-تمیز)
- [x] Rechecked 706 unit tests across 74 files and the production build without TypeScript errors or chunk-size warnings. The PWA still precaches 35 entries. An additional 112 offline screen checks passed at 320 px across both languages and all four themes.
- [x] All 35 Chromium tests passed, including keyboard disclosure and search retention, accessible dock links, the first-day activity gate, and result sharing. Capacitor sync and the Android packaged-asset check passed.

## Offline practice and adaptive review

- [x] Home gives an active exam priority, then offers the single saved ordinary Bank practice. A draft preserves order, answers, flags, hints, eliminated choices, guesses and elapsed time at each checkpoint. The Bank asks before replacing an answered draft. Missing packs can be reinstalled. Reset and backup restore clear the local draft.
- [x] An ordinary practice response or three-question recall response updates the answer, daily count and review state in the same transaction. The daily goal and weekly count include practice, review and finished exams. Exam scores remain separate.
- [x] Mixed practice rotates among available curriculum groups and subjects. Specific filters and exam blueprints retain their selection rules. No questions or packs changed.
- [x] Guessed answers retain full scoring credit. Correct guesses come up for review within one day. Optional three-question recall uses 24, 48 or 72 hours. Six verified questions have an exact formula link. Other forgotten items use their original explanation. The calculator-free exercise and option comparison leave the original score and activity unchanged. [ADR-063](DECISIONS.md#adr-063--ادامه-تمرین-و-زمان-مرور)
- [x] Verified 734 tests in 80 files and 39 Chromium scenarios. The PWA precaches 34 entries. Android web build, Capacitor sync and the workflow's packaged-asset checks passed. The web release is live. There is no signed Android release.
- [ ] Owner-led field testing on student phones is deferred until the owner is ready.

## Web release and shared Android phones

- [x] Published `b39924e` to [GitHub Pages](https://najiballahhaqmal568-hub.github.io/Kankor/). All three [deployment jobs](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/48940444355) passed. The live HTML, service worker, main script and locale bundle match the build artifact byte for byte.
- [x] Downloaded and integrity-checked the [debug APK](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/48940444333/artifacts/16602596636) for that commit. The [manual signing run](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/48940457793) skipped signing because all four credentials were absent.
- [x] Settings supports adding, renaming and switching learners offline. The original database and preference keys remain with the first learner. A new profile receives its own snapshot of installed packs plus language, theme and reading options. Later pack changes are separate. No PIN or authentication. Home shows the active name on shared devices. [ADR-064](DECISIONS.md#adr-064--پروفایل-شاگردان-در-گوشی-مشترک)
- [x] Tested offline switching and reset in both languages at 320 px. Clearing one learner's progress preserves the other learner's next question, count and theme. Verified Back from direct hash links and across a profile switch. The Android web build, Capacitor sync and packaged-asset gate passed locally.
- [x] [Published profiles](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/48941644768) from `df91907` after 741 tests and 42 Chromium scenarios. Verified byte-for-byte matches for the live HTML, service worker, main script, locale bundle and profile module. The [debug APK](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/48941644742/artifacts/16602438445) passed archive integrity checks. The [manual build](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/48941659114) still reported four missing signing credentials.
- [ ] Physical Android testing remains pending. Question production and student testing remain with the owner.

## Web quality review · 2026-12-12

- [x] Compared the published `df91907` web artifact with local `983e108` offline in Chromium after installing the History pack. For 36 of 50 populated grade/subject/topic filters the published build reported the right total but displayed zero rows. All 50 local first pages matched the expected count (up to 20). The standalone fix is `f4216d2`.
- [x] Re-ran the local production web build (37 precache entries, 1,485.98 KiB), 745 tests across 83 files and 44 Chromium scenarios. All passed. Checked 18 routes per language at 320 px with large text offline. No horizontal page overflow. Single-tab practice resumed with the same question and daily count after reopening offline.
- [x] Included `f4216d2` on the web release branch. Rechecked all 50 populated filters offline on the production build with zero mismatches.
- [x] Active exams now check their saved revision inside save, finish and discard transactions. On conflict the runner drops stale queued writes, returns to the saved question and warns the learner. Time-only checkpoints retain the revision. Duplicate submissions return the existing report. Discarded and replaced attempts cannot be submitted.
- [x] Backup v3 names files with an opaque code. The phone resolves it locally to the source profile and shows the destination and a warning before replacing another learner's progress. Old files and codes absent from this device display an unknown owner. Existing v1–v3 files still import. Names and profile database keys are not added to exports.
- [ ] APK publication remains deferred at the owner's request. The derivative lab stays on its own local branch. No changes to questions or packs.

## پلان محتوا و آزمایش ۸۰/۲۰

- [x] وضعیت اولیهٔ پوشش ۱۵۵ مبحث ثبت شد. تعداد سؤال‌های موجود در اپ کمبود محتوا را نشان می‌دهد. برای سنجش تکرار در کانکور به فورم‌های واقعی نیاز داریم.
- [ ] **آزمایش ۸۰/۲۰** — فورم‌های معتبر پنج سال اخیر را به تفکیک سال و فورم فهرست کنیم. نسخه‌های تکراری یک دفترچه را یک‌بار بشماریم. تکرار واقعی سؤال در سال‌های مختلف را جداگانه ثبت کنیم. با اطلاعات چهار سال اول، ۳۱ مبحث از ۱۵۵ مبحث را انتخاب کنیم. سپس سهم سؤال‌های سال پنجم را که این مباحث پوشش می‌دهند، به تفکیک مضمون و فورم بسنجیم. کمبود منابع و سؤال‌های بدون مبحث را گزارش کنیم. نتیجه هر قدر بود همان را ثبت کنیم. از پوشش سؤال‌ها نمی‌توان احتمال قبولی را محاسبه کرد.
- [x] **آزمایش یک مبحث فزیک** — پس از بررسی منابع، قوه و قوانین نیوتن صنف یازدهم برای نمونهٔ اول انتخاب شد. از ۱۵ سؤال تألیفی، هر ۱۵ سؤال در حل مستقل بدون کلید و بررسی محلی تأیید شدند. صفر مورد قرنطین و صفر مورد رد ورودی. [نتیجهٔ داوری](../../content/factory/reports/phys-11-newton.json)
- [x] **محتوای آموزشی** — یک خلاصه، ۶ کارت فورمول، ۳ مقایسه و ۵ نکتهٔ دری و پشتو در [نمونهٔ نیوتن](../../content/pilots/phys-11-newton/README.md) نگهداری شد. نسخهٔ تمرین آفلاین و بستهٔ قابل وارد کردن برای بررسی محلی آماده شدند. در بانک پایه و فهرست نشر عمومی تغییری ایجاد نشد.
- [x] **آزمون محلی** — ۸۲۰ تست در ۸۸ فایل موفق شد. ساخت وب با ۲۵۲ ماژول و ۴۷ ورودی ذخیرهٔ آفلاین تکمیل شد. در Chromium با عرض ۳۲۰ پیکسل، وارد کردن بسته در حالت آفلاین، جلوگیری از نصب تکراری و نمایش هر دو توضیح برای ۱۵ سؤال پس از باز شدن دوباره آزمایش شد. در صفحهٔ جداگانه، برگشت از مرور مرتبط به هر سؤال آزمایش شد. گوشی واقعی هنوز آزمایش نشده است.
- [x] **بررسی منابع** — ثبت اثر انگشت ۲۲ فایل و فهرست خصوصی جست‌وجوی ۴۴۷۸ صفحه. ۴۱ صفحه کم‌متن است. فهرست‌سازی معادل تأیید علمی نیست. [روش اجرای دوباره](../../content/knowledge/README.md)
- [x] **نسخهٔ دوم نیوتن** — ۱۵ سؤال با حل بدون کلید، تطبیق ۳۰ شاهد با کتاب صنف ۱۱، نقد شرط‌ها و محاسبه. ۱۵ بخش درس در وضعیت پیش‌نویس. آزمایش آفلاین در مرورگر ۳۲۰ پیکسلی برای نصب، ارتقا و نمایش دو توضیح هر سؤال گذشت. بانک اصلی و بستهٔ عمومی تغییری نکردند.
- [x] **بررسی اولیهٔ بانک** — ۱۱۶ سؤال پایه و ۳۱۲ سؤال بستهٔ تاریخ بررسی ساختاری شدند. دو سؤال فعال با گزینه‌های یکسان و شش جفت صورت مشترک پیدا شد. تغییر مشخصات منبع ۸۶ رکورد تاریخ خطای علمی شمرده نشد. سؤال ۲۱ همچنان غیرفعال است.
- [x] **ریاضیات** — در نسخهٔ ۱۰ بانک، گزینهٔ چهارم سؤال‌های ۱۱ و ۲۷ رهنمون بازنویسی شد. کلیدها و شناسه‌ها محفوظ ماندند. دو فایل ورودی batch1_riazi و batch2_riazi تکرار را نشان می‌دهند. تصویر فورم اصلی در دسترس نبود و عبارت جایگزین تألیفی است. هیچ سؤال فعال گزینهٔ یکسان ندارد.
- [x] **نمونهٔ عدسیه‌های صنف دهم** — [۱۰ سؤال تألیفی](../../content/pilots/phys-10-lenses/README.md) در پنج الگو، با نقد، محاسبه و حل بدون کلید. ۵۰ شاهد برای ۲۵ سؤال فزیک با دو فایل معارف تطبیق شدند. نصب این نمونه و هر دو توضیح در Chromium آفلاین با عرض ۳۲۰ پیکسل بررسی شد. نمونه‌ها در فهرست عمومی نیستند.
- [ ] **ادامهٔ نوریات** — تصویر مجازی و علامت‌ها در عدسیهٔ مقعر و محدب را جدا بررسی کنیم. منابع هم‌پوشان ۱۵۰ و ۱۶۰ فورم را در فزیک یک مجموعه بشماریم.
- [ ] **کارهای معلق** — توسعهٔ قابلیت تازه، نشر APK و آزمایش با شاگردان تا تصمیم بعدی مالک معلق‌اند. آزمایش ۸۰/۲۰ به‌تنهایی مجوز تغییر اپ یا نشر محتوا نیست.

## Academic Blue web update

- [x] Updated Home, the grade and subject library, exam setup and practice feedback. Home uses the learner's own activity. The desk photograph shows an answer sheet, pencil and set square. Twelve local WebP assets are precached for offline use. Blackout omits the photographs.
- [x] Added 20, 40 and 80 question presets with 25, 50 and 90 minute timers, respecting installed question counts. Full, subject, custom, diagnostic and weekly exams remain available. No database or backup schema changes.
- [x] Verified offline navigation, both languages, the new search and timer, and expandable graded choices in Chromium at 320 px. Separately checked 320, 360, 390 and 768 px across the four themes and switched from an 80-question mixed exam to the 115-question full exam.
- [x] Tested a service worker update from `967c1af` under the same local `/Kankor/` scope. After an offline reload the original question, graded response, daily count of one and saved Sepia preference were preserved.

## Academic Blue settings

- [x] Kept language and student switching visible. Grouped reading, the daily target and gestures in short expandable rows. Backup is directly accessible next to offline packs. Reset stays separate behind confirmation.
- [x] Preserved the direct links to packs and daily goals, existing backup format and profile separation. Verified 746 tests across 82 files, the production build and 50 Chromium scenarios. All nine expandable settings rows fit offline at 320 px across both languages and four themes.
- [x] Owner approved the web and PWA update. Signed APK publication remains deferred.

## Academic Blue exam report

- [x] Put accuracy, elapsed time and separate correct, incorrect and unanswered counts above the practice action. Rank subjects by accuracy within this attempt and avoid ranking a tie or a single subject. Group detailed analysis in expandable rows below question review.
- [x] Kept offline retry, both explanations, mistake tags, voice controls and direct review from time analysis. No changes to scoring, the question bank, IndexedDB or backups.
- [x] Owner approved the comparison for web and PWA publication. Verified 749 tests across 83 files, the production build and 50 Chromium scenarios. Checked offline in Dari and Pashto in four themes at 320 px. Signed APK publication remains deferred.

## Academic Blue study progress

- [x] Show answered questions over seven local days or four consecutive seven-day periods ending today. Keep the daily goal, cumulative exam results and latest report link near the top. Expand the calendar, group and subject results, mistakes, diagnostic and recent reports on demand.
- [x] Verified offline at 320 px in Dari and Pashto in light, dark, sepia and blackout. With six sample exams, a learner three answers short of the daily goal could open a three-question practice session. No changes to student storage, scoring or backups.
- [x] Owner approved the Stats comparison for web and PWA publication. Verified 752 unit and integration tests across 84 files, the production build and 51 Chromium scenarios. Signed APK publication remains deferred.

## Academic Blue study planner

- [x] Show the selected program and historical cutoff with the provincial quota caveat. Expand the goal for detailed admission figures. Choose the field from a single list during setup.
- [x] Put the Saturday–Friday calendar and daily checklist above the overall progress and replanning controls. Daily counts exclude moved and dropped lessons. Keep the full calendar, history, course and final-month actions available.
- [x] Checked the planner offline at 320 px in Dari and Pashto in light, dark, sepia and blackout. Verified 753 tests across 84 files, the production build and 53 Chromium scenarios. No changes to scheduling rules, student storage or backups.
- [x] Owner approved the study planner and goal card for web and PWA publication. Signed APK publication remains deferred.

## Academic Blue university choices

- [x] Bring search and the field filter into a sheet that stays open for multiple selections. Show the saved count and ranked programs, and expand a row for statistics, reordering and removal.
- [x] Keep the historical results and provincial quota caveat visible. Expand the ordering review or compare a learner-selected hypothetical score. No change to cutoff data, comparison rules, student records or backups.
- [x] Tested adding the linked planner goal in Vitest and the five-choice limit, reordering, removal and offline reload in the production preview. Checked Dari and Pashto at 320 px across light, dark, sepia and blackout.
- [x] Owner approved the university choices update for web and PWA publication. Signed APK publication remains deferred.

## Academic Blue daily review

- [x] Put the subject selector in a compact header and reuse the study bar for Home, progress, reading size, theme and scratch work. Keep the answer visible when the filter still shows the same question.
- [x] Reserve space for the rating controls and show the actual next review interval. Preserve both explanations, mistake tags, voice notes and bookmarks. Scheduling, storage and backup formats are unchanged.
- [x] Checked the offline question and feedback screens at 320 px in Dari and Pashto in light, dark, sepia and blackout. Checked the end of a four-question review in Dari.
- [x] Owner approved daily review for web and PWA publication. Signed APK publication remains deferred.

## Academic Blue curriculum progress

- [x] Group all curriculum lessons into expandable subject rows. Keep grade order, lesson summaries, practice, scheduled repair and the offline pack link. The progress ring counts mastered lessons among those with installed questions.
- [x] Search by subject, title, alias and available Pashto lesson title. Place an exact subject match first. Filter by grade and lesson status and keep the subject open on grade changes.
- [x] Confirmed in local Chromium that installing History v9 raised coverage from 44 to 50 lessons. Reopened offline and started Grade 11 History practice with one study bar. Checked 320, 390 and 768 px. No changes to question data, mastery rules, student records or backups.
- [x] Owner approved curriculum progress for web and PWA publication. Verified the local PWA upgrade from `a55a831` with History v9 installed and Grade 11 practice offline. Signed APK publication remains deferred.

## Academic Blue mistake booklet

- [x] Put the subject selector, question count and retry button first. Filter the practice set, question cards and voice playlist by subject. Show both explanations with the last wrong choice and keep individual voice controls beneath them.
- [x] Make common causes across all subjects and saved formulas expandable. Opening a formula from a lesson expands its section. Print includes both sections even when folded. Keep the existing share fallback, recovery rule and local data.
- [x] Verified the offline layout with sample answers in Dari and Pashto at 320 px in light, dark, sepia and blackout. Checked larger text and the filtered copy fallback at 320, 390 and 768 px. Retry uses one study bar.
- [x] Owner approved publication to the web and PWA. Verified the local upgrade from `c48a1bb` with a saved formula, six sample questions, voice note metadata and offline retry by subject. Signed APK publication remains deferred.

- [x] Fixed a swipe issue exposed during the release checks. Inline math and clipped text could exceed the visible line by one pixel and block navigation. Keep horizontal scrolling protected in real scroll containers. Tested 32 forward and backward swipes across 16 weekly challenges in local Chromium without changing the mobile test assertions.

## Academic Blue mental arithmetic

- [x] Show six bilingual category cards with distinct symbols and a stopwatch illustration. Explain that the pace target is optional and reading the solution takes no time off the clock. Keep the generator, active-time calculation, personal best rule and saved data unchanged.
- [x] Show the answer beside the shortcut, and the learner’s wrong choice beside its specific explanation. Keep both visible above the dock. Show the accuracy ring, correct count, answer time, retry and category change on completion.
- [x] Checked 320 px offline in both languages and all four themes. Checked the category list with six saved results and enlarged text at 320, 390 and 768 px. Verified a local upgrade from `a97a213` kept a trigonometry record intact through an offline retry and early exit.
- [x] Owner approved the mental arithmetic update for web and PWA publication. Signed APK publication stays deferred.

## Worked solutions for calculation questions

- [x] Add an optional worked_solution to the factory, question bank and portable packs. Show short instructions, numeric steps, fractions and the result only after revealing the answer. Retain both explanations. Use a matching local speech voice when available.
- [x] Add nine Dari solutions to existing core questions across mathematics, physics and chemistry. Keep the current verified count and q21 hold. Generate the ten lens solutions separately from the original reviewed inputs with `node scripts/quality/export-lenses.mjs output.kankorpack`.
- [x] Recheck all 25 physics pilot items against the two supplied textbook PDFs. Check the lens upgrade from v1 to v2 offline at 320 px, including all ten explanations and duplicate installation prevention. The original receipts remain unchanged. For other topics, the general validator checks structure and answer agreement. Independent review of each intermediate calculation remains necessary.
- [x] Pass 833 unit tests in 89 files, the production build and 62 Chromium tests. The browser suite used port 4251 because 4173 was occupied. The speech test used a simulated voice.
- [ ] Check pronunciation and cancellation on a physical Android device with a local Dari voice during field testing.

## Physics downloads and Newton solutions

- [x] Published the bank v11 feedback changes in PR #10. Confirmed nine solutions in the live web bank.
- [x] Prepare the two optional physics downloads with 25 checked questions and Dari narration. Match the existing portable pack IDs. The history package stays at v9. The owner authorized web and PWA distribution.
- [x] Recheck the two supplied physics PDFs with the quality audit. Check all 15 Newton items offline at 320 px after upgrading from v2. Run 836 unit tests across 90 files, 63 Chromium checks and the production build with 47 precache entries (1,990.46 KiB).
- [x] Verify that regenerating the manifest changes no published bytes. Keep the signed APK deferred.

**2026-12-14 · Thin lenses v3**

- [x] Preserve the first ten exercises and add six paired convex and concave lens exercises. Show signed distances, positive image sizes and signed focal lengths with numerical steps and narration.
- [x] Check every new key against a separate deterministic ray or similar-triangles calculation using only the stem and options. Verify the printed page evidence from grade 10. The two PDF audits found 31 eligible physics exercises. Keep Rahnamoon q21 disabled.
- [x] Upgrade v2 offline without duplicates and inspect all 16 items at 320 px. Check cancellation on next with simulated speech. A physical Android voice remains untested.
- [x] Confirm the deployed manifest and SHA-256 for all three packs at 56bf0a0. Download both physics packs from Pages, reload offline and verify both explanations across all 16 lens exercises at 320 px. Simulated speech passed the negative acceleration and next-question check for Newton.
- [x] Record the owner-supplied Gemini review of lens items 11–16 separately in the pilot README. All six keys agree with the returned indices and exact arithmetic. Compare pages 106 and 113 visually. This covers the questions and answers only. No teacher reviewed them. Local checks passed with 846 unit tests in 90 files, 63 Chromium tests and 47 precache entries (1,990.46 KiB).

## Academic Blue forms and shared exams

- [x] Illustrated the empty Forms page, added verified form counts and a single filter reset, and separated each installed form’s year and province from its question count and duration.
- [x] Moved peer code entry ahead of challenge creation. Clear stale previews when the learner edits the challenge or comparison input. Put class file import beside code checking and the prepare action beside the selected count.
- [x] Checked all three views offline in Dari and Pashto in light, dark, sepia and blackout at 320 px. Checked enlarged text at 320, 390 and 768 px. Installed forms used a disposable test fixture only. No official form pack was added.
- [x] Checked a local PWA upgrade from a rebuild of `56bf0a0` at 320 px. Offline reload kept the same duel question and selected answer. The old invitation still worked, and starting another challenge required confirmation.
- [x] Owner approved the Forms and shared exam update for web and PWA publication. Signed APK publication stays deferred.

## Worked solutions for existing questions · 2026-12-14

- [x] Audited 459 distinct records at v11. 458 enabled rows have both kinds of feedback. 9 of 115 core rows and 31 of 343 optional rows have calculations and narration. One disabled row remains excluded. The quality audit classifies legacy rows as review items even when their structure is complete.
- [x] Reproduced missing steps on q57 and q58 in both Bank practice and completed exam review. All four regressions failed on v11 at the worked answer while both feedback panels were present.
- [x] v12 added 8 solutions (q25, q37, q48, q57, q58, q63, q65, q66). Checked formula pages against the private physics PDFs and corrected misleading option feedback. 17 of 115 core rows had steps. Both upgrade fixtures retained their History pack and learner data. All 852 tests in 90 files, 10 targeted offline browser tests and the production build passed. 258 modules, 48 precache entries (2,007.16 KiB), 0 build errors.
- [x] v13 added 35 solutions (33 math, 2 chemistry). 52 of 115 core rows have calculations. Fixed a repeated React key shared by worked steps and voice controls. Tested feedback ordering with and without steps. All 889 tests in 91 files, 7 targeted offline browser tests and the build passed. 258 modules, 48 precache entries (2,037.81 KiB), 0 build errors.

- [x] v14 added 50 verbal guides and offline playback of the existing 312 History explanations. Across all packs, 83 questions have numerical steps, 50 have verbal steps and 312 can read their existing explanation. 13 enabled core records have unresolved issues and retain their original feedback only. No stems, options, IDs, answer keys or verification flags changed. The disabled r1-q21 remains disabled. [Coverage, source checks and holds](SOLUTION-COVERAGE.md)
- [x] v14 passed 897 tests in 92 files with 0 failures. The production build transformed 258 modules with 0 errors and precached 48 entries (2,055.03 KiB). All 5 targeted browser checks and all 68 full-suite checks passed at 320 px. Full-suite Chrome used Web Share disabled for PNG fallback. Real v11 to v14 Chrome update retained the wrong answer, draft, review card, attempts and History pack on offline resume after worker activation and reload.
- [x] Quality audit passed 31 physics pilot checks. Rechecked both PDF hashes and all 62 pilot citations with the recovered indexed page text. Existing quality audit still flags 12 legacy core records for repeated stems and 86 History records for attribution differences. No pilot receipts or pack versions changed.
- [x] v15 clarified q61 and q64 after independent review of the original stems and fresh blind solves of the adaptations. Reviewed the worked example, verbal steps, distractors and supporting figures separately. q61 keeps option 2. q64 now grades option 1 and reports explain differences from saved scores. The original source batch, option order, IDs and verification flags remain unchanged.
- [x] v15 coverage checks counted 104 guided core questions out of 115. With optional packs, 84 questions have calculations, 51 have verbal steps, 312 use their existing History explanation and 11 await review. All 31 physics pilot questions passed the quality audit. Legacy core and History questions retain their separate review status.
- [x] v15 production build transformed 258 modules with 0 errors and precached 48 entries (2,061.54 KiB). All 68 browser tests passed at 320 px with Web Share disabled for the download fallback.
- [x] v15 passed 906 of 906 tests across 93 files. The upgrade test now mirrors production filtering and asserts that r1-q21 is absent. Earlier concurrent checks hit search and database timeouts. The complete suite passed separately with four workers and unchanged time limits.
- [x] [PR #14](https://github.com/najiballahhaqmal568-hub/Kankor/pull/14) passed the [build and mobile checks](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/49296338281) and merged as `9972814`. The fetched tree matches the 25-file release projection over `5d89d2f`. Windows handoff and review materials remain local.
- [x] [Pages deployment](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/49297170487) succeeded after retrying the failed artifact lookup. The [Android debug build](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/49297170567) passed. Signed release publication remains deferred.
- [x] Verified the [live PWA](https://najiballahhaqmal568-hub.github.io/Kankor/) in two isolated 320 px Chrome profiles offline. All 115 enabled stems, options, explanations and guides matched the release in both profiles. A new wrong q64 selection showed both explanations. The first early reload of the older profile still showed v11. After activation and reopening, v15 retained the original recorded q64 grade and draft, and resumed with the corrected answer and all four steps.
- [ ] Fresh PDF text extraction was unavailable because Windows lacks `pdftotext`. Indexed text and visual page checks were available. Real Android pronunciation and native sharing remain device checks.

## Chemistry corrections · bank v16

- [x] Checked both q49 variants against an independent blind solve and [scientific evidence](SOLUTION-COVERAGE.md#chemistry-corrections-in-v16). The original keys assigned +4 to Fe. In the disulfide model it remains +2. The adapted questions explicitly use a hypothetical equation. The third option, S, replaces Fe in both keys. Reviewed six steps per question, distractors and narration separately.
- [x] Compared the bank with v15. Only the two q49 records changed. Original sources and optional packs remain intact. Of 458 enabled questions, 86 have numerical steps, 51 have verbal steps, 312 History questions retain their existing explanations and nine upgrades are pending. No new textbook or Gemini endorsement is claimed.

- [x] v16 passed 912 tests in 94 files with 0 failures after correcting the test for the second source format. Production build passed with 258 modules, 0 errors and 48 precache entries (2,070.06 KiB). All 5 targeted browser tests passed. In a separate 320 px offline check all 115 enabled records matched, and selecting Fe in both q49 variants displayed both explanation panels, S and six steps.

- [x] [PR #15](https://github.com/najiballahhaqmal568-hub/Kankor/pull/15) passed [68 of 68 mobile checks](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/49301185143) and merged at `147e36a`. The fetched tree matched the reviewed release. Prepared separate blind prompts for all nine remaining items.

- [x] [Web deployment](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/49302086701) and [Android debug build](https://github.com/najiballahhaqmal568-hub/Kankor/actions/runs/49302086773) succeeded. Verified all 115 active records on the live site offline at 320 px. Both q49 variants showed six steps and both feedback panels when Fe was selected. Signed APK publication stays deferred.

## Amino acid classification · bank v17

- [x] The independent Gemini response for original q50 flagged ambiguity between two and three categories. It provided no page, quotation or selected index. Verified the two groups in the Grade 10 Biology protein section on printed page 23, PDF page 30. A separate reader checked both variants against the same page. See [coverage and evidence](SOLUTION-COVERAGE.md#dietary-classification-in-v17).
- [x] Clarified both stems, retained the third option and replaced the unsupported 5/15 breakdown with verbal steps. The separate conditional category belongs to an alternative convention. Preserve the original batches, subject assignments and verification flags.

## Student UX and UI audit · 14 December 2026

- [x] [Illustrated audit with seven ranked findings](../../output/pdf/Kankor-UX-Audit.pdf) on the local v16 production app at `03be9b6`. Chrome checks covered Dari at 320 and 390 px, selected Pashto screens at 320 px and desktop Home at 1280 px. Offline resume restored question two. Installing History from Grade 12 added 86 questions to Grade 10, 226 to Grade 11 and none to Grade 12.
- [x] The v16 baseline passed 912 tests in 94 files with 0 failures. Production build transformed 258 modules with 0 errors and precached 48 entries (2,070.06 KiB). The handoff summary's bank v9 is stale.
- [x] Rechecked the concurrent v17 workspace. Only the two q50 question records changed. R1 Q7 and Q54 retain the same chapter clues and R1 Q21 remains disabled. All 918 tests in 95 files passed with 0 failures. Production build transformed 258 modules with 0 errors and precached 48 entries (2,074.35 KiB).
- [ ] Recommendations await implementation and testing with Dari and Pashto readers on physical Android phones. The walkthrough used scripted answers. No app or bank changes were made for this audit.

- [x] v17 passed 918 tests in 95 files with zero failures. A 5,000-row search test missed its deadline during concurrent runs. The full suite passed separately with two workers and unchanged deadlines. Production build succeeded with 258 modules, zero errors and 48 precache entries (2,074.35 KiB). All 5 targeted browser checks passed. Both variants displayed the two explanations and four verbal steps after selecting three categories offline at 320 px. All 115 active records matched.

**Next Recommended Action**

For UX, prioritize findings 01–03. Hide answer-bearing chapter labels until feedback, show grade coverage before installing a pack and make pausing an unfinished practice session accessible from the header. Verify R1 Q7 and Q54 in practice, review and timed exams. Preserve both explanations and offline resume.

Review both q51 variants. Specify temperature, pressure and chain structure and check the boundary case of 17 carbon atoms before assigning a physical state. Five chemistry and two biology upgrades remain pending. Keep r1-q21 disabled. See [the coverage log](SOLUTION-COVERAGE.md) for evidence limits and the remaining queue.


On two student phones with the same installed packs, exchange a challenge and a class file offline and compare the question order.

On a student phone with a local voice, try the slowing lift question in Newton v3. Confirm the minus sign in the acceleration is audible and check that the speech stops when the student moves to the next question.

Try the 14 cm and 21 cm example on an Android phone with the lens v3 pack installed. Check that the student can explain the shared denominator of 42, then try the second distance question unaided. The owner authorized web publication. Keep the signed APK deferred.

On an updated student phone, open a recorded category offline, answer a question incorrectly and read the shortcut and the explanation before continuing.

On a previously installed PWA, check the updated booklet with saved formulas and voice notes in more than one subject.

Check the virtual pair on a phone. Compare the sign of image distance with the positive size of the image. If the Rahnamoon scan becomes available, compare q11 and q27 to the physical form before making any verbatim attribution. Keep q21 disabled.

On a previously installed PWA, check curriculum progress after the update. Search by subject, switch grades and reopen a lesson from an installed pack offline.

On a previously installed PWA, open daily review offline after the update. Check subject filtering, both explanations and the next scheduled review after reopening.

On an updated PWA with existing choices, check the saved order, search by university, move a program and reopen the list offline. Verify the historical results notice remains visible.

On a previously installed PWA, reopen a saved study plan after the update. Check the selected goal, switch days, mark a lesson complete and verify progress after reopening offline.

On an updated, previously installed PWA, switch between seven days and four weeks offline and open the latest report. Check that the daily goal and study history are intact.

On a previously installed PWA, reopen a saved report and check the new summary, retry and detailed explanations offline.

Check the updated Settings on a previously installed PWA. Try changing the daily goal, finding a subject pack and saving a backup for the current student.

1. Verify the Academic Blue deployment on a previously installed PWA. Check the saved profile and theme, offline images, grade navigation and practice feedback after the update. When the owner supplies a sample formula sheet and companion book, compare one chapter with the school textbook and existing lesson cards before proposing any content changes.
2. When the owner is ready, run the Dari and Pashto field pilot on student Android devices. Close the app during offline practice, reopen it and confirm the same question, previous answers, and one daily count per answer. Verify the compact dock, the Bank filter disclosure, circular controls on detail pages, both exam feedback panels, the four native system-bar palettes, the native microphone prompt and earphone playback. Verify lesson recall, restoring a backup with a saved voice note, and sharing a friend match result, teacher JSON, family report and booklet with the installed share targets. Verify the first official form against the source booklet before publishing it. [HANDOFF.md](HANDOFF.md)
3. The owner will reconcile pending Grade 11 History candidates (batch 04 questions 050–100 and batch 05 questions 001–051) with the v9 pack and the textbook. Recover the two missing bank options before submitting affected rows to the factory. [Factory guide](../../content/factory/PROMPTS.md)
4. If distributing packs through a CDN, set the Actions repository variable `VITE_PACKS_BASE_URL` to the HTTPS directory that serves the manifest and shards.

**Deferred Android release** — When the owner resumes APK publication, configure `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. After CI passes on the launch commit, push the authorized `v1.0.0` tag and verify both signed APK downloads. [APK workflow](../../.github/workflows/android-apk.yml)
