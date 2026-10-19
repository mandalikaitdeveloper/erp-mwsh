# QC Handover — Frontend Integration

Shared contract, imported directly (no local wire mirror): `@erp/shared/qc/handover/handover.schema`.

Permissions: `PERMISSIONS.qc.handoverRead`, `handoverWrite`, `handoverSubmit`, `handoverApproveQc`, `handoverApproveRm`, `handoverReceive`, `handoverCancel`, `handoverReverse`, `handoverPrint` from `@erp/shared/rbac/permissions` (FE import `@/shared/permissions`).
The API also needs the Purchase category read key of every lot.

Permission dependency: the surrendering officer choice in `HandoverReceiveDialog` loads `GET /users` (`userQueries.list`). That list needs `user:read`.

- With `user:read`, the dialog searches active users on the server (one page of 100, debounced search).
- Without `user:read`, the choices are only the approval actors of the document.
- Give an RM receiver position `user:read` together with `qc:handover:receive` if the surrendering officer can be any user.

FE source status in this document: branch `feature/qc-incoming-po`, commit `1bb76e39`, folders `apps/web/src/features/qc/handover/` and `apps/web/src/app/(application)/qc/handover/`.

| Export | Use |
| --- | --- |
| `RequestQCHandoverSchema`, `RequestQCHandoverDTO`, `validateQCHandoverRequest` | Base request |
| `QCHandoverItemInputSchema`, `QCHandoverItemInputDTO` | Lot rows of create, revise, and receive |
| `ResponseQCHandoverSchema`, `ResponseQCHandoverDTO`, `QCActorSchema` | List rows, detail, mutation responses |
| `ResponseQCHandoverListSchema`, `ResponseQCHandoverListDTO` | List wrapper |
| `ResponseQCHandoverPrintDataSchema`, `ResponseQCHandoverPrintDataDTO` | Print data |
| `QC_HANDOVER_SIGNATURE_POSITIONS`, `QC_HANDOVER_WATERMARKS` | Print order and watermarks |
| `QueryQCHandoverSchema`, `QueryQCHandoverDTO`, `QC_HANDOVER_SORT_KEYS` | List query and route search |
| `ParamQCHandoverSchema` | `:slug` |

Enums from `@erp/shared/enums`: `QCHandoverStatus`, `QCApprovalStage`, `QCApprovalDecision`.
Field rules, route picks, and errors are in [README.md](./README.md) §3, §4, and §6.

## Endpoints

| API | Permission | Status codes | FE service function |
| --- | --- | --- | --- |
| `GET /qc/handover` | `qc:handover:read` | 200, 401, 403, 422 | `list(query)` |
| `POST /qc/handover` | `qc:handover:write` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `create(body)` |
| `GET /qc/handover/:slug` | `qc:handover:read` | 200, 401, 403, 404, 422 | `detail(slug)` |
| `PATCH /qc/handover/:slug` | `qc:handover:write` | 200, 400, 401, 403, 404, 409, 422 | `edit(slug, body)` |
| `POST /qc/handover/:slug/submit` | `qc:handover:submit` | 200, 400, 401, 403, 404, 409, 422 | `submit(slug, body)` |
| `POST /qc/handover/:slug/cancel` | `qc:handover:cancel` | 200, 400, 401, 403, 404, 409, 422 | `cancel(slug, body)` |
| `POST /qc/handover/:slug/approve-qc` | `qc:handover:approve-qc` | 200, 400, 401, 403, 404, 409, 422 | `approveQc(slug, body)` |
| `POST /qc/handover/:slug/approve-rm` | `qc:handover:approve-rm` | 200, 400, 401, 403, 404, 409, 422 | `approveRm(slug, body)` |
| `POST /qc/handover/:slug/reject` | approve key of the active stage | 200, 400, 401, 403, 404, 409, 422 | `reject(slug, body)` |
| `POST /qc/handover/:slug/receive` | `qc:handover:receive` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `receive(slug, body)` |
| `POST /qc/handover/:slug/reverse` | `qc:handover:reverse` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `reverse(slug, body)` |
| `GET /qc/handover/:slug/print-data` | `qc:handover:read` + `qc:handover:print` | 200, 401, 403, 404, 422 | `printData(slug)` |

## Service (`handover.service.ts`)

- Functional exports that call `apiFetch` on `BASE = "/qc/handover"`. The slug uses `encodeURIComponent`.
- Each function parses the body with the shared schema through `parseQCResponse`. If the body is not valid, it throws `ApiClientError(502, "Respons penyerahan RM tidak valid. Coba lagi.")`.
- `edit` sends `PATCH`. All other writes send `POST`.
- `receive` sends `surrendered_by_user_slug` (the account id of the surrendering user) and the optional `items`.

## Query keys (`handover.queries.ts`)

| Factory | Query key |
| --- | --- |
| `qcHandoverKeys.all` | `["qc.handover"]` |
| `qcHandoverKeys.lists()` | `["qc.handover", "list"]` |
| `handoverQueries.list(query)` | `["qc.handover", "list", query]` |
| `handoverQueries.detail(slug)` | `["qc.handover", "detail", slug]` |
| `handoverQueries.printData(slug)` | `["qc.handover", "detail", slug, "print-data"]` |

The print data key is under the detail key. An invalidation of the detail also refreshes the print data.

## Hooks (`use.handover.ts`)

All write hooks use `useQCMutation` ([Incoming FE](../incoming/frontend-integration.md) §Mutation helper). The hook owns `idempotency_key`.

