# L677 — One owner for a shared UI part

Date: 2026-12-29 · Area: frontend · Source: execution · Status: active
Keywords: shared component, footer, owner, contract keys, details reader, blocker rows, integration, track

## Symptom

At the PU2 integration, only the merge page read the ARC blocker `details` keys. The supplier change and split pages showed the
base texts. The supplier change page kept a local copy of "Batal" with "Buang perubahan?".

## Cause

The shared footer of the action pages had no owner that read the contract keys. Three page tracks built on it in parallel, and
each track decided alone how much of the shared part it changed.

## Rule

Give a shared UI part one owner track and one reader of its contract keys from the start.

## Guard

None yet. Fold candidate: `feature-plan` ownership per track (a shared UI part names its owner track and its one reader module).

## Evidence

Plan ledger `docs/plans/2026-12-29-purchase-draft-flexibility.md`, rows "decision Batal" and "launch integration FE". The
integration commits are `0584e2a846`, `80c7fdba69`, and `f23dc8bcb8`. The one reader is
`apps/web/src/features/purchase/po/draft-action/blocker-rows.ts`.
