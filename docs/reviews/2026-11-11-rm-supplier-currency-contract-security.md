# Security Review — RM supplier price currency, contract track

Skill: backend-security-review
Scope: apps/api (prisma migration 20261111083831_supplier_material_currency, schema.prisma, rm-write.shared.ts T15)
  and packages/shared/src/inventory/rm (T1, T15)
Plan: [2026-11-11-rm-supplier-currency](../plans/2026-11-11-rm-supplier-currency.md), tasks T1 and T15
Diffs: T1 3137dc8b..99437884, T15 2e28efee
Reviewer: claude:opus (contract track builder, security gate in a separate launch, flow §7)

Routes reviewed: 0 route files changed. The endpoints whose request contract changed in T15: POST and PUT
`/api/app/inventory/rm`, POST `/api/app/inventory/fg/builder` (`paired_rm_suppliers`, `recipe.items[].rm.suppliers`).
Each keeps its `requirePerm` and `validate`; no route registration changed.

Findings: 0 must-fix, 1 should-fix (F1)
Remediation: F1 proposed fix below; not fixed in this launch (the orchestrator decides).
Re-review: from apps/api at 441d26a8: `bun test --cwd ../../packages/shared src/inventory/rm` exit 0 (35 pass,
  0 fail, 4 files); `bun run --cwd ../.. check:security` exit 0, last line:
  `security-quality: PASS (100 changed files, 2 security scope(s))`. No migration and no database test ran in
  this launch (constraint); the migration test and the AC3 route tests are the T1 and T15 Verification records.
Status: PASS

## 🔴 Must fix

None.

## 🟡 Should fix

1. **apps/api/prisma/migrations/20261111083831_supplier_material_currency/migration.sql:11 and
   apps/api/prisma/schema.prisma:1298 — the insert trigger and `@default(dbgenerated())` keep a path that writes
   a price without its currency (BR3, S10, D13).**
   The trigger fills a null `currency` from `suppliers.currency`, and it stays after the rollout (README Rollout
   step 3). `@default(dbgenerated())` makes `currency` optional in the Prisma create input, so the typecheck does
   not catch a writer that omits it. In an `INSERT … ON CONFLICT DO UPDATE SET currency = EXCLUDED.currency`
   (the `syncSuppliers` shape), `EXCLUDED` carries the value that the `BEFORE INSERT` trigger set (PostgreSQL
   documents this for `EXCLUDED`). So a future writer that omits the currency silently overwrites the currency of
   an existing link with the supplier default, which is the defect this feature removes.
   Today no production writer does this: `syncSuppliers` takes `currency` from `RequestSupplierMaterialDTO`
   (required since T15, `rm-write.shared.ts:134`); the RM import sends an explicit supplier subquery and does not
   set `currency` on conflict (`bulk.upsert.ts:293`, `:306-311`, BR5); the PO sync sets price and currency
   together (BR7). `prisma/seed.ts:234` omits it (development seed only). Many test fixtures under
   `apps/api/src/test/` omit it and depend on the trigger (for example `candidates.bulk-approve.test.ts:65`,
   `po.charge-choices.test.ts:47`).
   Rollout step 1 stops the old API before `migrate deploy`, so the AC13 reason (an old instance during deploy)
   ends with the rollout. After that the trigger only hides a writer that omits the column.
   Risk: a later code change that omits `currency` stores a price in the supplier currency without an error. An
   actor cannot cause it through the API today (the shared schema refuses the row with 422).
   Proposed fix (follow-up migration after the rollout, data-preserving):
   1. Replace the trigger body with `RAISE EXCEPTION … USING ERRCODE = 'not_null_violation'` when
      `NEW.currency IS NULL`, or drop the trigger and the function.
   2. Remove `@default(dbgenerated())` from `SupplierMaterial.currency`, so the Prisma create input requires it.
   3. Add `currency` to `prisma/seed.ts` and to the test fixtures that omit it.
   4. Keep AC13 as a migration test of the old migration only, and add a test: an insert without `currency` fails.
   Alternative: keep the trigger, and record the accepted risk in README → Accepted risks.

