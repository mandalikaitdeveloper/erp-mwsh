# Security Review — RM supplier price currency, be track

Scope: apps/api (diff 25c9e3d9..637b8126: `inventory/shared/rm-write.shared.ts`, `inventory/rm/rm.service.ts`, `inventory/rm/sheet/sheet.utils.ts`, `inventory/rm/import/bulk/bulk.upsert.ts`, `purchase/po/po.service.ts`, `purchase/po/amend/amend.service.ts`, `purchase/po/suppliers/suppliers.service.ts`, `purchase/po/candidates/candidates.service.ts`, `forecast/rm/rm-forecast.service.ts`, `forecast/recipe/materials/materials.service.ts`, and their tests)
Skill: backend-security-review
Plan: [2026-11-11-rm-supplier-currency](../plans/2026-11-11-rm-supplier-currency.md), tasks T2–T10
Reviewer: claude:opus (be track builder, security gate in the building session, flow §7)

Routes reviewed: 0 route files changed. The endpoints whose behavior changed (module api.md):
POST and PUT `/api/app/inventory/rm`, POST `/api/app/inventory/fg/builder`, GET `/api/app/inventory/rm`,
`/rm/:slug`, `/rm/export`, `/rm/export/print`, POST `/rm/report/csv`, `/rm/report/print`, GET
`/api/app/purchase/po/candidates/<category>`, `/:rm_slug/suppliers`, POST `/:rm_slug/add-to-draft`, POST and
PUT `/api/app/purchase/po`, PATCH `/api/app/purchase/po/:slug/amend`. Each keeps its `requirePerm` and
`validate`; no route registration changed.

Findings: 2 should-fix (both exist before this change), 0 must-fix
Disposition (orchestrator, 2026-11-11): F1 accepted, fixed in this continuation. F2 rejected for this change:
  pre-existing, and a new contract limit is outside the approved design (H06); recorded as a follow-up.
Remediation: F1 fixed in 4832b740; F2 follow-up.
Re-review: from apps/api at 4832b740: `bun test --serial --timeout 60000 src/test/inventory/rm/supplier-currency.races.test.ts`
  RED before the fix exit 1 (11 pass, 1 fail: race 5 "submit first, form second", 40P01), GREEN exit 0 (12 pass);
  `bun run typecheck` exit 0; `NODE_OPTIONS=--max-old-space-size=8192 bun run gate` exit 0; track suite
  (`src/test/inventory src/test/suppliers src/test/purchase/po src/test/forecast/rm src/test/forecast/recipe`)
  run 1 exit 1 (2982 pass, 1 fail: `reject.service.test.ts` counts advisory locks in all of `pg_locks`, not
  this database; 28/28 pass alone), run 2 exit 0 (2983 pass, 0 fail); `bun run --cwd ../.. check:parity` exit 0
  (0 error, 0 warn); `bun run --cwd ../.. check:security` exit 0, last line:
  `security-quality: PASS (52 changed files, 1 security scope(s))`
Status: PASS

## 🔴 Must fix

None.

## 🟡 Should fix

1. **apps/api/src/modules/application/inventory/shared/rm-write.shared.ts:117 — a new link can deadlock a
   concurrent PO draft of the same supplier and RM (D14). [Likely]**
   `syncSuppliers` locks the RM row, then inserts a new link. The insert takes `FOR KEY SHARE` on the
   supplier row through the foreign key. `lockDraftResources` (`po.service.ts:1045`, `:1064`) holds the
   supplier `FOR UPDATE` and then waits for the RM row. The cycle is supplier → RM against RM → supplier.
   Postgres aborts one transaction with 40P01. Risk: one save fails with a server error; no data is
   mixed. The per-row upsert before T2 had the same order, so the change did not add it. The RM import
   avoids it with `lockSuppliers` first (`rm/import/bulk/bulk.upsert.ts:30-44`).
   Proposed fix: in `syncSuppliers`, lock the resolved supplier rows `ORDER BY id` (`FOR KEY SHARE` is
   enough) before the RM row, so the order is supplier → RM → link (README D14). Add a held-lock test:
   hold the supplier row, start a PO draft of (S, R) and an RM form that adds the new link (S, R), in both
   orders; both commit. Update flow.md → Lock order (RM form row) in the docs task.

   Remediation (4832b740): the held-lock test corrected the cycle. A draft create does not deadlock with
   the form: both take `SUPPLIER_CATEGORY` first (BR18), so they run one after the other. PO submit and
   approve (`lockPurchaseOrder`, then `lockPublishResources`) lock the supplier, then the RM, without that
   lock. Race 5 "submit first, form second" failed before the fix with `40P01 deadlock detected`. The new
   `resolveSuppliers` resolves the form suppliers and locks the existing rows `FOR KEY SHARE ORDER BY id`;
   `rm.service.ts update` calls it before the RM row lock. The create paths (RM create, FG builder) write a
   new RM and call it before `syncSuppliers`. Race 5: 4 tests (draft create and submit, both orders), 12/12
   pass in the race file.

