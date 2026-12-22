# L629 — ConfirmDialog closes by Escape or X while onConfirm runs

Date: 2026-12-21 · Area: frontend · Source: review · Status: active
Keywords: ConfirmDialog, onOpenChange, Escape, close, pending, Memproses, busy, onConfirm

## Symptom

The CODE reviewer found F2 (medium). Escape or the close button closed the 110% question before the server answered.

## Cause

`ConfirmDialog` disables only its footer buttons while `onConfirm` runs. Radix still sends `onOpenChange(false)` for Escape, the X button, and an outside click.

## Rule

Ignore onOpenChange(false) of a ConfirmDialog while its onConfirm runs; the footer lock misses Escape and X.

## Guard

UI test "the question cannot be closed with Escape or the close button" in `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx`. None yet in a skill or the primitive; follow-up: block the close inside `ConfirmDialog` itself.

## Evidence

Review `docs/reviews/2026-12-21-qc-receive-quantity-difference-code-fe-r1.md` finding FE1-02; fix in `receive-confirm-dialog.tsx` (the `sending` ref).
