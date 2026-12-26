# Frontend security review: Recommendation approval, fe-purchase track (T66)

Plan: `docs/plans/2026-12-24-recommendation-approval.md`, task T66 (self-review FE). Branch
`feature/recommendation-approval-v3-fe-purchase`. Scan range: the fe-purchase commits `635ad3cbfe..HEAD` (T62, T63, T65).
The reviewer is the builder (self-review, FE holder): a self-review never closes the CODE gate; T67 hands the track to the
cross-family CODE review.

Scope: apps/web/src/features/purchase/po, apps/web/src/app/(application)/purchase/po
Skill: frontend-security-review

## Entry points reviewed: 19 production files

| Screen or action | Component → hook → service | Backend route and permission key (api.md) |
| --- | --- | --- |
| Route guard of `/purchase/po` | `requireWorkOrderTabOrListCategory` (`candidates.tab-guard.ts`) → `woTabCategories` (`candidates.access.ts`) | none (UX layer); the list read below is the boundary |
| Tab Kebutuhan WO (read-only totals) | `PurchaseOrderCandidatesCard` → `candidatesQueries.list` → `candidates.service` | `GET /purchase/po/candidates/<category>`: any of `forecast:rm:submit`, `forecast:rm:approve`, `purchase:po:<category>:candidate-approve`, `…:candidate-correction` (api.md:248). Route side: verify after merge (the be-legacy track changes `candidates.route.ts:56,63,70`; today they still hold `…:read`) |
| Approvers boxes and print signatures | `CandidatesApprovers`, `candidatesApproversQueries` | `GET …/<category>/approvers`, `purchase:po:<category>:read` (api.md:250); the card sends no request without the read key |
| Supplier compare dialog, "Tambah ke PO" | `RmSupplierCompareDialog` → `useActionAddRmCandidateToPo` | `GET …/:item_id/suppliers` (read key), `POST …/:item_id/add-to-draft` (write key); 409 `RECOMMENDATION_LEGACY_CLOSED` for a finished legacy unit |
| WO approve, correction save, correction delete | `CandidateWorkOrderPanel` → `useActionApproveCandidateWorkOrder`, `useFormCandidateCorrection`, `useActionDeleteCandidateCorrection` | `…/work-order/approve` (`candidate-approve` + `forbidActAs`), `PUT` and `DELETE …/correction` (`candidate-correction`); 409 `RECOMMENDATION_FLOW_UNIT` and 409 `RECOMMENDATION_LEGACY_CLOSED` |
| Bulk WO approve | `useDraftBulkApprove` → `candidateBulkCandidate` | `POST …/work-order/approve-bulk` (`candidate-approve` + `forbidActAs`); a new-flow row is not sent |
| PO detail "Sumber" column | `PurchaseOrderLinesTable` (display only) | `GET /purchase/po/:slug`, `recommendation_lines` in the response |
| Hapus Draf with reason | `PoDeleteDraftDialog` → `useFormPurchaseOrder().remove`, `probeDraft` → `po.service.deleteDraft`, `detail` | `DELETE /purchase/po/:slug`, `purchase:po:<category>:delete`; `reason` required by the service for a draft with a Recommendation line (api.md:230, BR17). Route side: verify after merge |

## Checklist

1. Authorization (FS01):
   - Route `beforeLoad` (`candidates.tab-guard.ts:28-42`) keeps the existing guard for every tab but `wo`. For `wo` it
     uses the picker of `woTabCategories`. A category outside the picker answers 403, a URL with no category goes to the
     first picker category, and a token with no category lands on the Draf tab under its own guard. The redirect target is
     the fixed path `/purchase/po` with the search object that `validateSearch` already parsed (no free URL, FS04).
   - Component layer: the tab, the "Buat PO dari WO" menu item, the list, and the "Tambah ke PO" button follow the same
     picker or the read and write keys. `<Can>` wraps the WO approve, correction, and bulk controls (unchanged).
     The sidebar entry did not change.
   - All permission keys come from `PERMISSIONS` (`candidates.access.ts:1-14`); no raw string. No new super-admin logic:
     `auth.isSuperAdmin` comes from `purchaseOrderCapabilityAuth`, the same source as the existing guard.
   - The access helpers are UX only and say so. The backend answers the truth: `RmCandidatesList` shows the
     "Anda tidak punya akses" Alert on a 403 and offers no retry (`candidates-list.tsx`).
   - Route side: the key set of the list read (Forecast keys, candidate keys) is in api.md:248. It is planned in the
     be-legacy track. The picker (candidate key AND read key for an old holder) matches that table and the supplier lookup
     that needs the read key. Verify after merge (T68, the whole-branch CODE review).
