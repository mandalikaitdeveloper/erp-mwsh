# QC Incoming — Frontend Integration

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history. The tables stay dormant until a later cleanup.

Shared contract, imported directly (no local wire mirror): `@erp/shared/qc/incoming/incoming.schema`.

Permissions: `PERMISSIONS.qc.incomingRead`, `incomingCreate`, `incomingReceive`, `incomingCount`, `incomingDecide`, `incomingCorrect`, `incomingCancel` from `@erp/shared/rbac/permissions` (FE import `@/shared/permissions`).
QC keys never give Purchase category access. The UI also checks the category key of the PO (`poPermission(category, "read" | "receive" | "reverse")`).

FE source status in this document: branch `feature/qc-incoming-po`, commit `1bb76e39`, folders `apps/web/src/features/qc/incoming/` and `apps/web/src/app/(application)/qc/incoming/`.

| Export | Use |
| --- | --- |
| `RequestQCIncomingSchema`, `RequestQCIncomingDTO`, `validateQCIncomingRequest` | Base request. Form schemas pick fields from it. |
| `QCIncomingItemInputSchema`, `QCIncomingCountItemInputSchema`, `QCIncomingDecisionItemInputSchema` (+ DTOs) | Item rows of create, edit, receive, counts, and decisions |
| `ResponseQCIncomingSchema`, `ResponseQCIncomingDTO` | List rows, detail, mutation responses |
| `ResponseQCIncomingListSchema`, `ResponseQCIncomingListDTO` | List wrapper `{ items, total, page, take, query }` |
| `QueryQCIncomingSchema`, `QueryQCIncomingDTO`, `QC_INCOMING_SORT_KEYS` | List query and route search |
| `ParamQCIncomingSchema` | `:slug` |
| `QCVersionSchema`, `QCIdempotencyKeySchema`, `QCSignedQuantitySchema`, `QCLotReferenceSchema`, `QCTimelineEventSchema`, `QCWarehouseReferenceSchema`, `QCRawMaterialReferenceSchema` | QC primitives that the issue and handover contracts reuse |

Enums from `@erp/shared/enums`: `QCIncomingStatus`, `QCIncomingCorrectionKind`, `QCAuditEventType`.
Field rules, route picks, and errors are in [README.md](./README.md) §3, §4, and §6.

## Endpoints

| API | Permission | Status codes | FE service function |
| --- | --- | --- | --- |
| `GET /qc/incoming` | `qc:incoming:read` | 200, 401, 403, 422 | `list(query)` |
| `POST /qc/incoming` | `qc:incoming:create` + category receive | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `create(body)` |
| `GET /qc/incoming/:slug` | `qc:incoming:read` + category read | 200, 401, 403, 404, 422 | `detail(slug)` |
| `PATCH /qc/incoming/:slug` | `qc:incoming:create` + category receive | 200, 400, 401, 403, 404, 409, 422 | `edit(slug, body)` |
| `POST /qc/incoming/:slug/cancel` | `qc:incoming:cancel` + category receive | 200, 400, 401, 403, 404, 409, 422 | `cancel(slug, body)` |
| `POST /qc/incoming/:slug/receive` | `qc:incoming:receive` + category receive | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `receive(slug, body)` |
| `POST /qc/incoming/:slug/counts` | `qc:incoming:count` + category receive | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `count(slug, body)` |
| `POST /qc/incoming/:slug/decisions` | `qc:incoming:decide` + category read | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `decide(slug, body)` |
| `POST /qc/incoming/:slug/corrections` | `qc:incoming:correct` + category reverse (`RECEIVE`, `COUNT`) or read (`DECISION`) | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `correct(slug, body)` |

Response dates are ISO strings on the wire. `zDate` changes them to `Date`. Business dates stay `YYYY-MM-DD` strings.

## Service (`incoming.service.ts`)

