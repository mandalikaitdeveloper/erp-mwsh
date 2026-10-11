# RM Work Order Exchange-Rate Lock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When an RM Work Order is approved, record the exchange-rate snapshot in force that day and use it (with its date) for every candidate estimate surface, so approved recommendations stop drifting with the daily rate.

**Architecture:** `rm_work_orders` gets a nullable FK to the immutable `exchange_rate_history` row chosen inside the existing approval transaction (plus a backfill for already-approved rows). The candidate bucket contract exposes it as `locked_rate`; the frontend resolves a per-row rate (`locked` for APPROVED rows, `live` otherwise) through one helper that the list, totals, Detail sheet and print all consume. Add to PO is untouched.

**Tech Stack:** Prisma 7 + Postgres migration, Zod contract in `@erp/shared`, Hono service (Bun test, real test DB), TanStack Start + React 19 (Vitest + RTL).

**Spec:** `docs/superpowers/specs/2026-10-11-rm-work-order-rate-lock-design.md`

---

## Execution Context
- Execution mode: `FULL EXECUTION`
- Executor: `Claude Code inline (executing-plans), user choice 2026-10-12`
- Branch: `feature/rm-work-order-rate-lock` (from `main` 6fa774ba)
- Test slot: PostgreSQL `flamboyan_test` + Redis db 1, owner = the single inline executor; no parallel runners against this pair.
- Reviewers (never the builder of the code under review): Task 9 Step 3 dispatches a fresh read-only reviewer subagent through `requesting-code-review` for the whole branch diff; the user additionally runs the Codex cross-agent CODE review (`.agents/prompt-review.md`) before merge. The implementer only remediates.

## Global Constraints (SOP gate rules carried from the spec)
- Contract lives only in `@erp/shared`; BE re-exports, FE imports (R005/CS1, F005). No local mirrors.
- No `z.coerce.*` (R009/F007); dates through `zDate`.
- Only services touch Prisma (D1); approval lookup + update + history row stay inside the one `FOR UPDATE` transaction (R003).
- No `any` / unchecked casts (R001/F001); Prisma generated types for the include.
- Every new `where`/`join` column indexed (`@@index([exchange_rate_history_id])`).
- Backend TDD mandatory; FE TDD for shared schema, helpers, hooks and risky UI behaviour; print/visual evidence via browser only after the user's explicit `yes`.
- Prisma CLI for the test DB only with an explicit `DATABASE_URL=postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public` (never trust `NODE_ENV=test` alone). Never run the migration against `erp_v1` from this plan.
- Commit through lefthook with `TURBO_CONCURRENCY=1 NODE_OPTIONS=--max-old-space-size=8192`; `--no-verify` is not available.
- Security evidence file is required before `bun run check:security` (both scopes: apps/api + apps/web + packages/shared); its Findings/Status lines are filled from the actual review, never pre-written.
- **Valid snapshot** = `exchange_rate_history` row with `usd_sell > 0 AND cny_sell > 0 AND eur_sell > 0 AND jpy_sell > 0` (jpy not null). Approval, backfill and the list mapper use this one definition so a locked row always satisfies the `.positive()` contract.
- Lock lifecycle: set on approval; cleared whenever the row leaves APPROVED (quantity edit demotes to DRAFT; reset deletes the row). The mapper additionally guards on `status === "APPROVED"`.
- Test isolation: `resetDatabase()` (`apps/api/src/test/setup.ts`) does **not** clear `exchange_rate_history`, and the FK is `ON DELETE RESTRICT`. Tests never `deleteMany({})` history globally; global-effect cases (backfill UPDATE, empty-history approval) run inside a `prisma.$transaction` that is rolled back by throwing a sentinel after the assertions, and every fixture is cleaned by id in `finally`.

## File Map
| File | Responsibility |
|---|---|
| `apps/api/prisma/schema.prisma` | `RMWorkOrder.exchange_rate_history_id` + relation + index; `ExchangeRateHistory.work_orders` back-relation |
| `apps/api/prisma/migrations/20261011220000_rm_work_order_rate_lock/migration.sql` | Column, FK, index, backfill |
| `packages/shared/src/purchase/po/candidates/candidates.schema.ts` (+ `.test.ts`) | `locked_rate` on the bucket response |
| `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts` | Approval locks the latest snapshot and logs it |
| `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts` | List includes the snapshot and maps `locked_rate` |
| `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts`, `buckets.routes.test.ts` | Backend evidence |
| `apps/api/src/test/purchase/po/candidates/rate-lock.migration.test.ts` | Backfill SQL evidence |
| `apps/web/src/features/purchase/po/candidates/candidates.totals.ts` (+ test) | `rateForRow`, `rateSources` in the summary |
| `apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx` (+ test) | Locked/live labels, rate query gating |
| `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx`, `candidate-work-order-panel.tsx` (+ tests) | Detail estimate with locked rate and date |
| `apps/web/src/features/purchase/po/candidates/candidates-print.ts` (+ test) | Per-row lock date, grand-total rate notes |
| `apps/api/docs/application/purchase/po/README.md`, `frontend-integration.md`, `CHANGELOG.md`, `docs/superpowers/reviews/2026-10-11-rm-work-order-rate-lock-security-evidence.md` | Docs + evidence |

Dependency order: Task 1 (database) → Task 2 (shared contract, commit) → Tasks 3–4 (backend) and Tasks 5–8 (frontend) may run in parallel → Task 9 (docs, review, gates, PR).

---

### Task 1: Database — column, relation, migration, backfill

**REQUIRED SKILL:** `backend-database`, `backend-testing`

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (models `ExchangeRateHistory` ~L258 and `RMWorkOrder` ~L754)
- Create: `apps/api/prisma/migrations/20261011220000_rm_work_order_rate_lock/migration.sql`
- Create: `apps/api/src/test/purchase/po/candidates/rate-lock.migration.test.ts`

**Verification:** `cd apps/api && DATABASE_URL="postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public" bunx prisma migrate deploy` → `1 migration applied`; `bunx prisma generate` → OK; `NODE_ENV=test bun test --serial src/test/purchase/po/candidates/rate-lock.migration.test.ts` → 2 pass.

- [ ] **Step 1: Prisma models**

In `apps/api/prisma/schema.prisma` change `ExchangeRateHistory`:

```prisma
model ExchangeRateHistory {
  id         String   @id @default(uuid())
  usd_sell   Decimal  @db.Decimal(12, 2)
  cny_sell   Decimal  @db.Decimal(12, 2)
  eur_sell   Decimal  @db.Decimal(12, 2)
  jpy_sell   Decimal? @db.Decimal(12, 2)
  fetched_at DateTime
  created_at DateTime @default(now())

  work_orders RMWorkOrder[]

  @@index([fetched_at(sort: Desc)])
  @@map("exchange_rate_history")
}
```

and `RMWorkOrder` (add the three lines; keep everything else):

```prisma
model RMWorkOrder {
  id          Int               @id @default(autoincrement())
  rm_id       String            @db.VarChar(36)
  month       Int               @db.SmallInt
  year        Int               @db.SmallInt
  quantity    Decimal           @db.Decimal(18, 2)
  status      RMWorkOrderStatus @default(DRAFT)
  version     Int               @default(1)
  approved_by String?           @db.VarChar(100)
  approved_at DateTime?
  hidden_at   DateTime?
  // Exchange-rate snapshot in force when the Work Order was approved (null for DRAFT / pre-lock rows).
  exchange_rate_history_id String?
  created_by  String            @db.VarChar(100)
  updated_by  String?           @db.VarChar(100)
  created_at  DateTime          @default(now())
  updated_at  DateTime          @updatedAt

  rm                    RawMaterial          @relation(fields: [rm_id], references: [id], onDelete: Restrict)
  exchange_rate_history ExchangeRateHistory? @relation(fields: [exchange_rate_history_id], references: [id], onDelete: Restrict)

  po_allocations POWorkOrderAllocation[]

  @@unique([rm_id, month, year])
  @@index([year, month, status])
  @@index([year, month, hidden_at, rm_id])
  @@index([exchange_rate_history_id])
  @@map("rm_work_orders")
}
```

- [ ] **Step 2: Migration SQL**

Create `apps/api/prisma/migrations/20261011220000_rm_work_order_rate_lock/migration.sql`:

```sql
-- Lock the exchange-rate snapshot on RM Work Order approval.
ALTER TABLE "rm_work_orders" ADD COLUMN "exchange_rate_history_id" TEXT;

ALTER TABLE "rm_work_orders"
  ADD CONSTRAINT "rm_work_orders_exchange_rate_history_id_fkey"
  FOREIGN KEY ("exchange_rate_history_id") REFERENCES "exchange_rate_history"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "rm_work_orders_exchange_rate_history_id_idx" ON "rm_work_orders"("exchange_rate_history_id");

-- Backfill already-approved Work Orders with the snapshot in force at approval time.
UPDATE "rm_work_orders" wo
SET "exchange_rate_history_id" = (
  SELECT h."id" FROM "exchange_rate_history" h
  WHERE h."usd_sell" > 0 AND h."cny_sell" > 0 AND h."eur_sell" > 0 AND h."jpy_sell" > 0
    AND h."fetched_at" <= wo."approved_at"
  ORDER BY h."fetched_at" DESC
  LIMIT 1
)
WHERE wo."status" = 'APPROVED' AND wo."approved_at" IS NOT NULL AND wo."exchange_rate_history_id" IS NULL;
```

