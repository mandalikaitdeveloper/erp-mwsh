# Security review: WO recommendation signature, track be

Date: 2026-11-24 · Branch: `feature/wo-recommendation-signature-be` · Range: `git diff 8bd56b2c7..HEAD` (HEAD `dfa2f330f` before this file)
Plan: `docs/plans/2026-11-23-wo-recommendation-signature.md` (tasks T7–T13) · Module docs: `docs/modules/forecast/wo-signature/`

Scope: apps/api (modules/application/forecast/internal/sign-off, forecast/rm/sign-off, forecast/discontinue/sign-off, prodev/sign-off, purchase/po/candidates, the WO approval writers in forecast/rm; test/forecast, test/prodev/sign-off, test/purchase/po/candidates)
Skill: backend-security-review
Findings: 0 high, 0 medium, 4 low (F1 S22 full-month read per view of an RM unit; F2 BR9 deleted or excluded RM counted in the RM unit content; F3 T11 test list `forbid-act-as.routes.test.ts` fails with the 6 new guarded routes, outside the `be` ownership; F4 AB3 has no parallel edit-during-sign test). No 🔴 finding. Each has a proposed fix in "Findings and proposed fixes"
Remediation: F2 fixed (commit `d2a53a787`): the RM unit content joins `raw_materials` with `rm.deleted_at IS NULL` and the list filter `excludedBarcodeSql`, now exported from `rm-planning.scope.shared.ts` (one word changed there); 3 new tests. F3 fixed (commit `d5d066303`): the 6 routes are in `BR7_ROUTES` of `forbid-act-as.routes.test.ts`. F4 fixed (commit `689054fac`): a held-lock race test (AB3). F1 accepted as a low risk, no change
Re-review: this launch at HEAD `689054fac`: `bun run --cwd apps/api gate` exit 0; `bun run --cwd apps/api test src/test/forecast/ src/test/prodev/sign-off/ src/test/purchase/po/candidates/ src/test/middleware/` exit 0 (2105 pass, 0 fail); `bun run --cwd apps/api build` exit 0; `bun run check:parity` exit 0 (0 error, 0 warn). The F3 test file ran alone: 162 pass, 0 fail (before the fix: 143 pass, 1 fail). The F4 test failed when `signOff` took a WO row lock (mutation, timeout) and passes without it. No `check:security` scan (the orchestrator runs it)
Re-review: CODE review r1 fixes at HEAD `f5f4272b0`: be1 F1 (`5502b28bf`, RM unit corrections only for RMs with a General WO of the month; the PRODEV path already followed the rule, its new test passed before the fix) and be4 F1 (`f5f4272b0`, no actor email in the sign and revoke activity text). `bun run --cwd apps/api gate` exit 0; `bun run --cwd apps/api test src/test/forecast/ src/test/prodev/sign-off/ src/test/purchase/po/candidates/ src/test/middleware/` exit 0 (2107 pass, 0 fail); `bun run --cwd apps/api build` exit 0; `bun run check:parity` exit 0
Re-review: BR20 change at `8abba633d` (candidates approvers response gets `sign_off`): the new field holds only the status, the signer name, the signature URL, and the time of the main RM group sign-off (fragrance FFO, local FP_LOCAL, import FP_IMPORT); no fingerprint, signer email, or approver list leaves the endpoint (tests check the response text). The read key is still the category read key (403 and 401 tests unchanged); a STALE or UNSIGNED unit returns no signer and no image through the same `viewSignOff` as the RM view. No new route, no new write, no new SQL. `bun run --cwd packages/shared gate` exit 0 (1885 pass); `bun run --cwd apps/api gate` exit 0; `bun run --cwd apps/api test src/test/purchase/po/candidates/ src/test/forecast/sign-off/` exit 0 (206 pass, 0 fail); `bun run --cwd apps/api build` exit 0; `bun run check:parity` exit 0. No open finding
Status: PASS

Outcome: succeeded

## What the diff changes

- New endpoints (additive, H06): RM, Discontinue, and Prodev sign-off view, sign, and revoke (9 routes); candidates approvers for the three categories (3 routes).
- New helpers in `forecast/internal/sign-off/`: unit content and fingerprint, view, sign, revoke, approvers, active signature lookup, approver snapshot.
- Changed writers: single approve (`rm-work-order.shared.ts`), bulk approve (`candidates.service.ts`), DRAFT demotion (`rm-forecast.service.ts`). Each stores or clears `approved_by_name` and `approved_signature_id`.
- `findOpenWorkOrderIds` moves from the candidates list to `candidates.open-work-orders.shared.ts`. The list and the approvers read share it.
- No Prisma schema change, no new permission key, no contract edit.

