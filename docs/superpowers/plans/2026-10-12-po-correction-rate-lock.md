# PO Correction Redesign + Approval Rate Lock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the free-text PO correction flow with anchored, server-snapshotted correction proposals (item qty/price, payment term %/due date, charge value) whose outcome is frozen on resubmit, and lock currency/price/exchange rate plus every PO-currency and IDR amount at approval.

**Architecture:** Extend `purchase_approval_corrections` with anchors (`anchor_rm_id`, `anchor_sort_order`) and a frozen `outcome`; a pure shared module (`@erp/shared/purchase/approval/correction-outcome`) computes outcomes for both the API (resubmit) and the web editor (live state). Approval resolves the latest master `ExchangeRateHistory` snapshot server-side, guarded by an `expected_exchange_rate_history_id` taken from a new preview endpoint, and recomputes totals with the existing calculators. Item IDR snapshots become persisted columns.

**Tech Stack:** Bun, Hono, Prisma 7 (`@prisma/adapter-pg`), PostgreSQL, Zod 4 (`@erp/shared`), TanStack Start + React 19 + TanStack Query + react-hook-form, Vitest (web), `bun test` (api/shared).

**Spec:** `docs/superpowers/specs/2026-10-12-po-correction-rate-lock-design.md`

## Execution Context

- Execution mode: `FULL EXECUTION` (user choice "1", 2026-10-12)
- Executor: `Native — superpowers:executing-plans` (inline, single final whole-branch review)
- Test slot: `flamboyan_test` + Redis from `apps/api/.env.test` — owner: this session (Claude Code, branch feature/po-correction-rate-lock); released at the end of Task 16
- Contract commit: `4a09bb5e` (Tasks 2–3; expand phase)
- Branch: `feature/po-correction-rate-lock` (base `main` @ `dab87c4c`)

## Global Constraints

- **Expand → migrate → contract.** Every commit must pass the lefthook `check` on affected packages. Task 2 changes the contract **additively only** (new fields optional, legacy request variant still accepted, old fields kept). Consumers move in Tasks 4–14. Task 15 tightens the contract (required fields, legacy variant and `open_correction_count` removed, `field` typed as enum, approve snapshot id required) together with every remaining fixture/test in one commit.
- **Rollout-compatible DB.** The migration only adds nullable columns + backfill and relaxes `reason`; it never adds a `NOT NULL` that the currently deployed API writer cannot satisfy. Item snapshot columns stay nullable; readers fall back to `round2(ordered_qty × unit_price)` / `× exchange_rate` when null (rows written by the old API between `migrate deploy` and the new API start).
- **Exchange-rate validity is per currency.** Approval/preview pick the latest `ExchangeRateHistory` row whose column for the PO currency is `> 0` (`usd_sell`/`cny_sell`/`eur_sell`/`jpy_sell`); another currency being null or 0 does not disqualify it. (Spec §5.4 updated accordingly.)
- **Prisma CLI target is explicit.** `apps/api/prisma.config.ts` imports `dotenv/config` (loads `apps/api/.env` = dev) and reads `DATABASE_URL`/`SHADOW_DATABASE_URL` from the environment. Every Prisma CLI call in this plan runs through the guard in Task 1 Step 4, which exports validated `DATABASE_URL` (must end `/flamboyan_test`) and `SHADOW_DATABASE_URL` (must end `/flamboyan_shadow`) on the child process; dotenv never overrides already-set variables.
- Contract lives only in `packages/shared` (`@erp/shared`); `apps/api/.../po/po.schema.ts` keeps `export *` re-export only (R005/CS1, F005).
- No `z.coerce.*` anywhere (R009/F007). JSON request numbers are strict `z.number()`; correction `due_date` values travel and persist as `YYYY-MM-DD` strings (`z.iso.date()`), not `Date`.
- No `any`, `as any`, `Record<string, any>`, bare `Function` (R001/F001). `Prisma.TransactionClient` for every `tx`.
- Every multi-write flow stays inside the existing `prisma.$transaction` with the PO locked by `lockPurchaseOrder` (`FOR UPDATE`) (R003).
- New 400 errors use `BadRequestError(message, code)` (`apps/api/src/lib/errors.ts`) — **not** `ValidationError` (that one is 422). 409 uses `ConflictError(message, code)`.
- Error codes (exact): `PURCHASE_CORRECTION_ANCHOR_NOT_FOUND` (400), `PURCHASE_CORRECTION_NO_CHANGE` (400), `PURCHASE_CORRECTION_FIELD_MISMATCH` (400), `PURCHASE_EXCHANGE_RATE_CHANGED` (409), `PURCHASE_EXCHANGE_RATE_UNAVAILABLE` (400). Existing `STALE_PURCHASE_ORDER_VERSION` (409) and separation-of-duties 403 unchanged.
- Correction fields (exact enum): `ordered_qty | unit_price | percent_of_total | due_date | fixed_amount | percent_value`. Outcomes (exact enum): `APPLIED | CHANGED | UNCHANGED | REMOVED`.
- `sort_order` anchors are 0-based (same as `purchase_order_charges.sort_order` / `purchase_order_payment_terms.sort_order`); UI shows `#${sort_order + 1}`.
- Money rounding: `round2` = `toDecimalPlaces(2, ROUND_HALF_UP)` (existing in `po.service.ts`). Line snapshot: `line_total = round2(ordered_qty × unit_price)`, `unit_price_idr = round2(unit_price × rate)`, `line_total_idr = round2(line_total × rate)`. Header totals keep `calculatePurchaseOrderTotals` (subtotal IDR = `round2(subtotal × rate)`, not a sum of line IDR).
- No new permission keys. Preview route: `requireAnyPerm(...approvePermissions)` + service `assertPurchaseOrderPermission(actor, supplier, "approve")`.
- Every POST/PUT/PATCH/DELETE handler keeps `logActivity` (R002); handlers return `sendSuccess` (R004).
- Web components stay ≤ 400 lines (F003 advisory); `useMutation` keeps explicit `<Response, ApiClientError, Request>` generics (F004).
- Testing policy: backend + shared TDD mandatory; web TDD for service/queries/hooks/logic; presentation verified in the browser (`docs/conventions/testing-policy.md`).
- Test DB: migrate `flamboyan_test` via `apps/api/.env.test` URL; never trust `NODE_ENV=test` alone for Prisma CLI. Dev `erp_v1` needs `migrate dev`/`deploy` after the schema change. One runner per DB/Redis pair.
- Commits: Conventional Commits; end message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Commit with `TURBO_CONCURRENCY=1`; push with `NODE_OPTIONS=--max-old-space-size=8192`. Never `--no-verify`.
- Copy is Indonesian; labels: scope `PO_ITEM`→"Baris Item", `PAYMENT_TERM`→"Termin Pembayaran", `CHARGE`→"Biaya Tambahan", `PO_HEADER`→"Header PO"; fields `ordered_qty`→"Qty", `unit_price`→"Harga Satuan", `percent_of_total`→"Persentase", `due_date`→"Jatuh Tempo", `fixed_amount`→"Nominal", `percent_value`→"Persentase Biaya"; outcomes `APPLIED`→"Diterapkan", `CHANGED`→"Diubah berbeda", `UNCHANGED`→"Tidak diubah", `REMOVED`→"Baris dihapus".

## Review Focus

1. **Approve on a non-IDR PO while the rate worker inserts a new snapshot between preview and confirm** → must 409 `PURCHASE_EXCHANGE_RATE_CHANGED`, persist nothing, and the dialog must reload the preview (Task 7 test "rejects a stale previewed snapshot"; Task 14 hook test).
2. **Creator reorders/deletes payment terms or charges after a correction** → panel still lists the correction with its snapshot; resubmit freezes `REMOVED` only when the index no longer exists, `CHANGED` when the type flipped (Task 3 outcome tests; Task 6 resubmit test "charge type flipped").
3. **Price suggestion applied in the editor without an override reason** → Terapkan pre-fills "Sesuai koreksi approval #n" so existing override validation passes (Task 11 test "apply unit_price fills override reason").
4. **Legacy correction rows (free text, orphan `target_id`, `field` outside the enum)** → detail still parses (`ResponsePurchaseOrderSchema.parse` must not throw), shown read-only, resubmit sets `ADDRESSED` + `outcome = null` (Task 4 test "legacy row maps"; Task 6 test "legacy rows").
5. **JPY PO when the latest snapshot has `jpy_sell = null`** → approve uses the latest snapshot that has JPY, or 400 `PURCHASE_EXCHANGE_RATE_UNAVAILABLE` when none (Task 7 test "JPY falls back to latest snapshot with JPY").

---

## File Structure

| File | Responsibility | Task |
|---|---|---|
| `apps/api/prisma/schema.prisma` | new columns/enum/relations | 1 |
| `apps/api/prisma/migrations/20261012120000_po_correction_rate_lock/migration.sql` | DDL + backfill | 1 |
| `apps/api/src/test/migration/po-correction-rate-lock.test.ts` | DB contract + backfill test | 1 |
| `packages/shared/src/enums.ts` | correction field/outcome enums | 2 |
| `packages/shared/src/purchase/approval/approval.schema.ts` | correction request/response, approve request, approval preview response | 2 |
| `packages/shared/src/purchase/po/po.schema.ts` | item `unit_price_idr`, header `exchange_rate_history_id`/`rate_locked`, list `correction_requested` | 2 |
| `packages/shared/src/purchase/approval/approval.schema.test.ts`, `po/po.schema.test.ts` | contract tests | 2 |
| `packages/shared/src/purchase/approval/correction-outcome.ts` (+ `.test.ts`) | pure outcome/compare/current-value | 3 |
| `apps/api/src/modules/application/purchase/po/po.service.ts` | writers, mapping, correction request, resubmit, approval lock, preview, list | 4–8 |
| `apps/api/src/modules/application/purchase/po/po.controller.ts`, `po.route.ts` | preview handler/route, approve schema | 7 |
| `apps/api/src/test/purchase/po/po.correction.test.ts` | correction request + resubmit tests | 5, 6 |
| `apps/api/src/test/purchase/po/po.rate-lock.test.ts` | approval lock + preview + history tests | 7 |
| `apps/web/src/features/purchase/po/po.service.ts`, `po.queries.ts`, `use.po.ts` | preview fetch/query/hook | 9 |
| `apps/web/src/features/purchase/po/po-corrections.ts` | active corrections, labels, form matching, apply | 10 |
| `apps/web/src/features/purchase/po/components/actions/request-correction-dialog.tsx` + `request-correction-rows.tsx` | approver dialog | 11 |
| `apps/web/src/features/purchase/po/components/form/po-correction-panel.tsx`, `po-correction-chip.tsx` | editor panel/chips | 12 |
| `form/po-correction-context.tsx` | provider, form slice, typed patch setter | 12 |
| `po-line-editor.tsx`, `po-payment-terms-editor.tsx`, `po-charges-editor.tsx`, `po-editor.tsx`, `po-subform-drawer.tsx` | chip placement + providers (editor and drawers) | 12 |
| `components/po-correction-outcomes.tsx` | previous-round outcome renderer (dialogs + detail) | 11 |
| `po-corrections-table.tsx`, `po-approval-history.tsx`, `po-lines-table.tsx`, `po-list-table.tsx`, `po-list-card.tsx`, `po-detail.tsx` | detail/list rendering | 13 |
| `components/actions/approve-dialog.tsx` | rate preview + guard + outcomes | 14 |
| shared/api/web schemas + tests | contract tighten | 15 |
| `apps/api/scripts/prisma-test-target.sh` | Prisma CLI target guard | 1 |
| `docs/App/purchase/PRD.md`, `docs/App/purchase/business-flow.md`, `CHANGELOG.md` | docs | 16 |

Dependency order: **Task 1 → Task 2 (expand) → Task 3 (contract gate commit)** → backend track (4 → 5 → 6 → 7 → 8, sequential: same file `po.service.ts`) ∥ frontend track (9 → 10 → 11 → 12 → 13 → 14). **Task 15 (contract tighten)** after both tracks, then Task 16. Every commit in between is hook-green because Task 2 is additive.

---

### Task 0: Baseline

**REQUIRED SKILL:** `superpowers:verification-before-completion`

- [ ] **Step 1: Record baseline of affected suites** (assign the test DB slot first and record it in this plan)

Run:
```bash
cd apps/api && bun test src/test/purchase/po/po.approval.test.ts src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts
cd ../../packages/shared && bun test src/purchase
cd ../../apps/web && bunx vitest run src/test/purchase/po
```
Expected: all pass. A failing baseline stops the task (report, do not attribute to this change).

---

### Task 1: Database — schema, migration, backfill

**REQUIRED SKILL:** `backend-database`, `backend-testing`

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (enums ~60-70, `RawMaterial`, `PurchaseOrder` ~960, `PurchaseOrderItem` ~997, `PurchaseApprovalCorrection` ~1129, `ExchangeRateHistory` ~258)
- Create: `apps/api/prisma/migrations/20261012120000_po_correction_rate_lock/migration.sql`
- Create: `apps/api/scripts/prisma-test-target.sh` (guard; reused by every later Prisma CLI call)
- Test: `apps/api/src/test/migration/po-correction-rate-lock.test.ts`

**Interfaces:**
- Produces (Prisma client): `PurchaseApprovalCorrection.{anchor_rm_id: string|null, anchor_sort_order: number|null, outcome: PurchaseApprovalCorrectionOutcome|null, outcome_value: JsonValue|null, reason: string|null, anchor_rm}`; `PurchaseOrder.exchange_rate_history_id: string|null` + relation `exchange_rate_history`; `PurchaseOrderItem.{unit_price_idr, line_total, line_total_idr}: Decimal | null` (nullable — rollout-compatible, see Global Constraints); enum `PurchaseApprovalCorrectionOutcome`.
- The migration SQL wraps the backfill between the exact marker lines `-- backfill:start` and `-- backfill:end` (the test executes that block).

- [ ] **Step 1: Write the failing DB contract + backfill tests**

```ts
// apps/api/src/test/migration/po-correction-rate-lock.test.ts
import { describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";

type ColumnRow = { table_name: string; column_name: string; is_nullable: "YES" | "NO"; data_type: string };
const MIGRATION = new URL("../../../prisma/migrations/20261012120000_po_correction_rate_lock/migration.sql", import.meta.url);

const backfillBlock = async (): Promise<string> => {
    const sql = await Bun.file(MIGRATION).text();
    const start = sql.indexOf("-- backfill:start");
    const end = sql.indexOf("-- backfill:end");
    if (start < 0 || end < 0) throw new Error("backfill markers missing");
    return sql.slice(start, end);
};

class Rollback extends Error {}

describe("po_correction_rate_lock migration", () => {
    test("adds correction anchors, outcome, nullable reason", async () => {
        const rows = await prisma.$queryRaw<ColumnRow[]>`
            SELECT table_name, column_name, is_nullable, data_type FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'purchase_approval_corrections'
              AND column_name IN ('anchor_rm_id', 'anchor_sort_order', 'outcome', 'outcome_value', 'reason')`;
        const byName = new Map(rows.map((row) => [row.column_name, row]));
        expect(byName.get("anchor_rm_id")?.is_nullable).toBe("YES");
        expect(byName.get("anchor_sort_order")?.data_type).toBe("integer");
        expect(byName.get("outcome")?.is_nullable).toBe("YES");
        expect(byName.get("outcome_value")?.data_type).toBe("jsonb");
        expect(byName.get("reason")?.is_nullable).toBe("YES");
    });

    test("adds nullable PO rate snapshot FK and nullable item snapshots (old writer stays valid)", async () => {
        const rows = await prisma.$queryRaw<ColumnRow[]>`
            SELECT table_name, column_name, is_nullable, data_type FROM information_schema.columns
            WHERE table_schema = 'public' AND (
                  (table_name = 'purchase_orders' AND column_name = 'exchange_rate_history_id')
               OR (table_name = 'purchase_order_items' AND column_name IN ('unit_price_idr', 'line_total', 'line_total_idr')))`;
        const byName = new Map(rows.map((row) => [`${row.table_name}.${row.column_name}`, row]));
        expect(byName.get("purchase_orders.exchange_rate_history_id")?.is_nullable).toBe("YES");
        for (const column of ["unit_price_idr", "line_total", "line_total_idr"]) {
            expect(byName.get(`purchase_order_items.${column}`)?.is_nullable).toBe("YES");
            expect(byName.get(`purchase_order_items.${column}`)?.data_type).toBe("numeric");
        }
    });

    test("indexes the new foreign keys", async () => {
        const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
            SELECT indexname FROM pg_indexes
            WHERE schemaname = 'public' AND tablename IN ('purchase_approval_corrections', 'purchase_orders')`;
        const names = rows.map((row) => row.indexname);
        expect(names).toContain("purchase_approval_corrections_anchor_rm_id_idx");
        expect(names).toContain("purchase_orders_exchange_rate_history_id_idx");
    });

    test("backfill block fills all three snapshots on pre-migration rows (non-IDR rounding + IDR)", async () => {
        const block = await backfillBlock();
        type Row = { id: string; unit_price_idr: string; line_total: string; line_total_idr: string };
        let result: Row[] = [];
        await prisma.$transaction(async (tx) => {
            // Isolated schema shaped like the pre-migration tables; dropped by the rollback.
            await tx.$executeRawUnsafe(`CREATE SCHEMA po_backfill_case`);
            await tx.$executeRawUnsafe(`SET LOCAL search_path TO po_backfill_case`);
            await tx.$executeRawUnsafe(`CREATE TABLE "purchase_orders" ("id" text PRIMARY KEY, "exchange_rate" numeric(18,6) NOT NULL)`);
            await tx.$executeRawUnsafe(`CREATE TABLE "purchase_order_items" ("id" text PRIMARY KEY, "po_id" text NOT NULL, "ordered_qty" numeric(18,2) NOT NULL, "unit_price" numeric(18,2) NOT NULL,
                "unit_price_idr" numeric(18,2), "line_total" numeric(18,2), "line_total_idr" numeric(18,2))`);
            await tx.$executeRawUnsafe(`INSERT INTO "purchase_orders" VALUES ('usd', 16245.555555), ('idr', 1)`);
            await tx.$executeRawUnsafe(`INSERT INTO "purchase_order_items" ("id", "po_id", "ordered_qty", "unit_price") VALUES
                ('a', 'usd', 3.33, 2.67), ('b', 'idr', 7, 1500.55)`);
            await tx.$executeRawUnsafe(block);
            result = await tx.$queryRawUnsafe<Row[]>(`SELECT id, unit_price_idr::text, line_total::text, line_total_idr::text FROM "purchase_order_items" ORDER BY id`);
            throw new Rollback();
        }).catch((error: unknown) => { if (!(error instanceof Rollback)) throw error; });
        expect(result).toEqual([
            // 2.67 × 16245.555555 = 43375.63333 → 43375.63; 3.33 × 2.67 = 8.8911 → 8.89; 8.89 × 16245.555555 = 144422.9889 → 144422.99
            { id: "a", unit_price_idr: "43375.63", line_total: "8.89", line_total_idr: "144422.99" },
            { id: "b", unit_price_idr: "1500.55", line_total: "10503.85", line_total_idr: "10503.85" },
        ]);
    });
});
```
`$executeRawUnsafe` is used only on constant strings and on the committed migration file inside a rolled-back transaction (test code, not `src/modules`). The backfill block must use **unqualified** table names so `SET LOCAL search_path` redirects it.

- [ ] **Step 2: Run to verify it fails**

Run: `cd apps/api && bun test src/test/migration/po-correction-rate-lock.test.ts`
Expected: FAIL (columns missing; migration file missing).

- [ ] **Step 3: Edit `schema.prisma`**

```prisma
enum PurchaseApprovalCorrectionOutcome {
  APPLIED
  CHANGED
  UNCHANGED
  REMOVED
}

