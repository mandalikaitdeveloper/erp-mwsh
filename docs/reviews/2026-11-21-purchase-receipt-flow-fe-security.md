# Frontend security evidence — purchase-receipt-flow (fe track, T10–T14)

Skill: frontend-security-review
Scope: `git diff cb8344277..HEAD -- apps/web` (fork SHA to `91291f5b2`): `apps/web/src/features/purchase/tracking`, `apps/web/src/features/purchase/po`, `apps/web/src/features/qc/handover`, `apps/web/src/features/qc/incoming/components/po-qc-coverage.tsx`
Findings: 3 (0 high, 1 medium, 2 low); all fixed: F-REJ-2 and F-HOV-1 in `9a12415d1`, F-REJ-1 in `ac70a5a63`
Remediation: F-REJ-2 and F-HOV-1 applied in `9a12415d1`; F-REJ-1 applied in `ac70a5a63` (`canFollowUpReject` reads the server flag `viewer_can_follow_up` of contract `4fe441b74`; AC21 test first); every fix test-first
Re-review: after merge, the orchestrator verified the three route-side items (`requirePerm` of the two routes, BR16 in the server, the 422 `HANDOVER_DESTINATION_*` codes) at `c3ad40768`. Continuation 2 at `ac70a5a63`: gate exit 0 (3388 logic tests), `test:ui src/test/purchase src/test/qc` exit 0 (822 tests), verify-greps exit 0, `check:parity` exit 0, no new finding. Fix dispatch at `9a12415d1`: gate exit 0, `test:ui src/test/purchase src/test/qc` exit 0 (821 tests), verify-greps exit 0, `check:parity` exit 0, no new finding. After the `be` merge the orchestrator verified the three route-side items on the merged branch (`feature/purchase-order-tracking` at `c3ad40768`); see "Re-review after merge". The whole-branch CODE review against the real routes is a separate gate
Status: PASS

## Frontend Security Review — purchase receipt flow (fe)

The change adds two command mutations (Tandai Tiba arrival, Tindak Lanjut REJECT), a QC-picked destination at Penyerahan RM, and removes the PO destination field and the "Catat Kedatangan" entry. It adds no route, no storage, no redirect, no env value, no dependency, and no `dangerouslySetInnerHTML`. The backend routes do not exist in this worktree: every route-side item is marked "verify after merge".

Entry points reviewed: 5

- Tracking → Tandai Tiba dialog → `useFormTrackingArrival` → `tracking.arrival` → `POST /purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival`. The dialog shows only with the tracking write grant (live `capabilities`), the category `receive` key, and `qc:incoming:create`. The body holds the form fields, the shipment revision, and the hook key. The server sets `shipped_on`, the items, and the allocation; the web sends none of them.
- PO detail → Tindak Lanjut REJECT dialog → `useFormRejectFollowup` → `po.decideRejectFollowup` → `POST /purchase/po/:slug/reject-followups/:followupSlug`. The action shows when the server flag `viewer_can_follow_up` is true on a PENDING row.
- Penyerahan RM editor → `useHandoverDestinationOptions` → warehouse list reads, then the existing `POST` and `PATCH /qc/handover`. The destination is a user pick; the options follow the lots.
- PO wizard → `toPurchaseOrderRequest`: the payload no longer carries `destination_warehouse_slug`. A line price fill changed (F4).
- QC incoming list and detail, PO coverage: read-only rendering of nullable destinations and the four quantities.

### Re-review after merge

The orchestrator verified the three "verify after merge" items on the merged branch (`feature/purchase-order-tracking` at `c3ad40768`). No new finding.

1. **`requirePerm` of the two routes: verified.**
   - `POST /purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` has `requirePerm(purchase.trackingRead)` and `requirePerm(purchase.trackingWrite)` (`apps/api/src/modules/application/purchase/tracking/tracking.route.ts:92-99`).
   - `POST /purchase/po/:slug/reject-followups/:followupSlug` has `requireAnyPerm` (order keys) and `forbidActAs` (`apps/api/src/modules/application/purchase/po/reject-followup/reject-followup.route.ts:14-21`).