2. Tokens and session (FS02, FA07): no added line in the range matches `localStorage`, `sessionStorage`, `console.`,
   `import.meta.env`, or `fetch(`. No token, user, or sign-off data goes to a URL, a log, or a query key.
3. Transport (FS07, FS08, FD03, FA02): every call goes through a service and `apiFetch`. `deleteDraft` now passes
   `throwOnUnknownOutcome: true`, so a lost answer reaches the dialog as `ApiOutcomeUnknownError` (DS-M07). No new
   `fetch`, no per-component refresh, no change to the 401, 403, or 429 handling. The 409 `RECOMMENDATION_LEGACY_CLOSED`
   path refreshes the candidate and PO queries once and retries nothing.
4. Env and bundle (FS05): no new `VITE_*` value.
5. Rendering (FS03): no `dangerouslySetInnerHTML`, no print builder change, no `href` or `src` built from user data, no
   `eval`. The "Sumber" column renders `source_units[].label` and the Priority label as React text nodes (escaped). The
   Priority label comes from a fixed map.
6. Redirects (FS04): the only redirects are the two in `candidates.tab-guard.ts`; both build the target from a constant
   path and the validated search object. No `next` value and no `window.location`. `navigate({ to: listRoute })` after a
   delete uses a constant route map by category.
7. Errors (FS06): no `error.stack`. `candidateActionErrorMessage` and `addToDraftErrorMessage` return a fixed Indonesian
   text for a closed legacy unit or a 409, else the backend `ApiClientError.message`. The delete dialog shows a generic
   text for an unknown error.
8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12):
   - `work_order_flow`, `has_recommendation_lines`, and `recommendation_lines` only change what the screen shows
     (hide old actions, require a reason in the form, add a column). Each is a hint: the server refuses an old action for
     a new-flow unit (409 `RECOMMENDATION_FLOW_UNIT`) and refuses a delete with no reason (400). The delete body holds
     `expected_version` (a precondition) and the trimmed `reason`; no owner, status, or total is sent as an authority.
     `Request…DeleteSchema` is `.strict()` and the body has no other field.
   - Idempotency: the delete request schema has no `idempotency_key`, so FS10 does not apply to it. FS12 holds in the
     dialog: after a lost answer the form is read-only, "Kirim Ulang" resends the first body unchanged (same
     `expected_version` and `reason`), and "Periksa Data" reads the draft (`probeDraft`) before any new attempt. A 404 on
     the resend means the first request committed and shows "Draft sudah dihapus". A 404 never unlocks a second delete.
     A 409 clears the attempt, refreshes the PO, and asks the user to look again.
   - A disabled button is not the double-submit guard: `busy` also blocks the second click; the server version check
     (`expected_version`) is the guard.
   - "Hapus Draf" goes through a dialog with `ConfirmDialog` on closing an uncertain state (FF08). The control shows only
     for a draft with the delete key (`isDraft && canDelete`).
   - Search params and query keys hold category, status, scope, ids, and slugs only (FS11). No name or personal data.
   - HTTP N+1 (FD06): none. The totals list is one query; the approvers query is skipped without the read key.
9. Uploads and downloads: none.
10. Dependencies: no `package.json` or `bun.lock` change in the range, so `check:audit` does not apply.

### Coverage (owasp.md)
- Idempotency: checked; the delete has no key by contract and is safe to resend with the same body (a second delete of a
  committed draft answers 404, which the dialog reads as done). The uncertain state keeps the body (FS12).
- Race conditions: n/a in the browser; the server guards with `expected_version` and the unit locks.
- N+1: not found; no API call per row or in a loop (FD06).
- A01 Access control / API1 / API5: the backend `requirePerm` is the boundary; the UI layers are UX only; route-side rows
  are "verify after merge" (the list read key set and the delete reason rule).