model PurchaseApprovalCorrection {
  // existing fields unchanged except `reason`:
  reason               String?                            @db.VarChar(500)   // was required; keep the existing @db type
  anchor_rm_id         String?                            @db.VarChar(36)
  anchor_sort_order    Int?
  outcome              PurchaseApprovalCorrectionOutcome?
  outcome_value        Json?
  anchor_rm            RawMaterial?                       @relation(fields: [anchor_rm_id], references: [id], onDelete: Restrict)

  @@index([purchase_approval_id, status])
  @@index([anchor_rm_id])
  @@map("purchase_approval_corrections")
}
```
In `RawMaterial` add `purchase_approval_corrections PurchaseApprovalCorrection[]`.

```prisma
model PurchaseOrder {
  // ...
  exchange_rate_history_id String?
  exchange_rate_history    ExchangeRateHistory? @relation(fields: [exchange_rate_history_id], references: [id], onDelete: Restrict)
  // ...
  @@index([exchange_rate_history_id])
}

model ExchangeRateHistory {
  // ...
  work_orders     RMWorkOrder[]
  purchase_orders PurchaseOrder[]
}

model PurchaseOrderItem {
  // after unit_price — nullable on purpose (rollout-compatible with the deployed writer):
  unit_price_idr Decimal? @db.Decimal(18, 2)
  line_total     Decimal? @db.Decimal(18, 2)
  line_total_idr Decimal? @db.Decimal(18, 2)
}
```

- [ ] **Step 4: Create the Prisma target guard and generate the migration**

```bash
#!/usr/bin/env bash
# apps/api/scripts/prisma-test-target.sh — usage: scripts/prisma-test-target.sh <prisma args...>
# Validates protocol, local host, port, database and shadow separation BEFORE the first connection.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE="${PRISMA_TARGET_ENV_FILE:-.env.test}"
TEST_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '"')"
LOCAL_RE='^postgres(ql)?://[^@/]+@(127\.0\.0\.1|localhost):5432/flamboyan_test(\?[^#]*)?$'
[[ "$TEST_URL" =~ $LOCAL_RE ]] || { echo "refusing: DATABASE_URL must be postgres(ql)://<user>@127.0.0.1|localhost:5432/flamboyan_test" >&2; exit 1; }
# Pattern escapes `/`; the replacement must not (bash 3.2 keeps a literal backslash there).
SHADOW_URL="${TEST_URL/:5432\/flamboyan_test/:5432/flamboyan_shadow}"
SHADOW_RE='^postgres(ql)?://[^@/]+@(127\.0\.0\.1|localhost):5432/flamboyan_shadow(\?[^#]*)?$'
[[ "$SHADOW_URL" =~ $SHADOW_RE && "$SHADOW_URL" != "$TEST_URL" ]] || { echo "refusing: shadow target invalid" >&2; exit 1; }
ADMIN_URL="${TEST_URL%%\?*}"; ADMIN_URL="${ADMIN_URL%/flamboyan_test}/postgres"
echo "prisma target: $(sed -E 's#://[^@]+@#://***@#' <<<"${TEST_URL%%\?*}") | shadow: flamboyan_shadow"
# First connection happens only after every check above passed.
if ! psql "$ADMIN_URL" -tAc "SELECT 1 FROM pg_database WHERE datname = 'flamboyan_shadow'" | grep -q 1; then
  psql "$ADMIN_URL" -c "CREATE DATABASE flamboyan_shadow"
fi
exec env DATABASE_URL="$TEST_URL" SHADOW_DATABASE_URL="$SHADOW_URL" NODE_ENV=test bunx prisma "$@"
```
`chmod +x apps/api/scripts/prisma-test-target.sh`. Prove the refusals before using it — each must exit 1 with a "refusing" message and print no "prisma target" line (so no `psql` ran):
```bash
cd apps/api
for url in "postgresql://u@evil.example/x@127.0.0.1:5432/flamboyan_test" "postgresql://u@10.0.0.5:5432/flamboyan_test" "postgresql://u@127.0.0.1:6543/flamboyan_test" "mysql://u@127.0.0.1:5432/flamboyan_test" "postgresql://u@127.0.0.1:5432/erp_v1"; do
  tmp="$(mktemp)"; echo "DATABASE_URL=$url" > "$tmp"
  set +e; out="$(PRISMA_TARGET_ENV_FILE="$tmp" scripts/prisma-test-target.sh --version 2>&1)"; code=$?; set -e
  rm -f "$tmp"
  [[ $code -eq 1 ]] || { echo "GUARD FAILED ($url): exit $code, expected 1"; exit 1; }
  grep -q "^refusing:" <<<"$out" || { echo "GUARD FAILED ($url): no refusing message"; exit 1; }
  ! grep -q "prisma target" <<<"$out" || { echo "GUARD FAILED ($url): reached connection step"; exit 1; }
  echo "ok refused: $url"
done
```
Then prove a valid target is accepted: `cd apps/api && scripts/prisma-test-target.sh --version` must print `prisma target: postgresql://***@127.0.0.1:5432/flamboyan_test | shadow: flamboyan_shadow` followed by the Prisma version (run it with `/bin/bash` 3.2 on macOS as well as any newer bash on PATH).
Run:
```bash
cd apps/api && scripts/prisma-test-target.sh migrate dev --create-only --name po_correction_rate_lock
```
The script prints the target before Prisma runs; stop if it is not `127.0.0.1:5432/flamboyan_test`. If Prisma reports drift and asks to reset the test DB, stop and ask the user (do not reset). Rename the folder to `20261012120000_po_correction_rate_lock` if the timestamp differs.

Edit the generated SQL: keep Prisma's DDL for the enum, correction columns, `reason DROP NOT NULL`, FKs and indexes; make sure the three item columns are added **nullable** (no `SET NOT NULL` anywhere), then append:

```sql
-- backfill:start
UPDATE "purchase_order_items" AS item
SET "unit_price_idr" = ROUND(item."unit_price" * po."exchange_rate", 2),
    "line_total"     = ROUND(item."ordered_qty" * item."unit_price", 2),
    "line_total_idr" = ROUND(ROUND(item."ordered_qty" * item."unit_price", 2) * po."exchange_rate", 2)
FROM "purchase_orders" AS po
WHERE po."id" = item."po_id" AND item."line_total" IS NULL;
-- backfill:end
```
Postgres `ROUND(numeric, 2)` rounds half away from zero = `ROUND_HALF_UP` for these non-negative values.

- [ ] **Step 5: Apply to the test DB and run the tests**

Run: `cd apps/api && scripts/prisma-test-target.sh migrate deploy && bunx prisma generate && bun test src/test/migration/po-correction-rate-lock.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/20261012120000_po_correction_rate_lock apps/api/scripts/prisma-test-target.sh apps/api/src/test/migration/po-correction-rate-lock.test.ts
git commit -m "feat(purchase): schema for anchored PO corrections and approval rate snapshot"
```
Columns are nullable, so the existing writer (`createItemsAndAllocationsBatch`) and every direct `purchaseOrderItem.create` fixture (7 in `apps/api/src/test`) still typecheck — the hook stays green.

---

### Task 2: Shared contract — expand (additive only)

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`

**Files:**
- Modify: `packages/shared/src/enums.ts`
- Modify: `packages/shared/src/purchase/approval/approval.schema.ts`
- Modify: `packages/shared/src/purchase/po/po.schema.ts:270-290` (item), `:410-440` (header/list)
- Test: `packages/shared/src/purchase/approval/approval.schema.test.ts`, `packages/shared/src/purchase/po/po.schema.test.ts`

**Interfaces — Produces:**
- `PurchaseApprovalCorrectionField`, `PurchaseApprovalCorrectionFieldEnumSchema`, `PurchaseApprovalCorrectionFieldDTO`
- `PurchaseApprovalCorrectionOutcome`, `PurchaseApprovalCorrectionOutcomeEnumSchema`, `PurchaseApprovalCorrectionOutcomeDTO`
- `RequestPurchaseOrderCorrectionSchema` / `RequestPurchaseOrderCorrectionDTO` (`z.input`)
- `PurchaseOrderCorrectionInputDTO` = element type of `corrections`
- `ResponsePurchaseApprovalCorrectionSchema` / `DTO`
- `RequestPurchaseOrderApproveSchema` / `DTO` with `expected_exchange_rate_history_id: string | null`
- `ResponsePurchaseOrderApprovalPreviewSchema` / `DTO`
- `ResponsePurchaseOrderDTO` gains `exchange_rate_history_id?: string | null`, `rate_locked?: boolean`, `correction_requested?: boolean`, item `unit_price_idr?: number` — **optional during expand**; `open_correction_count` kept until Task 15.
- Expand-phase compatibility (all removed/tightened in Task 15): `RequestPurchaseOrderCorrectionSchema.corrections` accepts the anchored union **or** the legacy row shape; `RequestPurchaseOrderApproveSchema.expected_exchange_rate_history_id` is `.optional()`; new `ResponsePurchaseApprovalCorrectionSchema` keys are `.optional()`, `field` stays `z.string().nullable()`, `target_id` kept optional.
- Hook-green rule: consumers change **only** through the two compatibility adapters in Step 6 (same commit), and everything must typecheck and pass. Verified touch points: `apps/api/src/modules/application/purchase/po/po.service.ts:2545-2547` (reads `target_id`/`previous_value` on the now-union rows) and `apps/web/src/features/purchase/po/components/actions/request-correction-dialog.tsx:9,19,35,107` (form typed from the request schema). Any other consumer error stops the task.
- Temporary export (EXPAND ONLY, deleted in Task 15): `RequestPurchaseOrderLegacyCorrectionSchema` / `RequestPurchaseOrderLegacyCorrectionDTO` — the old request shape, used only by the old dialog until Task 11 rewrites it. Documented R005 exception: transitional, not a derived Create/Update pair.

- [ ] **Step 1: Write failing contract tests** (append to `approval.schema.test.ts`)

```ts
import { describe, expect, test } from "bun:test";
import {
    RequestPurchaseOrderApproveSchema,
    RequestPurchaseOrderCorrectionSchema,
    ResponsePurchaseApprovalCorrectionSchema,
    ResponsePurchaseOrderApprovalPreviewSchema,
} from "./approval.schema.js";

const base = { expected_version: 3, reason: "Nego ulang harga" };

describe("RequestPurchaseOrderCorrectionSchema", () => {
    test("accepts reason-only and anchored suggestions", () => {
        expect(RequestPurchaseOrderCorrectionSchema.safeParse(base).success).toBe(true);
        const parsed = RequestPurchaseOrderCorrectionSchema.safeParse({
            ...base,
            corrections: [
                { scope: "PO_ITEM", rm_slug: "rm-ethanol", field: "ordered_qty", suggested_value: 80 },
                { scope: "PO_ITEM", rm_slug: "rm-ethanol", field: "unit_price", suggested_value: 2.3, reason: "harga nego" },
                { scope: "PAYMENT_TERM", sort_order: 0, field: "percent_of_total", suggested_value: 50 },
                { scope: "PAYMENT_TERM", sort_order: 1, field: "due_date", suggested_value: "2026-12-01" },
                { scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 90 },
                { scope: "CHARGE", sort_order: 1, field: "percent_value", suggested_value: 2.5 },
            ],
        });
        expect(parsed.success).toBe(true);
    });

    test("anchored rows reject client previous_value, target_id and wrong field types", () => {
        const accepts = (correction: Record<string, string | number>) =>
            RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: [correction] }).success;
        expect(accepts({ scope: "PO_ITEM", rm_slug: "x", field: "ordered_qty", suggested_value: 1, previous_value: 2 })).toBe(false);
        expect(accepts({ scope: "PO_ITEM", rm_slug: "x", field: "ordered_qty", suggested_value: 1, target_id: "uuid" })).toBe(false);
        expect(accepts({ scope: "PO_ITEM", rm_slug: "x", field: "due_date", suggested_value: 1 })).toBe(false);
    });

    test("expand phase: legacy row shape is still accepted (removed in Task 15)", () => {
        const legacy = { scope: "PO_ITEM", target_id: "item-1", field: "ordered_qty", reason: "Sesuaikan forecast" };
        expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: [legacy] }).success).toBe(true);
    });

    test("enforces precision and ranges", () => {
        const one = (correction: Record<string, string | number>) =>
            RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: [correction] }).success;
        expect(one({ scope: "PO_ITEM", rm_slug: "x", field: "ordered_qty", suggested_value: 0 })).toBe(false);
        expect(one({ scope: "PO_ITEM", rm_slug: "x", field: "ordered_qty", suggested_value: 1.234 })).toBe(false);
        expect(one({ scope: "PO_ITEM", rm_slug: "x", field: "unit_price", suggested_value: 0 })).toBe(true);
        expect(one({ scope: "PAYMENT_TERM", sort_order: 0, field: "percent_of_total", suggested_value: 100.5 })).toBe(false);
        expect(one({ scope: "PAYMENT_TERM", sort_order: -1, field: "percent_of_total", suggested_value: 10 })).toBe(false);
        expect(one({ scope: "PAYMENT_TERM", sort_order: 0, field: "due_date", suggested_value: "01/12/2026" })).toBe(false);
        expect(one({ scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 0 })).toBe(false);
    });

    test("rejects duplicate anchor+field", () => {
        const parsed = RequestPurchaseOrderCorrectionSchema.safeParse({
            ...base,
            corrections: [
                { scope: "PO_ITEM", rm_slug: "rm-a", field: "ordered_qty", suggested_value: 2 },
                { scope: "PO_ITEM", rm_slug: "rm-a", field: "ordered_qty", suggested_value: 3 },
            ],
        });
        expect(parsed.success).toBe(false);
    });

    test("still requires a non-empty general reason", () => {
        expect(RequestPurchaseOrderCorrectionSchema.safeParse({ expected_version: 1, reason: "  " }).success).toBe(false);
    });
});

