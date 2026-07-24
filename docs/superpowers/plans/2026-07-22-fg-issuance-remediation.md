# FG Issuance — Remediation Plan (Post-Review Fixes)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax.

**Goal:** Close all 21 findings from the branch review of `feature/fg-issuance` (5 Critical, wait — 4 Critical, 8 High, 9 Medium as reported) so the module is release-ready: complete the missing frontend import workflow, fix backend contract/security/scalability defects, and fix frontend cache/context/SOP-compliance defects.

**Architecture:** Same stack as the original build — Hono + Prisma BE, TanStack Start FE. This plan does not add new endpoints or models; it corrects behavior inside the existing `apps/api/src/modules/application/inventory/fg/issuance/**` and `apps/web/src/features/inventory/fg/issuance/**` trees, and fills in the frontend import sub-module that Task 10 of the original plan left unbuilt.

**Tech Stack:** Bun + TypeScript + Hono + Zod + Prisma 7 + PostgreSQL + Bun test | TanStack Start + React 19 + TanStack Query + apiFetch + shadcn/ui + Vitest + RTL.

**Design authority:** `docs/superpowers/specs/2026-07-21-fg-issuance-design.md` (unchanged — this plan fixes deviations from it, it does not change scope). Original build plan: `docs/superpowers/plans/2026-07-21-fg-issuance.md`.

**Source of findings:** branch review of `feature/fg-issuance` (2026-07-22), 21 findings across BE Tasks 1-8 and FE Tasks 9-10.

---

## Global Constraints

- Branch: stay on `feature/fg-issuance` (already active). PR base is `dev`.
- Strict TDD: observed RED, minimal GREEN, refactor while green — same as original build.
- **Contract-first note:** Task 1 (shared DTO fix) touches `packages/shared/` consumed by BOTH BE and FE. Do Task 1 before any task that imports `QueryIssuanceDTO`/`QueryIssuanceRekapDTO`/`QueryChannelDTO`/`ParamChannelDTO` by name expecting the new optional-field shape (Tasks 5, 14). All other BE tasks (2, 3, 4, 6, 7, 8) and FE tasks (9, 10, 11, 12, 13, 15, 16) are independent of Task 1 and of each other's file sets — dispatch in parallel per the repo's "Execution Mode: Parallel by Default" rule, EXCEPT where a task explicitly says it depends on another below.
- Scope boundary (confirmed with user): the `jobId` dedup / `removeOnFail` / `failedReason`-exposure pattern fixed in Task 6 also exists verbatim in `fg/stock/import`, `rm/import`, and `rm/stock/import`. **Do not touch those modules in this plan** — they are out of scope for this branch. Task 6's commit message notes this as a flagged repo-wide follow-up.
- No `any`, no unsafe raw SQL (parametrized tagged templates only, identifier/sort-key whitelists before interpolation), no N+1, no cross-feature service import.
- Every mutation handler awaits `logActivity` (already true for all existing handlers — do not regress this while editing).
- Export CSV stays UTF-8 BOM + CRLF + `text/csv`, bounded by `EXPORT_MAX_ROWS`.

---

## Backend SOP Compliance

| Rule (ID)                                                        | Applies? | How this plan satisfies it                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1)        | Yes      | Task 1 only edits `packages/shared/`; BE files already just re-export via `export *`.                                                                                                                                                                                                                                                               |
| Schema 4-pair + Iron Law (R005)                                  | Yes      | Task 1 fixes DTO variance (`z.input` vs `z.infer`) only — no new schemas, no derived `RequestCreate*`/`RequestUpdate*` added.                                                                                                                                                                                                                       |
| Mutation handler logActivity (R002)                              | Yes      | Task 3 (channel delete) and Task 6 (import execute) keep existing `logActivity` calls untouched.                                                                                                                                                                                                                                                    |
| ≥2 mutations → $transaction (R003)                               | N/A      | No task adds a new multi-mutation function; Task 3's delete is a single `prisma.fGIssuanceChannel.delete` call.                                                                                                                                                                                                                                     |
| Single mutation try/catch (R007)                                 | Yes      | Task 3 rewrites `deleteChannel` as a single try/catch mapping P2025→404, P2003→409 via `src/lib/prisma-errors.ts`.                                                                                                                                                                                                                                  |
| ApiResponse not c.json (R004)                                    | Yes      | No controller changes; existing `sendSuccess`/`csvResponse` usage untouched.                                                                                                                                                                                                                                                                        |
| Route default export (R006)                                      | N/A      | No route files touched.                                                                                                                                                                                                                                                                                                                             |
| DB-isolation — only service touches prisma (D1)                  | Yes      | All fixes stay inside `*.service.ts` files.                                                                                                                                                                                                                                                                                                         |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes      | No new files outside the existing layer structure.                                                                                                                                                                                                                                                                                                  |
| Index design (backend-database)                                  | Yes      | Task 2 adds `@@index([channel_id])` on `FGIssuance` (native Prisma) + a GIN trigram index on `finish_goods.name` (raw migration SQL, matching the `suppliers`/`warehouses`/`raw_materials` precedent already in the repo).                                                                                                                          |
| Raw SQL safety (backend-service §B)                              | Yes      | Task 5's pagination rewrite uses `Prisma.sql`/`Prisma.join`/`Prisma.empty` parametrized templates; `sortBy`/`sortOrder` are whitelisted against a `Set` **before** being mapped to a fixed `Prisma.Sql` fragment — the raw user string is never interpolated into SQL text. Search terms are escaped for `%`/`_`/`\` before binding as a parameter. |
| HTTP status codes (backend-controller-routes)                    | Yes      | Task 3 changes channel-delete-with-issuances from 400→409 per the approved spec contract.                                                                                                                                                                                                                                                           |
| Type safety — no any, Record<string, any>, bare Function (R001)  | Yes      | No `any` introduced; raw query row types explicit (`Array<{ id: string; full_count: number }>`, etc.).                                                                                                                                                                                                                                              |
| Testing — unit + integration (backend-testing)                   | Yes      | Every task updates or adds tests before/alongside the fix (Tasks 2, 3, 5, 6, 7).                                                                                                                                                                                                                                                                    |
| Import pipeline (backend-import-pipeline)                        | Yes      | Task 6 fixes failed-job retry + sanitizes `failedReason` per the pipeline's Redis-lock/BullMQ contract.                                                                                                                                                                                                                                             |
| Export CSV (backend-export-csv)                                  | Yes      | Task 5 keeps CSV export behavior identical (same header, BOM, CRLF) — only the internal FG-selection query changes.                                                                                                                                                                                                                                 |

## Frontend SOP Compliance

| Rule (ID)                                                               | Applies? | How this plan satisfies it                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes      | Task 10 removes the `zodResolver(LockIssuanceSchema as never) as never` double-cast — the only actual F001-class violation found. The `sortBy: key as Query*DTO["sortBy"]` casts flagged by the review are confirmed **repo-wide precedent** (`use.supplier.ts:173`, `use.rm.ts:170`) — narrowing a generic `string` to a literal union, not `any` — left untouched. |
| Return type `unknown` — use specific DTO (F006)                         | N/A      | No exported function signatures change to `unknown`.                                                                                                                                                                                                                                                                                                                 |
| Mutation-hook naming (F002)                                             | Yes      | Task 15 names import mutation hooks `useFormFGIssuanceImport`/`useActionFGIssuanceImport` per convention.                                                                                                                                                                                                                                                            |
| Component ≤400 lines (F003, advisory)                                   | Yes      | Task 16's new import components are split (upload panel / preview table / progress) to stay well under 400 lines each.                                                                                                                                                                                                                                               |
| useMutation explicit generic (F004)                                     | Yes      | All new mutations in Task 15 declare `<ResponseDTO, ApiClientError, RequestDTO>` explicitly.                                                                                                                                                                                                                                                                         |
| No schema mirror — import from @erp/shared (F005, BLOCKING)             | Yes      | Task 15 imports import DTOs directly from `@erp/shared/inventory/fg/issuance/import/import.schema` — no local mirror.                                                                                                                                                                                                                                                |
| No cross-feature .service.ts import (FS1)                               | Yes      | Import sub-module only imports its own service + the parent `issuance` feature's query keys for invalidation (queries/hooks import, not `.service.ts` import — allowed).                                                                                                                                                                                             |
| Layer direction (FL1-FL3)                                               | Yes      | Tasks 15-16 follow schema → service → queries → hooks → components.                                                                                                                                                                                                                                                                                                  |
| Leaf-prefix naming (FN1)                                                | Yes      | Files named `import.schema.ts`/`import.service.ts` inside `features/inventory/fg/issuance/import/` — no repeated ancestor segment.                                                                                                                                                                                                                                   |

---

### Task 1: Shared DTO Variance Fix (Query/Param → `z.input`)

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**

- Modify: `packages/shared/src/inventory/fg/issuance/issuance.schema.ts`
- Modify: `packages/shared/src/inventory/fg/issuance/channel/channel.schema.ts`

**Produces:** `QueryIssuanceDTO`, `QueryIssuanceRekapDTO`, `QueryChannelDTO`, `ParamChannelDTO` correctly typed as `z.input` (pre-validation shape, defaults optional) instead of `z.infer` (post-validation shape), matching the backend-schema-dto Iron Law (`z.input` for Request/Query/Param, `z.infer` for Response only). Finding #10.

- [ ] Confirm no callsite relies on non-optional access to `page`/`take`/`sortBy`/`sortOrder` without a fallback — already verified: `apps/api/src/modules/application/inventory/fg/issuance/issuance.service.ts` and `channel.service.ts` use `query.page ?? 1` / `Number(query.take ?? 10)` style access everywhere. No behavior change expected; this is a type-only correctness fix.
- [ ] In `packages/shared/src/inventory/fg/issuance/issuance.schema.ts`, change:
  ```ts
  export type QueryIssuanceDTO = z.infer<typeof QueryIssuanceSchema>;
  ```
  to:
  ```ts
  export type QueryIssuanceDTO = z.input<typeof QueryIssuanceSchema>;
  ```
  and change:
  ```ts
  export type QueryIssuanceRekapDTO = z.infer<typeof QueryIssuanceRekapSchema>;
  ```
  to:
  ```ts
  export type QueryIssuanceRekapDTO = z.input<typeof QueryIssuanceRekapSchema>;
  ```
- [ ] In `packages/shared/src/inventory/fg/issuance/channel/channel.schema.ts`, change:
  ```ts
  export type QueryChannelDTO = z.infer<typeof QueryChannelSchema>;
  ```
  to:
  ```ts
  export type QueryChannelDTO = z.input<typeof QueryChannelSchema>;
  ```
  and change:
  ```ts
  export type ParamChannelDTO = z.infer<typeof ParamChannelSchema>;
  ```
  to:
  ```ts
  export type ParamChannelDTO = z.input<typeof ParamChannelSchema>;
  ```
- [ ] Run `cd apps/api && bunx tsc --noEmit` — fix any resulting type errors (expected: none, since all consumers already treat these fields defensively).
- [ ] Run `cd apps/web && bunx tsc --noEmit` — fix any resulting type errors (expected: none).
- [ ] Run `cd apps/api && bun test src/test/inventory/fg/issuance` — GREEN (no behavior change).
- [ ] Commit: `fix(fg-issuance): use z.input for Query/Param DTOs per schema SOP`

---

### Task 2: Missing Database Indexes

**REQUIRED SKILL:** `backend-database`

**Files:**

- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<ts>_fg_issuance_channel_id_index/migration.sql`
- Create: `apps/api/prisma/migrations/<ts>_finish_goods_name_trgm/migration.sql`
- Modify: `apps/api/src/test/migration/fg-issuance.test.ts`

**Produces:** `@@index([channel_id])` on `FGIssuance` (channel-delete reference-count query currently only has the composite unique starting at `fg_id`, unusable for a `WHERE channel_id = ?` scan) and a GIN trigram index on `finish_goods.name` (the `contains`/insensitive search in list/rekap has zero index today). Findings #11, #12.

- [ ] Add a migration test assertion to `apps/api/src/test/migration/fg-issuance.test.ts`: query `pg_indexes` for an index on `fg_issuances(channel_id)` and for `finish_goods_name_trgm` on `finish_goods`. Run — RED (indexes don't exist).

  ```ts
  test("fg_issuances has a channel_id index", async () => {
    const rows = await prisma.$queryRaw<Array<{ indexdef: string }>>`
          SELECT indexdef FROM pg_indexes WHERE tablename = 'fg_issuances'
      `;
    expect(rows.some((r) => r.indexdef.includes("channel_id"))).toBe(true);
  });

  test("finish_goods has a trigram index on name", async () => {
    const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
          SELECT indexname FROM pg_indexes WHERE tablename = 'finish_goods' AND indexname = 'finish_goods_name_trgm'
      `;
    expect(rows.length).toBe(1);
  });
  ```

- [ ] In `apps/api/prisma/schema.prisma`, add the index to the `FGIssuance` model (around line 598-601):
  ```prisma
    @@unique([fg_id, channel_id, year, month])
    @@index([year, month])
    @@index([fg_id, year, month])
    @@index([channel_id])
    @@map("fg_issuances")
  ```
- [ ] Run `bunx prisma migrate dev --create-only --name fg_issuance_channel_id_index` in `apps/api` — this generates the `CREATE INDEX` for `channel_id` automatically from the schema diff.
- [ ] Create a second, hand-written migration for the trigram index (Prisma cannot express `gin_trgm_ops` natively, so this mirrors the existing `suppliers_name_trgm` / `warehouses_name_trgm` / `raw_materials_name_trgm` migrations already in the repo — the index exists in Postgres but is intentionally NOT declared in `schema.prisma`, same as those precedents):
  ```bash
  bunx prisma migrate dev --create-only --name finish_goods_name_trgm
  ```
  Replace the generated (empty) SQL with:
  ```sql
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  CREATE INDEX IF NOT EXISTS "finish_goods_name_trgm" ON "finish_goods" USING GIN (name gin_trgm_ops);
  ```
- [ ] Apply both migrations to the test DB: `bunx prisma migrate deploy` (or `migrate dev` if using a local dev DB), then run the migration test → GREEN.
- [ ] Run `cd apps/api && bun test src/test/migration/fg-issuance.test.ts` — GREEN.
- [ ] Commit: `fix(fg-issuance): add channel_id index and finish_goods name trigram index`

---

### Task 3: Channel Delete Contract Fix (409) + TOCTOU Removal + Service Unit Test

**REQUIRED SKILL:** `backend-service`

**Files:**

- Modify: `apps/api/src/modules/application/inventory/fg/issuance/channel/channel.service.ts`
- Modify: `apps/api/src/test/inventory/fg/issuance/channel.routes.test.ts`
- Create: `apps/api/src/test/inventory/fg/issuance/channel.service.test.ts`

**Produces:** `deleteChannel` returns 409 `CHANNEL_HAS_ISSUANCES` (matching the approved spec contract at `docs/superpowers/specs/2026-07-21-fg-issuance-design.md:321,356`) instead of 400, and removes the `findUnique → count → delete` TOCTOU window by letting the FK `RESTRICT` constraint be the single source of truth. Findings #5, #15, #21.

- [ ] Update the existing route test at `apps/api/src/test/inventory/fg/issuance/channel.routes.test.ts:159` — rename the test and change the assertion:
  ```ts
  test("DELETE /:id with issuances → 409 CHANNEL_HAS_ISSUANCES", async () => {
    // ...existing fixture setup (ch, size, cat, unit, fg, fGIssuance.create) unchanged...
    const res = await app.request(`${BASE}/${ch.id}`, {
      method: "DELETE",
      headers: auth(superToken),
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe("CHANNEL_HAS_ISSUANCES");
  });
  ```
  Run it — RED (current code returns 400).
- [ ] Write `apps/api/src/test/inventory/fg/issuance/channel.service.test.ts` (new — this endpoint currently has zero unit-level coverage, only route integration tests):

  ```ts
  import { afterAll, beforeAll, describe, expect, test } from "bun:test";
  import prisma from "../../../../config/prisma.js";
  import * as channelService from "../../../../modules/application/inventory/fg/issuance/channel/channel.service.js";

  const ACTOR = "channel.service@test.local";

  async function cleanup() {
    await prisma.fGIssuance.deleteMany({
      where: { fg: { slug: { startsWith: "svc-ch-" } } },
    });
    await prisma.finishGood.deleteMany({
      where: { slug: { startsWith: "svc-ch-" } },
    });
    await prisma.fGIssuanceChannel.deleteMany({
      where: { code: { startsWith: "SVC_CH_" } },
    });
  }

  beforeAll(cleanup);
  afterAll(cleanup);

  describe("channel.service", () => {
    test("list filters by is_active", async () => {
      await prisma.fGIssuanceChannel.create({
        data: {
          code: "SVC_CH_INACTIVE",
          name: "Inactive",
          is_active: false,
          created_by: ACTOR,
          updated_by: ACTOR,
        },
      });
      const result = await channelService.list({ is_active: true });
      expect(result.items.every((c) => c.is_active)).toBe(true);
    });

    test("create succeeds", async () => {
      const created = await channelService.create(
        { code: "SVC_CH_NEW", name: "New Channel" },
        ACTOR,
      );
      expect(created.code).toBe("SVC_CH_NEW");
    });

    test("create duplicate code → 400", async () => {
      await channelService.create({ code: "SVC_CH_DUP", name: "Dup" }, ACTOR);
      await expect(
        channelService.create({ code: "SVC_CH_DUP", name: "Dup Again" }, ACTOR),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("update name succeeds", async () => {
      const created = await channelService.create(
        { code: "SVC_CH_UPD", name: "Old Name" },
        ACTOR,
      );
      const updated = await channelService.update(
        created.id,
        { name: "New Name" },
        ACTOR,
      );
      expect(updated.name).toBe("New Name");
    });

    test("update code → 400 CHANNEL_CODE_IMMUTABLE", async () => {
      const created = await channelService.create(
        { code: "SVC_CH_IMMUT", name: "X" },
        ACTOR,
      );
      await expect(
        channelService.update(created.id, { code: "SVC_CH_CHANGED" }, ACTOR),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "CHANNEL_CODE_IMMUTABLE",
      });
    });

    test("delete without issuances → OK", async () => {
      const created = await channelService.create(
        { code: "SVC_CH_DEL_OK", name: "Del OK" },
        ACTOR,
      );
      await expect(
        channelService.deleteChannel(created.id),
      ).resolves.toBeUndefined();
    });

    test("delete not found → 404", async () => {
      await expect(
        channelService.deleteChannel(999_999_999),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    test("delete with issuances → 409 CHANNEL_HAS_ISSUANCES", async () => {
      const channel = await channelService.create(
        { code: "SVC_CH_HAS_ISS", name: "Has Issuance" },
        ACTOR,
      );
      const fg = await prisma.finishGood.create({
        data: {
          code: "SVC-CH-FG",
          slug: "svc-ch-fg",
          name: "SVC CH FG",
          updated_by: ACTOR,
        },
      });
      await prisma.fGIssuance.create({
        data: {
          fg_id: fg.id,
          channel_id: channel.id,
          year: 2026,
          month: 7,
          qty: 1,
          created_by: ACTOR,
        },
      });
      await expect(
        channelService.deleteChannel(channel.id),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "CHANNEL_HAS_ISSUANCES",
      });
    });
  });
  ```

  Run it — RED (delete throws 400, not 409; also confirms current TOCTOU-prone implementation still passes functionally but with the wrong status).

- [ ] Rewrite `deleteChannel` in `apps/api/src/modules/application/inventory/fg/issuance/channel/channel.service.ts` (replace lines 94-109) to remove the separate `findUnique`+`count` pre-check and let the DB constraint be authoritative:
  ```ts
  export const deleteChannel = async (id: number): Promise<void> => {
    try {
      await prisma.fGIssuanceChannel.delete({ where: { id } });
    } catch (error) {
      if (isPrismaNotFoundError(error))
        throw new NotFoundError("Channel tidak ditemukan");
      if (isPrismaForeignKeyError(error)) {
        throw new ConflictError(
          "Channel tidak dapat dihapus karena masih memiliki data pengeluaran",
          "CHANNEL_HAS_ISSUANCES",
        );
      }
      throw error;
    }
  };
  ```
  Update the import line (line 3) to add `ConflictError`:
  ```ts
  import {
    NotFoundError,
    BadRequestError,
    ConflictError,
  } from "../../../../../../lib/errors.js";
  ```
  (Keep `BadRequestError` — still used by `create`/`update` for duplicate-code and code-immutable errors.)
- [ ] Run `cd apps/api && bun test src/test/inventory/fg/issuance/channel.service.test.ts src/test/inventory/fg/issuance/channel.routes.test.ts` — GREEN.
- [ ] Run the full issuance suite to confirm no regression: `cd apps/api && bun test src/test/inventory/fg/issuance` — GREEN.
- [ ] Commit: `fix(fg-issuance): channel delete returns 409 CHANNEL_HAS_ISSUANCES, remove TOCTOU`

---

### Task 4: Seeder Fix — Idempotent Upsert + Correct Names

**REQUIRED SKILL:** `backend-database`

**Files:**

- Modify: `apps/api/prisma/seed.ts`

**Produces:** Re-running the seed no longer clobbers admin-edited channel names, and default names match the approved spec (`ALL` not `All Channel`, `Lain-lain` not `Lain-Lain`). Finding #16.

- [ ] In `apps/api/prisma/seed.ts`, replace the `CHANNELS` array (lines 454-463):
  ```ts
  const CHANNELS = [
    { code: "ALL", name: "ALL" },
    { code: "OFFLINE", name: "Offline" },
    { code: "ONLINE", name: "Online" },
    { code: "SPIN_WHEEL", name: "Spin Wheel" },
    { code: "GARANSI_OUT", name: "Garansi Out" },
    { code: "B2B", name: "B2B" },
    { code: "LAIN_LAIN", name: "Lain-lain" },
    { code: "BAGI_VIAL", name: "Bagi Vial" },
  ];
  ```
- [ ] Replace the upsert call (lines 464-470) so re-seeding never overwrites an admin edit:
  ```ts
  for (const ch of CHANNELS) {
    await prisma.fGIssuanceChannel.upsert({
      where: { code: ch.code },
      update: {},
      create: {
        code: ch.code,
        name: ch.name,
        created_by: "system@flamboyan.local",
        updated_by: "system@flamboyan.local",
      },
    });
  }
  ```
- [ ] Run `cd apps/api && bun run seed` against the test/dev DB once, then run it a second time — confirm no channel row's `name`/`updated_by` changes on the second run (spot-check via `bunx prisma studio` or a one-off query). Not a `bun test` step — this is a manual idempotency verification since the seed script has no existing test harness.
- [ ] Commit: `fix(fg-issuance): seeder no longer overwrites admin-edited channel names`

---

### Task 5: List/Rekap/Export — Bounded Pagination + Atomic Count (Raw SQL Rewrite)

**REQUIRED SKILL:** `backend-service`

**Files:**

- Modify: `apps/api/src/modules/application/inventory/fg/issuance/issuance.service.ts`
- Modify: `apps/api/src/test/inventory/fg/issuance/issuance.service.test.ts`
- Modify: `apps/api/src/test/inventory/fg/issuance/issuance.export.test.ts`

**Produces:** `list()`/`rekap()` no longer load up to 50,001 FG rows (plus every matching issuance row) into Node memory for a normal `take=10` request — a single window-function SQL query resolves the page's FG ids AND the true total count atomically, then only `take` FGs' detail is fetched. Same query pattern makes export's count+load atomic (was two separate round-trips). Findings #13, #14. Depends on: nothing (independent of Task 1 — this file doesn't reference the optionality of the DTO fields in a way Task 1 changes).

**Note (per user decision):** this is the highest-risk task in the plan — it replaces the FG-selection phase of `list`/`rekap`/`exportCsv`/`exportRekapCsv` but reuses the existing `mapResponse`/`mapRekapItem`/`groupIssuancesByFg`/`issuanceInclude`/`fgSelect` helpers **unchanged**, so output shape/mapping logic is not at risk — only which FG ids are selected, and in what order, changes.

- [ ] Write new/updated unit tests in `apps/api/src/test/inventory/fg/issuance/issuance.service.test.ts` (append — do not remove existing tests for `bulkUpsert`/`lock`; reuse this file's existing `createFg`/`createChannel`/`period`/`ACTOR` helpers so cleanup via the existing `beforeEach(cleanup)`/`afterEach(cleanup)` — keyed on `FG_PREFIX`/`CHANNEL_PREFIX` — actually removes these rows):

  ```ts
  describe("list pagination bounds", () => {
    test("list only fetches `take` FGs' worth of detail, not the full match set", async () => {
      const channel = await createChannel("LIST_PG");
      const current = period(0);
      const fgs = await Promise.all(
        ["PG1", "PG2", "PG3"].map((s) => createFg(`LIST_${s}`)),
      );
      for (const [i, fg] of fgs.entries()) {
        await prisma.fGIssuance.create({
          data: {
            fg_id: fg.id,
            channel_id: channel.id,
            ...current,
            qty: (i + 1) * 10,
            created_by: ACTOR,
          },
        });
      }
      const page1 = await issuanceService.list({
        page: 1,
        take: 2,
        sortBy: "fg_code",
        sortOrder: "asc",
        start_year: current.year,
        start_month: current.month,
        end_year: current.year,
        end_month: current.month,
        channel_code: channel.code,
      });
      expect(page1.items).toHaveLength(2);
      expect(page1.total).toBeGreaterThanOrEqual(3);
      expect(page1.items[0]!.fg_code < page1.items[1]!.fg_code).toBe(true);
    });

    test("list total_qty sort matches summed qty within the filtered window", async () => {
      const channel = await createChannel("LIST_SORT");
      const current = period(0);
      const fgLow = await createFg("LIST_SORT_LOW");
      const fgHigh = await createFg("LIST_SORT_HIGH");
      await prisma.fGIssuance.create({
        data: {
          fg_id: fgLow.id,
          channel_id: channel.id,
          ...current,
          qty: 1,
          created_by: ACTOR,
        },
      });
      await prisma.fGIssuance.create({
        data: {
          fg_id: fgHigh.id,
          channel_id: channel.id,
          ...current,
          qty: 999,
          created_by: ACTOR,
        },
      });
      const result = await issuanceService.list({
        page: 1,
        take: 10,
        sortBy: "total_qty",
        sortOrder: "desc",
        start_year: current.year,
        start_month: current.month,
        end_year: current.year,
        end_month: current.month,
        channel_code: channel.code,
      } as never);
      const codes = result.items.map((i) => i.fg_code);
      expect(codes.indexOf(fgHigh.code)).toBeLessThan(
        codes.indexOf(fgLow.code),
      );
    });

    test("list rejects when the full match count exceeds EXPORT_MAX_ROWS", () => {
      // Directly exercise assertRowLimit — creating 50,001 real rows is impractical in a test.
      expect(() =>
        issuanceService.assertRowLimit(
          issuanceService.EXPORT_MAX_ROWS + 1,
          "Finish Good",
        ),
      ).toThrow(expect.objectContaining({ statusCode: 400 }));
    });
  });
  ```

  Run — RED (current implementation has no bounded-fetch behavior to assert against for the first two; `assertRowLimit` already exists so the third passes as-is — confirms the primitive survives the rewrite).

- [ ] In `apps/api/src/test/inventory/fg/issuance/issuance.export.test.ts`, replace the `loadBoundedExport`-specific test (lines 147-154) since that function is being removed as part of this rewrite (its two-callback shape is exactly the non-atomic pattern being fixed):
  ```ts
  test("list export rejects more than the row limit before loading detail rows", () => {
    expect(() =>
      issuanceService.assertRowLimit(
        issuanceService.EXPORT_MAX_ROWS + 1,
        "Finish Good",
      ),
    ).toThrow(expect.objectContaining({ statusCode: 400 }));
  });
  ```
  Run — this will fail to compile once `loadBoundedExport` is removed from the service in the next step; that's expected mid-refactor, confirmed GREEN after the implementation step below.
- [ ] Rewrite `apps/api/src/modules/application/inventory/fg/issuance/issuance.service.ts`. Replace the block from `const REKAP_SORT_KEYS = ...` (line 106) through the end of `buildRekapWhere` (line 165) with:

  ```ts
  const REKAP_SORT_KEYS = new Set(["fg_code", "fg_name", "total_qty"]);
  const LIST_SORT_KEYS = new Set([
    "fg_code",
    "fg_name",
    "total_qty",
    "updated_at",
  ]);
  export const EXPORT_MAX_ROWS = 50_000;

  const resolveDefaultRange = () => {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const start = new Date(end.getFullYear(), end.getMonth() - 6, 1);
    return {
      startYear: start.getFullYear(),
      startMonth: start.getMonth() + 1,
      endYear: end.getFullYear(),
      endMonth: end.getMonth() + 1,
    };
  };

  const resolveListPeriodRange = (query: QueryIssuanceDTO) => {
    const fallback = resolveDefaultRange();
    return {
      startYear: query.start_year ?? fallback.startYear,
      startMonth:
        query.start_month ?? (query.start_year ? 1 : fallback.startMonth),
      endYear: query.end_year ?? fallback.endYear,
      endMonth: query.end_month ?? (query.end_year ? 12 : fallback.endMonth),
    };
  };

  const escapeLike = (value: string): string =>
    value.replace(/[\\%_]/g, (ch) => `\\${ch}`);

  const LIST_ORDER_EXPR: Record<string, Prisma.Sql> = {
    fg_code: Prisma.sql`fg.code`,
    fg_name: Prisma.sql`fg.name`,
    total_qty: Prisma.sql`COALESCE(SUM(iss.qty), 0)`,
    updated_at: Prisma.sql`MAX(iss.updated_at)`,
  };

  const REKAP_ORDER_EXPR: Record<string, Prisma.Sql> = {
    fg_code: Prisma.sql`fg.code`,
    fg_name: Prisma.sql`fg.name`,
    total_qty: Prisma.sql`COALESCE(SUM(iss.qty), 0)`,
  };

  type PagedFgIds = { ids: string[]; total: number };

  const runPagedFgIdsQuery = async (sql: Prisma.Sql): Promise<PagedFgIds> => {
    const rows =
      await prisma.$queryRaw<Array<{ id: string; full_count: number }>>(sql);
    return {
      ids: rows.map((row) => row.id),
      total: rows.length > 0 ? rows[0]!.full_count : 0,
    };
  };

  const paginateListFgIds = async (
    query: QueryIssuanceDTO,
  ): Promise<PagedFgIds> => {
    const { startYear, startMonth, endYear, endMonth } =
      resolveListPeriodRange(query);
    const { skip, take } = GetPagination(
      Number(query.page ?? 1),
      Number(query.take ?? 10),
    );
    const sortKey = LIST_SORT_KEYS.has(String(query.sortBy))
      ? query.sortBy!
      : "total_qty";
    const orderExpr = LIST_ORDER_EXPR[sortKey]!;
    const sortDir =
      query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const searchClause = query.search
      ? Prisma.sql`AND fg.name ILIKE ${`%${escapeLike(query.search)}%`} ESCAPE '\\'`
      : Prisma.empty;
    const slugClause = query.fg_slug
      ? Prisma.sql`AND fg.slug = ${query.fg_slug}`
      : Prisma.empty;
    const channelClause = query.channel_code
      ? Prisma.sql`AND ch.code = ${query.channel_code}`
      : Prisma.empty;

    return runPagedFgIdsQuery(Prisma.sql`
          SELECT fg.id, COUNT(*) OVER()::int AS full_count
          FROM finish_goods fg
          LEFT JOIN fg_issuances iss
                 ON iss.fg_id = fg.id
                AND (iss.year > ${startYear} OR (iss.year = ${startYear} AND iss.month >= ${startMonth}))
                AND (iss.year < ${endYear} OR (iss.year = ${endYear} AND iss.month <= ${endMonth}))
          LEFT JOIN fg_issuance_channels ch ON ch.id = iss.channel_id
          WHERE fg.deleted_at IS NULL
            AND fg.status <> 'PENDING'
            ${searchClause}
            ${slugClause}
            ${channelClause}
          GROUP BY fg.id
          ORDER BY ${orderExpr} ${sortDir}, fg.slug ASC
          LIMIT ${take} OFFSET ${skip}
      `);
  };

  const paginateRekapFgIds = async (
    query: QueryIssuanceRekapDTO,
  ): Promise<PagedFgIds> => {
    const { skip, take } = GetPagination(
      Number(query.page ?? 1),
      Number(query.take ?? 25),
    );
    const sortKey = REKAP_SORT_KEYS.has(String(query.sortBy))
      ? query.sortBy!
      : "total_qty";
    const orderExpr = REKAP_ORDER_EXPR[sortKey]!;
    const sortDir =
      query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const searchClause = query.search
      ? Prisma.sql`AND fg.name ILIKE ${`%${escapeLike(query.search)}%`} ESCAPE '\\'`
      : Prisma.empty;
    const slugClause = query.fg_slug
      ? Prisma.sql`AND fg.slug = ${query.fg_slug}`
      : Prisma.empty;

    return runPagedFgIdsQuery(Prisma.sql`
          SELECT fg.id, COUNT(*) OVER()::int AS full_count
          FROM finish_goods fg
          INNER JOIN fg_issuances iss
                 ON iss.fg_id = fg.id
                AND iss.year = ${query.year}
                AND iss.month = ${query.month}
          WHERE fg.deleted_at IS NULL
            AND fg.status <> 'PENDING'
            ${searchClause}
            ${slugClause}
          GROUP BY fg.id
          ORDER BY ${orderExpr} ${sortDir}, fg.slug ASC
          LIMIT ${take} OFFSET ${skip}
      `);
  };

  export const assertRowLimit = (total: number, noun: string): void => {
    if (total > EXPORT_MAX_ROWS) {
      throw new BadRequestError(
        `Data terlalu besar (${total} ${noun}). Gunakan filter. Maks ${EXPORT_MAX_ROWS} ${noun}.`,
      );
    }
  };
  ```

  Then replace the block from `const fetchRekap = async (` (original line 326) through the end of the file (original line 469 — `exportRekapCsv`) with:

  ```ts
  export const rekap = async (
    query: QueryIssuanceRekapDTO,
  ): Promise<{
    items: RekapItemDTO[];
    total: number;
    year: number;
    month: number;
  }> => {
    const { ids, total } = await paginateRekapFgIds(query);
    assertRowLimit(total, "Finish Good");

    const fgs =
      ids.length > 0
        ? await prisma.finishGood.findMany({
            where: { id: { in: ids } },
            select: fgSelect,
          })
        : [];
    const fgById = new Map(fgs.map((fg) => [fg.id, fg]));

    const issuances =
      ids.length > 0
        ? await prisma.fGIssuance.findMany({
            where: { fg_id: { in: ids }, year: query.year, month: query.month },
            include: issuanceInclude,
            orderBy: { channel: { code: "asc" } },
          })
        : [];
    const grouped = groupIssuancesByFg(issuances);

    const items = ids
      .map((id) => fgById.get(id))
      .filter((fg): fg is FGWithSize => fg !== undefined)
      .map((fg) => mapRekapItem(fg, grouped.get(fg.id) ?? []));

    return { items, total, year: query.year, month: query.month };
  };

  export const list = async (
    query: QueryIssuanceDTO,
  ): Promise<{
    items: ResponseFGIssuanceDTO[];
    total: number;
    page: number;
    take: number;
  }> => {
    const { ids, total } = await paginateListFgIds(query);
    assertRowLimit(total, "Finish Good");
    const { take } = GetPagination(
      Number(query.page ?? 1),
      Number(query.take ?? 10),
    );

    const fgs =
      ids.length > 0
        ? await prisma.finishGood.findMany({
            where: { id: { in: ids } },
            select: fgSelect,
          })
        : [];
    const fgById = new Map(fgs.map((fg) => [fg.id, fg]));

    const { startYear, startMonth, endYear, endMonth } =
      resolveListPeriodRange(query);
    const issuanceWhere: Prisma.FGIssuanceWhereInput = {
      AND: [
        {
          OR: [
            { year: { gt: startYear } },
            { year: startYear, month: { gte: startMonth } },
          ],
        },
        {
          OR: [
            { year: { lt: endYear } },
            { year: endYear, month: { lte: endMonth } },
          ],
        },
      ],
      ...(query.channel_code && { channel: { code: query.channel_code } }),
    };
    const issuances =
      ids.length > 0
        ? await prisma.fGIssuance.findMany({
            where: { fg_id: { in: ids }, ...issuanceWhere },
            include: issuanceInclude,
            orderBy: [
              { year: "desc" },
              { month: "desc" },
              { channel: { code: "asc" } },
            ],
          })
        : [];
    const grouped = groupIssuancesByFg(issuances);

    const items = ids
      .map((id) => fgById.get(id))
      .filter((fg): fg is FGWithSize => fg !== undefined)
      .map((fg) => mapResponse(fg, grouped.get(fg.id) ?? []));

    return { items, total, page: Number(query.page ?? 1), take };
  };

  const escapeCsv = (value: string | number): string => {
    const raw = String(value);
    const text =
      typeof value === "string" && /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };

  const buildCsv = (rows: Array<{ code: string; qty: number }>): Buffer => {
    const lines = [
      [FG_ISSUANCE_IMPORT_HEADERS.code, FG_ISSUANCE_IMPORT_HEADERS.qty].join(
        ",",
      ),
      ...rows.map((row) => [escapeCsv(row.code), escapeCsv(row.qty)].join(",")),
    ];
    return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
  };

  export const exportCsv = async (query: QueryIssuanceDTO): Promise<Buffer> => {
    const result = await list({ ...query, page: 1, take: EXPORT_MAX_ROWS });
    return buildCsv(
      result.items.map((item) => ({ code: item.fg_code, qty: item.total_qty })),
    );
  };

  export const exportRekapCsv = async (
    query: QueryIssuanceRekapDTO,
  ): Promise<Buffer> => {
    const result = await rekap({ ...query, page: 1, take: EXPORT_MAX_ROWS });
    return buildCsv(
      result.items.map((item) => ({ code: item.fg_code, qty: item.total_qty })),
    );
  };
  ```

  Note: `buildListFilters`/`buildRekapWhere`/`fetchRekap`/`loadBoundedExport` are deleted entirely — confirm no other file imports them (`rtk grep -rn "buildListFilters\|buildRekapWhere\|fetchRekap\|loadBoundedExport" apps/api/src` should return nothing outside this file after the edit).

- [ ] Run `cd apps/api && bunx tsc --noEmit` — GREEN.
- [ ] Run `cd apps/api && bun test src/test/inventory/fg/issuance/issuance.service.test.ts src/test/inventory/fg/issuance/issuance.export.test.ts src/test/inventory/fg/issuance/issuance.routes.test.ts` — GREEN.
- [ ] Run the full issuance suite: `cd apps/api && bun test src/test/inventory/fg/issuance` — GREEN, confirm no regression in lock/RBAC/import tests that indirectly call `list`/`rekap`.
- [ ] Commit: `fix(fg-issuance): bounded pagination + atomic count for list/rekap/export`

---

### Task 6: Import Pipeline — Failed-Job Retry + Error Sanitization

**REQUIRED SKILL:** `backend-import-pipeline`

**Files:**

- Modify: `apps/api/src/modules/application/inventory/fg/issuance/import/import.service.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/issuance/import/queue/issuance-import.worker.ts`
- Modify: `apps/api/src/test/inventory/fg/issuance/import/import.service.test.ts`

**Produces:** `execute()` removes a stale failed/completed job with the same `jobId` (=`import_id`) before re-enqueueing, so a retried import actually runs instead of silently no-opping against BullMQ's jobId dedup. `getStatus()` no longer echoes raw `job.failedReason` (which can contain Prisma/Postgres/Redis internals) — it logs the detail server-side and returns a stable `IMPORT_FAILED` code + generic message instead. Findings #2, #3. **Scope note:** the same pattern exists in `fg/stock/import`, `rm/import`, `rm/stock/import` — per user decision, this task fixes fg-issuance only; the commit message flags the repo-wide pattern as a follow-up, out of scope here.

- [ ] Write a failing unit test in `apps/api/src/test/inventory/fg/issuance/import/import.service.test.ts` (append to existing describe block or a new one):

  ```ts
  describe("execute retry after failure", () => {
    test("re-running execute after a failed job actually enqueues a new attempt", async () => {
      const importId = crypto.randomUUID();
      // Simulate a job that already failed 3/3 attempts by adding it directly to the queue
      // and forcing it to a failed state via BullMQ's test helpers, then re-run execute
      // with the same importId and assert the queue no longer reports the stale failed job.
      const { fgIssuanceImportQueue } =
        await import("../../../../../modules/application/inventory/fg/issuance/import/queue/issuance-import.queue.js");
      await fgIssuanceImportQueue.add(
        "fg-issuance-import",
        {
          import_id: importId,
          actorEmail: ACTOR,
          year,
          month,
          channel_code: "ALL",
        },
        { jobId: importId, attempts: 1 },
      );
      const job = await fgIssuanceImportQueue.getJob(importId);
      await job!.moveToFailed(new Error("simulated failure"), "0", true);
      expect(await job!.getState()).toBe("failed");

      // Re-run execute with the same importId — should not throw, and the resulting job
      // should be fresh (waiting/active), not the stale failed one.
      await importService.execute(importId, ACTOR, year, month, "ALL");
      const refetched = await fgIssuanceImportQueue.getJob(importId);
      const state = await refetched!.getState();
      expect(["waiting", "active", "delayed"]).toContain(state);
    });
  });
  ```

  Run — RED (current `execute()` calls `enqueueFGIssuanceImport` which just calls `queue.add(...)` with the same `jobId`; BullMQ silently keeps the existing failed job, `getJob` still returns state `"failed"`).

- [ ] Implement the fix in `apps/api/src/modules/application/inventory/fg/issuance/import/import.service.ts`. In `execute()` (lines 98-133), add a step before `enqueueFGIssuanceImport` that removes a terminal (failed/completed) job with the same id so BullMQ's jobId dedup doesn't block the retry:

  ```ts
  export const execute = async (
    importId: string,
    actorEmail: string,
    year: number,
    month: number,
    channelCode = "ALL",
  ): Promise<ResponseEnqueueFGIssuanceImportDTO> => {
    const now = new Date();
    const maximumPeriod = now.getFullYear() * 12 + now.getMonth() + 2;
    if (year * 12 + month > maximumPeriod) {
      throw new BadRequestError(
        "Tidak dapat mengimpor pengeluaran untuk periode yang terlalu jauh ke depan",
        "PERIOD_TOO_FAR_FUTURE",
      );
    }
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) throw new ConflictError("Proses import sedang berjalan");

    try {
      const cache =
        await ImportCacheService.get<ResponseFGIssuanceImportPreviewDTO>(
          PREFIX,
          importId,
          actorEmail,
        );
      if (!cache || cache.valid <= 0)
        throw new BadRequestError(
          "Data preview tidak valid atau sudah kadaluarsa",
        );
      const channel = await prisma.fGIssuanceChannel.findUnique({
        where: { code: channelCode },
      });
      if (!channel)
        throw new BadRequestError(
          "Channel pengeluaran tidak ditemukan",
          "CHANNEL_NOT_FOUND",
        );
      if (!channel.is_active)
        throw new BadRequestError(
          "Channel pengeluaran sedang tidak aktif",
          "CHANNEL_INACTIVE",
        );

      const staleJob = await fgIssuanceImportQueue.getJob(importId);
      if (staleJob) {
        const staleState = await staleJob.getState();
        if (staleState === "failed" || staleState === "completed")
          await staleJob.remove();
      }

      await enqueueFGIssuanceImport({
        import_id: importId,
        actorEmail,
        year,
        month,
        channel_code: channel.code,
      });
      return { import_id: importId, jobId: importId, state: "queued" };
    } catch (error) {
      await redisClient.del(lockKey);
      throw error;
    }
  };
  ```

- [ ] Sanitize `getStatus()` (lines 135-161) so it never echoes `job.failedReason` to the API response — log it server-side instead:
  ```ts
  export const getStatus = async (
    importId: string,
    requesterEmail: string,
  ): Promise<ResponseFGIssuanceImportStatusDTO> => {
    const job = await fgIssuanceImportQueue.getJob(importId);
    if (!job) throw new NotFoundError("Job import tidak ditemukan");
    const parsedPayload = FGIssuanceImportJobPayloadSchema.safeParse(job.data);
    if (
      !parsedPayload.success ||
      parsedPayload.data.actorEmail !== requesterEmail
    ) {
      throw new NotFoundError("Job import tidak ditemukan");
    }
    const rawState = await job.getState();
    const state =
      rawState === "waiting" ||
      rawState === "active" ||
      rawState === "completed" ||
      rawState === "failed" ||
      rawState === "delayed"
        ? rawState
        : "unknown";
    const rawProgress = typeof job.progress === "number" ? job.progress : 0;
    const progress = Math.min(100, Math.max(0, Math.trunc(rawProgress)));
    const parsedResult = job.returnvalue
      ? ResponseFGIssuanceImportResultSchema.safeParse(job.returnvalue)
      : null;
    if (state === "failed" && job.failedReason) {
      logger.error("FG issuance import job failed", {
        importId,
        failedReason: job.failedReason,
        attemptsMade: job.attemptsMade,
      });
    }
    return {
      import_id: importId,
      state,
      progress,
      ...(parsedResult?.success && { result: parsedResult.data }),
      ...(state === "failed" && { failedReason: "IMPORT_FAILED" }),
      ...(job.attemptsMade !== undefined && { attemptsMade: job.attemptsMade }),
    };
  };
  ```
  Add the `logger` import at the top of the file:
  ```ts
  import { logger } from "../../../../../../lib/logger.js";
  ```
  Note: the DTO field is still named `failedReason` for backward wire-compatibility with the existing `ResponseFGIssuanceImportStatusDTO` shape — its value is now always the stable string `"IMPORT_FAILED"` when present, never a raw driver/ORM message.
- [ ] In `apps/api/src/modules/application/inventory/fg/issuance/import/queue/issuance-import.worker.ts`, add server-side logging of the real failure reason in the `worker.on("failed", ...)` handler (currently only logs a lock-release error, not the job failure itself) — insert before the existing `redisClient.del` call inside that handler:
  ```ts
  worker.on("failed", async (job) => {
    if (!job) return;
    logger.error("FG issuance import job failed", {
      importId: job.id,
      attemptsMade: job.attemptsMade,
      failedReason: job.failedReason,
    });
    if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
    const parsed = FGIssuanceImportJobPayloadSchema.safeParse(job.data);
    if (!parsed.success) return;
    await redisClient
      .del(`${PREFIX}:lock:${parsed.data.import_id}`)
      .catch((error: unknown) => {
        logger.error("FG issuance import: gagal release lock", {
          importId: parsed.data.import_id,
          error: error instanceof Error ? error.message : String(error),
        });
      });
  });
  ```
- [ ] Run `cd apps/api && bun test src/test/inventory/fg/issuance/import` — GREEN.
- [ ] Run `cd apps/api && bunx tsc --noEmit` — GREEN.
- [ ] Commit: `fix(fg-issuance): retry failed import jobs, stop leaking raw failedReason`

---

### Task 7: Contract Fixtures Completion (Import Endpoints + Deleted-Channel 409)

**REQUIRED SKILL:** `backend-testing`

**Files:**

- Modify: `apps/api/src/test/fixtures/fg-issuance-contract.ts`
- Modify: `apps/api/src/test/inventory/fg/issuance/issuance.rbac.test.ts`

**Produces:** Fixture coverage for the 4 import endpoints (currently only the CSV row schema is fixtured, not preview/execute/status request-response shapes) and a fixture for the 409 deleted-channel error response, matching Task 7's original literal requirement of full endpoint coverage. Finding #20.

- [ ] In `apps/api/src/test/fixtures/fg-issuance-contract.ts`, the existing top-of-file imports (`FGIssuanceImportRowSchema`, etc., re-exported through `issuance.schema.ts`) stay unchanged. Add new fixture entries to `FG_ISSUANCE_CONTRACT_FIXTURES.request` and `.response`:
  ```ts
  request: {
      // ...existing entries...
      importExecute: { import_id: "00000000-0000-4000-8000-000000000000", year: 2026, month: 7, channel_code: "ONLINE" },
      importParam: { import_id: "00000000-0000-4000-8000-000000000000" },
  },
  response: {
      // ...existing entries...
      importPreview: {
          import_id: "00000000-0000-4000-8000-000000000000", total: 1, valid: 1, invalid: 0,
          created_at: Date.now(),
          rows: [{ code: "FG-001", qty: 12, errors: [] as string[] }],
      },
      importEnqueue: { import_id: "00000000-0000-4000-8000-000000000000", jobId: "00000000-0000-4000-8000-000000000000", state: "queued" as const },
      importStatus: { import_id: "00000000-0000-4000-8000-000000000000", state: "completed" as const, progress: 100 },
      channelDeleted409: { error: { code: "CHANNEL_HAS_ISSUANCES", message: "Channel tidak dapat dihapus karena masih memiliki data pengeluaran" } },
  },
  ```
  Add the corresponding schemas to `fgIssuanceResponseExamples`, importing the additional import-schema exports needed (verified against `packages/shared/src/inventory/fg/issuance/import/import.schema.ts:35,45,64` — these are the exact exported names):
  ```ts
  import {
    ResponseFGIssuanceImportPreviewSchema,
    ResponseEnqueueFGIssuanceImportSchema,
    ResponseFGIssuanceImportStatusSchema,
  } from "@erp/shared/inventory/fg/issuance/import/import.schema";
  ```
  ```ts
  export const fgIssuanceResponseExamples = [
    [ResponseFGIssuanceSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.issuance],
    [RekapItemSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.rekap],
    [ResponseLockIssuanceSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.lock],
    [ResponseChannelSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.channel],
    [
      ResponseFGIssuanceImportPreviewSchema,
      FG_ISSUANCE_CONTRACT_FIXTURES.response.importPreview,
    ],
    [
      ResponseEnqueueFGIssuanceImportSchema,
      FG_ISSUANCE_CONTRACT_FIXTURES.response.importEnqueue,
    ],
    [
      ResponseFGIssuanceImportStatusSchema,
      FG_ISSUANCE_CONTRACT_FIXTURES.response.importStatus,
    ],
  ] as const;
  ```
- [ ] `apps/api/src/test/inventory/fg/issuance/issuance.rbac.test.ts:208-209` already iterates `fgIssuanceContractSchemas`/`fgIssuanceResponseExamples` and asserts `schema.safeParse(example).success` for every entry — no new test loop needed; the new fixture entries added above are picked up automatically. Just re-run to confirm.
- [ ] Run `cd apps/api && bun test src/test/inventory/fg/issuance` — GREEN.
- [ ] Commit: `test(fg-issuance): complete contract fixtures for import endpoints + 409 channel delete`

---

### Task 8: Backend Security Review Gate

**REQUIRED SKILL:** `backend-security-review`

**Files:** none (read-only gate over Tasks 1-7's diff)

**Produces:** Independent security pass over the BE remediation diff before moving to the frontend track, per the Backend SOP's mandatory gate after `backend-dev-flow` work is done.

- [ ] Run the `backend-security-review` skill over the diff introduced by Tasks 1-7 (`git diff main...feature/fg-issuance -- apps/api/src/modules/application/inventory/fg/issuance apps/api/prisma`), focused on: the new raw SQL in Task 5 (parametrization, identifier whitelisting), the sanitized error path in Task 6 (no internal detail leakage), and the channel-delete error mapping in Task 3 (no information disclosure via error messages).
- [ ] Address any findings inline; if none, record "no findings" for the final PR description.
- [ ] Run `cd apps/api && bun run gate` — GREEN (conventions + architecture + typecheck + tests).

---

### Task 9: Frontend Query Key Hierarchy + Cache Invalidation Fix

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**

- Modify: `apps/web/src/features/inventory/fg/issuance/issuance.queries.ts`
- Modify: `apps/web/src/features/inventory/fg/issuance/use.issuance.ts`
- Modify: `apps/web/src/test/inventory/fg/issuance/use.issuance.test.tsx`

**Produces:** `list` and `rekap` queryKeys become hierarchical arrays so a single `invalidateQueries` prefix actually covers both after a mutation — today `["inventory.fg.issuance"]` is not a TanStack Query prefix of `["inventory.fg.issuance.rekap", params]` (they're different first-element strings), so rekap silently stays stale after save/lock. Finding #6. Also fixes finding #9's `useIssuanceRekap` cast (`params as QueryIssuanceRekapDTO`) by pushing the `| undefined` handling into the `rekap` queryOptions factory itself, matching the "single source queryKey+queryFn for loader + hook" pattern.

- [ ] Write a failing test in `apps/web/src/test/inventory/fg/issuance/use.issuance.test.tsx` (append — `QueryClient`/`QueryClientProvider`/`ReactNode`/`createStore`/`JotaiProvider` are already imported at the top of this file):

  ```ts
  describe("useFormIssuance.saveBulk cache invalidation", () => {
      it("invalidates both list and rekap query trees after a successful save", async () => {
          const store = createStore();
          const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
          const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
          const wrapper = ({ children }: { children: ReactNode }) => (
              <QueryClientProvider client={qc}>
                  <JotaiProvider store={store}>{children}</JotaiProvider>
              </QueryClientProvider>
          );
          saveBulkMock.mockResolvedValueOnce({ items: [], updated: 1 } as never);

          const { result } = renderHook(() => useFormIssuance(), { wrapper });
          await result.current.saveBulk.mutateAsync({
              fg_slug: "fg-perfume-01", year: 2026, month: 7,
              items: [{ channel_code: "OFFLINE", qty: 10 }],
          });

          expect(invalidateSpy).toHaveBeenCalledWith(
              expect.objectContaining({ queryKey: ["inventory", "fg", "issuance"] }),
          );
      });
  });
  ```

  Run — RED (current `invalidate()` uses `queryKey: ["inventory.fg.issuance"]`, a single flat string, not `["inventory", "fg", "issuance"]`).

- [ ] Rewrite `apps/web/src/features/inventory/fg/issuance/issuance.queries.ts` to use hierarchical keys, and make `rekap` accept `undefined` directly (removing the need for the `useIssuanceRekap` cast):

  ```ts
  import { queryOptions, skipToken } from "@tanstack/react-query";
  import * as issuanceService from "./issuance.service";
  import type {
    QueryIssuanceDTO,
    QueryIssuanceRekapDTO,
  } from "@erp/shared/inventory/fg/issuance/issuance.schema";

  export const ISSUANCE_QUERY_ROOT = ["inventory", "fg", "issuance"] as const;

  export const issuanceQueries = {
    list: (params: QueryIssuanceDTO) =>
      queryOptions({
        queryKey: [...ISSUANCE_QUERY_ROOT, "list", params],
        queryFn: () => issuanceService.list(params),
      }),
    rekap: (params: QueryIssuanceRekapDTO | undefined) =>
      queryOptions({
        queryKey: [...ISSUANCE_QUERY_ROOT, "rekap", params],
        queryFn: params ? () => issuanceService.rekap(params) : skipToken,
      }),
  };
  ```

- [ ] Update `apps/web/src/features/inventory/fg/issuance/use.issuance.ts`:
  - Simplify `useIssuanceRekap` (remove the cast, delegate fully to the factory):
    ```ts
    export function useIssuanceRekap(
      params: QueryIssuanceRekapDTO | undefined,
    ) {
      return useQuery(issuanceQueries.rekap(params));
    }
    ```
    Remove the now-unused `skipToken` import if `useIssuanceRekap` was its only consumer in this file (check remaining usages first).
  - Update both `invalidate()` closures (in `useFormIssuance` and `useActionIssuance`) to use the hierarchical root:
    ```ts
    import { issuanceQueries, ISSUANCE_QUERY_ROOT } from "./issuance.queries";
    // ...
    const invalidate = () =>
      qc.invalidateQueries({ queryKey: [...ISSUANCE_QUERY_ROOT], type: "all" });
    ```
    (Apply this same change in both `useFormIssuance` (around line 41-42) and `useActionIssuance` (around line 59-60).)
- [ ] Run `cd apps/web && bunx vitest run src/test/inventory/fg/issuance/use.issuance.test.tsx` — GREEN.
- [ ] Run `cd apps/web && bunx tsc --noEmit` — GREEN.
- [ ] Commit: `fix(fg-issuance): hierarchical query keys so mutations invalidate rekap too`

---

### Task 10: Dialog Action Context (Period/Channel) + Remove Forced Cast

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**

- Modify: `apps/web/src/features/inventory/fg/issuance/components/index.tsx`
- Modify: `apps/web/src/features/inventory/fg/issuance/components/form/bulk-save-dialog.tsx`
- Modify: `apps/web/src/features/inventory/fg/issuance/components/form/lock-dialog.tsx`

**Produces:** `BulkSaveDialog`/`LockDialog` default to the table's currently browsed period (`end_year`/`end_month` from the active filters) instead of always jumping to "now" regardless of what date range the user is looking at; `LockDialog` also inherits the active channel filter as its default selection when opened period-wide. (List rows aggregate a 6-month window per FG — there is no single "row period" to carry, so the fix targets the browsing context, which is what the dialogs were silently discarding.) `LockDialog` also drops its `FormValues`/`as never` cast entirely by typing the form directly as `LockIssuanceDTO`. Findings #4, #9.

- [ ] In `apps/web/src/features/inventory/fg/issuance/components/index.tsx`, add a derived `activePeriod` and pass it (plus the active channel filter) to both dialogs. Add near the top of `IssuanceList`, after `const table = useIssuanceTableState();`:
  ```tsx
  const activePeriod = useMemo(() => {
    const now = new Date();
    return {
      year: table.queryParams.end_year ?? now.getFullYear(),
      month: table.queryParams.end_month ?? now.getMonth() + 1,
    };
  }, [table.queryParams.end_year, table.queryParams.end_month]);
  ```
  Update the dialog JSX at the bottom of the component:
  ```tsx
  <BulkSaveDialog
      open={bulkOpen}
      onOpenChange={setBulkOpen}
      presetFgSlug={presetSlug}
      defaultPeriod={activePeriod}
  />
  <LockDialog
      open={lockOpen}
      onOpenChange={setLockOpen}
      presetFgSlug={presetSlug}
      defaultPeriod={activePeriod}
      defaultChannelCode={table.channel_code}
  />
  ```
- [ ] In `apps/web/src/features/inventory/fg/issuance/components/form/bulk-save-dialog.tsx`: replace the `Props` interface and remove the internal `nowPeriod()`/`period` memo, using the new required prop instead:
  ```tsx
  interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    presetFgSlug?: string;
    defaultPeriod: { year: number; month: number };
  }
  ```
  Remove the `nowPeriod` function (lines 31-34) and the `const period = useMemo(nowPeriod, []);` line (line 58). Update `useForm`'s `defaultValues`:
  ```tsx
  const form = useForm<RequestIssuanceBulkDTO>({
    resolver: zodResolver(RequestIssuanceBulkSchema),
    defaultValues: { fg_slug: "", ...defaultPeriod, items: [] },
  });
  ```
  Update the reset effect:
  ```tsx
  useEffect(() => {
    if (!open) return;
    form.reset({
      fg_slug: presetFgSlug ?? "",
      ...defaultPeriod,
      items: channels.map((c) => ({ channel_code: String(c.value), qty: 0 })),
    });
    setSubmitError(null);
  }, [open, presetFgSlug, defaultPeriod, channels, form]);
  ```
  Update the `MonthPicker`'s `value` fallback (replace `period.month`/`period.year` with `defaultPeriod.month`/`defaultPeriod.year`):
  ```tsx
  <MonthPicker
    value={{
      month: field.value ?? defaultPeriod.month,
      year: form.getValues("year") ?? defaultPeriod.year,
    }}
    onChange={({ month, year }) => {
      field.onChange(month);
      form.setValue("year", year);
    }}
  />
  ```
  Update the function signature to destructure the new prop:
  ```tsx
  export function BulkSaveDialog({ open, onOpenChange, presetFgSlug, defaultPeriod }: Props) {
  ```
- [ ] In `apps/web/src/features/inventory/fg/issuance/components/form/lock-dialog.tsx`: remove the `FormValues` type alias entirely and type the form directly as `LockIssuanceDTO`, removing the `as never` cast:

  ```tsx
  interface Props {
      open: boolean;
      onOpenChange: (open: boolean) => void;
      presetFgSlug?: string;
      defaultPeriod: { year: number; month: number };
      defaultChannelCode?: string;
  }

  export function LockDialog({ open, onOpenChange, presetFgSlug, defaultPeriod, defaultChannelCode }: Props) {
      const { lock } = useActionIssuance();
      const { options: channels, isLoading: channelsLoading } = useActiveChannels();

      const form = useForm<LockIssuanceDTO>({
          resolver: zodResolver(LockIssuanceSchema),
          defaultValues: { fg_slug: "", ...defaultPeriod, channel_code: defaultChannelCode, action: "lock" },
      });

      const action = form.watch("action");

      useEffect(() => {
          if (!open) return;
          form.reset({ fg_slug: presetFgSlug ?? "", ...defaultPeriod, channel_code: defaultChannelCode, action: "lock" });
      }, [open, presetFgSlug, defaultPeriod, defaultChannelCode, form]);

      const channelOptions = useMemo(
          () => [{ value: "", label: "Semua Channel (period-wide)" }, ...channels],
          [channels],
      );

      const onSubmit = async (values: LockIssuanceDTO) => {
          try {
              await lock.mutateAsync(values);
              onOpenChange(false);
          } catch (e) {
              handleApiFormError(e, form.setError);
          }
      };
  ```

  Remove the now-unused `nowPeriod` function and `period` memo (lines 33-36, 41). Update the `MonthPicker` value fallback to use `defaultPeriod` instead of `period`:

  ```tsx
  <MonthPicker
    value={{
      month: field.value ?? defaultPeriod.month,
      year: form.getValues("year") ?? defaultPeriod.year,
    }}
    onChange={({ month, year }) => {
      field.onChange(month);
      form.setValue("year", year);
    }}
  />
  ```

  Update the `channel_code` `Controller` to coerce `undefined` to `""` for the `SelectFilter` and back:

  ```tsx
  <Controller
    control={form.control}
    name="channel_code"
    render={({ field }) => (
      <SelectFilter
        value={field.value ?? ""}
        onChange={(v) => field.onChange(v ? String(v) : undefined)}
        options={channelOptions}
        placeholder="Semua Channel"
        disabled={channelsLoading}
      />
    )}
  />
  ```

- [ ] Run `cd apps/web && bunx tsc --noEmit` — GREEN (confirms the cast removal doesn't hide a real mismatch).
- [ ] Run `cd apps/web && bunx vitest run src/test/inventory/fg/issuance` — GREEN.
- [ ] Manually verify in the running app (see Task 17): filter the list to a past date range, open "Catat"/"Kunci" from the header — the period picker should default to the browsed range's end month, not always today.
- [ ] Commit: `fix(fg-issuance): dialogs inherit browsed period/channel context, drop forced cast`

---

### Task 11: Raw `<form>` → Shared `<Form>` Wrapper

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**

- Modify: `apps/web/src/features/inventory/fg/issuance/components/form/bulk-save-dialog.tsx`
- Modify: `apps/web/src/features/inventory/fg/issuance/components/form/lock-dialog.tsx`
- Modify: `apps/web/src/features/inventory/fg/issuance/channel/components/channel-form-dialog.tsx`

**Produces:** All three dialogs use `<Form methods={form} onSubmit={...}>` from `@/components/ui/form/main` (wraps `FormProvider` + `<form>`) instead of a raw `<form>` tag, matching the pattern already used in `supplier-form-dialog.tsx`/`fragrance-form-dialog.tsx`/`position-form.tsx`. Finding #8.

- [ ] In `bulk-save-dialog.tsx`: add the import `import { Form } from "@/components/ui/form/main";`. Replace the opening tag `<form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">` with `<Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">`, and the closing `</form>` with `</Form>`.
- [ ] In `lock-dialog.tsx`: same change — add the `Form` import, replace `<form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">` / `</form>` with `<Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">` / `</Form>`.
- [ ] In `channel-form-dialog.tsx`: same change — add the `Form` import, replace `<form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">` / `</form>` with `<Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">` / `</Form>`.
- [ ] Run `cd apps/web && bunx vitest run src/test/inventory/fg/issuance` — GREEN (RTL tests submit via `fireEvent.submit`/button click, unaffected by the wrapper since `Form` renders a real `<form>` internally).
- [ ] Manually verify (Task 17): open each of the 3 dialogs, confirm Tab-order/Enter-to-submit still works (FormProvider doesn't change DOM form semantics).
- [ ] Commit: `fix(fg-issuance): use shared Form wrapper instead of raw <form>`

---

### Task 12: Route Boundaries (pending/error) + Rekap Loader

**REQUIRED SKILL:** `frontend-query-hooks` (loader) + `frontend-ui-design` (pending/error components)

**Files:**

- Modify: `apps/web/src/app/(application)/inventory/fg/issuance/index.tsx`
- Modify: `apps/web/src/app/(application)/inventory/fg/issuance/rekap/index.tsx`
- Modify: `apps/web/src/app/(application)/inventory/fg/issuance/channels/index.tsx`

**Produces:** The rekap route gets the `loaderDeps`/`loader`/`ensureQueryData` prefetch it was missing entirely (findings #7); all three routes get `pendingComponent`/`errorComponent`, matching the `warehouse/$slug` precedent (finding #18).

- [ ] Rewrite `apps/web/src/app/(application)/inventory/fg/issuance/rekap/index.tsx` to add the missing loader (mirrors the main list route's pattern) plus pending/error boundaries:

  ```tsx
  import { createFileRoute, Link } from "@tanstack/react-router";
  import { AlertTriangle } from "lucide-react";
  import { QueryIssuanceRekapSchema } from "@erp/shared/inventory/fg/issuance/issuance.schema";
  import { issuanceQueries } from "@/features/inventory/fg/issuance/issuance.queries";
  import { IssuanceRekap } from "@/features/inventory/fg/issuance/components/rekap";
  import { requirePermission } from "@/features/auth/require-permission";
  import { PERMISSIONS } from "@/shared/permissions";
  import { Card, CardContent } from "@/components/ui/card";
  import { Button } from "@/components/ui/button";
  import { ApiClientError } from "@/lib/api";
  import { TableSkeleton } from "@/components/ui/usage/table.skeleton";

  export const Route = createFileRoute(
    "/(application)/inventory/fg/issuance/rekap/",
  )({
    validateSearch: (search) => QueryIssuanceRekapSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) =>
      requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceRead),
    loader: ({ context, deps }) =>
      context.queryClient.ensureQueryData(issuanceQueries.rekap(deps.search)),
    component: () => <IssuanceRekap />,
    pendingComponent: RekapPending,
    errorComponent: RekapError,
  });

  function RekapPending() {
    return (
      <div className="flex flex-col gap-5">
        <div className="h-4 w-40 bg-slate-100 rounded animate-pulse" />
        <Card className="rounded-md border-border shadow-none">
          <CardContent className="p-6">
            <TableSkeleton />
          </CardContent>
        </Card>
      </div>
    );
  }

  function RekapError({ error }: { error: unknown }) {
    const message =
      error instanceof ApiClientError
        ? error.message
        : "Gagal memuat data rekap pengeluaran";
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <AlertTriangle className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-bold text-foreground">{message}</p>
        <Button asChild variant="outline" size="sm">
          <Link
            to="/inventory/fg/issuance"
            search={{
              page: 1,
              take: 10,
              sortBy: "total_qty",
              sortOrder: "desc",
            }}
          >
            Kembali ke Daftar
          </Link>
        </Button>
      </div>
    );
  }
  ```

- [ ] Add `pendingComponent`/`errorComponent` to `apps/web/src/app/(application)/inventory/fg/issuance/index.tsx`:

  ```tsx
  import { createFileRoute, Link } from "@tanstack/react-router";
  import { AlertTriangle } from "lucide-react";
  import { issuanceQueries } from "@/features/inventory/fg/issuance/issuance.queries";
  import { channelQueries } from "@/features/inventory/fg/issuance/channel/channel.queries";
  import { QueryIssuanceSchema } from "@erp/shared/inventory/fg/issuance/issuance.schema";
  import { IssuanceList } from "@/features/inventory/fg/issuance/components";
  import { requirePermission } from "@/features/auth/require-permission";
  import { PERMISSIONS } from "@/shared/permissions";
  import { Card, CardContent } from "@/components/ui/card";
  import { Button } from "@/components/ui/button";
  import { ApiClientError } from "@/lib/api";
  import { TableSkeleton } from "@/components/ui/usage/table.skeleton";

  export const Route = createFileRoute("/(application)/inventory/fg/issuance/")(
    {
      validateSearch: (search) => QueryIssuanceSchema.parse(search),
      loaderDeps: ({ search }) => ({ search }),
      beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceRead),
      loader: async ({ context, deps }) => {
        await context.queryClient.ensureQueryData(
          issuanceQueries.list(deps.search),
        );
        await context.queryClient.ensureQueryData(
          channelQueries.list({ is_active: true }),
        );
      },
      component: () => <IssuanceList />,
      pendingComponent: IssuanceListPending,
      errorComponent: IssuanceListError,
    },
  );

  function IssuanceListPending() {
    return (
      <div className="flex flex-col gap-5">
        <div className="h-4 w-40 bg-slate-100 rounded animate-pulse" />
        <Card className="rounded-md border-border shadow-none">
          <CardContent className="p-6">
            <TableSkeleton />
          </CardContent>
        </Card>
      </div>
    );
  }

  function IssuanceListError({ error }: { error: unknown }) {
    const message =
      error instanceof ApiClientError
        ? error.message
        : "Gagal memuat data pengeluaran FG";
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <AlertTriangle className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-bold text-foreground">{message}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.location.reload()}
        >
          Muat Ulang
        </Button>
      </div>
    );
  }
  ```

- [ ] Add the same `pendingComponent`/`errorComponent` pair to `apps/web/src/app/(application)/inventory/fg/issuance/channels/index.tsx`:

  ```tsx
  import { createFileRoute } from "@tanstack/react-router";
  import { AlertTriangle } from "lucide-react";
  import { channelQueries } from "@/features/inventory/fg/issuance/channel/channel.queries";
  import { QueryChannelSchema } from "@erp/shared/inventory/fg/issuance/channel/channel.schema";
  import { ChannelManager } from "@/features/inventory/fg/issuance/channel/components";
  import { requirePermission } from "@/features/auth/require-permission";
  import { PERMISSIONS } from "@/shared/permissions";
  import { Card, CardContent } from "@/components/ui/card";
  import { Button } from "@/components/ui/button";
  import { ApiClientError } from "@/lib/api";
  import { TableSkeleton } from "@/components/ui/usage/table.skeleton";

  export const Route = createFileRoute(
    "/(application)/inventory/fg/issuance/channels/",
  )({
    validateSearch: (search) => QueryChannelSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) =>
      requirePermission(
        context.store,
        PERMISSIONS.inventory.fgIssuanceChManage,
      ),
    loader: ({ context, deps }) =>
      context.queryClient.ensureQueryData(channelQueries.list(deps.search)),
    component: () => <ChannelManager />,
    pendingComponent: ChannelsPending,
    errorComponent: ChannelsError,
  });

  function ChannelsPending() {
    return (
      <div className="flex flex-col gap-5">
        <div className="h-4 w-40 bg-slate-100 rounded animate-pulse" />
        <Card className="rounded-md border-border shadow-none">
          <CardContent className="p-6">
            <TableSkeleton />
          </CardContent>
        </Card>
      </div>
    );
  }

  function ChannelsError({ error }: { error: unknown }) {
    const message =
      error instanceof ApiClientError
        ? error.message
        : "Gagal memuat data channel";
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <AlertTriangle className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-bold text-foreground">{message}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.location.reload()}
        >
          Muat Ulang
        </Button>
      </div>
    );
  }
  ```

- [ ] Run `cd apps/web && bunx tsc --noEmit && bun run build` — GREEN.
- [ ] Commit: `fix(fg-issuance): rekap loader prefetch + pending/error boundaries on all 3 routes`

---

### Task 13: Rekap Component — DataTable + Pagination + Fix Duplicated Search State

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**

- Create: `apps/web/src/features/inventory/fg/issuance/components/table/rekap-columns.tsx`
- Modify: `apps/web/src/features/inventory/fg/issuance/components/rekap.tsx`
- Modify: `apps/web/src/test/inventory/fg/issuance/components/rekap.test.tsx` (create if it doesn't already exist)

**Produces:** Rekap uses the shared `DataTable` (sortable headers, pagination controls) instead of a raw `<table>`, and its search input is wired to the table-state hook's debounced `search`/`setSearch` instead of a second, un-debounced local `useState` that raced the URL state. Finding #17.

- [ ] Create `apps/web/src/features/inventory/fg/issuance/components/table/rekap-columns.tsx`, mirroring `table/columns.tsx`'s structure but for the pivot shape:

  ```tsx
  import type { ColumnDef } from "@tanstack/react-table";
  import { SortableHeader } from "@/components/ui/table/sortable";
  import type { RekapItemDTO } from "@erp/shared/inventory/fg/issuance/issuance.schema";

  interface Props {
    channelCols: Array<[code: string, name: string]>;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
  }

  export const RekapColumns = ({
    channelCols,
    sortBy,
    sortOrder,
    onSort,
  }: Props): ColumnDef<RekapItemDTO>[] => [
    {
      id: "fg_code",
      header: () => (
        <SortableHeader
          label="KODE"
          sortKey="fg_code"
          activeSortBy={sortBy}
          activeSortOrder={sortOrder}
          onSort={onSort}
        />
      ),
      cell: ({ row }) => (
        <span className="font-mono text-[10px] font-bold text-muted-foreground">
          {row.original.fg_code}
        </span>
      ),
    },
    {
      id: "fg_name",
      header: () => (
        <SortableHeader
          label="PRODUK"
          sortKey="fg_name"
          activeSortBy={sortBy}
          activeSortOrder={sortOrder}
          onSort={onSort}
        />
      ),
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="text-sm font-bold text-foreground">
            {row.original.fg_name}
          </span>
          {row.original.fg_size !== null && (
            <span className="text-[9px] text-slate-400">
              {row.original.fg_size} ml
            </span>
          )}
        </div>
      ),
    },
    ...channelCols.map(([code, name]) => ({
      id: `channel_${code}`,
      header: () => (
        <span className="text-[9px] font-black uppercase whitespace-nowrap">
          {name}
        </span>
      ),
      enableSorting: false,
      cell: ({ row }: { row: { original: RekapItemDTO } }) => {
        const qty =
          row.original.channels.find((c) => c.channel_code === code)?.qty ?? 0;
        return <span className="font-mono text-xs">{qty}</span>;
      },
    })),
    {
      id: "total_qty",
      header: () => (
        <SortableHeader
          label="TOTAL"
          sortKey="total_qty"
          activeSortBy={sortBy}
          activeSortOrder={sortOrder}
          onSort={onSort}
        />
      ),
      cell: ({ row }) => (
        <span className="font-mono font-bold text-sm text-foreground">
          {row.original.total_qty}
        </span>
      ),
    },
  ];
  ```

- [ ] Rewrite `apps/web/src/features/inventory/fg/issuance/components/rekap.tsx`: remove the local `const [searchInput, setSearchInput] = useState("")` (line 37) and its manual `onChange` handler (lines 99-102), replacing them with `table.search`/`table.setSearch` (same pattern as `IssuanceList`); replace the raw `<table>` block with `DataTable` + `RekapColumns`:

  ```tsx
  import { useMemo } from "react";
  import { ChevronLeft, Download, FilterX, Search } from "lucide-react";
  import { useNavigate } from "@tanstack/react-router";
  import { usePageTitle } from "@/components/providers/page-title";
  import { Card, CardHeader, CardContent } from "@/components/ui/card";
  import { Button } from "@/components/ui/button";
  import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
  } from "@/components/ui/input-group";
  import { MonthPicker } from "@/components/ui/form/month-picker";
  import { DataTable } from "@/components/ui/table/data";
  import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
  import { Can } from "@/components/auth/can";
  import { PERMISSIONS } from "@/shared/permissions";
  import { cn } from "@/lib/utils";
  import {
    useIssuanceRekapQuery,
    useIssuanceRekapTableState,
    useActionIssuance,
  } from "../use.issuance";
  import { RekapColumns } from "./table/rekap-columns";
  import type { RekapItemDTO } from "@erp/shared/inventory/fg/issuance/issuance.schema";

  function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  export function IssuanceRekap() {
    usePageTitle("Rekap Pengeluaran FG");
    const navigate = useNavigate();
    const table = useIssuanceRekapTableState();
    const { data, meta, isLoading, isFetching } = useIssuanceRekapQuery(
      table.queryParams,
    );
    const { exportRekapCsv } = useActionIssuance();

    const channelCols = useMemo<Array<[string, string]>>(() => {
      const map = new Map<string, string>();
      for (const row of data as RekapItemDTO[]) {
        for (const c of row.channels) map.set(c.channel_code, c.channel_name);
      }
      return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    }, [data]);

    const columns = useMemo(
      () =>
        RekapColumns({
          channelCols,
          sortBy: table.sortBy,
          sortOrder: table.sortOrder,
          onSort: table.onSort,
        }),
      [channelCols, table.sortBy, table.sortOrder, table.onSort],
    );

    const onExport = () => {
      exportRekapCsv.mutate(table.queryParams, {
        onSuccess: (blob) =>
          downloadBlob(
            blob,
            `rekap-pengeluaran-fg-${table.queryParams.year}-${table.queryParams.month}.csv`,
          ),
      });
    };

    const isTableLoading = isLoading || isFetching;

    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              navigate({
                to: "/inventory/fg/issuance",
                search: {
                  page: 1,
                  take: 10,
                  sortBy: "total_qty",
                  sortOrder: "desc",
                },
              })
            }
            className="font-bold text-slate-500 hover:bg-slate-100 rounded-md"
          >
            <ChevronLeft className="h-4 w-4 mr-1" /> Kembali
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
              Rekap Pengeluaran FG
            </h1>
            <p className="text-sm text-muted-foreground font-medium">
              Pivot QTY per channel untuk satu periode.
            </p>
          </div>
        </div>

        <Card className="rounded-md border-border shadow-none">
          <CardHeader className="space-y-3 p-4 md:p-6">
            <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
              <div className="flex items-center gap-3">
                <div className="w-56">
                  <MonthPicker
                    value={{
                      month: table.queryParams.month,
                      year: table.queryParams.year,
                    }}
                    onChange={({ month, year }) => table.setPeriod(year, month)}
                  />
                </div>
                <InputGroup className="w-full md:w-64 bg-white">
                  <InputGroupAddon>
                    <Search className="h-4 w-4 text-slate-400" />
                  </InputGroupAddon>
                  <InputGroupInput
                    placeholder="Cari nama produk..."
                    value={table.search}
                    className="h-9 text-xs font-medium"
                    onChange={(e) => table.setSearch(e.target.value)}
                  />
                </InputGroup>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn("h-9", !table.hasActiveFilters && "invisible")}
                  onClick={table.resetFilters}
                >
                  <FilterX className="h-4 w-4" />
                </Button>
                <Can perm={PERMISSIONS.inventory.fgIssuanceExport}>
                  <Button
                    variant="outline"
                    size="sm"
                    className="font-bold"
                    onClick={onExport}
                    disabled={exportRekapCsv.isPending}
                  >
                    <Download className="h-4 w-4 mr-1" />{" "}
                    {exportRekapCsv.isPending ? "Mengekspor..." : "Export"}
                  </Button>
                </Can>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-6 border-t border-border">
            {isTableLoading ? (
              <div className="p-6">
                <TableSkeleton />
              </div>
            ) : (
              <DataTable
                tableId="fg-issuance-rekap-table"
                columns={columns}
                data={data}
                page={table.queryParams.page || 1}
                pageSize={table.queryParams.take || 25}
                total={meta?.total ?? 0}
                onPageChange={table.setPage}
                onPageSizeChange={table.setPageSize}
                getRowId={(row: RekapItemDTO) => row.fg_slug}
              />
            )}
          </CardContent>
        </Card>
      </div>
    );
  }
  ```

- [ ] Create `apps/web/src/test/inventory/fg/issuance/components/rekap.test.tsx`, following the exact hook-mocking harness already used by `apps/web/src/test/inventory/fg/issuance/components/index.test.tsx` (mock `use.issuance` hooks + `@tanstack/react-router`'s `Link`/`useNavigate` directly, render with plain RTL `render` — no live `QueryClientProvider`/`RouterProvider` needed since every hook is mocked):

  ```tsx
  /** @vitest-environment jsdom */
  import React from "react";
  import { describe, test, expect, vi, beforeEach } from "vitest";
  import { render, screen } from "@testing-library/react";

  vi.mock("@/features/inventory/fg/issuance/use.issuance", () => ({
    useIssuanceRekapQuery: vi.fn(),
    useIssuanceRekapTableState: vi.fn(),
    useActionIssuance: vi.fn(),
  }));

  vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => vi.fn(),
  }));

  import { IssuanceRekap } from "@/features/inventory/fg/issuance/components/rekap";
  import * as hooks from "@/features/inventory/fg/issuance/use.issuance";

  const sampleRow = {
    fg_slug: "fg-1",
    fg_code: "FG-1",
    fg_name: "Product 1",
    fg_size: null,
    channels: [{ channel_code: "ONLINE", channel_name: "Online", qty: 5 }],
    total_qty: 5,
    locked_at: null,
    locked_by: null,
  };

  describe("IssuanceRekap", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(hooks.useIssuanceRekapQuery).mockReturnValue({
        data: [sampleRow],
        meta: {
          items: [sampleRow],
          total: 42,
          page: 1,
          take: 25,
          year: 2026,
          month: 7,
        },
        isLoading: false,
        isFetching: false,
        isError: false,
        refetch: vi.fn(),
      } as never);
      vi.mocked(hooks.useIssuanceRekapTableState).mockReturnValue({
        search: "",
        setSearch: vi.fn(),
        sortBy: "total_qty",
        sortOrder: "desc",
        onSort: vi.fn(),
        queryParams: {
          year: 2026,
          month: 7,
          page: 1,
          take: 25,
          sortBy: "total_qty",
          sortOrder: "desc",
        },
        patch: vi.fn(),
        setPage: vi.fn(),
        setPageSize: vi.fn(),
        setPeriod: vi.fn(),
        resetFilters: vi.fn(),
        hasActiveFilters: false,
      } as never);
      vi.mocked(hooks.useActionIssuance).mockReturnValue({
        lock: { mutate: vi.fn(), isPending: false } as never,
        exportCsv: { mutate: vi.fn(), isPending: false } as never,
        exportRekapCsv: { mutate: vi.fn(), isPending: false } as never,
      });
    });

    test("renders exactly one search input, not a duplicated local + hook-bound pair", () => {
      render(<IssuanceRekap />);
      expect(
        screen.getAllByPlaceholderText("Cari nama produk..."),
      ).toHaveLength(1);
    });

    test("renders the total count for pagination", () => {
      render(<IssuanceRekap />);
      expect(screen.getByText(/42/)).toBeTruthy();
    });

    test("renders the pivoted channel column from the rekap data", () => {
      render(<IssuanceRekap />);
      expect(screen.getByText("Online")).toBeTruthy();
    });
  });
  ```

- [ ] Run `cd apps/web && bunx vitest run src/test/inventory/fg/issuance` — GREEN.
- [ ] Run `cd apps/web && bunx tsc --noEmit` — GREEN.
- [ ] Commit: `fix(fg-issuance): rekap uses DataTable with pagination, single search source`

---

### Task 14: List View — Date-Range Filter Control

**REQUIRED SKILL:** `frontend-query-hooks` (hook additions) + `frontend-ui-design` (UI)

**Files:**

- Modify: `apps/web/src/features/inventory/fg/issuance/use.issuance.ts`
- Modify: `apps/web/src/features/inventory/fg/issuance/components/index.tsx`

**Produces:** The list view gets a start/end month-year range control wired to `start_month`/`start_year`/`end_month`/`end_year` — currently present in the query schema and the table-state hook's `queryParams`, but with no UI to set them. Finding #19.

- [ ] Add period setters and a reset of the period fields to `useIssuanceTableState` in `apps/web/src/features/inventory/fg/issuance/use.issuance.ts`. In the returned object (around line 153-167), add:
  ```ts
  setStartPeriod: (year: number, month: number) => patch({ start_year: year, start_month: month, page: 1 }),
  setEndPeriod: (year: number, month: number) => patch({ end_year: year, end_month: month, page: 1 }),
  ```
  Update `resetFilters` to also clear the period fields:
  ```ts
  const resetFilters = () => {
    setSearchInput("");
    patch({
      search: undefined,
      channel_code: undefined,
      fg_slug: undefined,
      start_year: undefined,
      start_month: undefined,
      end_year: undefined,
      end_month: undefined,
      page: 1,
    });
  };
  ```
  Update `hasActiveFilters` to include the period fields:
  ```ts
  hasActiveFilters: !!searchInput || !!search.channel_code || !!search.fg_slug
      || !!search.start_year || !!search.start_month || !!search.end_year || !!search.end_month,
  ```
- [ ] In `apps/web/src/features/inventory/fg/issuance/components/index.tsx`, add a client-side default-range helper (display-only — the backend already applies its own 6-month default when these fields are absent from the query) and two `MonthPicker`s in the card header, next to the channel filter:
  ```tsx
  function defaultListRange(): {
    start: { year: number; month: number };
    end: { year: number; month: number };
  } {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const start = new Date(end.getFullYear(), end.getMonth() - 6, 1);
    return {
      start: { year: start.getFullYear(), month: start.getMonth() + 1 },
      end: { year: end.getFullYear(), month: end.getMonth() + 1 },
    };
  }
  ```
  Inside `IssuanceList`, derive the picker values and add the controls next to the existing `SelectFilter` in the header row:
  ```tsx
  const fallbackRange = useMemo(defaultListRange, []);
  const startValue = {
    year: table.queryParams.start_year ?? fallbackRange.start.year,
    month: table.queryParams.start_month ?? fallbackRange.start.month,
  };
  const endValue = {
    year: table.queryParams.end_year ?? fallbackRange.end.year,
    month: table.queryParams.end_month ?? fallbackRange.end.month,
  };
  ```
  ```tsx
  <div className="flex items-center gap-2">
    <MonthPicker
      value={startValue}
      onChange={({ year, month }) => table.setStartPeriod(year, month)}
      placeholder="Dari Bulan"
      className="w-36"
    />
    <span className="text-xs text-slate-400">s/d</span>
    <MonthPicker
      value={endValue}
      onChange={({ year, month }) => table.setEndPeriod(year, month)}
      placeholder="Sampai Bulan"
      className="w-36"
    />
    <SelectFilter
      value={table.channel_code ?? ""}
      onChange={(v) => table.setChannel(v ? String(v) : undefined)}
      options={channelOptions}
      placeholder="Semua Channel"
      className="h-9 text-xs"
    />
    <Button
      variant="ghost"
      size="sm"
      className={cn("h-9", !table.hasActiveFilters && "invisible")}
      onClick={table.resetFilters}
    >
      <FilterX className="h-4 w-4" />
    </Button>
  </div>
  ```
  Add the `MonthPicker` import: `import { MonthPicker } from "@/components/ui/form/month-picker";`
- [ ] Run `cd apps/web && bunx tsc --noEmit` — GREEN.
- [ ] Run `cd apps/web && bunx vitest run src/test/inventory/fg/issuance` — GREEN.
- [ ] Manually verify (Task 17): changing the start/end month pickers updates the URL search params and refetches the list.
- [ ] Commit: `feat(fg-issuance): add date-range filter control to list view`

---

### Task 15: Frontend Import — Schema + Service + Queries + Hooks

**REQUIRED SKILL:** `frontend-schema-dto` + `frontend-service` + `frontend-query-hooks`

**Files:**

- Create: `apps/web/src/features/inventory/fg/issuance/import/import.schema.ts`
- Create: `apps/web/src/features/inventory/fg/issuance/import/import.service.ts`
- Create: `apps/web/src/features/inventory/fg/issuance/import/import.queries.ts`
- Create: `apps/web/src/features/inventory/fg/issuance/import/use.import.ts`
- Create: `apps/web/src/test/inventory/fg/issuance/import/import.service.test.ts`
- Create: `apps/web/src/test/inventory/fg/issuance/import/use.import.test.tsx`

**Produces:** The data layer for the import workflow that Task 10 of the original plan never built. Finding #1 (partial — data layer; components in Task 16). Depends on: nothing new — the BE import endpoints already exist and are unchanged by this plan.

- [ ] Create `apps/web/src/features/inventory/fg/issuance/import/import.schema.ts` (names verified against `packages/shared/src/inventory/fg/issuance/import/import.schema.ts:21,26,43,50,72`):
  ```ts
  export type {
    ResponseFGIssuanceImportPreviewDTO,
    ResponseEnqueueFGIssuanceImportDTO,
    ResponseFGIssuanceImportStatusDTO,
    RequestExecuteFGIssuanceImportDTO,
    ParamFGIssuanceImportDTO,
  } from "@erp/shared/inventory/fg/issuance/import/import.schema";
  ```
- [ ] Write a failing test in `apps/web/src/test/inventory/fg/issuance/import/import.service.test.ts` (mirrors `apps/web/src/features/inventory/fg/stock/import/import.service.ts`'s existing sibling pattern — `apiFetch` takes `{ formData }` for multipart and `{ method: "POST", json }` for JSON POST, confirmed in `apps/web/src/lib/api.ts:102,121`):

  ```ts
  import { describe, it, expect, vi, beforeEach } from "vitest";

  vi.mock("@/lib/api", async () => {
    const actual = await vi.importActual("@/lib/api");
    return { ...actual, apiFetch: vi.fn() };
  });

  import { apiFetch } from "@/lib/api";
  import * as importService from "@/features/inventory/fg/issuance/import/import.service";

  const apiFetchMock = vi.mocked(apiFetch);

  beforeEach(() => vi.clearAllMocks());

  describe("fg issuance import.service", () => {
    it("POSTs a multipart file to /import/preview", async () => {
      apiFetchMock.mockResolvedValueOnce({
        import_id: "x",
        total: 1,
        valid: 1,
        invalid: 0,
        created_at: 0,
        rows: [],
      } as never);
      const file = new File(["CODE,QTY\nFG-001,10"], "import.csv", {
        type: "text/csv",
      });
      await importService.preview(file);
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/inventory/fg/issuance/import/preview",
        expect.objectContaining({
          method: "POST",
          formData: expect.any(FormData),
        }),
      );
    });

    it("GETs /import/preview/:id", async () => {
      apiFetchMock.mockResolvedValueOnce({
        import_id: "x",
        total: 0,
        valid: 0,
        invalid: 0,
        created_at: 0,
        rows: [],
      } as never);
      await importService.getPreview("x");
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/inventory/fg/issuance/import/preview/x",
      );
    });

    it("POSTs /import/execute with the body", async () => {
      apiFetchMock.mockResolvedValueOnce({
        import_id: "x",
        jobId: "x",
        state: "queued",
      } as never);
      await importService.execute({
        import_id: "x",
        year: 2026,
        month: 7,
        channel_code: "ALL",
      });
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/inventory/fg/issuance/import/execute",
        {
          method: "POST",
          json: { import_id: "x", year: 2026, month: 7, channel_code: "ALL" },
        },
      );
    });

    it("GETs /import/status/:id", async () => {
      apiFetchMock.mockResolvedValueOnce({
        import_id: "x",
        state: "completed",
        progress: 100,
      } as never);
      await importService.getStatus("x");
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/inventory/fg/issuance/import/status/x",
      );
    });
  });
  ```

  Run — RED (`import.service.ts` doesn't exist yet).

- [ ] Create `apps/web/src/features/inventory/fg/issuance/import/import.service.ts` (1:1 with the `fg/stock/import` sibling's pattern):

  ```ts
  import { apiFetch } from "@/lib/api";
  import type {
    ResponseFGIssuanceImportPreviewDTO,
    ResponseEnqueueFGIssuanceImportDTO,
    ResponseFGIssuanceImportStatusDTO,
    RequestExecuteFGIssuanceImportDTO,
  } from "./import.schema";

  const BASE = "/inventory/fg/issuance/import";

  export const preview = (
    file: File,
  ): Promise<ResponseFGIssuanceImportPreviewDTO> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
  };

  export const getPreview = (
    importId: string,
  ): Promise<ResponseFGIssuanceImportPreviewDTO> =>
    apiFetch(`${BASE}/preview/${importId}`);

  export const execute = (
    body: RequestExecuteFGIssuanceImportDTO,
  ): Promise<ResponseEnqueueFGIssuanceImportDTO> =>
    apiFetch(`${BASE}/execute`, { method: "POST", json: body });

  export const getStatus = (
    importId: string,
  ): Promise<ResponseFGIssuanceImportStatusDTO> =>
    apiFetch(`${BASE}/status/${importId}`);
  ```

- [ ] Run the service test — GREEN.
- [ ] Create `apps/web/src/features/inventory/fg/issuance/import/import.queries.ts`. Only `status` is wired into a queryOptions factory — the preview flow keeps the response from the `preview()` mutation in local component state (Task 16) rather than refetching via `GET /import/preview/:id`, so `getPreview` stays a plain service export (correct per the API contract) without an unused `queryOptions` wrapper around it (would be dead code — nothing calls it):

  ```ts
  import { queryOptions } from "@tanstack/react-query";
  import * as importService from "./import.service";

  export const IMPORT_QUERY_ROOT = [
    "inventory",
    "fg",
    "issuance",
    "import",
  ] as const;

  export const importQueries = {
    status: (importId: string) =>
      queryOptions({
        queryKey: [...IMPORT_QUERY_ROOT, "status", importId],
        queryFn: () => importService.getStatus(importId),
      }),
  };
  ```

- [ ] Write a failing test in `apps/web/src/test/inventory/fg/issuance/import/use.import.test.tsx`:

  ```tsx
  /** @vitest-environment jsdom */
  import { afterEach, describe, expect, it, vi } from "vitest";
  import { renderHook, waitFor } from "@testing-library/react";
  import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
  import { Provider as JotaiProvider } from "jotai";
  import { createStore } from "jotai/vanilla";
  import type { ReactNode } from "react";

  vi.mock("@/features/inventory/fg/issuance/import/import.service", () => ({
    preview: vi.fn(),
    getPreview: vi.fn(),
    execute: vi.fn(),
    getStatus: vi.fn(),
  }));

  import * as importService from "@/features/inventory/fg/issuance/import/import.service";
  import {
    useFormFGIssuanceImportUpload,
    useFormFGIssuanceImportExecute,
    useFGIssuanceImportStatus,
  } from "@/features/inventory/fg/issuance/import/use.import";

  const previewMock = vi.mocked(importService.preview);
  const executeMock = vi.mocked(importService.execute);
  const getStatusMock = vi.mocked(importService.getStatus);

  function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <JotaiProvider store={store}>{children}</JotaiProvider>
      </QueryClientProvider>
    );
    return { wrapper };
  }

  afterEach(() => vi.clearAllMocks());

  describe("useFormFGIssuanceImportUpload", () => {
    it("calls preview with the selected file", async () => {
      const { wrapper } = makeWrapper();
      previewMock.mockResolvedValueOnce({
        import_id: "x",
        total: 1,
        valid: 1,
        invalid: 0,
        created_at: 0,
        rows: [],
      } as never);
      const { result } = renderHook(() => useFormFGIssuanceImportUpload(), {
        wrapper,
      });
      const file = new File(["CODE,QTY"], "x.csv");
      await result.current.mutateAsync(file);
      expect(previewMock).toHaveBeenCalledWith(file);
    });
  });

  describe("useFormFGIssuanceImportExecute", () => {
    it("calls execute with the body", async () => {
      const { wrapper } = makeWrapper();
      executeMock.mockResolvedValueOnce({
        import_id: "x",
        jobId: "x",
        state: "queued",
      } as never);
      const { result } = renderHook(() => useFormFGIssuanceImportExecute(), {
        wrapper,
      });
      const body = {
        import_id: "x",
        year: 2026,
        month: 7,
        channel_code: "ALL",
      };
      await result.current.mutateAsync(body);
      expect(executeMock).toHaveBeenCalledWith(body);
    });
  });

  describe("useFGIssuanceImportStatus", () => {
    it("does not fetch when importId is undefined", async () => {
      const { wrapper } = makeWrapper();
      const { result } = renderHook(
        () => useFGIssuanceImportStatus(undefined),
        { wrapper },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(getStatusMock).not.toHaveBeenCalled();
    });

    it("fetches status once when importId is a completed job", async () => {
      const { wrapper } = makeWrapper();
      getStatusMock.mockResolvedValueOnce({
        import_id: "x",
        state: "completed",
        progress: 100,
      } as never);
      const { result } = renderHook(() => useFGIssuanceImportStatus("x"), {
        wrapper,
      });
      await waitFor(() => expect(result.current.data?.state).toBe("completed"));
      expect(getStatusMock).toHaveBeenCalledWith("x");
    });
  });
  ```

- [ ] Create `apps/web/src/features/inventory/fg/issuance/import/use.import.ts`:

  ```ts
  import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
  import { useSetAtom } from "jotai";
  import { notificationAtom } from "@/shared/store";
  import type { ApiClientError } from "@/lib/api";
  import * as importService from "./import.service";
  import { importQueries } from "./import.queries";
  import { ISSUANCE_QUERY_ROOT } from "../issuance.queries";
  import type {
    ResponseFGIssuanceImportPreviewDTO,
    ResponseEnqueueFGIssuanceImportDTO,
    RequestExecuteFGIssuanceImportDTO,
  } from "./import.schema";

  export function useFormFGIssuanceImportUpload() {
    return useMutation<
      ResponseFGIssuanceImportPreviewDTO,
      ApiClientError,
      File
    >({
      mutationKey: ["fg-issuance-import", "preview"],
      mutationFn: (file) => importService.preview(file),
    });
  }

  export function useFormFGIssuanceImportExecute() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    return useMutation<
      ResponseEnqueueFGIssuanceImportDTO,
      ApiClientError,
      RequestExecuteFGIssuanceImportDTO
    >({
      mutationKey: ["fg-issuance-import", "execute"],
      mutationFn: (body) => importService.execute(body),
      onSuccess: () => {
        setNotif({
          title: "Import Pengeluaran FG",
          message: "Import telah diantrean",
        });
        qc.invalidateQueries({ queryKey: [...ISSUANCE_QUERY_ROOT] });
      },
    });
  }

  const TERMINAL_STATES = new Set(["completed", "failed", "unknown"]);

  export function useFGIssuanceImportStatus(importId: string | undefined) {
    return useQuery({
      ...(importId
        ? importQueries.status(importId)
        : {
            queryKey: ["fg-issuance-import", "status", "idle"],
            queryFn: () => Promise.resolve(undefined),
          }),
      enabled: !!importId,
      refetchInterval: (query) => {
        const state = query.state.data?.state;
        return state && TERMINAL_STATES.has(state) ? false : 1500;
      },
    });
  }
  ```

- [ ] Run `cd apps/web && bunx vitest run src/test/inventory/fg/issuance/import` — GREEN.
- [ ] Run `cd apps/web && bunx tsc --noEmit` — GREEN.
- [ ] Commit: `feat(fg-issuance): frontend import data layer (schema/service/queries/hooks)`

---

### Task 16: Frontend Import — Route + Components

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**

- Create: `apps/web/src/app/(application)/inventory/fg/issuance/import/index.tsx`
- Create: `apps/web/src/features/inventory/fg/issuance/import/components/upload-panel.tsx`
- Create: `apps/web/src/features/inventory/fg/issuance/import/components/preview-table.tsx`
- Create: `apps/web/src/features/inventory/fg/issuance/import/components/progress-panel.tsx`
- Create: `apps/web/src/features/inventory/fg/issuance/import/components/index.tsx`
- Create: `apps/web/src/test/inventory/fg/issuance/import/components/index.test.tsx`

**Produces:** The route + UI closing out finding #1: multipart CSV upload → preview table → execute with period/channel picker → progress polling → result summary, gated by `inventory:fg-issuance:import`. Depends on Task 15 (data layer).

- [ ] Create `apps/web/src/features/inventory/fg/issuance/import/components/upload-panel.tsx` — file picker + drag target, calls `useFormFGIssuanceImportUpload().mutate(file)` on selection, shows a spinner while pending, surfaces `ApiClientError` messages (e.g. `PAYLOAD_TOO_LARGE`, empty-file 400) via the existing notification/error atom pattern used elsewhere in the module:

  ```tsx
  import { useRef } from "react";
  import { Upload, Loader2 } from "lucide-react";
  import { Button } from "@/components/ui/button";
  import { Card, CardContent } from "@/components/ui/card";
  import { useFormFGIssuanceImportUpload } from "../use.import";
  import type { ResponseFGIssuanceImportPreviewDTO } from "../import.schema";

  interface Props {
    onPreview: (data: ResponseFGIssuanceImportPreviewDTO) => void;
  }

  export function UploadPanel({ onPreview }: Props) {
    const inputRef = useRef<HTMLInputElement>(null);
    const upload = useFormFGIssuanceImportUpload();

    const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      upload.mutate(file, { onSuccess: onPreview });
    };

    return (
      <Card className="rounded-md border-border border-dashed shadow-none">
        <CardContent className="flex flex-col items-center justify-center gap-3 py-12">
          <Upload className="h-8 w-8 text-slate-300" />
          <p className="text-sm font-medium text-muted-foreground">
            Unggah file CSV (CODE, QTY)
          </p>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={onFileChange}
          />
          <Button
            size="sm"
            className="font-bold"
            disabled={upload.isPending}
            onClick={() => inputRef.current?.click()}
          >
            {upload.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : null}
            Pilih File
          </Button>
          {upload.isError && (
            <p className="text-xs text-destructive">{upload.error.message}</p>
          )}
        </CardContent>
      </Card>
    );
  }
  ```

- [ ] Create `apps/web/src/features/inventory/fg/issuance/import/components/preview-table.tsx` — renders `rows` from the preview response (code, qty, errors), a valid/invalid summary, and an execute form (period picker + channel select, reusing `MonthPicker`/`SelectFilter`/`useActiveChannels` from the parent `issuance` feature):

  ```tsx
  import { useState } from "react";
  import { Loader2, PlayCircle } from "lucide-react";
  import { Button } from "@/components/ui/button";
  import { Card, CardContent, CardHeader } from "@/components/ui/card";
  import { MonthPicker } from "@/components/ui/form/month-picker";
  import { SelectFilter } from "@/components/ui/form/select";
  import { useActiveChannels } from "../../use.issuance";
  import { useFormFGIssuanceImportExecute } from "../use.import";
  import type { ResponseFGIssuanceImportPreviewDTO } from "../import.schema";

  interface Props {
    preview: ResponseFGIssuanceImportPreviewDTO;
    onExecuted: (importId: string) => void;
  }

  export function PreviewTable({ preview, onExecuted }: Props) {
    const { options: channels } = useActiveChannels();
    const execute = useFormFGIssuanceImportExecute();
    const now = new Date();
    const [period, setPeriod] = useState({
      year: now.getFullYear(),
      month: now.getMonth() + 1,
    });
    const [channelCode, setChannelCode] = useState("ALL");

    const onExecute = () => {
      execute.mutate(
        {
          import_id: preview.import_id,
          year: period.year,
          month: period.month,
          channel_code: channelCode,
        },
        { onSuccess: (data) => onExecuted(data.import_id) },
      );
    };

    return (
      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="p-4 md:p-6">
          <p className="text-sm font-bold">
            {preview.valid} baris valid, {preview.invalid} baris tidak valid
            dari {preview.total} total
          </p>
        </CardHeader>
        <CardContent className="p-6 border-t border-border flex flex-col gap-4">
          <div className="max-h-72 overflow-auto border border-border rounded-md">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-border">
                  <th className="text-left px-3 py-2 text-[9px] font-black uppercase">
                    CODE
                  </th>
                  <th className="text-right px-3 py-2 text-[9px] font-black uppercase">
                    QTY
                  </th>
                  <th className="text-left px-3 py-2 text-[9px] font-black uppercase">
                    ERRORS
                  </th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row, i) => (
                  <tr
                    key={`${row.code}-${i}`}
                    className="border-b border-border"
                  >
                    <td className="px-3 py-1.5 font-mono">{row.code}</td>
                    <td className="px-3 py-1.5 text-right font-mono">
                      {row.qty}
                    </td>
                    <td className="px-3 py-1.5 text-destructive">
                      {row.errors.join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center gap-2">
            <MonthPicker value={period} onChange={setPeriod} className="w-40" />
            <SelectFilter
              value={channelCode}
              onChange={(v) => setChannelCode(String(v))}
              options={channels}
              className="w-40"
            />
            <Button
              size="sm"
              className="font-bold"
              disabled={preview.valid === 0 || execute.isPending}
              onClick={onExecute}
            >
              {execute.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <PlayCircle className="mr-2 h-4 w-4" />
              )}
              Jalankan Import
            </Button>
          </div>
          {execute.isError && (
            <p className="text-xs text-destructive">{execute.error.message}</p>
          )}
        </CardContent>
      </Card>
    );
  }
  ```

- [ ] Create `apps/web/src/features/inventory/fg/issuance/import/components/progress-panel.tsx` — polls status via `useFGIssuanceImportStatus`, shows a progress bar and the final result/failure message (the sanitized `"IMPORT_FAILED"` code from Task 6 — the panel shows a generic "Import gagal, hubungi admin jika berulang" message, not the raw code):

  ```tsx
  import { CheckCircle2, Loader2, XCircle } from "lucide-react";
  import { Card, CardContent } from "@/components/ui/card";
  import { useFGIssuanceImportStatus } from "../use.import";

  interface Props {
    importId: string;
  }

  export function ProgressPanel({ importId }: Props) {
    const { data } = useFGIssuanceImportStatus(importId);
    if (!data) return null;

    return (
      <Card className="rounded-md border-border shadow-none">
        <CardContent className="p-6 flex flex-col gap-3">
          {data.state === "completed" ? (
            <div className="flex items-center gap-2 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
              <span className="text-sm font-bold">Import selesai</span>
            </div>
          ) : data.state === "failed" ? (
            <div className="flex items-center gap-2 text-destructive">
              <XCircle className="h-5 w-5" />
              <span className="text-sm font-bold">
                Import gagal, hubungi admin jika berulang
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm font-bold">
                Memproses... {data.progress}%
              </span>
            </div>
          )}
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${data.progress}%` }}
            />
          </div>
          {data.result && (
            <p className="text-xs text-muted-foreground">
              Diterapkan: {data.result.applied}, Dilewati: {data.result.skipped}
            </p>
          )}
        </CardContent>
      </Card>
    );
  }
  ```

  (`applied`/`skipped`/`warnings` field names verified against `ResponseFGIssuanceImportResultSchema` at `packages/shared/src/inventory/fg/issuance/import/import.schema.ts:52-62`.)

- [ ] Create `apps/web/src/features/inventory/fg/issuance/import/components/index.tsx` orchestrating the 3-stage flow:

  ```tsx
  import { useState } from "react";
  import { usePageTitle } from "@/components/providers/page-title";
  import { UploadPanel } from "./upload-panel";
  import { PreviewTable } from "./preview-table";
  import { ProgressPanel } from "./progress-panel";
  import type { ResponseFGIssuanceImportPreviewDTO } from "../import.schema";

  export function IssuanceImport() {
    usePageTitle("Import Pengeluaran FG");
    const [preview, setPreview] =
      useState<ResponseFGIssuanceImportPreviewDTO | null>(null);
    const [importId, setImportId] = useState<string | null>(null);

    return (
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight uppercase">
            Import Pengeluaran FG
          </h1>
          <p className="text-sm text-muted-foreground font-medium">
            Unggah CSV, tinjau preview, lalu jalankan import.
          </p>
        </div>
        {!preview && <UploadPanel onPreview={setPreview} />}
        {preview && !importId && (
          <PreviewTable preview={preview} onExecuted={setImportId} />
        )}
        {importId && <ProgressPanel importId={importId} />}
      </div>
    );
  }
  ```

- [ ] Create the route `apps/web/src/app/(application)/inventory/fg/issuance/import/index.tsx`:

  ```tsx
  import { createFileRoute } from "@tanstack/react-router";
  import { IssuanceImport } from "@/features/inventory/fg/issuance/import/components";
  import { requirePermission } from "@/features/auth/require-permission";
  import { PERMISSIONS } from "@/shared/permissions";

  export const Route = createFileRoute(
    "/(application)/inventory/fg/issuance/import/",
  )({
    beforeLoad: ({ context }) =>
      requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceImport),
    component: () => <IssuanceImport />,
  });
  ```

  (`PERMISSIONS.inventory.fgIssuanceImport` → key `"inventory:fg-issuance:import"`, verified at `packages/shared/src/rbac/permissions.ts:50`.)

- [ ] Add an "Import" entry button in `apps/web/src/features/inventory/fg/issuance/components/index.tsx`'s header (next to the existing "Rekap Pivot"/"Channel" links), gated by `<Can perm={PERMISSIONS.inventory.fgIssuanceImport}>`:
  ```tsx
  <Can perm={PERMISSIONS.inventory.fgIssuanceImport}>
    <Button
      variant="ghost"
      size="sm"
      asChild
      className="font-bold text-slate-500 hover:bg-slate-100 rounded-md"
    >
      <Link to="/inventory/fg/issuance/import">Import CSV</Link>
    </Button>
  </Can>
  ```
- [ ] Create `apps/web/src/test/inventory/fg/issuance/import/components/index.test.tsx`:

  ```tsx
  /** @vitest-environment jsdom */
  import { describe, test, expect, vi, beforeEach } from "vitest";
  import { render, screen, fireEvent, waitFor } from "@testing-library/react";

  vi.mock("@/features/inventory/fg/issuance/import/use.import", () => ({
    useFormFGIssuanceImportUpload: vi.fn(),
    useFormFGIssuanceImportExecute: vi.fn(),
    useFGIssuanceImportStatus: vi.fn(),
  }));

  vi.mock("@/features/inventory/fg/issuance/use.issuance", () => ({
    useActiveChannels: () => ({
      options: [{ value: "ALL", label: "ALL" }],
      isLoading: false,
    }),
  }));

  import { IssuanceImport } from "@/features/inventory/fg/issuance/import/components";
  import * as hooks from "@/features/inventory/fg/issuance/import/use.import";

  const previewResult = {
    import_id: "job-1",
    total: 1,
    valid: 1,
    invalid: 0,
    created_at: 0,
    rows: [{ code: "FG-001", qty: 10, errors: [] }],
  };

  describe("IssuanceImport", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
        data: undefined,
      } as never);
    });

    test("shows the upload panel first", () => {
      vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
        mutate: vi.fn(),
        isPending: false,
        isError: false,
      } as never);
      vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
        mutate: vi.fn(),
        isPending: false,
        isError: false,
      } as never);
      render(<IssuanceImport />);
      expect(screen.getByText("Pilih File")).toBeTruthy();
    });

    test("transitions to the preview table after a successful upload", async () => {
      const uploadMutate = vi.fn((_file, opts) =>
        opts.onSuccess(previewResult),
      );
      vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
        mutate: uploadMutate,
        isPending: false,
        isError: false,
      } as never);
      vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
        mutate: vi.fn(),
        isPending: false,
        isError: false,
      } as never);
      render(<IssuanceImport />);
      const file = new File(["CODE,QTY\nFG-001,10"], "x.csv", {
        type: "text/csv",
      });
      const input = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() =>
        expect(screen.getByText(/1 baris valid/)).toBeTruthy(),
      );
    });

    test("transitions to the progress panel after execute succeeds", async () => {
      const uploadMutate = vi.fn((_file, opts) =>
        opts.onSuccess(previewResult),
      );
      const executeMutate = vi.fn((_body, opts) =>
        opts.onSuccess({ import_id: "job-1", jobId: "job-1", state: "queued" }),
      );
      vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
        mutate: uploadMutate,
        isPending: false,
        isError: false,
      } as never);
      vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
        mutate: executeMutate,
        isPending: false,
        isError: false,
      } as never);
      vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
        data: { import_id: "job-1", state: "active", progress: 40 },
      } as never);
      render(<IssuanceImport />);
      const file = new File(["CODE,QTY\nFG-001,10"], "x.csv", {
        type: "text/csv",
      });
      const input = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => screen.getByText("Jalankan Import"));
      fireEvent.click(screen.getByText("Jalankan Import"));
      await waitFor(() => expect(screen.getByText(/Memproses/)).toBeTruthy());
    });
  });
  ```

- [ ] Run `cd apps/web && bunx vitest run src/test/inventory/fg/issuance` — GREEN.
- [ ] Run `cd apps/web && bunx tsc --noEmit && bun run build` — GREEN.
- [ ] Manually verify (Task 17): run the app, upload a real CSV against a running BE + worker, confirm preview → execute → progress → completed round-trips end to end.
- [ ] Commit: `feat(fg-issuance): frontend import route + upload/preview/progress components`

---

### Task 17: Final Gate

**Files:** none (verification only)

- [ ] Run `cd apps/api && bun run gate` — GREEN (conventions, architecture tests, typecheck, full test suite).
- [ ] Run `cd apps/web && bun run test && bun run build` — GREEN.
- [ ] Run `bunx tsc --noEmit` at the repo root if a root script exists, else confirm both `apps/api`/`apps/web` typecheck steps above already covered it.
- [ ] Run `git status` — confirm every file touched across Tasks 1-16 is tracked and staged for review (the original branch review's blocker "commit seluruh frontend files yang saat ini masih untracked" — the `.tsx`/`.ts` files under `apps/web/src/app/(application)/inventory/fg/issuance/` and `apps/web/src/features/inventory/fg/issuance/` already shown as `??` in `git status` at the start of this plan must be `git add`-ed alongside this plan's new import sub-module files).
- [ ] Run `git diff --check` — GREEN (no whitespace conflicts).
- [ ] Manually start the app (`bun run dev` in both `apps/api` and `apps/web`, plus `bun run worker:dev` in `apps/api` for the import pipeline) and walk the golden path once: list → filter by date range → edit via dialog (confirms Task 10's context fix) → lock → export → rekap (confirms Task 13's DataTable) → channel manage → import CSV (confirms Task 16) end to end.
- [ ] Invoke `superpowers:requesting-code-review` (or `/code-review`) for an independent pass over the full remediation diff.
- [ ] Address any findings from that review; re-run the two gate commands above until green.
- [ ] Commit any final fixups, then open the PR to `dev` (per `finishing-a-development-branch`), referencing this plan and the original branch review it closes out.

---

## Release Gates

- [ ] Commit only reviewed exact-scope files
- [ ] Push to `feature/fg-issuance`
- [ ] Open PR to `dev`
- [ ] Require GitHub checks PASS
- [ ] Merge, migration, promote, deploy, QA each require separate approval
