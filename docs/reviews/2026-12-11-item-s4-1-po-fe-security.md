# Frontend security review — item S4-1 PO on items (fe track)

Scope: apps/web/src/features/purchase/po, apps/web/src/features/purchase/po/candidates, apps/web/src/features/purchase/tracking, apps/web/src/features/integration-client, apps/web/src/features/qc/incoming/components/po-qc-coverage.tsx (diff `429d3d0ad..622aeef22`; no route file changed)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: grep of the added lines for localStorage, sessionStorage, dangerouslySetInnerHTML, window.location, navigate(, import.meta.env, console., fetch(, eval, new Function, target="_blank": no hit; print builders `po-print.ts` and `candidates-print.ts` pass every new value (SKU, item name, unit, item-unit quantity, item type) through escapeHtml; `bun run check:security` on the committed head (output in the plan ledger row `self-review FE`)
Status: PASS

## Entry points

| Screen or control | Hook | Service | Backend route and permission (api.md) | Route-side check |
|---|---|---|---|---|
| PO editor line, Item combobox | `usePurchaseOrderItemOptions` (`use.po.ts`) | `itemOptions` (`po.service.ts:64`) | `GET /api/app/purchase/po/item-options`, any category read key, category checked in the service | verify after merge (T9/T10 route) |
| PO editor save, amend | `useForm*` hooks (unchanged) | `po.service.ts` create, replace, amend | unchanged routes and keys (BR20) | `unit_locked` is UX only; BR24 is enforced by the amend service (T11) — verify after merge |
| PO detail, line list, print, corrections, cancel | unchanged hooks | unchanged services | unchanged keys | – |
| Kandidat WO, add-to-draft, supplier compare | `use.candidates.ts` | `candidates.service.ts` (path `:itemId`) | unchanged keys, path `:item_id` | verify after merge (T12) |
| PO Tracking shipment sheet | unchanged | `tracking.service.ts`; 409 by `isQcItemFlowPendingError` | unchanged keys | 409 `QC_ITEM_FLOW_PENDING` from T13 — verify after merge |
| Delivery tab Produksi | unchanged | unchanged | `purchase:tracking:read` | item fields from T13 |
| Integration client form and docs | unchanged | unchanged | unchanged | purchase order scopes hidden in the web; removed from @erp/shared in T25 |

## Checklist

| Area | Result |
|---|---|
| 1 Authorization (FS01) | No new screen, route, or permission key. Write controls keep their `<Can>` (permission matrix of `ui.md` unchanged, BR20). Backend checks: verify after merge |
| 2 Tokens and session (FS02, FA07) | No change to the token, the guard, or Web Storage |
| 3 Transport (FS07, FS08, FD03) | Every call goes through `apiFetch` in a service (FA02); no new fetch |
| 4 Env (FS05) | No new `VITE_*` value |
| 5 Rendering (FS03) | No `dangerouslySetInnerHTML`; print values escaped |
| 6 Redirects (FS04) | No new redirect |
| 7 Errors (FS06) | The 409 shows the backend message through `ApiClientError` |
| 8 Integrity (FF05, FS09–FS12) | Requests carry `item_id`, `unit_id`, quantities, and prices only; totals and the item-unit quantity are display only; the amend drawer keeps its key per open; the item options query key holds the supplier slug, the search text, and take (no personal data, FS11) |
| 9 Uploads | No change |
| 10 Dependencies | No new package |

## Elements and permission matrix (L230)

| ui.md element | Component | Test or visual check | Result |
|---|---|---|---|
| PO editor: Item combobox | `form/po-line-editor.tsx` | `po-editor.test.tsx` "line on items and units" (item options called, `/inventory/rm` never) | PASS |
| PO editor: Satuan select | `form/po-line-editor.tsx` | `po-editor.test.tsx` ("ROLL (= 500 PCS)", default item unit) | PASS |
| PO editor: Qty, Harga, Total | `form/po-line-editor.tsx` | `po-editor.test.tsx` (300.000, "= 1.500 PCS", label "Harga / ROLL") | PASS |
| PO editor: Sinkron harga master | `form/po-line-editor.tsx` | `po-editor.test.tsx` (only in the item unit) | PASS |
| PO editor: Simpan draft | `form/po-form-payload.ts` | `po-form-*.test.ts` (payload `item_id`, `unit_id`) | PASS |
| PO detail: lines table | `po-lines-table.tsx`, `po-item-view-table.tsx`, `po-print.ts` | `po-detail.test.tsx`, `po-print.test.ts` (SKU first, chip, line unit, "= n PCS") | PASS |
| Amend: Satuan select | `actions/amend-price-lines.tsx`, `po-amend-payload.ts` | `amend-drawer.qty.test.tsx`, `amend-form.test.ts`, `po-amend-payload.test.ts` (disabled with the hint; unit change sends qty and price) | PASS |
| Kandidat WO: rows | `candidates/components/table/columns.tsx`, `candidates-print.ts` | `candidates-list.test.tsx`, `candidates-print.test.ts` | PASS |
| Kandidat WO: Tambah ke draft | `candidates.service.ts` (`:itemId`) | `candidates.service.test.ts` | PASS |
| Shipment sheet: item rows | `tracking-shipment-items.tsx` | `tracking-detail.test.tsx` | PASS |
| Shipment sheet: Gudang tujuan, 409 message | `tracking-shipment-form-body.tsx`, `tracking-errors.ts` | `tracking-errors.test.ts`, `tracking-detail.test.tsx` (sheet stays open) | PASS |
| Delivery: production rows and search | `tracking-production-list.tsx` | `tracking-detail.test.tsx` / production list UI test ("= 1500 PCS") | PASS |
| Delivery: delivery rows | `tracking-delivery-list.tsx` | unchanged fields; BR3 filter is backend (T13) | PASS (verify after merge) |
| Permission matrix (every row) | unchanged `<Can>` keys | no key changed (BR20); backend 403 tests in T9–T13 | PASS (verify after merge) |
| Visual: `/purchase/po/$slug`, `/purchase/candidates`, shipment sheet, `/purchase/delivery`, wizard step "Item" | – | pending: live check after the be merge (O7), with item data | pending |
