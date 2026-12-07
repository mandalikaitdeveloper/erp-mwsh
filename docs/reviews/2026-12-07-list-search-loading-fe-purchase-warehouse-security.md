# Frontend security evidence — list search loading, track fe-purchase-warehouse

Skill: frontend-security-review (Standard tier gate, track `fe-purchase-warehouse`, tasks T19 and T20)
Scope: apps/web/src/app/(application)/purchase/po, apps/web/src/app/(application)/warehouse, apps/web/src/features/purchase/po/components/po-approval-table.tsx, apps/web/src/features/purchase/po/components/approval-route.tsx, apps/web/src/test/purchase, apps/web/src/test/warehouse (diff `d48ffe3ba..HEAD`)
Findings: none. Two remarks for QA are listed under "Remarks"; neither is a defect of this diff.
Remediation: none needed.
Re-review: not needed; no finding.
Status: PASS

## Frontend security review

Entry points reviewed: 6 routes (PO list, PO approvals, deleted drafts, warehouse list, stock opname list,
transfer list) and 1 component pair (PO approvals table and page). The diff adds no route, service, hook,
mutation, or API call. Each loader now calls `startQuery` or `startInfiniteQuery` with the same query factory
call as before. The loader returns at once. The request path stays: route loader → query factory → service →
`apiFetch` → backend route with its `requirePerm`.

Checks of this diff:
- Every `beforeLoad` is unchanged. `git diff d48ffe3ba..HEAD` of `src/app` shows no changed `beforeLoad`,
  `validateSearch`, or `loaderDeps` line. The permission guards (`requirePermission`, `requirePurchaseOrderListCategory`)
  still run before the loader.
- The PO list loader keeps its early returns: no user, tab `wo`, and item view mode start no feed.
- The transfer list loader keeps its `status_group` mapping (`all` → none, default `my_tasks`).
- Purchase Tracking is not touched. A new guard test proves its loader still waits for its list (BR7, AC9).

## Checklist

| Area | Result | Evidence |
|---|---|---|
| 1 Authorization (FS01) | Pass | No screen, `<Can>`, or sidebar entry changes. The six `beforeLoad` guards are unchanged (see above). The backend `requirePerm` stays the authority. No new permission key. |
| 2 Tokens and session (FS02, FA07) | Not affected | No token, cookie, Web Storage, or jotai store write. The PO list loader only reads `currentUserAtom` as before. |
| 3 Transport and auth errors (FS07, FS08, FD03) | Pass | Every request still runs through a service and `apiFetch`. The helper swallows a rejection only after `apiFetch` has run its 401 refresh and `onAuthFail` handling inside the query function. The query client keeps its no-retry rule for 401, 403, and 429. |
| 4 Env and bundle (FS05) | Not affected | No `VITE_*` or `import.meta.env` use in the diff. |
| 5 Rendering untrusted content (FS03) | Pass | `PurchaseOrderApprovalTable` renders `TableLoadError` with the fixed object name `persetujuan PO`. React escapes all text. No `dangerouslySetInnerHTML`, `eval`, or `href` from user data. |
| 6 Redirects (FS04) | Not affected | No `navigate`, redirect, or `next` value changes. The PO category redirect in `beforeLoad` stays. |
| 7 Errors (FS06, DS-W03) | Pass | `TableLoadError` never reads the caught error. The text is "Gagal memuat data persetujuan PO. Silakan coba lagi." The server text, status, and stack do not show. A test asserts that the server message "Internal error" is not on screen. |
| 8 Client trust and integrity (FF05, FS09 to FS12) | Not affected | Read paths only. No request body, no `idempotency_key`, no total or owner sent as authority, no personal data in a URL. Retry calls `refetch` of the same query. |
| 9 Uploads and downloads | Not affected | None. |
| 10 Dependencies | Not affected | No package added or changed. |

Abuse cases: none. The loader starts a request only when the cache holds no data (`staleTime: "static"`) and
only under the key the table hook uses. It adds no request the table would not send. No loop and no call per
row (FD06). A repeated loader call for one key shares one in-flight query.

## Remarks (not findings)

1. Error view for 403. Before this change a list loader error reached the route `errorComponent`, which shows
   "Akses Ditolak" for a 403. The PO list, approvals, deleted drafts, warehouse, stock opname, and transfer list
   routes now show the in-table error for the same failure. The text is generic and leaks nothing. The
   `beforeLoad` guard still stops a user without the read key before the request starts, and the backend still
   answers 403. All six screens have an in-table error branch: `po-infinite-lists.tsx:59,113`,
   `po-deletion-audit-page.tsx:65`, `warehouse/components/index.tsx:177`, `stock-opname/components/list/index.tsx:165`,
   `transfer-list.tsx:126`, and the new branch in `po-approval-table.tsx`. QA can confirm this in the black-box run.
2. Deleted drafts error text. `po-deletion-audit-page.tsx:65` says "Gunakan tombol Muat ulang" and has no
   "Coba Lagi" button. The screen is outside the eleven screens of D3, so this diff leaves it as it is.

### Coverage (owasp.md)

- Idempotency: n/a — no write. No `idempotency_key` involved; retry is a read.
- Race conditions: n/a — no write. A repeated loader call for the same key shares one in-flight query in TanStack Query.
- N+1: n/a — one request per loader call; no loop and no call per row (FD06).
- A01 Access control / API1 / API5 / API7: not found — no guard changes; backend `requirePerm` unchanged; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no configuration change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no cryptographic change.
- A05 Injection: not found — React text only; no HTML injection, no print change.
- A06 Insecure design / API6: not found — no authority field sent; display and prefetch only.
- A07 Authentication / API2: n/a — session and authentication unchanged.
- A08 Data integrity: n/a — no data mutation.
- A09 Logging and alerting: n/a — no logging change; the diff adds no `console.*`.
- A10 Exceptional conditions: not found — a rejection is swallowed by the helper on purpose and stays in the query cache; the table reads it and shows the error with "Coba Lagi" (BR3).
