# L434 — Resolve the PR base after a fetch

Date: 2026-12-04 · Area: tooling · Source: review · Status: active
Keywords: base-branch, refspec, merge-base, origin/staging, fetch, --require, stale

## Symptom

The back-merge review found a silent fallback to `origin/main` in `verify-greps.ts` and `backend-verify.ts`. A fetch could also leave a stale `origin/staging`. A local branch named `origin/staging` could win over the remote ref.

## Cause

The scripts trusted a short ref name and a plain `git fetch origin staging`. Git resolves `origin/staging` through `refs/heads` before `refs/remotes`. A fetch config that tracks only `main` does not update `origin/staging`.

## Rule

Fetch the PR base with an explicit refspec, then use refs/remotes/origin/<base>, never a short name.

## Guard

`bun scripts/base-branch.ts --fetch --require` (flow §2.0.1 item 5). Tests: `scripts/__tests__/base-branch.test.ts` ("--require refuses a local branch named origin/staging"), `verify-greps.test.ts`, and the refspec test in `backend-verify.test.ts`.

## Evidence

`docs/reviews/2026-12-04-backmerge-main-730-design-p1-r7.md`, `…-q1-r8.md`; fix commits e633a725a and b2db98a90.
