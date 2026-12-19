# L573 — Push the verified SHA, not HEAD

Date: 2026-12-19 · Area: process · Source: user · Status: active
Keywords: push, HEAD, sha, session, worktree, concurrent, draft, ci

## Symptom

The agent verified `ae4733de0` and ran `git push <url> HEAD:feature/qc-receiving-final-decision`. The push sent `4890fa714`, a review-record commit of another session. The agent also reported the "skipping" CI jobs of the draft PR as an open question. The user said: "sesuaikan fren biar ga terjadi begini lagi".

## Cause

Two agent sessions worked in one worktree on one branch. The agent assumed that HEAD at push time was the commit it had verified. The other session committed between the verify and the push. The agent also did not read the `isDraft` field; `sop-gate.yml` skips every job of a draft PR by design.

## Rule

Push the verified commit by SHA (git push origin <sha>:<branch>); HEAD can move under another session.

## Guard

`branch-finish` §5 now pushes the verified SHA and reads `isDraft` before it reports the checks (L573). No script check yet.

## Evidence

Push output `cdf169bb8..4890fa714`; `git log` showed `4890fa714 docs(reviews): record CODE review be r2, be r3, and fe r2` above `ae4733de0`. `gh pr view 995 --json isDraft` printed `true`.
