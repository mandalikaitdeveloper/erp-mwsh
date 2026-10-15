# Outlet Inventory View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. When the Execution Context records `Executor: orchestrated-pipeline`, the `orchestrated-pipeline` skill owns dispatch.

**Goal:** Add a read-only view of FG stock per outlet: a summary page for all outlets (`/outlet/stock`) and a new outlet detail page (`/outlet/$slug`) with a stock card.

**Architecture:** A new shared contract in `@erp/shared/outlet/stock` and a new permission `outlet:stock:read`. Two new Hono GET endpoints in `apps/api/src/modules/application/outlet/stock/` read the existing `fg_stocks` table with an as-of `DISTINCT ON` query. The frontend adds a `features/outlet/stock` feature, two routes, a sidebar item, and a link from the outlet list. There is no Prisma change and no mutation.

**Tech Stack:** Bun, Hono, Prisma 7 (`$queryRaw`), Zod in `@erp/shared`, TanStack Start/Router/Query, React 19, shadcn UI, `bun test` (API/shared), Vitest (web).

**Spec:** `docs/superpowers/specs/2026-10-15-outlet-inventory-view-design.md` (approved; spec review r2 APPROVED at `6a16c4cd`; validation status corrected to 422 at `4c70f350`).

## Execution Context
- Plan approval: approved by the user on 2026-10-15 (plan review r2 APPROVED at `f14d54b4`).
- Execution mode: `1`
- Executor: `orchestrated-pipeline`
- Transport: `orca`
- BE executor: `claude:claude-opus-5-5`
- FE executor: `agy:gemini-3.8-flash-high`
- Reviewer: `codex:gpt-6.1-sol`
- Review cap: 5
- AGY permission decision (user, 2026-10-15): `--dangerously-skip-permissions` is approved per launch for this feature. Reason: the `agy --print` smoke test auto-denied `write_file` in headless mode. This flag applies to the `cli` row only; Orca TUI workers do not receive CLI flags.
- Readiness result (2026-10-15 09:49Z): PASS. The coordinator runs in Orca pane `term_281e2048-90c4-453d-b513-7855e86451f0`, attached to a daemon-hosted Claude process, so the coordinator sets `ORCA_TERMINAL_HANDLE` to its own pane handle for each `orca` command. Run `run_a8138b54917f`. Smoke `worker-start --agent claude --model claude-opus-5-5`: `worker_done` succeeded (dispatch `ctx_6d285205f45e`). Smoke `worker-start --agent antigravity --model gemini-3.8-flash-high`: `worker_done` succeeded with write access (dispatch `ctx_7e57d9e4a2ac`). The AGY `cli` fallback and its flag are not used.
- Readiness history (2026-10-15): the coordinator session lost `ORCA_TERMINAL_HANDLE` after a fork/resume into the Claude background daemon. The user restarts the coordinator from an Orca terminal. The new session must pass the `orca` smoke probes for `claude` and `antigravity` before P1. If the `antigravity` probe fails, record the fallback to the `cli` AGY row with the approved flag.

## Global Constraints

- Branch `feature/outlet-inventory-view`, base and PR target `main`.
- No Prisma schema change, no migration. `fg_stocks.location_id` keeps the UUID.
- All wire schemas live in `packages/shared/src/outlet/stock/stock.schema.ts`. The BE file only does `export *`. The FE imports from `@erp/shared/outlet/stock/stock.schema` directly (R005, F005).
- No `z.coerce.*` anywhere (R009/F007). Use `zQueryNumber`, `zQueryBool`, `zDate` from `packages/shared/src/lib/boundary.ts`.
- Permission key: `outlet:stock:read` (`PERMISSIONS.outlet.stockRead`), description "Lihat stok FG per outlet".
- API paths: `GET /api/app/outlet/stock` and `GET /api/app/outlet/stock/:slug`. Mount `/stock` before `/:slug` in `outlet.route.ts`.
- Outlet identity in the URL is `Outlet.slug`. Responses also return `code`.
- Default `take` is 25, maximum 100, for both tables.
- As-of rule: for each `(fg_id, location_id)`, read the newest `fg_stocks` row with `period_month <= P`. P defaults to the current UTC month.
- Count only `finish_goods.deleted_at IS NULL`. Show only `outlets.deleted_at IS NULL`. Do not filter FG status.
- `sku_count` = number of FG with qty > 0. `total_qty` = sum of qty where qty > 0. `last_updated_at` = `MAX(updated_at)` of all as-of rows (any qty), `null` when none.
- Outlets without stock show `sku_count = 0`, `total_qty = 0`, `last_updated_at = null`.
- Validation errors return **422** (`apps/api/src/lib/validator.ts:10`). Missing or trashed outlet on detail returns 404.
- Raw SQL: tagged `$queryRaw` only. Map `sortBy` from the `z.enum` to constant `Prisma.sql` fragments. Escape `%`, `_` and `\` in search patterns.
- No mutation, so no `logActivity`, no `$transaction`.
- No cross-feature service import: do not import `inventory/fg/stock/stock.service.ts` (S1, FS1).
- UI: shadcn components only (DS-N01–N04). No native `<select>`, month input, `title` tooltip, or raw `<button>`. Light-only.
- UI text in Indonesian. Docs and comments follow `docs/conventions/writing-standard.md`.
- Never run `bun run postman` push mode. Use `bun run postman:validate` only.

## Review Focus

1. A warehouse holds stock for the same FG as an outlet. Expect: warehouse qty never appears in any outlet row (`location_id` is polymorphic). Test in Task 3 and Task 4.
2. A stock row exists for a month after P. Expect: it is not read. Test in Task 3 and Task 4.
3. Sorting by `total_qty` with pagination. Expect: the order is computed in SQL, so page 2 is correct. Test in Task 3.
4. A search string that contains `%` or `_`. Expect: literal match, not a wildcard. Test in Task 3 (`likePattern` unit test).
5. A user with only `outlet:stock:read` opens `/outlet/$slug` of a trashed outlet, or a user with both permissions opens it. Expect: the matrix in spec §6.3. Test in Task 9 (`shouldFetchOutletStock`).

## Test slots

| Owner | PostgreSQL | Redis db | Command scope | Handle / PID | Released |
|---|---|---|---|---|---|
| BE executor | `flamboyan_test` (localhost:5432) | 2 | `apps/api` tests | | |
| Coordinator (P4) | `flamboyan_test`, after BE settles | 2 | root gate | | |

FE needs no PostgreSQL/Redis pair. Before any API test runner, export `NODE_ENV=test` and the `DATABASE_URL` from `apps/api/.env.test`. If the resolved database is not `flamboyan_test`, stop.

## File Structure

| Path | Action | Responsibility | Track |
|---|---|---|---|
| `packages/shared/src/outlet/stock/stock.schema.ts` | Create | Wire contract: query, param, response schemas and DTOs | Contract |
| `packages/shared/src/outlet/stock/stock.schema.test.ts` | Create | Contract boundary tests | Contract |
| `packages/shared/src/rbac/permissions.ts` | Modify | Add `outlet.stockRead` | Contract |
| `packages/shared/src/rbac/permissions.test.ts` | Modify | Registry test for the new key | Contract |
| `apps/api/src/modules/application/outlet/stock/stock.schema.ts` | Create | Re-export of the shared contract | BE |
| `apps/api/src/modules/application/outlet/stock/stock.utils.ts` | Create | Pure helpers: period resolve/format, LIKE escape | BE |
| `apps/api/src/modules/application/outlet/stock/stock.service.ts` | Create | `list` and `detail` read queries | BE |
| `apps/api/src/modules/application/outlet/stock/stock.controller.ts` | Create | Thin handlers | BE |
| `apps/api/src/modules/application/outlet/stock/stock.route.ts` | Create | Hono routes with permission and validation | BE |
| `apps/api/src/modules/application/outlet/outlet.route.ts` | Modify | Mount `/stock` before `/:slug` | BE |
| `apps/api/src/test/outlet/stock/stock.utils.test.ts` | Create | Helper unit tests | BE |
| `apps/api/src/test/outlet/stock/stock.service.test.ts` | Create | Service tests on the test DB | BE |
| `apps/api/src/test/outlet/stock/stock.routes.test.ts` | Create | Route integration tests | BE |
| `apps/api/docs/application/outlet/stock/README.md` | Create | Module API doc | BE |
| `apps/api/docs/application/outlet/stock/frontend-integration.md` | Create | FE integration notes | BE |
| `apps/api/docs/application/outlet/README.md` | Modify | Link the new sub-module | BE |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | Modify | `Outlet → Stock` folder with 2 requests | BE |
| `apps/web/src/features/outlet/stock/stock.service.ts` | Create | `list`, `detail` via `apiFetch` | FE |
| `apps/web/src/features/outlet/stock/stock.queries.ts` | Create | `outletStockQueries` | FE |
| `apps/web/src/features/outlet/stock/stock-access.ts` | Create | Pure `shouldFetchOutletStock` | FE |
| `apps/web/src/features/outlet/stock/use.stock.ts` | Create | READ hooks and table state | FE |
| `apps/web/src/features/outlet/stock/format.ts` | Create | Number/size/date display helpers | FE |
| `apps/web/src/features/outlet/stock/components/summary-columns.tsx` | Create | Columns for the summary table | FE |
| `apps/web/src/features/outlet/stock/components/summary-table.tsx` | Create | `/outlet/stock` page body | FE |
| `apps/web/src/features/outlet/stock/components/detail-columns.tsx` | Create | Columns for the FG table | FE |
| `apps/web/src/features/outlet/stock/components/stock-card.tsx` | Create | "Stok Finished Goods" card | FE |
| `apps/web/src/features/outlet/components/detail.tsx` | Create | Outlet detail page body | FE |
| `apps/web/src/app/(application)/outlet/stock/index.tsx` | Create | Route `/outlet/stock` | FE |
| `apps/web/src/app/(application)/outlet/$slug/index.tsx` | Create | Route `/outlet/$slug` | FE |
| `apps/web/src/features/outlet/components/table/columns.tsx` | Modify | Code and name link to `/outlet/$slug` | FE |
| `apps/web/src/components/layout/sidebar.config.ts` | Modify | Parent `perm` + item "Stok Outlet" | FE |
| `apps/web/src/test/outlet/stock/stock.service.test.ts` | Create | Service tests | FE |
| `apps/web/src/test/outlet/stock/stock.queries.test.ts` | Create | Query key tests | FE |
| `apps/web/src/test/outlet/stock/stock-access.test.ts` | Create | Access matrix tests | FE |
| `apps/web/src/test/outlet/stock/use.stock.test.tsx` | Create | Hook permission gate tests | FE |
| `apps/web/src/test/layout/sidebar.permissions.test.ts` | Modify | Stock-only user sees the menu | FE |
| `apps/web/src/routeTree.gen.ts` | Generated | Updated by the TanStack Router plugin | FE |

---

## Phase 1 — Contract lock (sequential, BE executor)

### Task 1: Database gate — record no-change decision

**REQUIRED SKILL:** `backend-database`

**Files:**
- Modify: none (record in this plan under "Contract lock record" at the end of the task)

**Interfaces:**
- Consumes: `apps/api/prisma/schema.prisma` models `FGStock` (line 884), `Outlet` (line 703), `FinishGood` (line 351), `FinishGoodCategory`, `FinishGoodSize`, `Unit`.
- Produces: written evidence that no model, index or migration change is necessary.

- [ ] **Step 1: Inspect the models**

Run: `grep -n "model FGStock" -A18 apps/api/prisma/schema.prisma`
Expected: `@@unique([fg_id, location_id, period_month])` and `@@index([period_month, location_id, fg_id])` are present.

- [ ] **Step 2: Validate the Prisma schema**

Run: `cd apps/api && bunx prisma validate`
Expected: `The schema at prisma/schema.prisma is valid`.

- [ ] **Step 3: Record the decision in the executor report**

Text to report: "Database gate: no change. `fg_stocks` index `[period_month, location_id, fg_id]` covers the as-of read by location. `outlets` has `@@index([deleted_at, name])`, `@@index([type])`, unique `code`, `slug`. No new column is filtered or sorted."

### Task 2: Shared contract and permission key

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Files:**
- Create: `packages/shared/src/outlet/stock/stock.schema.ts`
- Create: `packages/shared/src/outlet/stock/stock.schema.test.ts`
- Modify: `packages/shared/src/rbac/permissions.ts:104-114` (outlet block)
- Modify: `packages/shared/src/rbac/permissions.test.ts` (append one test)

**Interfaces:**
- Consumes: `zQueryNumber`, `zQueryBool`, `zDate` from `../../lib/boundary.js`; `OUTLET_TYPE` from `../../enums.js`.
- Produces (exact names used by every later task):
  - `QueryOutletStockSchema`, `type QueryOutletStockDTO`
  - `ResponseOutletStockSchema`, `type ResponseOutletStockDTO`
  - `ParamOutletStockSchema`, `type ParamOutletStockDTO`
  - `QueryOutletStockDetailSchema`, `type QueryOutletStockDetailDTO`
  - `ResponseOutletStockDetailSchema`, `type ResponseOutletStockDetailDTO`
  - `OUTLET_STOCK_SORT_KEYS`, `OUTLET_STOCK_DETAIL_SORT_KEYS`
  - `PERMISSIONS.outlet.stockRead === "outlet:stock:read"` (the exported registry maps entries to key strings; see `permissions.test.ts:100`)

- [ ] **Step 1: Write the failing contract test**

Create `packages/shared/src/outlet/stock/stock.schema.test.ts`:

```ts
import { expect, test } from "bun:test";
import {
    QueryOutletStockSchema,
    QueryOutletStockDetailSchema,
    ParamOutletStockSchema,
    ResponseOutletStockSchema,
    ResponseOutletStockDetailSchema,
} from "./stock.schema.js";