2. **packages/shared/src/inventory/rm/rm.schema.ts:39 — the `suppliers` array has no `.max()` (S22,
   D10).** The inline supplier path runs `getOrCreateSupplier` (about 3 queries) per inline row in one
   transaction (`rm-write.shared.ts:68-77`). The slug path is now a constant query count (D09, T2 test).
   Risk: an actor with `inventory:rm:write` or `inventory:fg:write` sends a large array and holds a
   transaction and the RM lock for a long time. This existed before the change.
   Proposed fix: add `.max(100)` to `RequestSupplierMaterialsSchema` and to the FG builder supplier
   arrays in T15 (contract owner), with a shared schema test at 100 and 101.

## Known gap by plan (not a finding)

- AB5 and AC3: until T15, a supplier row without `currency` is accepted, and `syncSuppliers` keeps the
  stored link currency (plan N6). The price and the stored currency then come from two writers. T15
  makes `currency` required and adds the 422 route tests (AC3).

## Coverage (owasp.md)
- Idempotency: not found: add-to-draft keeps its key flow; the replay and the scope check run before the new link-currency check (`candidates.service.ts:98-110`); the candidates idempotency tests stay green (T8 run, 123 pass).
- Race conditions: found F1 (exists before this change). Checked: one held-lock test per race table row in both lock orders (`supplier-currency.races.test.ts`, 8 pass); the break check failed 2 of them.
- N+1: not found in the changed paths: `syncSuppliers` has one query count for 1 and 3 slug rows (T2 test); readers add a column to an existing include; `findMergeDrafts` stays one statement. F2 covers the inline path.
- A01 Access control / API1 / API5 / API7: not found: no route or `requirePerm` changed; FFO masking filters links before `currency` is mapped (`rm.service.ts:61`, export `:456`); AB2 route tests (403 on create, replace, amend) stay green.
- A02 Misconfiguration / API8: n/a: no config, CORS, header, or env change. The local `apps/api/.env` `REDIS_DB` of this worktree was moved off the test index; no committed file.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token, password, or key handling.
- A05 Injection: not found: every new raw SQL is a tagged template or `Prisma.sql` with bound values; enum casts take values from the shared `z.enum(SupplierCurrency)` or from stored rows; no `Unsafe` call.
- A06 Insecure design / API6: not found: a PO writer can change the master currency through sync (BR7), a user decision recorded in README; it needs the PO category write or amend key.
- A07 Authentication / API2: n/a: no authentication path changed.
- A08 Data integrity: not found: price and currency are written in one statement by every writer (BR3, BR5, BR7); add-to-draft refuses a request currency other than the link currency with 409 and keeps the draft currency on a merge (AB4); `currency` is `NOT NULL` in the database (D13).
- A09 Logging and alerting: not found: activity logs unchanged; no new log line carries user data.
- A10 Exceptional conditions: not found: no new 500 path; F1 can surface a 40P01 as a server error (exists before).
- API3 Object properties: not found: the RM response adds `currency` only; `supplier_currency` stays (H06); no internal column added.
- API4 Resource consumption: found F2 (exists before).
- API9 Inventory: n/a: no route added or removed.
- API10 Third-party APIs: n/a: no outbound call; the exchange rate source is unchanged.

## ✅ Checked, no issue
- Authorization: 0 route registrations changed; the existing 401/403 tests of RM, FG builder, PO, amend, and candidates ran green in the track suite (2979 pass).
- SQL: `rm-write.shared.ts` INSERT … ON CONFLICT, `bulk.upsert.ts` supplier currency subquery, `po.service.ts` and `amend.service.ts` sync UPDATE, `suppliers.service.ts` VALUES join: all bound parameters.
- Fraud and integrity: the server takes the sync currency from the PO, not from the client (S10); posted PO lines change only through the existing amend (S13); the supplier currency change cascades to no link (BR4, T5 tests with a break check).
- Abuse cases: AB1 route test, AB2 route tests, AB3 T5 tests, AB4 T8 test, AB5 T10 race tests (AC3 part in T15).

## Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST/PUT /inventory/rm, POST /inventory/fg/builder | ok: `currency` is master data under the write key (BR3); unknown value 422 (AB1) | ok: same final pair; races serialized (T10) | ok (unchanged keys) | ok (FFO write check unchanged) | ok (`UnitPriceSchema` unchanged) | n/a | n/a |
| POST/PUT /purchase/po (sync) | ok: sync currency = PO currency (S10) | ok (unchanged; T10 race 2) | ok (AB2) | ok | ok | n/a (drafts only) | n/a |
| PATCH /purchase/po/:slug/amend (sync) | ok: sync currency = next PO currency | ok (version check unchanged; T10 races 3, 4) | ok (AB2) | ok | ok | ok: master data only; line change via amend (S13) | n/a |
| POST /candidates/<category>/:rm_slug/add-to-draft | ok: request currency ≠ link currency → 409 (AB4) | ok (idempotency key unchanged) | ok | ok (scope check first) | ok | n/a | n/a |
| RM import worker | ok: no CURRENCY column (BR5) | ok (ON CONFLICT) | ok (unchanged) | ok | ok | n/a | ok (no new column) |
