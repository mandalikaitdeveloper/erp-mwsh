# Security evidence — POS stock documents, plan 2 (feature/pos-stock-documents-plan2)

Skill: backend-security-review
Scope: apps/api (`src/lib/integration-stock-location.ts`, `src/lib/stock-ledger.ts` comment, `src/lib/integration-openapi.ts`, `src/modules/application/integration-client/`, `src/modules/integration/stock-document/stock-document.service.ts`, `src/modules/application/inventory/fg/stock/{stock.service.ts,reject/reject.service.ts,import/bulk/bulk.upsert.ts}`, `src/modules/application/inventory/fg/fg.service.ts` clean, `src/modules/application/outlet/outlet.service.ts`, `scripts/integration-stock-preflight.ts`, migration `20261026041607_integration_stock_locations`), packages/shared (`src/integration/client/client.schema.ts`); diff `79e860fe..0dab18e4`, tasks T1–T10 of `docs/plans/2026-10-26-pos-stock-documents-plan2.md`.
Findings: no high or medium finding. F1 (low) no parallel test for two clients that claim one outlet (T07, BR5). F2 (low) the N10 retry window of FG adjust has no deterministic test (T07, T08).
Remediation: F1 fixed (user decision 2026-10-26): a held-lock race test in `integration-client.race.test.ts` makes two clients claim one outlet; one save wins, the other answers 409. F2 accepted by the user on 2026-10-26 as a low risk; no code change.
Re-review: after the F1 test, 2026-10-26: `bun test --serial src/test/integration-client` → 24 pass, 0 fail; API typecheck clean. Mutation proof (L036): without the after-lock check and the P2002 mapping in `update`, the new test fails with the raw unique error; the service file was restored. Before the decision, on commit `0dab18e4`: `bun run check:security` → PASS (116 changed files, 2 scopes). Probe on the test database: a second active row raises P2002 with `constraint.fields = ["outlet_id"]`, and `isPrismaUniqueErrorOn(error, "outlet_id")` returns true.
Status: PASS

## Security Review — plan 2: outlets of a client and the ERP guards

Routes reviewed: 21.
- `apps/api/src/modules/application/integration-client/integration-client.route.ts`: 9 routes. New: GET `/stock-location-options` (`system:integration:manage`, `validate("query")`, registered before `/:code`). Changed bodies: POST `/`, PUT `/:code` (`stock_outlet_slugs`). The other 6 are unchanged.
- `apps/api/src/modules/integration/`: POST `/stock-documents` (service checks only), GET `/outlets/{code}/stock`, GET `/catalog/finished-goods`, GET `/catalog/outlets` (unchanged).
- Service changes behind unchanged routes: POST `/api/app/inventory/fg/stock/adjust` (`inventory:fg-stock:write`); FG reject create and reverse; FG stock import execute (worker `bulk.upsert.ts`); outlet soft delete and clean (`outlet:delete`); FG clean trash.

### 🔴 Must fix
None.

### 🟡 Should fix
1. **Fixed — apps/api/src/test/integration-client/integration-client.race.test.ts — no parallel test for two clients that claim one outlet (T07, BR5, AB10).**
   Risk: low. The code is correct by reading: each save locks the changed outlet rows `FOR UPDATE`, then reads the active row of another client after the lock (`integration-client.service.ts:125-134`), so the loser answers 409. The partial unique index backs it, and the probe shows its P2002 maps to 409. Only a regression would go unseen. Fix: add one test: clients A and B save {MKG} in parallel; one answers 200, one 409 `STOCK_LOCATION_ALREADY_ASSIGNED`; one active row exists.
2. **Accepted by the user (2026-10-26) — apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:472-477 — the N10 window has no deterministic test (T07, T08).**
   Risk: low. A save commits between the first replay check of an adjust retry and its outlet lock. The code checks the replay before the 409. If that order regresses, the retry answers 409 instead of its replay. No second movement is possible: the idempotency unique stays. PostgreSQL grants `FOR SHARE` while a `FOR UPDATE` waits, so a test cannot hold the window without a seam (T7 ledger row). Proposal: accept; no code change.

