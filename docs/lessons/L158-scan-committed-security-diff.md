# L158 — Scan the committed security diff

Date: 2026-11-13 · Area: security · Source: review · Status: active
Keywords: check:security, commit, origin/main, diff, evidence

## Symptom

The frontend security scan ran before the source changes were committed. It reported zero
changed files, so it did not inspect the production diff.

## Cause

The scan script compares Git refs and does not include uncommitted changes.

## Rule

Commit the source and evidence, scan the branch range, then commit the recorded result.

## Guard

`backend-verify`, `frontend-verify`, and `branch-finish` scan the merge base of `origin/main`
and `HEAD`. `bug-fix` and the security-review skills record the result, commit the evidence
update, and rerun the scan. Stop when the rerun prints the same PASS line. If it fails or
differs, fix, commit, and repeat. See L147 for the stale-main scope issue.

## Evidence

CODE review r1 F1 and DESIGN review F1–F5 in `docs/reviews/` for rm-supplier-row-error.
