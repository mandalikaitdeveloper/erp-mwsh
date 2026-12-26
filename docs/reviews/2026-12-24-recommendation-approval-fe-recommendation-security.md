# Frontend security review: Recommendation approval, fe-recommendation track (T60)

Plan: `docs/plans/2026-12-24-recommendation-approval.md`, task T60 (self-review FE). Branch
`feature/recommendation-approval-v3-fe-recommendation`. Scan range: `635ad3cbfe..8b61aadb69` (T52 to T59 and T91).
The reviewer is the builder (self-review, FE holder): a self-review never closes the CODE gate; T61 hands off to the
cross-family CODE review.

Scope: apps/web/src/features/forecast/recommendation/components, apps/web/src/features/forecast/recommendation/recommendation-batch.ts, apps/web/src/features/forecast/recommendation/recommendation-reject-form.schema.ts, apps/web/src/features/forecast/components/forecast-print.ts, apps/web/src/features/forecast/rm, apps/web/src/features/forecast/discontinue, apps/web/src/features/prodev, apps/web/src/components/signature
Skill: frontend-security-review

Findings: none
Remediation: none needed
Re-review: `bun run check:security -- --base 635ad3cbfe --head HEAD` (evidence commit 545f31e2b5) printed `security-quality: PASS (108 changed files, 1 security scope(s))`, exit 0.
Re-review: after the CODE review r1 fixes (T61, commit `bfa63f24f9`), self-review of the changed controls: no finding. Act-as now disables the four signed actions in the panel and the Sheet (UX only; the API stays the authority). A request that left keeps its first body and key, and the actor and act-as session are still checked before each send. The old per-WO approve and correction open only for an unfinished legacy unit. The report query of the Discontinue CSV copies only the fields of the strict contract. The new link "Buka" takes a server unit key and typed search values, and shows only for the read key of its screen. The shared signature preview keeps `safeSignatureSrc`. No token, storage, redirect, `VITE_` variable, or raw HTML changed. `bun run check:security -- --base 635ad3cbfe --head HEAD` (code commit `bfa63f24f9`) printed `security-quality: PASS (115 changed files, 1 security scope(s))`, exit 0.
Re-review: after the CODE review r2 fixes (T61, commit `f91b211157`), self-review of the changed controls: no finding. The signed dialogs now also hold confirm and resend when an act-as session starts after they opened (UX only; the API stays the authority). Each unit with a request in flight uses its own attempt slot, and a held attempt keeps its key, payload, and identity. The Sheet selection is sorted by the server order and a unit that left the list is not sent. No token, storage, redirect, `VITE_` variable, raw HTML, or request field changed; the Prodev period picker and the "Buka" close only change what the screen shows. `bun run check:security -- --base 635ad3cbfe --head HEAD` (code commit `f91b211157`) printed `security-quality: PASS (115 changed files, 1 security scope(s))`, exit 0.
Re-review: after the CODE review r3 fixes (T61, commit `9c8a29a4cc`), self-review of the changed controls: no finding. The attempt slots are now one for each unit key, each kept in component memory and checked by the same identity guard, so a held request still keeps its key, payload, and session check. The Sheet keeps a per-unit verdict and sends only units that the newest read still lists as eligible. The Prodev selection empties on every period change. No token, storage, redirect, `VITE_` variable, raw HTML, or request field changed. `bun run check:security -- --base 635ad3cbfe --head HEAD` (code commit `9c8a29a4cc`) printed `security-quality: PASS (116 changed files, 1 security scope(s))`, exit 0.
Re-review: after the CODE review r4 fixes (T61, commit `1fbca26d7e`), self-review of the changed controls: no finding. The Sheet now stores the newest row and read time of each selected unit, so an action never uses an older row or fingerprint; the warning after a saved request keeps its own unit in component state. No token, storage, redirect, `VITE_` variable, raw HTML, or request field changed. `bun run check:security -- --base 635ad3cbfe --head HEAD` (code commit `1fbca26d7e`) printed `security-quality: PASS (117 changed files, 1 security scope(s))`, exit 0.
Re-review: after the CODE review r5 fixes (T61, commit `e934947759`), self-review of the changed controls: no finding. The custom refresh-warning state of the unit panel is removed: a failed refresh shows the standard error state of the unit query, and "Coba Lagi" reads that unit again. This removes code and adds no request, field, or permission check. The Sheet keeps no page time; the server still refuses a stale fingerprint. No token, storage, redirect, `VITE_` variable, or raw HTML changed. `bun run check:security -- --base 635ad3cbfe --head HEAD` (code commit `e934947759`) printed `security-quality: PASS (117 changed files, 1 security scope(s))`, exit 0.
Re-review: after the report Priority item (ARC, commit `8b1eeef4cf`, contract commit `e221ee993a`), self-review of the changed controls: no finding. The RM CSV, the RM print, and the Discontinue material report now send the optional `priority` filter that the contract accepts (`PRIORITY` or `NON_PRIORITY`, an enum from `@erp/shared`); the request schema parses it and the key is absent without a filter. The Priority column joins the group-only RM report columns. A print filtered by Priority is a partial print and shows the sign-off note. The server still applies the filter and the permission check. No token, storage, redirect, `VITE_` variable, or raw HTML changed; the print text comes from fixed labels. `bun run check:security -- --base 635ad3cbfe --head HEAD` (code commit `8b1eeef4cf`) printed `security-quality: PASS (125 changed files, 1 security scope(s))`, exit 0.

