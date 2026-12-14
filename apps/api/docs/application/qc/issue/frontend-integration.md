# QC Goods Issue — Frontend Integration

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history. The tables stay dormant until a later cleanup.

Shared contract, imported directly (no local wire mirror): `@erp/shared/qc/issue/issue.schema`.

Permissions: `PERMISSIONS.qc.issueRead`, `issueWrite`, `issueReturn`, `issueSettle`, `issueReverse` from `@erp/shared/rbac/permissions` (FE import `@/shared/permissions`).
The API also needs the Purchase category read key of every lot. The QC keys never give it.

FE source status in this document: branch `feature/qc-incoming-po`, commit `c4d481bc`, folders `apps/web/src/features/qc/issue/` and `apps/web/src/app/(application)/qc/issue/`.

| Export | Use |
| --- | --- |
| `RequestQCIssueSchema`, `RequestQCIssueDTO`, `validateQCIssueRequest` | Base request. The issue dialog checks the create picks before the request. |
| `QCIssueItemInputSchema`, `QCIssueEventItemInputSchema` (+ DTOs) | Create rows and return or settlement rows |
| `QCIssueSourceConditionSchema`, `QCIssueSourceConditionDTO` | Source conditions of a create row: `GOOD` or `HOLD`. The issue dialog takes its options from this schema. |
| `ResponseQCIssueSchema`, `ResponseQCIssueDTO` | List rows, detail, mutation responses |
| `ResponseQCIssueListSchema`, `ResponseQCIssueListDTO` | List wrapper |
| `QueryQCIssueSchema`, `QueryQCIssueDTO`, `QC_ISSUE_SORT_KEYS` | List query and route search |
| `ParamQCIssueSchema` | `:slug` and `:event_slug` |

Enums from `@erp/shared/enums`: `QCIssueType`, `QCIssuePurpose`, `QCIssueStatus`, `QCIssueCorrectionKind`, `RMStockCondition`.
Field rules, route picks, and errors are in [README.md](./README.md) §3, §4, and §6.

## Endpoints

| API | Permission | Status codes | FE service function |
| --- | --- | --- | --- |
| `GET /qc/issue` | `qc:issue:read` | 200, 401, 403, 422 | `list(query)` |
| `POST /qc/issue` | `qc:issue:write` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `create(body)` |
| `GET /qc/issue/:slug` | `qc:issue:read` | 200, 401, 403, 404, 422 | `detail(slug)` |
| `POST /qc/issue/:slug/returns` | `qc:issue:return` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `recordReturn(slug, body)` |
| `POST /qc/issue/:slug/settlements` | `qc:issue:settle` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `settle(slug, body)` |
| `POST /qc/issue/:slug/reverse` | `qc:issue:reverse` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `reverse(slug, body)` |
| `POST /qc/issue/:slug/returns/:event_slug/reverse` | `qc:issue:reverse` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `reverseReturn(slug, eventSlug, body)` |
| `POST /qc/issue/:slug/settlements/:event_slug/reverse` | `qc:issue:reverse` | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `reverseSettlement(slug, eventSlug, body)` |

## Service (`issue.service.ts`)

- Functional exports that call `apiFetch` on `BASE = "/qc/issue"`. Each path segment uses `encodeURIComponent`.
- Each function parses the body with the shared schema through `parseQCResponse`. If the body is not valid, it throws `ApiClientError(502, "Respons Goods Issue QC tidak valid. Coba lagi.")`.
- The body types follow the field picks of `issue.route.ts`. All writes send `POST`.

## Query keys (`issue.queries.ts`)

| Factory | Query key |
| --- | --- |
| `qcIssueKeys.all` | `["qc.issue"]` |
| `qcIssueKeys.lists()` | `["qc.issue", "list"]` |
| `issueQueries.list(query)` | `["qc.issue", "list", query]` |
| `issueQueries.detail(slug)` | `["qc.issue", "detail", slug]` |

## Hooks (`use.issue.ts`)

All write hooks use `useQCMutation` ([Incoming FE](../incoming/frontend-integration.md) §Mutation helper). The hook owns `idempotency_key`.

