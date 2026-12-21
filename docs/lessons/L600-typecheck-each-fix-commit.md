# L600 — Each commit of a multi-commit fix dispatch passes the app typecheck

Date: 2026-12-22 · Area: process · Source: incident · Status: active
Keywords: worker, fix dispatch, commit, typecheck, sed, shell edit, orca, review loop

## Symptom

The fe fix dispatch after `docs/reviews/2026-12-21-qc-special-test-code-fe-r1.md` split its fixes into 8 commits. Commit
`6e3e534b6` failed `bun run --cwd apps/web typecheck` (a tuple type in a test) until `1f6680a4c`. The worker ran the typecheck
only with the track checks at the end of the unit. The same launch, T23, and T16 also edited files with `sed -i`, heredoc
appends, or a Python rewrite, although the spec said "Use Edit, not `sed -i`".

## Cause

The worker spec asks for the track checks "before the last commit of the unit". A unit with several commits leaves the earlier
commits unchecked. The edit-tool rule is a spec line with no check, and a long launch drifts from it.

## Rule

In a dispatch with more than one commit, run the app typecheck before each commit and report its exit code per commit.

## Guard

The orchestrator spec generator for this plan adds the per-commit typecheck line. Before accepting a report, the orchestrator
reads the "Commands" section for a typecheck per commit and for `sed -i`. No script check.

## Evidence

The fix report of CODE fe r1 (ledger row `fix FE | CODE fe r1`); the T23 and T16 reports (ledger rows `build FE | T23`,
`build BE | T16`).
