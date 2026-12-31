# L702 — A per-row value in the identifier cell looks like an alarm

Date: 2026-12-31 · Area: frontend · Source: user · Status: active
Keywords: column, identifier, object status, fiori, list report, deadline, semantic color, icon, row state

## Symptom

PR #1243 put the PO process deadline under the identifier in the column "Nomor / Draf". It used bold red text, an icon, and the label on every row. On a list of overdue drafts each row wrapped to three lines, and the user rejected it.

## Cause

The plan placed the value next to the existing row state to avoid a new column. Nobody checked the SAP Fiori rules for an object identifier and an object status. The live QA checked the text and colors, not the density of a full list.

## Rule

Put a new per-row value in its own column with a text-only object status; keep the identifier cell clean.

## Guard

`apps/web/src/test/purchase/po/components/po-process-deadline.test.tsx`: the identifier cell has no deadline text, and the status has no icon and no bold. The design decision "Process deadline" in `docs/modules/purchase/draft-po-management/ui.md` names the pattern.

## Evidence

User correction 2026-12-31 with a screenshot. Fixed in `aa8ffa911d` (plan `docs/plans/2026-12-31-po-deadline-column.md`).