- [ ] **Step 3: Apply to the test DB and regenerate the client**

```bash
cd apps/api
DATABASE_URL="postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public" bunx prisma migrate deploy
bunx prisma generate
```
Expected: `Applying migration 20261011220000_rm_work_order_rate_lock` … `1 migration applied`. If the resolved target is anything other than `flamboyan_test`, stop.

After `prisma generate`, the local dev API (`bun --hot src/server.ts` against `erp_v1`) will fail on the missing column until the same migration is applied there. Do **not** run it from this plan; tell the user at the first checkpoint that `erp_v1` (and production at deploy) need `prisma migrate deploy`.

- [ ] **Step 4: Failing backfill test**

Create `apps/api/src/test/purchase/po/candidates/rate-lock.migration.test.ts`. The UPDATE is global, so it runs inside a transaction that is always rolled back (`ROLLBACK_SENTINEL`); fixtures are created and removed by id.

```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";

const prefix = "rm-rate-lock-mig-";
const actor = "rate-lock-migration@test.local";
const ROLLBACK_SENTINEL = new Error("rollback");
// The exact UPDATE from the migration; the "statement present" test keeps it in sync.
const BACKFILL_SQL = `UPDATE "rm_work_orders" wo
SET "exchange_rate_history_id" = (
  SELECT h."id" FROM "exchange_rate_history" h
  WHERE h."usd_sell" > 0 AND h."cny_sell" > 0 AND h."eur_sell" > 0 AND h."jpy_sell" > 0
    AND h."fetched_at" <= wo."approved_at"
  ORDER BY h."fetched_at" DESC
  LIMIT 1
)
WHERE wo."status" = 'APPROVED' AND wo."approved_at" IS NOT NULL AND wo."exchange_rate_history_id" IS NULL;`;

const historyIds: string[] = [];
const snapshot = (data: { usd: number; cny: number; eur: number; jpy: number | null; at: string }) =>
  prisma.exchangeRateHistory.create({ data: { usd_sell: data.usd, cny_sell: data.cny, eur_sell: data.eur, jpy_sell: data.jpy, fetched_at: new Date(data.at) } })
    .then((row) => { historyIds.push(row.id); return row; });

const clean = async (): Promise<void> => {
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: prefix } } });
  if (historyIds.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: historyIds.splice(0) } } });
};

beforeEach(clean);
afterEach(clean);

describe("rm_work_orders exchange-rate lock backfill", () => {
  test("migration file contains the backfill statement", async () => {
    const sql = await Bun.file(new URL("../../../../../prisma/migrations/20261011220000_rm_work_order_rate_lock/migration.sql", import.meta.url)).text();
    expect(sql.replace(/\s+/g, " ")).toContain(BACKFILL_SQL.replace(/\s+/g, " "));
  });

  test("approved rows get the latest valid snapshot at approved_at; invalid snapshots are skipped; rows with no earlier snapshot stay null", async () => {
    // fetched_at values in 2090 sit after every real snapshot; approved_at 1990 sits before any possible snapshot.
    const early = await snapshot({ usd: 16000, cny: 2200, eur: 17500, jpy: 108, at: "2090-03-01T01:00:00Z" });
    const later = await snapshot({ usd: 16500, cny: 2300, eur: 18000, jpy: 110, at: "2090-03-05T01:00:00Z" });
    await snapshot({ usd: 0, cny: 2300, eur: 18000, jpy: 110, at: "2090-03-07T01:00:00Z" }); // invalid: USD 0
    await snapshot({ usd: 16600, cny: 2300, eur: 18000, jpy: null, at: "2090-03-08T01:00:00Z" }); // invalid: no JPY
    const cases = [
      { key: "before-any", approved_at: new Date("1990-01-01T00:00:00Z"), expected: null },
      { key: "between", approved_at: new Date("2090-03-03T00:00:00Z"), expected: early.id },
      { key: "after-invalid", approved_at: new Date("2090-03-09T00:00:00Z"), expected: later.id },
    ];
    for (const c of cases) {
      const rm = await prisma.rawMaterial.create({ data: { id: `${prefix}${c.key}`, slug: `${prefix}${c.key}`, name: c.key, is_others: false, updated_by: actor } });
      await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month: 3, year: 2090, quantity: 1, status: "APPROVED", approved_by: actor, approved_at: c.approved_at, created_by: actor } });
    }
    const seen = new Map<string, string | null>();
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(BACKFILL_SQL);
      for (const c of cases) {
        const wo = await tx.rMWorkOrder.findFirstOrThrow({ where: { rm_id: `${prefix}${c.key}` } });
        seen.set(c.key, wo.exchange_rate_history_id);
      }
      throw ROLLBACK_SENTINEL; // never persist the global UPDATE
    }).catch((error: unknown) => { if (error !== ROLLBACK_SENTINEL) throw error; });
    for (const c of cases) expect(seen.get(c.key)).toBe(c.expected);
    // Rolled back: nothing persisted on the fixtures.
    expect((await prisma.rMWorkOrder.findFirstOrThrow({ where: { rm_id: `${prefix}between` } })).exchange_rate_history_id).toBeNull();
  });
});
```

- [ ] **Step 5: Run it**

```bash
cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/candidates/rate-lock.migration.test.ts
```
Expected before Step 1–3: typecheck/field errors (`exchange_rate_history_id` unknown). After: `2 pass`.

- [ ] **Step 6: Typecheck**

```bash
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 bun run typecheck
```
Expected: `tsc --noEmit` with no errors.

(No commit yet: lefthook cannot be bypassed; Task 2 commits the DB + contract together.)

---

### Task 2: Shared contract — `locked_rate` on the candidate bucket

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`

**Files:**
- Modify: `packages/shared/src/purchase/po/candidates/candidates.schema.ts` (bucket schema ~L24-35)
- Modify: `packages/shared/src/purchase/po/candidates/candidates.schema.test.ts`
- Modify fixtures (add `locked_rate: null` next to `min_buy`): `apps/web/src/test/purchase/po/candidates/candidates.service.test.ts` (2 fixtures), `components/candidates-card.test.tsx` (2), `components/candidates-list.test.tsx` (1), `candidates.totals.test.ts` (1), `candidates-print.test.ts` (1)

**Verification:** `cd packages/shared && bun test src/purchase/po/candidates/ && bun run check` → all pass, 0 error; `cd apps/web && bunx vitest run src/test/purchase/po/candidates/` → all pass (fixtures only).

- [ ] **Step 1: Failing schema test**

In `candidates.schema.test.ts`, extend `validates bucket supplier fields and source`:

```ts
    const lockedRate = { rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-10-09T01:00:00.000Z" };
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, locked_rate: lockedRate }).locked_rate?.fetched_at).toBeInstanceOf(Date);
    expect(ResponsePurchaseRmCandidateBucketSchema.parse({ ...base, locked_rate: null }).locked_rate).toBeNull();
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, locked_rate: undefined }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, locked_rate: { ...lockedRate, rates: { ...lockedRate.rates, USD: 0 } } }).success).toBe(false);
    expect(ResponsePurchaseRmCandidateBucketSchema.safeParse({ ...base, locked_rate: { rates: lockedRate.rates } }).success).toBe(false);
```

and add `locked_rate: null,` to the `base` object (after `min_buy: 10,`) and to the first-test bucket fixture (after `min_buy: null,`).

- [ ] **Step 2: Run → RED** (`locked_rate` unknown key on strict? the object is not strict; the `undefined` assertion fails) — `bun test src/purchase/po/candidates/candidates.schema.test.ts` → 1 fail.

- [ ] **Step 3: Schema**

```ts
export const ResponsePurchaseRmCandidateLockedRateSchema = z.object({
  rates: z.object({
    USD: z.number().positive(), CNY: z.number().positive(), EUR: z.number().positive(), JPY: z.number().positive(),
  }),
  fetched_at: zDate,
}).nullable();
export type ResponsePurchaseRmCandidateLockedRateDTO = z.infer<typeof ResponsePurchaseRmCandidateLockedRateSchema>;
```
and in `ResponsePurchaseRmCandidateBucketSchema` after `min_buy`:
```ts
  // Snapshot locked at Work Order approval; null for DRAFT or pre-lock rows.
  locked_rate: ResponsePurchaseRmCandidateLockedRateSchema,
```

- [ ] **Step 4: Run → GREEN**, then `bun run check` in `packages/shared` (R005 requires the `*DTO` pair; present).

- [ ] **Step 5: Fixtures** — add `locked_rate: null,` after every `min_buy: 10,` / `min_buy: null,` / `min_buy: 500,` in the five web test files listed above. Run `cd apps/web && bunx vitest run src/test/purchase/po/candidates/` → all pass.

- [ ] **Step 6: Commit (DB + contract)**

```bash
git add apps/api/prisma packages/shared apps/web/src/test/purchase/po/candidates apps/api/src/test/purchase/po/candidates/rate-lock.migration.test.ts docs/superpowers/specs/2026-10-11-rm-work-order-rate-lock-design.md docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md
TURBO_CONCURRENCY=1 NODE_OPTIONS=--max-old-space-size=8192 git commit -m "feat(shared): lock exchange-rate snapshot on RM Work Order (schema, migration, contract)"
```
This is the contract commit both tracks build on.

---

### Task 3: Backend — approval locks the snapshot

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts` (`approveWorkOrderWithClient` L22-48)
- Modify: `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts`