describe("approve + preview + correction response", () => {
    test("approve accepts the previewed snapshot id (optional during expand)", () => {
        expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2 }).success).toBe(true);
        expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2, expected_exchange_rate_history_id: "" }).success).toBe(false);
        expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2, expected_exchange_rate_history_id: null }).success).toBe(true);
        expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2, expected_exchange_rate_history_id: "abc" }).success).toBe(true);
    });

    test("preview parses", () => {
        const parsed = ResponsePurchaseOrderApprovalPreviewSchema.safeParse({
            currency: "USD", exchange_rate: 16245, exchange_rate_history_id: "snap", fetched_at: "2026-10-12T01:00:00.000Z",
            stale: false, subtotal_amount: 100, subtotal_amount_idr: 1624500, total_amount: 110, total_amount_idr: 1786950,
            draft_total_amount_idr: 1780000,
        });
        expect(parsed.success).toBe(true);
    });

    test("correction response accepts a legacy row", () => {
        const parsed = ResponsePurchaseApprovalCorrectionSchema.safeParse({
            id: "c1", scope: "PO_HEADER", field: null, anchor_rm_slug: null, anchor_sort_order: null, anchor_label: null,
            previous_value: null, suggested_value: null, reason: "Ubah jumlah menjadi 10", status: "ADDRESSED",
            outcome: null, outcome_value: null, is_legacy: true, addressed_at: null, created_at: new Date(),
        });
        expect(parsed.success).toBe(true);
    });
});
```

Append to `po.schema.test.ts` a test that a list row with the new optional keys parses, and that the existing `open_correction_count` test (line ~794) still passes unchanged:

```ts
test("list row accepts correction_requested, rate_locked and exchange_rate_history_id", () => {
    const row = { ...buildListRowFixture(), correction_requested: true, rate_locked: false, exchange_rate_history_id: null };
    expect(ResponsePurchaseOrderSchema.safeParse(row).success).toBe(true);
});
```
If `po.schema.test.ts` has no list-row fixture builder, add `buildListRowFixture()` at the top of the file returning the minimum strict header object already used by its existing list tests (copy the literal from the nearest existing list-row test, adding the two new header fields).

- [ ] **Step 2: Run to verify they fail**

Run: `cd packages/shared && bun test src/purchase/approval src/purchase/po/po.schema.test.ts`
Expected: FAIL (exports missing / old shapes).

- [ ] **Step 3: Enums** (`packages/shared/src/enums.ts`, next to `PurchaseApprovalCorrectionStatus`)

```ts
export const PurchaseApprovalCorrectionField = ["ordered_qty", "unit_price", "percent_of_total", "due_date", "fixed_amount", "percent_value"] as const;
export const PurchaseApprovalCorrectionOutcome = ["APPLIED", "CHANGED", "UNCHANGED", "REMOVED"] as const;
// with the other EnumSchemas:
export const PurchaseApprovalCorrectionFieldEnumSchema = z.enum(PurchaseApprovalCorrectionField);
export const PurchaseApprovalCorrectionOutcomeEnumSchema = z.enum(PurchaseApprovalCorrectionOutcome);
// with the other DTO types:
export type PurchaseApprovalCorrectionFieldDTO = z.infer<typeof PurchaseApprovalCorrectionFieldEnumSchema>;
export type PurchaseApprovalCorrectionOutcomeDTO = z.infer<typeof PurchaseApprovalCorrectionOutcomeEnumSchema>;
```

- [ ] **Step 4: Rewrite `approval.schema.ts` correction/approve parts**

```ts
import { z } from "zod";
import { zDate } from "../../lib/boundary.js";
import {
  PurchaseApprovalCorrectionFieldEnumSchema,
  PurchaseApprovalCorrectionOutcomeEnumSchema,
  PurchaseApprovalCorrectionScopeEnumSchema,
  PurchaseApprovalCorrectionStatusEnumSchema,
  PurchaseApprovalDecisionEnumSchema,
  SupplierCurrency,
} from "../../enums.js";

// Precision rules mirror po.schema.ts (cannot import it: po.schema imports this file).
const hasPrecision = (scale: number) => (value: number): boolean =>
  Math.abs(value * scale - Math.round(value * scale)) < 1e-8;
const CorrectionQuantity = z.number().finite().min(0.01).max(1_000_000_000).refine(hasPrecision(100), "Maksimal 2 angka desimal");
const CorrectionMoney = z.number().finite().min(0).max(1_000_000_000).refine(hasPrecision(100), "Maksimal 2 angka desimal");
const CorrectionPositiveMoney = CorrectionMoney.refine((value) => value > 0, "Nominal wajib lebih dari 0");
const CorrectionPercent = z.number().finite().min(0.01, "Persentase minimal 0.01").max(100, "Persentase maksimal 100").refine(hasPrecision(100), "Maksimal 2 angka di belakang koma");
const CorrectionSortOrder = z.number().int().min(0).max(19);
const CorrectionNote = z.string().trim().min(1).max(500).nullable().optional();

const ItemCorrection = z.object({
  scope: z.literal("PO_ITEM"),
  rm_slug: z.string().trim().min(1).max(255),
  field: z.enum(["ordered_qty", "unit_price"]),
  suggested_value: z.number(),
  reason: CorrectionNote,
}).strict().superRefine((value, ctx) => {
  const result = (value.field === "ordered_qty" ? CorrectionQuantity : CorrectionMoney).safeParse(value.suggested_value);
  if (!result.success) ctx.addIssue({ code: "custom", path: ["suggested_value"], message: result.error.issues[0]?.message ?? "Nilai tidak valid" });
});
const TermPercentCorrection = z.object({
  scope: z.literal("PAYMENT_TERM"), sort_order: CorrectionSortOrder, field: z.literal("percent_of_total"),
  suggested_value: CorrectionPercent, reason: CorrectionNote,
}).strict();
const TermDueDateCorrection = z.object({
  scope: z.literal("PAYMENT_TERM"), sort_order: CorrectionSortOrder, field: z.literal("due_date"),
  suggested_value: z.iso.date("Format tanggal YYYY-MM-DD"), reason: CorrectionNote,
}).strict();
const ChargeCorrection = z.object({
  scope: z.literal("CHARGE"), sort_order: CorrectionSortOrder, field: z.enum(["fixed_amount", "percent_value"]),
  suggested_value: z.number(), reason: CorrectionNote,
}).strict().superRefine((value, ctx) => {
  const result = (value.field === "fixed_amount" ? CorrectionPositiveMoney : CorrectionPercent).safeParse(value.suggested_value);
  if (!result.success) ctx.addIssue({ code: "custom", path: ["suggested_value"], message: result.error.issues[0]?.message ?? "Nilai tidak valid" });
});

export const PurchaseOrderCorrectionInputSchema = z.union([ItemCorrection, TermPercentCorrection, TermDueDateCorrection, ChargeCorrection]);
export type PurchaseOrderCorrectionInputDTO = z.input<typeof PurchaseOrderCorrectionInputSchema>;

export const correctionAnchorKey = (correction: { scope: string; field: string; rm_slug?: string; sort_order?: number }): string =>
  `${correction.scope}:${correction.rm_slug ?? correction.sort_order ?? ""}:${correction.field}`;

// EXPAND ONLY — removed in Task 15. Old web dialog shape; the API rejects it with 400 from Task 5 on.
const LegacyCorrectionInputSchema = z.object({
  scope: PurchaseApprovalCorrectionScopeEnumSchema,
  target_id: z.string().trim().min(1).max(255).nullable().optional(),
  field: z.string().trim().min(1).max(100).optional(),
  previous_value: z.json().nullable().optional(),
  suggested_value: z.json().nullable().optional(),
  reason: z.string().trim().min(1).max(500),
}).strict();
// Input and output types are identical for these schemas (no transforms), so the guard works on DTO and parsed values.
export type AnyPurchaseOrderCorrectionInputDTO = PurchaseOrderCorrectionInputDTO | z.input<typeof LegacyCorrectionInputSchema>;
export const isAnchoredCorrectionInput = (correction: AnyPurchaseOrderCorrectionInputDTO): correction is PurchaseOrderCorrectionInputDTO =>
  "rm_slug" in correction || "sort_order" in correction;

// EXPAND ONLY — old dialog form schema; deleted in Task 15.
export const RequestPurchaseOrderLegacyCorrectionSchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
  corrections: z.array(LegacyCorrectionInputSchema).max(100).optional(),
}).strict();
export type RequestPurchaseOrderLegacyCorrectionDTO = z.input<typeof RequestPurchaseOrderLegacyCorrectionSchema>;

export const RequestPurchaseOrderCorrectionSchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
  corrections: z.array(z.union([PurchaseOrderCorrectionInputSchema, LegacyCorrectionInputSchema])).max(100).optional(),
}).strict().superRefine((value, ctx) => {
  const seen = new Set<string>();
  (value.corrections ?? []).forEach((correction, index) => {
    if (!isAnchoredCorrectionInput(correction)) return;
    const key = correctionAnchorKey(correction);
    if (seen.has(key)) ctx.addIssue({ code: "custom", path: ["corrections", index], message: "Usulan untuk baris dan field yang sama sudah ada" });
    seen.add(key);
  });
});
export type RequestPurchaseOrderCorrectionDTO = z.input<typeof RequestPurchaseOrderCorrectionSchema>;

export const RequestPurchaseOrderApproveSchema = z.object({
  expected_version: z.number().int().positive(),
  expected_exchange_rate_history_id: z.string().min(1).nullable().optional(), // `.optional()` dropped in Task 15
}).strict();
export type RequestPurchaseOrderApproveDTO = z.input<typeof RequestPurchaseOrderApproveSchema>;

export const ResponsePurchaseOrderApprovalPreviewSchema = z.object({
  currency: z.enum(SupplierCurrency),
  exchange_rate: z.number().positive(),
  exchange_rate_history_id: z.string().nullable(),
  fetched_at: zDate.nullable(),
  stale: z.boolean(),
  subtotal_amount: z.number().nonnegative(),
  subtotal_amount_idr: z.number().nonnegative(),
  total_amount: z.number().nonnegative(),
  total_amount_idr: z.number().nonnegative(),
  draft_total_amount_idr: z.number().nonnegative(),
}).strict();
export type ResponsePurchaseOrderApprovalPreviewDTO = z.infer<typeof ResponsePurchaseOrderApprovalPreviewSchema>;

export const ResponsePurchaseApprovalCorrectionSchema = z.object({
  id: z.string(),
  scope: PurchaseApprovalCorrectionScopeEnumSchema,
  // Expand: `field` stays a nullable string and the new keys are optional; Task 15 types `field`
  // as PurchaseApprovalCorrectionFieldEnumSchema.nullable(), makes the new keys required and drops `target_id`.
  target_id: z.string().nullable().optional(),
  field: z.string().nullable(),
  anchor_rm_slug: z.string().nullable().optional(),
  anchor_sort_order: z.number().int().nonnegative().nullable().optional(),
  anchor_label: z.string().nullable().optional(),
  previous_value: z.json().nullable(),
  suggested_value: z.json().nullable(),
  reason: z.string().nullable(),
  status: PurchaseApprovalCorrectionStatusEnumSchema,
  outcome: PurchaseApprovalCorrectionOutcomeEnumSchema.nullable().optional(),
  outcome_value: z.json().nullable().optional(),
  is_legacy: z.boolean().optional(),
  addressed_at: zDate.nullable(),
  created_at: zDate,
}).strict();
export type ResponsePurchaseApprovalCorrectionDTO = z.infer<typeof ResponsePurchaseApprovalCorrectionSchema>;
```
Keep `RequestPurchaseOrderSubmitSchema` and `ResponsePurchaseApprovalSchema` as-is. Remove the old `PurchaseApprovalCorrectionInputSchema` (replaced by `LegacyCorrectionInputSchema`, whose `target_id` is now `.nullable()` — this also fixes the "clear the target input" crash for the old dialog during the transition). Check `SupplierCurrency` is exported from `enums.ts` (it is, line 11).

- [ ] **Step 5: `po.schema.ts` additions**

In `PurchaseOrderItemResponseSchema` after `unit_price`: `unit_price_idr: z.number().nonnegative().optional(),` (required in Task 15).
In `ResponsePurchaseOrderSchema` header next to `exchange_rate_date`: `exchange_rate_history_id: z.string().nullable().optional(), rate_locked: z.boolean().optional(),` (required in Task 15).
Next to `open_correction_count` (kept until Task 15) add:
```ts
  // List-only: DRAFT whose latest approval is CORRECTION_REQUESTED (reason-only included).
  correction_requested: z.boolean().optional(),
```

- [ ] **Step 6: Compatibility adapters (same commit)**

API — `requestPurchaseOrderCorrection` (`po.service.ts:2545-2547`): narrow before the existing `createMany`; anchored rows are not persisted until Task 5 replaces this block.
```ts
const legacyCorrections = (body.corrections ?? []).map((correction) => {
    if (isAnchoredCorrectionInput(correction)) {
        throw new BadRequestError("Koreksi per baris belum aktif pada versi ini", "PURCHASE_CORRECTION_ANCHOR_NOT_FOUND");
    }
    return correction;
});
// ...then the existing createMany, iterating `legacyCorrections` instead of `body.corrections` (body unchanged).
```
Add an API test in `apps/api/src/test/purchase/po/po.approval.test.ts`: an anchored row returns 400 `PURCHASE_CORRECTION_ANCHOR_NOT_FOUND` and the PO stays `PENDING_APPROVAL` (this test is replaced in Task 5 by the real anchored tests). The narrowing must run before the approval update (move it above `tx.purchaseApproval.update`) so a rejected request writes nothing.

Web — `request-correction-dialog.tsx`: replace the import and the two type/resolver usages of `RequestPurchaseOrderCorrectionSchema` with `RequestPurchaseOrderLegacyCorrectionSchema` (lines 9, 19, 35). No other change; the old dialog keeps working until Task 11.

- [ ] **Step 7: Run shared tests + typecheck + consumers**

Run: `cd packages/shared && bun test src/purchase && bun run typecheck`; `cd ../../apps/api && bun run typecheck && bun test src/test/purchase/po/po.approval.test.ts src/test/purchase/po/po.routes.test.ts`; `cd ../web && bun run typecheck && bunx vitest run src/test/purchase/po`; root `bun run check` (enum parity Prisma `PurchaseApprovalCorrectionOutcome` ↔ shared). All must pass before committing.

- [ ] **Step 8: Commit**

```bash
git add packages/shared/src/enums.ts packages/shared/src/purchase apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.approval.test.ts apps/web/src/features/purchase/po/components/actions/request-correction-dialog.tsx
git commit -m "feat(shared): expand PO contract with anchored corrections, approval preview and rate lock"
```

---

### Task 3: Shared pure correction-outcome module (contract gate)

**REQUIRED SKILL:** `backend-type-safety`, `superpowers:test-driven-development`

**Files:**
- Create: `packages/shared/src/purchase/approval/correction-outcome.ts`
- Test: `packages/shared/src/purchase/approval/correction-outcome.test.ts`
- Modify: `packages/shared/package.json` `exports` only if subpath exports are enumerated (check `"./purchase/*"` pattern first; add `"./purchase/approval/correction-outcome"` only when needed).

**Interfaces — Produces:**
```ts
export type CorrectionValue = number | string;          // string = YYYY-MM-DD (due_date)
export type CorrectionTarget =
  | { scope: "PO_ITEM"; rm_slug: string; field: "ordered_qty" | "unit_price" }
  | { scope: "PAYMENT_TERM"; sort_order: number; field: "percent_of_total" | "due_date" }
  | { scope: "CHARGE"; sort_order: number; field: "fixed_amount" | "percent_value" };
export type CorrectionRowsSnapshot = {
  items: ReadonlyArray<{ rm_slug: string; ordered_qty: number; unit_price: number }>;
  payment_terms: ReadonlyArray<{ percent_of_total: number; due_date: string }>;  // index = sort_order
  charges: ReadonlyArray<{ charge_type: "PERCENT" | "FIXED"; percent_value: number | null; fixed_amount: number | null }>;
};
export type CurrentCorrectionValue = { kind: "value"; value: CorrectionValue } | { kind: "removed" } | { kind: "not_applicable" };
export function readCurrentCorrectionValue(target: CorrectionTarget, rows: CorrectionRowsSnapshot): CurrentCorrectionValue;
export function correctionValuesEqual(field: PurchaseApprovalCorrectionFieldDTO, a: CorrectionValue, b: CorrectionValue): boolean;
export function resolveCorrectionOutcome(input: { target: CorrectionTarget; previous_value: CorrectionValue; suggested_value: CorrectionValue }, rows: CorrectionRowsSnapshot): { outcome: PurchaseApprovalCorrectionOutcomeDTO; outcome_value: CorrectionValue | null };
export function toCorrectionDay(value: Date | string): string;  // YYYY-MM-DD (UTC)
```

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, test } from "bun:test";
import { correctionValuesEqual, readCurrentCorrectionValue, resolveCorrectionOutcome, toCorrectionDay, type CorrectionRowsSnapshot } from "./correction-outcome.js";

const rows: CorrectionRowsSnapshot = {
    items: [{ rm_slug: "rm-a", ordered_qty: 80, unit_price: 2.3 }],
    payment_terms: [{ percent_of_total: 30, due_date: "2026-11-10" }, { percent_of_total: 70, due_date: "2026-12-10" }],
    charges: [{ charge_type: "FIXED", percent_value: null, fixed_amount: 90 }, { charge_type: "PERCENT", percent_value: 2, fixed_amount: null }],
};

describe("resolveCorrectionOutcome", () => {
    test("APPLIED when current equals suggestion (2-dp tolerant)", () => {
        expect(resolveCorrectionOutcome({ target: { scope: "PO_ITEM", rm_slug: "rm-a", field: "ordered_qty" }, previous_value: 100, suggested_value: 80.001 }, rows))
            .toEqual({ outcome: "APPLIED", outcome_value: 80 });
    });
    test("UNCHANGED when current equals the snapshot", () => {
        expect(resolveCorrectionOutcome({ target: { scope: "PAYMENT_TERM", sort_order: 0, field: "percent_of_total" }, previous_value: 30, suggested_value: 50 }, rows).outcome).toBe("UNCHANGED");
    });
    test("CHANGED when current differs from both", () => {
        expect(resolveCorrectionOutcome({ target: { scope: "PO_ITEM", rm_slug: "rm-a", field: "unit_price" }, previous_value: 2.5, suggested_value: 2.2 }, rows))
            .toEqual({ outcome: "CHANGED", outcome_value: 2.3 });
    });
    test("REMOVED when the anchor disappeared", () => {
        expect(resolveCorrectionOutcome({ target: { scope: "PO_ITEM", rm_slug: "rm-gone", field: "ordered_qty" }, previous_value: 1, suggested_value: 2 }, rows))
            .toEqual({ outcome: "REMOVED", outcome_value: null });
        expect(resolveCorrectionOutcome({ target: { scope: "CHARGE", sort_order: 5, field: "fixed_amount" }, previous_value: 1, suggested_value: 2 }, rows).outcome).toBe("REMOVED");
    });
    test("charge type flipped → CHANGED with null value", () => {
        expect(resolveCorrectionOutcome({ target: { scope: "CHARGE", sort_order: 1, field: "fixed_amount" }, previous_value: 120, suggested_value: 90 }, rows))
            .toEqual({ outcome: "CHANGED", outcome_value: null });
    });
    test("due dates compare by day", () => {
        expect(resolveCorrectionOutcome({ target: { scope: "PAYMENT_TERM", sort_order: 1, field: "due_date" }, previous_value: "2026-11-01", suggested_value: "2026-12-10" }, rows).outcome).toBe("APPLIED");
    });
});

describe("helpers", () => {
    test("correctionValuesEqual numeric at 2 dp, dates by day", () => {
        expect(correctionValuesEqual("unit_price", 2.304, 2.3)).toBe(true);
        expect(correctionValuesEqual("unit_price", 2.31, 2.3)).toBe(false);
        expect(correctionValuesEqual("due_date", "2026-12-10", "2026-12-10")).toBe(true);
    });
    test("toCorrectionDay normalizes Date and ISO strings", () => {
        expect(toCorrectionDay(new Date("2026-12-10T00:00:00.000Z"))).toBe("2026-12-10");
        expect(toCorrectionDay("2026-12-10T05:00:00.000Z")).toBe("2026-12-10");
    });
    test("readCurrentCorrectionValue reports not_applicable for the other charge type", () => {
        expect(readCurrentCorrectionValue({ scope: "CHARGE", sort_order: 0, field: "percent_value" }, rows)).toEqual({ kind: "not_applicable" });
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd packages/shared && bun test src/purchase/approval/correction-outcome.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement**

```ts
// packages/shared/src/purchase/approval/correction-outcome.ts
import type { PurchaseApprovalCorrectionFieldDTO, PurchaseApprovalCorrectionOutcomeDTO } from "../../enums.js";

