# L333 — Run Orca CODE review slices in parallel

Date: 2026-11-27 · Area: review · Source: execution · Status: active
Keywords: review, slice, parallel, orca, codex, worktree, detached, CODE review, waiter

## Symptom

The fe track diff of the item issuance plan had 68 files, and the be diff 38 files. Five Codex slices per track ran at the same time as Orca workers. Each slice held at most 17 files. All five fe slices answered in one wait, against five rounds in sequence. The user asked to keep this practice on 2026-11-27: "review bisa pararel jadikan lessons-learned".

## Cause

The review rules split a large diff into slices (L002, `.agents/prompt-review.md` rule 8) but did not say to start the slices together. Read-only reviewers can share one detached review worktree, so nothing stops parallel starts. One review worktree holds one SHA. The fe slices still read `../item-issuance-review` at the fe SHA. So the be slices needed a second worktree, `../item-issuance-review-be`.

## Rule

Start each review slice as its own Orca worker in parallel, one detached review worktree per reviewed SHA.

## Guard

`.agents/skills/orchestrator/references/review-loop.md` → Procedure step 2 (L333); `.agents/skills/orchestrator/references/transports.md` §3 → reviewer start (L333). The waiter counts `worker_done` messages until it has one per slice (L334).

## Evidence

`docs/reviews/2026-11-27-item-issuance-code-fe-r1.md` (run `run_02787c85bb47`, five slices, one wait); be run `run_86d8db2d4400` in its own review worktree; plan ledger rows `review-CODE fe r1` in `docs/plans/2026-11-27-item-issuance.md`.
