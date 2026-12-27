# Frontend Security Review: purchase-tracking-delivery, track fe-list (T18, T19)

Scope: apps/web/src/features/purchase/tracking/components and its tests (apps/web/src/test/purchase/tracking), fe-list diff 4e5fca2f52..HEAD
Skill: frontend-security-review
Findings: 1 (FS01, low) — fixed in 41b43dfb94 after the CODE review r1; 0 open.

Entry points reviewed: 3 (list routes only; the track adds no mutation).

- `/purchase/tracking` tab `PO Terbuka`: `TrackingOpenList` → `useTrackingOpenFeed` → `tracking.service` list → `GET /api/app/purchase/tracking?tab=active` (key `purchase:tracking:read` + category read; verify after merge: the backend tracks are not merged).
- `/purchase/tracking` tab `Riwayat`: `TrackingHistoryList` → `useTrackingHistoryFeed` → the same route with `tab=history` and `tracking_status`.
- `/purchase/delivery`: `TrackingDeliveryList` → `useTrackingDeliveryFeed` (label change only).

## Section result: checklist

| Item | Result |
|---|---|
| 1. Authorization (FS01) | No new route, no new permission key, no new write control. The route guards and the sidebar entry of PO Tracking and PO Delivery are unchanged. Backend `requirePerm` on the open feed: verify after the backend merge. |
| 2. Tokens and session | No token, storage, or server-side store write in the diff. |
| 3. Transport and auth errors | No new call: the feeds come from fe-basis hooks. `TrackingFeedState` keeps the terminal 401, 403, 404 rule (rows, cards, and count hidden). |
| 4. Env and bundle | No `import.meta.env` use. |
| 5. Rendering | No `dangerouslySetInnerHTML`. The remark text renders as React text in a Popover. No `href` built from user data. |
| 6. Redirects | No `navigate` or `window.location`. Links use fixed route paths with slug params. |
| 7. Errors | Only fixed Indonesian texts. No `error.stack`, no `console.*`. |
| 8. Client trust and integrity | No mutation. The cards and the status filter only write `tracking_status`, `indicator`, `tab`, and `search` to the URL. These are filters, not authority. The URL holds no personal data (PO number and reference text only, as before). |
| 9. Uploads and downloads | Not touched. |
| 10. Dependencies | No new package. |

Grep of the added lines for `apiFetch|localStorage|sessionStorage|dangerouslySetInnerHTML|window.location|import.meta.env|navigate(|eval|target=`: no hit.

## Findings

1. `components/tracking-next-action.tsx:14` (FS01, low, accepted): column `Tindakan` shows each button without a check of the target permission. A reader without the delivery or PO key sees `Lengkapi PL`, `Buat Pengiriman`, or `Putuskan REJECT`, and the target page answers 403 or its read-only state. This is UX only; the target route guard and the backend `requirePerm` are the boundary (ui.md → Tindakan: "the target page checks its own key").

Remediation: none needed for security. Optional UX fix, outside this unit: hide a button when `usePermissions().has(...)` of the target key is false.

Disposition (flow §7): finding 1 first accepted as UX only. The CODE review r1 asked for the fix, and it is fixed in commit 41b43dfb94 (see Re-review). No open finding.

## Coverage (owasp.md)

- Access control: UI layers unchanged; backend key verify after merge.
- Injection and XSS: no raw HTML, no string eval, no HTML builder.
- Idempotency and race conditions: no mutation, so no `idempotency_key`; the lost-answer path is not in scope.
- N+1: no API call per row or in a loop; one feed read per tab (FD06).
- Sensitive data: no secrets, no personal data in the URL.

Re-review: finding 1 (FS01) fixed in commit 41b43dfb94. `TrackingNextAction` now reads `usePermissions()` and renders nothing when the viewer lacks the destination read key: `poPermission(row.category, "read")` for `Putuskan REJECT` (PO screen), and `purchase:tracking:read` plus any PO category read for every tracking and PO Delivery destination (`TRACKING_READ`, `TRACKING_REQUIRED_ANY` of `tracking-access.ts`; no new key). The destination route guard and the API stay the authority. New test `tracking-next-action.test.tsx` (8 cases: hidden without the key, shown with it, row category key, system account): RED 7 failed before the fix, GREEN after. `test:ui src/test/purchase/tracking` 576 passed; `verify-greps --include-ui` no hit. The `check:security` scan is run by the orchestrator (O7) and its output is recorded in the ledger.
Status: PASS
