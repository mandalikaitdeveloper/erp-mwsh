# L030 — Never drop a feature silently

Date: 2026-10-23 · Area: frontend · Source: user · Status: active
Keywords: regression, trade-off, drag, reorder, feature loss, side effect

## Symptom

The Recommendation table got a "Work Order" group header. The shared DataTable allows header drag reorder only with one header row, so drag reorder stopped on that table. The author wrote the loss in an option description and the ledger, then shipped it. The user asked why the feature was turned off.

## Cause

The author treated an existing limit of a shared component as a fixed cost. It did not ask whether the user accepts losing the feature, and it did not try to lift the limit first.

## Rule

When a change removes or disables working behavior, ask the user first or keep the behavior.

## Guard

none yet. The UIT row and the PR "Risks" list must name any behavior the change removes.

## Evidence

`docs/plans/2026-10-23-recommendation-approval.md` ledger rows "change" (954cf8bf, then the drag fix); user message 2026-10-23 14:42 WIB.
