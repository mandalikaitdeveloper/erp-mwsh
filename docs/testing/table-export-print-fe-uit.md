# Table export/print acceptance evidence

Scope: sidebar dan 12 dataset existing export/print.

Automated: sidebar role visibility, full filtered scope, selected cross-page/reset/clear, typed POST, canonical CSV BOM/CRLF, authorization and stale selection, print escaping and popup helpers covered by scoped tests. See verification ledger for exact runs.

Browser lifecycle: use an existing authenticated local account, inspect sidebar and each retained list, select across pages, compare ALL and SELECTED CSV/print, then inspect responsive layout and print page breaks. No production fixture writes.

Observed browser verification: BLOCKED — Computer Use permissions are not granted. Native Excel/Numbers opening was not observed; CSV parser checks are automated evidence only. No browser E2E claim.
