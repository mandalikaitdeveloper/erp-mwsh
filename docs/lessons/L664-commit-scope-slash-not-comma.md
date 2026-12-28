# L664 — Join two commit scopes with a slash, not a comma

Date: 2026-12-26 · Area: process · Source: verify · Status: active
Keywords: commit, scope, comma, conventional, subject, worker

## Symptom

At `branch-finish` §1, `bun scripts/check-commit-msg.ts --range "$base"..HEAD` exited 1 on `0fe726a339`. It listed two subjects as not Conventional Commits. They were `fix(web,api): CODE branch review r4 lows` and `fix(api,web): merge errors of the Recommendation track merges`.

## Cause

Two worker fix commits touched `apps/api` and `apps/web` and named both scopes with a comma. `PATTERN` in `scripts/check-commit-msg.ts` allows only `[a-z0-9.\-_/]` in the scope. The worker specs did not run the check after each commit. The failure showed only at the end, under 15 later merges.

## Rule

Join two commit scopes with a slash; check-commit-msg rejects a comma in the scope.

## Guard

`check-commit-msg` at `branch-finish` §1 (local only; CI does not run it). No earlier guard yet. Candidate for the fold: a line in `orchestrator/references/worker-spec.md` next to L577. It runs `bun scripts/check-commit-msg.ts --range HEAD~1..HEAD` after each commit.

## Evidence

`/tmp/recommendation-revision/final/commit-msg.log`; commits `42ff484dde` and `7acbe7cdce` on `feature/recommendation-approval-v3`. The user chose to record the failure and keep the SHAs (2026-12-26). A message rewrite changes 257 SHAs that the ledger and the review records cite.
