# Security Review — forecast discontinue, track be (T2–T8)

Scope: apps/api (forecast/discontinue/**, forecast/forecast.route.ts, forecast/rm/rm-forecast.service.ts, forecast/rm/internal/**, prodev/work-order/work-order.service.ts, purchase/po/candidates/candidates.service.ts), diff `0d8b1623..ad045eec`
Skill: backend-security-review
Findings: 0 high (🔴); 3 low (🟡): F1 S15 rate limit not testable; F2 S22 FG search without a trigram index; F3 D14 broad RM lock in the Work Order save
Remediation: F1 accepted risk, follow-up — `rate.limit.ts:111` disables the limiter for every route under `NODE_ENV=test`; a testable limiter changes `src/middleware/`, outside this track. F2 accepted risk, follow-up — the scan is bounded by `finish_goods_status_idx`; a trigram index needs a migration this track does not have. F3 accepted risk, follow-up — the broad RM lock is correct; the cost is contention on a monthly action, bounded by the 30 s transaction timeout. Dispositions by the orchestrator.
Re-review: no code changed after the review; HEAD `5a489c39` (last code commit `ad045eec`) is the reviewed code
Status: PASS

`bun run check:security` before this file: 0 BSEC findings, 1 evidence error (this file was missing).

## Routes reviewed: 7

| Method | Path (`/api/app/forecast/discontinue`) | Permission | 401 | 403 |
|---|---|---|---|---|
| GET | `/fg` | `forecast:rm:read` | test | test |
| GET | `/fg/:fg_slug/loss` | `forecast:rm:read` | test | test |
| PUT | `/anchors` | `forecast:rm:adjust` | test | test |
| DELETE | `/anchors/:fg_slug` | `forecast:rm:adjust` | test | test |
| GET | `/materials` | `forecast:rm:read` | test | test |
| POST | `/materials/work-orders` | `forecast:rm:workorder-write` | test | test |
| POST | `/materials/report/csv` | `forecast:rm:read` (+ rate limit, `bodyLimit` 16 MiB) | test | test |

Changed existing routes: none. Changed existing services: the General Work Order readers and writers (T2), the Prodev writer (T2), and the PO Candidate list (T3); their route tests stay green.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **material/material.route.ts:19 — the CSV rate limit has no test (S15).**
   `rateLimiter` returns early when `NODE_ENV === "test"` (`apps/api/src/middleware/rate.limit.ts:111`), so a 429 test cannot run. A test written in T8 was removed for this reason.
   Risk: a later edit can drop the limiter and no test fails. Fix: add a limiter unit test that builds the middleware with an injected environment flag, in a separate task (it touches `src/middleware/`, outside this track).
2. **discontinue.service.ts:42 — the FG list `contains` search on `finish_goods.code` and `finish_goods.name` has no trigram index (S22, D02).**
   The `status = 'DISCONTINUE'` filter uses `finish_goods_status_idx`, so the scan is bounded by the Discontinue FG count. Risk: slow list when that count grows. Fix: add `@@index([name(ops: raw("gin_trgm_ops"))], type: Gin)` on `FinishGood` in a later migration (this track has no migration).
3. **material.service.ts:200 — the Work Order save locks every material-row RM `FOR UPDATE`, also rows without a change (D14, contention).**
   Risk: a large month blocks General Work Order saves of those RMs for the save duration (TX timeout 30 s). Fix: lock only the RMs of rows whose recommendation differs from the read Work Order, then recheck after the lock.

Informational (plan decisions, no finding): the creator of a Discontinue Work Order may approve it (BR11, follows the General rules, S14 noted); anchor save and reset have no period guard (BR4); stock and Open PO are one shared pool (D3, N6).

## Coverage (owasp.md)

- Idempotency: found and covered — `POST /materials/work-orders` stores scope `DISCONTINUE_WORK_ORDER_SAVE:<actor id>` + key + `request_hash` in `discontinue_work_order_batches` in the effect transaction; replay, other month → 409, parallel same key, per-actor scope, and no second activity log are tested (S11, T08). Anchor save is a natural upsert on `(fg_id, month, year)`; no key needed (no stock, money, or document).
- Race conditions: found and covered — month advisory lock (N3) on anchor save, reset, and the Work Order save; RM, period, and Work Order locks in id order; held-lock tests both ways and parallel saves (T07). Partial unique `rm_work_orders_discontinue_period_key` backs one Discontinue Work Order per RM and month (D13).
- N+1: not found — FG list 4 reads per page, loss 5 reads, material view 5 reads; query count equal for 1 and 5 FG, 1 and 12 RM (N5, T09 tests).
- A01 Access control / API1 / API5 / API7: not found — every route has `requirePerm` first; keys per D4; actor from `c.get("user")`; no owner-scoped data; no outbound URL.
- A02 Misconfiguration / API8: not found — no config, CORS, or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — `hashRequest` sha256 for request identity only.
- A05 Injection: not found — raw SQL only as `Prisma.sql` tagged templates; sort keys from `z.enum`; CSV cells escape `= + - @ \t \r` with `'` (test).
- A06 Insecure design / API6: not found — server recomputes the recommendation and quantities (S10); the client sends only the period and the key.
- A07 Authentication / API2: n/a — no auth change; `/api/app/*` PASETO only.
- A08 Data integrity: not found — Decimal math; DRAFT updates and deletes are guarded set-based writes with count checks; change rows CREATED, QUANTITY_UPDATED, RESET in the same transaction; APPROVED and allocated Work Orders never change.
- A09 Logging and alerting: not found — activity log on anchor save, anchor reset, Work Order save (not on replay), and CSV export.
- A10 Exceptional conditions: not found — `AppError` subclasses only; P2002 on the batch key mapped to replay or 409.
- API3 Object properties: not found — responses parsed against shared schemas; strict request schemas reject extra keys (tests). Unit prices are already readable with `forecast:rm:read` (`rm-forecast.schema.ts:285`).
- API4 Resource consumption: F2 (search index), F3 (lock breadth); `take` ≤ 100; CSV cap 50,000 counted before any row read (test); `bodyLimit` 16 MiB (test 413); rate limit on CSV (F1).
- API9 Inventory: not found — no debug or integration route.
- API10 Third-party APIs: n/a — exchange rates read from the stored snapshot table only.

## ✅ Checked, no issue

- Authorization: 7 routes gated, 401 and 403 tests with `is_system: false` tokens.
- SQL and N+1: tagged templates only, `unnest` for the set-based update, batched reads.
- Fraud and integrity: S10 server-computed values, S11 idempotency, D12–D14 guarded writes and lock order, S13 posted records untouched (APPROVED and allocated Work Orders skipped with a code), S18 export cap, escaping, membership 409, activity log.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /anchors | ok (strict body; actor from token) | ok (upsert, month lock) | ok (403 test) | n/a (no owner) | ok (> 0, ≤ 999,999,999,999, 8 decimals; 400 test) | n/a | n/a |
| DELETE /anchors/:fg_slug | ok | ok (second reset 404) | ok (403 test) | n/a | n/a | n/a | n/a |
| POST /materials/work-orders | ok (server recomputes quantities) | ok (key, replay, parallel tests) | ok (403 test) | n/a | ok (recommendation ≥ 0, Decimal(18,2)) | ok (APPROVED and allocated skipped) | n/a |
| POST /materials/report/csv | ok (strict query) | ok (read only) | ok (403 test) | n/a | ok (cap 400 test) | n/a | ok (formula escaping test) |
