# Security review: be-reads track of Purchase Payment (T10, T11, with T12)

Date: 2026-12-28
Branch: feature/purchase-payment-be-reads
Plan: docs/plans/2026-12-28-purchase-payment.md (T12)
Position: BE (Orca worker, task `task_f2792bc48479`; this run is the `self-review BE (be-reads)` of the track)
Reviewer: claude:claude-sonnet-5-5, the model that also built the track. The Codex CODE review of T13 reads the same range.
Range: `207bbd2262..e5a83e7e2e` (the track start to the T11 commit).
Commits: T10 `60568de76b`, T11 `e5a83e7e2e`.

Scope: apps/api/src/modules/application/purchase/payment/payment.schema.ts, apps/api/src/modules/application/purchase/payment/payment.service.ts, apps/api/src/modules/application/purchase/payment/payment.controller.ts, apps/api/src/modules/application/purchase/payment/payment.route.ts, apps/api/src/modules/application/purchase/purchase.route.ts (the `/payment` mount), apps/api/src/test/purchase/payment/
Skill: backend-security-review
Findings: 3 (Low, 🟡 should fix), listed below with a proposed fix. No high and no medium finding. Severity count: High 0, Medium 0, Low 3.
Remediation: all three Low findings fixed in `578696e00e` (CODE review r1 of the track, Codex, reviewed `abf997de4d`: no high, no medium, the same three lows). See the disposition under each finding.
Re-review: fixes at `578696e00e` (range `207bbd2262..578696e00e`). `bun run check:security -- --base 207bbd2262 --head HEAD` exit 0: `security-quality: PASS (9 changed files, 1 security scope(s))`. `bun run --cwd apps/api test src/test/purchase/payment` 64 pass; `apps/api gate` exit 0 (conventions 0 error, arch 131 pass, tsc); `bun run check:parity` exit 0. The scan with the merge base of `origin/staging` (`6649d73614`) fails only on `EVIDENCE Evidence is missing frontend-security-review`: the base range holds the `apps/web` basis commits T7 and T8 (FE evidence belongs to the basis, not to be-reads). Changed since `abf997de4d`: no route, no permission key, no dependency change; one new tagged-template statement pair in `listPayments` (`= ANY(${poIds}::text[])`, `LIMIT`, `OFFSET`, `COUNT(*)`), all values bound.

PU5 QA Q2 fix: `listedPoWhere` and the `listSuppliers` filter add `ITEM_PO_ONLY_WHERE` (`items: { none: { item_id: null } }`), so the five reads skip a PO with an old `rm_id` line (po BR3). The change only narrows the read set; no route, key, or dependency change, and no new SQL.

Re-review: Q2 fix at `618c30eb39`. `bun run check:security -- --base "$(git merge-base origin/staging HEAD)" --head HEAD` printed `security-quality: PASS (129 changed files, 2 security scope(s))`. `bun test ./src/test/purchase/payment/` 105 pass; `typecheck` exit 0; `check:conventions` 0 error.
Earlier line, kept for history: the first scan state before the fixes (source `e5a83e7e2e`, `bun run --cwd apps/api typecheck` exit 0, service 32 pass, routes 28 pass). Source at `e5a83e7e2e`: `bun run --cwd apps/api typecheck` exit 0; `payment.service.test.ts` 32 pass; `payment.routes.test.ts` 28 pass; `bun run check:parity` exit 0; the full `apps/api gate` ran green on the same code after T11 (conventions 0 error, arch 131 pass, tsc). The `check:security` scan is run by the orchestrator (O7) after this evidence commit.
Status: PASS

Status rule: PASS means no high or medium finding is open. The three findings are Low and are fixed (accepted and fixed, flow §7).

## Routes reviewed

5 routes added, all `GET`, no write. The three write routes that the page reaches (`POST /po/:slug/payments`, cancel, upload) are unchanged and not in the diff.

- `GET /api/app/purchase/payment/summary`, `/terms`, `/payments`, `/forecast`, `/suppliers` (T11): each registration starts with
  `requirePerm(PERMISSIONS.purchase.paymentRead)`, then `requireAnyPerm(fragranceRead, importRead, localRead)`, then
  `validate("query", <strict schema>, 400)` (BSEC001, S01, BR17). Tests: 401 without a token, 403 without `purchase:payment:read`
  (a token with every category read key), 403 with `purchase:payment:read` and no category key, 400 on an unknown field, per read.
