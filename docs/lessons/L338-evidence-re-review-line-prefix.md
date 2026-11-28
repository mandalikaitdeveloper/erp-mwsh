# L338 — Evidence Re-review line prefix

Date: 2026-11-28 · Area: security · Source: verify · Status: active
Keywords: check:security, evidence, Re-review, regex, EVIDENCE, security-quality

## Symptom

`bun run check:security` failed with "EVIDENCE Evidence is missing Re-review:" although the fe evidence file had a re-review paragraph.

## Cause

The paragraph began with "Re-review after F-1 and F-2 (HEAD …):". The script matches `/^Re-review\s*:/m` (`scripts/check-security-quality.ts:262`), so only a line that starts with `Re-review:` counts.

## Rule

Start the evidence line with Re-review:; check:security matches only that line start.

## Guard

`check:security` itself; the worker spec template asks for the exact line start.

## Evidence

Plan ledger row `O7 baseline r2`; fix commit a8103a94a.
