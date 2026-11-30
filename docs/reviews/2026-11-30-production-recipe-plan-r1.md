# PLAN review r1 — production recipe (item slice S3a-1)

- Reviewed commit: 2a2ed267f
- Reviewer: codex:gpt-6-luna, effort high, Orca worker, detached review worktree, `git status` clean before and after each slice
- Author: claude:sonnet (Orca worker), position ARC (Mikael)
- Slices: A = plan T1-T17, Ownership, Execution Context, GitHub, Ledger, notes vs api/data/flow; B = plan T18-T36, Coverage map, Open for the start bundle vs ui.md and README
- Round verdict: REVISE (A REVISE, B REVISE); after dispositions: 1 accepted medium, 2 rejected high

## Slice A — REVISE

Summary: two material mismatches: team mode and readiness status do not follow the gate, and the worker implementation uses one shared worktree while O5 requires a worktree per track. The plan maps S11, D12-D14, D09, endpoint security, activity log, and N+1 tests broadly.

- id: A-F1
  severity: high
  rule: feature-plan Full plan rules; flow §5 and Executor rule
  path: docs/plans/2026-11-30-production-recipe.md:181-193
  evidence: Execution Context marks Execution mode, run shape, QA reviewer, and SHAs PENDING, but sets `be = claude:haiku; fe = claude:haiku` (line 192). The checklist forbids a needed executor or position staying PENDING, and the Plan stop must ask the executor and the mode.
  fix: Keep executor and run shape PENDING until the Plan stop and the start bundle choose them.
  Disposition: REJECTED. Evidence: `.agents/skills/feature-plan/SKILL.md` checklist line "`Execution Context` exists. Roster answers are copied; undecided fields and `Execution mode` are `PENDING`." The be and fe executors are explicit roster answers of the user (orchestrator O0 roster question 2/2, 2026-11-30: "Executor track be" → claude:haiku, "Executor track fe" → claude:haiku), recorded in the session handoff before the plan existed (flow §5 Executor rule: copy each track executor only as the user chose it). Execution mode, run shapes, the QA final reviewer, and the SHAs stay PENDING by design and are asked in the start bundle. No change.

- id: A-F2
  severity: high
  rule: orchestrator O5; flow §6.3; worker-spec ownership
  path: docs/plans/2026-11-30-production-recipe.md:40, 206-216
  evidence: T7 assigns backend wiring and helper files to `feature/item-recipe-be`, while Ownership gives the contract track `feature/item-recipe`; T7 cannot be implemented in the contract worktree.
  fix: Assign T7 to the BE worktree, or schedule a contract worktree hand-off before the BE launch.
  Disposition: REJECTED. Evidence: plan line 40 puts T7 on track `be`; the Ownership row `be` (worktree `feature/item-recipe-be`) lists the backend wiring of flow §6.3 (`app.routes.ts`, `worker.ts`, `config/queue.ts`, `lib/`, `test/setup.ts`), and the note under the table repeats that these files belong to `be`. The contract track writes none of T7's files. The plan already gives one worktree per track (contract in the feature worktree, be and fe in their own from the fork SHA), as O5 requires. No change.

## Slice B — REVISE

Summary: Slice B covers the screen and business rows; track ownership is distinct. T21's uncertain-outcome verification conflicts with the non-replayable save contract and needs a safe recovery behavior.

- id: B-F1
  severity: medium
  rule: DS-M07 / FS12
  path: docs/plans/2026-11-30-production-recipe.md:54
  evidence: T21 verifies an uncertain-outcome state (DS-M07), but the save carries no idempotency key and L355 says a version-bumping write has no same-version replay (N14). A lost answer followed by "Kirim Ulang" answers 409 STALE_VERSION when the first save committed, so it cannot prove the outcome. ui.md AC64-AC66 rows call for loop, stale, and uncertain states.
  fix: Define how the UI resolves an uncertain save without replaying it (for example refetch and compare version/content); test it; remove retry language that implies safe replay.
  Disposition: ACCEPTED. Evidence: docs/modules/production/recipe/ui.md:64 says "The save writes the whole line list, so a resend gives the same result", which is false under BR33 (the version increments on every save). The same contradiction as DESIGN r1 A-F1, missed in ui.md. Fix: follow the item precedent (docs/modules/item/ui.md:89: an edit resend that answers STALE_VERSION shows the stale message and "Muat Ulang"; the client never claims a save it cannot prove); update ui.md:64, the T21 Verification, and the AC that covers the uncertain outcome.

## Candidate lessons

- L355 covers the cause (version bump vs replay). The miss in ui.md shows a grep for the claim must cover every module doc, not only the README (L178 already says so). No new lesson.