2. **BR16 in the server: verified.** `reject-followup.service.ts` throws `ForbiddenError` for the QC decider. The tests "AC10 and AC21: who may follow up" in `apps/api/src/test/purchase/po/po.reject-followup.test.ts` cover it.
3. **The 422 codes: verified.**
   - `HANDOVER_DESTINATION_INVALID` comes from `handover.service.ts`; `HANDOVER_DESTINATION_FG_ITEM` comes from `qc/handover/internal/fg-pair.shared.ts`.
   - The test `apps/api/src/test/qc/handover/handover.destination.test.ts:154` asserts status 422.
   - The editor maps the prefix `HANDOVER_DESTINATION_` to the field (`handover-editor.tsx:178-179`).

### Findings

1. **F-REJ-1 (medium, FIXED `ac70a5a63`) — the web could not hide "Tindak lanjut" from the user who made the QC decision (AC21, BR16).** `ResponsePurchaseRejectFollowupSchema` carries no QC decision actor, and the PO has no viewer flag. `canFollowUpReject(row, canOrder)` (`po-reject-followup.ts`) shows the action for every holder of the order key on a PENDING row. The visibility check is UX only; the API 403 is the boundary, and the dialog maps that 403 to an `Alert`. Impact: a decider sees an action that always fails; no data or authority leaks from the web. The separation of duties holds only if the backend enforces BR16 (verify after merge, backend `S14`).
   - Fix applied: the contract adds the server-computed `viewer_can_follow_up` (true only for a PENDING row, a viewer with the category order key, and a viewer who did not make the QC decision). `canFollowUpReject(row)` reads it, with a status check against a stale flag; the section no longer reads the permission key. Tests (failing first): `po-reject-followup.test.ts`, `po-receipt-flow.test.tsx` (AC21: the decider sees no action, another order-key holder sees it, DONE and VOIDED rows show none). The 403 Alert stays as the fallback. The server check of BR16 is verified after the merge.
2. **F-REJ-2 (low, FIXED `9a12415d1`) — the reject follow-up key is not released on `IDEMPOTENCY_CONFLICT`.** `useFormRejectFollowup` reuses `useDecisionIdempotencyKey`, which renews the key on a payload change, on success, and when the dialog opens again. The tracking commands release the key on a 409 `IDEMPOTENCY_CONFLICT` (`useCommandKey`). A 409 conflict on the follow-up shows the "Muat ulang" alert, and the reload closes the dialog, so the next open renews the key. Impact: none in the normal path; a user who stays in the dialog and retries the same payload resends the same key and gets the same 409.
   - Fix applied: `useFormRejectFollowup` calls `reset()` in `onError` on a 409 with code `IDEMPOTENCY_CONFLICT`; another 409 keeps the key. Tests (failing first): `use.po-reject-followup.test.tsx`.
3. **F-HOV-1 (low, FIXED `9a12415d1`) — the destination "carried" option can offer a destination that the lot rule refuses.** `handoverDestinationOptions` keeps the destination of a saved document or a pre-release lot selectable even when it is an FG warehouse and a lot is not a paired "Kertas Tester". The editor checks the pick against the options only, so the carried FG destination passes the client check. The API refuses it (BR8, AB4, 422 `HANDOVER_DESTINATION_*`) and the editor shows the server error on the field. Impact: a wasted request, no stock movement.
   - Fix applied: with known warehouse lists, the carried destination is offered only when the STANDARD RM list holds it, or the FG list holds it while every lot is a paired tester (`handoverDestinationOptions`); without the warehouse read key the lists are unknown and the carried value stays, and the API decides. A 422 with code `HANDOVER_DESTINATION_*` now shows at the `destination_warehouse_slug` field (a detail path was already mapped). Tests (failing first): `handover-forms.test.ts`, `handover-editor.test.tsx`. The real 422 code is verified after the `be` merge.