### Coverage (owasp.md)
- Idempotency: not found. Stock documents keep the plan-1 key per (client, `document_id`); the replay check runs before the outlet check, so a retry answers `replayed` after the outlet was removed (AC12 test). FG adjust and reject check their replay before the 409 (three N10 tests prove the end state). A client save is not keyed: it sets the full desired set, so a repeat is a no-op (`applyStockOutlets` returns empty changes; no log row change).
- Race conditions: F1 above. Covered: parallel saves of one client (client row `FOR NO KEY UPDATE`; the mutation without it fails the race test); save versus outlet trash, both orders (outlet `FOR UPDATE`); posting versus save without deadlock (AC17); import row versus save (held-lock test); FG clean versus import (FG rows `FOR UPDATE`; the mutation without it fails the race test); the stale-snapshot read of the lock primitive (two statements; held-lock test).
- N+1: not found. `applyStockOutlets` uses `findMany`/`updateMany`/`createMany` and one locking statement for all changed outlets. The detail reads the active outlets in one query (≤ 500). The option search runs one `findMany` with the active assignment included plus one `count`. The FG import keeps one transaction per changed row; its new guard adds one lock and one read per row: the D09 exception approved on 2026-10-26 (module README → SOP decisions).
- A01 Access control / API1 / API5 / API7: not found. The new route has `requirePerm(system.integrationManage)`; 401, 403 (read-only token, `is_system: false`), 422, and 200 are tested. Outlet assignment needs `system:integration:manage` on POST and PUT (existing gates). A client posts only at its own outlets (422 test, AB4). The ERP guards answer 409 at a client outlet (AB9 tests). No outbound URL (API7 n/a).
- A02 Misconfiguration / API8: not found. No CORS, header, or env change. The preflight script closes Prisma and Redis.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No key, token, or hash change.
- A05 Injection: not found. Raw SQL uses tagged templates and `Prisma.join` only (`integration-stock-location.ts`, `integration-client.service.ts`, `outlet.service.ts`, `fg.service.ts`). Search uses Prisma `contains` with a bound value.
- A06 Insecure design / API6: not found. One client per outlet is a partial unique index plus the locked check (D13). The sign per kind and the period window are server checks with tests (AB11). Residual design risk, already in plan 1: a holder of `system:integration:manage` can create a key and post documents. Plan 2 limits them to assigned outlets; activity log rows and assignment rows name the admin.
- A07 Authentication / API2: n/a. No change to PASETO or API-key auth; the route groups keep their identity.
- A08 Data integrity: not found. Assignment rows are never deleted (`removed_at`, `removed_by`); FK `Restrict` keeps outlets and clients with history. The server sets actors and times. Outlet clean keeps outlets with any assignment row; FG clean keeps FG with a movement (AC14, AC18 tests).
- A09 Logging and alerting: not found. One summary activity row per save, with counts and up to 5 codes per side; no row on failure (409 test). The logger truncates a description to 255 characters.
- A10 Exceptional conditions: not found. 404 (unknown or trashed outlet), 409 (taken, managed, assigned), and 422 (no scope, wrong sign, period) are `AppError` subclasses. The P2002 fallback maps to 409 (probe above). No Prisma text in messages.
- API3 Object properties: not found. `stock_outlets` and option rows are strict DTOs: slug, code, name, and `assigned_client_code`. No internal ids leave the API.
- API4 Resource consumption: not found. `stock_outlet_slugs` ≤ 500 unique slugs of ≤ 255 characters; option `take` ≤ 100, `search` ≤ 100 characters. `page` has no maximum, the same as every ERP list query; the outlet table is small.
- API9 Inventory: not found. `docs/integration/openapi.v1.json` names the plan-2 rules (T10, `openapi.test.ts`); the Postman collection lists the new route (T14).
- API10 Third-party APIs: n/a. No outbound call.