test("summary query applies defaults and normalizes blank search", () => {
    expect(QueryOutletStockSchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "code", sortOrder: "asc" });
    expect(QueryOutletStockSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(QueryOutletStockSchema.parse({ page: "2", take: "100", type: "ONLINE", period_month: "2026-10" }))
        .toMatchObject({ page: 2, take: 100, type: "ONLINE", period_month: "2026-10" });
});

test("summary query rejects bad period, take, type and sort", () => {
    for (const bad of [
        { period_month: "2026-13" }, { period_month: "2026-1" }, { period_month: "" },
        { take: "101" }, { take: "0" }, { page: "0" },
        { type: "WAREHOUSE" }, { sortBy: "qty" }, { sortOrder: "up" }, { search: "x".repeat(101) },
    ]) {
        expect(QueryOutletStockSchema.safeParse(bad).success).toBe(false);
    }
});

test("detail query parses include_zero from URL strings and defaults to false", () => {
    expect(QueryOutletStockDetailSchema.parse({})).toEqual({ include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" });
    expect(QueryOutletStockDetailSchema.parse({ include_zero: "true" }).include_zero).toBe(true);
    expect(QueryOutletStockDetailSchema.parse({ include_zero: "false" }).include_zero).toBe(false);
    expect(QueryOutletStockDetailSchema.parse({ include_zero: true }).include_zero).toBe(true);
    expect(QueryOutletStockDetailSchema.safeParse({ include_zero: "yes" }).success).toBe(false);
    expect(QueryOutletStockDetailSchema.safeParse({ sortBy: "sku_count" }).success).toBe(false);
});

test("param requires a non-empty slug", () => {
    expect(ParamOutletStockSchema.parse({ slug: " toko-a " }).slug).toBe("toko-a");
    expect(ParamOutletStockSchema.safeParse({ slug: "  " }).success).toBe(false);
});

test("summary row accepts null last_updated_at and converts ISO strings to Date", () => {
    const row = { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL", sku_count: 0, total_qty: 0, last_updated_at: null };
    expect(ResponseOutletStockSchema.parse(row).last_updated_at).toBeNull();
    const parsed = ResponseOutletStockSchema.parse({ ...row, last_updated_at: "2026-10-12T03:00:00.000Z" });
    expect(parsed.last_updated_at).toBeInstanceOf(Date);
    expect(ResponseOutletStockSchema.safeParse({ ...row, sku_count: -1 }).success).toBe(false);
});

test("detail response keeps negative qty in items and validates period", () => {
    const valid = {
        outlet: { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL" },
        period_month: "2026-10",
        summary: { sku_count: 1, total_qty: 7, last_updated_at: "2026-10-12T03:00:00.000Z" },
        items: [{ fg_slug: "fg-1", fg_code: "FG-1", fg_name: "FG 1", category_name: null, size: 50, unit_name: "ml", qty: -3, updated_at: "2026-10-12T03:00:00.000Z" }],
        total: 1, page: 1, take: 25,
    };
    expect(ResponseOutletStockDetailSchema.parse(valid).items[0]?.qty).toBe(-3);
    expect(ResponseOutletStockDetailSchema.safeParse({ ...valid, period_month: "2026-1" }).success).toBe(false);
    expect(ResponseOutletStockDetailSchema.safeParse({ ...valid, take: 101 }).success).toBe(false);
});
```

Append to `packages/shared/src/rbac/permissions.test.ts`:

```ts
test("outlet stock read permission key is registered", () => {
  expect(PERMISSIONS.outlet.stockRead).toBe("outlet:stock:read");
  expect(isValidPermissionKey("outlet:stock:read")).toBe(true);
  expect(getAllPermissionKeys()).toEqual(expect.arrayContaining(["outlet:stock:read"]));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd packages/shared && bun test src/outlet/stock src/rbac/permissions.test.ts`
Expected: FAIL, `Cannot find module './stock.schema.js'` and `stockRead` undefined.

- [ ] **Step 3: Write the contract**

Create `packages/shared/src/outlet/stock/stock.schema.ts`:

```ts
import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber } from "../../lib/boundary.js";
import { OUTLET_TYPE } from "../../enums.js";

const PeriodMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format bulan YYYY-MM");
const page = zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1);
const take = zQueryNumber.pipe(z.number().int("Jumlah per halaman harus bilangan bulat").min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25);
const search = z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional();
const sortOrder = z.enum(["asc", "desc"]).default("asc");

export const OUTLET_STOCK_SORT_KEYS = ["code", "name", "sku_count", "total_qty", "last_updated_at"] as const;
export const OUTLET_STOCK_DETAIL_SORT_KEYS = ["code", "name", "qty", "updated_at"] as const;

// ─── Summary: all outlets ─────────────────────────────────────────────
export const QueryOutletStockSchema = z.object({
  search,
  type: z.enum(OUTLET_TYPE).optional(),
  period_month: PeriodMonthSchema.optional(),
  page,
  take,
  sortBy: z.enum(OUTLET_STOCK_SORT_KEYS).default("code"),
  sortOrder,
});
export type QueryOutletStockDTO = z.infer<typeof QueryOutletStockSchema>;

export const ResponseOutletStockSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.enum(OUTLET_TYPE),
  sku_count: z.number().int().nonnegative(),
  total_qty: z.number().int(),
  last_updated_at: zDate.nullable(),
});
export type ResponseOutletStockDTO = z.infer<typeof ResponseOutletStockSchema>;

// ─── Detail: one outlet ───────────────────────────────────────────────
export const ParamOutletStockSchema = z.object({
  slug: z.string().trim().min(1, "Slug outlet tidak valid"),
});
export type ParamOutletStockDTO = z.infer<typeof ParamOutletStockSchema>;

export const QueryOutletStockDetailSchema = z.object({
  search,
  period_month: PeriodMonthSchema.optional(),
  include_zero: zQueryBool.default(false),
  page,
  take,
  sortBy: z.enum(OUTLET_STOCK_DETAIL_SORT_KEYS).default("code"),
  sortOrder,
});
export type QueryOutletStockDetailDTO = z.infer<typeof QueryOutletStockDetailSchema>;

const OutletStockSummarySchema = z.object({
  sku_count: z.number().int().nonnegative(),
  total_qty: z.number().int(),
  last_updated_at: zDate.nullable(),
});

export const ResponseOutletStockDetailSchema = z.object({
  outlet: z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OUTLET_TYPE),
  }),
  period_month: PeriodMonthSchema,
  summary: OutletStockSummarySchema,
  items: z.array(z.object({
    fg_slug: z.string(),
    fg_code: z.string(),
    fg_name: z.string(),
    category_name: z.string().nullable(),
    size: z.number().int().nullable(),
    unit_name: z.string().nullable(),
    qty: z.number().int(),
    updated_at: zDate,
  })),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().min(1).max(100),
});
export type ResponseOutletStockDetailDTO = z.infer<typeof ResponseOutletStockDetailSchema>;
```

Add to the `outlet` block in `packages/shared/src/rbac/permissions.ts`, after `bardatUpload`:

```ts
    stockRead: { key: "outlet:stock:read", description: "Lihat stok FG per outlet" },
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd packages/shared && bun test src/outlet/stock src/rbac/permissions.test.ts`
Expected: PASS, all tests.

- [ ] **Step 5: Run the shared gate**

Run: `cd packages/shared && bun run gate`
Expected: exit 0 (conventions, `tsc --noEmit`, full shared tests).

- [ ] **Step 6: Commit (this SHA is the contract SHA)**

```bash
git add packages/shared/src/outlet/stock packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permissions.test.ts
git commit -m "feat(shared): add outlet stock contract and outlet:stock:read permission"
```

Report the commit SHA as `Contract SHA`. After this commit, no track writes to `packages/shared`.

---

## Phase 2 — Backend track (BE executor, after the contract SHA)

### Task 3: BE helpers, schema re-export and summary service `list`

**REQUIRED SKILL:** `backend-dev-flow`, `backend-schema-dto`, `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Create: `apps/api/src/modules/application/outlet/stock/stock.schema.ts`
- Create: `apps/api/src/modules/application/outlet/stock/stock.utils.ts`
- Create: `apps/api/src/modules/application/outlet/stock/stock.service.ts`
- Create: `apps/api/src/test/outlet/stock/stock.utils.test.ts`
- Create: `apps/api/src/test/outlet/stock/stock.service.test.ts`

**Interfaces:**
- Consumes: contract names from Task 2.
- Produces:
  - `resolvePeriodMonth(value?: string, now?: Date): Date` (UTC first day)
  - `formatPeriodMonth(d: Date): string` (`YYYY-MM`)
  - `likePattern(search: string): string`
  - `list(query: QueryOutletStockDTO): Promise<PaginatedResponse<ResponseOutletStockDTO, QueryOutletStockDTO>>`

- [ ] **Step 1: Write the failing helper test**

Create `apps/api/src/test/outlet/stock/stock.utils.test.ts`:

```ts
import { expect, test } from "bun:test";
import { formatPeriodMonth, likePattern, resolvePeriodMonth } from "../../../modules/application/outlet/stock/stock.utils.js";

test("resolvePeriodMonth returns the UTC first day of the given or current month", () => {
    expect(resolvePeriodMonth("2026-10").toISOString()).toBe("2026-10-01T00:00:00.000Z");
    expect(resolvePeriodMonth(undefined, new Date("2026-12-31T23:30:00.000Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(formatPeriodMonth(new Date("2026-03-01T00:00:00.000Z"))).toBe("2026-03");
});

test("likePattern escapes LIKE wildcards and the escape character", () => {
    expect(likePattern("50%")).toBe("%50\\%%");
    expect(likePattern("a_b")).toBe("%a\\_b%");
    expect(likePattern("c\\d")).toBe("%c\\\\d%");
});
```

- [ ] **Step 2: Write the failing service test for `list`**