- A02 Misconfiguration / API8: n/a; no config, env, or header change.
- A03 Supply chain: no dependency change.
- A04 Cryptography: n/a; the track adds no key and no secret.
- A05 Injection: not found; no HTML rendering, no `eval`, no URL built from user data.
- A06 Insecure design / API6: checked; every flag from the wire is a hint, the server refuses the same actions.
- A07 Authentication / API2: no change to tokens, refresh, or session.
- A08 Data integrity: checked; the `reason` is trimmed, limited to 500 characters in the form, and the schema limit is the
  same; the response of `deleteDraft` keeps its fixed shape.
- A09 Logging and alerting: n/a for the web; no `console` call added.
- A10 Exceptional conditions: checked; a lost answer stays uncertain, a 404 after a resend means done, a probe failure
  shows a message and keeps the dialog.
- API3 Object properties: checked; the strict shared request DTO.
- API4 Resource consumption: n/a; no new list or loop.
- API9 Inventory: the client calls match api.md:230 and api.md:248-250.
- API10 Third-party APIs: n/a.

## Verification

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`: exit 0.
- `bun run --cwd apps/web test:logic src/test/purchase/po`: `Test Files 81 passed (81)`, `Tests 978 passed (978)`, exit 0.
- `bun run --cwd apps/web test:ui src/test/purchase/po`: `Test Files 78 passed (78)`, `Tests 980 passed (980)`, exit 0.

Findings: none
Remediation: none needed
Re-review: no finding to fix. Scan of the committed range, `bun run check:security -- --base 635ad3cbfe --head HEAD` (exit 0): `security-quality: PASS (36 changed files, 1 security scope(s))`
Re-review: T67 r1 fixes (commit 7eed321dad, range `635ad3cbfe..7eed321dad`): the candidates and approvers caches are dropped on login, logout, and the cross-tab signal (FS02) and never render without the PO read key; the WO approve is refused in the UI under act-as (FS12); the delete attempt carries the confirming identity and checks it before each send (FS12); a lost "Tambah ke PO" and a lost delete keep their first key and body until an answer proves the result (FS10, FS12). No new storage, redirect, `VITE_*` value, HTML rendering, or dependency. Scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` (exit 0): `security-quality: PASS (53 changed files, 1 security scope(s))`
Re-review: T67 r2 fixes (commit 14a86e1420, range `635ad3cbfe..14a86e1420`): the delete attempt is bound to the PO slug of the confirmation, and the send, resend, check, and cache eviction use that slug only (FS12, IDOR across a moving detail); an answer without a body never proves the result; the confirmation sends the detail that the screen shows; the "Tambah ke PO" attempt sits on the page, "Kirim Ulang" needs the read and the write access and stops after a 403 of the supplier read (FS01, R37), and the shared bulk dialog refuses act-as for every caller (FS12). No new storage, redirect, `VITE_*` value, HTML rendering, or dependency. Scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` (exit 0): `security-quality: PASS (58 changed files, 1 security scope(s))`
Re-review: T67 r3 simplification (commit 3f169f8c37, range `635ad3cbfe..3f169f8c37`): the page-level attempt holders of r1 and r2 are removed; both dialogs use the standard outcome layer and the attempt lasts as long as its dialog. The slug, version, and reason of Hapus Draf and the payload and key of Tambah ke PO are captured once at the confirmation and are the only source of a send and a resend (FS12, IDOR across a moving detail). "Kirim Ulang" reads the access right before the request leaves (FS01, R37). Only a 404 of the PO domain proves a deletion; a route-layer 404 does not. The dialog adds no observer that changes the options of the shared detail query. No new storage, redirect, `VITE_*` value, HTML rendering, or dependency; `auth.cross-tab.ts` keeps its candidates reset from r1. Scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` (exit 0): `security-quality: PASS (58 changed files, 1 security scope(s))`
Re-review: T67 r4 fixes (commit c2f5af5a24, range `635ad3cbfe..c2f5af5a24`): a DELETE that waited for the network leaves only while its dialog is mounted, and a late success navigates nowhere and evicts the cached detail of the confirmed PO (FS12, IDOR across a moving detail). A generic `VALIDATION_ERROR` no longer ends the unknown state of a delete, and a route-layer 404 on the resend keeps it open. "Tambah ke PO" and Hapus Draf read the live access right before every physical send, also the resend after a token refresh, and a refusal keeps the key and body (FS01, R37). The user cannot close the "Tambah ke PO" sheet while a send runs. No new storage, redirect, `VITE_*` value, HTML rendering, or dependency. Scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` (exit 0): `security-quality: PASS (60 changed files, 1 security scope(s))`
Re-review: T67 r5 fixes (commit a8b80524c3, range `635ad3cbfe..a8b80524c3`): the access guard of "Tambah ke PO" reads the category and the RM of the attempt, not the row on screen, before the first POST and before every physical repeat (FS01, R37). A 403 of the supplier read is recorded per category and RM when the answer arrives, and stays until a read of that RM succeeds. The attempt of a sheet that was forced closed ends with its send, so another WO never inherits it (FS12). A 404 of the PO domain on a delete send invalidates the lists and evicts the cached detail of the confirmed PO even when the dialog is gone (FD05). No new storage, redirect, `VITE_*` value, HTML rendering, or dependency. Scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` (exit 0): `security-quality: PASS (60 changed files, 1 security scope(s))`
Re-review: T67 r6 fixes (commit b9435bc14a, range `635ad3cbfe..b9435bc14a`): an access refusal before the first "Tambah ke PO" or Hapus Draf request leaves is a clean refusal: nothing was sent, the form unlocks, and no resend of an old payload is offered after the access returns (FS12, R37, FS01). A refusal of a resend keeps the unknown attempt. The delete hook owns the cleanup of a draft that is proved gone: one invalidation per answer, and the cached detail of the confirmed PO leaves at once when the dialog is gone, or when the hook goes away (FD05). No new storage, redirect, `VITE_*` value, HTML rendering, or dependency. Scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` (exit 0): `security-quality: PASS (60 changed files, 1 security scope(s))`
Re-review: T67 r7 fix (commit 7a5e6446dd, range `635ad3cbfe..7a5e6446dd`): a draft that an answer proved gone (a success, a 404 of the PO domain, or a probe) is marked gone in the query client at once, and the loaders of the detail and the edit route refuse a marked slug with the 404 of the PO domain, so a browser back never serves the deleted draft from the cache (FD05). The mark lives in a `WeakMap` keyed by the query client: it holds slugs only, no token, no personal data, and no browser storage. The cached detail still leaves with the dialog or the hook. No new storage, redirect, `VITE_*` value, HTML rendering, or dependency. Scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` (exit 0): `security-quality: PASS (63 changed files, 1 security scope(s))`
Re-review: T67 r8 low fixes (commit a0ccba97d4, range `635ad3cbfe..a0ccba97d4`): the mark of a draft that an answer proved gone is an entry of the TanStack Query cache under the PO root (slug only, no token, no personal data, no browser storage); the "Coba lagi" of the route boundary resets that root and so clears it, and it leaves with the old detail when the dialog or the hook goes away (FA06, FD05). The detail route loader reads through `query` like the edit route. A router test with a history of edit then detail shows that a browser back does not render the form of the deleted draft. No new storage, redirect, `VITE_*` value, HTML rendering, or dependency. Scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` (exit 0): `security-quality: PASS (63 changed files, 1 security scope(s))`
Re-review: ARC item, null Kandidat WO prices (commits e713e68952 contract cherry-pick and 0ed2894f95, range `635ad3cbfe..0ed2894f95`): the four price fields of a Kandidat WO row are nullable (null means hidden, the token has no PO read key). The Purchase screens show `-` in Harga/Unit, Estimasi, and the print, keep the row in the list, add the row to no total, and open the Detail sheet without the price estimate. The screens never show 0 for a hidden price and never infer a price from a null. The null case adds no storage, redirect, `VITE_*` value, HTML rendering of unescaped input (the print cell is the literal `-`), or dependency. Scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` (exit 0): `security-quality: PASS (70 changed files, 1 security scope(s))`
Status: PASS

Re-review (integration, 2026-12-26, orchestrator ARC): branch head `4774048336`, after the merge phase fixes (combined CODE review r1–r3), the T85 fixes (CODE branch review r1–r7, APPROVED), fix4, fix5, and fix6. `bun run check:security -- --base 09618ab147 --head HEAD`: exit 0, `security-quality: PASS (611 changed files, 2 security scope(s))`. From the T73 merge `5df6da3e8d` to `4774048336` no route file, permission key, or migration changed; each CODE round rated security findings, and none stays open.