export type CorrectionValue = number | string;
export type CorrectionTarget =
  | { scope: "PO_ITEM"; rm_slug: string; field: "ordered_qty" | "unit_price" }
  | { scope: "PAYMENT_TERM"; sort_order: number; field: "percent_of_total" | "due_date" }
  | { scope: "CHARGE"; sort_order: number; field: "fixed_amount" | "percent_value" };
export type CorrectionRowsSnapshot = {
  items: ReadonlyArray<{ rm_slug: string; ordered_qty: number; unit_price: number }>;
  payment_terms: ReadonlyArray<{ percent_of_total: number; due_date: string }>;
  charges: ReadonlyArray<{ charge_type: "PERCENT" | "FIXED"; percent_value: number | null; fixed_amount: number | null }>;
};
export type CurrentCorrectionValue = { kind: "value"; value: CorrectionValue } | { kind: "removed" } | { kind: "not_applicable" };

export const toCorrectionDay = (value: Date | string): string =>
  (typeof value === "string" ? value : value.toISOString()).slice(0, 10);

export function correctionValuesEqual(field: PurchaseApprovalCorrectionFieldDTO, a: CorrectionValue, b: CorrectionValue): boolean {
  if (field === "due_date") return toCorrectionDay(String(a)) === toCorrectionDay(String(b));
  return typeof a === "number" && typeof b === "number" && Math.round(a * 100) === Math.round(b * 100);
}

export function readCurrentCorrectionValue(target: CorrectionTarget, rows: CorrectionRowsSnapshot): CurrentCorrectionValue {
  switch (target.scope) {
    case "PO_ITEM": {
      const item = rows.items.find((row) => row.rm_slug === target.rm_slug);
      if (!item) return { kind: "removed" };
      return { kind: "value", value: target.field === "ordered_qty" ? item.ordered_qty : item.unit_price };
    }
    case "PAYMENT_TERM": {
      const term = rows.payment_terms[target.sort_order];
      if (!term) return { kind: "removed" };
      return { kind: "value", value: target.field === "percent_of_total" ? term.percent_of_total : toCorrectionDay(term.due_date) };
    }
    case "CHARGE": {
      const charge = rows.charges[target.sort_order];
      if (!charge) return { kind: "removed" };
      if (target.field === "fixed_amount") return charge.charge_type === "FIXED" && charge.fixed_amount !== null ? { kind: "value", value: charge.fixed_amount } : { kind: "not_applicable" };
      return charge.charge_type === "PERCENT" && charge.percent_value !== null ? { kind: "value", value: charge.percent_value } : { kind: "not_applicable" };
    }
  }
}

export function resolveCorrectionOutcome(
  input: { target: CorrectionTarget; previous_value: CorrectionValue; suggested_value: CorrectionValue },
  rows: CorrectionRowsSnapshot,
): { outcome: PurchaseApprovalCorrectionOutcomeDTO; outcome_value: CorrectionValue | null } {
  const current = readCurrentCorrectionValue(input.target, rows);
  if (current.kind === "removed") return { outcome: "REMOVED", outcome_value: null };
  if (current.kind === "not_applicable") return { outcome: "CHANGED", outcome_value: null };
  const field = input.target.field;
  const value = typeof current.value === "number" ? Math.round(current.value * 100) / 100 : current.value;
  if (correctionValuesEqual(field, value, input.suggested_value)) return { outcome: "APPLIED", outcome_value: value };
  if (correctionValuesEqual(field, value, input.previous_value)) return { outcome: "UNCHANGED", outcome_value: value };
  return { outcome: "CHANGED", outcome_value: value };
}
```

- [ ] **Step 4: Run tests**

Run: `cd packages/shared && bun test src/purchase/approval && bun run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit (contract gate — hand this SHA to both tracks)**

```bash
git add packages/shared/src/purchase/approval/correction-outcome.ts packages/shared/src/purchase/approval/correction-outcome.test.ts packages/shared/package.json
git commit -m "feat(shared): pure PO correction outcome resolver"
```
Record the commit SHA under "Contract commit" in this plan's Execution Context.

---

### Task 4: API — item snapshot writers, detail/list mapping, correction mapping

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` — `PURCHASE_ORDER_COLUMNS` + `LockedPurchaseOrderRow` (~407), `PurchaseOrderItemPayload` (~602), `PurchaseOrderDetailPayload.approvals` (~673), `mapPurchaseOrderDetail` (~730-850), `resolveDetail` (~1170-1262), `createItemsAndAllocationsBatch` (~2153), list row type/mapper (~886-935)
- Test: `apps/api/src/test/purchase/po/po.correction.test.ts` (create; fixtures copied from `po.approval.test.ts` lines 14-124 — same cleanup + `seedPendingPo`, extended below)

**Interfaces:**
- Consumes: Task 2 DTOs, Task 3 `toCorrectionDay`.
- Produces (internal, used by Tasks 5-8):
```ts
const lineSnapshot = (orderedQty: Prisma.Decimal, unitPrice: Prisma.Decimal, rate: Prisma.Decimal) => ({
    unit_price_idr: round2(unitPrice.mul(rate)),
    line_total: round2(orderedQty.mul(unitPrice)),
    line_total_idr: round2(round2(orderedQty.mul(unitPrice)).mul(rate)),
});
const isRateLocked = (status: PurchaseOrderStatus): boolean => status !== "DRAFT" && status !== "PENDING_APPROVAL";
const mapApprovalCorrection = (correction: CorrectionWithAnchor): ResponsePurchaseApprovalCorrectionDTO;
type CorrectionWithAnchor = Prisma.PurchaseApprovalCorrectionGetPayload<{ include: { anchor_rm: { select: { slug: true; barcode: true; name: true } } } }>;
```

- [ ] **Step 1: Write the failing tests** (in `po.correction.test.ts`; extend `seedPendingPo` to accept `{ currency?: "IDR" | "USD"; exchangeRate?: number; terms?: Array<{ percent_of_total: number; due_date: Date }>; charges?: ChargeInput[] }` and pass them to `createDraft`, plus `exchange_rate`/`exchange_rate_date` for USD)

```ts
describe("PO item snapshots and correction mapping", () => {
    test("draft save persists line snapshots with the draft rate", async () => {
        const slug = await seedDraftPo({ currency: "USD", exchangeRate: 16000, unitPrice: 2.5, qty: 100 });
        const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } } });
        expect(item.line_total.toFixed(2)).toBe("250.00");
        expect(item.unit_price_idr.toFixed(2)).toBe("40000.00");
        expect(item.line_total_idr.toFixed(2)).toBe("4000000.00");
        const po = await detail(slug, systemActor);
        expect(po.items?.[0]?.unit_price_idr).toBe(40000);
        expect(po.rate_locked).toBe(false);
        expect(po.exchange_rate_history_id).toBeNull();
    });

    test("legacy correction row maps read-only without throwing", async () => {
        const slug = await seedPendingPo("LOCAL");
        const approval = await prisma.purchaseApproval.findFirstOrThrow({ where: { po: { slug } } });
        await prisma.purchaseApprovalCorrection.create({ data: {
            purchase_approval_id: approval.id, scope: "PO_HEADER", target_id: "orphan-uuid", field: "something_else",
            reason: "Ubah jumlah menjadi 10",
        } });
        const po = await detail(slug, systemActor);
        const correction = po.approvals?.[0]?.corrections[0];
        expect(correction).toMatchObject({ is_legacy: true, field: null, anchor_label: null, outcome: null, reason: "Ubah jumlah menjadi 10" });
    });
});
```
(`seedDraftPo` = the first half of `seedPendingPo` without the submit call; `systemActor = { id: "system", role: "staff", perms: [], email: "system@example.test", is_system: true }`. The `purchaseApproval` relation to PO is `po` — verify the relation name in `schema.prisma` `PurchaseApproval` and adjust.)

- [ ] **Step 2: Run to verify it fails**

Run: `cd apps/api && bun test src/test/purchase/po/po.correction.test.ts`
Expected: FAIL (`unit_price_idr` undefined / typecheck).

- [ ] **Step 3: Writers** — in `createItemsAndAllocationsBatch` add an `exchangeRate: Prisma.Decimal` parameter and spread `lineSnapshot(item.orderedQty, item.unitPrice, exchangeRate)` into each `createMany` row. Update both callers (draft create ~2312, draft replace ~3140) to pass the resolved `exchangeRate` already in scope there. Define `lineSnapshot` and `isRateLocked` next to `round2`.

- [ ] **Step 4: Read paths**
  - `LockedPurchaseOrderRow` + `PURCHASE_ORDER_COLUMNS`: add `po.exchange_rate_history_id`.
  - `PurchaseOrderItemPayload`: add `unit_price_idr: Prisma.Decimal`. In `resolveDetail` read the persisted snapshot with a fallback for rows written by the previous API during rollout (columns are nullable):
```ts
const fallback = lineSnapshot(item.ordered_qty, item.unit_price, exchangeRate);
// ...
unit_price_idr: item.unit_price_idr ?? fallback.unit_price_idr,
line_total: item.line_total ?? fallback.line_total,
line_total_idr: item.line_total_idr ?? fallback.line_total_idr,
```
Add a test: set the three columns to `null` on a seeded draft item with `prisma.purchaseOrderItem.update`, then `detail()` returns the formula values.
  - `mapPurchaseOrderDetail` item: `unit_price_idr: toMoneyNumber(item.unit_price_idr)`; header: `exchange_rate_history_id: payload.po.exchange_rate_history_id, rate_locked: isRateLocked(payload.po.status)`.
  - `resolveDetail` approvals include: `include: { corrections: { orderBy: { created_at: "asc" }, include: { anchor_rm: { select: { slug: true, barcode: true, name: true } } } } }`; `PurchaseOrderDetailPayload.approvals` type updated accordingly.
  - Correction mapping:

```ts
const CORRECTION_FIELDS = new Set<string>(PurchaseApprovalCorrectionField);
const mapApprovalCorrection = (correction: CorrectionWithAnchor): ResponsePurchaseApprovalCorrectionDTO => {
    const field = correction.field !== null && CORRECTION_FIELDS.has(correction.field)
        ? PurchaseApprovalCorrectionFieldEnumSchema.parse(correction.field) : null;
    const isLegacy = field === null || (correction.anchor_rm_id === null && correction.anchor_sort_order === null);
    const anchorLabel = isLegacy ? null
        : correction.anchor_rm ? [correction.anchor_rm.barcode, correction.anchor_rm.name].filter(Boolean).join(" · ")
        : correction.scope === "PAYMENT_TERM" ? `Termin #${(correction.anchor_sort_order ?? 0) + 1}`
        : `Biaya #${(correction.anchor_sort_order ?? 0) + 1}`;
    return {
        id: correction.id, scope: correction.scope, field: isLegacy ? null : field,
        anchor_rm_slug: correction.anchor_rm?.slug ?? null, anchor_sort_order: correction.anchor_sort_order,
        anchor_label: anchorLabel,
        previous_value: correction.previous_value, suggested_value: correction.suggested_value,
        reason: correction.reason, status: correction.status, outcome: correction.outcome,
        outcome_value: correction.outcome_value, is_legacy: isLegacy,
        addressed_at: toDate(correction.addressed_at), created_at: correction.created_at,
    };
};
```
Use it in `mapPurchaseOrderDetail` (`corrections: approval.corrections.map(mapApprovalCorrection)`).
  - List mapper (`PurchaseOrderListRowPayload` / `mapPurchaseOrderListRow`): add `exchange_rate_history_id`, `rate_locked: isRateLocked(row.status)`; keep `open_correction_count` for now (removed in Task 8).

- [ ] **Step 5: Run tests + affected suites**

Run: `cd apps/api && bun test src/test/purchase/po/po.correction.test.ts src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.approval.test.ts && bun run typecheck`
Expected: correction tests PASS; existing suites pass except approve/correction call sites that use the old contract (fixed in Tasks 5/7). Record any such failures by name.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.correction.test.ts
git commit -m "feat(purchase): persist PO line IDR snapshots and map anchored corrections"
```

---

