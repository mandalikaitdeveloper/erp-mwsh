# CODE review — purchase-payment track be-reads — round 1

- Reviewed commit: `abf997de4d` (diff `207bbd2262..abf997de4d`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca dispatch ctx_755999557ddd and follow-ups)

## Reply — pu5-reads-c1

Verdict: REVISE  
Summary: The review found three open low-severity issues already noted in the security self-review. I found no high or medium findings.

Findings:
- id: pu5-reads-c1-F1
  severity: low
  rule: D10, S22, API4
  path: apps/api/src/modules/application/purchase/payment/payment.service.ts:121
  evidence: `loadListedPo` calls `purchaseOrder.findMany` without `take`, then retains the matching PO records and their payment terms in memory. `listTerms` also loads invoice documents for every matching PO before slicing the requested page.
  fix: Bound the matching set or aggregate and page in the database; add a test for the chosen bound or query behavior.

- id: pu5-reads-c1-F2
  severity: low
  rule: C05, S22, API4
  path: apps/api/src/modules/application/purchase/payment/payment.service.ts:238
  evidence: `listTerms` builds `po_id: { in: listed.map(...) }`; `listPayments` does the same at line 307. A sufficiently large `listed` set can exceed PostgreSQL’s bind-parameter limit and fail the read.
  fix: Replace the large ID lists with a relation filter or a bounded query strategy that avoids one bind parameter per PO.

- id: pu5-reads-c1-F3
  severity: low
  rule: S05, T02
  path: apps/api/src/test/purchase/payment/payment.routes.test.ts
  evidence: The self-review records no test for a `supplier_slug` outside the actor’s category scope. `listedPoWhere` combines supplier slug and scoped category at `payment.service.ts:84`, but the route tests do not demonstrate the empty scoped result.
  fix: Add a route test with a LOCAL-only actor requesting an out-of-scope supplier slug; assert an empty result and zero card totals.

Coverage: Read AGENTS.md, CLAUDE.md, docs/product-context.md, the purchase/payment module docs, the full plan including be-reads ownership and ledger context, the saved diff, the specified changed files, backend rule catalog and linked rule references, backend-code-review, backend-security-review, backend-auth, and testing-policy. Checked route permissions and 401/403 coverage; activity logging applicability; DTO and schema boundaries; category and supplier scope; and the three integrity classes. OWASP coverage: Idempotency — n/a, read-only endpoints; race conditions — not found, read-only RepeatableRead snapshot; N+1 — not found, constant query count with an AST test; A01/API1/API5/API7 — not found, explicit permission gates and service scope; A02/API8 — not found, no security configuration changes; A03 — not found, no dependency changes; A04 — n/a, no secret or cryptographic handling; A05 — not found, tagged SQL and Prisma filters; A06/API6 — not found, server-derived stored amounts and shared status logic; A07/API2 — not found, authenticated application routes and 401 tests; A08 — not found, no writes; A09 — not found, no sensitive logging changes; A10 — finding F2, large ID lists can cause a server error; API3 — not found, responses use DTOs; API4 — findings F1 and F2; API9 — not found, routes remain under the application API; API10 — n/a, no outbound calls. Confirmed the three known low findings remain open.

Limitations: I did not run tests or gates, as instructed. The team position check could not verify team mode because `origin/staging` was unreachable; review remained read-only.

## Dispositions

- F1, F2, F3 (low): ACCEPTED, the same three as the security self-review. Low only → counts as APPROVED. Fix dispatch (relation filter instead of ID lists, page-only document load and minimal select with a constant query count test, out-of-scope supplier route test); no new round.