Status: PASS

## Entry points reviewed: 58 production files

The track adds the Recommendation components (unit panel, five dialogs, Sheet "Persetujuan Bulan", result, history and
Draft PO tabs), the Priority controls, the print source of the new unit, and the legacy-closed refresh. It adds no route
file, no `package.json` change, and no `VITE_*` value (`git diff --name-only 635ad3cbfe..HEAD -- apps/web/src/app apps/web/src/lib apps/web/src/hooks apps/web/package.json` is empty).
The backend routes come from the be-basis track (merged in the fork): the route-side items stay "verify after merge" for
the whole-branch CODE review.

| Component or hook | Service (fe-basis) | Backend route and permission (api.md) |
| --- | --- | --- |
| `RecommendationUnitPanel` (`useRecommendationUnit`) | `recommendation.service.unit` | `GET /forecast/recommendation/unit`, any of the four keys |
| `RecommendationDraftPoTab`, `RecommendationHistoryTab` | `draftPos`, `history` | `GET .../unit/draft-pos`, `.../unit/history`, same keys |
| `RecommendationSubmitDialog` | `submit` | `POST /forecast/recommendation/submit`, `forecast:rm:submit` + `forbidActAs` |
| `RecommendationReviseDialog` | `revise` | `POST .../revise`, `forecast:rm:submit` |
| `RecommendationRejectDialog` | `reject` | `POST .../reject`, `forecast:rm:approve` + `forbidActAs` |
| `RecommendationConfirmEmptyDialog` | `confirmEmpty` | `POST .../confirm-empty`, `forecast:rm:approve` + `forbidActAs` |
| `RecommendationApproveDialog` | `recommendation-approval.service` `preview`, `approve` | `POST /purchase/po/recommendation-approval/preview` and `/approve`, `forecast:rm:approve` (+ `forbidActAs` on approve) |
| `RecommendationMonthSheet` (`useRecommendationUnits`) | `units` | `GET .../units`, `forecast:rm:approve` |
| `PriorityMenu` (`useActionRecommendationPriority`) | `setWorkOrderPriority` | `PATCH .../work-orders/priority`, `forecast:rm:submit` (no key by contract, api.md:77) |
| Legacy actions (`useRefreshAfterLegacyClosed`, sign-off hooks) | unchanged services | unchanged routes; only the 409 `RECOMMENDATION_LEGACY_CLOSED` refresh is new |
| Print builders (`resolvePrintSignOff`, three `render*Print`) | none (browser HTML) | none |

## Checklist

