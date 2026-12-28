# CODE review r1 — purchase-payment fe-page

- Reviewed commit: `0865912d04` (diff `207bbd2262..0865912d04`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca worker)

## Reply — pu5-fepage-c1-s1

Verdict: APPROVED  
Summary: [Certain] The reviewed frontend changes have no open high or medium findings. The reported cache identity issue is valid and low severity.

Findings:
- id: pu5-fepage-c1-s1-F1
  severity: low
  rule: FA06, FS02
  path: apps/web/src/features/purchase/payment/payment.queries.ts:16
  evidence: All Purchase Payment query keys start with the unscoped `PURCHASE_PAYMENT_KEY`. `removePersonalCaches` in `auth.cross-tab.ts` does not remove this key on login, logout, or cross-tab identity changes; act-as changes also leave it cached. With the 30-second stale time, an identity switch can briefly display a prior identity’s cached results.
  fix: Add `purchasePaymentKeys.all` to the personal-cache removal path for identity changes, including act-as start and end.

Coverage: Reviewed the requested route, sidebar, notification components, payment UI and query code, module documentation, plan ownership and fe-page tasks, frontend rule catalog and security/auth checklists, DESIGN.md, testing policy, and security evidence. Checked all three integrity classes: idempotency and write races are outside this read-only track; no per-row API calls were found in the reviewed UI path. OWASP coverage: Idempotency — n/a, this track adds no mutation; Race conditions — n/a, no write path; N+1 — not found, reviewed page reads are query-hook based and feeds load pages; A01 Access control / API1 / API5 / API7 — not found in reviewed frontend paths; route and sidebar guards use registered permissions, API enforcement belongs to the backend track, and no user-supplied URL fetch or redirect was found; A02 Misconfiguration / API8 — n/a, no config or header changes; A03 Supply chain — n/a, no dependency changes; A04 Cryptography — n/a, no cryptographic or secret handling changes; A05 Injection — not found in reviewed UI, user values render as React text; A06 Insecure design / API6 — not found, reviewed totals and statuses are display data and the page adds no mutation; A07 Authentication / API2 — not found in reviewed changed auth-facing UI, no token or refresh handling changes; A08 Data integrity — not found, no mutation or authority fields added; A09 Logging and alerting — n/a, no logging changes; A10 Exceptional conditions — not found in reviewed components, loading and error states are present; API3 Object properties — n/a, no request body; API4 Resource consumption — not found in reviewed UI, feeds use page size 50 and load-more controls; API9 Inventory — not found in reviewed calls, routes align with the module API docs; API10 Third-party APIs — n/a, no third-party API consumption.

Limitations: Tests and gates were not run, as requested. The security evidence contains the worker’s verification results; those results were not rerun.

## Reply — pu5-fepage-c1-s2

Verdict: REVISE  
Summary: [Certain] The reported cache-key issue is valid: Purchase Payment query keys contain no account identity, and the auth cache cleanup does not remove them. This leaves previously fetched payment data visible after an act-as identity change until the query refreshes.

Findings:
- id: pu5-fepage-c1-s2-F1
  severity: low
  rule: FS02
  path: apps/web/src/features/purchase/payment/payment.queries.ts:24
  evidence: All payment query keys start with `[PURCHASE_PAYMENT_KEY, ...]`; none includes the active account identity. `auth.store.ts` identifies act-as start and end as session identity changes, while `auth.cross-tab.ts` removes several personal caches without removing `[PURCHASE_PAYMENT_KEY]`. After changing identity, cached rows can remain visible until their 30-second stale time expires or another refresh occurs. The backend still scopes API responses.
  fix: Include the effective account identity in these query keys, or remove the Purchase Payment query root on every login, logout, and act-as identity change.