### Task 5: API — anchored correction request

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:2524-2552` (`requestPurchaseOrderCorrection`)
- Modify: `apps/api/src/test/purchase/po/po.routes.test.ts:499-530`, `po.approval.test.ts` correction calls (new body)
- Test: `apps/api/src/test/purchase/po/po.correction.test.ts`

**Interfaces:**
- Consumes: `RequestPurchaseOrderCorrectionDTO`, `correctionValuesEqual`, `toCorrectionDay` (Tasks 2-3).
- Produces: rows in `purchase_approval_corrections` with `anchor_rm_id` | `anchor_sort_order`, `field`, server `previous_value` (number, or `YYYY-MM-DD` string), `suggested_value`, `reason` (nullable), `status = OPEN`.

- [ ] **Step 1: Write the failing tests**

```ts
describe("requestPurchaseOrderCorrection — anchored", () => {
    const approver = actor(["purchase:po:local:approve"], approverEmail);

    test("snapshots previous values from the DB and returns PO to DRAFT", async () => {
        const slug = await seedPendingPo("LOCAL", { qty: 100, unitPrice: 1000, terms: [{ percent_of_total: 30, due_date: new Date("2026-11-10") }, { percent_of_total: 70, due_date: new Date("2026-12-10") }], charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 120 }] });
        const rmSlug = (await detail(slug, systemActor)).items![0]!.rm.slug;
        const po = await requestPurchaseOrderCorrection(slug, {
            expected_version: 2, reason: "Nego ulang",
            corrections: [
                { scope: "PO_ITEM", rm_slug: rmSlug, field: "ordered_qty", suggested_value: 80 },
                { scope: "PAYMENT_TERM", sort_order: 0, field: "due_date", suggested_value: "2026-12-01", reason: "mundur" },
                { scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 90 },
            ],
        }, approver, approverEmail);
        expect(po.status).toBe("DRAFT");
        const rows = await prisma.purchaseApprovalCorrection.findMany({ where: { approval: { po: { slug } } }, orderBy: { field: "asc" } });
        expect(rows.map((row) => [row.field, row.previous_value, row.suggested_value])).toEqual([
            ["due_date", "2026-11-10", "2026-12-01"], ["fixed_amount", 120, 90], ["ordered_qty", 100, 80],
        ]);
        expect(rows[2]?.anchor_rm_id).not.toBeNull();
        expect(rows[0]?.anchor_sort_order).toBe(0);
        expect(rows[2]?.reason).toBeNull();
    });

    test("rejects unknown anchors with 400 PURCHASE_CORRECTION_ANCHOR_NOT_FOUND and keeps PENDING_APPROVAL", async () => {
        const slug = await seedPendingPo("LOCAL");
        await expect(requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "PAYMENT_TERM", sort_order: 3, field: "percent_of_total", suggested_value: 50 }] }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_CORRECTION_ANCHOR_NOT_FOUND" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("PENDING_APPROVAL");
    });

    test("rejects a suggestion equal to the current value", async () => {
        const slug = await seedPendingPo("LOCAL", { qty: 100 });
        const rmSlug = (await detail(slug, systemActor)).items![0]!.rm.slug;
        await expect(requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "PO_ITEM", rm_slug: rmSlug, field: "ordered_qty", suggested_value: 100 }] }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_CORRECTION_NO_CHANGE" });
    });

    test("rejects a field that does not fit the charge type", async () => {
        const slug = await seedPendingPo("LOCAL", { charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 120 }] });
        await expect(requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "CHARGE", sort_order: 0, field: "percent_value", suggested_value: 2 }] }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_CORRECTION_FIELD_MISMATCH" });
    });

    test("expand-phase legacy row shape is rejected with 400 before any write", async () => {
        const slug = await seedPendingPo("LOCAL");
        await expect(requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "PO_ITEM", target_id: "item-1", reason: "ubah" }] }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_CORRECTION_ANCHOR_NOT_FOUND" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("PENDING_APPROVAL");
    });

    test("reason-only request still works", async () => {
        const slug = await seedPendingPo("LOCAL");
        const po = await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "Cek ulang" }, approver, approverEmail);
        expect(po.status).toBe("DRAFT");
    });
});
```
`seedPendingPo` options default `qty = 1`, `unitPrice = 1000`, and pass `payment_terms`/`charges` into `createDraft`. Existing 403 and 409 tests in `po.approval.test.ts` keep covering SoD/version (update their bodies to the new contract: `{ expected_version, reason }`).

- [ ] **Step 2: Run to verify fail**

Run: `cd apps/api && bun test src/test/purchase/po/po.correction.test.ts`
Expected: FAIL (old implementation writes `target_id`, no error codes).

- [ ] **Step 3: Implement** — replace the `createMany` block inside `requestPurchaseOrderCorrection` (after SoD check, before approval update) with resolution done **before any write**:

```ts
const corrections = body.corrections ?? [];
const correctionRows = corrections.length === 0 ? [] : await buildCorrectionRows(tx, po.id, approval.id, corrections);
await tx.purchaseApproval.update({ /* unchanged */ });
if (correctionRows.length > 0) await tx.purchaseApprovalCorrection.createMany({ data: correctionRows });
```

```ts
async function buildCorrectionRows(
    tx: Prisma.TransactionClient,
    poId: string,
    approvalId: string,
    input: readonly AnyPurchaseOrderCorrectionInputDTO[],
): Promise<Prisma.PurchaseApprovalCorrectionCreateManyInput[]> {
    // Expand phase: the contract still parses the legacy row shape; the service never stores it.
    const corrections = input.map((correction) => {
        if (!isAnchoredCorrectionInput(correction)) {
            throw new BadRequestError("Format koreksi lama tidak didukung; pilih baris PO yang dikoreksi", "PURCHASE_CORRECTION_ANCHOR_NOT_FOUND");
        }
        return correction;
    });
    const [items, terms, charges] = await Promise.all([
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { rm_id: true, ordered_qty: true, unit_price: true, rm: { select: { slug: true } } } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, select: { sort_order: true, percent_of_total: true, due_date: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, select: { sort_order: true, charge_type: true, percent_value: true, amount: true } }),
    ]);
    const anchorMissing = (): never => { throw new BadRequestError("Baris yang dikoreksi tidak ditemukan pada PO", "PURCHASE_CORRECTION_ANCHOR_NOT_FOUND"); };
    return corrections.map((correction) => {
        let previous: number | string;
        let anchor: { anchor_rm_id: string | null; anchor_sort_order: number | null };
        if (correction.scope === "PO_ITEM") {
            const item = items.find((row) => row.rm.slug === correction.rm_slug) ?? anchorMissing();
            previous = toMoneyNumber(correction.field === "ordered_qty" ? item.ordered_qty : item.unit_price);
            anchor = { anchor_rm_id: item.rm_id, anchor_sort_order: null };
        } else if (correction.scope === "PAYMENT_TERM") {
            const term = terms.find((row) => row.sort_order === correction.sort_order) ?? anchorMissing();
            previous = correction.field === "due_date" ? toCorrectionDay(term.due_date) : toMoneyNumber(term.percent_of_total);
            anchor = { anchor_rm_id: null, anchor_sort_order: term.sort_order };
        } else {
            const charge = charges.find((row) => row.sort_order === correction.sort_order) ?? anchorMissing();
            const fits = correction.field === "fixed_amount" ? charge.charge_type === "FIXED" : charge.charge_type === "PERCENT";
            if (!fits) throw new BadRequestError("Field koreksi tidak sesuai tipe biaya", "PURCHASE_CORRECTION_FIELD_MISMATCH");
            previous = toMoneyNumber(correction.field === "fixed_amount" ? charge.amount : (charge.percent_value ?? new Prisma.Decimal(0)));
            anchor = { anchor_rm_id: null, anchor_sort_order: charge.sort_order };
        }
        if (correctionValuesEqual(correction.field, previous, correction.suggested_value)) {
            throw new BadRequestError("Usulan koreksi sama dengan nilai saat ini", "PURCHASE_CORRECTION_NO_CHANGE");
        }
        return {
            purchase_approval_id: approvalId, scope: correction.scope, field: correction.field,
            ...anchor, previous_value: previous, suggested_value: correction.suggested_value,
            reason: correction.reason ?? null,
        };
    });
}
```
Imports: `BadRequestError` from `../../../../lib/errors.js` (check existing import line), `correctionValuesEqual`, `toCorrectionDay` from `@erp/shared/purchase/approval/correction-outcome`, `isAnchoredCorrectionInput` + `AnyPurchaseOrderCorrectionInputDTO` from `@erp/shared/purchase/approval/approval.schema` (via the BE re-export). `toMoneyNumber` already exists. This block **replaces** the Task 2 compatibility adapter (`legacyCorrections` + old `createMany`); delete the Task 2 adapter test in `po.approval.test.ts` — the anchored tests below supersede it.

- [ ] **Step 4: Update old call sites** — `po.routes.test.ts:516` body → `{ expected_version, reason: "..." }`; any `corrections: [{ scope, target_id, ... }]` usage in tests → remove or convert to the new anchored form.

- [ ] **Step 5: Run**

Run: `cd apps/api && bun test src/test/purchase/po/po.correction.test.ts src/test/purchase/po/po.approval.test.ts src/test/purchase/po/po.routes.test.ts && bun run typecheck`
Expected: PASS except approve call sites (Task 7).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po
git commit -m "feat(purchase): anchored PO correction proposals with server snapshots"
```

---

### Task 6: API — freeze outcomes on resubmit

**REQUIRED SKILL:** `backend-service`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:~2428` (inside `transitionDraftPurchaseOrder`)
- Test: `apps/api/src/test/purchase/po/po.correction.test.ts`

**Interfaces:**
- Consumes: `resolveCorrectionOutcome`, `CorrectionRowsSnapshot`, `toCorrectionDay` (Task 3); correction rows from Task 5.
- Produces: `outcome`, `outcome_value`, `status = ADDRESSED`, `addressed_at` on every OPEN correction of the PO.

- [ ] **Step 1: Write the failing tests**

```ts
describe("resubmit freezes outcomes", () => {
    const approver = actor(["purchase:po:local:approve"], approverEmail);
    const submitter = { id: "system", role: "staff", perms: [], email: submitterEmail, is_system: true } as const;

    test("APPLIED / UNCHANGED / REMOVED / CHANGED (charge type flipped)", async () => {
        const slug = await seedPendingPo("LOCAL", { qty: 100, unitPrice: 1000,
            terms: [{ percent_of_total: 30, due_date: new Date("2026-11-10") }, { percent_of_total: 70, due_date: new Date("2026-12-10") }],
            charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 120 }, { label: "Asuransi", charge_type: "FIXED", fixed_amount: 50 }] });
        const rmSlug = (await detail(slug, systemActor)).items![0]!.rm.slug;
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [
            { scope: "PO_ITEM", rm_slug: rmSlug, field: "ordered_qty", suggested_value: 80 },
            { scope: "PAYMENT_TERM", sort_order: 0, field: "percent_of_total", suggested_value: 50 },
            { scope: "CHARGE", sort_order: 1, field: "fixed_amount", suggested_value: 40 },
            { scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 90 },
        ] }, approver, approverEmail);
        // creator edits: qty 80, terms unchanged, charge #2 removed, charge #1 becomes PERCENT
        await replaceDraftFixture(slug, { qty: 80, charges: [{ label: "Ongkir", charge_type: "PERCENT", percent_value: 2 }] });
        const version = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).version;
        await submitPurchaseOrder(slug, { expected_version: version }, submitter, submitterEmail);
        const rows = await prisma.purchaseApprovalCorrection.findMany({ where: { approval: { po: { slug } } }, orderBy: [{ field: "asc" }, { anchor_sort_order: "asc" }] });
        expect(rows.map((row) => [row.field, row.status, row.outcome, row.outcome_value])).toEqual([
            ["fixed_amount", "ADDRESSED", "CHANGED", null],   // charge #1 flipped to PERCENT
            ["fixed_amount", "ADDRESSED", "REMOVED", null],   // charge #2 deleted
            ["ordered_qty", "ADDRESSED", "APPLIED", 80],
            ["percent_of_total", "ADDRESSED", "UNCHANGED", 30],
        ]);
    });

    test("legacy rows become ADDRESSED with null outcome", async () => {
        const slug = await seedPendingPo("LOCAL");
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x" }, approver, approverEmail);
        const approval = await prisma.purchaseApproval.findFirstOrThrow({ where: { po: { slug }, decision: "CORRECTION_REQUESTED" } });
        await prisma.purchaseApprovalCorrection.create({ data: { purchase_approval_id: approval.id, scope: "PO_HEADER", reason: "lama" } });
        await submitPurchaseOrder(slug, { expected_version: 3 }, submitter, submitterEmail);
        const legacy = await prisma.purchaseApprovalCorrection.findFirstOrThrow({ where: { purchase_approval_id: approval.id } });
        expect([legacy.status, legacy.outcome]).toEqual(["ADDRESSED", null]);
    });

    test("stale resubmit writes no outcome", async () => {
        const slug = await seedPendingPo("LOCAL", { qty: 100 });
        const rmSlug = (await detail(slug, systemActor)).items![0]!.rm.slug;
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "PO_ITEM", rm_slug: rmSlug, field: "ordered_qty", suggested_value: 80 }] }, approver, approverEmail);
        await expect(submitPurchaseOrder(slug, { expected_version: 99 }, submitter, submitterEmail)).rejects.toMatchObject({ statusCode: 409 });
        const row = await prisma.purchaseApprovalCorrection.findFirstOrThrow({ where: { approval: { po: { slug } } } });
        expect([row.status, row.outcome]).toEqual(["OPEN", null]);
    });
});
```
`replaceDraftFixture(slug, { qty, charges })` calls the existing draft-replace service (`updateDraft`/the exported function used by `PUT /purchase/po/:slug` — find it via `grep -n "^export const .*Draft" po.service.ts`) with the PO's current version, the same supplier/RM/price, the given qty (`ordered_qty = manual_qty = qty`, `manual_reason`), the PO's current terms, and the given charges.

- [ ] **Step 2: Run to verify fail**

Run: `cd apps/api && bun test src/test/purchase/po/po.correction.test.ts -t "resubmit"`
Expected: FAIL (outcome null).

- [ ] **Step 3: Implement** — replace the `updateMany OPEN → ADDRESSED` call with:

```ts
await freezeCorrectionOutcomes(tx, po.id);
```

```ts
async function freezeCorrectionOutcomes(tx: Prisma.TransactionClient, poId: string): Promise<void> {
    const open = await tx.purchaseApprovalCorrection.findMany({
        where: { status: "OPEN", approval: { purchase_order_id: poId } },
        include: { anchor_rm: { select: { slug: true } } },
    });
    if (open.length === 0) return;
    const [items, terms, charges] = await Promise.all([
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { ordered_qty: true, unit_price: true, rm: { select: { slug: true } } } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" }, select: { percent_of_total: true, due_date: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" }, select: { charge_type: true, percent_value: true, amount: true } }),
    ]);
    const rows: CorrectionRowsSnapshot = {
        items: items.map((item) => ({ rm_slug: item.rm.slug, ordered_qty: toMoneyNumber(item.ordered_qty), unit_price: toMoneyNumber(item.unit_price) })),
        payment_terms: terms.map((term) => ({ percent_of_total: toMoneyNumber(term.percent_of_total), due_date: toCorrectionDay(term.due_date) })),
        charges: charges.map((charge) => ({
            charge_type: charge.charge_type,
            percent_value: charge.percent_value === null ? null : toMoneyNumber(charge.percent_value),
            fixed_amount: charge.charge_type === "FIXED" ? toMoneyNumber(charge.amount) : null,
        })),
    };
    const addressedAt = new Date();
    const updates = open.map((correction) => {
        const target = toCorrectionTarget(correction);
        const value = target ? correctionValue(correction.previous_value) : null;
        const suggested = target ? correctionValue(correction.suggested_value) : null;
        const resolved = target && value !== null && suggested !== null
            ? resolveCorrectionOutcome({ target, previous_value: value, suggested_value: suggested }, rows)
            : null;
        return tx.purchaseApprovalCorrection.update({
            where: { id: correction.id },
            data: {
                status: "ADDRESSED", addressed_at: addressedAt,
                outcome: resolved?.outcome ?? null,
                outcome_value: resolved?.outcome_value ?? Prisma.DbNull,
            },
        });
    });
    await Promise.all(updates);
}

const correctionValue = (value: Prisma.JsonValue): number | string | null =>
    typeof value === "number" || typeof value === "string" ? value : null;

function toCorrectionTarget(correction: { scope: PurchaseApprovalCorrectionScope; field: string | null; anchor_sort_order: number | null; anchor_rm: { slug: string } | null }): CorrectionTarget | null {
    if (correction.scope === "PO_ITEM" && correction.anchor_rm && (correction.field === "ordered_qty" || correction.field === "unit_price")) {
        return { scope: "PO_ITEM", rm_slug: correction.anchor_rm.slug, field: correction.field };
    }
    if (correction.anchor_sort_order === null) return null;
    if (correction.scope === "PAYMENT_TERM" && (correction.field === "percent_of_total" || correction.field === "due_date")) {
        return { scope: "PAYMENT_TERM", sort_order: correction.anchor_sort_order, field: correction.field };
    }
    if (correction.scope === "CHARGE" && (correction.field === "fixed_amount" || correction.field === "percent_value")) {
        return { scope: "CHARGE", sort_order: correction.anchor_sort_order, field: correction.field };
    }
    return null;
}
```
`Promise.all` of ≤ 100 updates inside the transaction is bounded (schema `max(100)`); acceptable — no loop-`await`. Import `PurchaseApprovalCorrectionScope` type from `@prisma/client` (or the generated client path already used in this file) and `CorrectionTarget`, `CorrectionRowsSnapshot`, `resolveCorrectionOutcome` from shared.

- [ ] **Step 4: Run**

Run: `cd apps/api && bun test src/test/purchase/po/po.correction.test.ts src/test/purchase/po/po.approval.test.ts`
Expected: PASS (approve call-site failures, if any, belong to Task 7).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.correction.test.ts
git commit -m "feat(purchase): freeze PO correction outcomes on resubmit"
```

---