- Functional exports that call `apiFetch` on `BASE = "/qc/incoming"`. The slug uses `encodeURIComponent`.
- Each function parses the body with the shared schema through `parseQCResponse` (`qc-response.ts`). If the body is not valid, it throws `ApiClientError(502, "Respons QC Incoming tidak valid. Coba lagi.")`.
- `list` parses `ResponseQCIncomingListSchema`. The query goes in `searchParams`.
- The body types follow the field picks of `incoming.route.ts`. `edit` sends `PATCH`. All other writes send `POST`.
- `correct` accepts `expected_po_version` as optional. The API refuses `RECEIVE` and `COUNT` without it.

## Query keys (`incoming.queries.ts`)

| Factory | Query key |
| --- | --- |
| `qcIncomingKeys.all` | `["qc.incoming"]` |
| `qcIncomingKeys.lists()` | `["qc.incoming", "list"]` |
| `incomingQueries.list(query)` | `["qc.incoming", "list", query]` |
| `incomingQueries.detail(slug)` | `["qc.incoming", "detail", slug]` |

The route loaders of `/qc/incoming` and `/qc/incoming/$slug` call `prefetchQuery` with these factories. A failed prefetch does not block the page.

## Mutation helper (`qc-mutation.ts`)

All QC write hooks use `useQCMutation`. The incoming, issue, handover, and attachment hooks share it.

- The hook owns `idempotency_key`. The caller sends the rest of the body.
- `createQCIdempotencyTracker` keeps one key per pending payload. A retry of the same payload after a failure sends the same key, so the API returns the stored first result (QC-22).
- A changed payload gets a new key. A success clears the key.
- The payload fingerprint sorts object keys. A `File` counts by name, size, type, and last change.
- `onSuccess`: invalidate the `invalidates` keys and run `alsoInvalidate`.
- `onError` with status 409: invalidate the `reloads` keys, so the next attempt sends the current version.

## Hooks (`use.incoming.ts`)

| Hook | Kind | Behavior |
| --- | --- | --- |
| `useIncomingList(query, enabled = true)` | READ | List. `enabled = false` uses `skipToken`. |
| `useIncomingDetail(slug?)` | READ | Detail. No slug uses `skipToken`. |
| `useQCWarehouseOptions({ enabled, canReadWarehouse })` | Options | With `warehouse:read`: `warehouseQueries.list({ stock_role: "QC_INCOMING", take: 100, sortBy: "name", sortOrder: "asc" })`. Without it: the distinct QC warehouses of the 100 latest Incoming documents. Returns `options`, `isLoading`, `emptyMessage`. |
| `useIncomingCreate()` | WRITE | `create` |
| `useIncomingEdit(slug)` | WRITE | `edit` |
| `useIncomingReceive(slug)` | ACTION | `receive` |
| `useIncomingCount(slug)` | ACTION | `count` |
| `useIncomingDecide(slug)` | ACTION | `decide` |
| `useIncomingCorrect(slug)` | ACTION | `correct` |
| `useIncomingCancel(slug)` | ACTION | `cancel` |

There is no TableState hook and no QueryWrapper hook. The list page keeps its search, filters, and page in the route search (`QueryQCIncomingSchema`).

Cache invalidation after a success:

| Hook | Invalidates | Also | Reloads on 409 |
| --- | --- | --- | --- |
| `useIncomingCreate` | `qc.incoming` lists, `purchasePoKeys.all`, `discrepancyKeys.all`, `candidatesKeys.all`, `forecastRmKeys.all` | — | `purchasePoKeys.detail(po_slug)` |
| `useIncomingEdit` | own list and detail, Purchase keys | — | own list and detail |
| `useIncomingReceive` | own list and detail, Purchase keys | `invalidateAllRMStockCaches` | own list and detail |
| `useIncomingCount` | own list and detail, Purchase keys | `invalidateAllRMStockCaches` | own list and detail |
| `useIncomingDecide` | own list and detail | `invalidateAllRMStockCaches` | own list and detail |
| `useIncomingCorrect` | own list and detail, Purchase keys | `invalidateAllRMStockCaches` | own list and detail |
| `useIncomingCancel` | own list and detail, Purchase keys | — | own list and detail |