Coverage: Checked the payment module README and plan, including fe-page Ownership and T27–T33 ledger/task rows; reviewed the security evidence; read the frontend rule catalog and relevant frontend review/auth checklists, `docs/DESIGN.md`, and `docs/conventions/testing-policy.md`. Inspected the focus files and available diff/test excerpts. OWASP coverage: Idempotency — n/a for this read-focused slice; the reused payment dialog owns the idempotency key. Race conditions — n/a in the browser; payment writes are server-owned. N+1 — not found in the inspected query/service paths; no per-row API loop. A01 Access control / API1 / API5 — checked UI guard and permissions; backend routes are outside this slice. A02 Misconfiguration / API8 — n/a; no config, environment, or header change. A03 Supply chain — not found; no dependency change. A04 Cryptography — n/a; no key or secret change. A05 Injection — not found in the inspected focus code; values render as React text. A06 Insecure design / API6 — checked search validation and read-only page behavior. A07 Authentication / API2 — checked; the cache identity issue is reported above. A08 Data integrity — checked URL validation and absence of client-authoritative writes in the reviewed focus code. A09 Logging and alerting — n/a; no logging change. A10 Exceptional conditions — checked available query tests and security evidence; tests were not run. API3 Object properties — n/a; no request body in the inspected focus paths. API4 Resource consumption — checked the 50-row feed and load-more behavior in the query code and evidence. API9 Inventory — checked documented service paths against the security evidence. API10 Third-party APIs — n/a; no third-party API use in the inspected focus code.

Limitations: Per instruction, I did not run tests or gates. The diff and multi-file read outputs were truncated by the tool, so I could not verify every changed file and every test in full, nor complete the requested scenario-by-scenario integrity review across the entire track.

## Reply — pu5-fepage-c1-s3

Verdict: REVISE  
Summary: The payment query cache is not scoped or cleared on identity changes. A user who switches identity can briefly see payment data cached for the previous identity.

Findings:
- id: pu5-fepage-c1-s3-F1
  severity: low
  rule: FS01
  path: apps/web/src/features/purchase/payment/payment.queries.ts:12-29
  evidence: Every payment query key starts with the shared `PURCHASE_PAYMENT_KEY`; the keys contain filters but no actor identity. The auth cross-tab cleanup does not remove this key, and the payment tests check invalidation after payment saves but not identity switches. On an act-as start or end, a fresh cached result can render before a new request replaces it.
  fix: Remove the purchase-payment cache on login, logout, and act-as identity changes, or include the effective actor ID in each query key.

Coverage:

### Coverage (owasp.md)
- Idempotency: n/a for this track’s new code; the reused payment dialog owns the key lifecycle.
- Race conditions: n/a for this track’s reads; payment writes are owned by the backend and existing dialog.
- N+1: not found; checked service calls and tab hooks. The service tests assert exact `apiFetch` calls.
- A01 Access control / API1 / API5 / API7: found; payment query cache is not scoped or cleared on identity changes. UI guards are present; backend route enforcement is delegated to the backend track. No user-supplied URL fetch or redirect was added. Tenant isolation is n/a (S09).
- A02 Misconfiguration / API8: not found; checked for config, environment, and header changes. None were added.
- A03 Supply chain: not found; checked the diff for dependency changes. None were made.
- A04 Cryptography: not found; checked for token, secret, or cryptographic changes. None were made.
- A05 Injection: not found; checked rendering and navigation paths for HTML injection, dynamic URLs, and evaluation.
- A06 Insecure design / API6: not found; checked client authority and business-flow controls. The UI displays server-returned values and sends no new writes.
- A07 Authentication / API2: not found; checked for authentication or session changes. None were made.
- A08 Data integrity: not found; checked search validation and client-computed values. No totals or status values are sent as authority.
- A09 Logging and alerting: not found; checked changed files for logging changes or sensitive output. No logging was added.
- A10 Exceptional conditions: not found; checked tab loading, error, and empty states, plus retry behavior.
- API3 Object properties: n/a; this track adds no request body.
- API4 Resource consumption: not found; checked list paging and API-call patterns. Feeds use a 50-row page size and no per-row calls.
- API9 Inventory: not found; checked changed service endpoints against the payment API docs.
- API10 Third-party APIs: n/a; this track adds no third-party API consumption.

Limitations: I did not run tests or gates, as instructed. Backend route enforcement and the reported verification results were not independently checked.

## Dispositions

- pu5-fepage-c1-s1-F1, -s2-F1, -s3-F1 (low, one issue): accepted. The Purchase Payment query root is not removed on login, logout, cross-tab identity change, or act-as start and end. Fix: add the purchase-payment root key to `removePersonalCaches` in `apps/web/src/features/auth/auth.cross-tab.ts` (the existing F4 pattern), with a case in `apps/web/src/test/auth/remove-personal-caches.test.ts`. Lows only, so the round counts as APPROVED; the fix gets no new round.