### Task 7: API — approval preview + rate/amount lock

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `rbac-permissions`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` (`approvePurchaseOrder` ~2464; new `previewPurchaseOrderApproval`, `resolveApprovalRate`, `computeLockedAmounts`)
- Modify: `apps/api/src/modules/application/purchase/po/po.controller.ts:91` (+ preview handler), `po.route.ts:~125` (approve schema, preview route)
- Modify: approve call sites in `apps/api/src/test/purchase/po/po.service.test.ts`, `po.routes.test.ts`, `po.approval.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts` (add `expected_exchange_rate_history_id: null` for IDR fixtures; for USD fixtures read the id from the preview)
- Test: `apps/api/src/test/purchase/po/po.rate-lock.test.ts`

**Interfaces:**
- Consumes: Task 2 `RequestPurchaseOrderApproveDTO`, `ResponsePurchaseOrderApprovalPreviewDTO`; Task 4 `lineSnapshot`.
- Produces:
```ts
export const previewPurchaseOrderApproval = async (slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderApprovalPreviewDTO>;
// approvePurchaseOrder signature unchanged; body now RequestPurchaseOrderApproveDTO
```
Route: `GET /api/app/purchase/po/:slug/approval-preview`.

- [ ] **Step 1: Write the failing tests** (`po.rate-lock.test.ts`; reuse the fixture block from `po.correction.test.ts`; create rate snapshots with `prisma.exchangeRateHistory.create` and delete them in cleanup by id)

```ts
const snapshot = (fetchedAt: Date, usd: number, jpy: number | null = 110) =>
    prisma.exchangeRateHistory.create({ data: { usd_sell: usd, cny_sell: 2200, eur_sell: 17500, jpy_sell: jpy, fetched_at: fetchedAt } });

describe("approval rate lock", () => {
    const approver = actor(["purchase:po:import:approve"], approverEmail);

    test("preview and approve lock the latest snapshot and recompute every IDR amount", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "USD", exchangeRate: 15000, qty: 100, unitPrice: 2.5,
            charges: [{ label: "Freight", charge_type: "PERCENT", percent_value: 10 }],
            terms: [{ percent_of_total: 50, due_date: new Date("2026-11-01") }, { percent_of_total: 50, due_date: new Date("2026-12-01") }] });
        const snap = await snapshot(new Date(Date.now() + 60_000), 16000);
        const preview = await previewPurchaseOrderApproval(slug, approver);
        expect(preview).toMatchObject({ exchange_rate: 16000, exchange_rate_history_id: snap.id, subtotal_amount: 250, subtotal_amount_idr: 4_000_000, total_amount: 275, total_amount_idr: 4_400_000, draft_total_amount_idr: 4_125_000, stale: false });
        const po = await approvePurchaseOrder(slug, { expected_version: 2, expected_exchange_rate_history_id: snap.id }, approver, approverEmail);
        expect(po).toMatchObject({ status: "ORDERED", exchange_rate: 16000, exchange_rate_history_id: snap.id, rate_locked: true, total_amount_idr: preview.total_amount_idr, subtotal_amount_idr: preview.subtotal_amount_idr });
        expect(po.items?.[0]).toMatchObject({ unit_price: 2.5, ordered_qty: 100, unit_price_idr: 40000, line_total: 250, line_total_idr: 4_000_000 });
        expect(po.charges?.[0]).toMatchObject({ amount: 25, amount_idr: 400_000 });
        expect(po.payment_terms?.map((term) => term.amount_idr)).toEqual([2_200_000, 2_200_000]);
    });

    test("rejects a stale previewed snapshot with 409 and persists nothing", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "USD", exchangeRate: 15000 });
        const first = await snapshot(new Date(Date.now() + 60_000), 16000);
        await snapshot(new Date(Date.now() + 120_000), 16100);
        await expect(approvePurchaseOrder(slug, { expected_version: 2, expected_exchange_rate_history_id: first.id }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_EXCHANGE_RATE_CHANGED" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("PENDING_APPROVAL");
    });

    test("JPY falls back to the latest snapshot with JPY", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "JPY", exchangeRate: 100 });
        const withJpy = await snapshot(new Date(Date.now() + 60_000), 16000, 108);
        await snapshot(new Date(Date.now() + 120_000), 16100, null);
        expect((await previewPurchaseOrderApproval(slug, approver)).exchange_rate_history_id).toBe(withJpy.id);
    });

    test("validity is per currency: USD uses the newest snapshot even when its JPY is null", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "USD", exchangeRate: 15000 });
        await snapshot(new Date(Date.now() + 60_000), 16000, 108);
        const newest = await snapshot(new Date(Date.now() + 120_000), 16100, null);
        const preview = await previewPurchaseOrderApproval(slug, approver);
        expect(preview).toMatchObject({ exchange_rate_history_id: newest.id, exchange_rate: 16100 });
    });

    test("no snapshot with a positive rate for the currency → 400 unavailable", async () => {
        await prisma.$transaction(async (tx) => {
            await expect(resolveApprovalRate(withNoRates(tx), "JPY")).rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_EXCHANGE_RATE_UNAVAILABLE" });
        });
    });

    test("IDR locks rate 1 with null snapshot", async () => {
        const slug = await seedPendingPo("LOCAL");
        const preview = await previewPurchaseOrderApproval(slug, actor(["purchase:po:local:approve"], approverEmail));
        expect(preview).toMatchObject({ exchange_rate: 1, exchange_rate_history_id: null, stale: false });
    });

    test("stale flag uses the 26h threshold", () => {
        const now = new Date("2026-10-12T12:00:00.000Z");
        expect(isApprovalRateStale(new Date("2026-10-11T09:00:00.000Z"), now)).toBe(true);
        expect(isApprovalRateStale(new Date("2026-10-11T11:00:00.000Z"), now)).toBe(false);
    });

    test("after ORDERED, a newer snapshot and master price change leave the PO untouched", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "USD", exchangeRate: 15000, qty: 10, unitPrice: 3 });
        const snap = await snapshot(new Date(Date.now() + 60_000), 16000);
        await approvePurchaseOrder(slug, { expected_version: 2, expected_exchange_rate_history_id: snap.id }, approver, approverEmail);
        await snapshot(new Date(Date.now() + 120_000), 17000);
        await prisma.supplierMaterial.updateMany({ where: { supplier: { purchase_orders: { some: { slug } } } }, data: { unit_price: 9 } });
        const po = await detail(slug, systemActor);
        expect(po).toMatchObject({ exchange_rate: 16000, exchange_rate_history_id: snap.id });
        expect(po.items?.[0]).toMatchObject({ unit_price: 3, unit_price_idr: 48000 });
    });

    test("preview requires the approve key (route)", async () => {
        const slug = await seedPendingPo("LOCAL");
        const res = await app.request(`/api/app/purchase/po/${slug}/approval-preview`, { headers: await authHeaders(TEST_STAFF_ID /* no approve perm */) });
        expect(res.status).toBe(403);
    });
});
```
`withNoRates(tx)` = a `Pick<Prisma.TransactionClient, "exchangeRateHistory">` stub whose `findFirst` resolves `null` (same idea as `ExchangeRateClient` in `exchange-rate.service.ts`); type `resolveApprovalRate`'s first parameter as `Pick<Prisma.TransactionClient, "exchangeRateHistory">` so the stub needs no cast.
Notes for the executor: (a) snapshot fixtures use future `fetched_at` so they are the latest rows regardless of other snapshots in `flamboyan_test`; delete them by id in cleanup (and any PO referencing them first — FK Restrict). (b) use the route-test auth helper already used in `po.routes.test.ts` (`authHeaders`/`TEST_STAFF_ID` — copy its import). (c) the supplier→PO relation name in the master-price update must match `schema.prisma`; adjust if different. (d) For USD fixtures, `createDraft` must receive `exchange_rate` + `exchange_rate_date`.

- [ ] **Step 2: Run to verify fail**

Run: `cd apps/api && bun test src/test/purchase/po/po.rate-lock.test.ts`
Expected: FAIL (`previewPurchaseOrderApproval` missing).

- [ ] **Step 3: Implement rate resolution + amount computation** (service)

```ts
const RATE_COLUMN = { USD: "usd_sell", CNY: "cny_sell", EUR: "eur_sell", JPY: "jpy_sell" } as const;
const RATE_STALE_MS = 26 * 60 * 60 * 1000; // mirrors exchange-rate.service STALE_THRESHOLD_MS
export const isApprovalRateStale = (fetchedAt: Date, now: Date = new Date()): boolean =>
    now.getTime() - fetchedAt.getTime() > RATE_STALE_MS;

export async function resolveApprovalRate(
    tx: Pick<Prisma.TransactionClient, "exchangeRateHistory">,
    currency: PurchaseOrderCurrency,
): Promise<{ rate: Prisma.Decimal; snapshotId: string | null; fetchedAt: Date | null; stale: boolean }> {
    if (currency === "IDR") return { rate: new Prisma.Decimal(1), snapshotId: null, fetchedAt: null, stale: false };
    const column = RATE_COLUMN[currency];
    const snapshot = await tx.exchangeRateHistory.findFirst({
        where: { [column]: { gt: 0 } },
        orderBy: { fetched_at: "desc" },
    });
    const rate = snapshot?.[column] ?? null;
    if (!snapshot || rate === null) {
        throw new BadRequestError(`Kurs master ${currency} tidak tersedia, approval tidak bisa dilakukan`, "PURCHASE_EXCHANGE_RATE_UNAVAILABLE");
    }
    return { rate, snapshotId: snapshot.id, fetchedAt: snapshot.fetched_at, stale: isApprovalRateStale(snapshot.fetched_at) };
}

async function computeLockedAmounts(tx: Prisma.TransactionClient, poId: string, rate: Prisma.Decimal) {
    const [items, chargeRows, termRows] = await Promise.all([
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { id: true, ordered_qty: true, unit_price: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } }),
    ]);
    const totals = calculatePurchaseOrderTotals(items.map((item) => ({ orderedQty: item.ordered_qty, unitPrice: item.unit_price })), rate, chargeInputsFromRows(chargeRows));
    assertPurchaseTotalsWithinBounds(totals);
    const terms = calculatePurchaseOrderPaymentTerms(totals.totalAmount, rate, termRows.map((term) => ({ percent_of_total: term.percent_of_total.toNumber(), due_date: term.due_date })));
    return { items, chargeRows, termRows, totals, terms };
}
```
`PurchaseOrderCurrency` is the existing currency type used by `LockedPurchaseOrderRow.currency`. If TS cannot index `snapshot[column]` with the union, narrow with a `switch (currency)` returning `snapshot.usd_sell` etc. (no casts).

- [ ] **Step 4: Preview**

```ts
export const previewPurchaseOrderApproval = async (slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderApprovalPreviewDTO> =>
    prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUnique({ where: { slug }, include: { supplier: { select: { source: true, is_fragrance: true } } } });
        if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
        assertPurchaseOrderPermission(actor, po.supplier, "approve");
        if (po.status !== "PENDING_APPROVAL") throw new ValidationError("Hanya PO pending approval yang dapat dipratinjau");
        const resolved = await resolveApprovalRate(tx, po.currency);
        const { totals } = await computeLockedAmounts(tx, po.id, resolved.rate);
        return ResponsePurchaseOrderApprovalPreviewSchema.parse({
            currency: po.currency, exchange_rate: toNumber(resolved.rate), exchange_rate_history_id: resolved.snapshotId,
            fetched_at: resolved.fetchedAt, stale: resolved.stale,
            subtotal_amount: toMoneyNumber(totals.subtotalAmount), subtotal_amount_idr: toMoneyNumber(totals.subtotalAmountIdr),
            total_amount: toMoneyNumber(totals.totalAmount), total_amount_idr: toMoneyNumber(totals.totalAmountIdr),
            draft_total_amount_idr: toMoneyNumber(po.total_amount_idr),
        });
    });
```
Check `assertPurchaseOrderPermission`'s second parameter shape (it is called with `supplierFromLockedPo(po)` / `po.supplier` elsewhere) and pass the same shape.

- [ ] **Step 5: Lock inside `approvePurchaseOrder`** — after `assertCommitmentPreconditions(tx, po, items)` and before the `purchaseApproval.update`:

```ts
const resolved = await resolveApprovalRate(tx, po.currency);
// Expand phase: an omitted key means "no snapshot" (IDR callers). Task 15 makes the key required.
if (resolved.snapshotId !== (body.expected_exchange_rate_history_id ?? null)) {
    throw new ConflictError("Kurs master berubah sejak pratinjau. Muat ulang sebelum menyetujui", "PURCHASE_EXCHANGE_RATE_CHANGED");
}
const locked = await computeLockedAmounts(tx, po.id, resolved.rate);
await Promise.all(locked.items.map((item) => tx.purchaseOrderItem.update({
    where: { id: item.id }, data: lineSnapshot(item.ordered_qty, item.unit_price, resolved.rate),
})));
await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: po.id } });
await createChargesAndPaymentTerms(tx, po.id, locked.totals.resolvedCharges, locked.terms);
```
Then extend the existing `purchaseOrder.update` data with `exchange_rate: resolved.rate, exchange_rate_date: resolved.fetchedAt, exchange_rate_history_id: resolved.snapshotId, subtotal_amount: locked.totals.subtotalAmount, subtotal_amount_idr: locked.totals.subtotalAmountIdr, total_amount: locked.totals.totalAmount, total_amount_idr: locked.totals.totalAmountIdr`, and the `APPROVED` change `after` with `exchange_rate: resolved.rate.toNumber(), exchange_rate_history_id: resolved.snapshotId`.
The timeline entry schemas (`PurchaseOrderTimelineEntrySchema`) are non-strict `z.object`s, so the extra `after` keys are stored in `purchase_order_changes` and stripped from the timeline response — no schema change needed.
Payment terms are UNPAID before ORDERED, so replacing them is safe; slugs change (no reference to term slugs exists before ORDERED — verify `grep -n "payment_term" apps/api/src/modules/application/purchase` shows no FK from other tables).

- [ ] **Step 6: Controller + route**

```ts
// po.controller.ts
export const approvalPreviewHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<{ slug: string }>(c, "param");
    const data = await previewPurchaseOrderApproval(slug, c.get("user"));
    return sendSuccess(c, data, 200);
};
```
Match the existing handler idioms in this file exactly (how `approveHandler` reads params/user — copy those lines). In `approveHandler`, type the body as `RequestPurchaseOrderApproveDTO`.

```ts
// po.route.ts
poRoute.get("/:slug/approval-preview", requireAnyPerm(...approvePermissions), validate("param", slugSchema, 400), approvalPreviewHandler);
poRoute.post("/:slug/approve", requireAnyPerm(...approvePermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderApproveSchema, 400), approveHandler);
```
Register the GET before any `/:slug` catch-all GET if ordering matters in this file.

- [ ] **Step 7: Update existing approve call sites that now fail** — IDR callers keep working (omitted key = `null` during expand; they get the explicit key in Task 15). Every non-IDR approve in `po.service.test.ts` / `po.routes.test.ts` (fixtures with `currency: "USD"|"CNY"|"EUR"|"JPY"`) must call `previewPurchaseOrderApproval` (or `GET /approval-preview`) first and pass its `exchange_rate_history_id` — fix them in this task, not later.

- [ ] **Step 8: Run**

Run: `cd apps/api && bun test src/test/purchase/po src/test/forecast/rm/rm-forecast.routes.test.ts && bun run typecheck`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add apps/api/src/modules/application/purchase/po apps/api/src/test/purchase/po apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts packages/shared/src/purchase/po/po.schema.ts
git commit -m "feat(purchase): lock exchange rate and PO amounts on approval with preview guard"
```

---

### Task 8: API — list `correction_requested`

**REQUIRED SKILL:** `backend-service`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:~1458-1560` (list findMany include, aggregate SQL, mapper), list row type/mapper (~886-935)
- Test: `apps/api/src/test/purchase/po/po.correction.test.ts`

- [ ] **Step 1: Failing test**

```ts
test("list flags reason-only corrections, including POs without items", async () => {
    const slug = await seedPendingPo("LOCAL");
    await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "Cek ulang" }, actor(["purchase:po:local:approve"], approverEmail), approverEmail);
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug } } }); // zero-item edge
    const result = await list({ page: 1, take: 25, scope: "draft" /* use the draft-list query shape from po.service.test.ts */ }, systemActor);
    expect(result.items.find((item) => item.slug === slug)?.correction_requested).toBe(true);
});
```
(Copy the exact draft-list query literal from an existing list test in `po.service.test.ts`; the exported list function name is the one whose body ends at ~1563 — check with `grep -n "^export const list" po.service.ts`.) The item delete must run after removing any allocations; the fixture has none.

- [ ] **Step 2: Run → FAIL** (`correction_requested` undefined).

- [ ] **Step 3: Implement**
  - findMany `include` add: `approvals: { orderBy: { submission_no: "desc" }, take: 1, select: { decision: true } }`.
  - Remove the `open_corrections` CTE, the `open_correction_count` select/group-by column, and the field from `PurchaseOrderListAggregateRow`.
  - Mapper input: `correction_requested: row.status === "DRAFT" && row.approvals[0]?.decision === "CORRECTION_REQUESTED"`; replace `open_correction_count` in `PurchaseOrderListRowPayload` and `mapPurchaseOrderListRow` with `correction_requested?: boolean`.

  - Update the two existing assertions in the same commit: `po.routes.test.ts:299` → `expect(body.items.find((item) => item.slug === draft.slug)?.correction_requested).toBe(true)`; `po.service.test.ts:1599` → `expect(row).toMatchObject({ correction_requested: true })`. (The contract still allows `open_correction_count` until Task 15; the API simply stops sending it. The web list switches in Task 13.)

- [ ] **Step 4: Run** `cd apps/api && bun test src/test/purchase/po && bun run typecheck` → PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po
git commit -m "fix(purchase): flag every correction-requested draft in the PO list"
```

- [ ] **Step 6: Backend security review gate** — invoke `backend-security-review` on the BE diff (`git diff <contract-sha>..HEAD -- apps/api`), present findings, wait for go-ahead per execution mode.

---