1. Authorization (FS01):
   - The Sheet button and the Sheet dialogs sit behind `has(PERMISSIONS.forecastRm.approve)`, evaluated after all hooks, so the
     component renders nothing without the key (`recommendation-sheet.tsx:180`). The open state can only come from the button.
   - Panel buttons come from `recommendationPanelButtons` with `canSubmit` and `canApprove` read from the registry keys
     (`recommendation-unit-panel.tsx`, `recommendation-unit-actions.ts`). `PriorityMenu` wraps its body in
     `<Can perm={PERMISSIONS.forecastRm.submit}>`, so a reader without the key sends no unit read for the menu.
   - `TotalPurchaseLink` and the PO links of the Draft PO tab, the result, and the PO cells show only for the holder of the
     read key (`PO_READ_KEY`, `total-purchase-link.tsx`); other users see plain text. These are UX only; the PO routes keep their own guards.
   - Every key comes from `PERMISSIONS` (`@/shared/permissions`). No raw key string. No new super-admin logic.
   - No route file changed, so the route guards and sidebar entries of the three screens stay as before. The server is the boundary: it
     checks the key, the stage, and the scope on every write (verify after merge, whole-branch CODE review).
2. Tokens and session (FS02, FA07): no added line in the range matches `localStorage`, `sessionStorage`, `console.`,
   `import.meta.env`, or `fetch(`. No token, user, or signature data goes to a URL, a log, or a query key.
3. Transport (FS07, FS08, FD03, FA02): all calls go through the fe-basis services and `apiFetch`. No new `fetch`, no
   component-level refresh call, no change to the 401, 403, or 429 handling. `useRefreshAfterLegacyClosed` reads again after a
   409 and never retries the write.
4. Env and bundle (FS05): no new `VITE_*` value.
5. Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or `new Function` in the range. Server text (labels, supplier
   names, reject notes, PO numbers, item rows) renders as React text children.
   - Print: `emptyNote` goes through `escape` in `forecast-print.ts`. The signature boxes use `renderSignatureBlock`, which
     escapes title, name, date, and note with `escapeHtml`. The image source passes `safeSignatureSrc(box.imageUrl, origin)` and then `escapeHtml`
     (`print-signature.ts:117-123`). `resolvePrintSignOff` only maps fields of the unit read into the existing view; it adds no raw
     string to the HTML. The three print builders keep `emptyText` as a fixed string or `EMPTY_CONFIRMED_NOTE`.
   - `RecommendationSignaturePreview` shows the own signature through `safeSignatureSrc`.
   - Links: `Link` with `params={{ slug }}` encodes the slug. The `/me` link and the `/purchase/po` link have fixed targets; `totalPurchaseSearch` builds the search from the numeric
     period and a fixed category map. No `target="_blank"` link in the range.
6. Redirects (FS04): no `window.location`, `navigate(`, or redirect from a search param in the range.
7. Errors (FS06): refusals show `recommendationErrorMessage` (backend text or a fixed Indonesian message) in an Alert or a toast.
   `details` are read only through the shared detail schemas. No `error.stack`, no object dump.
