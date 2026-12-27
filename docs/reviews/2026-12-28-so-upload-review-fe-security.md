# Frontend security review: SO upload review, fe track (T16)

Plan: `docs/plans/2026-12-28-so-upload-review.md`, task T16 (self-review FE). Branch `feature/so-upload-review-fe`.
Scan range: fork `926b478d97` to the T15 commit. The reviewer is the builder (self-review, FE holder): a self-review never
closes the CODE gate. The orchestrator runs the cross-family review.

Scope: apps/web/src/features/warehouse/stock-opname, apps/web/src/test/warehouse/stock-opname
Skill: frontend-security-review

Findings:
1. `apps/web/src/features/warehouse/stock-opname/components/detail/approve-dialog.tsx` (`allLoaded`, FS10, FS09) — the
   confirmation checkbox is enabled when `hasNextPage` is false. `nextListPage` also stops at the list window of 10,000
   rows (`MAX_LIST_WINDOW`), so with more than 10,000 extreme items `hasNextPage` turns false while the list is
   incomplete. The approver could tick "Saya sudah memeriksa N item" without having seen every item. Severity: low
   (needs more than 10,000 extreme items; the server still compares the count, BR32).
Remediation: applied in commit `883b3542f8`. `allLoaded` is now `!isLoading && !isError && !hasNextPage && items.length >= total`.
   When `total` is above the window, the checkbox and Approve stay disabled and an Alert names the 10.000 item limit. The
   reachable items stay listed. One UI test in `extreme-review.test.tsx` covers it (RED before the fix, GREEN after).
Re-review: rerun on `approve-dialog.tsx` against FS09, FS10 and DS-O (Alert variant warning, message in the dialog). Finding 1 is closed; no new finding.

Status: PASS

## Entry points reviewed: 10 production files

The track adds no route file, no `package.json` change, and no `VITE_*` value. It changes the web data layer and the
detail and upload components of the stock opname feature. The backend routes come from the `be` track (parallel):
the route-side items stay "verify after merge" for the whole-branch CODE review.

| Component or hook | Service | Backend route and permission (api.md) |
| --- | --- | --- |
| `StockOpnameUploadDialog` and `StockOpnameUploadPreviewTable` | `previewCounts` | `POST /warehouse/stock-opname/:slug/counts/preview`, `warehouse:opname:write` (unchanged) |
| `StockOpnameApproveDialog` (`useStockOpnameExtremeItems`, `useActionStockOpname.approve`) | `items`, `approve` | `GET .../:slug/items?extreme_only=true`, `warehouse:opname:read`; `POST .../:slug/approve`, `warehouse:opname:approve` + `forbidActAs` (unchanged key) |
| `StockOpnameDetailSummary`, `StockOpnameItemTable`, `item-columns` | `detail`, `items` | `GET .../:slug`, `GET .../:slug/items`, `warehouse:opname:read` (unchanged) |

## Checklist

1. Authorization (FS01): no new screen, route, or permission key. The approve button and its dialog keep their existing
   gate (`next_steps`, `<Can>` in the header). The extreme list reads with the read key that the detail screen already
   needs. The backend `requirePerm` stays the authority (verify after merge).
2. Tokens and session (FS02, FA07): no token, storage, or jotai write changed. The search box of the preview keeps its
   text in component state only.
3. Transport (FS07, FS08, FD03): every call goes through `stock-opname.service.ts` and `apiFetch`. The service file has no change.
4. Env and bundle (FS05): no `VITE_*` or `import.meta.env` change.
5. Rendering (FS03): SKU, name, and quantities of the CSV preview and the extreme list render as React text. No
   `dangerouslySetInnerHTML`, no `href`, no print builder.
6. Redirects (FS04): no redirect or `navigate` with a user value. The URL gains only `extreme_only` (boolean) in the
   existing validated search schema.
7. Errors (FS06): the 422 `STOCK_OPNAME_EXTREME_UNCONFIRMED` shows the backend message through the existing error toast.
   The hook only reloads the opname, items, and extreme list. No stack or object dump.
8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12):
   - `extreme_confirmed_count` comes from `summary.extreme_count` of the last read, and the server recounts inside the
     transaction (api.md). The count is a confirmation, not an authority. Verify after merge (T10 route test, AC47).
   - The approve key stays one per dialog open. `resolveKey` now hashes `{ slug, extreme_confirmed_count }`, so a changed count
     rotates the key and a retry with the same count reuses it. After success the key resets. The server hash adds the count (N3).
   - The preview search filters the view only. "Terapkan" still sends every valid row (AC42, test).
   - The system quantity, difference, and extreme mark show only when the server sent them. The client does not compute
     them, so the round 1 blind rule (BR10) depends on the server (verify after merge, AC41 service test).
   - The extreme list is not in the URL. The search params hold a boolean only (FS11).
9. Uploads (DS-N03): the hidden file input and the service call are unchanged.
10. Dependencies: none added.

### Coverage (owasp.md)
- Idempotency: found: none new; the approve key lifecycle was extended with the count and tested (rotate on a changed count, reuse on retry, reset after success).
- Race conditions: not found: the dialog sends one request; the server owns the recount under the opname lock (verify after merge).
- N+1: not found: the extreme list is one request per page of 100 (service test asserts exact params); no call per row.
- A01 Broken Access Control: not found: no new route or permission; guards unchanged. Tenant isolation: n/a (S09).
- A02 Security Misconfiguration: n/a: no config, header, or CORS change.
- A03 Supply Chain: n/a: no dependency change.
- A04 Cryptographic Failures: n/a: no secret or token code changed.
- A05 Injection: not found: all values render as React text; no HTML, SQL, or CSV export in this track.
- A06 Insecure Design: found: finding 1 (checkbox before the whole list is visible when the list window caps the load).
- A07 Authentication Failures: n/a: no auth code changed.
- A08 Software or Data Integrity: not found: the confirmed count is checked by the server; no client authority field.
- A09 Logging: n/a: no `console.*` added.
- A10 Exceptional Conditions: not found: a list load error keeps the checkbox disabled and shows an Alert; a failed approve keeps the dialog open.
- API1 to API10: n/a for the browser side, except API3 (no owner, status, or price sent) and API4 (list window cap, finding 1). Backend items: verify after merge.

### ✅ Checked, no issue
- Authorization: no new screen or key; the existing guards and `next_steps` gate stay.
- Tokens: no Web Storage, no server-side store write.
- Integrity: `idempotency_key` lifecycle kept; no authority field; no personal data in the URL.
- Rendering: no raw HTML.
