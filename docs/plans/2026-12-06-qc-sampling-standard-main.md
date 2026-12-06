# Plan: QC sampling standard on main (urgent change)

Date: 2026-12-06 · Branch: `hotfix/qc-sampling-standard` (from `main` `0563bfa17`) · Tier: Full (as its job type)
Job: hotfix (urgent feature) · Modules: `qc`

Urgent: QC needs the sampling standard and the sampling plan per lot in production before the next staging release (user, 2026-12-06)

## Brief

- Goal: ship the QC sampling standard of PR #753 to `main` before the next `staging` release.
- Source: `feature/qc-aql-engine` at `0981c53f3`, synced with `origin/staging` `4703c3476`.
  The feature diff is `git diff 4703c3476 0981c53f3`. Design and plan: the docs of #753
  (`docs/modules/qc/sampling-standard/`, `docs/plans/2026-12-04-qc-sampling-standard.md`).
- The feature code is reviewed on #753 (CODE r1/r2 per track, plan change r1/r2). This plan
  adds only the port to `main`; its review covers the port delta.
- Feasibility probe (2026-12-06, scratch worktree `/tmp/review-qc-sampling/main-port`): six text
  conflicts; five small staging dependencies; the Incoming redesign `a0ae07792` comes along
  (user: allowed). Typecheck, gates, parity, and `test:logic` passed without a database.
- Non-goals: no other staging work on `main`. No change to the feature behavior.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| H1 | port | ARC | all | the feature diff `4703c3476..0981c53f3`; staging dependencies `packages/shared/src/lib/paginated.ts`, `apps/web/src/hooks/use-panel-guard.ts`, `apps/web/src/hooks/use-command-outcome.ts` (the `target` argument), `apps/web/src/components/ui/mutation-outcome-notice.tsx` (optional action), `apps/web/src/features/qc/handover/components/handover-editor.tsx` (`sourceIncoming`), the `itemsByUrl` helper of `sidebar.permissions.test.ts`; the Incoming detail files of `a0ae07792` | `backend-database`, `frontend-dev-flow` | A08, D13 | Conflicts resolved as the probe did: `enums.ts` keeps only the four QC sampling enums; Postman grafted by script on the `main` collection; the four Incoming files from the source. No staging-only enum, table, or module comes in. `bun scripts/check-parity.ts --strict`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | – |
| H2 | docs | ARC | lessons | the 46 feature lessons L454–L499 with their staging ids, `docs/lessons/README.md` (rows after L402 and the note "Ids L403–L453 are unused on main") | `lessons-learned` | – | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exits 0; `bun run check:workflow` exits 0. Plan change 2026-12-06: no renumber to L403–L448. The ported files cite staging ids (L389, L444, L470 …); a renumber would make those citations name other lessons, and the back-merge would add each lesson twice | H1 |
| H3 | qa | BE, FE | verify | – | `backend-verify`, `frontend-verify` | – | On a `_test` database of this worktree and a free Redis index: `bun run --cwd apps/api test` (parallel), `bun run --cwd apps/api test:migration`, `bun run --cwd apps/web test:ui`, `bun run --cwd apps/web build`, `check:security` against `origin/main`. The migration `20261206125745_qc_sampling_standard` applies after the last `main` migration | H2 |
| H4 | review | QA | review-CODE | `docs/reviews/2026-12-06-qc-sampling-standard-main-port-r<n>.md` | `.agents/prompt-review.md` | – | `codex:gpt-6-luna` (effort medium), `codex exec -s read-only </dev/null` (L499 on staging), on the port delta: the conflict resolutions and the staging dependencies, slices of at most two files. Loop to `APPROVED`, cap 2 (hotfix) | H3 |
| H5 | finish | QA | PR | – | `branch-finish` | – | Push `hotfix/qc-sampling-standard`; PR into `main` with the Urgent line, the label `golden-fixture-approved`, and the link to #753. After the merge: the back-merge PR from `main` into `staging` the same day, and a rehearsal of the next staging release on a database clone (the staging migrations older than `20261206125745` run after it) | H4 |

## Rollout note

The migration adds five tables and changes no existing table. Production gets no seed of
version 1: Kepala QC creates and publishes version 1 in "Standar Sampling", or the operator runs
the development seed with `SEED_QC_SAMPLING_STANDARD=1` on a database where that is wanted.

## Execution Context

- Plan approved: Mikael, 2026-12-06 (Plan stop: "Setuju, jalankan semua")
- Execution mode: 1 (full execution)
- Transport: inline (claude:opus, session of Mikael)
- Code reviewer: codex:gpt-6-luna (effort medium); review cap 2
- Finish: push + PR into `main` (draft until QA final of #753 passes)
- Team mode: team. Positions: SA=Kujangga (design of #753); ARC, BE, FE, QA=Mikael
- QA final review: the QA report of #753 (T30–T33) covers the feature; H3 and H4 cover the port

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
