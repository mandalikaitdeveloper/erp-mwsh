# CODE review be r1 — wo-single-approval, slice s2-purchase-services

Reviewed commit: c2ededc3 (worktree ERP-FLAMBOYAN-wosa-be) · Reviewer: AGY 1.4.7 `--mode plan` · Model: gpt-oss-120b-medium · Mode: read-only
Chosen by the user 2026-10-29 after codex gpt-6.1-sol hit the account usage limit (all 4 codex runs stopped, no output).
Model risk recorded: gpt-oss-120b is weaker than gpt-6.1-sol; this round does not cover lock-order or race depth.

## Reviewer reply (verbatim)

AGY printed the reply twice in one stream; the first copy is kept. The first copy is cut off in its Limitations list.

**Verdict:** REVISE  
**Summary:** The changes introduce new permission keys, idempotency handling, and completeness checks, but there are gaps in idempotency conflict enforcement and missing permission checks on some routes. Additionally, the new fields lack corresponding test coverage.

**Findings**

- id: F1  
  severity: high  
  rule: S11 (Idempotency)  
  path: `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:479–498`  
  evidence: The `submitPurchaseOrder` and `approvePurchaseOrder` functions create a `DecisionRequestKey` and return a stored replay if found, without checking whether the incoming payload differs from the stored request. This allows a different payload with the same `idempotency_key` to silently replay the original response, violating the required 409 `IDEMPOTENCY_CONFLICT` on a mismatched request.  
  fix: After retrieving a replay, compare the stored request hash (or relevant fields such as `expected_version`) with the incoming payload. If they differ, throw a `ConflictError` (409) with an appropriate error code (`PURCHASE_ORDER_ERROR_CODE.PURCHASE_ORDER_IDEMPOTENCY_CONFLICT`) before returning the stored result.

- id: F2  
  severity: medium  
  rule: D12 (Status validation)  
  path: `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:492–500`  
  evidence: The `submitPurchaseOrder` now checks `po.status !== "DRAFT"` and throws `invalidStatus`. However, the route `/approval/approval.route.ts` still validates the request schema with `requireAnyPerm(...orderPermissions)`. When `PURCHASE_PO_APPROVAL_ENABLED` is false, the submit action also requires the new `publish` permission, but the route does **not** include this permission check, relying on a later manual permission check in the service. This creates a gap where an unauthorized user could reach the service before the permission is enforced, potentially exposing the PO number in error messages.  
  fix: Update the route to include `requireAnyPerm(...orderPermissions, PERMISSIONS.purchase.<category>Publish)` when the flag is off, or add a middleware that checks the `publish` permission before the service call.

- id: F3  
  severity: medium  
  rule: D09 (N+1 queries)  
  path: `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:595–608` (within `runPublishChecks`)  
  evidence: The function `runPublishChecks` loads allocations via `tx.pOWorkOrderAllocation.findMany` and then iterates over them to build a map, which is acceptable. However, elsewhere in `approvePurchaseOrder` (lines 604–607) the previous implementation performed multiple queries per allocation within a loop (e.g., a separate `findMany` for each allocation). The diff does not fully remove those per‑allocation queries, risking N+1 behavior when large numbers of allocations exist.  
  fix: Ensure that all allocation data is fetched in a single query and processed in-memory, avoiding any per‑allocation DB calls inside loops. Verify with a test that a bulk approve of 100 rows results in only one `SELECT` on `pOWorkOrderAllocation`.

- id: F4  
  severity: low  
  rule: Testing policy (docs/conventions/testing-policy.md)  
  path: `apps/api/src/modules/application/purchase/po/approval/approval.service.ts` and related route files  
  evidence: New logic for idempotency, publish flag, and completeness gate introduces new branches (replay paths, flag‑off path, missing permission). The repository currently contains route tests for existing paths, but no added tests covering these new branches (e.g., 409 conflict on idempotency mismatch, 403 when missing `publish` permission).  
  fix: Add unit tests for `submitPurchaseOrder` and `approvePurchaseOrder` covering: (1) successful replay, (2) idempotency conflict, (3) flag‑off publish without `publish` permission (expect 403), (4) completeness gate failures. Update the route test suite to assert the new permission checks.

**Coverage:**  
- Reviewed diff `/tmp/wosa-review/review-be-s2-c2ededc3.diff` covering mapper, shared types, PO routes, amendment service, approval controller/route/service, new `completeness.utils.ts`, and related permission changes.  
- Checked module docs (`docs/modules/purchase/wo-single-approval/README.md`) for SOP decisions and acceptance criteria.  
- Applied backend‑dev‑flow rules, backend‑code‑review checklist, and OWASP checklist where relevant.  

**Limitations:**  
- Did not run the test suite; verification is based on static code

## Dispositions (author, checked against `c2ededc3`)

The cited line ranges (479–498, 492–500, 595–608) do not exist: `approval.service.ts` has 458 lines.
The reviewer did not complete the owasp.md coverage block, and its Coverage line lists no test file.

- F1 (high, S11) — **rejected.** `findDecisionReplay` calls `assertSameRequest(row.request_hash, key.hash, "IDEMPOTENCY_CONFLICT")`
  before it returns the stored response (`approval/decision-request.shared.ts:35`). Tests: "the same key with another payload
  returns 409 IDEMPOTENCY_CONFLICT" for submit and approve (`src/test/purchase/po/po.flag-off-publish.test.ts:208`, `:284`).
- F2 (medium, D12) — **rejected.** The route gate is `requireAnyPerm(*:order)`; the `publish` key is per category and depends on a
  deploy flag, so the service checks it after the PO row lock, before any status or data in the response
  (`approval.service.ts`, `assertPurchaseOrderPermission(..., "publish")` right after the closed-month check). This is the design
  (README BR16, api.md submit row). A caller without `publish` gets 403 with no PO data; tests
  `po.flag-off-publish.test.ts:125` and `po.decision.routes.test.ts:242` (AC22). The suggested route fix
  `requireAnyPerm(...order, publish)` would be weaker: it lets a holder of `publish` alone pass.
- F3 (medium, D09) — **rejected.** No query runs inside a loop in `approval.service.ts`. The only loop
  (`approval.service.ts:140-148`) builds a map in memory. Allocations come from one `findMany` (`:68`) and one query in
  `lockPublishResources`. Bulk approve is a different module (`candidates.service.ts`, set-based; slice s1/s2 of candidates).
- F4 (low, testing policy) — **rejected.** The named tests exist: replay (`po.flag-off-publish.test.ts`, BR13 block),
  409 conflict (`:208`, `:284`), 403 without `publish` (`:125`, route `po.decision.routes.test.ts:242`), gate failures
  (`po.completeness-gate.test.ts`).

Result: 0 accepted. The round still counts as REVISE by rule (no APPROVED reply). Slices s1, s3, and fe r2 failed with
AGY 503 `No capacity available for model gpt-oss-120b-medium` (retryable) and produced no review.