Create `apps/api/src/test/outlet/stock/stock.service.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { NotFoundError } from "../../../lib/errors.js";
import { QueryOutletStockSchema, QueryOutletStockDetailSchema } from "@erp/shared/outlet/stock/stock.schema";
import * as stockService from "../../../modules/application/outlet/stock/stock.service.js";

const P = "OSTK-";
const month = (m: string) => new Date(`${m}-01T00:00:00.000Z`);
const ids = { a: "", b: "", d: "", big: "", trashed: "", wh: "", fg1: "", fg2: "", fg3: "", fg4: "" };

beforeAll(async () => {
    await cleanup();
    const cat = await prisma.finishGoodCategory.upsert({ where: { slug: "ostk-cat" }, update: {}, create: { slug: "ostk-cat", name: "OSTK Cat" } });
    const size = await prisma.finishGoodSize.upsert({ where: { size: 9050 }, update: {}, create: { size: 9050 } });
    const unit = await prisma.unit.upsert({ where: { slug: "ostk-ml" }, update: {}, create: { slug: "ostk-ml", name: "ml" } });
    const outlet = (code: string, extra: object = {}) => prisma.outlet.create({ data: { code: `${P}${code}`, slug: `ostk-${code.toLowerCase()}`, name: `OSTK ${code}`, ...extra } });
    ids.a = (await outlet("A")).id;
    ids.b = (await outlet("B", { type: "ONLINE" })).id;
    ids.d = (await outlet("D")).id;
    ids.big = (await outlet("BIG", { type: "POPUP" })).id;
    ids.trashed = (await outlet("T", { deleted_at: new Date() })).id;
    ids.wh = (await prisma.warehouse.create({ data: { slug: "ostk-wh", name: "OSTK WH", type: ["FINISH_GOODS"] } })).id;
    const fg = (code: string, extra: object = {}) => prisma.finishGood.create({ data: { code: `${P}${code}`, slug: `ostk-${code.toLowerCase()}`, name: `OSTK ${code}`, category_id: cat.id, size_id: size.id, unit_id: unit.id, ...extra } });
    ids.fg1 = (await fg("FG1")).id;
    ids.fg2 = (await fg("FG2")).id;
    ids.fg3 = (await fg("FG3", { deleted_at: new Date() })).id;
    ids.fg4 = (await fg("FG4")).id;
    await prisma.fGStock.createMany({ data: [
        { fg_id: ids.fg1, location_id: ids.a, period_month: month("2026-08"), qty: 10 },
        { fg_id: ids.fg1, location_id: ids.a, period_month: month("2026-10"), qty: 7 },
        { fg_id: ids.fg1, location_id: ids.a, period_month: month("2026-12"), qty: 99 },
        { fg_id: ids.fg2, location_id: ids.a, period_month: month("2026-09"), qty: 0 },
        { fg_id: ids.fg3, location_id: ids.a, period_month: month("2026-10"), qty: 50 },
        { fg_id: ids.fg4, location_id: ids.a, period_month: month("2026-10"), qty: -3 },
        { fg_id: ids.fg1, location_id: ids.wh, period_month: month("2026-10"), qty: 500 },
        { fg_id: ids.fg1, location_id: ids.d, period_month: month("2026-10"), qty: 20 },
        { fg_id: ids.fg2, location_id: ids.d, period_month: month("2026-10"), qty: 30 },
        { fg_id: ids.fg2, location_id: ids.trashed, period_month: month("2026-10"), qty: 5 },
        { fg_id: ids.fg1, location_id: ids.big, period_month: month("2026-10"), qty: 1_500_000_000 },
        { fg_id: ids.fg2, location_id: ids.big, period_month: month("2026-10"), qty: 1_500_000_000 },
    ] });
});

afterAll(cleanup);

async function cleanup() {
    const outlets = await prisma.outlet.findMany({ where: { code: { startsWith: P } }, select: { id: true } });
    const wh = await prisma.warehouse.findMany({ where: { slug: "ostk-wh" }, select: { id: true } });
    await prisma.fGStock.deleteMany({ where: { location_id: { in: [...outlets, ...wh].map((row) => row.id) } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.warehouse.deleteMany({ where: { slug: "ostk-wh" } });
}

const summary = (input: Record<string, unknown>) => stockService.list(QueryOutletStockSchema.parse({ search: P, ...input }));

describe("stockService.list", () => {
    test("as-of P aggregates per outlet and keeps outlets without stock at zero", async () => {
        const result = await summary({ period_month: "2026-10" });
        expect(result.total).toBe(4);
        const byCode = new Map(result.items.map((row) => [row.code, row]));
        expect(byCode.get(`${P}A`)).toMatchObject({ sku_count: 1, total_qty: 7, type: "RETAIL" });
        expect(byCode.get(`${P}A`)?.last_updated_at).toBeInstanceOf(Date);
        expect(byCode.get(`${P}B`)).toMatchObject({ sku_count: 0, total_qty: 0, last_updated_at: null });
        expect(byCode.get(`${P}D`)).toMatchObject({ sku_count: 2, total_qty: 50 });
        expect(byCode.has(`${P}T`)).toBe(false);
    });

    test("an earlier P reads the older row and ignores rows after P", async () => {
        const result = await summary({ period_month: "2026-09" });
        expect(result.items.find((row) => row.code === `${P}A`)).toMatchObject({ sku_count: 1, total_qty: 10 });
        expect(result.items.find((row) => row.code === `${P}D`)).toMatchObject({ sku_count: 0, total_qty: 0, last_updated_at: null });
    });

    test("warehouse stock and deleted FG never count for an outlet", async () => {
        const result = await summary({ period_month: "2026-10" });
        const a = result.items.find((row) => row.code === `${P}A`);
        expect(a?.total_qty).toBe(7);
    });

    test("sort by total_qty desc paginates in SQL", async () => {
        const page1 = await summary({ period_month: "2026-10", sortBy: "total_qty", sortOrder: "desc", take: "1", page: "1" });
        const page2 = await summary({ period_month: "2026-10", sortBy: "total_qty", sortOrder: "desc", take: "1", page: "2" });
        expect(page1.items.map((row) => row.code)).toEqual([`${P}BIG`]);
        expect(page2.items.map((row) => row.code)).toEqual([`${P}D`]);
        expect(page2.total).toBe(4);
    });

    test("total_qty above int4 does not overflow", async () => {
        const result = await summary({ period_month: "2026-10", type: "POPUP" });
        expect(result.items[0]).toMatchObject({ code: `${P}BIG`, sku_count: 2, total_qty: 3_000_000_000 });
    });

    test("type filter and literal wildcard search", async () => {
        const online = await summary({ period_month: "2026-10", type: "ONLINE" });
        expect(online.items.map((row) => row.code)).toEqual([`${P}B`]);
        const wildcard = await stockService.list(QueryOutletStockSchema.parse({ search: "OSTK%", period_month: "2026-10" }));
        expect(wildcard.total).toBe(0);
    });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd apps/api && NODE_ENV=test bun test --serial src/test/outlet/stock`
Expected: FAIL, `Cannot find module '.../outlet/stock/stock.utils.js'` and `.../stock.service.js`.

- [ ] **Step 4: Write the schema re-export and helpers**

Create `apps/api/src/modules/application/outlet/stock/stock.schema.ts`:

```ts
export * from "@erp/shared/outlet/stock/stock.schema";
```

Create `apps/api/src/modules/application/outlet/stock/stock.utils.ts`:

```ts
// Period values are already validated as YYYY-MM by the shared schema.
export function resolvePeriodMonth(value?: string, now: Date = new Date()): Date {
    if (value) {
        const [year, month] = value.split("-").map(Number);
        return new Date(Date.UTC(year!, month! - 1, 1));
    }
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function formatPeriodMonth(date: Date): string {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ILIKE pattern that matches the search text literally (backslash is the default escape).
export function likePattern(search: string): string {
    return `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
```

- [ ] **Step 5: Write `list` in the service**

Create `apps/api/src/modules/application/outlet/stock/stock.service.ts`:

```ts
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryOutletStockDTO, ResponseOutletStockDTO } from "./stock.schema.js";
import { likePattern, resolvePeriodMonth } from "./stock.utils.js";

// SUM over Int qty can exceed int4, so Postgres returns bigint (Prisma: BigInt).
type SummaryRow = Omit<ResponseOutletStockDTO, "total_qty"> & { total_qty: bigint };
type CountRow = { total: number };

// Numbers above 2^53 cannot round-trip through JSON numbers; fail loudly instead of corrupting.
function toSafeNumber(value: bigint): number {
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
        throw new Error("Total qty melebihi batas angka aman");
    }
    return Number(value);
}

const SUMMARY_SORT: Record<QueryOutletStockDTO["sortBy"], Prisma.Sql> = {
    code: Prisma.sql`o.code`,
    name: Prisma.sql`o.name`,
    sku_count: Prisma.sql`sku_count`,
    total_qty: Prisma.sql`total_qty`,
    last_updated_at: Prisma.sql`last_updated_at`,
};

