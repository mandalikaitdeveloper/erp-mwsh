# Frontend security review — item S4-2a main Warehouse (fe track)

Scope: apps/web/src/features/warehouse (service, hook, schema, constants, detail header, main dialog, main badge, list columns, network section, supply dialog, form dialog), apps/web/src/features/purchase/tracking/components/{tracking-shipment-documents,tracking-shipment-items}.tsx (diff `73be20515..542a115ec`; no route file changed)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: grep of the added lines for localStorage, sessionStorage, dangerouslySetInnerHTML, window.location, import.meta.env, console., fetch(, eval(, target="_blank": no hit; write controls behind `<Can allOf={[warehouse.read, warehouse.update]}>` (detail-header.tsx:58, tracking-shipment-documents.tsx:188); web typecheck 0, build 0, check:parity 0 errors, check:conventions 0 errors; `bun run check:security` on the committed head (plan ledger row `self-review FE`)
Status: PASS

## Checklist

| Area | Result |
|---|---|
| Authorization (FS01) | "Jadikan Gudang Utama" and the "Gudang utama belum diatur" link need warehouse:read + warehouse:update (UX only; the backend route keeps `warehouse:update`, verify after merge with T9–T11) |
| Tokens, transport, env (FS02, FS05, FS07, FA02) | No change; the call goes through `apiFetch` in `warehouse.service.ts` (`setMain`, POST `/warehouse/:slug/main`) |
| Rendering, redirects, errors (FS03, FS04, FS06) | No HTML rendering; the link is a router link to `/warehouse`; 422/409 messages come from `ApiClientError` or fixed Indonesian text |
| Integrity (FF05, FS09–FS12) | The request body is `{ main_kind }` only; the holder text is display only; the server decides the holder (BR10); the shipment destination is read only (no client authority) |
| Dependencies | No new package |

## Elements and permission matrix (L230)

| ui.md element | Component | Test or visual check | Result |
|---|---|---|---|
| Badge "Gudang Utama RM/FG" (header, list) | `warehouse-main-badge.tsx`, `detail-header.tsx`, `table/columns.tsx` | `detail-header.test.tsx`, list column test (T16) | PASS |
| "Jadikan Gudang Utama" button | `detail-header.tsx` | `detail-header.test.tsx` (STANDARD live without a mark, read+update only) | PASS |
| Dialog field "Tipe gudang utama" and holder text | `warehouse-main-dialog.tsx` | `warehouse-main-dialog.test.tsx` | PASS |
| Dialog "Simpan" errors (422 MAIN_INVALID, 409 HAS_SUPPLY, 409 CONFLICT) | `warehouse-main-dialog.tsx`, `use.warehouse.ts` | `warehouse-main-dialog.test.tsx`, `use.warehouse.test.tsx` | PASS |
| "Dipasok dari" of a main Warehouse | `warehouse-network-section.tsx` | `warehouse-network-section.test.tsx` | PASS |
| Supply options without the holder | `warehouse-supply-dialog.tsx` | T16 UI test | PASS |
| Delete / type / role edit → 409 MAIN_LOCKED toast | `use.warehouse.ts`, `warehouse-form-dialog.tsx` | T16 UI tests | PASS |
| Create/edit form 409 QC_INCOMING_EXISTS | `warehouse-form-dialog.tsx` | `warehouse-form-dialog.test.tsx` | PASS |
| Shipment sheet "Gudang tujuan" (read-only main RM; no holder text + link; FG item option = main FG) | `tracking-shipment-documents.tsx`, `tracking-shipment-items.tsx` | `tracking-shipment-sheet.test.tsx` | PASS |
| Matrix "set the main mark" | `<Can allOf={[warehouse.read, warehouse.update]}>` | `detail-header.test.tsx` | PASS (backend key verify after merge) |
| Matrix "see the main badge" | badge with warehouse read access | `detail-header.test.tsx` | PASS |
| Visual: Detail Gudang, list, main dialog, shipment sheet | – | pending: live check at QA (T23–T24) | pending |
