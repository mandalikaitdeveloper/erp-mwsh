# Security Review — Draft PO core, be-submit track (T28–T29)

Scope: apps/api/src/modules/application/purchase/po/approval/approval.service.ts (bulkSubmitPurchaseOrders and helpers, T28), apps/api/src/modules/application/purchase/po/approval/bulk-submit.shared.ts (claim, stored-row read, conditional response write, T28), apps/api/src/modules/application/purchase/po/approval/approval.route.ts, approval.controller.ts, approval.schema.ts (POST /bulk-submit, T29), apps/api/src/test/middleware/forbid-act-as.routes.test.ts (one list entry)
Skill: backend-security-review
Findings: 3 low, 0 must fix (F1, F2, F3 below); all fixed
Remediation: F1 and F2 fixed in commit c2ae96f67b, F3 in commit f83cacb119, each with a test that failed first (the failing runs are in the ledger row of T30).
Re-review: bun run check:security -- --base 1cec274f52 --head HEAD → security-quality: PASS (14 changed files, 1 security scope(s)), run on head e1855c6546 (after the CODE r1 fixes 6a694be8a2: each slug paired with its outcome in the log, and e1855c6546: the bulk result message refinement in the shared contract)
Status: PASS

## Backend Security Review — be-submit (apps/api)

Routes reviewed: 1 changed (`POST /api/app/purchase/po/bulk-submit`); the other routes of `approval.route.ts` are unchanged. The track adds no permission key, no migration file, no queue, no dependency, and no environment variable. The `purchase_order_bulk_requests` table comes from the be-basis migration.

Route walk: `requireAnyPerm(fragrance|import|local :order)` first (BSEC001), then `forbidActAs`, then `validate("json", RequestPurchaseOrderBulkSubmitSchema, 400)` (BSEC002). The handler reads `getValidated`, makes one service call, writes one `logActivity`, and answers through `sendSuccess`. The literal path mounts through `approvalRoute` before the `/:slug` handlers of `po.route.ts` (N8); a route test proves it and proves that no PO is created.

### 🔴 Must fix
None.

### 🟡 Should fix
1. **FIXED in c2ae96f67b** — **approval.service.ts `bulkSubmitOneDraft` — a server failure became a stored verdict (E03, S11)**
   Risk: every `AppError` was mapped to a result row, so a transient `AppError` of status 5xx (for example `ServiceUnavailableError`) turned one draft into `FAILED / SUBMIT_REJECTED`. The response write then stored it, and a resend with the same key replayed the failure and never ran the draft again: Low (no 5xx `AppError` is thrown on the submit path today).
   Fix: an `AppError` with `statusCode >= 500` and any non-`AppError` stop the request. The claim keeps `response` null, so the resend decides. Test: `a server failure (AppError 5xx) stops the request …` (spy on `readEffectiveApprovalPolicy`).
2. **FIXED in c2ae96f67b** — **approval.controller.ts `bulkSubmitHandler` — a requested slug reached the activity log with control characters (S26, L139)**
   Risk: a slug comes from the request body, also when no PO has it. A newline in it could forge a second log line in a text export of the log: Low.
   Fix: the description uses `withoutControlChars(slug)` (`lib/log-text.ts`). Test: `S26: control characters of a requested slug never reach the activity log`.
3. **FIXED in f83cacb119** — **approval.service.ts `bulkSubmitPurchaseOrders` — a NUL character in a slug answered 500 (E03)**
   Risk: Postgres stores no NUL character in a query value or in the jsonb result. The slug schema (`packages/shared`, after the contract SHA) accepts it, so a crafted request got `Unhandled Exception` 500 after the claim row existed: Low (no data change, no leak; one orphan claim row).
   Fix: the service refuses such a slug with 400 `VALIDATION_ERROR` before the claim. A schema regex would be the cleaner place; it belongs to the contract owner (ARC) and is reported, not changed here. Test: `E03: a slug with a NUL character answers 400 before the claim …`.

Residual, accepted: the 60 s Hono timeout can end a request of 100 drafts before the loop ends (README D4). The loop keeps running on the server and writes the response. A resend with the same key returns the stored result, or runs the remaining drafts through their decision rows. T62 measures the time on a production clone.