const direction = (order: "asc" | "desc") => (order === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`);

function outletWhere(query: QueryOutletStockDTO): Prisma.Sql {
    const conditions: Prisma.Sql[] = [Prisma.sql`o.deleted_at IS NULL`];
    if (query.search) {
        const pattern = likePattern(query.search);
        conditions.push(Prisma.sql`(o.code ILIKE ${pattern} OR o.name ILIKE ${pattern})`);
    }
    if (query.type) conditions.push(Prisma.sql`o.type = ${query.type}::"OutletType"`);
    return Prisma.join(conditions, " AND ");
}

export const list = async (
    query: QueryOutletStockDTO,
): Promise<PaginatedResponse<ResponseOutletStockDTO, QueryOutletStockDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const period = resolvePeriodMonth(query.period_month);
    const where = outletWhere(query);
    const nulls = query.sortBy === "last_updated_at" ? Prisma.sql`NULLS LAST` : Prisma.empty;

    const [items, counts] = await Promise.all([
        prisma.$queryRaw<SummaryRow[]>`
            WITH latest AS (
                SELECT DISTINCT ON (s.fg_id, s.location_id) s.location_id, s.qty, s.updated_at
                FROM fg_stocks s
                JOIN finish_goods f ON f.id = s.fg_id AND f.deleted_at IS NULL
                WHERE s.period_month <= ${period}
                  AND s.location_id IN (SELECT id FROM outlets WHERE deleted_at IS NULL)
                ORDER BY s.fg_id, s.location_id, s.period_month DESC
            ), agg AS (
                SELECT location_id,
                       COUNT(*) FILTER (WHERE qty > 0)::int AS sku_count,
                       COALESCE(SUM(qty) FILTER (WHERE qty > 0), 0)::bigint AS total_qty,
                       MAX(updated_at) AS last_updated_at
                FROM latest
                GROUP BY location_id
            )
            SELECT o.slug, o.code, o.name, o.type::text AS type,
                   COALESCE(a.sku_count, 0)::int AS sku_count,
                   COALESCE(a.total_qty, 0)::bigint AS total_qty,
                   a.last_updated_at
            FROM outlets o
            LEFT JOIN agg a ON a.location_id = o.id
            WHERE ${where}
            ORDER BY ${SUMMARY_SORT[query.sortBy]} ${direction(query.sortOrder)} ${nulls}, o.code ASC
            LIMIT ${take} OFFSET ${skip}
        `,
        prisma.$queryRaw<CountRow[]>`SELECT COUNT(*)::int AS total FROM outlets o WHERE ${where}`,
    ]);

    return {
        items: items.map((row) => ({ ...row, total_qty: toSafeNumber(row.total_qty) })),
        total: counts[0]?.total ?? 0,
        page: query.page,
        take,
        query,
    };
};
```

`GetPagination(page, take)` returns `{ take, skip }` (`apps/api/src/lib/utils/pagination.ts`).

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd apps/api && NODE_ENV=test bun test --serial src/test/outlet/stock`
Expected: PASS for `stock.utils.test.ts` and the `stockService.list` describe block. If `o.type::text` returns a value that fails the DTO type at compile time, keep `type` typed as `ResponseOutletStockDTO["type"]` through `SummaryRow`; do not cast with `as any`.

- [ ] **Step 7: Typecheck and commit**

Run: `cd apps/api && bun run typecheck`
Expected: exit 0.

```bash
git add apps/api/src/modules/application/outlet/stock apps/api/src/test/outlet/stock
git commit -m "feat(api): add outlet stock summary service"
```

### Task 4: Detail service `detail`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/outlet/stock/stock.service.ts`
- Modify: `apps/api/src/test/outlet/stock/stock.service.test.ts`

**Interfaces:**
- Consumes: `resolvePeriodMonth`, `formatPeriodMonth`, `likePattern` (Task 3); contract names (Task 2).
- Produces: `detail(slug: string, query: QueryOutletStockDetailDTO): Promise<ResponseOutletStockDetailDTO>`; throws `NotFoundError("Outlet tidak ditemukan")`.

- [ ] **Step 1: Write the failing tests**

Append to `apps/api/src/test/outlet/stock/stock.service.test.ts`:

```ts
const detailOf = (slug: string, input: Record<string, unknown> = {}) =>
    stockService.detail(slug, QueryOutletStockDetailSchema.parse({ period_month: "2026-10", ...input }));

describe("stockService.detail", () => {
    test("default hides qty <= 0 and returns FG metadata", async () => {
        const result = await detailOf("ostk-a");
        expect(result.outlet).toEqual({ slug: "ostk-a", code: `${P}A`, name: "OSTK A", type: "RETAIL" });
        expect(result.period_month).toBe("2026-10");
        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({ fg_code: `${P}FG1`, qty: 7, category_name: "OSTK Cat", size: 9050, unit_name: "ml" });
        expect(result.summary).toMatchObject({ sku_count: 1, total_qty: 7 });
        expect(result.total).toBe(1);
    });

    test("include_zero shows zero and negative rows but not deleted FG", async () => {
        const result = await detailOf("ostk-a", { include_zero: "true", sortBy: "qty", sortOrder: "asc" });
        expect(result.items.map((row) => [row.fg_code, row.qty])).toEqual([[`${P}FG4`, -3], [`${P}FG2`, 0], [`${P}FG1`, 7]]);
        expect(result.total).toBe(3);
    });

    test("summary ignores search while items and total follow it", async () => {
        const result = await detailOf("ostk-d", { search: "FG2" });
        expect(result.items.map((row) => row.fg_code)).toEqual([`${P}FG2`]);
        expect(result.total).toBe(1);
        expect(result.summary).toMatchObject({ sku_count: 2, total_qty: 50 });
    });

    test("rows after P are not read and warehouse stock does not leak", async () => {
        const result = await detailOf("ostk-a", { period_month: "2026-11" });
        expect(result.items.find((row) => row.fg_code === `${P}FG1`)?.qty).toBe(7);
        const d = await detailOf("ostk-d", { search: "FG1" });
        expect(d.items[0]?.qty).toBe(20);
    });

    test("detail summary total above int4 does not overflow", async () => {
        const result = await detailOf("ostk-big");
        expect(result.summary).toMatchObject({ sku_count: 2, total_qty: 3_000_000_000 });
    });

    test("outlet without stock returns empty items and zero summary", async () => {
        const result = await detailOf("ostk-b");
        expect(result.items).toEqual([]);
        expect(result.summary).toEqual({ sku_count: 0, total_qty: 0, last_updated_at: null });
    });

    test("trashed or unknown outlet throws NotFoundError", async () => {
        expect(detailOf("ostk-t")).rejects.toBeInstanceOf(NotFoundError);
        expect(detailOf("ostk-none")).rejects.toBeInstanceOf(NotFoundError);
    });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd apps/api && NODE_ENV=test bun test --serial src/test/outlet/stock/stock.service.test.ts`
Expected: FAIL, `stockService.detail is not a function`.

- [ ] **Step 3: Write `detail`**

Add to `stock.service.ts` (extend the existing imports with `NotFoundError` from `../../../../lib/errors.js`, `formatPeriodMonth`, `QueryOutletStockDetailDTO`, `ResponseOutletStockDetailDTO`):

```ts
type DetailItemRow = ResponseOutletStockDetailDTO["items"][number];
type DetailSummaryRow = Omit<ResponseOutletStockDetailDTO["summary"], "total_qty"> & { total_qty: bigint };

const DETAIL_SORT: Record<QueryOutletStockDetailDTO["sortBy"], Prisma.Sql> = {
    code: Prisma.sql`f.code`,
    name: Prisma.sql`f.name`,
    qty: Prisma.sql`l.qty`,
    updated_at: Prisma.sql`l.updated_at`,
};

export const detail = async (
    slug: string,
    query: QueryOutletStockDetailDTO,
): Promise<ResponseOutletStockDetailDTO> => {
    const outlet = await prisma.outlet.findFirst({
        where: { slug, deleted_at: null },
        select: { id: true, slug: true, code: true, name: true, type: true },
    });
    if (!outlet) throw new NotFoundError("Outlet tidak ditemukan");

    const { skip, take } = GetPagination(query.page, query.take);
    const period = resolvePeriodMonth(query.period_month);
    const latest = Prisma.sql`
        latest AS (
            SELECT DISTINCT ON (s.fg_id) s.fg_id, s.qty, s.updated_at
            FROM fg_stocks s
            JOIN finish_goods f ON f.id = s.fg_id AND f.deleted_at IS NULL
            WHERE s.location_id = ${outlet.id} AND s.period_month <= ${period}
            ORDER BY s.fg_id, s.period_month DESC
        )`;
    const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (!query.include_zero) conditions.push(Prisma.sql`l.qty > 0`);
    if (query.search) {
        const pattern = likePattern(query.search);
        conditions.push(Prisma.sql`(f.code ILIKE ${pattern} OR f.name ILIKE ${pattern})`);
    }
    const where = Prisma.join(conditions, " AND ");

    const [summaryRows, items, counts] = await Promise.all([
        prisma.$queryRaw<DetailSummaryRow[]>`
            WITH ${latest}
            SELECT COUNT(*) FILTER (WHERE qty > 0)::int AS sku_count,
                   COALESCE(SUM(qty) FILTER (WHERE qty > 0), 0)::bigint AS total_qty,
                   MAX(updated_at) AS last_updated_at
            FROM latest
        `,
        prisma.$queryRaw<DetailItemRow[]>`
            WITH ${latest}
            SELECT f.slug AS fg_slug, f.code AS fg_code, f.name AS fg_name,
                   c.name AS category_name, z.size AS size, u.name AS unit_name,
                   l.qty, l.updated_at
            FROM latest l
            JOIN finish_goods f ON f.id = l.fg_id
            LEFT JOIN finish_good_categories c ON c.id = f.category_id
            LEFT JOIN finish_good_sizes z ON z.id = f.size_id
            LEFT JOIN units u ON u.id = f.unit_id
            WHERE ${where}
            ORDER BY ${DETAIL_SORT[query.sortBy]} ${direction(query.sortOrder)}, f.code ASC
            LIMIT ${take} OFFSET ${skip}
        `,
        prisma.$queryRaw<CountRow[]>`
            WITH ${latest}
            SELECT COUNT(*)::int AS total
            FROM latest l
            JOIN finish_goods f ON f.id = l.fg_id
            WHERE ${where}
        `,
    ]);

    return {
        outlet: { slug: outlet.slug, code: outlet.code, name: outlet.name, type: outlet.type },
        period_month: formatPeriodMonth(period),
        summary: summaryRows[0]
            ? { ...summaryRows[0], total_qty: toSafeNumber(summaryRows[0].total_qty) }
            : { sku_count: 0, total_qty: 0, last_updated_at: null },
        items,
        total: counts[0]?.total ?? 0,
        page: query.page,
        take,
    };
};
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd apps/api && NODE_ENV=test bun test --serial src/test/outlet/stock`
Expected: PASS, all tests in the folder.

- [ ] **Step 5: Typecheck and commit**

Run: `cd apps/api && bun run typecheck`
Expected: exit 0.

```bash
git add apps/api/src/modules/application/outlet/stock/stock.service.ts apps/api/src/test/outlet/stock/stock.service.test.ts
git commit -m "feat(api): add outlet stock detail service"
```

### Task 5: Controller, routes, mount and route tests

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Files:**
- Create: `apps/api/src/modules/application/outlet/stock/stock.controller.ts`
- Create: `apps/api/src/modules/application/outlet/stock/stock.route.ts`
- Modify: `apps/api/src/modules/application/outlet/outlet.route.ts:9-35`
- Create: `apps/api/src/test/outlet/stock/stock.routes.test.ts`

**Interfaces:**
- Consumes: `list`, `detail` (Tasks 3–4).
- Produces: `GET /api/app/outlet/stock`, `GET /api/app/outlet/stock/:slug`; default export `createStockRoute()`.

- [ ] **Step 1: Write the failing route test**

Create `apps/api/src/test/outlet/stock/stock.routes.test.ts`:

```ts
import { afterAll, beforeAll, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ResponseOutletStockSchema, ResponseOutletStockDetailSchema } from "@erp/shared/outlet/stock/stock.schema";

const P = "OSTKR-";
const base = "/api/app/outlet/stock";
let stock = "";
let outletOnly = "";

const token = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email: "staff@test.local", perms, is_system: false });
const get = (path: string, auth?: string) =>
    app.request(`${base}${path}`, { headers: auth ? { Authorization: `Bearer ${auth}` } : {} });

beforeAll(async () => {
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.outlet.create({ data: { code: `${P}A`, slug: "ostkr-a", name: "OSTKR A" } });
    stock = await token(["outlet:stock:read"]);
    outletOnly = await token(["outlet:read"]);
});

afterAll(async () => {
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
});

test("both endpoints: 401 anonymous, 403 without outlet:stock:read", async () => {
    for (const path of ["", "/ostkr-a"]) {
        expect((await get(path)).status).toBe(401);
        expect((await get(path, outletOnly)).status).toBe(403);
    }
});

test("summary returns 200 with a contract-valid paginated body", async () => {
    const res = await get(`?search=${P}`, stock);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.total).toBe(1);
    expect(ResponseOutletStockSchema.array().safeParse(body.data.items).success).toBe(true);
});

test("detail returns 200 with a contract-valid body", async () => {
    const res = await get("/ostkr-a?include_zero=true", stock);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(ResponseOutletStockDetailSchema.safeParse(body.data).success).toBe(true);
});

test("invalid query returns 422 and unknown slug returns 404", async () => {
    expect((await get("?period_month=2026-13", stock)).status).toBe(422);
    expect((await get("?take=101", stock)).status).toBe(422);
    expect((await get("/ostkr-a?include_zero=yes", stock)).status).toBe(422);
    expect((await get("/ostkr-missing", stock)).status).toBe(404);
});

test("GET /outlet/:slug still resolves after the /stock mount", async () => {
    const res = await app.request("/api/app/outlet/ostkr-a", { headers: { Authorization: `Bearer ${await token(["outlet:read"])}` } });
    expect(res.status).toBe(200);
});
```

`sendSuccess` returns `{ status: "success", data }` (`apps/api/src/lib/api.response.ts:3-5`).

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd apps/api && NODE_ENV=test bun test --serial src/test/outlet/stock/stock.routes.test.ts`
Expected: FAIL; the summary call returns 404 or the `/:slug` handler answers, because `/stock` is not mounted.

- [ ] **Step 3: Write the controller**

Create `apps/api/src/modules/application/outlet/stock/stock.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { ParamOutletStockDTO, QueryOutletStockDTO, QueryOutletStockDetailDTO } from "./stock.schema.js";
import * as stockService from "./stock.service.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryOutletStockDTO>(c, "query");
    return sendSuccess(c, await stockService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamOutletStockDTO>(c, "param");
    const query = getValidated<QueryOutletStockDetailDTO>(c, "query");
    return sendSuccess(c, await stockService.detail(slug, query), 200);
};
```

- [ ] **Step 4: Write the route and mount it**

Create `apps/api/src/modules/application/outlet/stock/stock.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamOutletStockSchema, QueryOutletStockDetailSchema, QueryOutletStockSchema } from "./stock.schema.js";
import { detailHandler, listHandler } from "./stock.controller.js";

