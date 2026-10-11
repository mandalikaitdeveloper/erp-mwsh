# RM candidate Work Order print (Cetak / PDF)

Scope: apps/api (purchase/po/candidates/candidates.service.ts `listCandidatesForSupplierWhere` adds `min_buy` to the preferred-supplier select + mapping; service test; po docs), apps/web (features/purchase/po/candidates candidates-print.ts new renderer + popup helper, components/candidates-card.tsx "Cetak / PDF" button, rate query and preparedBy; tests), packages/shared (purchase/po/candidates/candidates.schema `min_buy` on the bucket response).
Skills: backend-security-review, frontend-security-review.
Review basis: feature/rm-candidate-print-pdf working tree against main (1433bec1).

## Checklist results

Authorization: no new route, permission, or middleware. `min_buy` is read from the same preferred `SupplierMaterial` row already selected under the bucket's `supplierWhere` and is already exposed by the compare endpoint under the same read permission. The print button renders only inside `RmCandidatesList`, which returns null without the category read permission, and prints only rows the list already holds; nothing is fetched beyond the existing candidates and exchange-rate queries.
Input handling: no request/query/param change. `min_buy` is validated as a non-negative nullable number by the shared schema on the backend (`.array().parse`) and re-parsed by the frontend service.
Raw SQL: none; Prisma `select` + `Decimal.toNumber()`.
Transactions/concurrency: read-only path; unchanged.
Data exposure: the printed document contains RM name/code, preferred supplier name/source, Work Order quantity/status, correction quantity, MOQ, unit price, estimates, the master rate used, and the logged-in user's name/position/division as "Dibuat Oleh". All of it is data the same user already sees on the Draft page or the Detail sheet; no supplier contact data, ids, or audit fields are printed.
Frontend: the popup is opened synchronously in the click handler (`window.open`), `popup.opener` is set to null before any write, and the document is built from a string where every data value passes through `escapeHtml` (`&<>"'`), covered by the XSS test (`Musk <Synthetic>` → `&lt;Synthetic&gt;`, `Euro & Co` → `&amp;`). No `dangerouslySetInnerHTML`, no storage, no redirect, no new `VITE_*` var. The report CSS uses only the grayscale print palette (same hex set as `po-print.ts`); the palette arch test passes and the renderer test asserts no screen-palette class names. A blocked popup shows an inline message instead of failing silently. The IDR equivalent comes from the master exchange-rate snapshot; a missing rate prints "Kurs X belum tersedia" rather than a fixed number.

Findings: 0 findings. Accepted: the print reflects the loaded list (max 500 rows, no pagination) and the rate snapshot cached at click time; the document prints the snapshot date so a stale rate is visible on paper.
Remediation: none required.
Re-review: not needed; no finding.
Status: PASS

Verification: packages/shared candidates schema 8/8, `bun run check` 0 error; apps/api candidates suites 44/44, `tsc --noEmit` 0 error, `bun run check` (conventions + arch 21/21); apps/web candidates 83/83, purchase + print-report + palette arch 358/358, `bun run check` 0 error (conventions, arch, `tsc`). Browser verification: pending user go-ahead.
