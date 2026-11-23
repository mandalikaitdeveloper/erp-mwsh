# Frontend security evidence — po-list-infinite-autoload

Skill: frontend-security-review
Scope: apps/web/src/components/ui/table, apps/web/src/features/purchase/po (list, form editor, schema), apps/web/src/lib/utils/local-day.ts, apps/web/src/app/(application)/purchase/po
Findings: 1. [Low] apps/web/src/features/purchase/po/po.queries.ts (feed, linesFeed) (API4 resource consumption, FD04) — removing `maxPages` (user decision 2026-11-23) lets the browser hold every loaded page. The backend still caps `take` at the shared schema limit and the fetch runs one page per sentinel intersection, so a user cannot trigger more than one request per scroll step. No other finding: no auth, token, storage, env, HTML rendering, or redirect-target change (redirect `to` stays the fixed `/purchase/po`; the change only removes `page` and `take` from the search object); no request body or authority field changed; no personal data in URLs.
Finding 2 [Low, accepted] apps/web/src/features/purchase/po/components/form/po.form.schema.ts (FF05, FS09): `manual_reason` no longer requires `min(1)` in the form schema, so a cleared reason saves as `null`. This is UX validation only; the server gate still decides whether a reason is required, and the field error from the server shows on the field (FF05). No authority field moved to the client; `po_date` now uses the local day (`localDay`), a display and input default only.
Remediation: Finding 1 accepted as a known trade-off of the user decision, no code change. The sentinel loads one page at a time and only while `hasNextPage && !isFetchingNextPage`; the fallback button is disabled while a page loads.
Re-review: Checked the branch diff `git diff origin/main...HEAD -- apps/web/src` (24 files) against the checklist: authorization (no new screen or write control; permission gating of the PO list unchanged), tokens (no Web Storage use added), transport (no new fetch; `fetchNextPage` is the existing query function), env (no VITE_ value), rendering (no dangerouslySetInnerHTML, no HTML builder), redirects (fixed target), errors (no new error output), client trust (no mutation added), uploads (none), dependencies (none added). Fix-up rounds: `PurchaseOrderListSearchSchema` omits `page` and `take`; the list route strips both from the URL with a `stripSearchParams` search middleware (no personal data, no authority field; the URL holds fewer keys). Plan 2 (PO form): empty line defaults, local-day `po_date`, a cleared reason accepted by the form schema, a stable empty RM list (no extra `setValue` calls). Plan 4 (PO wizard field errors): the supplier and RM required messages come from the form schema (Indonesian static text); every shown schema field error re-validates on a value change through a `watch` subscription (manual `setError` types such as `server` stay on paths the user did not change; the latest errors come from the public `form.subscribe`) (UX validation only, the backend still validates, FF05). Plan 3: the default placeholder of `SelectForm` and `SelectFilter` is the Indonesian text "Pilih opsi" (static text, no security effect). CODE review r1 A-F1 fix: the load-more sentinel calls `onLoadMore` once per intersection (no repeated `fetchNextPage`, API4 request amplification and a restarted fetch avoided). Web gate: `check:conventions` 0 error, `check:arch` 10 passed, `tsc --noEmit` no error, `test:logic` 416 files / 3643 tests. Tests: `bun run --cwd apps/web test:logic` 416 files / 3643 tests pass; `bun run --cwd apps/web test:ui` 275 files / 2640 tests pass. `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` -> `security-quality: PASS (134 changed files, 2 security scope(s))`.
Status: PASS

## Frontend Security Review — PO list infinite auto-load

Entry points reviewed: 3
- `/purchase/po` (`PurchaseOrderListPage`) → `usePurchaseOrderInfinite` → `poService.list` → `GET /api/app/purchase/po` (`requirePerm` of the list, unchanged)
- `/purchase/po` Per Item → `usePurchaseOrderLinesInfinite` → `poService.listLines` → lines route (unchanged)
- old routes `/purchase/po/<category>`, `/purchase/draft[/<category>]` → redirect to `/purchase/po` (client redirect, fixed target)

### 🔴 Must fix
None.

### 🟡 Should fix
None. One Low note: see Finding 1 above.

### Coverage (owasp.md)
- Idempotency: n/a: read-only GET list, no mutation added
- Race conditions: checked: the sentinel callback is guarded by `hasNextPage && !isFetchingNextPage`; the observer is rebuilt per loaded row count, so one intersection loads one page
- N+1: not found: one request per page of 25; no call per row or in a loop (the existing Per Item prodev lookup stays one call per page)
- A01 Access control / API1 / API5 / API7: n/a: no route, guard, or permission change; the backend `requirePerm` stays the authority
- A02 Misconfiguration / API8: n/a: no env or header change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a
- A05 Injection: not found: no HTML or URL built from user data
- A06 Insecure design / API6: n/a
- A07 Authentication / API2: n/a: no token or session change
- A08 Data integrity: n/a: no write path
- A09 Logging and alerting: n/a
- A10 Exceptional conditions: checked: no IntersectionObserver (old browser, jsdom) leaves the fallback button as the only trigger
- API3 Object properties: n/a
- API4 Resource consumption: Low, Finding 1 (no `maxPages`; one page per step; backend `take` cap)
- API9 Inventory: n/a
- API10 Third-party APIs: n/a

### ✅ Checked, no issue
- Authorization: no new screen or write control
- Tokens: no Web Storage, no server-side store writes
- Integrity: no authority fields in requests; no personal data in URLs (`page` and `take` removed from them)
- Rendering: no dangerouslySetInnerHTML; no print builder touched

## Purchase Catatan wording — FE self-review T12

Scope: T10 and T11 under `apps/web/src/features/purchase/po` and `tracking`.
Findings: none. This diff changes UI wording only.
Remediation: not needed.
Re-review: AC11 grep found no matches (exit 1). No authorization, token, permission, request, or data path changed. Web gate: 0 convention errors, 2 existing warnings, 10 arch tests, typecheck silent, and 3,643 logic tests passed. UI suite: 2,642 tests passed.
Security: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` → `security-quality: PASS (130 changed files, 2 security scope(s))`.

## Purchase Catatan wording — FE T10b self-review

Scope: D2 lowercase UI rows in the PO and tracking screens, plus the request-correction test indentation finding.
Findings: none. The source changes match the exact new text in `docs/modules/purchase/catatan-term/ui.md`; N2 input values remain unchanged.
Verification: RED `test:ui` reported 7 failed files and 8 failed tests (236 passed). GREEN selected UI tests passed: 8 files, 244 tests. The lowercase Purchase grep printed no matches (exit 1). Web gate: 0 convention errors, 2 warnings, 10 arch tests, typecheck silent, and 3,643 logic tests passed. Full UI suite: 276 files, 2,644 tests passed.
Security: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` → `security-quality: PASS (140 changed files, 2 security scope(s))`.
