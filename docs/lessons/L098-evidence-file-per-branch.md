# L098 — Two branches that append to one evidence file conflict

Date: 2026-11-10 · Area: process · Source: execution · Status: active
Keywords: security evidence, docs/reviews, merge conflict, follow-up, branch, append, PR

## Symptom

PR #234 could not merge after PR #236 merged. The only conflict was
`docs/reviews/2026-11-10-forecast-fg-safety-stock-fe-security.md`. The author had told the user that
the two PRs touched different files.

## Cause

Both branches started from the same `main` and each added one "Follow-up" paragraph before the same
heading of the same evidence file. The author checked the code paths for overlap and did not check
the review records.

## Rule

Give each branch its own security evidence file; never append a follow-up to the file of a merged branch.

## Guard

`bun run check:security` accepts any `docs/reviews/*-security.md` that names the skill and the changed
scope, so a new file per branch passes. `bugfix/forecast-fg-safety-review-fixes` used
`2026-11-10-forecast-fg-safety-review-fixes-{be,fe}-security.md`. Before a "no conflict" claim for two
open PRs, run `git merge-tree --write-tree <a> <b>` on the two heads.

## Evidence

PR #234: merge of `origin/main` (`cdcc8a20`) into `bugfix/forecast-horizon-stale-settings` conflicted in
that one file; resolved in `632b5bb4` by keeping both paragraphs.
