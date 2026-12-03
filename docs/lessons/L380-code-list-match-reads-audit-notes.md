# L380 — A code list match skipped the audit's own notes

Date: 2026-12-02 · Area: process · Source: review · Status: active
Keywords: N8, resend, code-list, audit, match, orchestrator, ADR-0015, uncertain

## Symptom

The orchestrator recorded the ledger row "match N8": the hook code lists equal the codes raised only after the replay lookup.
CODE branch r1 finding WB1-1 (medium) refuted it: six amend codes were missing from the hook and from `flow.md`.
A resend that got one of them stayed uncertain instead of unlocking the sheet.

## Cause

The T8 audit row listed the main codes, and a separate "Note for N7" named six more codes after the lookup.
The match compared the hook with the main list only. The design list in `flow.md` had the same gap.

## Rule

Match a code list against every code the audit names, its notes included, not only its main list.

## Guard

none yet. The N8 step of an orchestrator plan note is a fold candidate: compare against every code that the audit row names.
The whole-branch review caught it before the QA report.

## Evidence

`docs/reviews/2026-12-02-po-number-format-code-branch-r1.md` (WB1-1); the T8 report `msg_76dec29d32be` (section 8, "Note for N7").