### Abuse-case walk (POST /bulk-submit)
1. Another price, amount, owner, actor, or status: the body carries slugs, versions, the policy revision, and the key only. The server computes status, totals, and numbers in the single submit path. The actor comes from `c.get("user")`.
2. Same request twice or in parallel: the claim row (`UNIQUE scope + key`) and the per-draft decision rows (`UNIQUE scope + key`) keep one effect per draft. Tests: AC15, AB2 (parallel, loser of the conditional write), crash after the claim.
3. Low-privilege actor: the route needs one `:order` key; the service checks the `:order` key of each draft. A draft of a category without `:order` is `FORBIDDEN` in its result (AB3). Separation of duties does not apply: the submitter may submit their own draft, as the single submit.
4. A slug outside the actor's read categories: `NOT_FOUND` in the result, with a `null` status (S05, AB3).
5. 0 items, 101 items, repeated slug, bad key, NUL slug: 400 before the claim, no state change (AC29, AB7, F3).
6. A posted record: a draft that is not `DRAFT` fails `PURCHASE_ORDER_INVALID_STATUS`; a stale version fails `STALE_PURCHASE_ORDER_VERSION`.
7. CSV or file input: n/a.
8. Same key by another actor: the scope holds the actor id, so it runs as a new request (AB11).
9. Same key with another body, also while the first request is in its loop: 409 `IDEMPOTENCY_CONFLICT`, no draft change (S2-F1).
10. Act-as: `forbidActAs` refuses with 403 `ACT_AS_BLOCKED` before validation and the service (AC30); the route is in the exact list of `forbid-act-as.routes.test.ts`.

### Coverage (owasp.md)
- Idempotency: not found — `idempotency_key` is required by the schema. The scope `po-bulk-submit:<actor id>`, the key, and a SHA-256 `request_hash` (items sorted by slug, policy revision) sit in `purchase_order_bulk_requests` under a unique index. The claim is inserted first, in its own statement. Replay, other body, parallel identical, parallel other body, crash after the claim, and a cross-actor key are tested (service and races files).
- Race conditions: not found — the response write is one conditional statement (`WHERE id AND response IS NULL`); 0 rows means read the stored result. Each draft runs the existing locked single submit (policy lock, PO row lock, conditional update with `version` and `status`). Held-lock tests prove a draft that waits on a single submit fails with `PURCHASE_ORDER_INVALID_STATUS` and the others go on.
- N+1: found, accepted by design — the loop runs one transaction per draft, one at a time (BR12, C05, D14), at most 100 per request (S22). A fixed pre-read (one query) and one status read per failed draft sit around it. No query runs per line inside the loop that the single submit does not already run. The 100-draft time is measured by T62.
- A01 Access control / API1 / API5 / API7: not found — key per action on the route and per draft in the service; out-of-scope PO is `NOT_FOUND`; the category of a PO never changes, so the pre-read outside the lock is safe. No URL from the user. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a — no config, header, CORS, or body-limit change. The body is bounded by the schema (100 items, 255-character slugs).
- A03 Supply chain: n/a — no dependency change; `check:audit` not needed.
- A04 Cryptography: n/a — SHA-256 request hash through the existing `hashRequest`; nothing secret.
- A05 Injection: not found — one new raw statement, a tagged template with bound values (`${JSON.stringify(response)}::jsonb`, `${row.id}`); no `Prisma.raw`. User text in the log is stripped of control characters (F2).
- A06 Insecure design / API6: not found — the gate, the `:order` key, and the approval setting run per draft through `submitPurchaseOrder`; the bulk adds no shortcut. The request is bounded to 100 drafts.
- A07 Authentication / API2: n/a — `authenticate` of the existing route group; no token or session change.
- A08 Data integrity: not found — `response` changes only from null to a value; the activity log writes once for a new result and never for a replay; the stored response parses with the shared schema on read.
- A09 Logging and alerting: not found — one log per effect (counts, then each slug with its outcome, failed drafts first, the omitted rest as "+N lainnya", under 255 characters, no control characters); no secret or body field in it. Alerting: no rule exists (reported, as in the other reviews).
- A10 Exceptional conditions: found, fixed — F1 (5xx became a stored verdict) and F3 (NUL answered 500). Other `AppError` of the submit path become `SUBMIT_REJECTED` with their user message; a non-`AppError` stops the request through `errorHandler`.
- API3 Object properties: not found — the response is the shared schema result; `message` carries only the `AppError` text of the draft (the same text the single submit shows); no internal field.
- API4 Resource consumption: found, accepted — see the residual note on the 60 s timeout. The array bound (100) and the string bound (255) come from the shared schema; the list window does not apply.
- API9 Inventory: n/a — an `/api/app` route, not an integration route; the module docs list it (api.md).
- API10 Unsafe consumption: n/a — no third-party call.

## Scan output

Committed source and this file first, then the scan (L158).

```
$ bun run check:security -- --base 1cec274f52 --head HEAD
security-quality: PASS (14 changed files, 1 security scope(s))
```

Run on head e1855c6546 (exit 0), before this update. The next run prints the same PASS line.

CODE r1 dispositions (both accepted and fixed): pu1-besubmit-c1-s2-F1 (S02, medium) in 6a694be8a2, the log pairs each slug with its outcome; pu1-besubmit-c1-s1-F1 (low) in e1855c6546, the shared schema refuses a `message` outside a FAILED row with the code SUBMIT_REJECTED.
