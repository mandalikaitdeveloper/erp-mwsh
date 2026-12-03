# CODE review be r1, slice A — po-number-format

- Reviewed commit: `8878c33ba` (diff `950ab91f8..8878c33ba` of the slice files; includes the contract lock `e42831ab0`)
- Stage: CODE, track `be`, round 1, slice A of 3 (A contract and data, B allocation and approve or submit, C amend)
- Reviewer: Antigravity 1.5.20 through Orca 1.4.286 (`worker-start --agent antigravity`, detached review worktree `po-number-format-review-be`), model `gemini-4-neon-xhigh`
- Builder: Claude Code `claude-opus-5-5` (Orca worker); orchestrator Claude Code `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_1a804b094f64`, dispatch `ctx_b1e65c250e88`, message `msg_62e3f60d9b32`
- Slice files:
  - `apps/api/prisma/migrations/20261202041237_po_number_format/migration.sql`
  - `apps/api/prisma/schema.prisma`
  - `apps/api/src/test/migration/po-number-format.migration.test.ts`
  - `apps/api/src/test/migration/purchase-order-numbers.migration.test.ts`
  - `apps/api/src/test/setup.ts`
  - `packages/shared/src/purchase/po/po-number-series.ts`
  - `packages/shared/src/purchase/po/po-number-series.test.ts`
  - `packages/shared/src/purchase/po/amend/amend.schema.ts`
  - `packages/shared/src/purchase/po/amend/amend.schema.test.ts`
  - `packages/shared/src/purchase/po/po.schema.ts`
  - `packages/shared/src/purchase/po/po.schema.test.ts`
  - `packages/shared/src/purchase/po/po.discount.schema.test.ts`
  - `apps/api/src/config/env.ts`
  - `apps/api/src/test/config/env.test.ts`
  - `apps/api/.env.example`
  - `apps/api/scripts/reset-purchase-v15.ts`

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: Slice A (migration, Prisma schema, shared PO number series contract, env config, reset/setup helpers, and their tests) at `8878c33ba` has no high-severity defects, and the SQL grammar, guards, lock ordering, and shared contract match `data.md` and `README.md` [Certain]. One medium test-isolation bug exists in `apps/api/src/test/config/env.test.ts` where spawning Bun without `--no-env-file` lets `apps/api/.env` leak into the `PURCHASE_FRAGRANCE_PO_PREFIX` default test, plus one low doc-contract drift on the Zod 4 issue path for an unknown `po_number_change.mode` [Certain].

Findings:
- id: BA-1
  severity: medium
  rule: T06
  path: apps/api/src/test/config/env.test.ts:16, 67-72
  evidence: `importEnv` spawns `[process.execPath, "-e", SCRIPT(name)]` with `cwd: API_DIR` and without `--no-env-file`. Because `PURCHASE_FRAGRANCE_PO_PREFIX=` is in `apps/api/.env.example:108`, deleting `PURCHASE_FRAGRANCE_PO_PREFIX` from `childEnv` at line 14 causes the child Bun process to reload it from `apps/api/.env`. Scenario 1: if `apps/api/.env` sets `PURCHASE_FRAGRANCE_PO_PREFIX=FOM` (the documented local dev value) and `.env.test` does not override it, `importEnv(undefined, NAME)` prints `MS=FOM\n` and `env.test.ts:71` fails. Scenario 2: if `apps/api/.env` has `PURCHASE_FRAGRANCE_PO_PREFIX=` (copied verbatim from `.env.example`), the child reads `""` from `.env` rather than exercising `fragrancePoPrefix({ default: "" })` in `apps/api/src/config/env.ts:115`, so removing or changing `{ default: "" }` still passes `env.test.ts:67` (the same bug previously fixed in `apps/api/src/test/purchase/po/settings/settings.routes.test.ts:50-51` and `approval-policy.routes.test.ts:122` via `--no-env-file`).
  fix: Pass `"--no-env-file"` to `Bun.spawn([process.execPath, "--no-env-file", "-e", SCRIPT(name)], ...)` in `apps/api/src/test/config/env.test.ts:16`. To preserve L171 if the test is invoked from repo root without `.env.test` already loaded in `process.env`, supply safe fallback values for unrelated required variables (`DATABASE_URL`, `PASETO_LOCAL_KEY`) in `childEnv` only when absent from `process.env`.
- id: BA-2
  severity: low
  rule: -
  path: packages/shared/src/purchase/po/amend/amend.schema.test.ts:234-239
  evidence: `docs/modules/purchase/po-number-format/api.md:43` documents issue path `["po_number_change"]` for both an unknown key inside `po_number_change` and an unknown `mode`. Because `RequestPurchaseOrderNumberChangeSchema` (`packages/shared/src/purchase/po/po-number-series.ts:39-42`) uses Zod 4 `z.discriminatedUnion("mode", ...)` (G12), input `{ ...base, po_number_change: { mode: "NEXT" } }` emits `code: "invalid_union"` with `path: ["po_number_change", "mode"]` (asserted in `amend.schema.test.ts:238`), whereas extra keys inside `po_number_change` emit `["po_number_change"]` (matching AC30).
  fix: Keep `z.discriminatedUnion("mode", ...)` as implemented and update `docs/modules/purchase/po-number-format/api.md:43` in T19 so unknown keys inside `po_number_change` map to `["po_number_change"]` and an unknown or missing `mode` maps to `["po_number_change", "mode"]`.

