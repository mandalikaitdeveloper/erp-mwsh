# L289 — Check out the reviewed commit before the reviewer starts

Date: 2026-11-25 · Area: tooling · Source: review · Status: active
Keywords: orca, reviewer, review-worktree, new-child, worker-start, detach, blocked, sha

## Symptom

PLAN review r1 of `docs/plans/2026-11-25-large-data-benchmark.md` returned `BLOCKED`: "HEAD is fe483b6b0, while the requested reviewed commit is a5d8e03ad". The reviewer read nothing.

## Cause

The orchestrator created the review worktree and started the reviewer in one call: `worker-start --worktree new-child --name ldb-review` with the review spec. The new child worktree started at `main`. The orchestrator ran `git checkout --detach a5d8e03ad` only after the start, and the reviewer checked `HEAD` first.

## Rule

Detach the review worktree at the reviewed commit before the `worker-start` that carries the review spec.

## Guard

none yet; a candidate is a split in `orchestrator/references/transports.md` → Orca transport, reviewer step 1: create the worktree with `orca worktree create` (or a start whose spec does no review), then step 2, then the review start. Until then, keep the `git log -1` check in every review spec: it turns the race into a `BLOCKED` reply instead of a review of the wrong commit.

## Evidence

Orca run `run_771c7115328e`, dispatch `ctx_b16d3c50d1b8` (`BLOCKED`), rerun as follow-up `ctx_c2003fb861b0` at `a5d8e03ad` (`REVISE`). Review record `docs/reviews/2026-11-25-large-data-benchmark-plan-r1.md`.