## Business rules without a test (L007)

None for the `be` track. BR1, BR2, BR4–BR9, BR19: `sign-off.test.ts`, `sign-off-content.test.ts`. BR3, BR16, BR18: the four `sign-off.routes.test.ts` files. BR5: `sign-off.test.ts` (AC7, delete), `candidates.approval-snapshot.test.ts` (AC8 store), `candidates.approvers.test.ts` (AC8 read). BR11, BR12, BR13: `candidates.approval-snapshot.test.ts`, `rm-forecast.work-order.signature.test.ts`. BR14, BR15: `candidates.approvers.test.ts`. BR10: the `approvers` field of each view test. BR17 is a `fe` rule. Abuse cases: AB1 (forged body, 422, four route files), AB2 (replay 409 and 404, race test), AB4 (403 and no `cdn.test` URL in the body, four route files), AB5 (act-as 403 on sign, revoke, and single approve), AB6 accepted risk (README).

## 🔴 Must fix

None.

## 🟡 Should fix (low)

### F1 — S22: one view of an RM unit reads the whole month (ACCEPTED, no change)
`loadUnitContent` for `RM_GROUP` reads every General WO and every correction of the month, then the planning group of each RM (batched reads, no N+1). Each GET and each sign pays this cost. The row count is bounded by the RM count, not by the request, so it is not an amplification. Risk: many repeated GETs on a large month load the database. Proposed fix: none now; measure on production size, then narrow the first query to RMs of the group if needed. Confidence: **[Likely]** low impact.

### F2 — BR9: a deleted or excluded RM counts in the unit content (FIXED)
The RM unit content follows flow.md literally: all General WOs of the month, grouped by the current planning group. The Recommendation list also hides an RM with `deleted_at` and the excluded barcode `FO-ALK`. A WO of such an RM is in the fingerprint and in the WO count, but not on the screen. Risk: a planner signs content with a row that the screen does not show; a unit with only hidden rows can be signed. Proposed fix: the design owner decides; if the screen is the truth, add `rm.deleted_at IS NULL` and the barcode exclusion to the content query and add a test. Confidence: **[Certain]** about the behavior, **[Guessing]** about the real data (not checked).

### F3 — T11: `forbid-act-as.routes.test.ts` has an exact route list (FIXED)
`src/test/middleware/forbid-act-as.routes.test.ts` compares the routes that carry `forbidActAs` with a fixed list. The 6 new sign and revoke routes make "forbidActAs is on exactly the routes of BR7 and BR8" fail (run in this session: 143 pass, 1 fail). The file is outside the `be` ownership, so this launch did not edit it. Proposed fix: add the 6 routes to `BR7_ROUTES` (the same file already runs the 401, 403 `ACT_AS_BLOCKED`, and normal-token checks for every listed route). This is a required change before the final suite is green. Confidence: **[Certain]**.

### F4 — AB3: no parallel edit-during-sign test (FIXED)
AB3 says a sign is safe when a WO edit commits during the sign. The tests prove the parts: the body fingerprint is compared in the transaction (AC32), and a sign-off of old content reads as STALE (AC14, AC31). No test runs an edit and a sign in parallel. The design says the outcome is by construction (no lock, a later read computes the fingerprint again). Proposed fix: add a held-lock race test in QA (T24/T25) if the user wants proof. Confidence: **[Likely]** the behavior is right.