### Task 9: Web — service, query, hooks

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po.service.ts:~104-112`
- Modify: `apps/web/src/features/purchase/po/po.queries.ts`
- Modify: `apps/web/src/features/purchase/po/use.po.ts:~285-344`
- Test: `apps/web/src/test/purchase/po/po.service.test.ts`, `po.queries.test.ts`, `use.po.test.tsx`

**Interfaces — Produces:**
```ts
export const getPurchaseOrderApprovalPreview = (slug: string): Promise<ResponsePurchaseOrderApprovalPreviewDTO>;
purchasePoKeys.approvalPreview(slug) // ["purchase", "po", "approval-preview", slug] — follow existing key style
poQueries.approvalPreview(slug) // queryOptions, staleTime 0
export function usePurchaseOrderApprovalPreview(slug: string, enabled: boolean): UseQueryResult<ResponsePurchaseOrderApprovalPreviewDTO, ApiClientError>;
// useActionPurchaseOrder().approve onSuccess/onError also invalidates purchasePoKeys.approvalPreview(slug)
```

- [ ] **Step 1: Failing tests** — mirror the existing `approvePurchaseOrder` service test in `po.service.test.ts`:

```ts
it("fetches the approval preview", async () => {
    fetchMock.mockResolvedValueOnce(okJson({ currency: "USD", exchange_rate: 16000, exchange_rate_history_id: "s1", fetched_at: "2026-10-12T00:00:00.000Z", stale: false, subtotal_amount: 1, subtotal_amount_idr: 16000, total_amount: 1, total_amount_idr: 16000, draft_total_amount_idr: 15000 }));
    const result = await getPurchaseOrderApprovalPreview("po-1");
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/purchase/po/po-1/approval-preview"), expect.objectContaining({ method: "GET" }));
    expect(result.exchange_rate_history_id).toBe("s1");
});
```
Use the exact mock helpers already in that test file (`fetchMock`, response builder names may differ — copy them). Add a `po.queries.test.ts` case asserting the key `purchasePoKeys.approvalPreview("po-1")` and `staleTime: 0`; a `use.po.test.tsx` case asserting the approve mutation invalidates the preview key on error 409.

- [ ] **Step 2: Run** `cd apps/web && bunx vitest run src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po.test.tsx` → FAIL.

- [ ] **Step 3: Implement**

```ts
// po.service.ts
export const getPurchaseOrderApprovalPreview = (slug: string): Promise<ResponsePurchaseOrderApprovalPreviewDTO> =>
    apiFetch<ResponsePurchaseOrderApprovalPreviewDTO>(`${BASE}/${encodeURIComponent(slug)}/approval-preview`, { method: "GET" })
        .then((data) => ResponsePurchaseOrderApprovalPreviewSchema.parse(data));
```
(Follow the file's existing parse/no-parse convention for responses — if other functions do not `.parse`, do not add it.)
Add key + `queryOptions` in `po.queries.ts`; hook `usePurchaseOrderApprovalPreview(slug, enabled)` = `useQuery({ ...poQueries.approvalPreview(slug), enabled })` in `use.po.ts`; in `approve` mutation add `onSettled: (_d, _e, vars) => queryClient.invalidateQueries({ queryKey: purchasePoKeys.approvalPreview(vars.slug) })`.

- [ ] **Step 4: Run** → PASS; `bun run typecheck` in `apps/web`.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/po.service.ts apps/web/src/features/purchase/po/po.queries.ts apps/web/src/features/purchase/po/use.po.ts apps/web/src/test/purchase/po
git commit -m "feat(web): PO approval preview service, query and hook"
```

---

### Task 10: Web — correction logic helpers

**REQUIRED SKILL:** `frontend-testing`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/features/purchase/po/po-corrections.ts`
- Test: `apps/web/src/test/purchase/po/po-corrections.test.ts`
- Modify (only if needed): `apps/web/src/test/purchase/po/fixtures.ts`

**Why a form slice:** the main editor form holds `items`, `payment_terms`, `charges`, but the subform drawers (`po-subform-drawer.tsx:84,116`) hold only `{ charges }` or `{ payment_terms }`. Every helper therefore works on a **form slice** merged over the saved PO, and `Terapkan` is limited to the scopes the current form owns.

**Interfaces — Produces:**
```ts
export type CorrectionFormSlice = Partial<Pick<PurchaseOrderFormValues, "items" | "payment_terms" | "charges">>;
export type CorrectionFormScope = "PO_ITEM" | "PAYMENT_TERM" | "CHARGE";
export const scopesOfSlice = (slice: CorrectionFormSlice): CorrectionFormScope[];  // keys present → scopes
export const CORRECTION_SCOPE_LABELS: Record<PurchaseApprovalCorrectionScopeDTO, string>;
export const CORRECTION_FIELD_LABELS: Record<PurchaseApprovalCorrectionFieldDTO, string>;
export const CORRECTION_OUTCOME_LABELS: Record<PurchaseApprovalCorrectionOutcomeDTO, string>;
export type ActiveCorrections = { submissionNo: number; decidedBy: string | null; reason: string | null; corrections: ResponsePurchaseApprovalCorrectionDTO[] };
export function getActiveCorrections(po: ResponsePurchaseOrderDTO): ActiveCorrections | null;
export function getPreviousOutcomes(po: ResponsePurchaseOrderDTO): ActiveCorrections | null;  // latest CORRECTION_REQUESTED approval whose structured rows have an outcome (for approver dialogs/detail)
export function toCorrectionTargetFromResponse(c: ResponsePurchaseApprovalCorrectionDTO): CorrectionTarget | null;
export function savedRowsSnapshot(po: ResponsePurchaseOrderDTO): CorrectionRowsSnapshot;          // from saved PO (numbers)
export function mergedRowsSnapshot(po: ResponsePurchaseOrderDTO, slice: CorrectionFormSlice): CorrectionRowsSnapshot; // slice keys override saved rows
export function liveCorrectionState(c: ResponsePurchaseApprovalCorrectionDTO, rows: CorrectionRowsSnapshot): PurchaseApprovalCorrectionOutcomeDTO | null;
export type CorrectionFormPatch = Array<{ path: string; value: string }>;
export function applyCorrectionPatch(c: ResponsePurchaseApprovalCorrectionDTO, slice: CorrectionFormSlice, submissionNo: number): CorrectionFormPatch; // [] when the scope is not in the slice or the anchor/type does not fit
export function formatCorrectionValue(field: string | null, value: JsonValue | null | undefined, currency: string): string;
```
`path` strings are always one of `items.${n}.ordered_qty|unit_price|override_reason`, `payment_terms.${n}.percent_of_total|due_date`, `charges.${n}.fixed_amount|percent_value`; the consumer narrows them with its own form type (`Path<FormType>`) through a small typed map in Task 12, not a cast.

- [ ] **Step 1: Failing tests**

```ts
import { describe, expect, it } from "vitest";
import { applyCorrectionPatch, getActiveCorrections, liveCorrectionState, mergedRowsSnapshot, scopesOfSlice } from "@/features/purchase/po/po-corrections";
import { buildPurchaseOrder } from "./fixtures";   // existing fixture builder in src/test/purchase/po/fixtures.ts

const itemQty = { id: "c1", scope: "PO_ITEM", field: "ordered_qty", anchor_rm_slug: "rm-a", anchor_sort_order: null, anchor_label: "RM-A", previous_value: 100, suggested_value: 80, reason: null, status: "OPEN", outcome: null, outcome_value: null, is_legacy: false, addressed_at: null, created_at: new Date() } as const;
const itemPrice = { ...itemQty, id: "c2", field: "unit_price", previous_value: 2.5, suggested_value: 2.3 } as const;
const termDue = { ...itemQty, id: "t", scope: "PAYMENT_TERM", field: "due_date", anchor_rm_slug: null, anchor_sort_order: 0, previous_value: "2026-11-01", suggested_value: "2026-12-01" } as const;

const savedPo = () => buildPurchaseOrder({
    status: "DRAFT", currency: "USD",
    items: [{ rm: { slug: "rm-a", code: "RM-A", name: "Ethanol", uom: "kg" }, ordered_qty: 100, unit_price: 2.5 }],
    payment_terms: [{ percent_of_total: 100, due_date: new Date("2026-11-01T00:00:00.000Z") }],
    charges: [],
});
const itemSlice = (overrides = {}) => ({
    items: [{ rm_slug: "rm-a", ordered_qty: "100", manual_qty: "100", unit_price: "2.5", master_unit_price: "2.5", override_reason: "", allocations: [], ...overrides }],
});

describe("po-corrections", () => {
    it("returns corrections of the latest CORRECTION_REQUESTED approval only while DRAFT", () => {
        const po = buildPurchaseOrder({ status: "DRAFT", approvals: [
            { submission_no: 1, decision: "CORRECTION_REQUESTED", corrections: [itemQty] },
            { submission_no: 2, decision: "CORRECTION_REQUESTED", reason: "lagi", corrections: [itemPrice] },
        ] });
        expect(getActiveCorrections(po)?.corrections.map((c) => c.id)).toEqual(["c2"]);
        expect(getActiveCorrections({ ...po, status: "PENDING_APPROVAL" })).toBeNull();
    });

    it("live state follows the merged slice", () => {
        expect(liveCorrectionState(itemQty, mergedRowsSnapshot(savedPo(), itemSlice()))).toBe("UNCHANGED");
        expect(liveCorrectionState(itemQty, mergedRowsSnapshot(savedPo(), itemSlice({ ordered_qty: "80" })))).toBe("APPLIED");
        expect(liveCorrectionState(itemQty, mergedRowsSnapshot(savedPo(), { items: [] }))).toBe("REMOVED");
    });

    it("a terms-only slice (subform drawer) still evaluates item corrections from the saved PO", () => {
        const termsOnly = { payment_terms: [{ percent_of_total: "100", due_date: "2026-12-01" }] };
        expect(scopesOfSlice(termsOnly)).toEqual(["PAYMENT_TERM"]);
        expect(liveCorrectionState(itemQty, mergedRowsSnapshot(savedPo(), termsOnly))).toBe("UNCHANGED");
        expect(liveCorrectionState(termDue, mergedRowsSnapshot(savedPo(), termsOnly))).toBe("APPLIED");
        expect(applyCorrectionPatch(itemQty, termsOnly, 2)).toEqual([]);   // scope not owned by this form
        expect(applyCorrectionPatch(termDue, termsOnly, 2)).toEqual([{ path: "payment_terms.0.due_date", value: "2026-12-01" }]);
    });

    it("apply unit_price fills override reason only when empty", () => {
        expect(applyCorrectionPatch(itemPrice, itemSlice(), 2)).toEqual([
            { path: "items.0.unit_price", value: "2.3" },
            { path: "items.0.override_reason", value: "Sesuai koreksi approval #2" },
        ]);
        expect(applyCorrectionPatch(itemPrice, itemSlice({ override_reason: "nego" }), 2)).toEqual([{ path: "items.0.unit_price", value: "2.3" }]);
    });

    it("apply is empty when the anchor index is gone or the charge type does not fit", () => {
        expect(applyCorrectionPatch({ ...termDue, anchor_sort_order: 4 }, { payment_terms: [] }, 1)).toEqual([]);
        const chargeFixed = { ...itemQty, id: "ch", scope: "CHARGE", field: "fixed_amount", anchor_rm_slug: null, anchor_sort_order: 0, previous_value: 120, suggested_value: 90 } as const;
        expect(applyCorrectionPatch(chargeFixed, { charges: [{ label: "Ongkir", charge_type: "PERCENT", percent_value: "2", fixed_amount: "" }] }, 1)).toEqual([]);
        expect(applyCorrectionPatch(chargeFixed, { charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: "", fixed_amount: "120" }] }, 1)).toEqual([{ path: "charges.0.fixed_amount", value: "90" }]);
    });
});
```
If `buildPurchaseOrder` in `fixtures.ts` lacks overrides for `items`/`payment_terms`/`charges`/`approvals`, extend it minimally (fill the required strict fields with neutral values).

- [ ] **Step 2: Run** `cd apps/web && bunx vitest run src/test/purchase/po/po-corrections.test.ts` → FAIL.

- [ ] **Step 3: Implement** `po-corrections.ts`:
  - `getActiveCorrections`: `if (po.status !== "DRAFT") return null;` latest approval by `submission_no`; return it only if `decision === "CORRECTION_REQUESTED"`; map to `{ submissionNo, decidedBy: decided_by, reason, corrections }`.
  - `getPreviousOutcomes`: latest approval with `decision === "CORRECTION_REQUESTED"` that has at least one correction with `outcome !== null`, regardless of PO status.
  - `toCorrectionTargetFromResponse`: `null` when `is_legacy` or anchors missing; otherwise the `CorrectionTarget` (item via `anchor_rm_slug`, term/charge via `anchor_sort_order`), narrowing `field` with `PurchaseApprovalCorrectionFieldEnumSchema.safeParse`.
  - `savedRowsSnapshot(po)`: `items` → `{ rm_slug: item.rm.slug, ordered_qty, unit_price }`; `payment_terms` → `{ percent_of_total, due_date: toCorrectionDay(due_date) }`; `charges` → `{ charge_type, percent_value, fixed_amount: charge_type === "FIXED" ? amount : null }`.
  - `mergedRowsSnapshot(po, slice)`: start from `savedRowsSnapshot(po)`; for each key present in `slice` replace that collection with the slice converted from strings (`Number(...)`; `due_date` string as-is).
  - `liveCorrectionState(c, rows)`: `null` for legacy/unparseable; else `resolveCorrectionOutcome({ target, previous_value, suggested_value }, rows).outcome` (narrow JSON values with `typeof === "number" | "string"`).
  - `applyCorrectionPatch(c, slice, submissionNo)`: `[]` unless `scopesOfSlice(slice)` includes `c.scope`; item index by `rm_slug`; term/charge index must exist; charge field must match `charge_type`; value `String(suggested_value)`; for `unit_price` append the override-reason entry when the slice row's `override_reason` is empty.
  - Labels per Global Constraints copy; `formatCorrectionValue`: numbers via `Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 })`, `unit_price`/`fixed_amount` prefixed with the currency, percents suffixed `%`, `due_date` via the date formatter `po-detail.tsx` already uses, `null`/`undefined` → "—".

- [ ] **Step 4: Run** → PASS. `bun run typecheck`.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/po-corrections.ts apps/web/src/test/purchase/po/po-corrections.test.ts apps/web/src/test/purchase/po/fixtures.ts
git commit -m "feat(web): PO correction matching and apply helpers"
```

---

### Task 11: Web — approver dialog (Minta Koreksi) + outcome list

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Files:**
- Modify (rewrite): `apps/web/src/features/purchase/po/components/actions/request-correction-dialog.tsx`
- Create: `apps/web/src/features/purchase/po/components/actions/request-correction-rows.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-correction-outcomes.tsx` (shared renderer, reused by Tasks 13 and 14)

**Interfaces:**
- Consumes: `RequestPurchaseOrderCorrectionSchema`, `correctionAnchorKey` (Task 2), `useActionPurchaseOrder().requestCorrection`, `getPreviousOutcomes`, `CORRECTION_*_LABELS`, `formatCorrectionValue` (Task 10).
- Produces: `PoCorrectionOutcomes({ outcomes: ActiveCorrections; currency: string; title?: string })` — heading "Hasil koreksi pengajuan #n", one row per correction: `anchor_label · field label · usulan <suggested> → sekarang <outcome_value>` + outcome badge (`APPLIED` success tone, `UNCHANGED`/`CHANGED` warning tone, `REMOVED` muted); legacy rows: "Koreksi (format lama)" + reason; renders `null` when no row has an outcome.

Form model (local state, not the wire schema): `suggestions: Record<anchorKey, { value: string; reason: string }>` keyed by `correctionAnchorKey({ scope, field, rm_slug | sort_order })`, plus `reason: string`. On submit convert to the wire DTO (anchored rows only), parse with `RequestPurchaseOrderCorrectionSchema.safeParse`; show the first issue under the row (map `path[1]` index back to its anchor key).

- [ ] **Step 1: Implement `po-correction-outcomes.tsx`** as specified above (≤ 120 lines, Tailwind tokens from `styles.css`: `text-warning`, `bg-warning/10`, `text-success`, `text-muted-foreground`).
- [ ] **Step 2: Implement `request-correction-rows.tsx`**: three sections ("Baris Item", "Termin Pembayaran", "Biaya Tambahan") rendering `po.items`, `po.payment_terms`, `po.charges` read-only summaries (RM code · name, qty + UoM, unit price + currency; `#n` %, due date; `#n` label, type, value). Each row has an "Usulkan" toggle button (`aria-expanded`) that reveals inputs:
  - item: `Qty usulan` (number, step 0.01) + `Harga usulan` (number, step 0.01) + `Catatan` (optional, max 500);
  - term: `% usulan` + `Jatuh tempo usulan` (`type="date"`) + `Catatan`;
  - charge: `Nominal usulan` **or** `% usulan` according to `charge_type` + `Catatan`.
  Convert strings with `Number(...)` before building the DTO (F007). Empty input = no suggestion for that field.
- [ ] **Step 3: Rewrite the dialog** (imports `RequestPurchaseOrderCorrectionSchema` again, no longer the temporary legacy schema from Task 2): keep header, conflict notice (`useConflictReload`), required `Alasan umum` textarea, submit/cancel buttons, 409 → `markStale()`. Above the reason, render `<PoCorrectionOutcomes outcomes={getPreviousOutcomes(po)} currency={po.currency} />` so the approver sees what happened to the previous round. Replace the old field array with `<RequestCorrectionRows po={po} value={suggestions} onChange={setSuggestions} errors={rowErrors} />`. Client guard: a suggestion equal to the current value shows "Usulan sama dengan nilai saat ini" and blocks submit. Server 400 codes show `error.message` in the root alert.
- [ ] **Step 4: Typecheck + lint** `cd apps/web && bun run typecheck && bun run check` → 0 errors; every file ≤ 400 lines.
- [ ] **Step 5: Browser verification** (record in the verification report): open a PENDING_APPROVAL PO as an approver ≠ creator; submit reason-only; submit qty + price + term date + charge suggestions; confirm PO returns to DRAFT and the detail card shows the four rows with labels; invalid precision shows inline error; after the creator resubmits (Task 12 flow), reopen **Minta Koreksi** and confirm "Hasil koreksi pengajuan #n" lists the outcomes with warning tone for `Tidak diubah`/`Diubah berbeda`; mobile width 375 px has no horizontal scroll.
- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/purchase/po/components/actions/request-correction-dialog.tsx apps/web/src/features/purchase/po/components/actions/request-correction-rows.tsx apps/web/src/features/purchase/po/components/po-correction-outcomes.tsx
git commit -m "feat(web): anchored PO correction dialog with previous-round outcomes"
```

---

### Task 12: Web — editor panel + inline chips (main editor and subform drawers)

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `component-refactoring`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/form/po-correction-context.tsx`, `po-correction-panel.tsx`, `po-correction-chip.tsx`
- Modify: `form/po-editor.tsx`, `form/po-line-editor.tsx`, `form/po-payment-terms-editor.tsx`, `form/po-charges-editor.tsx`, `form/po-subform-drawer.tsx` (`ChargesDrawerForm` ~84, `TermsDrawerForm` ~116), `po-edit.tsx`, `form/po-editor-drawer.tsx`

