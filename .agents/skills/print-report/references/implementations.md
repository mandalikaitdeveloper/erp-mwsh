# Print and Report — Implementations and Drift

Checked against the code on 2026-10-19.

## Canonical

| Side | Path | Why |
|---|---|---|
| BE table report | `apps/api/src/modules/application/suppliers/supplier.{route,controller,service}.ts` (`reportRows`) | Smallest dataset that uses the whole contract: read-only `RepeatableRead`, count + cap, membership, ordered SQL, activity log |
| BE document data | `apps/api/src/modules/application/qc/handover/handover.route.ts` (`/:slug/print-data`) | Dedicated print permission and a server-built DTO |
| FE table report | `apps/web/src/features/suppliers/{supplier.service.ts,use.supplier.ts,components/print-supplier-list.ts,components/index.tsx}` | Uses the shared helpers with no local copy |
| FE document print | `apps/web/src/features/qc/handover/components/handover-print.ts` | Uses `renderDocumentPrintHtml`; no local CSS or escape function |

Other users of the table report contract: master FG/RM, fragrance suppliers, FG/RM issuance and
rekap, forecast FG/Others/RM, recipe table (`docs/modules/table-reports.md`).

## Drift

| Where | Drift | Standard |
|---|---|---|
| `features/purchase/po/components/po-print.ts`, `features/purchase/po/candidates/candidates-print.ts`, `features/forecast/components/forecast-print.ts` | Own `escapeHtml` and own CSS. `po-print.ts` predates `renderDocumentPrintHtml` | New document prints use `renderDocumentPrintHtml`. Move a builder when you touch it for a feature change |
| Same files | Literal slate colors outside the DS-P01 exception list. The palette gate does not see CSS strings | Review only. Keep print CSS inside `print-report.ts` |
| `components/ui/print-report.tsx` (`PrintReport`) | No feature imports it; only its test does | Do not use it for new work. Popup HTML is the standard |
| `features/*/components/print-*-list.ts`, `printFGList`, `printRMList`, `print*IssuanceList` | Legacy GET `/export-rows` or client-row print paths beside the new `POST /report/print` | New prints use `POST /report/print` |
| `components/ui/table/report-actions.tsx` | Inline prop type, not a named `Props` type | FT06 for new components |
| `features/suppliers/components/index.tsx` and other list pages | `preparedBy` is built inline per page | Review only. No shared helper exists yet |
| `printTableReport` vs `printHandover` | Table report opens the popup before the request; handover loads data first (query) and opens on click | Both are valid: open in the click handler, never after an `await` |

## Facts not verified

- The forecast and RM planning prints (`forecast-print.ts`, `planning-report.ts`) have special
  layouts (KPI rows, pages per material). This skill did not check them line by line.
- No browser run checked page breaks. `docs/testing/table-export-print-fe-uit.md` records the
  browser check as blocked.