**Verification:** `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/candidates/candidates.service.test.ts --test-name-pattern "rate lock: approve"` → the two new approval tests pass. Only the new tests carry the `rate lock:` prefix, so the filter never selects the pre-existing `keeps an approved Work Order…` tests, which call `listCandidates` and stay RED until Task 4 adds the required `locked_rate` field to the mapper; the full-file checkpoint is Task 4 Step 5.

- [ ] **Step 1: Failing tests** (append inside `describe("purchase PO candidate service")`). Snapshots are created by the test and deleted by id; the empty-history case calls `approveWorkOrderWithClient` inside a transaction that is rolled back, so the global history is never deleted for real. Add the imports:

```ts
import { approveWorkOrderWithClient } from "../../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
```
and `approveWorkOrder` to the existing candidates-service import. Tests:

```ts
  const ROLLBACK_SENTINEL = new Error("rollback");
  const draftWorkOrder = async (rmSlug: string) => {
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: rmSlug } });
    const workOrder = await prisma.rMWorkOrder.update({
      where: { rm_id_month_year: { rm_id: rm.id, month: 8, year: 2026 } },
      data: { status: "DRAFT", approved_by: null, approved_at: null, exchange_rate_history_id: null },
    });
    return { rm, body: { work_order_id: workOrder.id, expected_version: workOrder.version, month: 8, year: 2026 } };
  };
  const seedSnapshot = (data: { usd: number; cny: number; eur: number; jpy: number | null; at: string }) =>
    prisma.exchangeRateHistory.create({ data: { usd_sell: data.usd, cny_sell: data.cny, eur_sell: data.eur, jpy_sell: data.jpy, fetched_at: new Date(data.at) } });

  test("rate lock: approve locks the latest VALID snapshot (skipping zero/incomplete rows) and logs its date", async () => {
    const seeded: string[] = [];
    try {
      await seedSnapshot({ usd: 15000, cny: 2100, eur: 17000, jpy: 100, at: "2090-05-01T01:00:00Z" }).then((r) => seeded.push(r.id));
      const valid = await seedSnapshot({ usd: 16000, cny: 2200, eur: 17500, jpy: 108, at: "2090-05-02T01:00:00Z" });
      seeded.push(valid.id);
      await seedSnapshot({ usd: 0, cny: 2210, eur: 17510, jpy: 109, at: "2090-05-03T01:00:00Z" }).then((r) => seeded.push(r.id));
      await seedSnapshot({ usd: 16100, cny: 2210, eur: 17510, jpy: null, at: "2090-05-04T01:00:00Z" }).then((r) => seeded.push(r.id));
      const { body } = await draftWorkOrder(`${prefix}general-local`);
      await approveWorkOrder("LOCAL", `${prefix}general-local`, body, actorWith(PERMISSIONS.purchase.localCandidateApprove), actorEmail);
      const wo = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } });
      expect(wo.exchange_rate_history_id).toBe(valid.id);
      const change = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: body.work_order_id, type: "APPROVED" }, orderBy: { created_at: "desc" } });
      expect(change.after).toMatchObject({ exchange_rate_history_id: valid.id, exchange_rate_fetched_at: "2090-05-02T01:00:00.000Z" });
    } finally {
      await prisma.rMWorkOrder.updateMany({ where: { rm_id: { startsWith: prefix } }, data: { exchange_rate_history_id: null } });
      if (seeded.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: seeded } } });
    }
  });

  test("rate lock: approve with no valid snapshot at all leaves the lock null (isolated: rolled back)", async () => {
    const { rm, body } = await draftWorkOrder(`${prefix}general-import`);
    let locked: string | null | undefined;
    let status: string | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.rMWorkOrder.updateMany({ data: { exchange_rate_history_id: null } });
      await tx.exchangeRateHistory.deleteMany({});
      const approved = await approveWorkOrderWithClient(tx, { id: rm.id }, body, actorEmail);
      const wo = await tx.rMWorkOrder.findUniqueOrThrow({ where: { id: approved.id ?? body.work_order_id } });
      locked = wo.exchange_rate_history_id; status = wo.status;
      throw ROLLBACK_SENTINEL;
    }).catch((error: unknown) => { if (error !== ROLLBACK_SENTINEL) throw error; });
    expect(status).toBe("APPROVED");
    expect(locked).toBeNull();
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } })).status).toBe("DRAFT");
  });
```
(`PERMISSIONS.purchase.localCandidateApprove` exists; see `buckets.routes.test.ts` L425.)

- [ ] **Step 2: Run → RED** (`exchange_rate_history_id` stays null): `NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/candidates/candidates.service.test.ts --test-name-pattern "rate lock: approve"`.

- [ ] **Step 3: Implementation** in `rm-work-order.shared.ts`. Export the single definition of a valid snapshot (reused by the list mapper in Task 4):

```ts
/** A snapshot usable for locking: every rate positive (JPY present). Mirrors the migration backfill predicate. */
export const VALID_SNAPSHOT_WHERE = {
    usd_sell: { gt: 0 }, cny_sell: { gt: 0 }, eur_sell: { gt: 0 }, jpy_sell: { gt: 0 },
} satisfies Prisma.ExchangeRateHistoryWhereInput;
```
Then in `approveWorkOrderWithClient`, replace the `update` + change `create`:

```ts
        // Lock the exchange-rate snapshot in force now; estimates for this Work
        // Order must not drift with later daily rates. Null when no snapshot exists.
        const snapshot = await tx.exchangeRateHistory.findFirst({
            where: VALID_SNAPSHOT_WHERE,
            orderBy: { fetched_at: "desc" },
            select: { id: true, fetched_at: true },
        });
        const updated = await tx.rMWorkOrder.update({ where: { id: current.id }, data: {
            status: "APPROVED", approved_by: actorEmail, approved_at: new Date(),
            exchange_rate_history_id: snapshot?.id ?? null,
            version: { increment: 1 }, updated_by: actorEmail,
        } });
        await tx.rMWorkOrderChange.create({ data: {
            rm_id: rm.id, month: body.month, year: body.year, work_order_id: current.id,
            type: "APPROVED", before: { quantity: current.quantity.toNumber(), status: current.status, version: current.version },
            after: {
                quantity: updated.quantity.toNumber(), status: updated.status, version: updated.version,
                approved_by: actorEmail, approved_at: updated.approved_at?.toISOString() ?? null,
                exchange_rate_history_id: snapshot?.id ?? null,
                exchange_rate_fetched_at: snapshot?.fetched_at.toISOString() ?? null,
            }, created_by: actorEmail,
        } });
        return mapWorkOrder(updated);
```

- [ ] **Step 4: Run → GREEN** (same `--test-name-pattern "rate lock: approve"` command); then `NODE_OPTIONS=--max-old-space-size=8192 bun run typecheck` in `apps/api`.

- [ ] **Step 5: Failing test — quantity edit demotes to DRAFT and clears the lock** (append to `candidates.service.test.ts`; add `import { saveWorkOrder } from "../../../../modules/application/forecast/rm/rm-forecast.service.js";` — `saveWorkOrder(body: RequestRmWorkOrderSaveDTO, actorEmail)` is the exported name, `rm-forecast.service.ts` L227):

```ts
  test("rate lock: editing the quantity of an APPROVED Work Order demotes it to DRAFT and clears the lock; re-approval locks afresh", async () => {
    const seeded: string[] = [];
    try {
      const first = await seedSnapshot({ usd: 16000, cny: 2200, eur: 17500, jpy: 108, at: "2090-06-01T01:00:00Z" });
      seeded.push(first.id);
      const { body } = await draftWorkOrder(`${prefix}general-local`);
      await approveWorkOrder("LOCAL", `${prefix}general-local`, body, actorWith(PERMISSIONS.purchase.localCandidateApprove), actorEmail);
      const approved = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } });
      expect(approved.exchange_rate_history_id).toBe(first.id);

      await saveWorkOrder({ rm_slug: `${prefix}general-local`, month: 8, year: 2026, work_order_quantity: 2, expected_work_order_id: approved.id, expected_version: approved.version }, actorEmail);
      const demoted = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } });
      expect(demoted).toMatchObject({ status: "DRAFT", exchange_rate_history_id: null });

      const second = await seedSnapshot({ usd: 16500, cny: 2300, eur: 18000, jpy: 110, at: "2090-06-02T01:00:00Z" });
      seeded.push(second.id);
      await approveWorkOrder("LOCAL", `${prefix}general-local`, { ...body, expected_version: demoted.version }, actorWith(PERMISSIONS.purchase.localCandidateApprove), actorEmail);
      expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } })).exchange_rate_history_id).toBe(second.id);
    } finally {
      await prisma.rMWorkOrder.updateMany({ where: { rm_id: { startsWith: prefix } }, data: { exchange_rate_history_id: null } });
      if (seeded.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: seeded } } });
    }
  });
```
(The body type is `RequestRmWorkOrderSaveDTO`, `packages/shared/src/forecast/rm/work-order.schema.ts` L14-18: `rm_slug, month, year, work_order_quantity, expected_work_order_id (nullable), expected_version`; the snippet matches it.)

- [ ] **Step 6: Run → RED** (lock survives the demotion): `--test-name-pattern "rate lock: editing"`.

- [ ] **Step 7: Implementation** in `rm-forecast.service.ts` ~L244-249 — when the edit demotes the row, clear the lock:

