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

## Drift that affects new work

| Where | Drift | Standard |
|---|---|---|
| `features/purchase/po/components/po-print.ts`, `features/purchase/po/candidates/candidates-print.ts`, `features/forecast/components/forecast-print.ts` | Own `escapeHtml`, own CSS, literal slate colors outside the DS-P01 exception list | New document prints use `renderDocumentPrintHtml`. Move a builder when you touch it for a feature change (`references/frontend.md` → Print layout rules) |
| `components/ui/print-report.tsx` (`PrintReport`) | No feature imports it | Do not use it for new work. Popup HTML is the standard |
| `features/*/components/print-*-list.ts`, `printFGList`, `printRMList`, `print*IssuanceList` | Legacy GET `/export-rows` or client-row print paths | New prints use `POST /report/print` |
| `features/suppliers/use.supplier.ts` | Imports its renderer from `components/print-supplier-list` | Legacy. A new renderer that a hook imports sits at the feature root (FA04) |
| `printTableReport` vs `printHandover` | Table report opens the popup before the request; handover loads data first, then opens on click | Both are valid: open in the click handler, never after an `await` |

Common drift rule: `../../import-pipeline/references/cross-track-common.md` → Drift.
