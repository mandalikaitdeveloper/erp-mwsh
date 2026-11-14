# L161 — Ported dialog kept old confirmation wording

Date: 2026-11-13 · Area: frontend · Source: review · Status: active
Keywords: port, dialog, wording, DS-W04, confirmation, question, frontend-design, review

## Symptom

The fe CODE review r1 (purchase slice) found that the bulk approval dialog said "Konfirmasi persetujuan 2 WO kategori Lokal." DS-W04 asks a confirmation as a question.

## Cause

The dialog was ported from commit `74ee3a29`, written before the DS-W wording rules. The port renamed the labels but kept the sentence form, and no step checked the strings against `docs/DESIGN.md` → DS-W.

## Rule

When you port UI text from an old commit, check every string against the DS-W rules first.

## Guard

The dialog test asserts "Setujui 2 WO kategori Lokal?". Fold this rule into `frontend-design` (wording) at the next fold.

## Evidence

`docs/reviews/2026-11-13-wo-bulk-approve-selection-code-fe-purchase-r1.md`; `bulk-approve-dialog.test.tsx`.
