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

## Bank browsing by grade and subject

- [x] The Bank opens with grade tiles, then shows subject tiles with live installed question counts for the selected grade and downloads available from the tiles.
- [x] Grade and subject scope applies to the question list, filters, and practice. All-question browsing, subject and topic links, and form practice remain available.
- [x] Chromium verified the flow at 320 px and 1280 px in Dari and Pashto with light and dark themes. Installing the real History pack from the tile showed 82 Grade 11 questions and 86 Grade 10 questions. Grade 11 History browsing and practice also passed after an offline reload at 320 px.

## Practice results and follow-up

- [x] Bank practice now shows a bilingual end-of-session report with counts, accuracy among submitted answers, duration, lesson and topic results, and answer explanations. Ending early keeps unanswered questions out of the accuracy denominator.
- [x] Recommendations prioritize incorrect answers by lesson, allow unfinished and flagged-question practice, and offer up to five questions from the same grade and topic that have not appeared in the current series. The retest compares the same answered questions from the prior round. Reports and comparisons are kept in the current Bank session.
- [x] Chromium verified the actual Grade 11 History pack at 320 px and 1280 px in Dari and Pashto with both themes. The 320 px Dari run completed the report, explanations, exact retest and fresh-question practice after reloading offline.

## Practice recall after two days

- [x] A learner can schedule three verified questions from the same lesson or topic from the practice result. Dexie v6 keeps the 48-hour deadline, the questions selected outside that practice series, and submitted answers. Home displays the upcoming date, opens the recall when due, and offers resume until completion.
- [x] Progress backup v3 includes pending recalls and accepts v1 and v2 backups. Reset clears recalls in the same transaction as the other progress tables.
- [x] Chromium verified the real Grade 11 History pack at 320 px and 1280 px in Dari and Pashto across light and dark themes. Advancing the clock unlocked exactly three questions after the deadline, an interrupted recall resumed at question two after reload, and the final report showed two of three correct. The 320 px Dari run also passed offline.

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
| `BANK_VERSION` | 9 |
| Question bank | 116 total, 115 verified |
| Curriculum | 155 nodes |
| Distinct bank topics | 44, down from 75 before remapping |
| Ingest Gates #3 and #4 | Curriculum validation and normalized/near-duplicate stem checks active |
| Dexie and external pack manifest | Schema v6, one downloadable History shard v9 (312 verified questions, 454,969 bytes), shard and manifest excluded from precache |
| Wayfinder Ticket 004 | Closed |
| `npm run test` | 391 passed across 18 files, 0 failures |
| `npm run build` | Production PWA passed, 0 errors, 0 chunk-size warnings. Workbox lists 26 precache entries covering 23 unique assets and excludes `packs/**`. Production assets exclude DevFactory. |
| `npm run cap:sync` | Android web build and sync passed, 0 errors, 0 chunk-size warnings. The History pack is bundled. DevFactory and Workbox are absent. Capacitor core/CLI/Android 7.6.11, App 7.1.2, Haptics 7.0.5 and Status Bar 7.0.6. |
| Android APK workflow | YAML and Bash validation passed. The synchronized Android assets passed the CI gate for packaged shards, relative URLs, and DevFactory and Service Worker exclusion. The GitHub runner handles Gradle compilation because the local workspace lacks the Android SDK and a Gradle distribution. |
| Forms verification | 5 page integration tests and 1 database regression for the 160-question cap and active-exam preservation. Workbox precaches the Forms chunk and excludes pack payloads. Production assets omit DevFactory and the temporary fixture pack. |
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

**Next Recommended Action**

1. Verify and publish a real past Kankor form with its booklet metadata through both factory passes.
2. Expand the textbook-grounded topic banks through both factory passes so more grade and subject tiles have enough verified questions for both initial practice and a three-question recall. The next APK includes the current History pack from `public/packs/`.