### Coverage (owasp.md)
- Idempotency: found, F-REJ-2 low (fixed). Tandai Tiba: one key per dialog open (opening renews it, the same payload reuses it, a changed payload or a success renews it, 409 `IDEMPOTENCY_CONFLICT` releases it); tests in `use.tracking-arrival.test.tsx`. The follow-up: same lifecycle, test in `use.po-reject-followup.test.tsx`.
- Race conditions: not found in the web. A double click is blocked by the pending state; the backend deduplicates (T4, T6, AB1, AB3, verify after merge).
- N+1: not found. The shipments section uses the existing paged read; the destination options use two list reads, one only when every lot is a paired tester; no call per row.
- A01 Access control / API1 / API5 / API7: found, F-REJ-1 medium (UX visibility only). The three UI layers are unchanged: no new route or sidebar entry; Tandai Tiba and the follow-up action are gated by permission keys from `PERMISSIONS` and `poPermission`. Backend `requirePerm` and the BR16 check: verify after merge.
- A02 Misconfiguration / API8: n/a: no config, env, or header change.
- A03 Supply chain: n/a: no dependency change (`bun audit` not needed).
- A04 Cryptography: n/a: no token or crypto code touched. `crypto.randomUUID` is the existing key source.
- A05 Injection: not found: every new text (`qc_reason`, `reason`, `voided_reason`, `lot_code`, the SJ reference in the toast) renders as React text; no `dangerouslySetInnerHTML`, no HTML builder, no URL built from user data (the QC link uses a route param from the response slug).
- A06 Insecure design / API6: found, F-REJ-1: the separation of duties depends on the server; see above.
- A07 Authentication / API2: n/a: no session or token code touched; the 401 and 429 flow stays in `apiFetch`.
- A08 Data integrity: not found: the web sends no total, status, owner, or computed quantity. `arrived_on`, `sj_date`, and the destination are user input the server validates; the shipment revision and the PO version are optimistic-lock inputs, not authority.
- A09 Logging and alerting: n/a: no logging added; the activity log is the backend's.
- A10 Exceptional conditions: not found: 409 and 403 show the backend message in an `Alert` with "Muat ulang"; 422 details map to fields through `handleApiFormError` and `applyTrackingApiError`; any other error shows a generic Indonesian message.
- API3 Object properties: not found: request bodies are built field by field; the strict wire schemas reject extra keys.
- API4 Resource consumption: not found: no new polling; the destination options read two lists of at most 100 rows.
- API9 Inventory: n/a: two new routes are documented in `api.md` and called through `apiFetch` services; `IncomingCreateDialog` and `incoming.service.create` have no caller after this change and the API refuses the route with 409 `ARRIVAL_VIA_TRACKING` (dead code, mentioned in the ledger, not deleted).
- API10 Third-party APIs: n/a.

### Checked, no issue
- Authorization: Tandai Tiba needs `purchase:tracking:write` (live detail capabilities), the category `receive` key, and `qc:incoming:create`; the QC incoming link needs `qc:incoming:read`; the follow-up action needs the category `order` key. Tests: `tracking-shipments-arrival.test.tsx`, `po-receipt-flow.test.tsx`.
- Tokens: no Web Storage, no token in a URL or a query key, no server-side store write.
- Integrity: no authority field in a request; the PO payload no longer sends the destination (test `po-editor-defaults.test.ts`).
- Rendering: no `dangerouslySetInnerHTML`; verify-greps found no hit on 13778 added lines (6a–6i).
- Redirects: none added.
- URL privacy: no name, phone, or email in a search param or path segment.

Verification of the track (HEAD `91291f5b2`): `bun run --cwd apps/web gate` exit 0, `bun run --cwd apps/web test:ui src/test/purchase src/test/qc` exit 0 (59 files, 819 tests), `verify-greps.ts --include-ui` exit 0, `bun run check:parity` exit 0.