const createStockRoute = () => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    route.get("/",
        requirePerm("outlet:stock:read"),
        validate("query", QueryOutletStockSchema),
        listHandler,
    );
    route.get("/:slug",
        requirePerm("outlet:stock:read"),
        validate("param", ParamOutletStockSchema),
        validate("query", QueryOutletStockDetailSchema),
        detailHandler,
    );
    return route;
};
export default createStockRoute;
```

In `apps/api/src/modules/application/outlet/outlet.route.ts`, add the import next to the other sub-route imports:

```ts
import createStockRoute from "./stock/stock.route.js";
```

and add this line directly after `outletRoute.route("/bardat", createViewRoute("BARDAT"));`:

```ts
outletRoute.route("/stock", createStockRoute());
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd apps/api && NODE_ENV=test bun test --serial src/test/outlet`
Expected: PASS, including the existing outlet tests (regression for the mount order).

- [ ] **Step 6: Run conventions and typecheck, then commit**

Run: `cd apps/api && bun run gate`
Expected: exit 0 (conventions, arch, typecheck).

```bash
git add apps/api/src/modules/application/outlet/stock apps/api/src/modules/application/outlet/outlet.route.ts apps/api/src/test/outlet/stock/stock.routes.test.ts
git commit -m "feat(api): expose outlet stock summary and detail endpoints"
```

### Task 6: Module docs and Postman

**REQUIRED SKILL:** `module-documentation`

**Files:**
- Create: `apps/api/docs/application/outlet/stock/README.md`
- Create: `apps/api/docs/application/outlet/stock/frontend-integration.md`
- Modify: `apps/api/docs/application/outlet/README.md`
- Modify: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`

**Interfaces:**
- Consumes: final endpoints and contract (Tasks 2–5).
- Produces: documentation only.

- [ ] **Step 1: Write `README.md`**

Use the structure of `apps/api/docs/application/outlet/safety-stock/README.md`: `## 0. Meta`, `## 1. Endpoints`, `## 2. Query`, `## 3. Response`, `## 4. Errors`, `## 5. Data rules`. Copy every rule from the Global Constraints of this plan: as-of rule, counts, 422, 404, permission, no mutation. Name the spec and this plan in Meta. Follow `docs/conventions/writing-standard.md`.

- [ ] **Step 2: Write `frontend-integration.md`**

Use the structure of `apps/api/docs/application/outlet/view/frontend-integration.md`. State: import path `@erp/shared/outlet/stock/stock.schema`, service paths, query keys, the permission × trash matrix from spec §6.3.

- [ ] **Step 3: Link the sub-module**

Add a line for `stock/` in `apps/api/docs/application/outlet/README.md`, in the same list or table that names `view/` and `safety-stock/`.

- [ ] **Step 4: Add the Postman requests**

In the collection, inside folder `Outlet`, add folder `Stock` with two requests that copy the auth header and `{{baseUrl}}` variables from the `View (Sales/BARDAT JSON)` requests:
- `GET {{baseUrl}}/api/app/outlet/stock?period_month=2026-10&page=1&take=25`
- `GET {{baseUrl}}/api/app/outlet/stock/:slug?period_month=2026-10&include_zero=false`

Run: `cd apps/api && bun run postman:validate`
Expected: `✓ JSON valid`. Do not run the push mode.

- [ ] **Step 5: Commit**

```bash
git add apps/api/docs/application/outlet apps/api/docs/postman/erp-flamboyan.postman_collection.json
git commit -m "docs(api): document outlet stock endpoints"
```

### Task 7: BE security review (checkpoint)

**REQUIRED SKILL:** `backend-security-review`, `rbac-permissions`

**Files:**
- Create: `docs/superpowers/reviews/2026-10-15-outlet-inventory-view-be-security-evidence.md`

- [ ] **Step 1: Run the skill over the BE diff**

Run: `git diff <contract SHA>..HEAD -- apps/api` and apply the `backend-security-review` checklist. Check at minimum: permission on both routes, no `$queryRawUnsafe`, sort identifiers from constants only, LIKE escape, 404 does not leak trashed outlet data, no PII in responses.

- [ ] **Step 2: Write the evidence file and commit**

List every finding with severity, path:line, and a proposed fix. If there are no findings, write "No findings" and the checklist items with evidence.

```bash
git add docs/superpowers/reviews/2026-10-15-outlet-inventory-view-be-security-evidence.md
git commit -m "docs(review): outlet stock backend security evidence"
```

End the launch with `Outcome: checkpoint`. Do not fix findings in this launch.

### Task 8: BE final testing gate and code review

**REQUIRED SKILL:** `backend-testing`, `backend-code-review`

**Files:**
- Modify: only files named by accepted findings from Task 7.

- [ ] **Step 1: Apply the accepted security fixes, if any**

Follow TDD for each behavioral fix: add the failing test first in `apps/api/src/test/outlet/stock/`, then the fix.

- [ ] **Step 2: Run the targeted suite and the package gate**

Run: `cd apps/api && NODE_ENV=test bun test --serial src/test/outlet && bun run gate`
Expected: exit 0 for both.

- [ ] **Step 3: Run `backend-code-review` on `git diff <contract SHA>..HEAD -- apps/api`**

Fix findings with severity high or medium. Record the review result in the final report.

- [ ] **Step 4: Commit**

```bash
git add apps/api
git commit -m "fix(api): address outlet stock backend review"
```

Skip the commit when there is no change. End the launch with `Outcome: succeeded`.

---

## Phase 2 — Frontend track (FE executor, after the contract SHA, in parallel with BE)

### Task 9: FE service, queries, access helper and hooks

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/outlet/stock/stock.service.ts`
- Create: `apps/web/src/features/outlet/stock/stock.queries.ts`
- Create: `apps/web/src/features/outlet/stock/stock-access.ts`
- Create: `apps/web/src/features/outlet/stock/use.stock.ts`
- Create: `apps/web/src/test/outlet/stock/stock.service.test.ts`
- Create: `apps/web/src/test/outlet/stock/stock.queries.test.ts`
- Create: `apps/web/src/test/outlet/stock/stock-access.test.ts`
- Create: `apps/web/src/test/outlet/stock/use.stock.test.tsx`

**Interfaces:**
- Consumes: contract names from Task 2; `apiFetch`, `ApiClientError` from `@/lib/api`; `usePermissions` from `@/features/auth/use.permissions`; `currentUserAtom` from `@/features/auth/auth.store`.
- Produces:
  - `list(query: QueryOutletStockDTO): Promise<OutletStockListResult>` where `OutletStockListResult = { items: ResponseOutletStockDTO[]; total: number; page: number; take: number }`
  - `detail(slug: string, query: QueryOutletStockDetailDTO): Promise<ResponseOutletStockDetailDTO>`
  - `OUTLET_STOCK_QUERY_ROOT = ["outlet-stock"] as const`
  - `outletStockQueries.list(accountScope: string, query)`, `outletStockQueries.detail(accountScope: string, slug: string, query)`
  - `shouldFetchOutletStock(input: { canInfo: boolean; canStock: boolean; deletedAt: Date | null | undefined }): boolean`
  - `useOutletStockList(query)`, `useOutletStockDetail(slug, query, enabled)`, `useOutletStockSummaryTableState(query, navigate)`, `useOutletStockDetailTableState(query, navigate)`

- [ ] **Step 1: Write the failing tests**

Create `apps/web/src/test/outlet/stock/stock.service.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as stockService from "@/features/outlet/stock/stock.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

describe("outlet stock service", () => {
    it("GETs /outlet/stock with every query field", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 25 } as never);
        await stockService.list({ search: "kuta", type: "RETAIL", period_month: "2026-10", page: 2, take: 25, sortBy: "total_qty", sortOrder: "desc" });
        expect(apiFetchMock).toHaveBeenCalledWith("/outlet/stock", {
            searchParams: { search: "kuta", type: "RETAIL", period_month: "2026-10", page: 2, take: 25, sortBy: "total_qty", sortOrder: "desc" },
        });
    });

    it("GETs /outlet/stock/:slug with an encoded slug and include_zero", async () => {
        apiFetchMock.mockResolvedValueOnce({
            outlet: { slug: "toko a", code: "A", name: "A", type: "RETAIL" }, period_month: "2026-10",
            summary: { sku_count: 0, total_qty: 0, last_updated_at: null }, items: [], total: 0, page: 1, take: 25,
        } as never);
        await stockService.detail("toko a", { include_zero: true, page: 1, take: 25, sortBy: "code", sortOrder: "asc" });
        expect(apiFetchMock).toHaveBeenCalledWith("/outlet/stock/toko%20a", {
            searchParams: { search: undefined, period_month: undefined, include_zero: true, page: 1, take: 25, sortBy: "code", sortOrder: "asc" },
        });
    });

    it("parses dates and rejects an invalid body with 502", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [{ slug: "a", code: "A", name: "A", type: "RETAIL", sku_count: 1, total_qty: 2, last_updated_at: "2026-10-12T03:00:00.000Z" }], total: 1, page: 1, take: 25 } as never);
        const ok = await stockService.list({ page: 1, take: 25, sortBy: "code", sortOrder: "asc" });
        expect(ok.items[0]?.last_updated_at).toBeInstanceOf(Date);
        apiFetchMock.mockResolvedValueOnce({ items: [{ slug: "a" }], total: 1, page: 1, take: 25 } as never);
        await expect(stockService.list({ page: 1, take: 25, sortBy: "code", sortOrder: "asc" })).rejects.toMatchObject({ status: 502 });
        apiFetchMock.mockResolvedValueOnce({ outlet: null } as never);
        await expect(stockService.detail("x", { include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" })).rejects.toMatchObject({ status: 502 });
    });

    it("propagates ApiClientError", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(404, "Outlet tidak ditemukan"));
        await expect(stockService.detail("x", { include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" })).rejects.toBeInstanceOf(ApiClientError);
    });
});
```

Create `apps/web/src/test/outlet/stock/stock.queries.test.ts`:

```ts
import { expect, it, vi } from "vitest";
vi.mock("@/features/outlet/stock/stock.service", () => ({ list: vi.fn(), detail: vi.fn() }));
import { outletStockQueries } from "@/features/outlet/stock/stock.queries";

it("query keys isolate account, slug and every filter", () => {
    const q = { include_zero: false, page: 1, take: 25, sortBy: "code" as const, sortOrder: "asc" as const };
    const a = outletStockQueries.detail("acc-a", "toko-a", q);
    expect(a.queryKey).not.toEqual(outletStockQueries.detail("acc-b", "toko-a", q).queryKey);
    expect(a.queryKey).not.toEqual(outletStockQueries.detail("acc-a", "toko-b", q).queryKey);
    expect(a.queryKey).not.toEqual(outletStockQueries.detail("acc-a", "toko-a", { ...q, period_month: "2026-09" }).queryKey);
    const s = { page: 1, take: 25, sortBy: "code" as const, sortOrder: "asc" as const };
    expect(outletStockQueries.list("acc-a", s).queryKey).not.toEqual(outletStockQueries.list("acc-a", { ...s, period_month: "2026-09" }).queryKey);
    expect(outletStockQueries.list("acc-a", s).queryKey[0]).toBe("outlet-stock");
});
```

Create `apps/web/src/test/outlet/stock/stock-access.test.ts`:

```ts
import { expect, it } from "vitest";
import { shouldFetchOutletStock } from "@/features/outlet/stock/stock-access";

it("follows the permission × trash matrix of spec §6.3", () => {
    const deleted = new Date("2026-10-01T00:00:00.000Z");
    expect(shouldFetchOutletStock({ canInfo: false, canStock: false, deletedAt: undefined })).toBe(false);
    expect(shouldFetchOutletStock({ canInfo: true, canStock: false, deletedAt: null })).toBe(false);
    expect(shouldFetchOutletStock({ canInfo: false, canStock: true, deletedAt: undefined })).toBe(true);
    expect(shouldFetchOutletStock({ canInfo: true, canStock: true, deletedAt: undefined })).toBe(false);
    expect(shouldFetchOutletStock({ canInfo: true, canStock: true, deletedAt: null })).toBe(true);
    expect(shouldFetchOutletStock({ canInfo: true, canStock: true, deletedAt: deleted })).toBe(false);
});
```

Create `apps/web/src/test/outlet/stock/use.stock.test.tsx`:

```tsx
/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
vi.mock("@/features/outlet/stock/stock.service", () => ({ list: vi.fn(), detail: vi.fn() }));
import * as service from "@/features/outlet/stock/stock.service";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useOutletStockDetail, useOutletStockList } from "@/features/outlet/stock/use.stock";