### Coverage (owasp.md)
- Idempotency: n/a for S11 by design (a sign posts no stock, money, or document number). A replay of sign returns 409 `SIGN_OFF_EXISTS` with one row; a replay of revoke returns 404 with no second end (tests in the four route files). The approve paths keep their existing behavior.
- Race conditions: found none open. Two parallel signs of an unsigned unit: one P2002 → 409 (AC10 test). Two parallel signs of a stale unit: the guarded update counts 1 or 409 (AB2 test). Revoke is one guarded `updateMany`. The bulk approve keeps its guarded `UPDATE ... FROM unnest`.
- N+1: not found. `loadUnitContent` is one SQL plus batched group reads; `loadApprovers` is two reads; the bulk approve reads the approver snapshot once before the UPDATE (D09). See F1 for the full-month read.
- A01 Access control / API1 / API5 / API7: not found. All 12 routes have `requirePerm` first; sign and revoke add `forbidActAs` before `validate`. 401, 403 (`is_system: false`), and act-as 403 tests per route file. The signer comes from the token (S10). Another scope reads return 403 with no presigned URL (AB4).
- A02 Misconfiguration / API8: not found. No env, CORS, or header change.
- A03 Supply chain: n/a. No dependency changed (`bun audit` not run).
- A04 Cryptography: not found. The fingerprint is SHA-256 of a canonical JSON; it is an integrity check, not a secret. Image URLs are presigned GET with `S3_PRESIGNED_TTL_SEC` (AB6 accepted).
- A05 Injection: not found. Every raw query is a tagged template or `Prisma.sql`; the unit values are bound. No `$queryRawUnsafe`.
- A06 Insecure design / API6: not found. A sign needs a Work Order and the fingerprint the user saw (BR8, BR19). No gate between sign-off and approval (BR12, by design).
- A07 Authentication / API2: not found. No auth change. Act-as is refused on sign, revoke, and approve (BR16).
- A08 Data integrity: not found. DB CHECKs and partial unique indexes from the contract lock back the service checks (D13). `recommendation_sign_offs` rows are ended, never deleted (S17). The approval snapshot columns are nulled with `approved_by` on a DRAFT demotion and the CHECK holds. See F2.
- A09 Logging and alerting: not found. Every sign and revoke writes `logActivity` after success with the unit label and the actor email. The label holds an enum, numbers, a validated UUID, and the token email only.
- A10 Exceptional conditions: not found. A missing WO is 422, a stale fingerprint 409, a missing sign-off 404, a missing Projection 404; P2002 maps to 409. No raw Prisma text leaves the server.
- API3 Object properties: not found. Request schemas are `.strict()`; a forged `signer_email` or `signature_id` is a 422 (AB1). The view shows the signer fields and the image only when VALID. Approver emails are already visible to the same readers through `approved_by`.
- API4 Resource consumption: found low (F1). Each approvers list is capped at 500 ids (`MAX_CANDIDATES`). Request fields are bounded by the shared schema.
- API9 Inventory: not found. 12 new routes, listed in api.md. They are app routes, not integration routes (no `openapi.v1.json` change). The Postman update is the ARC records task T22.
- API10 Third-party APIs: n/a. Presign is a local signature; no outbound call.

### ✅ Checked, no issue
- Authorization: 12 routes gated, 401 and 403 tests on each, act-as 403 on the 6 write routes; no self-service or lookup exception used.
- SQL and N+1: all raw SQL is tagged; no `await` in a loop over rows; see F1.
- Fraud and integrity: the server sets signer, time, fingerprint, signature id, name; the body carries the unit and the fingerprint only. The sign transaction follows plan N4. Old approvals keep a null snapshot (BR14).
- Writers: `approved_by` repo-wide grep (L167) done. Changed: `forecast/rm/internal/rm-work-order.shared.ts` (single approve), `purchase/po/candidates/candidates.service.ts` (bulk approve), `forecast/rm/rm-forecast.service.ts:258` (demotion). Not changed, with reason: `rm-forecast.service.ts:243-244` and `:305-309` (selects of the current row; the reset path deletes the row), `rm-forecast.read.shared.ts:563,775` and `rm-forecast.mapper.utils.ts:62,197` (read mappers of the wire response, H06 forbids a field change), `rm-work-order.shared.ts:12-17` (`mapWorkOrder`, the wire DTO), `candidates.service.ts` type `ApprovedWorkOrderRow` (return type, the new column is not read from it), `packages/shared` schemas (response fields, contract is locked). `discontinue/material/material.service.ts:249` and `prodev/work-order/work-order.service.ts:150` update quantity of DRAFT rows only (`w.status = 'DRAFT'`), so they cannot touch an approval.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/forecast/rm/sign-off` | ok (strict body, token signer) | ok (409, one row) | ok (403, act-as 403) | n/a (global unit) | n/a | n/a (ended rows stay) | n/a |
| POST `/forecast/rm/sign-off/revoke` | ok | ok (404, one end) | ok | n/a | n/a | n/a | n/a |
| POST/revoke `/forecast/discontinue/sign-off` | ok | ok | ok | n/a | n/a | n/a | n/a |
| POST/revoke `/prodev/projections/:id/sign-off` | ok (unknown id 404) | ok | ok (`prodev:manage` only) | ok (Projection id in the unit) | n/a | n/a | n/a |
| GET sign-off views and 3 approvers routes | n/a | n/a | ok (403, no URL) | ok | n/a | n/a | n/a |
| Approve single and bulk (changed) | ok (name and signature from the token account) | ok (guarded update) | ok (existing keys) | ok (existing scope) | n/a | ok | n/a |