| Hook | Kind | Invalidates on success | Also | Reloads on 409 |
| --- | --- | --- | --- | --- |
| `useIssueList(query)` | READ | — | — | — |
| `useIssueDetail(slug?)` | READ (`skipToken` without a slug) | — | — | — |
| `useIssueCreate()` | WRITE | `qc.issue` lists, `qc.incoming` (all), `purchasePoKeys.all` | `invalidateAllRMStockCaches` | `qc.incoming` (lot versions come from the Incoming detail) |
| `useIssueReturn(slug)` | ACTION | own list and detail, `qc.incoming`, `purchasePoKeys.all` | `invalidateAllRMStockCaches` | own list and detail |
| `useIssueSettle(slug)` | ACTION | own list and detail, `qc.incoming` | — | own list and detail |
| `useIssueReverse(slug)` | ACTION | own list and detail, `qc.incoming`, `purchasePoKeys.all` | `invalidateAllRMStockCaches` | own list and detail |
| `useIssueReverseReturn(slug)` | ACTION (`event_slug` in the variables) | own list and detail, `qc.incoming`, `purchasePoKeys.all` | `invalidateAllRMStockCaches` | own list and detail |
| `useIssueReverseSettlement(slug)` | ACTION (`event_slug` in the variables) | own list and detail, `qc.incoming` | — | own list and detail |

A movement out of or back into a QC lot changes the PO `in_qc_qty`, so those hooks invalidate `purchasePoKeys.all`. A settlement and its reversal move no stock.
There is no TableState hook and no QueryWrapper hook. The list page keeps its search, filters, and page in the route search.

## Components that use the hooks

| Component | Gate | Content |
| --- | --- | --- |
| Route `/qc/issue` (`IssueListPage`) | Route guard `qc:issue:read` | List with type, purpose, status, and date filters. A loan after `due_date` with an outstanding quantity shows as overdue (`loanOverdue`). |
| `Catat Pengeluaran` on the list | `qc:issue:write` | Opens `IssueDialog` |
| Incoming detail Goods Issue action | Counted lot, `qc:issue:write` | Opens `IssueDialog` with the lots of that Incoming |
| `IssueDialog` | — | Type, purpose, document date, recipient, custodian location, due date, reason, notes, rows (lot, condition, qty). Only counted lots are offered. After success it opens the detail when the actor has `qc:issue:read`. |
| Route `/qc/issue/$slug` (`IssueDetailPage`) | Route guard `qc:issue:read` | Header, items, returns, settlements, corrections, timeline, attachments |
| `Balik Pengeluaran` | Not `REVERSED`, `qc:issue:reverse` | `QCReasonDialog` |
| `Selesaikan Pinjaman` | Open loan, `qc:issue:settle` | `IssueSettlementDialog` |
| `Catat Pengembalian` | Open loan, `qc:issue:return` | `IssueReturnDialog` |
| Return or settlement reversal | Not `REVERSED`, `qc:issue:reverse` | `QCReasonDialog` per event |
| Attachments | `qc:issue:write` for upload and delete | Attachment list and dialogs |

## Flows

```mermaid
sequenceDiagram
    participant U as QC officer
    participant D as IssueDialog
    participant API as /qc/issue
    U->>D: type LOAN, purpose, recipient, due date, rows
    D->>D: IssueCheckSchema.safeParse (route picks + validateQCIssueRequest)
    D->>API: POST (expected_lot_version from the Incoming detail)
    alt 201 or 200 replay
        API-->>D: Goods Issue POSTED
        D->>D: invalidate issue, Incoming, PO, RM stock caches; open detail
    else 409 STALE_VERSION
        API-->>D: error; hook reloads the Incoming details
    end
```

## Edge cases

- Send `expected_lot_version` from the latest Incoming detail. An issue, a decision, or a handover change adds 1 to the lot version.
- Send `source_condition` `GOOD` or `HOLD` only. REJECT stock stays in QC custody, and the API returns 422 for `REJECT`.
- A new lot row starts on the condition that has a free balance. It starts on HOLD when both conditions or neither condition has a free balance.
- Free GOOD excludes GOOD that a handover reserves. The API returns `STOCK_INSUFFICIENT` above the free quantity.
- A return goes to HOLD. Make a quality decision on the Incoming to release it.
- Reverse every return and settlement before the reversal of the whole issue.
- A reversal into a QC warehouse in the trash returns 409 `WAREHOUSE_ARCHIVED`. Restore the warehouse first.

## UIT

Manual and browser checks: [QC Incoming FE UIT](../../../../../../docs/testing/qc-incoming-fe-uit.md).