```ts
            const updated = await tx.rMWorkOrder.update({ where: { id: current.id }, data: {
                quantity: body.work_order_quantity, status: nextStatus, version: { increment: 1 },
                approved_by: nextStatus === "DRAFT" ? null : current.approved_by,
                approved_at: nextStatus === "DRAFT" ? null : current.approved_at,
                // A demoted Work Order loses its locked snapshot; the next approval locks afresh.
                ...(nextStatus === "DRAFT" ? { exchange_rate_history_id: null } : {}),
                updated_by: actorEmail,
            } });
```

- [ ] **Step 8: Run → GREEN** (`--test-name-pattern "rate lock: editing"`), typecheck.

---

### Task 4: Backend — bucket list maps `locked_rate`

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts` (`listCandidatesForSupplierWhere` include ~L163-176, mapping ~L188-210)
- Modify: `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts`
- Modify: `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts` (approve test ~L447-460)

**Verification:** `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/candidates/` → all pass; `bun run check` (conventions + arch, the candidates service export list is unchanged).

- [ ] **Step 1: Failing service test** (append):

```ts
  test("rate lock: bucket rows expose the locked snapshot for APPROVED Work Orders and null for DRAFT", async () => {
    const seeded: string[] = [];
    try {
      const snapshot = await prisma.exchangeRateHistory.create({ data: { usd_sell: 16000, cny_sell: 2200, eur_sell: 17500, jpy_sell: 108, fetched_at: new Date("2090-06-01T01:00:00Z") } });
      seeded.push(snapshot.id);
      const localRm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: `${prefix}general-local` } });
      await prisma.rMWorkOrder.update({ where: { rm_id_month_year: { rm_id: localRm.id, month: 8, year: 2026 } }, data: { exchange_rate_history_id: snapshot.id } });
      const importRm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: `${prefix}general-import` } });
      await prisma.rMWorkOrder.update({ where: { rm_id_month_year: { rm_id: importRm.id, month: 8, year: 2026 } }, data: { status: "DRAFT", approved_by: null, approved_at: null, exchange_rate_history_id: null } });

      const local = await listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor);
      const imported = await listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor);
      expect(local.find((row) => row.rm_slug === `${prefix}general-local`)?.locked_rate).toEqual({
        rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: new Date("2090-06-01T01:00:00Z"),
      });
      expect(imported.find((row) => row.rm_slug === `${prefix}general-import`)?.locked_rate).toBeNull();

      // A DRAFT row that still points at a snapshot (legacy data) must not expose it.
      await prisma.rMWorkOrder.update({ where: { rm_id_month_year: { rm_id: importRm.id, month: 8, year: 2026 } }, data: { exchange_rate_history_id: snapshot.id } });
      const draftStillNull = await listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor);
      expect(draftStillNull.find((row) => row.rm_slug === `${prefix}general-import`)?.locked_rate).toBeNull();

      // An APPROVED row locked to an invalid snapshot (USD 0) maps to null instead of failing the response contract.
      const zero = await prisma.exchangeRateHistory.create({ data: { usd_sell: 0, cny_sell: 2200, eur_sell: 17500, jpy_sell: 108, fetched_at: new Date("2090-06-10T01:00:00Z") } });
      seeded.push(zero.id);
      await prisma.rMWorkOrder.update({ where: { rm_id_month_year: { rm_id: localRm.id, month: 8, year: 2026 } }, data: { exchange_rate_history_id: zero.id } });
      const localZero = await listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor);
      expect(localZero.find((row) => row.rm_slug === `${prefix}general-local`)?.locked_rate).toBeNull();
    } finally {
      await prisma.rMWorkOrder.updateMany({ where: { rm_id: { startsWith: prefix } }, data: { exchange_rate_history_id: null } });
      if (seeded.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: seeded } } });
    }
  });
```

- [ ] **Step 2: Run → RED** (Zod: `locked_rate` required).

- [ ] **Step 3: Implementation** — in the `include` add, next to `unit: true`:

```ts
      exchange_rate_history: { select: { usd_sell: true, cny_sell: true, eur_sell: true, jpy_sell: true, fetched_at: true } },
```
(this is an include on `rm_work_orders`, i.e. at the same level as `rm:`, not inside it). Add a local guard next to `MAX_CANDIDATES`:

```ts
type SnapshotRow = { usd_sell: Prisma.Decimal; cny_sell: Prisma.Decimal; eur_sell: Prisma.Decimal; jpy_sell: Prisma.Decimal | null; fetched_at: Date };
// Mirrors VALID_SNAPSHOT_WHERE (rm-work-order.shared.ts) for rows locked before the predicate existed.
const isValidSnapshot = (s: SnapshotRow): s is SnapshotRow & { jpy_sell: Prisma.Decimal } =>
  s.jpy_sell !== null && s.usd_sell.gt(0) && s.cny_sell.gt(0) && s.eur_sell.gt(0) && s.jpy_sell.gt(0);
```
Then in the row mapping after `min_buy`:

```ts
      locked_rate: row.status === "APPROVED" && row.exchange_rate_history && isValidSnapshot(row.exchange_rate_history)
        ? {
            rates: {
              USD: row.exchange_rate_history.usd_sell.toNumber(),
              CNY: row.exchange_rate_history.cny_sell.toNumber(),
              EUR: row.exchange_rate_history.eur_sell.toNumber(),
              JPY: row.exchange_rate_history.jpy_sell.toNumber(),
            },
            fetched_at: row.exchange_rate_history.fetched_at,
          }
        : null,
```
`row.status` is the Work Order status already selected by the query (it is mapped to `work_order_status`).

- [ ] **Step 4: Routes test** — replace the whole body of `approve moves a DRAFT Work Order to APPROVED, records history, and lists it as approved` (`buckets.routes.test.ts` ~L447-460) with this version. `rm`, `body` and `snapshot` are declared **before** the `try`, so the `finally` can always reach them:

```ts
  test("approve moves a DRAFT Work Order to APPROVED, records history, locks the rate, and lists it as approved", async () => {
    const { body, rm } = await draftFields(`${prefix}fragrance`);
    const snapshot = await prisma.exchangeRateHistory.create({ data: { usd_sell: 16000, cny_sell: 2200, eur_sell: 17500, jpy_sell: 108, fetched_at: new Date("2090-07-01T01:00:00Z") } });
    try {
      const res = await post(`/api/app/purchase/po/candidates/fragrance/${prefix}fragrance/work-order/approve`, fragranceApproveToken, body);
      expect(res.status).toBe(200);
      const approved = WorkOrderEnvelopeSchema.parse(await res.json()).data;
      expect(approved).toMatchObject({ id: body.work_order_id, status: "APPROVED", version: body.expected_version + 1, approved_by: actor });
      expect(await prisma.rMWorkOrderChange.count({ where: { rm_id: rm.id, type: "APPROVED", work_order_id: body.work_order_id } })).toBe(1);

      const stale = await post(`/api/app/purchase/po/candidates/fragrance/${prefix}fragrance/work-order/approve`, fragranceApproveToken, body);
      expect(stale.status).toBe(409);

      const list = await app.request("/api/app/purchase/po/candidates/fragrance?month=8&year=2026", { headers: auth(fragranceToken) });
      const rows = BucketEnvelopeSchema.parse(await list.json()).data;
      expect(rows.find((row) => row.rm_slug === `${prefix}fragrance`)).toMatchObject({
        work_order_status: "APPROVED", work_order_version: approved.version, correction: null,
        locked_rate: { rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 } },
      });
    } finally {
      await prisma.rMWorkOrder.updateMany({ where: { rm_id: rm.id }, data: { exchange_rate_history_id: null } });
      await prisma.exchangeRateHistory.delete({ where: { id: snapshot.id } });
    }
  });
```
Also extend `BucketEnvelopeSchema` (L24) if it enumerates fields; if it uses the shared schema, nothing to do.

- [ ] **Step 5: Run the three candidate suites → GREEN**, `bun run typecheck`, `bun run check`.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src
TURBO_CONCURRENCY=1 NODE_OPTIONS=--max-old-space-size=8192 git commit -m "feat(purchase): lock exchange-rate snapshot on Work Order approval and expose it on candidates"
```

---

### Task 5: Frontend helper — `rateForRow` and `rateSources`

**REQUIRED SKILL:** `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/candidates/candidates.totals.ts`
- Modify: `apps/web/src/test/purchase/po/candidates/candidates.totals.test.ts`

**Verification:** `cd apps/web && bunx vitest run src/test/purchase/po/candidates/candidates.totals.test.ts` → all pass.

- [ ] **Step 1: Failing tests** (append; `base`, `usdRow`, `rates` fixtures already exist in the file):

