# Security review — purchase receipt flow, track BE (T4–T7)

Reviewer: Claude Sonnet (builder session, `backend-security-review`). This is a self-review of the builder. A cross-family gate still follows.

Scope: apps/api (purchase/po, purchase/tracking, purchase/internal, qc/handover, qc/incoming, integration/purchase-order) and packages/shared (purchase/po/reject-followup); range `git diff cb8344277..HEAD -- apps/api packages/shared` at commit ccf3019a8.
Skill: backend-security-review
Findings: 1 medium (F1), 2 low (F2, F3), 2 info (F4, F5). No high finding. Details below.
Remediation: F1 fixed in e81813a06 (`forbidActAs` on the follow-up decision route, test first). F2 fixed in e81813a06 (RM rows and paired FG rows share-locked in id order, held-lock test first). F5 fixed in e81813a06 (dead `paired_fg_id` select removed; `destination_warehouse_slug` optional in the two controller types). F3 accepted as designed (the follow-up is decided once; another actor's same key answers 409 and gets no effect or data; the orchestrator records it in api.md). F4 no change in this release.
Re-review: after e81813a06, in apps/api unless noted: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0; `NODE_ENV=test bun test --serial --timeout 60000 src/test/middleware/forbid-act-as.routes.test.ts` exit 0 (90 pass; red before the fix: 2 fail); `NODE_ENV=test bun test --serial --timeout 60000 src/test/qc/handover/handover.destination.test.ts` exit 0 (13 pass; red before the fix: the held-lock test failed); `NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase src/test/qc src/test/integration` exit 0 (1624 pass, 0 fail); `bun run test:migration` exit 0 (291 pass, 3 skip); `bun run check:parity` exit 0. check:security is run by the orchestrator.
Status: PASS

## Routes reviewed

Changed or new routes in the range:

- `POST /api/app/purchase/po/:slug/reject-followups/:followupSlug` — `requireAnyPerm(order keys)`, `validate`, no `forbidActAs`.
- `POST /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` — `requirePerm(trackingRead)`, `requirePerm(trackingWrite)`, `limitBody`, `validate`.
- `POST /api/app/qc/incoming` — closed (refuses with ARRIVAL_VIA_TRACKING).
- `POST`/`PATCH /api/app/qc/handover` — `requirePerm(handoverWrite)`; `POST` has `forbidActAs`.
- `POST /api/app/purchase/po` and `PUT /api/app/purchase/po/:slug` (draft create and replace) — gate unchanged; `destination_warehouse_slug` accepted and ignored.
- `POST /api/app/purchase/po/:slug/submit|approve` — gate unchanged; destination checks removed.
- Integration `GET /api/integration/v1/purchase-orders*` — shape unchanged; `destination_warehouse` null for a new PO.

## 🔴 Must fix

None.

## 🟡 Should fix

### F1 (medium) — decision route of the REJECT follow-up allows act-as (S14, S01)

File: `apps/api/src/modules/application/purchase/po/reject-followup/reject-followup.route.ts:12-18`.

Risk: the route decides a business outcome (REPLACE or CLOSE_SHORT) that changes the PO coverage. The sibling decision routes (`submit`, `approve`, `request-correction`, all handover decisions) refuse an act-as session with `forbidActAs`. An act-as session can reach this decision. BR16 compares `decision.created_by_id` with `actor.id`, so the act-as identity can be a second person for the separation of duties.

Proposed fix: add `forbidActAs` after `requireAnyPerm(...)` and before `validate(...)`, as in `approval.route.ts:19-22`. Add a route test: an act-as token answers 403 `ACT_AS_BLOCKED` and no follow-up row changes.

### F2 (low) — BR8 pair check holds no row lock (D14, T07)

File: `apps/api/src/modules/application/qc/handover/internal/fg-pair.shared.ts:11-24` (called from `handover.service.ts` create and revise).

Risk: `assertFgDestinationLots` counts the paired RM without `FOR SHARE` on the RM and FG rows. A parallel unpair or FG soft delete can commit between the check and the handover commit. The handover then holds an FG destination for an RM without an active pair. No stock moves: the receive step calls `resolvePairedFgs` again and answers 409 `HANDOVER_FG_PAIR_INVALID` (test AB5 of `handover.fg.test.ts`). So the effect is a stuck draft, not a wrong posting.

Proposed fix: inside `assertFgDestinationLots`, lock the RM rows and their paired FG rows `FOR SHARE` in id order (the lot lock comes first, as in the documented order) before the count. Add a held-lock race test (T07): a held `UPDATE raw_materials SET paired_fg_id = NULL`, then create to an FG warehouse waits and answers 422 after the commit.

## 🟢 Low

### F3 (low) — REJECT follow-up key is unique per PO, not per actor (S11, T08)

File: `reject-followup.service.ts:51-58` and the unique index `purchase_reject_followups_po_idempotency_unique` (`po_id`, `idempotency_key`).

Risk: another actor who sends the same key on the same PO gets 409 `IDEMPOTENCY_CONFLICT`, not an independent decision. The hash binds the actor, so there is no replay leak and no wrong effect. A UUID collision is the only trigger.

Proposed fix: accept as designed and record it in `api.md`, or scope the unique index to (`po_id`, `decided_by`, `idempotency_key`) in a later migration. No change needed for this release.

## ℹ️ Info (no risk, for the code review gate)

### F4 — legacy create path stays in `incoming.service.ts`

`create` is closed to clients and exists for the LEGACY fixtures (BR12). It takes an optional destination from the request only. A later `chore/` can remove it with the LEGACY fixtures.

### F5 — dead reads and a loose type after T7

- `po.service.ts` `lockPublishResources` still selects `paired_fg_id` from `raw_materials`. No code reads it now.
- `po.controller.ts:39,49` types `destination_warehouse_slug` as required in `Required<Pick<…>>`, while the schema makes it optional. T14 removes the field from the web; remove it from these two types in the same later `chore/`.

## Coverage (owasp.md)

Integrity classes:

- Idempotency — found, F3 only. Handover create and revise hash the destination, so a replay with another destination answers 409. The arrival and the follow-up decision store key and hash in the effect transaction.
- Race conditions — found, F2. The PO gate no longer locks the destination and FG rows (the check is gone). The handover create locks lots, then warehouses; the BR8 check has no row lock.
- N+1 — not found. `assertFgDestinationLots` is one `count`. `resolveHandoverWarehouses` is two queries. No `await` in a row loop in the added lines (grep and read).

OWASP Top 10:2025:

- A01 Broken Access Control — found, F1. Every changed route has `requirePerm` or `requireAnyPerm`. Scope checks (PO category, lot category) are unchanged. Tenant isolation: n/a (S09).
- A02 Security Misconfiguration — not found. No new CORS, header, or debug route.
- A03 Supply Chain — n/a. No dependency changed in the range.
- A04 Cryptographic Failures — n/a. No secret or token code changed.
- A05 Injection — not found. Raw SQL in the range uses tagged templates only; no `$queryRawUnsafe`, no `Prisma.raw` with input (grep of the added lines).
- A06 Insecure Design — found, F2 (BR8 has no database constraint; data.md says the service enforces it) and F1. The server ignores a sent `destination_warehouse_slug` (S10).
- A07 Authentication Failures — n/a. No auth code changed.
- A08 Software or Data Integrity — not found. Every changed mutation logs an activity line. The receipt, count, and follow-up rows have no update path beyond the single status transition.
- A09 Logging and Alerting — not found. The activity text carries slugs and quantities, no secret. Alerting has no rule (repo gap).
- A10 Exceptional Conditions — not found. The new errors are `ValidationError` 422 with `HANDOVER_DESTINATION_INVALID` or `HANDOVER_DESTINATION_FG_ITEM`; no internal text.

OWASP API Top 10:2023:

- API1 BOLA — not found. Handover create and revise run `assertLotCategories`; the lot lookup is by slug inside the actor category scope.
- API2 Broken Authentication — n/a.
- API3 Broken Object Property Level Authorization — not found. The PO create ignores the destination property; the handover takes the property from a validated body only.
- API4 Unrestricted Resource Consumption — not found. Item arrays keep their `.max()`; the arrival route has `limitBody`.
- API5 Broken Function Level Authorization — found, F1.
- API6 Unrestricted Access to Sensitive Business Flows — not found. Handover create keeps `forbidActAs` and the idempotency key.
- API7 SSRF — n/a. No outbound call.
- API8 Security Misconfiguration — not found.
- API9 Improper Inventory Management — not found. No new integration route; the integration shape is unchanged (`destination_warehouse` stays nullable).
- API10 Unsafe Consumption of APIs — n/a.

## ✅ Checked, no issue

- Authorization: all changed routes gated; the T7 handover routes keep `requirePerm(handoverWrite)` and category checks; 401 and 403 route tests exist (`handover.routes.test.ts`).
- Input: the destination is a `StockSlugSchema` string in the shared schema; the service resolves it by slug under the warehouse share lock and checks the stock role, type, and deleted state.
- Server-owned fields: the destination kind is computed from the warehouse and stored once; the client sends no kind (S10). A tampered destination (QC_INCOMING, FG for a non-tester) answers 422 and no handover row or allocation exists (tests AB4).
- Integrity: receive and reverse use the stored handover destination and kind, not the lot destination (AB8, AC4). The database no longer ties the lot destination to the handover destination (data.md); the service rule is the only gate.
- Data exposure: the integration API shows `destination_warehouse` of an old PO only, null for a new PO.

## Abuse-case walk (T7 endpoints)

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /qc/handover | ok (S10: kind from warehouse; FG rule 422) | ok (S11 key, hash holds destination) | ok (403) | ok (category check) | ok (FG whole qty 422; GOOD free check) | n/a (draft) | n/a |
| PATCH /qc/handover/:slug | ok (same rule on revise; test AB4 revise) | ok | ok | ok | ok | ok (REVISABLE statuses only) | n/a |
| POST/PUT /purchase/po | ok (sent destination ignored) | ok (draft key) | ok | ok | n/a | n/a | n/a |
| POST /purchase/po/:slug/reject-followups/:followupSlug | ok | ok (F3) | 🟡 F1 (act-as) | ok (404 on foreign PO) | n/a | ok (single status transition) | n/a |
