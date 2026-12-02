# L403 — Short reading list for Orca reviewers

Date: 2026-12-02 · Area: review · Source: review · Status: active
Keywords: codex, orca, reviewer, context, BLOCKED, verdict, slice, reading-list

## Symptom

In the be CODE review r1, slice S3 answered `BLOCKED` ("could not complete the requested full review within the available execution context"), S4 answered `BLOCKED` with no reason, and S2 returned the template line `Verdict: APPROVED | REVISE | BLOCKED`. Each slice had only five files.

## Cause

The spec told the reviewer to read AGENTS.md, the whole plan, the ADR, the rule catalog, and four skill files before the five files. The reading list, not the slice size, filled the context.

## Rule

Give an Orca CODE reviewer only ADR sections and rule rows by grep; whole skill files exhaust its context.

## Guard

The retry specs (`/tmp/csv-compat/code-be-*-light-spec.md` pattern) name ADR sections by `sed -n` range and rule rows by grep, and demand a one-word verdict line. All three retries returned a verdict. No line in `references/review-lessons.md` yet.

## Evidence

`docs/reviews/2026-12-02-csv-compat-code-be-r1.md` (slice runs and retries).
