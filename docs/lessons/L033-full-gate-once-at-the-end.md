# L033 — Run the full gate once at the end

Date: 2026-10-23 · Area: process · Source: user · Status: active
Keywords: gate, frontend-verify, backend-verify, test:ui, bounded, slow

## Symptom

The agent ran the full web gate four times on one branch. The last run added all 1165 UI tests and passed the 10-minute tool timeout. The user asked why the web gate always ran ("kenapa kok selalu melakukan gate:web").

## Cause

The agent re-ran the broad gate after each batch of fixes to feel safe. `docs/conventions/testing-policy.md` (bounded verification) asks for affected tests while working. It asks for one full gate at the end. More review rounds were still coming, so each full run was thrown away.

## Rule

While fixing, run affected tests and tsc only; run the full gate once, after the last review round.

## Guard

Existing: `docs/conventions/testing-policy.md` bounded verification and the "Bounded verification" sections of `backend-verify` and `frontend-verify`. Follow-up (docs branch): `feature-execute` §4 states no full gate between review rounds.

## Evidence

Stopped background task `b1g99nnyp` (2026-10-23, 22:08 WIB); final single runs recorded in `docs/plans/2026-10-23-po-negotiated-rate.md` ledger at `7d2b40e7`.
