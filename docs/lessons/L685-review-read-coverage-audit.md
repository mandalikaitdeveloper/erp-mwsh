# L685 — Audit reviewer read coverage

Date: 2026-12-29 · Area: review · Source: review · Status: active
Keywords: reviewer, luna, coverage, read ranges, saved diff, line 620, read-audit, APPROVED

## Symptom

Five codex luna reviews (c1-s1, c1-s2, c2-s2, c3-s1, c3-s2) stopped reading the saved diff near line 620.
Each report still claimed a full read and ended with APPROVED.

## Cause

The reviewer prompt asked for a full read but did not state the diff size. No check compared the log with the claim.
A reviewer that hits its context limit (L444) stops quietly and still writes a verdict.

## Rule

State the exact diff line count, require read ranges up to N else void, and audit each log before APPROVED.

## Guard

The review spec states the line count N and asks for a Coverage list of the read ranges. The orchestrator runs
`bin/read-audit.py` on each reviewer log and voids a review whose ranges stop before N. Skill row (follow-up): add
this step to `.agents/prompt-review.md`.

## Evidence

Reviews c1-s1, c1-s2, c2-s2, c3-s1, c3-s2 of the PU3 build (2026-12-29); related: L444.
