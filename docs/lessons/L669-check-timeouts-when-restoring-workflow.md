# L669 — Check the timeouts when you restore a workflow file

Date: 2026-12-28 · Area: tooling · Source: verify · Status: active
Keywords: ci, timeout-minutes, frontend-ui, shard, restore, revert, workflow, runner speed, PR 1167, PR 1168

## Symptom

On the `staging` push of PR #1168 (CI run 52190757397, head 6624961c43), `frontend-ui (1)` ran 20 min 17 s. GitHub cancelled it at its `timeout-minutes: 20` limit.
Its tests still passed up to the last log line (00:11:58; cancel at 00:12:01). `ci-ok` failed.

## Cause

PR #1167 restored `.github/workflows/sop-gate.yml` from 6649d73614 to bring back the shards. The restore also brought back the old 20-minute limit. PR #1157 had 30 minutes for the single job.
Shard durations: run 52178084100 took 12.7 and 11.7 minutes. Run 52190757397 took more than 20 and 15.3 minutes.
GitHub-hosted runner speed varies (`docs/testing/ci.md`: about ±30%; here about +60%).
The DESIGN review of PR #1167 checked consistency with the old file. It did not check the limits against the new durations.

## Rule

When you restore an old workflow file, check each timeout-minutes against the job durations of the latest runs.

## Guard

None automated yet (no lint). The plan mini Design of a workflow restore lists the latest durations of each job next to its limit.
`frontend-ui` now has a 30-minute limit (branch `chore/ci-fe-ui-timeout`).

## Evidence

Commit `ci: raise the frontend-ui shard timeout to 30 minutes` on `chore/ci-fe-ui-timeout` (9bceb912f7). CI runs 52178084100 and 52190757397.
