# L352 — Do not make a sandboxed reviewer verify the SHA with git

Date: 2026-11-30 · Area: process · Source: verify · Status: active
Keywords: codex, read-only, sandbox, git rev-parse, BLOCKED, xcrun, review spec, stderr

## Symptom

The QA final review r1 (codex `exec -s read-only`) answered `Verdict: BLOCKED` although `git rev-parse --short HEAD` printed the right SHA.

## Cause

The macOS sandbox made git print xcrun cache errors on stderr around the hash; the model read the check as failed.

## Rule

In a read-only codex review spec, the orchestrator checks HEAD; the reviewer runs no git.

## Guard

Review specs of this run tell the reviewer not to run git; the orchestrator checks the review worktree HEAD before each launch.

## Evidence

`docs/reviews/2026-11-30-issuance-mode-qa-final-r1.md` (attempt note); retry `qa-final2.spec.md`.