```ts
    // `base`/`usdRow` in this file are APPROVED without a lock → "live-unlocked"; use explicit DRAFT and locked variants.
    const usdDraftRow: ResponsePurchaseRmCandidateBucketDTO = { ...usdRow, rm_slug: "rm-draft", work_order_status: "DRAFT" };
    const lockedUsdRow: ResponsePurchaseRmCandidateBucketDTO = {
        ...usdRow, rm_slug: "rm-locked", work_order_status: "APPROVED",
        locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") },
    };

    test("rateForRow prefers the locked snapshot for APPROVED rows and the live snapshot otherwise", () => {
        expect(rateForRow(base, rates)).toBeNull();
        expect(rateForRow(lockedUsdRow, rates)).toEqual({ rate: 15000, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") });
        expect(rateForRow(lockedUsdRow, undefined)).toEqual({ rate: 15000, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") });
        expect(rateForRow(usdDraftRow, rates)).toEqual({ rate: 16000, source: "live", fetched_at: rates.fetched_at });
        expect(rateForRow(usdDraftRow, undefined)).toBeNull();
        expect(rateForRow(usdRow, rates)).toEqual({ rate: 16000, source: "live-unlocked", fetched_at: rates.fetched_at });
        expect(formatRateSourceLabel({ rate: 16000, source: "live-unlocked", fetched_at: new Date("2026-10-11T00:00:00.000Z") })).toBe("kurs live (belum terkunci) 11/10/2026");
        expect(candidatesNeedLiveRate([base, lockedUsdRow])).toBe(false);
        expect(candidatesNeedLiveRate([base, usdDraftRow])).toBe(true);
        expect(candidatesNeedLiveRate([usdRow])).toBe(true);
    });

    test("lock status is labelled independently of whether a rate number is available", () => {
        expect(lockStatusLabel(lockedUsdRow)).toBe("kurs terkunci 9/10/2026");
        expect(lockStatusLabel(usdRow)).toBe("belum terkunci");
        expect(lockStatusLabel(usdDraftRow)).toBeNull();
        expect(lockStatusLabel(base)).toBeNull(); // IDR never needs a lock
    });

    test("summary converts each row with its own rate and lists the sources used", () => {
        const summary = summarizeCandidateTotals([base, usdDraftRow, lockedUsdRow], rates);
        expect(summary.byCurrency).toEqual([{ currency: "IDR", amount: 180_000 }, { currency: "USD", amount: 50 }]);
        expect(summary.idrTotal).toBe(180_000 + 25 * 16000 + 25 * 15000);
        expect(summary.rateSources).toEqual([
            { currency: "USD", rate: 16000, source: "live", fetched_at: rates.fetched_at },
            { currency: "USD", rate: 15000, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") },
        ]);
        expect(summary.needsLiveRate).toBe(true);
    });

    test("summary needs no live rate when every foreign row is locked", () => {
        const summary = summarizeCandidateTotals([base, lockedUsdRow], undefined);
        expect(summary.idrTotal).toBe(180_000 + 25 * 15000);
        expect(summary.missingRates).toEqual([]);
        expect(summary.needsLiveRate).toBe(false);
    });
```
Add `rateForRow`, `formatRateSourceLabel`, `candidatesNeedLiveRate`, `lockStatusLabel` to the import line.

- [ ] **Step 2: Run → RED.**

- [ ] **Step 3: Implementation** — replace the `CandidateTotalsSummary` type and `summarizeCandidateTotals`, add `rateForRow`:

```ts
/** "live-unlocked" = APPROVED row with no usable snapshot (fallback to the live rate, labelled "belum terkunci"). */
export type CandidateRateSource = "locked" | "live" | "live-unlocked";
export type CandidateRowRate = { rate: number; source: CandidateRateSource; fetched_at: Date };
export type CandidateRateUsed = CandidateRowRate & { currency: SupplierCurrencyDTO };

export type CandidateTotalsSummary = {
    byCurrency: Array<{ currency: SupplierCurrencyDTO; amount: number }>;
    idrTotal: number | null;
    missingRates: SupplierCurrencyDTO[];
    hasForeign: boolean;
    /** Every (currency, source, date) actually used, in first-use order. */
    rateSources: CandidateRateUsed[];
    /** True when at least one foreign row is not locked, i.e. the live snapshot matters. */
    needsLiveRate: boolean;
};

/**
 * Rate for one row: the snapshot locked at approval wins; DRAFT rows and
 * pre-lock APPROVED rows fall back to the live snapshot. IDR rows need none.
 */
export type CandidateRateInput = Pick<ResponsePurchaseRmCandidateBucketDTO, "currency" | "work_order_status" | "locked_rate">;

export function rateForRow(row: CandidateRateInput, liveSnapshot: ResponseExchangeRateDTO | undefined): CandidateRowRate | null {
    if (row.currency === "IDR") return null;
    if (row.work_order_status === "APPROVED" && row.locked_rate) {
        const locked = row.locked_rate.rates[row.currency];
        if (Number.isFinite(locked) && locked > 0) return { rate: locked, source: "locked", fetched_at: row.locked_rate.fetched_at };
    }
    const live = resolveRate(liveSnapshot, row.currency);
    if (live === null || !liveSnapshot) return null;
    return { rate: live, source: row.work_order_status === "APPROVED" ? "live-unlocked" : "live", fetched_at: liveSnapshot.fetched_at };
}

/** True when any foreign row cannot use a locked snapshot, i.e. the live rate query is needed (list, card print button). */
export const candidatesNeedLiveRate = (rows: CandidateRateInput[]): boolean =>
    rows.some((row) => row.currency !== "IDR" && !(row.work_order_status === "APPROVED" && row.locked_rate && row.locked_rate.rates[row.currency] > 0));

export function summarizeCandidateTotals(
    rows: ResponsePurchaseRmCandidateBucketDTO[],
    liveSnapshot: ResponseExchangeRateDTO | undefined,
): CandidateTotalsSummary {
    const amounts = new Map<SupplierCurrencyDTO, number>();
    const missing = new Set<SupplierCurrencyDTO>();
    const sources: CandidateRateUsed[] = [];
    let idrTotal = 0;
    const needsLiveRate = candidatesNeedLiveRate(rows);

    for (const row of rows) {
        const lineTotal = candidateLineTotal(row);
        amounts.set(row.currency, (amounts.get(row.currency) ?? 0) + lineTotal);
        if (row.currency === "IDR") { idrTotal += lineTotal; continue; }
        const rowRate = rateForRow(row, liveSnapshot);
        if (rowRate === null) { missing.add(row.currency); continue; }
        idrTotal += lineTotal * rowRate.rate;
        if (!sources.some((s) => s.currency === row.currency && s.source === rowRate.source && s.fetched_at.getTime() === rowRate.fetched_at.getTime())) {
            sources.push({ currency: row.currency, ...rowRate });
        }
    }

    const byCurrency = [...amounts.entries()]
        .map(([currency, amount]) => ({ currency, amount }))
        .sort((a, b) => (a.currency === "IDR" ? -1 : b.currency === "IDR" ? 1 : 0));
    const missingRates = [...missing];
    return {
        byCurrency,
        idrTotal: missingRates.length > 0 ? null : idrTotal,
        missingRates,
        hasForeign: byCurrency.some((bucket) => bucket.currency !== "IDR"),
        rateSources: sources,
        needsLiveRate,
    };
}
```
Keep `resolveRate`, `formatCandidateAmount`, `formatCandidateUnitPrice`, `candidateLineTotal` as they are. Add a date label helper used by list, panel and print:

```ts
/**
 * Lock status of a foreign row, independent of whether a rate number is available:
 * "kurs terkunci <tanggal>" (APPROVED + valid lock), "belum terkunci" (APPROVED without lock), null (DRAFT or IDR).
 */
export const lockStatusLabel = (row: CandidateRateInput): string | null => {
    if (row.currency === "IDR" || row.work_order_status !== "APPROVED") return null;
    const locked = row.locked_rate && row.locked_rate.rates[row.currency] > 0 ? row.locked_rate : null;
    return locked ? `kurs terkunci ${locked.fetched_at.toLocaleDateString("id-ID")}` : "belum terkunci";
};

/** "kurs terkunci 9/10/2026" or "kurs live 11/10/2026" for UI and print labels. */
export const formatRateSourceLabel = (rate: CandidateRowRate): string => {
    const label = rate.source === "locked" ? "kurs terkunci" : rate.source === "live-unlocked" ? "kurs live (belum terkunci)" : "kurs live";
    return `${label} ${rate.fetched_at.toLocaleDateString("id-ID")}`;
};
```
and a test line: `expect(formatRateSourceLabel({ rate: 1, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") })).toBe("kurs terkunci 9/10/2026");`

- [ ] **Step 4: Update the existing empty-list assertion** to the new shape: `expect(summarizeCandidateTotals([], undefined)).toEqual({ byCurrency: [], idrTotal: 0, missingRates: [], hasForeign: false, rateSources: [], needsLiveRate: false });`

- [ ] **Step 5: Run → GREEN.** Other existing tests must still pass (`missingRates` for an unlocked USD row without snapshot stays `["USD"]`).

---