"Purchase keys" are `purchasePoKeys.all`, `discrepancyKeys.all`, `candidatesKeys.all`, and `forecastRmKeys.all`. A decision does not change the PO coverage, so it does not invalidate them.

## Components that use the hooks

| Component | Gate | Content |
| --- | --- | --- |
| Route `/qc/incoming` | Route guard `qc:incoming:read` | List with search, status, and date filters |
| PO detail `Catat Kedatangan` button | Receivable PO, `qcIncomingCreatePermissions(category)` = `qc:incoming:create` + category receive | Opens `IncomingCreateDialog` for that PO |
| `IncomingCreateDialog` | — | SJ number and date, QC warehouse, items with SJ quantity. The QC warehouse choice uses `useQCWarehouseOptions` (`warehouse:read` decides the source). |
| Route `/qc/incoming/$slug` (`IncomingDetail`) | Route guard `qc:incoming:read` | Header, summary, lots, timeline, attachments |
| Receive action | `AWAITING_RECEIPT`, `qc:incoming:receive`, category receive | `IncomingReceiveDialog` |
| Cancel action | `AWAITING_RECEIPT`, `qc:incoming:cancel` | `QCReasonDialog` |
| Count action | Received, lots exist, `qc:incoming:count`, category receive | `IncomingCountDialog` |
| Decision action | A counted lot with HOLD, `qc:incoming:decide` | `IncomingDecisionDialog` |
| Correction action | Received, `qc:incoming:correct`, category reverse for `RECEIVE` and `COUNT` | `QCReasonDialog` per source event |
| Goods Issue action | A counted lot, `qc:issue:write` | Opens the issue dialog |
| Attachments | Not `CANCELLED`, `qc:incoming:create` for upload and delete | Attachment list and dialogs |
| `PurchaseOrderQCCoverage` (PO detail) | PO not `DRAFT` or `PENDING_APPROVAL`. The Incoming list needs `qc:incoming:read`. | Per PO item: order, active arrival, received through QC, count correction, in QC, supplier open |

## Flows

```mermaid
sequenceDiagram
    participant U as QC officer
    participant D as IncomingReceiveDialog
    participant API as /qc/incoming/:slug/receive
    U->>D: received_on, rows (qty, batch, over-receipt reason)
    D->>API: POST (expected_version, expected_po_version, key from useQCMutation)
    alt 201 or 200 replay
        API-->>D: Incoming QUANTITY_CHECK with lots
        D->>D: invalidate Incoming, Purchase keys, RM stock caches
    else 409 STALE_VERSION
        API-->>D: error; hook reloads list and detail
        U->>D: submit again with the current versions (new key)
    end
```

```mermaid
sequenceDiagram
    participant U as QC officer
    participant D as IncomingCountDialog
    participant API as /qc/incoming/:slug/counts
    U->>D: per lot: matches SJ, or actual qty + reason
    D->>API: POST count_items (expected_lot_version per lot)
    API-->>D: 201; lot accepted and HOLD change by the delta
    D->>D: invalidate Incoming, Purchase keys, RM stock caches
```

## Edge cases

- Send `expected_version` (Incoming), `expected_po_version` (PO, from `incoming.po.version`), and `expected_lot_version` (lot) from the latest detail. A 409 `STALE_VERSION` means one of them changed.
- `matches_sj = true` works only when the item has one lot. For an item with several lots, send `actual_qty` per lot.
- A count with delta 0 does not change the PO version.
- After receive, the PO version changes. Reload the PO detail before a Purchase action.
- An Incoming creator without `warehouse:read` sees only the QC warehouses of recent Incoming documents. A new deployment with no Incoming then shows `Belum ada gudang QC yang dapat dipilih. Role Anda perlu akses baca gudang (warehouse:read); hubungi admin.`
- REJECT stays in QC. The UI shows no supplier claim action.

## UIT

Manual and browser checks: [QC Incoming FE UIT](../../../../../../docs/testing/qc-incoming-fe-uit.md).
