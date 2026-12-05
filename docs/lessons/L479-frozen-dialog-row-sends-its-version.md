# L479 — A dialog showed a frozen HOLD balance and sent the newest lot version

Date: 2026-12-05 · Area: frontend · Source: security · Status: active
Keywords: dialog, snapshot, expected_lot_version, stale balance, HOLD, optimistic lock, plan note, N7, T24, confirmed plans

## Symptom

The `fe` security review of the QC sampling standard found it (finding 4, medium). The dialog "Keputusan Kualitas" kept the HOLD balance of its open, but "Simpan" sent the lot `version` of the latest reload. A partial decision by another user changed the balance and not the plan key, so no warning showed.

## Cause

Note N7 of the plan froze the lots, the plan lines, and the sent keys of the dialog. It did not name the sent versions or the shown balance. The code before T24 followed each reload with both the balance and the version, so the pair agreed. The worker kept the version on the reload and froze the balance.

## Rule

When a plan freezes the rows a dialog shows, send each row's frozen version; review each changed row.

## Guard

Case T24.24 of the plan, built by a fix dispatch: a changed lot needs the review, and the request sends the version of the shown lot. No skill line yet. Follow-up at the fold: one line in `feature-plan` → Task rules.

## Evidence

`docs/reviews/2026-12-04-qc-sampling-standard-fe-security.md` (finding 4); T24 commit `d0bfc30fe` (`incoming-decision-dialog.tsx`, the `versions` map of `submit`); the main ledger row `plan-change T24.24` of `docs/plans/2026-12-04-qc-sampling-standard.md`.