### Task 6: Frontend list — labels and rate-query gating

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx`
- Modify: `apps/web/src/test/purchase/po/candidates/components/candidates-list.test.tsx`

**Verification:** `cd apps/web && bunx vitest run src/test/purchase/po/candidates/components/candidates-list.test.tsx` → all pass.

- [ ] **Step 1: Failing tests** (append):

```ts
    test("APPROVED foreign row uses its locked rate with the lock date and does not fetch the live rate", async () => {
        const lockedRow = { ...candidate, rm_slug: "rm-b", rm_name: "RM B", work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        render(<StaticPanel row={lockedRow} />, { wrapper: Wrapper });
        expect(screen.getByText(/Estimasi: \$25,00 USD ≈ Rp375\.000 · kurs terkunci 9\/10\/2026/)).toBeDefined();
        expect(screen.getByText(/USD 1 = Rp15\.000 · kurs terkunci 9\/10\/2026/)).toBeDefined();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    test("APPROVED foreign row without a snapshot falls back to the live rate labelled belum terkunci", async () => {
        const unlockedRow = { ...candidate, rm_slug: "rm-b", rm_name: "RM B", work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const, locked_rate: null };
        apiFetchMock.mockImplementation((path) => path === "/master/exchange-rates"
            ? Promise.resolve({ id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-10-11T00:00:00.000Z", stale: false })
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        render(<StaticPanel row={unlockedRow} />, { wrapper: Wrapper });
        expect(await screen.findByText(/≈ Rp400\.000 · kurs live \(belum terkunci\) 11\/10\/2026/)).toBeDefined();
    });

    test("APPROVED foreign row without a snapshot and without a live rate still says belum terkunci", async () => {
        const unlockedRow = { ...candidate, rm_slug: "rm-b", rm_name: "RM B", work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const, locked_rate: null };
        apiFetchMock.mockImplementation(() => Promise.reject(new Error("rates down")));
        render(<StaticPanel row={unlockedRow} />, { wrapper: Wrapper });
        expect(await screen.findByText(/Estimasi: \$25,00 USD · belum terkunci/)).toBeDefined();
        expect(await screen.findByText(/Kurs USD belum tersedia/)).toBeDefined();
    });

    test("totals block keeps the locked rate source visible when another row lacks a rate", async () => {
        const lockedRow = { ...candidate, rm_slug: "rm-b", rm_name: "RM B", work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        const eurDraft = { ...candidate, rm_slug: "rm-c", rm_name: "RM C", work_order_status: "DRAFT" as const, work_order_quantity: 10, unit_price: 2, currency: "EUR" as const, source: "IMPORT" as const };
        apiFetchMock.mockImplementation(() => Promise.reject(new Error("rates down")));
        render(<StaticPanel rows={[lockedRow, eurDraft]} />, { wrapper: Wrapper });
        expect(await screen.findByText(/Kurs EUR belum tersedia/)).toBeDefined();
        expect(screen.getByText(/USD 1 = Rp15\.000 · kurs terkunci 9\/10\/2026/)).toBeDefined();
    });

    test("DRAFT foreign row is labelled as live rate", async () => {
        const usdDraft = { ...candidate, rm_slug: "rm-b", rm_name: "RM B", work_order_status: "DRAFT" as const, work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const };
        apiFetchMock.mockImplementation((path) => path === "/master/exchange-rates"
            ? Promise.resolve({ id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-10-11T00:00:00.000Z", stale: false })
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        render(<StaticPanel row={usdDraft} />, { wrapper: Wrapper });
        expect(await screen.findByText(/Estimasi: \$25,00 USD ≈ Rp400\.000 · kurs live 11\/10\/2026/)).toBeDefined();
        expect(screen.getByText(/USD 1 = Rp16\.000 · kurs live 11\/10\/2026/)).toBeDefined();
    });
```
Update the existing `foreign supplier rows add a per-currency bucket…` expectation from `/USD 1 = Rp16\.000 · kurs master/` to `/USD 1 = Rp16\.000 · kurs live \(belum terkunci\) 31\/8\/2026/` (its `usdRow` is `candidate`-based, i.e. APPROVED without a lock, and the rate fixture `fetched_at` is 2026-08-31).

`StaticPanel` in this test file renders a single `row`; extend it with an optional `rows` prop (used by the multi-row test above):

```tsx
function StaticPanel({ local = false, detailPerm, row, rows }: { local?: boolean; detailPerm?: typeof PERMISSIONS.purchase.localRead; row?: typeof candidate; rows?: (typeof candidate)[] }) {
    return <RmCandidatesList scope={local ? "LOCAL" : "FRAGRANCE"} title="RM Perlu Diorder" subtitle="Daftar kandidat" data={rows ?? [row ?? candidate]} isLoading={false} isError={false} refetch={() => undefined} readPerm={local ? PERMISSIONS.purchase.localRead : PERMISSIONS.purchase.fragranceRead} createPerm={local ? PERMISSIONS.purchase.localWrite : PERMISSIONS.purchase.fragranceWrite} detailPerm={detailPerm} />;
}
```

- [ ] **Step 2: Run → RED.**

- [ ] **Step 3: Implementation** in `candidates-list.tsx`:

```ts
import { candidateLineTotal, candidatesNeedLiveRate, formatCandidateAmount, formatRateSourceLabel, lockStatusLabel, rateForRow, summarizeCandidateTotals } from "../candidates.totals";
```
replace the `hasForeign`/`rateQuery`/`totals` block with:
```ts
    // Locked rows carry their own snapshot; the live rate is fetched only when an unlocked foreign row needs it.
    const needsLiveRate = candidatesNeedLiveRate(candidates);
    const rateQuery = useQuery({ ...exchangeRateQueries.rates(), enabled: needsLiveRate });
    const totals = summarizeCandidateTotals(candidates, rateQuery.data);
```
per-row estimate:
```tsx
                                        <p className="text-xs font-semibold text-foreground">
                                            Estimasi: {formatCandidateAmount(candidateLineTotal(row), row.currency)}
                                            {(() => {
                                                const rowRate = rateForRow(row, rateQuery.data);
                                                if (rowRate) return ` ≈ ${formatIdr(candidateLineTotal(row) * rowRate.rate)} · ${formatRateSourceLabel(rowRate)}`;
                                                // No rate number: still say whether the row is locked, so "belum terkunci" never disappears.
                                                const lock = lockStatusLabel(row);
                                                return lock ? ` · ${lock}` : "";
                                            })()}
                                        </p>
```
(`formatRateSourceLabel` for a `live-unlocked` rate already reads `kurs live (belum terkunci) <tanggal>`, so the lock state is visible in both branches.) totals block: replace the `{rateQuery.data && totals.idrTotal !== null && (<p …>)}` note with one line per source:
```tsx
                                            {totals.rateSources.length > 0 && (
                                                <p className="text-[10px] text-muted-foreground">
                                                    {totals.rateSources.map((s) => `${s.currency} 1 = ${formatIdr(s.rate)} · ${formatRateSourceLabel(s)}`).join(" · ")}
                                                </p>
                                            )}
```
and the loading branch condition becomes `rateQuery.isLoading && totals.needsLiveRate`.

- [ ] **Step 4: Card print button gating** — `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx`: replace

```ts
    const hasForeign = rows.some((row) => row.currency !== "IDR");
    const rateQuery = useQuery({ ...exchangeRateQueries.rates(), enabled: hasForeign });
```
with
```ts
    // Locked rows print with their own snapshot; fetch (and wait for) the live rate only when an unlocked foreign row needs it.
    const needsLiveRate = candidatesNeedLiveRate(rows);
    const rateQuery = useQuery({ ...exchangeRateQueries.rates(), enabled: needsLiveRate });
```
and the button's `disabled` term `(hasForeign && rateQuery.isLoading)` with `(needsLiveRate && rateQuery.isLoading)`. Import `candidatesNeedLiveRate` from `../candidates.totals`. Test (append to `candidates-card.test.tsx`):

```ts
    test("Cetak / PDF with only locked foreign rows is enabled without fetching the live rate", async () => {
        apiFetchMock.mockImplementation((path) => path === "/purchase/po/candidates/general/local"
            ? Promise.resolve([{
                rm_slug: "rm-b", rm_code: "RM-B", rm_name: "RM B", uom: "KG", month: 8, year: 2026, approved_qty: 10,
                work_order_id: 2, work_order_version: 2, work_order_status: "APPROVED", work_order_quantity: 10, correction: null,
                supplier_slug: "supplier-usd", supplier_name: "Supplier USD", source: "IMPORT", unit_price: 2.5, currency: "USD", min_buy: null,
                locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: "2026-10-09T01:00:00.000Z" },
            }])
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        const popup = { document: { write: vi.fn(), close: vi.fn() }, focus: vi.fn(), close: vi.fn(), closed: false, opener: {} };
        const openSpy = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
        render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />, { wrapper });
        await screen.findByText("RM B");
        const button = screen.getByRole("button", { name: /cetak \/ pdf/i });
        expect(button).not.toHaveProperty("disabled", true);
        fireEvent.click(button);
        expect(popup.document.write).toHaveBeenCalledTimes(1);
        expect(apiFetchMock).not.toHaveBeenCalledWith("/master/exchange-rates");
        openSpy.mockRestore();
    });
```
(The printed HTML content is asserted in Task 8, after the print renderer learns the lock label.)

- [ ] **Step 5: Run → GREEN**, then `bunx vitest run src/test/purchase/po/candidates/`.

---

### Task 7: Frontend Detail sheet — locked estimate

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx` (estimate prop passed to the dialog, L~175)
- Modify: `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx` (`estimate` prop L61, rate enable L97, panel estimate L206)
- Modify: `apps/web/src/features/purchase/po/candidates/components/candidate-work-order-panel.tsx` (estimate type + unit-price line)
- Modify tests: `candidate-work-order-panel.test.tsx`, `candidates-list.test.tsx`

**Verification:** `cd apps/web && bunx vitest run src/test/purchase/po/candidates/` → all pass.

- [ ] **Step 1: Failing panel tests** — change the `estimate` shape to carry the source and date:

```ts
    test("foreign supplier estimate shows the original currency and the IDR conversion", () => {
        renderPanel({ workOrder: { ...draft, quantity: 10 }, estimate: { unit_price: 2.5, currency: "USD", supplier_name: "Supplier USD", rate: { rate: 16000, source: "live", fetched_at: new Date("2026-10-11T00:00:00.000Z") }, lockStatus: null } });
        expect(screen.getByText("$25,00 USD")).toBeDefined();
        expect(screen.getByText("≈ Rp400.000")).toBeDefined();
        expect(screen.getByText(/Supplier USD · \$2,50 USD\/KG \(≈ Rp40\.000\) · kurs live 11\/10\/2026 USD 1 = Rp16\.000/)).toBeDefined();
    });

    test("approved Work Order shows the locked rate and its date", () => {
        renderPanel({ workOrder: { ...draft, status: "APPROVED", quantity: 10 }, estimate: { unit_price: 2.5, currency: "USD", supplier_name: "Supplier USD", rate: { rate: 15000, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") }, lockStatus: "kurs terkunci 9/10/2026" } });
        expect(screen.getByText("≈ Rp375.000")).toBeDefined();
        expect(screen.getByText(/kurs terkunci 9\/10\/2026 USD 1 = Rp15\.000/)).toBeDefined();
    });
```
and in the other existing estimate tests add `lockStatus: null` next to `rate: null` — the type becomes `rate: CandidateRowRate | null; lockStatus: string | null`. Add one more panel test:

```ts
    test("APPROVED estimate with no rate at all still shows belum terkunci", () => {
        renderPanel({ workOrder: { ...draft, status: "APPROVED", quantity: 10 }, estimate: { unit_price: 2.5, currency: "USD", supplier_name: "Supplier USD", rate: null, lockStatus: "belum terkunci" } });
        expect(screen.getByText("$25,00 USD")).toBeDefined();
        expect(screen.getByText(/Supplier USD · \$2,50 USD\/KG · belum terkunci/)).toBeDefined();
        expect(screen.getByText("Kurs USD belum tersedia")).toBeDefined();
    });
```

- [ ] **Step 2: Run → RED** (type error / text mismatch).

- [ ] **Step 3: Panel implementation** — `estimate` prop type:

```ts
import type { CandidateRowRate } from "../candidates.totals";
import { formatCandidateAmount, formatCandidateUnitPrice, formatRateSourceLabel } from "../candidates.totals";
...
    /** Preferred supplier price for the estimate; `rate` is the row's IDR rate (locked or live) or null. */
    estimate?: { unit_price: number; currency: SupplierCurrencyDTO; supplier_name: string; rate: CandidateRowRate | null; lockStatus: string | null };
```
and the two usages: `estimate.rate !== null ? formatIdr(workOrder.quantity * estimate.unit_price * estimate.rate.rate)` for the `≈` span, and the unit line:
```tsx
                                {estimate.currency !== "IDR" && estimate.rate !== null
                                    ? ` (≈ ${formatIdr(estimate.unit_price * estimate.rate.rate)}) · ${formatRateSourceLabel(estimate.rate)} ${estimate.currency} 1 = ${formatIdr(estimate.rate.rate)}`
                                    : estimate.currency !== "IDR" && estimate.lockStatus !== null
                                        ? ` · ${estimate.lockStatus}`
                                        : ""}
```

- [ ] **Step 4: Dialog implementation** — `estimate` prop gains `lockedRate: ResponsePurchaseRmCandidateLockedRateDTO` (import type from the shared schema); rate query enable:

```ts
        enabled: open && rmSlug !== null && (workOrderStatus !== "DRAFT" || (estimate !== undefined && candidatesNeedLiveRate([{ currency: estimate.currency, work_order_status: workOrderStatus, locked_rate: estimate.lockedRate }]))),
```
and the panel prop:
```tsx
                            estimate={estimate ? {
                                unit_price: estimate.unit_price, currency: estimate.currency, supplier_name: estimate.supplier_name,
                                rate: rateForRow({ currency: estimate.currency, work_order_status: workOrderStatus, locked_rate: estimate.lockedRate }, rateSnapshot),
                                lockStatus: lockStatusLabel({ currency: estimate.currency, work_order_status: workOrderStatus, locked_rate: estimate.lockedRate }),
                            } : undefined}
```
`rateForRow` accepts `CandidateRateInput` (Task 5), so no cast is needed. Import `rateForRow`, `lockStatusLabel` and `candidatesNeedLiveRate` from `../candidates.totals`.

- [ ] **Step 5: List passes the lock** — in `candidates-list.tsx`:
```tsx
                estimate={selectedCandidate ? { unit_price: selectedCandidate.unit_price, currency: selectedCandidate.currency, supplier_name: selectedCandidate.supplier_name, lockedRate: selectedCandidate.locked_rate } : undefined}
```

- [ ] **Step 6: List test for the sheet** (append to `candidates-list.test.tsx`):
```ts
    test("Detail sheet of an APPROVED foreign Work Order shows the locked rate even though the compare table loads the live rate", async () => {
        const lockedRow = { ...candidate, rm_slug: "rm-b", rm_name: "RM B", work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        apiFetchMock.mockImplementation((path) => path === "/purchase/po/candidates/fragrance/rm-b/suppliers"
            ? Promise.resolve({ rm_slug: "rm-b", rm_code: "RM-B", rm_name: "RM B", uom: "KG", suppliers: [] })
            : path === "/master/exchange-rates"
                ? Promise.resolve({ id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-10-11T00:00:00.000Z", stale: false })
                : Promise.reject(new Error(`unexpected ${String(path)}`)));
        render(<StaticPanel row={lockedRow} />, { wrapper: Wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Detail RM B" }));
        expect(await screen.findByText("≈ Rp375.000")).toBeDefined();
        expect(screen.getByText(/kurs terkunci 9\/10\/2026 USD 1 = Rp15\.000/)).toBeDefined();
    });
```
(The compare table for an APPROVED row still loads the live snapshot for Add to PO; that is expected and unchanged.)

- [ ] **Step 7: Run → GREEN**, `bun run check` in `apps/web`.

- [ ] **Step 8: Commit**
```bash
git add apps/web/src/features/purchase/po/candidates apps/web/src/test/purchase/po/candidates
TURBO_CONCURRENCY=1 NODE_OPTIONS=--max-old-space-size=8192 git commit -m "feat(purchase): candidate estimates use the Work Order's locked exchange rate with its date"
```

---

### Task 8: Frontend print — lock date per row and in the total note

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/candidates/candidates-print.ts`
- Modify: `apps/web/src/test/purchase/po/candidates/candidates-print.test.ts`

**Verification:** `cd apps/web && bunx vitest run src/test/purchase/po/candidates/candidates-print.test.ts src/test/arch/palette.arch.test.ts` → all pass.

- [ ] **Step 1: Failing tests** (append; reuse `idrRow`, `usdRow`, `rates`):

```ts
    test("locked rows print the locked rate and date; the total note lists every rate source", () => {
        const lockedRow = { ...usdRow, rm_slug: "rm-c", rm_name: "Oud", work_order_status: "APPROVED" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        const html = render([idrRow, usdRow, lockedRow], rates);
        expect(html).toContain("≈ Rp375.000");
        expect(html).toContain("kurs terkunci 9/10/2026");
        expect(html).toContain("≈ Rp400.000");
        expect(html).toContain("kurs live 11/10/2026");
        expect(html).toContain("USD 1 = Rp15.000 · kurs terkunci 9/10/2026");
        expect(html).toContain("USD 1 = Rp16.000 · kurs live 11/10/2026");
    });

    test("APPROVED row without a snapshot prints belum terkunci, with or without a live rate", () => {
        const unlocked = { ...usdRow, work_order_status: "APPROVED" as const, locked_rate: null };
        expect(render([unlocked], rates)).toContain("kurs live (belum terkunci) 11/10/2026");
        const withoutRate = render([unlocked], undefined);
        expect(withoutRate).toContain(">belum terkunci<");
        expect(withoutRate).toContain("Kurs USD belum tersedia");
    });

    test("a locked row's rate source is still listed when another row lacks a rate", () => {
        const lockedRow = { ...usdRow, rm_slug: "rm-c", work_order_status: "APPROVED" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        const eurDraft = { ...usdRow, rm_slug: "rm-d", currency: "EUR" as const, work_order_status: "DRAFT" as const };
        const html = render([lockedRow, eurDraft], undefined);
        expect(html).toContain("Kurs EUR belum tersedia");
        expect(html).toContain("USD 1 = Rp15.000 · kurs terkunci 9/10/2026");
        expect(html).not.toContain("Setara IDR");
    });

    test("locked rows need no live snapshot", () => {
        const lockedRow = { ...usdRow, work_order_status: "APPROVED" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        const html = render([lockedRow], undefined);
        expect(html).toContain("≈ Rp375.000");
        expect(html).not.toContain("belum tersedia");
    });
```
The `rates` fixture in this file already has `fetched_at: new Date("2026-10-11T00:00:00.000Z")`; the existing `"USD 1 = Rp16.000"` assertion keeps matching as a substring of the new note.

- [ ] **Step 2: Run → RED.**

- [ ] **Step 3: Implementation** in `candidates-print.ts`:

```ts
import { candidateLineTotal, formatCandidateAmount, formatCandidateUnitPrice, formatRateSourceLabel, lockStatusLabel, rateForRow, summarizeCandidateTotals } from "./candidates.totals";
```
row mapping:
```ts
            const rowRate = rateForRow(row, rateSnapshot);
            const lock = lockStatusLabel(row);
            const idrLine = rowRate
                ? `<span class="sub">≈ ${escapeHtml(formatIdr(lineTotal * rowRate.rate))} · ${escapeHtml(formatRateSourceLabel(rowRate))}</span>`
                : lock
                    ? `<span class="sub">${escapeHtml(lock)}</span>`
                    : "";
```
grand-total note:
```ts
    // Rate sources are listed whenever any row used one, even if another row still lacks a rate.
    const rateSourcesHtml = totals.rateSources.length > 0
        ? `<div class="total-note">${totals.rateSources.map((s) => `${escapeHtml(s.currency)} 1 = ${escapeHtml(formatIdr(s.rate))} · ${escapeHtml(formatRateSourceLabel(s))}`).join(" · ")}</div>`
        : "";
    const idrEquivalentHtml = totals.hasForeign
        ? (totals.idrTotal !== null
            ? `<div class="total-line"><span class="total-key">Setara IDR</span><span class="total-val">≈ ${escapeHtml(formatIdr(totals.idrTotal))}</span></div>`
            : `<div class="total-note">Kurs ${escapeHtml(totals.missingRates.join(", "))} belum tersedia</div>`) + rateSourcesHtml
        : "";
```
Remove the now-unused `resolveRate` import if nothing else uses it.

- [ ] **Step 4: Run → GREEN**, palette arch test, `bun run check`.

- [ ] **Step 5: Card integration assertion** — now that the renderer emits the lock label, extend the Task 6 card test `Cetak / PDF with only locked foreign rows is enabled without fetching the live rate` with one line after `expect(popup.document.write).toHaveBeenCalledTimes(1);`:

```ts
        expect(popup.document.write).toHaveBeenCalledWith(expect.stringContaining("kurs terkunci 9/10/2026"));
```
Run `bunx vitest run src/test/purchase/po/candidates/components/candidates-card.test.tsx` → GREEN.

- [ ] **Step 6: Commit**
```bash
git add apps/web/src/features/purchase/po/candidates/candidates-print.ts apps/web/src/test/purchase/po/candidates/candidates-print.test.ts apps/web/src/test/purchase/po/candidates/components/candidates-card.test.tsx
TURBO_CONCURRENCY=1 NODE_OPTIONS=--max-old-space-size=8192 git commit -m "feat(purchase): candidate print shows the locked exchange rate and its date"
```

---

### Task 9: Docs, security evidence, review, gates, PR

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Files:**
- Modify: `apps/api/docs/application/purchase/po/README.md` and `frontend-integration.md` (bucket field tables: add `locked_rate`), `CHANGELOG.md` (Added)
- Create: `docs/superpowers/reviews/2026-10-11-rm-work-order-rate-lock-security-evidence.md`

**Verification:** `bun run check:security` → PASS; full gates below.

- [ ] **Step 1: Docs** — field-table rows:

README: `| \`locked_rate\` | \`{ rates: { USD, CNY, EUR, JPY }, fetched_at } \| null\` | Exchange-rate snapshot locked when the Work Order was approved; null for DRAFT or rows approved before the lock existed. Estimates use it instead of the live rate. |`

frontend-integration: same row with `Nullable: yes`; add a note under the approve endpoint: "Approval locks the latest complete `exchange_rate_history` row on the Work Order and records `exchange_rate_fetched_at` in the Work Order history; Add to PO still takes the live rate at add time."

CHANGELOG (Added): "Approving an RM Work Order now locks the master exchange-rate snapshot of that day (`rm_work_orders.exchange_rate_history_id`, backfilled for existing approved rows). Candidate estimates, the Detail sheet and the Cetak / PDF report use the locked rate for APPROVED rows and label it `kurs terkunci <tanggal>`; DRAFT rows keep the live rate labelled `kurs live <tanggal>`, and an APPROVED row without a usable snapshot reads `belum terkunci`. Add to PO is unchanged."

- [ ] **Step 2: Security review, then evidence** — run `backend-security-review` (approval + list services, migration) and `frontend-security-review` (candidates feature) on the **whole branch diff** (`git diff main...HEAD`). Then write `docs/superpowers/reviews/2026-10-11-rm-work-order-rate-lock-security-evidence.md` in the format of `2026-10-11-rm-candidate-print-pdf-security-evidence.md`: Scope line naming apps/api, apps/web, packages/shared; both skills; checklist (no new route/permission; snapshot chosen server-side inside the locked transaction so a client cannot pick a rate; `locked_rate` only carries public master-rate data; backfill is a static migration; FE renders text only). **Findings / Remediation / Status are filled from what the review actually found** — if any finding exists, fix or accept it with a reason before writing `Status: PASS`.

- [ ] **Step 3: Code review (whole branch)** — run `backend-code-review` and `frontend-code-review` on `git diff main...HEAD`; record every finding and its disposition in `docs/superpowers/reviews/2026-10-11-rm-work-order-rate-lock-code-review-r1.md` (write the file even when there are 0 findings, stating the reviewed commit range). If the user requests a cross-agent review (`.agents/prompt-review.md`), its REVISE findings are remediated before Step 4.

- [ ] **Step 4: Gates** (serialize the heavy ones):
```bash
cd packages/shared && bun test && bun run check
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 bun run typecheck && bun run check && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/candidates/ src/test/forecast/rm/
cd apps/web && NODE_OPTIONS=--max-old-space-size=8192 bun run check && bunx vitest run src/test/purchase/ src/test/arch/palette.arch.test.ts
cd apps/web && NODE_OPTIONS=--max-old-space-size=8192 bun run build
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 bun run build
cd <root> && bun run check:security
```
Expected: 0 errors, all pass, both builds succeed. Record the exact counts in the evidence file and the PR body (full web suite `bun run test` once at the end; report baseline vs incremental separately if a correction forces a rerun).

- [ ] **Step 5: Commit, push, PR**
```bash
git add -A
TURBO_CONCURRENCY=1 NODE_OPTIONS=--max-old-space-size=8192 git commit -m "docs(purchase): Work Order exchange-rate lock docs, changelog, security evidence"
TURBO_CONCURRENCY=1 NODE_OPTIONS=--max-old-space-size=8192 git push -u origin feature/rm-work-order-rate-lock
```
PR to `main` via the GitHub REST API (no `gh`): title `feat(purchase): lock exchange rate on RM Work Order approval`, body = summary, changes, verification table, "Deploy note: run `prisma migrate deploy` (migration `20261011220000_rm_work_order_rate_lock` backfills approved rows)", browser verification status.

- [ ] **Step 6: Inspect CI** — query the GitHub Actions runs for the branch via the REST API (no `gh`): record run id, conclusion and the check-run annotation in the PR body. As of 2026-10-11 jobs do not start (billing); say so explicitly rather than claiming CI PASS.

- [ ] **Step 7: Ask** `Perlu menjalankan verifikasi browser (webapp-testing) untuk scope ini? (yes/no)`

---

## Self-review

- Spec coverage: DB + backfill (T1), contract (T2), approval lock + history (T3), list mapping (T4), per-row rate + sources (T5), list labels + gating (T6), Detail (T7), print (T8), docs/evidence/PR (T9). Add to PO untouched (T7 Step 4 keeps the compare table on the live snapshot). Fallback null-lock covered (T3 test 2, T5 live fallback).
- Type consistency: `rateForRow(row: CandidateRateInput, liveSnapshot) → CandidateRowRate | null`; `CandidateTotalsSummary.rateSources: CandidateRateUsed[]`, `needsLiveRate: boolean`; panel `estimate.rate: CandidateRowRate | null`; dialog `estimate.lockedRate: ResponsePurchaseRmCandidateLockedRateDTO`; `formatRateSourceLabel(rate)` → `"kurs terkunci 9/10/2026"`.
- Placeholders: none.
- Full read-through after r3 (author): T7 list-test name no longer claims the live rate is not fetched for an APPROVED row (the compare table does load it); T8 fixture note corrected (print `rates` already dated 2026-10-11); T6 import line lists `lockStatusLabel`; T1 notes that `erp_v1` / production need `prisma migrate deploy` after `prisma generate` and that this plan never runs it there; T3 Step 5 pins `saveWorkOrder` + `RequestRmWorkOrderSaveDTO` from the real code; CHANGELOG mentions `belum terkunci`.
- Review r3 (Codex, `docs/superpowers/reviews/2026-10-12-rm-work-order-rate-lock-plan-review-r3.md`): F1 → routes test rewritten in full with `rm`/`body`/`snapshot` declared before `try`; F9 → new backend tests carry a `rate lock:` name prefix and the filters use it, so pre-existing `approved…` tests are never selected early; F11 → card HTML assertion moved to T8 Step 5 (card test in T6 asserts only enabled + single write + no live fetch); F12 → `rateSources` note rendered independently of `idrTotal` in list and print, with tests.
- Review r2 (Codex, `docs/superpowers/reviews/2026-10-12-rm-work-order-rate-lock-plan-review-r2.md`): F1 → id-tracking arrays + `finally` in every seeding test (T3, T4, routes); F5 → `lockStatusLabel` rendered when no rate number exists (list, panel `lockStatus`, print); F6 → reviewer assignment in Execution Context + T9 Step 3; F8 → `usdDraftRow` fixture, APPROVED fixture expectations use `live-unlocked`; F9 → T3 verification filtered with `--test-name-pattern`, full-file checkpoint in T4; F10 → spec aligned: the date lives in the estimate cell / lock label, Status WO cell stays plain.
- Review r1 (Codex, `docs/superpowers/reviews/2026-10-11-rm-work-order-rate-lock-plan-review-r1.md`): F1 isolation → T1/T3 rollback transactions + id cleanup + 1990/2090 dates; F2 valid snapshot → `VALID_SNAPSHOT_WHERE`, backfill predicate, mapper guard + tests; F3 quantity-edit demotion → T3 Steps 5–8 + mapper status guard; F4 card gating → T6 Step 4; F5 `belum terkunci` → `live-unlocked` source in T5 and tests in T6/T8; F6 → T9 Steps 2–6; F7 → T5 Step 4.