const clients: QueryClient[] = [];
const user = (id: string, permissions: string[]) => ({ id, email: "reader@test.local", role: "staff", status: "ACTIVE" as const, permissions, is_system: false, profile: { first_name: "Reader", last_name: null, photo: null } });
function setup() {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(client);
    const Wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    return { store, Wrapper };
}
afterEach(() => { cleanup(); clients.splice(0).forEach((c) => c.clear()); vi.resetAllMocks(); });

const listQuery = { page: 1, take: 25, sortBy: "code" as const, sortOrder: "asc" as const };
const detailQuery = { include_zero: false, ...listQuery };

it("list does not fetch without outlet:stock:read", async () => {
    const { store, Wrapper } = setup();
    store.set(currentUserAtom, user("u1", ["outlet:read"]));
    const hook = renderHook(() => useOutletStockList(listQuery), { wrapper: Wrapper });
    await act(async () => { await hook.result.current.refetch(); });
    expect(service.list).not.toHaveBeenCalled();
});

it("list fetches with outlet:stock:read", async () => {
    const { store, Wrapper } = setup();
    vi.mocked(service.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
    store.set(currentUserAtom, user("u1", ["outlet:stock:read"]));
    renderHook(() => useOutletStockList(listQuery), { wrapper: Wrapper });
    await waitFor(() => expect(service.list).toHaveBeenCalledTimes(1));
});

it("detail respects the enabled flag even with permission", async () => {
    const { store, Wrapper } = setup();
    store.set(currentUserAtom, user("u1", ["outlet:stock:read"]));
    const hook = renderHook(() => useOutletStockDetail("toko-a", detailQuery, false), { wrapper: Wrapper });
    await act(async () => { await hook.result.current.refetch(); });
    expect(service.detail).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd apps/web && bunx vitest run src/test/outlet/stock`
Expected: FAIL, modules under `@/features/outlet/stock/` not found.

- [ ] **Step 3: Write the service**

Create `apps/web/src/features/outlet/stock/stock.service.ts`. `apiFetch` returns raw JSON (`apps/web/src/lib/api.ts:161`), so parse with the shared schemas to get `Date` values, as `features/outlet/view/view.service.ts` does:

```ts
import { z } from "zod";
import { apiFetch, ApiClientError } from "@/lib/api";
import {
    ResponseOutletStockDetailSchema,
    ResponseOutletStockSchema,
    type QueryOutletStockDTO,
    type QueryOutletStockDetailDTO,
    type ResponseOutletStockDTO,
    type ResponseOutletStockDetailDTO,
} from "@erp/shared/outlet/stock/stock.schema";

const BASE = "/outlet/stock";
const INVALID = "Respons stok outlet tidak valid. Coba lagi.";

export type OutletStockListResult = {
    items: ResponseOutletStockDTO[];
    total: number;
    page: number;
    take: number;
};

// FE-only list wrapper; the paginated envelope is not a shared wire schema.
const ListResultSchema = z.object({
    items: z.array(ResponseOutletStockSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
});

export const list = async (query: QueryOutletStockDTO): Promise<OutletStockListResult> => {
    const value = await apiFetch<unknown>(BASE, {
        searchParams: {
            search: query.search,
            type: query.type,
            period_month: query.period_month,
            page: query.page,
            take: query.take,
            sortBy: query.sortBy,
            sortOrder: query.sortOrder,
        },
    });
    const parsed = ListResultSchema.safeParse(value);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const detail = async (slug: string, query: QueryOutletStockDetailDTO): Promise<ResponseOutletStockDetailDTO> => {
    const value = await apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}`, {
        searchParams: {
            search: query.search,
            period_month: query.period_month,
            include_zero: query.include_zero,
            page: query.page,
            take: query.take,
            sortBy: query.sortBy,
            sortOrder: query.sortOrder,
        },
    });
    const parsed = ResponseOutletStockDetailSchema.safeParse(value);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};
```

`ListResultSchema` is a list wrapper, which `frontend-sop-design-rules.md` allows ("FE-only query wrappers or list wrapper types"). The row schema stays the shared one. Check the `ApiClientError` constructor signature in `apps/web/src/lib/api.ts`; `view.service.ts` calls it as `new ApiClientError(502, message)`.

- [ ] **Step 4: Write queries, access helper and hooks**

Create `apps/web/src/features/outlet/stock/stock.queries.ts`:

```ts
import { queryOptions } from "@tanstack/react-query";
import type { QueryOutletStockDTO, QueryOutletStockDetailDTO } from "@erp/shared/outlet/stock/stock.schema";
import * as stockService from "./stock.service";

export const OUTLET_STOCK_QUERY_ROOT = ["outlet-stock"] as const;

export const outletStockQueries = {
    list: (accountScope: string, query: QueryOutletStockDTO) =>
        queryOptions({
            queryKey: [...OUTLET_STOCK_QUERY_ROOT, accountScope, "list", query],
            queryFn: () => stockService.list(query),
        }),
    detail: (accountScope: string, slug: string, query: QueryOutletStockDetailDTO) =>
        queryOptions({
            queryKey: [...OUTLET_STOCK_QUERY_ROOT, accountScope, "detail", slug, query],
            queryFn: () => stockService.detail(slug, query),
            retry: false,
        }),
};
```

Create `apps/web/src/features/outlet/stock/stock-access.ts`:

```ts
export type OutletStockAccessInput = {
    canInfo: boolean;
    canStock: boolean;
    /** `undefined` while the outlet info is not loaded. */
    deletedAt: Date | null | undefined;
};

// Spec §6.3: a stock-only user lets the API decide (404 for a trashed outlet).
// A user with both permissions waits for the info and skips stock for a trashed outlet.
export function shouldFetchOutletStock({ canInfo, canStock, deletedAt }: OutletStockAccessInput): boolean {
    if (!canStock) return false;
    if (!canInfo) return true;
    return deletedAt === null;
}
```

Create `apps/web/src/features/outlet/stock/use.stock.ts`:

```ts
import { useCallback } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { QueryOutletStockDTO, QueryOutletStockDetailDTO } from "@erp/shared/outlet/stock/stock.schema";
import { outletStockQueries } from "./stock.queries";

function useStockReader() {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    return { scope: user?.id ?? "", allowed: !!user && permissions.has(PERMISSIONS.outlet.stockRead) };
}

export function useOutletStockList(query: QueryOutletStockDTO) {
    const { scope, allowed } = useStockReader();
    const options = outletStockQueries.list(scope, query);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}

export function useOutletStockDetail(slug: string, query: QueryOutletStockDetailDTO, enabled: boolean) {
    const { scope, allowed } = useStockReader();
    const options = outletStockQueries.detail(scope, slug, query);
    return useQuery({ ...options, queryFn: allowed && enabled ? options.queryFn : skipToken });
}

// A filter change resets the page to 1. Search is debounced into the URL.
export function useOutletStockSummaryTableState(query: QueryOutletStockDTO, navigate: (next: QueryOutletStockDTO, replace?: boolean) => void) {
    const patch = useCallback((next: Partial<QueryOutletStockDTO>) => navigate({ ...query, page: 1, ...next }), [query, navigate]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    return { patch, search: input.value, setSearch: input.setValue };
}

export function useOutletStockDetailTableState(query: QueryOutletStockDetailDTO, navigate: (next: QueryOutletStockDetailDTO, replace?: boolean) => void) {
    const patch = useCallback((next: Partial<QueryOutletStockDetailDTO>) => navigate({ ...query, page: 1, ...next }), [query, navigate]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    return { patch, search: input.value, setSearch: input.setValue };
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd apps/web && bunx vitest run src/test/outlet/stock`
Expected: PASS, all four files.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/outlet/stock apps/web/src/test/outlet/stock
git commit -m "feat(web): add outlet stock service, queries and hooks"
```

### Task 10: Sidebar permission and menu item

**REQUIRED SKILL:** `rbac-permissions`, `frontend-testing`, `frontend-type-safety`

**Files:**
- Modify: `apps/web/src/components/layout/sidebar.config.ts:83-100`
- Modify: `apps/web/src/test/layout/sidebar.permissions.test.ts`

**Interfaces:**
- Consumes: `PERMISSIONS.outlet.stockRead`.
- Produces: sidebar item `{ title: "Stok Outlet", url: "/outlet/stock" }`.

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/layout/sidebar.permissions.test.ts` (it already defines `canFrom`, `titlesOf`, `itemsOf`, `SIDEBAR_GROUPS`, `filterSidebarGroups`):

```ts
describe("outlet stock menu", () => {
    it("shows the Toko / Outlet group and Stok Outlet for a stock-only user", () => {
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.stockRead])));
        expect(titles.has("Toko / Outlet")).toBe(true);
        expect(titles.has("Stok Outlet")).toBe(true);
        expect(titles.has("Daftar Outlet")).toBe(false);
    });

    it("hides Stok Outlet without outlet:stock:read", () => {
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.read])));
        expect(titles.has("Stok Outlet")).toBe(false);
    });

    it("links Stok Outlet to /outlet/stock", () => {
        const [item] = itemsOf(SIDEBAR_GROUPS, "Stok Outlet");
        expect(item?.url).toBe("/outlet/stock");
    });
});
```

`filterSidebarGroups(groups, can, fgForecastActive = false)` (`sidebar.config.ts:735`).

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/layout/sidebar.permissions.test.ts`
Expected: FAIL, "Stok Outlet" not found.

- [ ] **Step 3: Edit the sidebar config**

In `apps/web/src/components/layout/sidebar.config.ts`, add `PERMISSIONS.outlet.stockRead,` to the `perm` array of the "Toko / Outlet" group. Insert this item directly after the "Daftar Outlet" item:

```ts
          {
            title: "Stok Outlet",
            url: "/outlet/stock",
            icon: Boxes,
            perm: PERMISSIONS.outlet.stockRead,
          },
```

`Boxes` is already imported in this file (line 4). Reuse it.

- [ ] **Step 4: Run the sidebar tests to verify they pass**

Run: `cd apps/web && bunx vitest run src/test/layout`
Expected: PASS, including `sidebar.active-path.test.ts`. If the GATED list test asserts an exact permission array for "Toko / Outlet", update that expectation to include `outlet:stock:read`.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/layout/sidebar.config.ts apps/web/src/test/layout/sidebar.permissions.test.ts
git commit -m "feat(web): add Stok Outlet menu gated by outlet:stock:read"
```

### Task 11: `/outlet/stock` summary page

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/features/outlet/stock/format.ts`
- Create: `apps/web/src/features/outlet/stock/components/summary-columns.tsx`
- Create: `apps/web/src/features/outlet/stock/components/summary-table.tsx`
- Create: `apps/web/src/app/(application)/outlet/stock/index.tsx`

**Interfaces:**
- Consumes: `useOutletStockList`, `useOutletStockSummaryTableState`, `outletStockQueries` (Task 9).
- Produces: route `/(application)/outlet/stock/`; `formatQty(n: number): string`, `formatSize(size: number | null, unit: string | null): string`, `formatStockDate(d: Date | null): string`.

Presentation task: no new component unit test (testing policy). Verify in the browser.

- [ ] **Step 1: Read the design references**

Read `docs/DESIGN.md`, `apps/web/src/features/outlet/view/components/index.tsx` (toolbar, pending/error states), and `apps/web/src/features/outlet/components/table/columns.tsx` (header and badge style). Reuse their class names.

- [ ] **Step 2: Write the format helpers**

Create `apps/web/src/features/outlet/stock/format.ts`:

```ts
import { ParseDate } from "@/lib/utils";

export const formatQty = (value: number): string => value.toLocaleString("id-ID");

export const formatSize = (size: number | null, unit: string | null): string =>
    size === null ? "—" : `${size}${unit ? ` ${unit}` : ""}`;

export const formatStockDate = (value: Date | null): string => (value ? ParseDate(value) : "—");
```

`ParseDate` comes from `@/lib/utils` (same import as `warehouse/components/detail.tsx:9`).

- [ ] **Step 3: Write the summary columns**

Create `apps/web/src/features/outlet/stock/components/summary-columns.tsx`. Columns, in order, with `SortableHeader` for the sortable ones:

| id | Header | Cell | Sort key |
|---|---|---|---|
| `code` | `KODE` | `<Link to="/outlet/$slug" params={{ slug }} search={{ period_month }}>` with the code badge style of `outlet/components/table/columns.tsx` | `code` |
| `name` | `NAMA OUTLET` | name, bold | `name` |
| `type` | `TIPE` | shadcn `Badge` with the type | — |
| `sku_count` | `SKU BERSTOK` | `formatQty`, right-aligned, tabular numbers | `sku_count` |
| `total_qty` | `TOTAL QTY` | `formatQty`, right-aligned, tabular numbers | `total_qty` |
| `last_updated_at` | `UPDATE TERAKHIR` | `formatStockDate` | `last_updated_at` |
| `actions` | `AKSI` | shadcn `Button asChild variant="ghost" size="xs"` with `Link` "Detail →" | — |

The column factory signature:

```ts
export const getOutletStockSummaryColumns = (props: {
    sortBy: QueryOutletStockDTO["sortBy"];
    sortOrder: QueryOutletStockDTO["sortOrder"];
    onSort: (key: string) => void;
    periodMonth: string | undefined;
}): ColumnDef<ResponseOutletStockDTO>[] => [ /* columns above */ ];
```

- [ ] **Step 4: Write the page body**

Create `apps/web/src/features/outlet/stock/components/summary-table.tsx` exporting `OutletStockSummary({ query, navigate })`:
- Toolbar: shadcn `Input` bound to `useOutletStockSummaryTableState(query, navigate).search`; shadcn `Select` for type with options "Semua tipe" (clears `type`), RETAIL, ONLINE, POPUP; `MonthPicker` from `@/components/ui/form/month-picker` bound to `period_month` (convert `{ month, year }` ↔ `"YYYY-MM"`); total label `{total} outlet`.
- Table: `DataTable` from `@/components/ui/table/data` with `page`, `pageSize = query.take`, `total`, `onPageChange` → `navigate({ ...query, page })`, `onPageSizeChange` → `patch({ take })`.
- `onSort(key)`: same key toggles `sortOrder`; a new key sets `sortOrder: "asc"`.
- Loading: skeleton rows. Error: an `Alert` with "Gagal memuat stok outlet." and a retry `Button`. Empty: "Tidak ada outlet yang cocok."

- [ ] **Step 5: Write the route**

Create `apps/web/src/app/(application)/outlet/stock/index.tsx`:

```tsx
import { useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { QueryOutletStockSchema, type QueryOutletStockDTO } from "@erp/shared/outlet/stock/stock.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { outletStockQueries } from "@/features/outlet/stock/stock.queries";
import { OutletStockSummary } from "@/features/outlet/stock/components/summary-table";

export const Route = createFileRoute("/(application)/outlet/stock/")({
    validateSearch: (search) => QueryOutletStockSchema.parse(search),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.stockRead),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        const user = context.store.get(currentUserAtom);
        if (!user) return;
        return context.queryClient.ensureQueryData(outletStockQueries.list(user.id, deps.search));
    },
    component: OutletStockPage,
});

function OutletStockPage() {
    const query = Route.useSearch();
    const go = Route.useNavigate();
    const navigate = useCallback((search: QueryOutletStockDTO, replace = false) => { void go({ search, replace }); }, [go]);
    return <OutletStockSummary query={query} navigate={navigate} />;
}
```

- [ ] **Step 6: Generate routes, run the gate, verify in the browser**

Run: `cd apps/web && bun run gate`
Expected: exit 0. The Vite plugin regenerates `src/routeTree.gen.ts`; if it is not updated by the gate, run `bun run dev` once and stop it.

Start the app (`bun run dev` in `apps/web`, API on its usual port). As a user with `outlet:stock:read`, open `/outlet/stock`. Capture screenshots into `docs/superpowers/reviews/evidence/outlet-inventory-view/`:
- `stock-summary-default.png`, `stock-summary-filter-online.png`, `stock-summary-empty.png` (search with no match), `stock-summary-mobile.png` (375 px width, no page-level horizontal scroll).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/outlet/stock apps/web/src/app/\(application\)/outlet/stock apps/web/src/routeTree.gen.ts docs/superpowers/reviews/evidence/outlet-inventory-view
git commit -m "feat(web): add outlet stock summary page"
```

### Task 12: `/outlet/$slug` detail page and outlet list link

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `component-refactoring` (only if a component exceeds 400 lines)

**Files:**
- Create: `apps/web/src/features/outlet/stock/components/detail-columns.tsx`
- Create: `apps/web/src/features/outlet/stock/components/stock-card.tsx`
- Create: `apps/web/src/features/outlet/components/detail.tsx`
- Create: `apps/web/src/app/(application)/outlet/$slug/index.tsx`
- Modify: `apps/web/src/features/outlet/components/table/columns.tsx:36-80`

**Interfaces:**
- Consumes: `useOutletStockDetail`, `useOutletStockDetailTableState`, `outletStockQueries`, `shouldFetchOutletStock`, format helpers (Tasks 9, 11); `outletQueries.detail(slug)` and `useOutlet(undefined, slug)` from `features/outlet`.
- Produces: route `/(application)/outlet/$slug/`; components `OutletDetail({ slug, query, navigate })`, `OutletStockCard({ slug, query, navigate, enabled, trashed })`.

Presentation task with one logic dependency already tested in Task 9 (`shouldFetchOutletStock`). Verify in the browser.

- [ ] **Step 1: Write the route**

Create `apps/web/src/app/(application)/outlet/$slug/index.tsx`:

```tsx
import { useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { QueryOutletStockDetailSchema, type QueryOutletStockDetailDTO } from "@erp/shared/outlet/stock/stock.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { outletStockQueries } from "@/features/outlet/stock/stock.queries";
import { shouldFetchOutletStock } from "@/features/outlet/stock/stock-access";
import { OutletDetail } from "@/features/outlet/components/detail";

export const Route = createFileRoute("/(application)/outlet/$slug/")({
    validateSearch: (search) => QueryOutletStockDetailSchema.parse(search),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, [PERMISSIONS.outlet.read, PERMISSIONS.outlet.stockRead]),
    loaderDeps: ({ search }) => ({ search }),
    loader: async ({ context, params, deps }) => {
        const user = context.store.get(currentUserAtom);
        if (!user) return;
        const superAdmin = context.store.get(isSuperAdminAtom);
        const perms = user.permissions ?? [];
        const canInfo = superAdmin || perms.includes(PERMISSIONS.outlet.read);
        const canStock = superAdmin || perms.includes(PERMISSIONS.outlet.stockRead);
        const info = canInfo ? await context.queryClient.ensureQueryData(outletQueries.detail(params.slug)) : undefined;
        if (shouldFetchOutletStock({ canInfo, canStock, deletedAt: info?.deleted_at })) {
            await context.queryClient.prefetchQuery(outletStockQueries.detail(user.id, params.slug, deps.search));
        }
    },
    component: OutletDetailPage,
});

function OutletDetailPage() {
    const { slug } = Route.useParams();
    const query = Route.useSearch();
    const go = Route.useNavigate();
    const navigate = useCallback((search: QueryOutletStockDetailDTO, replace = false) => { void go({ search, replace }); }, [go]);
    return <OutletDetail slug={slug} query={query} navigate={navigate} />;
}
```

Add `pendingComponent` and `errorComponent` with the same structure as `apps/web/src/app/(application)/warehouse/$slug/index.tsx`, with texts "Outlet tidak ditemukan", "Gagal memuat data outlet", and the back link to `/outlet`. The info `ensureQueryData` 404 reaches this `errorComponent`.

- [ ] **Step 2: Write the detail columns**

Create `apps/web/src/features/outlet/stock/components/detail-columns.tsx` with `getOutletStockDetailColumns({ sortBy, sortOrder, onSort })`:

| id | Header | Cell | Sort key |
|---|---|---|---|
| `fg_code` | `KODE FG` | code badge style | `code` |
| `fg_name` | `NAMA FG` | name, bold | `name` |
| `category_name` | `KATEGORI` | value or "—" | — |
| `size` | `UKURAN` | `formatSize(size, unit_name)` | — |
| `qty` | `QTY` | `formatQty`, right-aligned; qty ≤ 0 uses `text-muted-foreground` | `qty` |
| `updated_at` | `UPDATE TERAKHIR` | `formatStockDate` | `updated_at` |

- [ ] **Step 3: Write the stock card**

Create `apps/web/src/features/outlet/stock/components/stock-card.tsx` exporting `OutletStockCard({ slug, query, navigate, enabled, trashed })`:
- Call every hook unconditionally at the top of the component, before any branch: `useOutletStockDetail(slug, query, enabled && !trashed)` and `useOutletStockDetailTableState(query, navigate)`. React requires the same hook order on every render; an outlet can move from active to trash while the page is open.
- After the hooks: if `trashed`, render the card title and the text "Stok tidak tersedia untuk outlet di trash." The query stays disabled.
- KPI row of three tiles (use `components/ui/info-tile.tsx` if its API fits): "SKU berstok", "Total qty", "Update terakhir" from `data.summary`.
- Toolbar: shadcn `Input` (search FG, via `useOutletStockDetailTableState`), `MonthPicker` (`period_month`, default display = `data.period_month`), shadcn `Switch` with `Label` "Tampilkan qty 0" bound to `include_zero` (via `patch`).
- `DataTable` with the detail columns, page 25 default.
- 404 error (`error instanceof ApiClientError && error.status === 404`): "Outlet tidak ditemukan." Other errors: "Gagal memuat stok outlet." with a retry `Button`.
- Empty: "Belum ada data stok untuk outlet ini."

- [ ] **Step 4: Write the detail body**

Create `apps/web/src/features/outlet/components/detail.tsx` exporting `OutletDetail({ slug, query, navigate })`:
- `const { has } = usePermissions()`; `canInfo = has(PERMISSIONS.outlet.read)`; `canStock = has(PERMISSIONS.outlet.stockRead)`.
- Info: `useOutlet(undefined, canInfo ? slug : undefined)` — this hook already uses `skipToken` when the slug is absent.
- `enabled = shouldFetchOutletStock({ canInfo, canStock, deletedAt: canInfo ? outlet?.deleted_at : undefined })`.
- Back link "Kembali ke Daftar" to `/outlet` if `canInfo`, else to `/outlet/stock`.
- Header card (pattern `warehouse/components/detail.tsx:51-151`): name, code, type badge, and a "Di trash" badge when `outlet?.deleted_at`. When `canInfo` is false, take code, name and type from the stock query result `data.outlet`.
- `<Can perm={PERMISSIONS.outlet.read}>`: info content with Telepon, Alamat, Warehouse pemasok (FG) (ordered by `priority`), Koordinat.
- `<Can perm={PERMISSIONS.outlet.stockRead}>`: `<OutletStockCard slug query navigate enabled trashed={!!outlet?.deleted_at} />`.
- No edit, delete, restore, adjust or import controls.

If a stock-only user receives 404 from the stock query, render the full-page not-found state (same markup as the route `errorComponent`) instead of the header and card.

- [ ] **Step 5: Link the outlet list**

In `apps/web/src/features/outlet/components/table/columns.tsx`, wrap the `code` badge and the `name` text in `<Link to="/outlet/$slug" params={{ slug: row.original.slug }}>`. Keep the existing classes and add `hover:underline`.

- [ ] **Step 6: Run the gate and verify in the browser**

Run: `cd apps/web && bun run gate`
Expected: exit 0.

Capture screenshots into `docs/superpowers/reviews/evidence/outlet-inventory-view/`:
- `detail-both-permissions.png`
- `detail-stock-only.png` (info card hidden, header from stock response)
- `detail-include-zero.png`
- `detail-no-stock.png`
- `detail-trashed-info-only.png`, `detail-trashed-stock-only.png` (full-page not found), `detail-trashed-both.png` ("Stok tidak tersedia…")
- `detail-mobile.png` (375 px)
- `outlet-list-link.png` (hover on a linked code)

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/outlet apps/web/src/app/\(application\)/outlet/\$slug apps/web/src/routeTree.gen.ts docs/superpowers/reviews/evidence/outlet-inventory-view
git commit -m "feat(web): add outlet detail page with stock card"
```

### Task 13: FE security review (checkpoint)

**REQUIRED SKILL:** `frontend-security-review`, `rbac-permissions`

**Files:**
- Create: `docs/superpowers/reviews/2026-10-15-outlet-inventory-view-fe-security-evidence.md`

- [ ] **Step 1: Run the skill over the FE diff**

Run: `git diff <contract SHA>..HEAD -- apps/web` and apply the `frontend-security-review` checklist. Check at minimum: guards on both routes, `<Can>` around both cards, no prefetch of a query the user cannot read, slug encoded in the service URL, no user-controlled redirect, no `dangerouslySetInnerHTML`.

- [ ] **Step 2: Write the evidence file and commit**

```bash
git add docs/superpowers/reviews/2026-10-15-outlet-inventory-view-fe-security-evidence.md
git commit -m "docs(review): outlet stock frontend security evidence"
```

End the launch with `Outcome: checkpoint`. Do not fix findings in this launch.

### Task 14: FE testing gate and code review

**REQUIRED SKILL:** `frontend-testing`, `frontend-code-review`

**Files:**
- Modify: only files named by accepted findings from Task 13.

- [ ] **Step 1: Apply the accepted security fixes, if any**

Logic fixes follow TDD in `apps/web/src/test/outlet/stock/`. Presentation fixes get a new screenshot.

- [ ] **Step 2: Run the FE gates**

Run: `cd apps/web && bun run gate && bun run test:ui`
Expected: exit 0 for both.

- [ ] **Step 3: Run `frontend-code-review` on `git diff <contract SHA>..HEAD -- apps/web`**

Fix findings with severity high or medium. Record the result in the final report.

- [ ] **Step 4: Commit**

```bash
git add apps/web docs/superpowers/reviews/evidence/outlet-inventory-view
git commit -m "fix(web): address outlet stock frontend review"
```

Skip the commit when there is no change. End the launch with `Outcome: succeeded`.

---

## Phase 3 — Integration (coordinator)

### Task 15: Root gates, whole-branch review, push and PR

**REQUIRED SKILL:** `requesting-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Files:**
- Modify: `docs/product-context.md` (Implementation Status: add one line for the outlet stock view, read-only; Transactional write is still a target)
- Create: review files under `docs/superpowers/reviews/` from the review loop

- [ ] **Step 1: Update product context**

Add under "Implemented and verified domains": "Outlet stock view: read-only FG stock per outlet (summary and detail) from `fg_stocks`, permission `outlet:stock:read`. It does not include stock write, reservation, or per-outlet access scope." Commit with `docs(product): record outlet stock view capability`.

- [ ] **Step 2: Run the root gates (test slot: coordinator)**

Run, one at a time:
- `bun run check:workflow`
- `bun run gate`
- `bun run check:security`
- `bun run check:parity`
- `cd apps/api && bun run test` (full API suite on `flamboyan_test`)

Expected: exit 0 for each. Record command, exit code, and log path in the ledger.

- [ ] **Step 3: Whole-branch review loop**

Run the reviewer on `git diff main..HEAD` with `.agents/prompt-review.md` stage CODE, per `references/review-loop.md`. Fix accepted findings through a fix dispatch to the owning track.

- [ ] **Step 4: Push and open the PR**

```bash
git push -u origin feature/outlet-inventory-view
gh pr create --base main --title "feat(outlet): read-only outlet stock view" --body-file <body file>
```

The PR body lists: summary, endpoints, permission, screenshots path, verification ledger, and the attribution line. Poll CI once. Per the known billing block (Oct 2026), report the CI state as observed; do not claim "ready to merge" from CI.

## Pipeline ledger

| Stage | Agent | Transport | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Spec review r1–r2 | codex (CLI default / gpt-6.1-sol) | cli | 125a4b67 → f023eb10; f023eb10 APPROVED | `codex exec -s read-only` | 0 | `docs/superpowers/reviews/2026-10-15-outlet-inventory-view-spec-review-r{1,2}.md` |
| Plan review r1–r2 | codex:gpt-6.1-sol | cli | 8d9734db → f14d54b4; f14d54b4 APPROVED | `codex exec -s read-only -m gpt-6.1-sol` | 0 | `docs/superpowers/reviews/2026-10-15-outlet-inventory-view-plan-review-r{1,2}.md` |
| Readiness smoke | claude:claude-opus-5-5 | orca | — | `worker-start --agent claude` (ctx_6d285205f45e) | worker_done succeeded | run `run_a8138b54917f` |
| Readiness smoke | agy:gemini-3.8-flash-high | orca | — | `worker-start --agent antigravity` (ctx_7e57d9e4a2ac) | worker_done succeeded | run `run_a8138b54917f` |
| P1 contract lock (Tasks 1–2) | claude:claude-opus-5-5 | orca | dc220284 → 978c6b38 | `worker-start --agent claude` (task_1f82aa48b921 / ctx_11fcda766532) | worker_done succeeded; coordinator rerun `bun test src/outlet/stock src/rbac/permissions.test.ts` 30 pass | Contract SHA `978c6b38d351405511269491997be5ac132f5972`; database gate: no change (`prisma validate` 0) |
| P2 BE Tasks 3–7 (to security checkpoint) | claude:claude-opus-5-5 | orca | 988cb2ef → f0f3656f | `worker-start --agent claude` (task_3a8ac8223c65 / ctx_433e90f59c0e) | worker_done, Outcome: checkpoint; outlet suite 135 pass; gate 0 | Commits 37f15453, 97234c01, b4307428, f0f3656f. Task 6 docs landed inside FE commit 2a4e636b (shared git index race; content correct, history not rewritten). |
| P2 BE security disposition | coordinator | — | f0f3656f | receiving-code-review | F1–F3 accepted (F3 extended: pad year to 4 digits), F4 accepted risk | BE security evidence |
| P2 BE Task 8 continuation | claude:claude-opus-5-5 | orca | f0f3656f → de22e407 | `worker-start --terminal` retry (ctx_1904fad3dd4a abandoned: prompt swallowed by an open Claude "Background" dialog; retry ctx_f510fece588b) | worker_done succeeded; outlet suite 138 pass; gate 0; backend-code-review 0 high/medium | Commits 72507578, de22e407. Two worker questions answered: Status: PASS format; check:security FE-dependent. |
| P2 FE Tasks 9–13 (to security checkpoint) | agy:gemini-3.8-flash-high | orca | 988cb2ef → 5a306169 | `worker-start --agent antigravity` (task_457ddd119bc1 / ctx_b01ca9f8983f) | worker_done, Outcome: checkpoint; coordinator rerun `bunx vitest run src/test/outlet/stock src/test/layout` 68 pass | Commits a97920b2, 2a4e636b, 246b41ec, dedae95a, 036a65d0, 5a306169. Visual evidence pending (BE not running). |
| P2 FE security disposition | coordinator | — | 5a306169 | receiving-code-review | F1 accepted (skeleton header), F2 rejected (YAGNI: local error state + route errorComponent) | FE security evidence |
| P3 BE code review r1 | codex:gpt-6.1-sol | cli | de22e407 | `codex exec -s read-only` | APPROVED, 1 low (rate limit per account) accepted | `docs/superpowers/reviews/2026-10-15-outlet-inventory-view-code-be-review-r1.md` |
| P3 BE review fix | claude:claude-opus-5-5 | orca | de22e407 → ea330d96 | `worker-start --terminal` (ctx_a001b7882ffd) | worker_done succeeded; stock suite 23 pass; gate 0; check:security (full range) 0 | Commit ea330d96 |
| P3 BE code review r2 | codex:gpt-6.1-sol | cli | ea330d96 | `codex exec -s read-only` | APPROVED, no findings | `docs/superpowers/reviews/2026-10-15-outlet-inventory-view-code-be-review-r2.md` |
| P2 FE Task 14 continuation | agy:gemini-3.8-flash-high | orca | ea330d96 → ac6baa0f | `worker-start --terminal` (ctx_66640156fbc8) | worker_done succeeded; gate 0 (1310 tests); test:ui 0 (1038 tests); check:security 0 | Commits 0070c1b3, ac6baa0f. Visual evidence pending (captured at P4). |
| P3 FE code review r1 | codex:gpt-6.1-sol | cli | ac6baa0f | `codex exec -s read-only` | APPROVED, 1 low (row click) rejected with evidence | `docs/superpowers/reviews/2026-10-15-outlet-inventory-view-code-fe-review-r1.md` |
| P4 product context | coordinator | — | 48124f93 → c2de135e | edit `docs/product-context.md` | — | Implementation Status line for the outlet stock view |
| P4 check:workflow | coordinator | — | c2de135e | `bun run check:workflow` | 0 | 0 error |
| P4 root gate | coordinator | — | c2de135e | `bun run gate` | 0 | turbo 4/4 successful |
| P4 check:security | coordinator | — | c2de135e | `bun run check:security -- --base main --head HEAD` | 0 | PASS, 51 changed files, 2 scopes |
| P4 check:parity | coordinator | — | c2de135e | `bun run check:parity` | 0 | 0 error, 0 warn |
| P4 API full suite | coordinator (slot flamboyan_test / Redis 2) | — | c2de135e | `NODE_ENV=test bun run test` (apps/api) | 1 | 3360 pass, 2 fail: `forecast-growth.seed.test.ts` refuses to seed without `SEED_TARGET_DB` (guard 5181c7a9 is on main; branch does not touch prisma/, src/lib, or forecast tests). Rerun with `SEED_TARGET_DB=flamboyan_test`: 2 pass. Pre-existing environment issue, not a regression. Slot released. |
| P4 visual verification | coordinator | — | c2de135e | Playwright + Chrome (dev DB; temporary `outlet:stock:read` on `staff-purchasing`, restored) | 13/13 PASS after C1 rerun | `docs/superpowers/reviews/evidence/outlet-inventory-view/README.md`. Blocked: trashed outlet, table with stock rows (no dev fixture). |
| P4 whole-branch review r1 | codex:gpt-6.1-sol | cli | d0031183 | `codex exec -s read-only` | BLOCKED: F1 medium (no browser evidence for trash matrix and stock table), F2 low (TBD in frontend-integration.md) | stopped to the user; user chose option A (fixture on flamboyan_test) |
| P4 visual fixture run | coordinator (slot flamboyan_test / Redis 2) | — | d0031183 | Playwright + Chrome; API `NODE_ENV=test` | 11/11 PASS + 4 table element shots | evidence README "Fixture run"; fixture cleaned (0 rows left); servers stopped |
| P4 F2 fix | claude:claude-opus-5-5 | orca | 094356bc → 541e266e | `worker-start --terminal` (ctx_2dcaf38bb35f) | worker_done succeeded; `grep TBD` empty; `git diff --check` 0 | Commit 541e266e |
| P4 whole-branch review r2 | codex:gpt-6.1-sol | cli (live tail in Orca) | 2fc73cc7 | `codex exec -s read-only` | APPROVED, no findings | `docs/superpowers/reviews/2026-10-15-outlet-inventory-view-code-branch-review-r2.md` |
| P5 pre-push verification | coordinator | — | d6b2b5f6 | check:workflow, git diff --check, check:security, check:parity | 0, 2, 0, 0 | `git diff --check` found a trailing blank line in `apps/web/src/test/layout/sidebar.permissions.test.ts` |
| P5 whitespace fix | agy:gemini-3.8-flash-high | orca | d6b2b5f6 → 194b06bf | `worker-start --terminal` (ctx_bbb0860893d6) | worker_done succeeded; coordinator rerun: `git diff --check main..HEAD` 0, vitest sidebar 43 pass | Commit 194b06bf |
| P5 whole-branch review r3 | codex:gpt-6.1-sol | cli (live tail in Orca) | 194b06bf | `codex exec -s read-only` | APPROVED, no findings | `docs/superpowers/reviews/2026-10-15-outlet-inventory-view-code-branch-review-r3.md` |
