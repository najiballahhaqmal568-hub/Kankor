# Kankor Prep

## Startup protocol

1. On every new task, read `docs/internal/STATE.md` first, then `docs/internal/HANDOFF.md` and the latest ADRs in `docs/internal/DECISIONS.md`.
2. Verify the state board against the files and commit history of the current branch before writing code. Use the repository evidence to identify stale status, missing prerequisites, and out-of-order merges.

## Non-negotiable invariants

- Keep Kankor an offline-first Dari RTL PWA. Use `fa-AF`, `dir="rtl"`, CSS logical properties, pure CSS with `src/styles/tokens.css`, and the local Vazirmatn font. Keep external CDNs and UI frameworks out of the app.
- Use authentic Dari terminology from the Afghan Ministry of Education (معارف افغانستان). Keep `علوم دینی` as the canonical subject ID.
- Preserve both explanations in `QuestionView`. Show the explanation for the correct answer and separately highlight the explanation for the learner's selected wrong answer.
- Use `faNum`, `faPercent`, `faDuration`, and `faDate` for display formatting.
- Keep `rahnamoon-1405-r1-q21` set to `verified: false` unless the owner explicitly instructs otherwise.

## End-of-task protocol

Before finishing every task:

1. Run `npm run test` and `npm run build`. Verify zero test failures and zero build errors.
2. Update the checkboxes, exact test and build counts, and the **Next Recommended Action** in `docs/internal/STATE.md` from the observed repository and verification results. Record any check that could not run and its blocker.
3. If an authorized direct push is unavailable in the sandbox, finish with one short reminder to click **Create PR**. The GitHub workflow can merge eligible owner-authored PRs after its checks pass.