## Coverage (owasp.md)
- Idempotency: not found: checked the RM and FG builder writes; they are master data, not stock, money, or document posts (S11). The link upsert is keyed by `UNIQUE (supplier_id, raw_material_id)`, so a replay writes the same final row.
- Race conditions: not found: T15 removed the stored-currency read, but kept the link lock `SELECT … FOR UPDATE OF sm ORDER BY sm.raw_material_id, sm.id` (`rm-write.shared.ts:113-119`), so the lock order supplier → RM → link (D14) does not change. The migration adds the column with `ALTER TABLE … ADD COLUMN` (ACCESS EXCLUSIVE until the migration commits), so no insert falls between the backfill and `SET NOT NULL`.
- N+1: not found: T15 changes no query count in `syncSuppliers` (one RM lock, one link lock, one optional `updateMany`, one multi-row upsert, one `deleteMany`). The trigger runs one primary-key lookup per inserted row in the same statement, not one API round trip. Hand review (T09).
- A01 Access control / API1 / API5 / API7: not found: no route, `requirePerm`, or scope check changed; the AC3 route tests use the existing keys; the FFO 403 tests in `builder.routes.test.ts` and `rm.routes.test.ts` now send `currency` and still get 403. No outbound call.
- A02 Misconfiguration / API8: n/a: no config, CORS, header, env, or body-limit change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token, password, or key handling.
- A05 Injection: not found: the trigger uses only `NEW."currency"` and `NEW."supplier_id"`, with no dynamic SQL (`EXECUTE`). The function is `SECURITY INVOKER` (the default), so it runs with the rights of the inserting role and gives no privilege. It has no `SET search_path` and reads the unqualified `"suppliers"`; this matches the other trigger function (`20261028125042_wo_single_approval/migration.sql:33`) and the migration tests that redirect `search_path`. A trigger function cannot be called directly, so the default `EXECUTE` to `PUBLIC` has no effect. `syncSuppliers` binds `currency` as a parameter in `CAST(${entry.currency} AS "SupplierCurrency")`; no `Unsafe` call in production code.
- A06 Insecure design / API6: found F1. Checked: `currency` is business input under the write key (BR3), not a server-computed field; a row without it is 422 (AC3).
- A07 Authentication / API2: n/a: no authentication path changed.
- A08 Data integrity: found F1. Checked: the backfill `UPDATE … FROM suppliers … AND sm."currency" IS NULL` sets only `currency` and changes no price and no PO (S13; the migration test compares `unit_price` before and after). `supplier_id` has a foreign key with `ON DELETE RESTRICT`, so every link has a supplier row; links of soft-deleted suppliers are filled too. `SET NOT NULL` follows the backfill (D13), and the enum type limits the values. If one statement fails, the migration does not commit as a whole [Likely: Prisma sends the file as one multi-statement query, which PostgreSQL runs as one implicit transaction].
- A09 Logging and alerting: not found: no new log line or activity description; `currency` is not a secret and does not match `SENSITIVE_KEY`.
- A10 Exceptional conditions: not found: a row without `currency` is a 422 `VALIDATION_ERROR` from `validate`, not a 500. An insert with an unknown `supplier_id` and no currency fails on `NOT NULL` (23502) before the foreign key (23503); no service path reaches it, because `resolveSuppliers` resolves every id first.
- API3 Object properties: not found: the response adds only `currency` (H06); `supplier_currency` stays; no internal column. The request adds one enum field; no owner, status, or total.
- API4 Resource consumption: not found in T1/T15: `currency` is a closed enum. The `suppliers` array has no `.max()`; this is be F2, a recorded follow-up (README → Accepted risks and follow-ups), and T15 did not change it.
- API9 Inventory: n/a: no route added or removed.
- API10 Third-party APIs: n/a: no outbound call.

## ✅ Checked, no issue
- Authorization: 0 route registrations changed; the AC3 tests run through `app.request()` with the existing tokens.
- SQL: the migration has no `DROP`, `DELETE`, or `TRUNCATE`, and one `UPDATE` (migration test "data safety and order"); no `DROP INDEX supplier_materials_one_preferred_per_rm` (L014). The applied checksum equals the file (migration test).
- Shared schemas (S12, H06): `z.enum(SupplierCurrency)` in request and response; the shared list `["IDR", "USD", "CNY", "EUR", "JPY"]` (`packages/shared/src/enums.ts:11`) equals the Prisma enum (`schema.prisma:22-28`). AB1 (unknown currency refused) and AC3 (missing currency refused, request and response) have tests in `rm.schema.test.ts`. The FG builder reuses `RequestSupplierMaterialSchema` (`builder.schema.ts:45`) and `RequestRMSchema` for a new recipe RM, so both builder paths get the same rule (two AC3 route tests).
- T15 effect per writer:
  - RM create and update, FG builder: a row without `currency` is 422 and nothing is written; an update keeps the stored link (`rm.routes.test.ts` AC3 PUT test). An old browser tab gets 422 until reload (H06, accepted).
  - RM import: no change; BR5 keeps the stored link currency and gives a new link the supplier currency.
  - PO sync (BR7): no change; it sets price and currency together.
  - `prisma/seed.ts` and test fixtures that use `prisma.supplierMaterial.create` without `currency`: the trigger fills the supplier currency (F1).
- Fraud and integrity: no posted record changes; no price changes in the migration (S13).

## Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST/PUT /inventory/rm | ok: `currency` is master data under the write key (BR3); unknown value 422 (AB1); missing value 422 (AC3) | ok: same final row (unique pair); races serialized (T10) | ok (unchanged keys) | ok (FFO check unchanged, tests green) | ok (`UnitPriceSchema` unchanged) | n/a | n/a |
| POST /inventory/fg/builder | ok: same schema as the RM form; missing value 422, nothing written (two AC3 tests) | ok (transaction rollback unchanged) | ok (unchanged keys) | ok (FFO tests send `currency`, still 403) | ok | n/a | n/a |
| Migration (no endpoint) | n/a | n/a | n/a | n/a | n/a | ok: no price or PO change | n/a |

Disposition (orchestrator, 2026-11-11): F1 accepted as a follow-up, not fixed on this branch: removing or changing the trigger changes design decision D01 and about 60 fixtures and the seed; it belongs in a migration after the rollout. Follow-up issue #266.
