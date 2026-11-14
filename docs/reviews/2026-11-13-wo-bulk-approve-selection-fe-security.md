# Frontend security evidence — wo-bulk-approve-selection

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po, apps/web/src/features/forecast/rm, apps/web/src/lib/utils/print-host.ts
Reviewed range: af6e8dbf..e820543b (T1–T7, T9, T10, T14–T16)
Reviewer: Claude Code (claude-opus-5-5), building session
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` after this file: `security-quality: PASS (76 changed files, 2 security scope(s))`.
Status: PASS

## Entry points reviewed

| Entry point | Hook | Service | Backend route + key |
|---|---|---|---|
| Recommendation toolbar "Setujui n WO" → `BulkApproveDialog` | `useRecommendationBulkApprove` → `useBulkApproveReviewAction` → `useActionBulkApproveWorkOrders` | `candidatesService.approveCandidateWorkOrderBulk` (`apiFetch`, body parsed with `RequestPurchaseRmCandidateBulkApproveSchema`) | `POST /po/candidates/<category>/work-order/approve-bulk`, `requirePerm(<category>CandidateApprove)` (`candidates.route.ts:42-44`) |
| Purchase Draft toolbar "Setujui n WO" | `useDraftBulkApprove` → same core | same | same |
| Purchase Draft "Cetak terpilih", "Cetak / PDF"; PO detail "Cetak PDF" | none (print) | `printHtmlInHost` → `print-host.html` (noopener) | none: client-rendered from data the screen already read |
| Forecast RM "Kategori RM" | `useForecastRmTableState.setCategorySlugs` (URL) | `useRMCategorySelector` → `rm-category.service.list` | `GET /master/rm-category`, global lookup (BSEC001 allowlist, `scripts/check-security-quality.ts:32`) |
| Forecast RM list, report, bulk materials with `category_slugs` | `toParams`, report builder, `planningService.report` | `apiFetch` | `forecast:rm:read` on all five row endpoints (be security evidence) |

## Checklist

- 1 Authorization (FS01): no new route or screen. The approve action shows only for rows whose category the user may approve
  (`has(poPermission(category, "candidate-approve"))` in both review hooks); the backend `requirePerm` per category is the
  boundary, and a row of another category returns `NOT_FOUND` (AB1 of wo-single-approval). Keys come from `poPermission`,
  which maps to `PERMISSIONS`. Single approval through "Review" and "Detail" is unchanged.
- 2 Tokens (FS02, FA07): no token, Web Storage, or `jotaiStore` write added. The selection lives in React state.
- 3 Transport (FS07, FS08, FD03): every call goes through an existing service and `apiFetch`; no new `fetch`.
- 4 Env (FS05): no `VITE_*` change.
- 5 Rendering (FS03): no `dangerouslySetInnerHTML`. The print builders are unchanged and escape every value (46 `escapeHtml`
  uses in `candidates-print.ts` and `po-print.ts`). The host page writes only HTML that these builders produce; the job
  channel name carries a random UUID (L059 protocol, unchanged).
- 6 Redirects (FS04): none added.
- 7 Errors (FS06): print failures show `Error.message` from the print host (fixed Indonesian texts) or a generic text
  (`printFailureMessage`); bulk failures show `ApiClientError.message` or "Gagal menyetujui Work Order". No stack.
- 8 Integrity (FS09, FS10, FS11): the bulk body carries `work_order_id` and `expected_version` only; the server checks
  status, version, period, and category per row. The bulk schema has no `idempotency_key`; a replay meets
  `NOT_DRAFT` or `STALE_RM_WORK_ORDER` per row (wo-single-approval BR2, D12). The dialog blocks a stale confirmation
  (AB8) and a pending call. `category_slugs` in the URL holds slugs only (FS11). Print totals are display only.
- 9 Uploads and downloads: none. No new browser CSV (`exportToCSV` not used).
- 10 Dependencies: none added.

## Coverage (owasp.md)

- Idempotency: n/a for a key — the bulk schema has none; double submit is guarded by the pending ref and the disabled
  submit as UX, and by the server's per-row version and status check as the boundary.
- Race conditions: not found — the dialog re-checks the live versions before submit (`isBulkReviewCurrent`); the server
  owns the race rules (wo-single-approval AC37).
- N+1: not found — one bulk call per confirmation (max 100 rows); one lookup call for categories (`take` 500); no call per
  row (exact call assertions in `use.candidates.bulk.test.tsx`, `use.recommendation-bulk.test.tsx`, `rm.service.test.ts`).
- A01 Access control / API1 / API5 / API7: not found — backend `requirePerm` per category on the bulk routes; UI gating is UX.
- A02 Misconfiguration / API8: not found — no config change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no secret or token touched.
- A05 Injection: not found — no HTML injection path; print values escaped; slugs go as query values.
- A06 Insecure design / API6: not found — bulk approval is a capped, versioned request that the server validates per row.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: not found — no authority field from the client.
- A09 Logging and alerting: n/a — no client logging added.
- A10 Exceptional conditions: not found — print and bulk failures surface a message; nothing is swallowed.
- API3 Object properties: n/a — no response field rendered beyond existing DTOs.
- API4 Resource consumption: not found — 100-row cap per call; 50-slug filter cap; lookup `take` 500.
- API9 Inventory: n/a — no endpoint added.
- API10 Third-party APIs: n/a — none.

## Note outside security

`DataTable` pagination icon buttons have no accessible name (`apps/web/src/components/ui/table/data-table-pagination.tsx:85-120`,
FU05). It predates this branch and is not a security issue; it goes to the CODE review as an observation.

## Re-review 2026-11-14 — UIT C-01 fix (category toggle)

Range: `ca28bf31..` the fix commit. Files: `use.rm.ts` (`toggleCategorySlug`), `rm-category-filter.tsx` (`onToggle`, `onClear`),
`rm-filter-row.tsx`, and their tests. Reviewer: Claude Code (claude-opus-5-5), building session. Findings: none.

- 1 Authorization: no route, guard, or permission check changed; the filter is a list read under `forecast:rm:read`.
- 2 Tokens, 3 Transport, 4 Env: no token, storage, `fetch`, or `VITE_*` change.
- 5 Rendering, 6 Redirects: no HTML path; `navigate` keeps the same route and changes only `category_slugs` and `page`.
- 7 Errors: unchanged.
- 8 Integrity: the URL value still holds slugs only; the backend validates `category_slugs` (be security evidence). The
  toggle reads the router's pending search, so a quick second tick no longer drops the first slug (lesson L163).
- 9 Uploads, 10 Dependencies: none.
- Coverage: no new request; one list request per committed search, as before (no N+1).
- Scan after the fix commit `489e64d2`: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` →
  `security-quality: PASS (90 changed files, 2 security scope(s))`. Status: PASS.

## Re-review 2026-11-14 — UIT-F1 wording (print host)

Files: `apps/web/src/lib/utils/print-host.ts`, `apps/web/public/print-host.html` (two text constants and one status text), tests.
Findings: none. Only fixed Indonesian strings changed; no new value reaches the DOM, no channel, origin, or timer changed (FS03, FS06).
- Scan after `e6894d7f`: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` →
  `security-quality: PASS (93 changed files, 2 security scope(s))`. Status: PASS.

## Re-review 2026-11-14 — test timing (`540ee6dd`)

Test-only change (`candidates-list.test.tsx`: first-render waits 3 s). No product code changed. Findings: none.
- Scan after `98308c86`: `security-quality: PASS (95 changed files, 2 security scope(s))`. Status: PASS.