- The service repeats the category check (`readableCategories`): a token with no category read key gets 403 even if a route changes.
  A category filter outside the token scope gives an empty result, not an error (AB1, AC18).
- Mount: `purchase.route.ts` adds `.route("/payment", paymentRoute)` once. The mount adds no middleware and no public path.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`payment.service.ts` `loadListedPo` (about line 100–120) — every read loads all listed PO of the filters into memory, with no row cap (S22, D10, L203, API4)**
   [Certain for the code, Likely for the impact].
   `findMany` has no `take`. `listTerms` also reads the invoice documents of every PO in the set, then cuts one page in JavaScript.
   The list window of the contract (`page × take` ≤ 10,000) bounds the page that is returned, not the rows that the service reads.
   Risk: a holder of the read keys can make each request read the whole PO set and its terms. Cost grows with the number of listed PO.
   The 60 s request timeout bounds the damage; the set is the open PO set by default, and a payment reader is a trusted internal role.
   Proposed fix: (a) for `/summary` and `/forecast`, move the sums into one grouped SQL read (tagged template) that returns per-currency sums;
   or (b) record the bound as accepted with a count test (D09 holds: the statement count is constant, proven by the AST test of `payment.service.test.ts`)
   and add a guard that answers 400 above a stated number of listed PO. The orchestrator chooses (a), (b), or a rejection with evidence.
   **Disposition: accepted and fixed in `578696e00e`, with the bound stated (option b, no cap that changes totals).** (1) `/terms` loads the invoice
   documents of the page rows only (at most `take` ≤ 100 terms); with the `invoice` filter it reads the documents once by relation filter, never by an id list.
   (2) `/payments` no longer loads any term (`loadListedPo(..., withTerms = false)`). (3) The PO read uses a minimal `select`. The remaining set read is the stated
   bound: one row per listed PO of the token categories and filters (the open PO by default) with its terms. The cards and the forecast must sum every filtered row
   (BR23), so no cap applies. Proof: `payment.service.test.ts` → "every read sends as many statements for 40 PO as for 3 PO" (all five reads, plus the invoice filter)
   and "the term page loads the documents of its own rows".

2. **`payment.service.ts` `listTerms` (invoice documents read) and `listPayments` (`po_id: { in: ids }`) — one bind parameter per listed PO (S22, E04)**
   [Likely]. With a set above the driver bind limit (65,535 parameters on PostgreSQL), the read fails with a database error and the client gets a 500.
   Risk: a large `Semua` set breaks `/terms` and `/payments` for every reader (availability, no data leak; the error handler hides the text).
   Proposed fix: filter by the relation (`po: <static PO where>`, as `loadListedPo` does for the payment sums) and apply the `open` rule on the
   result, or chunk the id list in batches of 1,000 inside the snapshot (no `await` in a loop: use one `$queryRaw` with `= ANY(${ids}::text[])`, which binds one array).
   **Disposition: accepted and fixed in `578696e00e`.** The `/terms` documents use a relation filter (`po: { is: <listed PO where> }`) or the page rows (at most 100 PO ids
   and 100 term slugs). `/payments` reads its page and its count with one tagged template each that binds the listed PO as ONE array parameter
   (`po_id = ANY(${poIds}::text[])`), because the `open` rule (payable above the active payments) cannot be a relation filter. The bind count no longer grows with the set.
   Proof: the statement-count test above runs `/payments` with 40 PO.

3. **`payment.service.test.ts` / `payment.routes.test.ts` — no test sends `supplier_slug` of a supplier outside the token category scope (S05, T02, AB1)**
   [Certain for the gap, Not found for a defect]. `listedPoWhere` combines the category list and the supplier slug in one `supplier` filter, so the result is empty
   by construction, but no test proves it for the three reads that take `supplier_slug`.
   Proposed fix: add one route case: a LOCAL-only token with `supplier_slug=pu5r-sup-import` gets `items: []` and a card total of 0.
   **Disposition: accepted and fixed in `578696e00e`.** `payment.routes.test.ts` → "supplier filter outside the token scope": a LOCAL-only token with the `supplier_slug` of an
   IMPORT-only and of a FRAGRANCE-only supplier gets no term, no payment, zero total value and zero total paid in the cards, and an empty forecast; its own LOCAL total is intact.

## Business rules without a test

None for T10 and T11: BR1, BR2, BR3, BR5, BR6, BR7, BR8, BR9, BR16, BR22, BR23 (server part) in `payment.service.test.ts`; BR10, BR17, BR18, BR19 in
`payment.routes.test.ts` (AC11, AC18, AC19, AC24, AC25, AB1, AB6). BR19 has no new code: the 403 comes from the unchanged pay route and is tested.