Verify after merge:
- Task T16 post-merge contract tightening (`packages/shared/src/purchase/po/amend/amend.schema.ts`, `amend.schema.test.ts`, `po-date-rule.ts`): remove root `po_number`, make `idempotency_key` required, remove unused `ManualPurchaseOrderNumberSchema`/`purchaseOrderNumberYyyymm`, and verify `apps/web` typecheck and PO tests against the tightened schema (plan N4, N6, L212, L246).
- Verify `apps/web` consumes `number_series`, `RequestPurchaseOrderNumberChangeSchema`, `PURCHASE_ORDER_ERROR_CODE` (`PURCHASE_ORDER_NUMBER_TAKEN`, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`), and the `po-number-series.ts` pure helpers cleanly with `bunx turbo run typecheck --filter=@erp/web` and `bun scripts/check-parity.ts --strict`.

Coverage:
- Verified `HEAD` = `8878c33ba`, clean working tree, no modification to earlier migrations (D01), and no edits to `packages/` or `apps/api/prisma/` after contract lock `e42831ab0`.
- Read and reviewed in full all 16 files in Slice A: `apps/api/prisma/migrations/20261202041237_po_number_format/migration.sql`, `apps/api/prisma/schema.prisma`, `apps/api/src/test/migration/po-number-format.migration.test.ts`, `apps/api/src/test/migration/purchase-order-numbers.migration.test.ts`, `apps/api/src/test/setup.ts`, `packages/shared/src/purchase/po/po-number-series.ts`, `packages/shared/src/purchase/po/po-number-series.test.ts`, `packages/shared/src/purchase/po/amend/amend.schema.ts`, `packages/shared/src/purchase/po/amend/amend.schema.test.ts`, `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.schema.test.ts`, `packages/shared/src/purchase/po/po.discount.schema.test.ts`, `apps/api/src/config/env.ts`, `apps/api/src/test/config/env.test.ts`, `apps/api/.env.example`, `apps/api/scripts/reset-purchase-v15.ts`.
- Context reviewed: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/conventions/testing-policy.md`, `docs/modules/purchase/po-number-format/{README,data,flow,api}.md`, `docs/plans/2026-12-02-po-number-format.md`, `docs/reviews/2026-12-02-po-number-format-be-security.md`, and backend rule/review checklists.
- Integrity and OWASP checks for Slice A:
  - Idempotency (S11, T08): not found in Slice A; checked optional UUID `idempotency_key` and non-change refinement in `amend.schema.ts:57, 71-75` and `amend.schema.test.ts:241-247` (interim optionality until T16 is planned per N4/N6).
  - Race conditions (D12-D14, T07): not found in Slice A; checked sequence PK/CHECKs, `purchase_order_numbers_equivalent_check` (`FOR KEY SHARE` before adv lock `7302002`), `purchase_order_numbers_series_guard` (`FOR KEY SHARE` before adv lock `7302003`, `READ COMMITTED` conflict lookup, identity immutability, derived-column overwrite), `purchase_order_numbers_delete_guard`, and held-lock/race SQL tests in `po-number-format.migration.test.ts` (AB4, AB11, lock order with both triggers and with `series_guard` alone).
  - N+1 (D09): not found in Slice A; checked composite index `(series_key, series_value)`, sequence PK `(prefix, period_key)`, and single-statement backfill `UPDATE` in `migration.sql`.
  - OWASP/security (Slice A scope): A01/API1/API5/API7 n/a (no routes/outbound calls in slice); A02/API8 found BA-1 (`env.test.ts` default isolation) while `env.ts` validation and `.env.example` placeholder are clean; A03/A04/A07/API2/API9/API10 n/a (no dependency, crypto, auth, route inventory, or third-party changes); A05 not found (static SQL in `migration.sql`, no dynamic `EXECUTE`); A06/API6 not found (DB CHECKs, triggers, AB4/AB11 tests); A08 not found (immutable registry identity, delete guard, `AC36` no-mutation guarantee); A09 not found (`fragrancePoPrefix` error omits raw input); A10 not found (SQLSTATE `23505`/`23514` and message format matching `isNumberTakenError`); API3 not found (strict `RequestPurchaseOrderNumberChangeSchema` blocks client prefix/full number per S10/AC29/AC30, additive `number_series`); API4 not found (exact 3-char/3-digit regex bounds and `VARCHAR` limits).

Limitations:
- Did not execute tests, migrations, `typecheck`, `check:conventions`, `check:arch`, `check:parity`, or `check:security` per read-only review rules.
- Only Slice A (16 files) was reviewed; BE services, controllers, routes, and service/route tests are covered by other slices, and `apps/web` is not merged on this branch.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict REVISE: 0 high, 1 medium, 1 low. Each claim was checked against the code at `8878c33ba` before the disposition.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| BA-1 | medium | Accepted | `env.test.ts:16` spawns Bun without `--no-env-file`, so a deleted variable can load back from `apps/api/.env`; the default case of `PURCHASE_FRAGRANCE_PO_PREFIX` then proves nothing (same defect as `settings.routes.test.ts:50-51`, CODE be r3 F4). Fix: add `--no-env-file`; give the child safe values for the other required variables when they are absent. Mutation proof: remove `{ default: "" }` and see the test fail |
| BA-2 | low | Accepted, fixed in T19 | The schema keeps `z.discriminatedUnion`; `api.md:43` gets the two paths (`["po_number_change"]` for an unknown key, `["po_number_change", "mode"]` for an unknown or missing mode) in the records task T19 |
