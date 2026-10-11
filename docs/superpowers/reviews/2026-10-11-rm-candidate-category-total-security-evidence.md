# RM candidate estimated totals per Draft category

Scope: apps/api (purchase/po/candidates/candidates.service.ts `listCandidatesForSupplierWhere` select + mapping; service test; po docs), apps/web (features/purchase/po/candidates candidates.totals.ts new, components/candidates-list.tsx per-row estimate + `≈ Rp` + "Estimasi Pembayaran" block, components/rm-supplier-compare-dialog.tsx `estimate` pass-through + rate query enabled for foreign DRAFT, components/candidate-work-order-panel.tsx "Estimasi Harga" block; tests), packages/shared (purchase/po/candidates/candidates.schema `unit_price`, `currency` on the bucket response).
Skills: backend-security-review, frontend-security-review.
Review basis: feature/rm-candidate-category-total working tree against main (3b774276).

## Checklist results

Authorization: no new route, permission key, or middleware. The three bucket list routes keep `requirePerm(purchase:po:<category>:read)` and `listCandidates` still calls `assertCategoryPermission` before the query. The two added fields come from the same preferred `SupplierMaterial` row the query already joins under `supplierWhere` (fragrance / general-local / general-import), so a row never carries a price from a supplier outside the caller's bucket. The price was already readable by the same permission through `GET .../:rm_slug/suppliers`; the list now returns it in bulk for the preferred supplier only, no cross-bucket or cross-supplier widening. The exchange-rate snapshot is fetched with the existing `GET /master/exchange-rates` query the compare dialog already uses.
Input handling: no request, query, or param change. The response is still parsed through `ResponsePurchaseRmCandidateBucketSchema.array().parse` on the backend (`unit_price` non-negative number, `currency` from the shared enum) and re-parsed by the frontend service, so a malformed row is rejected at both boundaries.
Raw SQL: none added; the change is a Prisma `select` (`unit_price: true`, `supplier.currency`) and `Decimal.toNumber()` mapping.
Transactions/concurrency: read-only path; no transaction or lock changes. The arch test that freezes the candidates service export list is unaffected (no new export).
Data exposure: `unit_price` and `currency` are the only new fields; both are supplier price-list data already exposed by the compare endpoint under the same read permission. No FK ids, soft-delete markers, or supplier contact data are added. Activity log untouched.
Frontend: totals are computed client-side from parsed DTOs in a pure helper (`summarizeCandidateTotals`) and rendered as React text nodes through `formatCurrencyAmount` / `formatIdr`; no `dangerouslySetInnerHTML`, no storage, no redirect, no new `VITE_*` var. The rate query is enabled only when a non-IDR row exists (list) or the selected row's preferred supplier is non-IDR (Detail sheet, including DRAFT Work Orders that skip supplier compare), and a missing/zero/non-finite rate hides the IDR approximation ("Kurs X belum tersedia") instead of computing a bogus total. The Detail sheet's estimate is display-only: the add-to-draft payload still takes `unit_price`/`currency`/`exchange_rate` from the supplier the user picks in the compare table, unchanged. Permission gating of the list is unchanged (`readPerm` early return before any render).

Findings: 0 findings. Accepted: the estimate uses `work_order_quantity`, not a pending correction proposal; a correction only affects the total once the Work Order is approved with it (matches "Kuantitas WO" shown on the row).
Remediation: none required.
Re-review: not needed; no finding.
Status: PASS

Verification: packages/shared `bun test` 602/602 and `bun run check` 0 error; apps/api candidates suites 44/44 (`src/test/purchase/po/candidates/`), `tsc --noEmit` 0 error (8 GiB heap), `check:conventions` 0 + `check:arch` 21/21 via `bun run check`; apps/web candidates suites 71/71 and purchase suites 339/339, `bun run check` 0 error (conventions, arch 9/9, `tsc`), full `bun run test` 2081/2081 (298 files) before the Detail-sheet follow-up and the candidates/purchase suites re-run green after it.