### ✅ Checked, no issue
- Authorization: 1 new route, gated, with 401/403 tests. Changed bodies keep their `manage` gate. No self-service route.
- SQL and N+1: tagged templates only; bulk reads and writes; lock statements cover all rows in one query, in id order.
- Fraud and integrity: one client per outlet (index plus lock); ERP adjust, reject, and import cannot change a client outlet; a client cannot post at another outlet; old periods and future times are refused.
- Lock order (D14): stock document = advisory → outlet `FOR SHARE` → FG; FG adjust and import = warehouse or outlet `FOR SHARE` → FG; client save = client `FOR NO KEY UPDATE` → outlets `FOR UPDATE` in id order; outlet trash = outlet `FOR UPDATE`; FG clean = forecast rows → FG rows. Matches `stock-ledger.ts` and `flow.md#lock-order`.
- Other FG writers: QC handover posts FG only at warehouses (`handover.service.ts:718-727`); no other module writes FG stock at an outlet.
- Error text: the stock-document 422 messages differ for an unknown outlet and an outlet of another client. A client with the stock scope can learn that a slug exists. Accepted: the catalog scope lists every outlet to internal clients, and the design chose 422 (S05 exception).

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST, PUT `/api/app/integration-clients` (`stock_outlet_slugs`) | ok: actor from token; codes from the database (S10) | ok: a repeat is a no-op; parallel saves serialize (race test) | ok: 403 without `manage` (route test) | ok: outlet of another client → 409 (AB10) | ok: > 500 slugs → 422; unknown → 404 | n/a | n/a |
| GET `/api/app/integration-clients/stock-location-options` | n/a | n/a (read) | ok: 403 for read-only (AB12) | n/a | ok: `take` 101 → 422 | n/a | n/a |
| POST `/api/integration/v1/stock-documents` | ok: period from server time; actor from the key (S10) | ok: replay after outlet removal (AC12) | ok: no scope → 403 (plan 1) | ok: outlet of another client → 422 (AB4) | ok: wrong sign → 422; out-of-range balance → 400 (plan 1) | ok: old period → 422 (AB11) | n/a |
| POST `/api/app/inventory/fg/stock/adjust` | ok (unchanged) | ok: replay before 409 (N10 test; F2) | ok (unchanged gate) | ok: client outlet → 409 (AB9) | ok (unchanged) | n/a | n/a |
| FG reject create and reverse | ok (unchanged) | ok: replay before 409 (two N10 tests) | ok (unchanged gate) | ok: client outlet → 409 | ok (unchanged) | ok: reverse is the only correction | n/a |
| FG stock import execute (worker) | ok (unchanged) | ok (unchanged lock and job id) | ok (unchanged gate) | ok: client outlet row skipped with a warning | ok (unchanged) | n/a | ok (unchanged CSV checks) |
| Outlet soft delete and clean | n/a | ok: row lock; second trash → 400 | ok (unchanged gate) | ok: assigned outlet → 409; clean keeps history | n/a | ok: rows with history stay | n/a |
| FG clean trash | n/a | ok: FG rows locked | ok (unchanged gate) | n/a | n/a | ok: FG with movements stay (AC14) | n/a |

No new abuse case. AB4, AB9, AB10, AB11, and AB12 each have a test.

## Addendum — PR #171 review fixes (2026-10-26)

Scope: the fix diff after `daea8f7b` for the user's PR #171 review (F1–F9, option 1: the outlet code is the integration key).
- F1–F4, F6 (user policy): `location.code` and `stock_outlet_codes` replace the slugs (`integrationOutletCode`, max 50, trimmed). `stock_outlets` and the picker options carry `code` and `name` only. Lookups use `code`.
- BR20 (new, from option 1): `outlet.service.ts` `update` locks the outlet row `FOR UPDATE` and answers 409 `OUTLET_CODE_LOCKED_BY_INTEGRATION` for a code change while a client holds the outlet. `applyStockOutlets` answers 404 when the locked row no longer has the requested code. Race tests cover both orders. Mutation proof: with the old post-lock check (`!codeById.has(id)`), the code-first race test fails, because the save assigns the outlet under its new code.
- F5: the activity log names `body.location.code`. The code is logged only for an applied document, after the exact lookup matched an outlet (S26).
- F7 (S11, T08): the request hash lowercases `document_id`, `movement_id`, and `refund_of_movement_id`. Test: an uppercase post and a lowercase retry answer `applied`, then `replayed`, with one effect.
- F8 (S05): unknown, trashed, and foreign outlets get one message on `location.code`. Test: three refusals, one distinct message, nothing written.
- F9 (S03, S26): `SENSITIVE_KEY` in `src/lib/logger.ts` redacts keys that start with `customer`, so `customer_ref` never reaches the app log. Test in `src/test/lib/logger.test.ts`.
- Authorization: no new route. `PUT /api/app/outlet/:slug` keeps `requirePerm("outlet:update")`. The integration client routes keep their gates and 401/403 tests.
- Not changed: FG and RM adjust, reject, and stock-condition keep `location_slug`. These are existing ERP app endpoints on `main`, not the integration contract.
Findings of this re-review: none. Status of the gate stays PASS.
- Argon re-review (S11, D14): the stock-document key lock and the Idempotency-Key check now ignore UUID letter case (`95a24669`), so a parallel retry in another case waits on the same lock and replays.