**Interfaces:**
- `po-correction-context.tsx`:
```ts
type PoCorrectionContextValue = { po: ResponsePurchaseOrderDTO; active: ActiveCorrections; scopes: CorrectionFormScope[] };
export function PoCorrectionProvider(props: { po: ResponsePurchaseOrderDTO | null; scopes: CorrectionFormScope[]; onApply: CorrectionPatchSetter; children: ReactNode }): JSX.Element; // value null when po is null or getActiveCorrections(po) is null
export function usePoCorrections(): PoCorrectionContextValue | null;
export function useCorrectionSlice(): CorrectionFormSlice; // reads useFormContext().watch() and keeps only the keys in `scopes`
```
- `PoCorrectionChip({ match: (c: ResponsePurchaseApprovalCorrectionDTO) => boolean })`: from context + `useCorrectionSlice()`; for each matching non-legacy correction render `Usulan approver: <suggested> (sebelumnya <previous>) · <reason>` and `Terapkan` when `applyCorrectionPatch(...)` is non-empty; hidden when `liveCorrectionState(c, mergedRowsSnapshot(po, slice)) === "APPLIED"`; shows "tidak bisa diterapkan" when the anchor exists but the patch is empty (charge type changed).
- `PoCorrectionPanel()`: header "Koreksi dari Approver · Pengajuan #n · oleh <decidedBy>", general reason, one row per correction: `anchor_label · field · previous → suggested · live-state badge · [Terapkan]` — `Terapkan` only for corrections whose scope is in `scopes`; others show "ubah di <Baris Item | Termin | Biaya>" text. Live state always uses `mergedRowsSnapshot(po, slice)` so a drawer that owns only terms still evaluates item/charge corrections from the saved PO. Collapsible; legacy rows as "Koreksi (format lama)".
- Applying a patch: `setValue` is typed per form and casting a string to `Path<...>` is not allowed (F001). Define in `po-correction-context.tsx`:
```ts
export type CorrectionPatchSetter = (entry: CorrectionFormPatch[number]) => void;
```
and each form implements it with a `switch` over the path pattern (`/^items\.(\d+)\.(ordered_qty|unit_price|override_reason)$/` etc.) calling its own typed `setValue` with literal template paths (`` `items.${index}.unit_price` `` is a valid `Path<>` for RHF). The provider receives `onApply: CorrectionPatchSetter`.

- [ ] **Step 1:** Main editor: wrap the form body in `<PoCorrectionProvider po={initialPo} scopes={["PO_ITEM", "PAYMENT_TERM", "CHARGE"]} onApply={applyToEditor}>`; render `<PoCorrectionPanel />` at the top. Create mode passes `po={null}` (renders nothing).
- [ ] **Step 2:** Subform drawers: `ChargesDrawerForm` wraps its `<Form>` content in `<PoCorrectionProvider po={po} scopes={["CHARGE"]} onApply={applyToCharges}>`, `TermsDrawerForm` with `scopes={["PAYMENT_TERM"]}`; both render `<PoCorrectionPanel />` above their fields.
- [ ] **Step 3:** Place chips:
  - `po-line-editor.tsx` under qty input: `match={(c) => c.scope === "PO_ITEM" && c.anchor_rm_slug === rmSlug && c.field === "ordered_qty"}`; under price input: same with `unit_price`. Add `border-warning` to the input wrapper while the live state is not `APPLIED`.
  - Terms (editor `po-payment-terms-editor.tsx` and drawer `TermsFields`), row index `i`: `c.scope === "PAYMENT_TERM" && c.anchor_sort_order === i` per field.
  - Charges (editor `po-charges-editor.tsx` and drawer `ChargesFields`), row index `i`: `c.scope === "CHARGE" && c.anchor_sort_order === i`.
- [ ] **Step 4:** If any modified file exceeds 400 lines, extract (e.g. qty/price block → `po-line-price-qty.tsx`) per `component-refactoring`.
- [ ] **Step 5:** `bun run typecheck && bun run check` in `apps/web`; run `bunx vitest run src/test/purchase/po/components/po-editor.test.tsx src/test/purchase/po/components/po-edit.test.tsx src/test/purchase/po/components/po-charges-editor.test.tsx src/test/purchase/po/components/po-payment-terms.test.tsx` → PASS (update only fixture shapes; no behavior assertion removed).
- [ ] **Step 6: Browser verification**: on the DRAFT from Task 11, open Edit Draft: panel lists 4 corrections; chips under the right fields; Terapkan on price fills price + override reason; save; states update. Open the **Termin** subform drawer: panel shows all corrections, `Terapkan` only on term rows, item rows read "ubah di Baris Item", applying the due-date suggestion and saving works. Same for the **Biaya** drawer. Reorder/delete a term → chip follows index, panel shows "Baris dihapus" for a missing index.
- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/purchase/po/components/form apps/web/src/features/purchase/po/components/po-edit.tsx apps/web/src/test/purchase/po/components
git commit -m "feat(web): show approver corrections inside the PO editor and subform drawers"
```

---

### Task 13: Web — detail card, approval history, lines marker, list badge

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Files:**
- Modify (rewrite): `apps/web/src/features/purchase/po/components/po-corrections-table.tsx`
- Modify: `po-approval-history.tsx`, `po-lines-table.tsx`, `po-payment-terms-card.tsx`, `po-detail.tsx`, `po-detail-summary.tsx`, `po-list-table.tsx:75-82`, `po-list-card.tsx:33-40`
- Test: `apps/web/src/test/purchase/po/components/po-detail.test.tsx`, `po-list.test.tsx`

- [ ] **Step 1:** `po-corrections-table.tsx` → render only `getActiveCorrections(po)` rows (structured + legacy) with `CORRECTION_SCOPE_LABELS`, `anchor_label`, `CORRECTION_FIELD_LABELS`, `formatCorrectionValue(previous) → formatCorrectionValue(suggested)`, reason, and a static "Perlu ditindaklanjuti" badge (live state is editor-only). Return `null` when no active corrections.
- [ ] **Step 2:** `po-approval-history.tsx` → per submission, render that submission's corrections with `PoCorrectionOutcomes` (Task 11) or, for OPEN rows, label + values; legacy rows "Koreksi (format lama)"; drop the raw `OPEN`/`ADDRESSED` text.
- [ ] **Step 3:** In `po-detail.tsx`, when `po.status === "PENDING_APPROVAL"` render `<PoCorrectionOutcomes outcomes={getPreviousOutcomes(po)} currency={po.currency} />` above the lines table.
- [ ] **Step 4:** Lines/terms/charges tables: small "Dikoreksi" badge on rows matched by active corrections (`anchor_rm_slug` / index).
- [ ] **Step 5:** List badge: read `row.original.correction_requested` (table) / `po.correction_requested` (card) instead of `open_correction_count`, text "Perlu Koreksi", `aria-label="PO perlu koreksi"`; update `po-list.test.tsx:121,144` fixtures to `correction_requested: true` and the badge assertions.
- [ ] **Step 6:** "Estimasi (kurs belum dikunci)" next to IDR totals in `po-detail-summary.tsx` / lines table when `!po.rate_locked`; "Kurs dikunci · <exchange_rate_date>" when locked.
- [ ] **Step 7:** Update `po-detail.test.tsx:184-187` fixture to an anchored correction (`anchor_rm_slug`, `anchor_label`, `is_legacy: false`, `outcome: null`) plus one legacy row, and its assertions; run `bunx vitest run src/test/purchase/po` → PASS; typecheck/check.
- [ ] **Step 8: Browser verification**: detail (DRAFT with corrections, PENDING_APPROVAL with outcomes, ORDERED locked), list badge for a reason-only correction; desktop + 375 px.
- [ ] **Step 9: Commit**

```bash
git add apps/web/src/features/purchase/po/components apps/web/src/test/purchase/po/components
git commit -m "feat(web): PO correction card, outcomes history and list badge"
```

---

### Task 14: Web — approve dialog with rate preview + outcomes

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-actions.test.tsx`

- [ ] **Step 1:** `const preview = usePurchaseOrderApprovalPreview(po.slug, open);` Render: loading skeleton; error → message + "Coba lagi" (`preview.refetch()`) and disabled submit; success → "Kurs yang akan dikunci: <currency> <rate> · per <fetched_at>" (IDR: "IDR · kurs 1"), stale warning "Kurs per <tanggal>, belum diperbarui" when `stale`, "Total IDR: <total_amount_idr> (estimasi draft <draft_total_amount_idr>, ±x,xx%)".
- [ ] **Step 2:** Render `<PoCorrectionOutcomes outcomes={getPreviousOutcomes(po)} currency={po.currency} />` between the summary and the buttons, so the approver sees ignored suggestions before approving.
- [ ] **Step 3:** Submit body `{ expected_version: currentVersion, expected_exchange_rate_history_id: preview.data.exchange_rate_history_id }`; submit disabled until preview success. On 409: `markStale()` and `void preview.refetch()`; show `error.message`.
- [ ] **Step 4:** typecheck/check; update `po-actions.test.tsx` approve assertion to include `expected_exchange_rate_history_id` (mock the preview service) and add a case: preview returns `{ ..., exchange_rate_history_id: "s1" }` → mutate called with `"s1"`.
- [ ] **Step 5: Browser verification**: USD PO approve shows rate + delta and the previous-round outcome list; insert a newer snapshot in dev DB between open and confirm (or call the refresh endpoint) → 409 → preview reloads → approve succeeds; IDR PO shows "kurs 1".
- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx apps/web/src/test/purchase/po
git commit -m "feat(web): preview the locked exchange rate and previous outcomes when approving a PO"
```

- [ ] **Step 7: Frontend security review gate** — invoke `frontend-security-review` on the web diff; present findings; wait per execution mode.

---

### Task 15: Contract tighten (contract phase of expand → migrate → contract)

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-testing`, `frontend-testing`

Runs after Tasks 4–14 are committed. One commit; every affected package must pass `typecheck`, `check` and its affected tests before committing.

**Files:**
- Modify: `packages/shared/src/purchase/approval/approval.schema.ts`, `packages/shared/src/purchase/po/po.schema.ts`
- Modify tests: `packages/shared/src/purchase/approval/approval.schema.test.ts:14,38-41`, `packages/shared/src/purchase/po/po.schema.test.ts:775-800`, IDR approve call sites in `apps/api/src/test/purchase/po/po.service.test.ts`, `po.routes.test.ts`, `po.approval.test.ts`, `po.correction.test.ts`, `po.rate-lock.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`, web fixtures in `apps/web/src/test/purchase/po/fixtures.ts`, `components/po-detail.test.tsx`, `components/po-list.test.tsx`
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` (drop the `?? null` expand fallback and `isAnchoredCorrectionInput` legacy branch)

- [ ] **Step 1: Failing tests first** — in `approval.schema.test.ts` replace the expand tests with:

```ts
test("legacy row shape is rejected", () => {
    const legacy = { scope: "PO_ITEM", target_id: "item-1", field: "ordered_qty", reason: "Sesuaikan forecast" };
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: [legacy] }).success).toBe(false);
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: [{ scope: "PO_HEADER", field: "notes", suggested_value: 1 }] }).success).toBe(false);
});
test("reason-only stays valid and more than 100 corrections are rejected", () => {
    expect(RequestPurchaseOrderCorrectionSchema.safeParse(base).success).toBe(true);
    // 101 distinct anchors, so only the max(100) rule can fail.
    const many = Array.from({ length: 101 }, (_, i) => ({ scope: "PO_ITEM", rm_slug: `rm-${i}`, field: "ordered_qty", suggested_value: 1 }));
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: many.slice(0, 100) }).success).toBe(true);
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ ...base, corrections: many }).success).toBe(false);
});
test("approve requires the snapshot id key", () => {
    expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2 }).success).toBe(false);
});
test("correction response requires anchors/outcome keys and an enum field", () => {
    const row = { id: "c1", scope: "PO_ITEM", field: "notes", anchor_rm_slug: "rm", anchor_sort_order: null, anchor_label: "RM", previous_value: 1, suggested_value: 2, reason: null, status: "OPEN", outcome: null, outcome_value: null, is_legacy: false, addressed_at: null, created_at: new Date() };
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse(row).success).toBe(false);
    expect(ResponsePurchaseApprovalCorrectionSchema.safeParse({ ...row, field: "ordered_qty" }).success).toBe(true);
});
```
and in `po.schema.test.ts` replace the `open_correction_count` tests (~794-800) with one asserting it is rejected and that `rate_locked` / `exchange_rate_history_id` / item `unit_price_idr` are required. Run `cd packages/shared && bun test src/purchase` → FAIL.

- [ ] **Step 2: Tighten the contract**: remove `RequestPurchaseOrderLegacyCorrectionSchema`/`DTO`, `AnyPurchaseOrderCorrectionInputDTO`, `LegacyCorrectionInputSchema`, the union and `isAnchoredCorrectionInput`'s legacy branch (keep the helper only if still used; otherwise delete); `corrections: z.array(PurchaseOrderCorrectionInputSchema).max(100).optional()` (keep the `.superRefine` duplicate check on the request object); approve `expected_exchange_rate_history_id: z.string().min(1).nullable()`; correction response: drop `target_id`, `field: PurchaseApprovalCorrectionFieldEnumSchema.nullable()`, new keys required; PO schema: `unit_price_idr`, `exchange_rate_history_id`, `rate_locked` required, delete `open_correction_count`.
- [ ] **Step 3: Consumers**: confirm `grep -rn "RequestPurchaseOrderLegacyCorrection" apps packages` is empty (Task 11 already moved the dialog back to `RequestPurchaseOrderCorrectionSchema`); API service — remove `?? null` in the approve comparison and the legacy branch in `buildCorrectionRows`; API list/detail mappers already emit every key (verify by typecheck). Add `expected_exchange_rate_history_id: null` to every remaining IDR approve call (tests). Update shared/web fixtures listed above (`target_id` removed, `open_correction_count` → `correction_requested`, new required keys).
- [ ] **Step 4: Run** `cd packages/shared && bun test src/purchase && bun run typecheck`; `cd ../../apps/api && bun run typecheck && bun test src/test/purchase/po src/test/forecast/rm/rm-forecast.routes.test.ts`; `cd ../web && bun run typecheck && bunx vitest run src/test/purchase/po`; root `bun run check` → all PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/api apps/web
git commit -m "refactor(purchase): tighten PO correction and approval contract after migration"
```

---

### Task 16: Docs, evidence, gates

**REQUIRED SKILL:** `superpowers:verification-before-completion`, `superpowers:requesting-code-review`

**Files:**
- Modify: `docs/App/purchase/PRD.md` (lifecycle/correction section ~line 91, endpoints, errors table ~253), `docs/App/purchase/business-flow.md` (correction + approval sections ~22-45), `CHANGELOG.md`
- Create: security evidence file per `bun run check:security` requirements (follow the latest evidence file format in `docs/` used by PR #88)

- [ ] **Step 1:** PRD/business-flow: correction = anchored proposals (item qty/price, term %/due date, charge value), server snapshot, outcomes frozen on resubmit, approval locks master rate + all amounts (PO currency + IDR), preview endpoint, new error codes, `correction_requested` list flag. CHANGELOG `Added`/`Changed`/`Fixed` entries (Fixed: target input crash, field length mismatch, list badge, duplicate rendering).
- [ ] **Step 2:** Run gates serially (memory-heavy): `TURBO_CONCURRENCY=1 bun run typecheck`, `bun run check`, `bun run test` (assigned DB slot), `bun run build`, `bun run check:security`. Record command + exit code in the verification report.
- [ ] **Step 3:** Whole-branch review via `superpowers:requesting-code-review` (`backend-code-review` + `frontend-code-review`); resolve findings.
- [ ] **Step 4:** Dev DB: `prisma migrate deploy` on `erp_v1` (validated URL) and smoke the browser flows from Tasks 11-14 end to end.
- [ ] **Step 5: Commit docs/evidence**

```bash
git add docs CHANGELOG.md
git commit -m "docs(purchase): anchored PO corrections and approval rate lock"
```
- [ ] **Step 6:** Rollout note in the PR body: (1) `prisma migrate deploy` in production — safe while the current API is still running (only nullable columns, backfill, `reason` relaxed); (2) deploy the new API and web together (the tightened correction/approve contract is breaking between web and API); (3) item snapshots written by the old API between steps 1 and 2 stay null and are served through the read fallback; they are filled on the next draft save or at approval.