## Coverage (owasp.md)

- Idempotency: n/a: the five reads write nothing (no stock, money, or document effect). The page records a payment through the existing endpoint, which keeps its own key (BR18, not in the diff).
- Race conditions: not found: every read runs in one read-only `RepeatableRead` transaction (`SET TRANSACTION READ ONLY`), so the cards, the list, and the totals share one snapshot. No write, no check-then-act.
- N+1: not found: the service has a constant number of statements per read (PO, grouped payments, documents). `payment.service.test.ts` checks with the AST that no `await` sits in a loop or in a `map`, `forEach`, `flatMap`, `filter`, or `reduce` callback (D09). See finding 1 for the unbounded set size.
- A01 Access control / API1 / API5 / API7: not found: `requirePerm` then `requireAnyPerm` on all five routes (BSEC001); the category scope applies in the service before the page and the totals (S05); no id from the body or the path picks the actor; no outbound call.
  Tenant isolation: n/a (S09). Finding 3 is a test gap, not a defect.
- A02 Security Misconfiguration / API8: not found: no new route outside `/api/app`, no CORS or header change, no debug route.
- A03 Supply chain: not found: no dependency change (`ts-morph` already exists in `apps/api`).
- A04 Cryptographic Failures: n/a: no secret, token, or hash handling in the diff.
- A05 Injection: not found: the only raw statement is the tagged template `SET TRANSACTION READ ONLY` (BSEC003). `search` uses Prisma `contains` (bound, `%` and `_` escaped). No dynamic sort column: the order is fixed in code (D05). No user text in a log message.
- A06 Insecure Design / API6: not found: the money amounts come from stored columns and the shared status function; the locked rate of each PO is used, never today's rate (BR6). No business flow is exposed to a script beyond bounded reads.
- A07 Authentication / API2: not found: the routes sit under the existing `authenticate` and `requireActive` of `/api/app`; the 401 test runs per read.
- A08 Data integrity: not found: the reads write no row and no activity log (BR16, a test counts the activity rows before and after).
- A09 Logging and alerting: not found: no secret in a log; the reads add no log line. Alerting on 5xx and auth failures: no rule exists (gap from `owasp.md`).
- A10 Exceptional conditions: not found: the month check throws `ValidationError` 400 with a path; the other errors are `AppError` subclasses. Finding 2 can end in a 500 on a very large set.
- API3 Object properties: not found: the responses are mapped DTOs parsed with the strict shared schemas in the route test (L034); no credential, no internal column (`po_number_sort` is read for the order and never returned).
- API4 Resource consumption: found and fixed: findings 1 and 2 (dispositions above; the PO set bound is stated and the statement count is tested). Present caps: `take` 1–100 (suppliers 1–50), `search` 100 characters, `supplier_slug` 255 characters, list window 10,000 rows, the 60 s timeout.
- API9 Inventory: not found: five new routes under the existing `/api/app` group; no public route; no integration route, so `docs/integration/openapi.v1.json` is unchanged. The Postman folder `Purchase / Payment` is a docs task of the plan (not in this diff).
- API10 Third-party APIs: n/a: no outbound call.

## ✅ Checked, no issue

- Authorization: 5 routes gated with the T02 set (401, 403 without the payment key, 403 without a category key, 400); no `me/` route and no global lookup read among them.
- SQL: one tagged template, no `$queryRawUnsafe`, no `Prisma.raw`; all filters are Prisma `where` objects.
- Input: every query goes through `validate("query", …, 400)` with strict shared schemas; `take`, `search`, and `supplier_slug` have maxima; no body.
- Data exposure: the term rows, payment rows, and cards carry no field beyond the contract; the category scope limits the rows per token.
- Fraud and integrity: no write path; the term status is derived by the shared function and never stored; amounts use `Decimal` and reach the response through `toFixed(2)`.

## Abuse-case walk

No mutating endpoint is in scope. The one mutating path the page reaches that was tested here is the existing payment POST.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| `GET` x5 reads | n/a (no body; unknown query field is 400) | n/a (read only) | ok (403, S01) | ok (empty result for another category, AB1; see finding 3) | n/a | n/a | n/a |
| `POST /po/:slug/payments` (unchanged) | ok (existing tests) | ok (existing S11 tests) | ok (403 without the pay key, AB6, AC25) | ok (existing) | ok (422 above the remainder, AC19) | n/a | n/a |
