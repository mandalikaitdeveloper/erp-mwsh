# Purchase simplify — flow and code structure

The PO lifecycle and approval flow do not change. Source of the lifecycle:
`docs/App/purchase/business-flow.md`. This file holds the code moves.

## Service split

`apps/api/src/modules/application/purchase/po/po.service.ts` (3834 lines) splits by concern. No
behavior change; tests change only their import paths.

```mermaid
flowchart LR
  shared["internal/purchase-order.shared.ts<br/>constants, category + permission,<br/>money math, row locks, numbering"]
  po["po/po.service.ts<br/>detail, lists, draft create/replace, cancel"]
  approval["po/approval/<br/>submit, preview, approve, correction"]
  term["po/payment-term/<br/>pay, unpay"]
  deleted["po/deleted-draft/<br/>delete draft, deletion audit"]
  receipt["po/receipt/"]
  amend["po/amend/"]
  cand["po/candidates/"]
  po --> shared
  approval --> shared
  term --> shared
  deleted --> shared
  receipt --> shared
  amend --> shared
  cand --> shared
```

| Concern (current lines) | Target | Status |
|---|---|---|
| Constants, category, permission (86–183) | `internal/purchase-order.shared.ts` | planned |
| Money math (185–500) | `internal/purchase-order.shared.ts` | planned |
| Row locks, document numbering (500–688) | `internal/purchase-order.shared.ts` | planned |
| DTO mappers (690–1185) | `internal/purchase-order.mapper.shared.ts` | planned |
| Detail, lists, draft create/replace, cancel | stays in `po/po.service.ts` | planned |
| Submit, preview, approve, correction (2727–3171) | `po/approval/approval.{schema,service,controller,route}.ts` | planned |
| Payment-term pay/unpay (3172–3276) | `po/payment-term/` | planned |
| Delete draft, deletion audit (3681–3834) | `po/deleted-draft/` | planned |

Endpoint paths stay the same: the new routes mount under `po.route.ts` at the same paths.
Receipt, amend, term-document, and candidates import the shared file instead of `po.service.ts`.

## Duplicates to one helper

| Helper | Callers after the change | Status |
|---|---|---|
| `nextPurchaseReceiptNumber` + one `YYYYMM` period helper | receipt create and reversal, QC incoming (already), PO numbering | planned |
| `supplierCategoryWhere` / category SQL | po list, candidates (QC copy untouched) | planned |
| `round2`, decimal `toNumber` | amend, coverage, po | planned |
| `apps/api/src/lib/idempotency.ts` (hash + replay-or-409) | candidates, receipt reversal | planned |

## Removed

| Item | Callers today | Status |
|---|---|---|
| Legacy receipt writer (`createReceipt`, `postLegacyReceipt`, `postReceiptTransaction`, `assertWithinCorrectionWindow`, `reverseReceipt` wrapper) | tests and fixtures only | removed (planned) |
| 404 stub routes `supplier-options`, `candidates`, `open-lines`, `open/by-rm/:rm_slug` | none | removed (planned) |
| `derivePurchaseOrderStatus` | test only | removed (planned) |
| Discrepancy report (route, service, `@erp/shared/purchase/discrepancy`, web feature, tests) | hidden web page; QC invalidation; QC-06 assertion | removed (planned) |
| Unused barrels `packages/shared/src/purchase/{index,receipt/index,approval/index}.ts` and unused exports | none | removed (planned) |

Each removal runs `rg` for the symbol across `apps/` and `packages/` first; a hit outside tests stops the removal.