| Hook | Kind | Invalidates on success | Also | Reloads on 409 |
| --- | --- | --- | --- | --- |
| `useHandoverList(query)` | READ | — | — | — |
| `useHandoverDetail(slug?)` | READ (`skipToken` without a slug) | — | — | — |
| `useHandoverPrintData(slug?)` | READ (`skipToken` without a slug) | — | — | — |
| `useQCSurrenderOptions({ enabled, canReadUsers, search, selected, approvals })` | Options | — | — | — |
| `useHandoverLotVersions()` | Helper | Returns the current lot versions from the Incoming details (`fetchQuery`) | — | — |
| `useHandoverCreate()` | WRITE | `qc.handover` lists, `qc.incoming` | — | `qc.incoming` |
| `useHandoverEdit(slug)` | WRITE | own list and detail, `qc.incoming` | — | own list and detail, `qc.incoming` |
| `useHandoverSubmit(slug)` | ACTION | own list and detail | — | own list and detail |
| `useHandoverApproveQC(slug)` | ACTION | own list and detail | — | own list and detail |
| `useHandoverApproveRM(slug)` | ACTION | own list and detail | — | own list and detail |
| `useHandoverReject(slug)` | ACTION | own list and detail, `qc.incoming` | — | own list and detail |
| `useHandoverReceive(slug)` | ACTION | own list and detail, `qc.incoming`, `purchasePoKeys.all` | `invalidateAllRMStockCaches` | own list and detail |
| `useHandoverCancel(slug)` | ACTION | own list and detail, `qc.incoming` | — | own list and detail |
| `useHandoverReverse(slug)` | ACTION | own list and detail, `qc.incoming`, `purchasePoKeys.all` | `invalidateAllRMStockCaches` | own list and detail |

Approval does not change a balance, so it refreshes only the handover keys. A transfer changes the PO `in_qc_qty` and the RM stock.
There is no TableState hook and no QueryWrapper hook. The list page keeps its search, filters, and page in the route search.

## Components that use the hooks

`handoverActions(handover, actor, has)` in `handover-forms.ts` decides each action:

| Action | Condition |
| --- | --- |
| `Revisi` | Status `DRAFT`, `PENDING_QC_APPROVAL`, `PENDING_RM_APPROVAL`, `APPROVED`, or `REJECTED`, and `qc:handover:write` |
| `Ajukan Approval` | `DRAFT` and `qc:handover:submit` |
| `Setujui (Kepala QC)` | `PENDING_QC_APPROVAL`, actor is not the creator, `qc:handover:approve-qc` |
| `Setujui (Kepala Gudang RM)` | `PENDING_RM_APPROVAL`, actor is not the creator, `qc:handover:approve-rm`, actor is not the QC approver of the revision |
| `Tolak` | A pending stage, actor is not the creator, the key of that stage |
| `Terima di Gudang RM` | `APPROVED` and `qc:handover:receive` |
| `Batalkan` | Revisable status and `qc:handover:cancel` |
| `Balik Penyerahan` | `RECEIVED` and `qc:handover:reverse` |
| `Cetak` | `qc:handover:read` and `qc:handover:print` |

The UI checks the creator only. The API also refuses the author of the current material revision.

| Component | Gate | Content |
| --- | --- | --- |
| Route `/qc/handover` (`HandoverListPage`) | Route guard `qc:handover:read` | List with status, approval stage, and date filters |
| `Draft Penyerahan` on the list | `qc:handover:write` | Opens `HandoverEditor` |
| `HandoverEditor` | — | Source and destination from the lots, occurred date, notes, lot rows with qty. Lot versions come from `useHandoverLotVersions`. |
| Route `/qc/handover/$slug` (`HandoverDetailPage`) | Route guard `qc:handover:read` | Header, items, approvals with `effective`, timeline, attachments, actions above |
| `HandoverApprovalDialog` | Action gate | Approve or reject with a reason |
| `HandoverReceiveDialog` | Action gate | Surrendering officer, physical check of revision, destination, and lot quantities, `Konfirmasi Terima` |
| Reverse confirmation | Action gate | Reason and the confirmation `Barang lot terkait sudah kembali secara fisik ke gudang QC.` (`physical_return_confirmed: true`) |
| `printHandover` (`handover-print.ts`) | `Cetak` | Opens a print window from the server print data. Five signature boxes, the watermark label, no signature image. If the browser blocks the popup, the page shows `Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.` |
| Attachments | `qc:handover:write` for upload and delete | Attachment list and dialogs |

## Flows

```mermaid
sequenceDiagram
    participant M as Maker
    participant Q as Kepala QC
    participant R as Kepala Gudang RM
    participant W as RM officer
    participant API as /qc/handover
    M->>API: POST / (DRAFT, reserves GOOD)
    M->>API: POST /:slug/submit (PENDING_QC_APPROVAL)
    Q->>API: POST /:slug/approve-qc (expected_revision)
    R->>API: POST /:slug/approve-rm (another actor)
    W->>API: POST /:slug/receive (surrendering officer, physical check)
    API-->>W: 201 RECEIVED; QC GOOD → RM GOOD
```

## Edge cases

- Send `expected_version` and `expected_revision` from the latest detail. A material revision adds 1 to the revision. An approval of an older revision returns 409 `STALE_VERSION`.
- An attachment change adds 1 to the version, not to the revision. It does not reset the approvals.
- A different physical quantity at receive returns `QC_QUANTITY_MISMATCH`. Revise the document and approve it again.
- A reversal into a QC warehouse in the trash returns 409 `WAREHOUSE_ARCHIVED`.
- A reversal after the RM stock is used returns `STOCK_INSUFFICIENT`.

## UIT

Manual and browser checks: [QC Incoming FE UIT](../../../../../../docs/testing/qc-incoming-fe-uit.md).
