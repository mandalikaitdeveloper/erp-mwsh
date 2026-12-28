# Frontend Security Review: purchase-tracking-delivery, track fe-basis (T9, T10)

Scope: apps/web/src/features/purchase/tracking (tracking.service.ts, tracking.queries.ts, use.tracking.ts, tracking.labels.ts, tracking-change.ts, tracking-search.ts, components/tracking-status-pills.tsx), the route apps/web/src/app/(application)/purchase/tracking/index.tsx, and their tests (apps/web/src/test/purchase/tracking), fe-basis diff d293fa81dc..4e5fca2f52 (T9 3d534ab556, T10 4e5fca2f52)
Skill: frontend-security-review
Findings: 0

Entry points reviewed: 3 (no new screen; two reads and one write at the client layer).

- `GET /api/app/purchase/tracking?tab=active` with `tracking_status` and `indicator`: `useTrackingOpenFeed` → `trackingQueries.openFeed` → `tracking.service` `list` (key `purchase:tracking:read` + category read; verify after merge: the backend tracks are not merged into this branch at the fe-basis commit).
- `GET /api/app/purchase/tracking/:poSlug/eta-history`: `useTrackingEtaHistory` → `trackingQueries.etaHistory` → `tracking.service` `etaHistory` (same read keys; verify after merge).
- `PUT /api/app/purchase/tracking/:poSlug/eta`: `useFormTrackingPoEta` → `tracking.service` `revisePoEta` (key `purchase:tracking:write` + category write; verify after merge). The UI caller is the `Ubah ETA` panel of fe-detail (T20), outside this track.

## Section result: checklist

| Item | Result |
|---|---|
| 1. Authorization (FS01) | No new route, no new permission key, no new write control. The route `beforeLoad` guard of `/purchase/tracking` is unchanged: the diff adds only the open-feed preload. `revisePoEta` has no UI caller in this track. The panel and its `<Can>` come with T20 and are reviewed in fe-detail. Backend `requirePerm` on the three routes: verify after the backend merge. |
| 2. Tokens and session | No token, storage, or server-side store write in the diff. The feeds keep the authorization scope in each query key (`tracking-scope.ts`), so a row cached for one identity is not read for another. |
| 3. Transport and auth errors | Every call goes through `apiFetch` or `read` in `tracking.service.ts` (FA02). No new `fetch` and no own `Authorization` header. `revisePoEta` sets `throwOnUnknownOutcome: true`, so a lost answer is an unknown outcome, not a failed save (FS12). |
| 4. Env and bundle | No `import.meta.env` use. |
| 5. Rendering | No `dangerouslySetInnerHTML`. `TrackingStatusPill` and `TrackingIndicatorBadges` render fixed labels from `tracking.labels.ts` as React text. The label lookup is keyed by a schema enum value, never by free text. No `href` or `src` built from user data. |
| 6. Redirects | No `navigate` or `window.location`. `tracking-search.ts` only parses and filters search params. An unknown tab, status, or card filter is dropped, so a hand-edited link opens the list with defaults. |
| 7. Errors | No `error.stack`, no `console.*`. Errors stay `ApiClientError` or the existing fixed Indonesian messages. |
| 8. Client trust and integrity | `revisePoEta` takes the key from `useCommandOutcome` (one key per attempt in the panel slot; a resend reuses the key and the payload; `postReplayCodes` = `STALE_VERSION`, `ETA_NOT_REVISABLE`), the same pattern as `useFormTrackingRemark`. The body is `WithoutKey<RequestPurchaseTrackingPoEtaDTO>`: no status, owner, or computed ETA field. The identity is read per send (`readIdentity`). The URL holds `tab`, `category`, `tracking_status`, `indicator`, and `search` only: filters, not authority, and no personal data. |
| 9. Uploads and downloads | Not touched. |
| 10. Dependencies | No new package. |

Grep of the added lines of the fe-basis diff for `localStorage|sessionStorage|dangerouslySetInnerHTML|window.location|import.meta.env|navigate(|eval|target=|console.|href`: no hit. `apiFetch` has one new use, in `tracking.service.ts` (`revisePoEta`), as required by FA02.

## Findings

None.

Remediation: none needed.

Disposition (flow §7): no finding. Route-side items (the three `requirePerm` keys) stay "verify after merge" for the whole-branch CODE review, which has run (plan ledger).

## Coverage (owasp.md)

- Access control: UI layers unchanged; backend keys verify after merge. The scope in each query key stops a cross-identity cache read.
- Injection and XSS: no raw HTML, no string eval, no HTML builder. Labels come from fixed maps.
- Idempotency and race conditions: `revisePoEta` sends one `idempotency_key` per attempt through `useCommandOutcome`; the uncertain state keeps the key and payload (FS12). No disabled-button-only guard.
- N+1: no API call per row or in a loop; one feed read per tab and one history read per page (FD06).
- Sensitive data: no secrets, no personal data in the URL.

Re-review: not needed (no finding).
Status: PASS