8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12):
   - The bodies carry what the client read as preconditions: `fingerprint`, `lifecycle_id`, `maker_sign_off_id`,
     `approver_sign_off_id`, `expected_version`. They are never an authority: no owner, role, stage, status, total, or Draft PO count goes
     to the API as a decision. `buildApproveBatch` copies four fields of the unit (`bodyUnit`), so an extra field of a row never reaches the wire.
   - The Setujui batch is rebuilt from the rows of the dialog; the preview and the send use the same `entries`. The server re-checks stage,
     fingerprint, sign-off id, and the batch bounds under the unit locks. The 200-unit and 2000-WO bounds in `recommendation-batch.ts` are
     UX; the server answers `RECOMMENDATION_BATCH_TOO_LARGE`.
   - Double submit (FS10): each signed dialog mounts only while open and takes one `useRecommendationDialogKey(true)`. `send` passes that key
     to `outcome.submit`. The approve dialog keeps the key when the grouping choice or the month scope changes the payload; this stays
     safe because a 4xx rolls back with no key row (the fe-basis T21 analysis, flow.md:121-124). `confirmDisabled` and `isSaving` are UX; the server key is the guard.
   - Lost answer (FS12): `RecommendationCommandDialog` switches to the uncertain view, offers "Periksa Data" and "Kirim Ulang" only, and "Kirim Ulang"
     calls `outcome.resend` (same key, same payload). Closing an uncertain dialog needs a `ConfirmDialog` and `outcome.discard()`. The attempt slot belongs to the
     host (unit panel or Sheet), so a closed dialog never drops a running request; "Buka Dialog" reopens it over the held attempt.
     The Reject form is `readOnly` while uncertain.
   - Destructive actions (Tolak, Mulai Revisi) go through a dialog with an explicit confirm button; the close of an uncertain dialog uses `ConfirmDialog` (FF08).
   - Priority write: no `idempotency_key` by contract (api.md:77); the row versions (`expected_version`) guard it, `save.isPending` blocks a second
     call from the same menu, and the gate (`priorityGate`) is UX only.
   - Query keys, search params, and links hold the unit (kind, key, month, year), filters, cursors, and slugs only (FS11). No name, email, or
     address goes to a URL.
9. Uploads and downloads: none (the signature upload stays in `/me`).
10. Dependencies: no `package.json` or `bun.lock` change in the range, so `check:audit` does not apply.

### Notes, not findings

- `PriorityMenuBody` calls `useRecommendationUnit(unit)` in every row menu. Rows of one screen share one unit key, so TanStack Query
  merges them into one request (no HTTP N+1, FD06).
- `PO_READ_KEY[row.po_category]` is a plain record lookup on a server enum. A new category would hide a link, never show one (UX only).

### Coverage (owasp.md)
- Idempotency: checked; one key per dialog open (FS10), the uncertain state keeps the key and payload (FS12), the resend uses the held attempt. The Priority write has no key by contract and uses row versions. A disabled button is not the guard.
- Race conditions: n/a in the browser; the server guards with the unit locks and the key row. The slot is claimed before the send, so two mounted hosts cannot send one command with two keys.
- N+1: not found; no API call per row or in a loop (FD06). The Sheet and "Setujui Semua yang Siap" read server pages with `useInfiniteQuery`; the per-row Priority menus share one unit read.
- A01 Access control / API1 / API5 / API7: the backend `requirePerm` is the boundary; the UI layers (`has`, `<Can>`, read-key links) are UX. Route-side items "verify after merge".
- A02 Misconfiguration / API8: n/a; no config, env, or header change.
- A03 Supply chain: no dependency change.
- A04 Cryptography: n/a; no secret in the bundle.
- A05 Injection: not found; React text children, escaped print HTML with `safeSignatureSrc`, encoded route params, no `eval`.
- A06 Insecure design / API6: checked; the client sends read ids as preconditions only; the server classifies and refuses.
- A07 Authentication / API2: no change to tokens, refresh, or session.
- A08 Integrity: no authority field in a request; the batch body copies four unit fields.
- A09 Logging: no `console.*`, no token or body in a log.
- A10 SSRF: n/a in the browser.

## Verification of this checkpoint

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`: exit 0.
- Vitest UI project, `src/test/forecast/recommendation` and `src/test/components/signature`: 13 files, 353 tests pass.
- Vitest UI project, `src/test/forecast/rm`, `src/test/prodev`, `src/test/forecast/discontinue`: 50 files, 546 tests pass.
- Vitest logic project, the same four folders plus `src/test/forecast/recommendation`: 80 files, 873 tests pass.

Re-review (integration, 2026-12-26, orchestrator ARC): branch head `4774048336`, after the merge phase fixes (combined CODE review r1–r3), the T85 fixes (CODE branch review r1–r7, APPROVED), fix4, fix5, and fix6. `bun run check:security -- --base 09618ab147 --head HEAD`: exit 0, `security-quality: PASS (611 changed files, 2 security scope(s))`. From the T73 merge `5df6da3e8d` to `4774048336` no route file, permission key, or migration changed; each CODE round rated security findings, and none stays open.
