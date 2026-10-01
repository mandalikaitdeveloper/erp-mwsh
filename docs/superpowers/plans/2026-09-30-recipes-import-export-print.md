# Recipes Import, Export, Print, and Split Lists Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memisahkan FG dengan/tanpa resep, menampilkan detail RM melalui collapse, dan menyediakan import CSV dua mode, export CSV, serta cetak/simpan PDF.

**Architecture (current):** Kontrak shared menjadi handoff sebelum consumer BE/FE. Import memproses kelompok FG utuh melalui Redis/BullMQ dengan transaksi item dan Redis result/group state untuk retry/idempotency; tidak ada tabel atau migrasi Prisma khusus import. Export dan print memakai scope/filter yang sama dengan dua tabel. FE memakai DataTable expansion, apiFetch/apiFetchBlob, queryOptions, dan pola wizard existing.

**Tech Stack:** Bun, TypeScript, Hono, Prisma 7/PostgreSQL, Redis/ioredis, BullMQ, Zod 4, csv-parse, TanStack Start/Router/Query, React 19, shadcn, Vitest/RTL, browser print.

---

## Execution Context

- Plan status: approved; execution in progress; one-checkpoint revision authorized.
- Execution mode: `FULL EXECUTION`
- Executor: `INLINE`
- Working directory: `/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN`
- Active branch: `feature/recipes-import-export`
- Base/PR target: `main`; inspected base `1126ad5`.
- Approved spec: `docs/superpowers/specs/2026-09-30-recipes-import-export-print-design.md`, commit `e5eaae3`; original written spec approved; checkpoint revision authorized and included in this review.
- Worktree decision: user declined a separate worktree; continue in-place on the existing feature branch.
- Database/shared handoff: checkpoint commit `c7dd807`; shared contract commit `f73ca66`. Prisma validate/generate and recipe checkpoint migration test passed. The full migration suite exits 1 because two existing Purchase migration tests require their separate disposable database at `127.0.0.1:55439/purchase_hardening_test`; `.env.test` remains unchanged. No consumer code began before the database/shared handoff.
- All commands below run from the stated directory; never override DATABASE_URL/REDIS_DB on the command line.
- User approved the revised spec/plan and selected mode `1 = FULL EXECUTION`, executor `2 = Inline`. No worktree requested.

## Scope and discovered context

This is one cohesive Recipes feature: import/export share one CSV contract;
list/print/export share one definition of recipe presence. Keep one plan with
separate BE and FE tracks rather than independently drifting plans.

Existing reference files inspected:

- `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`: list raw SQL, shared DTO mapper, FG/RM locks, transaction replace, item ordering.
- `packages/shared/src/forecast/recipe/recipe.schema.ts`: quantity bounds and full item response.
- `apps/web/src/features/forecast/recipe/{recipe.service.ts,recipe.queries.ts,use.recipe.ts}`: transport, keys `forecast.recipes`, Forecast RM invalidation.
- `apps/web/src/app/(application)/forecast/recipe.tsx`: flat list route.
- `apps/web/src/components/ui/table/data.tsx`: existing `renderSubComponent`, expanded state; use `getRowId` for stable FG slug keys.
- `apps/web/src/lib/api.ts`: `apiFetchBlob` already exists; never add ad-hoc authenticated fetch.
- Inventory FG import service/controller/route and wizard upload/preview sections; Supplier wizard for visual consistency.
- `apps/api/src/lib/get.file.ts`: currently reports size violations as 400. Recipes must request 413 without changing existing module contracts.
- `apps/api/src/lib/csv.ts`: ParseCSV trims cells and returns through an assertion. Recipes parser needs lossless decoded text handling and bounded strict validation; do not copy that assertion.
- `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`: global queue registry and separate worker.
- `apps/api/src/test/setup.ts`: real `.env.test` DB reset; import cleanup hanya menghapus cache Redis result/group state dan fixture import.
- `docs/conventions/reference-features.md` and `docs/conventions/gotchas.md` are absent. Use the inspected FG/Supplier neighbors and record this limitation; do not invent their content or add unrelated global docs.

## Global Constraints

1. Approved behaviors and exclusions follow the spec. FG scope is non-deleted,
   including Others and existing status values; eligible RM is non-deleted,
   non-Others. No new ACTIVE/FAVOURITE restriction.
2. Match FG CODE and RM BARCODE exactly after decoding/trim; barcode stays a
   string. No name fallback/master creation/restore.
3. Preserve duplicate/identical items, CSV source order, explicit TRUE/FALSE,
   quantity >=0.000001 and <1e12 with <=6 decimals. One invalid item rejects
   its whole FG group; other groups continue.
4. Replace affects uploaded FG only. Append preserves existing items and
   description; empty recipe/new recipe uses CSV description. All descriptions
   in a CSV FG group must agree after normalization.
5. DB → tested shared contract commit → BE/FE parallel fork. Owners serialize
   shared/registry files. FE does not wait for live BE for implementation.
6. Every code task loads its REQUIRED SKILL in full. No any, forced casts,
   unchecked external payloads, z.coerce, service-to-controller imports,
   cross-feature service imports, or nonfunctional static services.
7. R002 audit every mutating handler; R003 multi-write transactions; R004
   sendSuccess for JSON; R006 route default; R007 Prisma error mapping;
   R009 strict conversions; D1 service/bulk-service DB boundary; indexed
   lookup columns; parameterized typed SQL and deterministic lock ordering.
8. FE F001–F007, FS1, FL1–FL3, FN1: direct shared contracts, explicit service. FL1–FL3 remain the schema/service/query boundary checks; pure helper placement is tracked separately as feature-layer ownership.
   returns/useMutation generics, useForm/useAction names, leaf-prefix files,
   queryOptions shared by loader/hook, semantic tokens/shadcn/Poppins,
   components <400 lines (advisory), responsive full-width layout.
9. Import permissions explicitly write on ALL import routes, including GET
   preview/status; list/detail/export/report read; existing mutations write.
   Import owner-scoped at Redis, job and checkpoint access boundaries. No new keys.
10. UI presentation uses visual/browser evidence; backend/shared/FE logic uses
    RED → focused GREEN → refactor → fresh verification. Existing UI tests
    and gates remain mandatory. No placeholder component RED tests.
11. Queue IDs alone do not provide append durability. DB mutation + group
    checkpoint commit together. Job mode/owner/hash immutable, transaction-scoped advisory lock
    prevents two worker attempts applying the same group concurrently. Owner/mode/hash live in Redis/BullMQ, not in a lifecycle table.
12. CSV BOM/CRLF/RFC4180, header SSOT and cap 50k before rendering. Recipe cap
    counts item rows; missing-recipe cap counts FG. Report cap identical.
    Snapshot count/read prevents race overflow. Null barcode stays exported.
13. Print through canonical neutral A4 landscape HTML; escape content;
    open popup synchronously from click, then fetch/write or close on error.
    No PDF server or print app shell.
14. Approval checkpoints follow selected mode and canonical fixed security/
    code-review gates. Follow platform permissions rather than bypass hooks.

## File map and ownership

| Owner | Files | Responsibility |
| --- | --- | --- |
| Controller | this plan, approved spec, verification/security reports, UIT/docs/Postman | lifecycle, evidence, serialized integration |
| Database owner | `apps/api/prisma/schema.prisma`, migration, `src/test/setup.ts`, migration test | single-checkpoint persistence and test cleanup |
| Contract owner | shared recipe/import schemas/tests and BE schema re-exports | one tested contract handoff |
| BE-read owner | recipe.service.ts, `recipe-read.shared.ts`, `recipe-export.service.ts`, export tests | common scopes and bounded report/CSV |
| BE-import owner | import service/schema, `import-parse.shared.ts`, `import-checkpoint.service.ts`, `bulk/bulk.upsert.ts`, queue/worker, import tests | parsing, validation, checkpoints, process lifecycle |
| BE HTTP owner | recipe/import controller/routes, get.file optional size status, queue/worker registries | transport/auth/audit/registration; serialize with other BE writers |
| FE owner | recipe service/query/hooks/search schema, components, import subtree, route entries/tests | two lists, wizard, export/print |

Files named in tasks below are exact. New helper exports below are contracts
to implement, not APIs that already exist. Shared types are defined in Task 3;
backend helpers stay within forecast/recipe. Do not edit other modules.

## Dependency waves

```text
1 baseline → 2 database → 3 tested shared contract COMMIT
                                    ├─ BE: 4 → 5 → 6 → 7 → 8 → 9
                                    └─ FE: 10 → 11 → 12 → 13 → 14
BE HTTP + FE done → 15 contract/docs + integrated browser/Excel
                 ├─ BE: 16 security → 17 testing/quality
                 └─ FE: 18 security → 19 testing/quality
Both review tracks closed → 20 whole-branch review + fresh gates + handoff
```

Tasks 4–9 and 10–14 have disjoint ownership. Tasks 4/5 touch recipe reading;
Tasks 6/7/8 share import state and remain sequential. FE tasks share feature
files and remain sequential. Controller is sole owner of evidence/plan.

### TASK 1: Execution preflight and baseline

**REQUIRED SKILL:** `using-git-worktrees`, `feature-context-load`, `verification-before-completion`

**Owner:** controller. **Depends on:** approved plan, explicit mode/executor.
**Files:** read-only project context and existing test files. No application edits.

- [x] Resolve worktree and branch; read `.agents/prompt-execution.md`, canonical
  workflow and scoped context, keeping completed design/plan gates inherited.
- [x] Check branch/status/base and record SHAs:

```bash
git status --short --branch
git rev-parse HEAD
git merge-base HEAD main
```

- [x] From `packages/shared`, run `bun run gate` — exit 0, 321 tests.
- [x] From `apps/api`, run scoped recipe/RM tests — sandbox connection refused; escalated rerun exit 0, 48 tests. `bun run gate` exit 0.
- [x] From `apps/web`, run recipe tests — exit 0, 39 tests; `bun run check` exit 0.
- [x] Record fresh exit results. API DB/Redis access required escalated rerun due sandbox localhost isolation.

**Verification:** all scoped baseline commands exit 0, or explicit real blocker
recorded. Never mark baseline passing from previous-session evidence.

Baseline SHAs: HEAD `e5eaae351aa84b06daf0dd986536c6f8c6d7b951`; merge-base `main`
`1126ad57725a872c45d90362fd19234ab45d18c6`. Worktree decision inherited:
in-place on `feature/recipes-import-export`.

### TASK 2: One minimal retry checkpoint and additive migration

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`, `backend-testing`

**Owner:** database owner. **Depends on:** Task 1. **Testing:** real DB/migration.
**Files:**
- Modify: `apps/api/prisma/schema.prisma`, `apps/api/src/test/setup.ts`.
- Create: `apps/api/prisma/migrations/20260930010000_add_recipe_import_checkpoints/migration.sql`.
- Create: `apps/api/src/test/migration/recipe-import-checkpoints.test.ts`.

- [x] Write migration test with pg Client and unique temporary schema, apply
  migration once, check composite key and absence of FK to FG/recipe. Test
  insert/checkpoint reuse, outcome/row bounds, unrelated import ID allowed:

```ts
const id = crypto.randomUUID();
await client.query(
  "INSERT INTO fg_recipe_import_checkpoints(import_id,fg_code,outcome,row_count,reasons) VALUES($1,'FG-A','appended',3,'[]')",[id],
);
await expect(client.query(
  "INSERT INTO fg_recipe_import_checkpoints(import_id,fg_code,outcome,row_count,reasons) VALUES($1,'FG-A','appended',3,'[]')",[id],
)).rejects.toThrow();
const foreignKeys = await client.query<{total:number}>(
  "SELECT COUNT(*)::int AS total FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname=$1 AND c.contype='f'",[schemaName],
);
expect(foreignKeys.rows[0]?.total).toBe(0);
```

- [x] Run API `bun test --serial src/test/migration/recipe-import-checkpoints.test.ts`; 2 pass, 0 fail. RED was not observed in this resumed workspace because the test and implementation were already present before this execution.
- [x] Add only this model; no import parent/status/history model:

```prisma
model FGRecipeImportCheckpoint {
  import_id  String   @db.Uuid
  fg_code    String   @db.VarChar(255)
  outcome    String   @db.VarChar(16)
  row_count  Int
  reasons    Json
  created_at DateTime @default(now())

  @@id([import_id, fg_code])
  @@map("fg_recipe_import_checkpoints")
}
```

- [x] Create additive migration with the specified columns/checks; targeted migration test confirms its constraints.

```sql
CREATE TABLE "fg_recipe_import_checkpoints" (
  "import_id" UUID NOT NULL,
  "fg_code" VARCHAR(255) NOT NULL,
  "outcome" VARCHAR(16) NOT NULL,
  "row_count" INTEGER NOT NULL,
  "reasons" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fg_recipe_import_checkpoints_pkey" PRIMARY KEY ("import_id","fg_code"),
  CONSTRAINT "recipe_import_checkpoint_outcome_check"
    CHECK ("outcome" IN ('created','replaced','appended','skipped')),
  CONSTRAINT "recipe_import_checkpoint_rows_check" CHECK ("row_count" > 0)
);
```

- [x] Global test reset adds `await prisma.fGRecipeImportCheckpoint.deleteMany()`
  before recipe/FG reset. Test suites clean captured import IDs, not global
  production-like tables. No master relation; delete recipe/FG does not remove
  processed marker. Composite PK covers import-ID prefix lookups; no extra
  unused timestamp/actor index.
- [x] Run API `bunx prisma validate`, `bunx prisma generate`. Apply additive
  migration on authorized isolated test DB, refusing a URL lacking `_test`
  and never printing credentials:

```bash
bun --env-file=.env.test -e 'const value=process.env.DATABASE_URL; if(!value || !new URL(value).pathname.endsWith("_test")) throw new Error("Isolated test database required"); const p=Bun.spawn(["bunx","prisma","migrate","deploy"],{env:process.env,stdout:"inherit",stderr:"inherit"}); process.exit(await p.exited);'
bun test --serial src/test/migration/recipe-import-checkpoints.test.ts
- `bun run test:migration` attempted: exit 1 (14 pass, 2 failures from guarded Purchase tests requiring `127.0.0.1:55439/purchase_hardening_test`; no guard/config workaround).
```

- [x] Composite PK supports import-ID prefix lookup; no recipe indexes/data changed. `prisma validate` and `prisma generate` exit 0; migration deploy reports no pending migrations; isolated checkpoint migration test passes. Commit: `c7dd807` (`feat(recipe): add minimal import retry checkpoint`).

**Verification:** migration/Prisma/test commands exit0; unique marker rejects
same import–FG twice, different import allowed, no master FKs/no backfill.

**Verification exception:** scoped checkpoint migration and Prisma commands pass;
the full migration suite remains blocked by the unrelated guarded Purchase DB
requirement described above.

### TASK 3: Shared list/report/import contracts, CSV boundary, and handoff

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`, `backend-import-pipeline`, `backend-export-csv`, `module-documentation`

**Owner:** contract owner. **Depends on:** Task 2 evidence.
**Files:**
- Modify: `packages/shared/src/forecast/recipe/recipe.schema.ts`, `recipe.schema.test.ts` at that directory.
- Create: `packages/shared/src/forecast/recipe/import/import.schema.ts`, `import.schema.test.ts` at that directory.
- Create: `apps/api/src/modules/application/forecast/recipe/import/import.schema.ts` (re-export and internal payload schema only).

- [x] Add failing shared tests for required mode, invalid flags/quantities,
  six decimals, leading-zero barcode, headers, report schemas, duplicates,
  missing barcode, and reversible markers:

```ts
test("CSV row preserves barcode and explicit flag", () => {
  const row = FGRecipeImportRowSchema.parse({
    "FG CODE": "FG-A", DESCRIPTION: "", "RM BARCODE": "00123",
    QUANTITY: "0.000001", "USE SIZE CALC": "TRUE",
  });
  expect(row["RM BARCODE"]).toBe("00123");
  expect(row["USE SIZE CALC"]).toBe(true);
  expect(row.QUANTITY).toBe(0.000001);
});
test("execute requires an explicit mode", () => {
  expect(RequestFGRecipeImportSchema.safeParse({import_id: crypto.randomUUID()}).success).toBe(false);
});
test.each(["=SUM(A1)", "+1", "\t=1", "'ERP-TEXT:literal", "00123"])("text encoding round-trip: %s", value => {
  expect(decodeRecipeCsvText(encodeRecipeCsvText(value))).toBe(value);
});
```

- [x] Run from shared `bun test src/forecast/recipe/`; RED confirmed missing report/import schema exports (0 pass, 2 load errors).
- [x] In shared recipe schema add `recipe_state` to Query, optional/default
  compatibility `all`; use a separate `QueryFGRecipeExportSchema` with
  required with_recipe/without_recipe and search/sort only. Define report
  item ResponseFGRecipeReportSchema (all keys required; nullable cells for
  no-recipe report), matching DTO:

```ts
export const ResponseFGRecipeReportSchema = z.object({
  fg_code: z.string(), fg_name: z.string(), fg_unit: z.string().nullable(),
  description: z.string().nullable(), rm_barcode: z.string().nullable(),
  rm_name: z.string().nullable(), rm_unit: z.string().nullable(),
  quantity: z.number().nullable(), use_size_calc: z.boolean().nullable(),
});
export type ResponseFGRecipeReportDTO = z.infer<typeof ResponseFGRecipeReportSchema>;
export const QueryFGRecipeExportSchema = z.object({
  recipe_state: z.enum(["with_recipe", "without_recipe"]),
  search: z.string().optional(),
  sortBy: z.enum(["fg_name","fg_code","updated_at"]).default("updated_at"),
  sortOrder: z.enum(["asc","desc"]).default("desc"),
});
export type QueryFGRecipeExportDTO = z.infer<typeof QueryFGRecipeExportSchema>;
```

- [x] Define canonical import exports below in the shared file. Helpers are
  boundary conversion of CSV strings, not coercion of JSON requests. Match
  quantity validation to existing RequestFGRecipeSchema item quantity.

```ts
import { z } from "zod";
import { RequestFGRecipeSchema } from "../recipe.schema.js";
export const RECIPE_CSV_TEXT_MARKER = "'ERP-TEXT:";
export const encodeRecipeCsvText = (value: string): string =>
  /^[\s]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) || value.startsWith(RECIPE_CSV_TEXT_MARKER)
    ? RECIPE_CSV_TEXT_MARKER + value : value;
export const decodeRecipeCsvText = (value: string): string =>
  value.startsWith(RECIPE_CSV_TEXT_MARKER) ? value.slice(RECIPE_CSV_TEXT_MARKER.length) : value;
export const FG_RECIPE_IMPORT_HEADERS = {
  fg_code: "FG CODE", fg_name: "FG NAME", fg_unit: "FG UNIT",
  description: "DESCRIPTION", rm_barcode: "RM BARCODE", rm_name: "RM NAME",
  rm_unit: "RM UNIT", quantity: "QUANTITY", use_size_calc: "USE SIZE CALC",
} as const;
export const FG_RECIPE_IMPORT_REQUIRED_HEADERS = [
  "FG CODE","DESCRIPTION","RM BARCODE","QUANTITY","USE SIZE CALC",
] as const;
export const RecipeImportModeSchema = z.enum(["replace", "append"]);
export type RecipeImportModeDTO = z.infer<typeof RecipeImportModeSchema>;
export const RecipeImportStateSchema = z.enum(["queued","active","completed","failed"]);
export type RecipeImportStateDTO = z.infer<typeof RecipeImportStateSchema>;
const text = z.string().transform(decodeRecipeCsvText).pipe(z.string().trim());
const quantity = z.string().trim().regex(/^\d+(?:\.\d{1,6})?$/, "Kuantitas harus berupa angka dengan maksimal 6 desimal")
  .transform(Number).pipe(RequestFGRecipeSchema.shape.items.element.shape.quantity);
export const FGRecipeImportRowSchema = z.object({
  "FG CODE": text.pipe(z.string().min(1).max(255)),
  DESCRIPTION: text.pipe(z.string().max(500)).transform(value => value || null),
  "RM BARCODE": text.pipe(z.string().min(1, "Barcode bahan baku belum tersedia. Lengkapi barcode pada master RM sebelum mengimpor resep ini.").max(50)),
  QUANTITY: quantity,
  "USE SIZE CALC": z.enum(["TRUE","FALSE"]).transform(value => value === "TRUE"),
});
export type FGRecipeImportRowDTO = z.infer<typeof FGRecipeImportRowSchema>;
export const RecipeImportIssueSchema = z.object({ row_number: z.number().int().min(2), message: z.string() });
export type RecipeImportIssueDTO = z.infer<typeof RecipeImportIssueSchema>;
export const RecipeImportPreviewRowSchema = z.object({
  row_number: z.number().int().min(2), fg_code: z.string(), rm_barcode: z.string(),
  description: z.string().nullable(), quantity_text: z.string(), use_size_calc_text: z.string(),
  errors: z.array(RecipeImportIssueSchema),
});
export type RecipeImportPreviewRowDTO = z.infer<typeof RecipeImportPreviewRowSchema>;
export const RecipeImportGroupSchema = z.object({
  fg_code: z.string(), fg_id: z.string().nullable(), description: z.string().nullable(),
  row_numbers: z.array(z.number().int().min(2)),
  items: z.array(z.object({ rm_id: z.string(), rm_barcode: z.string(), quantity: z.number(), use_size_calc: z.boolean(), row_number: z.number().int().min(2) })),
  errors: z.array(RecipeImportIssueSchema),
});
export type RecipeImportGroupDTO = z.infer<typeof RecipeImportGroupSchema>;
export const ResponseFGRecipeImportPreviewSchema = z.object({
  import_id: z.uuid(), payload_hash: z.string().length(64),
  total_fg: z.number().int().nonnegative(), total_rows: z.number().int().nonnegative(),
  valid_fg: z.number().int().nonnegative(), invalid_fg: z.number().int().nonnegative(),
  orphan_rows: z.number().int().nonnegative(), rows: z.array(RecipeImportPreviewRowSchema),
  groups: z.array(RecipeImportGroupSchema), orphan_errors: z.array(RecipeImportIssueSchema),
});
export type ResponseFGRecipeImportPreviewDTO = z.infer<typeof ResponseFGRecipeImportPreviewSchema>;
export const RequestFGRecipeImportSchema = z.object({ import_id: z.uuid(), mode: RecipeImportModeSchema });
export type RequestFGRecipeImportDTO = z.input<typeof RequestFGRecipeImportSchema>;
export const ParamFGRecipeImportSchema = z.object({ import_id: z.uuid() });
export type ParamFGRecipeImportDTO = z.infer<typeof ParamFGRecipeImportSchema>;
export const ResponseEnqueueFGRecipeImportSchema = z.object({ import_id: z.uuid(), state: RecipeImportStateSchema });
export type ResponseEnqueueFGRecipeImportDTO = z.infer<typeof ResponseEnqueueFGRecipeImportSchema>;
export const RecipeImportGroupResultSchema = z.object({
  fg_code: z.string(), outcome: z.enum(["created","replaced","appended","skipped"]),
  row_count: z.number().int().positive(), reasons: z.array(RecipeImportIssueSchema),
});
export type RecipeImportGroupResultDTO = z.infer<typeof RecipeImportGroupResultSchema>;
export const ResponseFGRecipeImportResultSchema = z.object({
  import_id: z.uuid(), total_fg: z.number().int().nonnegative(), total_rows: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(), replaced: z.number().int().nonnegative(),
  appended: z.number().int().nonnegative(), skipped_fg: z.number().int().nonnegative(),
  rows_applied: z.number().int().nonnegative(), rows_skipped: z.number().int().nonnegative(),
  groups: z.array(RecipeImportGroupResultSchema), orphan_errors: z.array(RecipeImportIssueSchema),
});
export type ResponseFGRecipeImportResultDTO = z.infer<typeof ResponseFGRecipeImportResultSchema>;
export const ResponseFGRecipeImportStatusSchema = z.object({
  import_id: z.uuid(), state: RecipeImportStateSchema, progress: z.number().min(0).max(100),
  attempts_made: z.number().int().nonnegative(), failed_reason: z.string().nullable(),
  result: ResponseFGRecipeImportResultSchema,
});
export type ResponseFGRecipeImportStatusDTO = z.infer<typeof ResponseFGRecipeImportStatusSchema>;
```

- [x] Wire BE schema re-export plus an internal job schema `{import_id:z.uuid(),
  actor_email:z.string().email(), mode:RecipeImportModeSchema, payload_hash:
  z.string().length(64), total_fg:z.number().int().nonnegative(),
  total_rows:z.number().int().nonnegative(), orphan_rows:z.number().int().nonnegative(),
  orphan_errors:z.array(RecipeImportIssueSchema)}` named `FGRecipeImportJobPayloadSchema` with matching
  `FGRecipeImportJobPayloadDTO`. No frontend mirror file.
- [x] Run shared `bun run gate`; exit 0 (332 tests), direct imports resolve through existing wildcard exports, and contract consistency reviewed. Commit: `f73ca66` (`feat(recipe): define import report and scoped list contracts`).
- [x] Record migration results and this commit SHA in Execution Context.
  Consumers begin only after this step. The controller serializes any
  subsequent contract change and repeats tests/handoff.

**Verification:** shared gate exits 0 and tests prove strict mode/flags,
boundaries/marker reversibility and report serialization. Contract owner may
add exact DTO refinements before commit when tests reveal a gap; record it.

### TASK 4: Shared recipe-presence filter and independently scoped list

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Owner:** BE-read. **Depends on:** Task 3 contract commit.
**Files:**
- Create: `apps/api/src/modules/application/forecast/recipe/recipe-read.shared.ts`.
- Modify: `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`.
- Modify: `apps/api/src/test/forecast/recipe/recipe.service.test.ts`.

- [ ] Extend existing real-DB fixture tests for no header, empty header, one
  recipe, Others, deleted FG; retain existing `list({})` compatibility test:

```ts
test("recipe scopes partition non-deleted FG including empty headers", async () => {
  const empty = await createFG("EMPTY");
  const has = await createFG("HAS", true);
  const rm = await createRM("HAS");
  await prisma.fGRecipe.create({data:{fg_id: empty.id}});
  await recipeService.upsert(has.slug,{items:[{rm_slug:rm.slug,quantity:1}]},ACTOR);
  const withRecipe = await recipeService.list({search:FG_PREFIX,recipe_state:"with_recipe"});
  const withoutRecipe = await recipeService.list({search:FG_PREFIX,recipe_state:"without_recipe"});
  expect(withRecipe.items.map(row=>row.fg_code)).toEqual([has.code]);
  expect(withoutRecipe.items.map(row=>row.fg_code)).toEqual([empty.code]);
  expect(withRecipe.query.recipe_state).toBe("with_recipe");
});
```

- [ ] Run API `bun test --serial src/test/forecast/recipe/recipe.service.test.ts`; expect RED on scoped partition.
- [ ] Move existing include/mapper into recipe-read.shared.ts and export
  `FG_RECIPE_INCLUDE`, `mapRecipeResponse`; helper imports Prisma types, never
  singleton. Add a shared SQL filter/order builder consumed by list and export:

```ts
export const recipeWhereSql = (query: QueryFGRecipeDTO): Prisma.Sql => {
  const conditions = [Prisma.sql`fg.deleted_at IS NULL`];
  if (query.search) conditions.push(Prisma.sql`(fg.name ILIKE ${`%${query.search}%`} OR fg.code ILIKE ${`%${query.search}%`})`);
  const hasItems = Prisma.sql`EXISTS (SELECT 1 FROM "fg_recipe_items" ri WHERE ri.fg_id = fg.id)`;
  if (query.recipe_state === "with_recipe") conditions.push(hasItems);
  if (query.recipe_state === "without_recipe") conditions.push(Prisma.sql`NOT ${hasItems}`);
  return Prisma.sql`WHERE ${Prisma.join(conditions," AND ")}`;
};
export const recipeOrderSql = (query: QueryFGRecipeDTO): Prisma.Sql => {
  const column = query.sortBy === "fg_code" ? Prisma.sql`fg.code`
    : query.sortBy === "fg_name" ? Prisma.sql`fg.name`
    : Prisma.sql`COALESCE(fr.updated_at, fg.updated_at)`;
  const direction = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  return Prisma.sql`${column} ${direction}, fg.id ASC`;
};
```

- [ ] Replace list's duplicated conditions/order and mapper references with
  helpers; use GetPagination unchanged. Keep detail/upsert transaction locks,
  item ID ASC and original business scope intact.
- [ ] Rerun recipe service tests plus `bun run gate`; compare EXPLAIN plans for
  with/without filters against fg_recipe_items index; commit
  `feat(recipe): separate lists by recipe presence`.

**Verification:** zero overlap, total/count/filter match, all default list and
existing duplicate/locks cases pass; no new status/is_others filter.

### TASK 5: Snapshot-bounded export CSV and report rows

**REQUIRED SKILL:** `backend-export-csv`, `backend-service`, `backend-type-safety`, `backend-testing`

**Owner:** BE-read. **Depends on:** Task 4.
**Files:**
- Create: `apps/api/src/modules/application/forecast/recipe/recipe-export.service.ts`.
- Create: `apps/api/src/test/forecast/recipe/recipe.export.test.ts`.

- [ ] Write fixture tests using repeated materials and nullable barcode,
  quantity extremes, multiline descriptions, Unicode, formula-looking text,
  and unfiltered FG outside requested search. Core test:

```ts
test("export CSV round-trips the repeated item sequence", async () => {
  const csv = await exportService.exportCsv({recipe_state:"with_recipe",search:FG_PREFIX});
  expect(csv.subarray(0,3)).toEqual(Buffer.from([0xef,0xbb,0xbf]));
  expect(csv.toString()).toContain("\r\n");
  const records: unknown = parse(csv,{columns:true,bom:true});
  const values = z.array(FGRecipeImportRowSchema).parse(records);
  expect(values.map(row=>[row.QUANTITY,row["USE SIZE CALC"]]))
    .toEqual([[1,true],[1,false],[5,false]]);
});
```

- [ ] Run API `bun test --serial src/test/forecast/recipe/recipe.export.test.ts`; expect RED (new service missing).
- [ ] Define `exportRows(query: QueryFGRecipeExportDTO): Promise<ResponseFGRecipeReportDTO[]>`.
  In a RepeatableRead read-only transaction use recipeWhereSql/order helpers,
  SQL `COUNT(*)` from filtered item join for with_recipe or filtered FG for
  without_recipe, enforce <=50k, then fetch ordered FG IDs and full include
  once. Preserve ID ordering through a Map, then flatten items ID ASC. Map
  no-recipe rows with all RM/quantity/flag fields null:

```ts
const materialRows = recipe.items.map(item => ({
  fg_code:recipe.fg_code, fg_name:recipe.fg_name, fg_unit:recipe.fg_unit,
  description:recipe.description, rm_barcode:item.rm_barcode,
  rm_name:item.rm_name, rm_unit:item.rm_unit, quantity:item.quantity,
  use_size_calc:item.use_size_calc,
}));
const rows = await prisma.$transaction(async tx => {
  const where = recipeWhereSql(query);
  const countQuery = query.recipe_state === "with_recipe"
    ? Prisma.sql`SELECT COUNT(*)::bigint AS total FROM finish_goods fg JOIN fg_recipe_items ri ON ri.fg_id=fg.id ${where}`
    : Prisma.sql`SELECT COUNT(*)::bigint AS total FROM finish_goods fg ${where}`;
  const [count] = await tx.$queryRaw<Array<{total:bigint}>>(countQuery);
  if (Number(count?.total ?? 0) > EXPORT_MAX_ROWS)
    throw new BadRequestError("Data terlalu besar. Persempit pencarian; maksimal 50.000 baris.");
  return readReportRows(tx, query);
}, {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,maxWait:10000,timeout:120000});
```

  Define private `readReportRows(tx: Prisma.TransactionClient, query:
  QueryFGRecipeExportDTO)` in this file: SQL IDs with LEFT JOIN fg_recipes,
  shared where/order, findMany include, ordered map, flatten as specified.
  No page/take or fetch loop. Export EXPORT_MAX_ROWS=50_000.
- [ ] Define private RFC4180 `escapeCsvCell`, selecting FG-only columns for
  without_recipe and all nine shared headers for with_recipe:

```ts
const escapeCsvCell = (value: string | number | null): string => {
  const source = value === null ? "" : typeof value === "number" ? String(value) : encodeRecipeCsvText(value);
  return /[",\r\n]/.test(source) ? `"${source.replaceAll('"','""')}"` : source;
};
export const exportCsv = async (query: QueryFGRecipeExportDTO): Promise<Buffer> => {
  const rows = await exportRows(query);
  const pairs = Object.entries(FG_RECIPE_IMPORT_HEADERS);
  const columns = query.recipe_state === "without_recipe" ? pairs.slice(0,3) : pairs;
  const lines = [columns.map(([,header])=>header).join(",")];
  for (const row of rows) {
    const values: Record<string,string|number|null> = {...row,
      use_size_calc:row.use_size_calc === null ? null : row.use_size_calc ? "TRUE":"FALSE"};
    lines.push(columns.map(([key])=>escapeCsvCell(values[key] ?? null)).join(","));
  }
  return Buffer.from("\uFEFF" + lines.join("\r\n") + "\r\n","utf8");
};
```

- [ ] Add real DB round-trip tests missing-barcode invalid group separately;
  report arrays parse shared schema; cap count 50,001 uses set-based fixture
  inserts, test same FG with >50k items, cap equality 50k, no-recipe count,
  search/sort parity and snapshot race using two transactions/pg barriers.
- [ ] Run export test and API gate; commit
  `feat(recipe): export complete scoped CSV and print rows`.

**Verification:** row cap before rendering, all filtered rows beyond pagination,
shared row safeParse and decoded identity/description preservation pass.

### TASK 6: Bounded CSV parsing, grouped preview, and owner cache

**REQUIRED SKILL:** `backend-import-pipeline`, `backend-service`, `backend-type-safety`, `backend-testing`

**Owner:** BE-import. **Depends on:** Task 3 (may overlap Tasks 4–5).
**Files:**
- Create: `apps/api/src/modules/application/forecast/recipe/import/import-parse.shared.ts`.
- Create: `apps/api/src/modules/application/forecast/recipe/import/import.service.ts`.
- Create: `apps/api/src/test/forecast/recipe/import/import.preview.test.ts`.
- Create: `apps/api/src/test/forecast/recipe/import/fixtures.shared.ts`.

- [ ] Create test fixtures with prefix RCP-IMP-, per-suite checkpoint cleanup by captured import IDs,
  FG create, RM create with required unit/category and barcode, csv builder
  using fixed exact headers. Exports: `createImportFG(suffix,isOthers=false)`,
  `createImportRM(suffix,barcode,isOthers=false)`, `makeRecipeCsv(rows)` and
  `cleanupImportFixtures()`. Use real Prisma; no module-level Prisma mocks.
- [ ] Write preview test before implementation:

```ts
test("one invalid material invalidates all rows of its FG", async () => {
  const a = await createImportFG("A");
  const b = await createImportFG("B");
  await createImportRM("R1","00123");
  const file = makeRecipeCsv([
    [a.code,"","00123","1","FALSE"],
    [b.code,"","00123","2","TRUE"],
    [a.code,"","missing","3","FALSE"],
  ]);
  const result = await importService.preview(file,ACTOR);
  expect(result.valid_fg).toBe(1);
  expect(result.groups.find(group=>group.fg_code===a.code)?.errors.length).toBeGreaterThan(0);
  expect(result.groups.find(group=>group.fg_code===b.code)?.items).toHaveLength(1);
});
```

- [ ] Run API `bun test --serial src/test/forecast/recipe/import/import.preview.test.ts`; expect RED.
- [ ] Implement `parseRecipeCsv(buffer:Buffer)` in import-parse.shared using
  `csv-parse/sync` with bom:true, trim:false, skip_empty_lines:true,
  max_record_size:102400. Treat return as unknown, narrow with
  `z.array(z.array(z.string())).parse(...)`. Before parse reject >10MiB 413;
  after parse count nonempty records >50k 413. Catch parser errors and return
  BadRequestError for malformed CSV. Header case/space exact, detect duplicate
  headers, require five input headers. Ignore display-only columns.
  Preserve source record numbers including header; quoted multiline record
  is one CSV row. All-whitespace record is blank and ignored; source numbering
  remains based on parsed record order, not physical multiline counts.
- [ ] For each record build exact-key row object and safeParse shared schema.
  Keep normalized fg_code even when another field is invalid. Group via Map
  insertion order; preserve row_numbers/items in source order; collect issues
  on every implicated row. Missing FG CODE or code longer than 255 characters becomes orphan row;
  report the source row with a bounded error message and never send its key
  to the checkpoint table. No synthetic FG. Test a 256-character input.
  Conflicting normalized descriptions invalidates group in both modes.
  Batch-query FG codes and barcode strings; keep IDs in cached groups so
  execute cannot silently map a reassigned identity. Lookup excludes deleted
  FG and deleted/Others RM, but retains original codes for error display.
- [ ] Implement `preview(buffer,actor_email)` and `getPreview(import_id,actor_email)`:

```ts
const PREFIX = "recipe:import";
const fingerprint = (value: ResponseFGRecipeImportPreviewDTO): string =>
  new Bun.CryptoHasher("sha256").update(JSON.stringify({groups:value.groups,rows:value.rows,orphan_errors:value.orphan_errors})).digest("hex");
await ImportCacheService.save(PREFIX, result.import_id, result, actor_email, 300);
const cached: unknown = await ImportCacheService.get(PREFIX, import_id, actor_email);
if (!cached) throw new NotFoundError("Sesi import tidak ditemukan atau sudah kedaluwarsa");
return ResponseFGRecipeImportPreviewSchema.parse(cached);
```

  Construct result metadata before computing fingerprint; hash is over
  normalized immutable payload, not randomized import ID. `getPreview` uses
  owner helper and validated shape; never return cache as unchecked DTO.
- [ ] Test malformed/missing/duplicate headers, uppercase tokens only,
  zero/negative/7 decimals, description conflict, deleted/Others/inactive
  statuses parity, leading-zero, blank FG, exact case matching, identical RM
  rows, unknown barcode, limit, no valid groups, and owner denial.
- [ ] Run test + API gate; commit `feat(recipe): preview grouped CSV imports`.

**Verification:** counts refer to whole FG groups; rows invalid within skipped
groups are visibly marked; preview never mutates master/recipe DB.

### TASK 7: Redis/BullMQ lifecycle and checkpoint summary service

**REQUIRED SKILL:** `backend-import-pipeline`, `backend-service`, `backend-type-safety`, `backend-testing`

**Owner:** BE-import. **Depends on:** Task 6.
**Files:**
- Create: `apps/api/src/modules/application/forecast/recipe/import/import-checkpoint.service.ts`.
- Create: `apps/api/src/modules/application/forecast/recipe/import/queue/recipe-import.queue.ts`.
- Modify: `apps/api/src/modules/application/forecast/recipe/import/import.service.ts`.
- Modify: `apps/api/src/config/queue.ts` (registry write serialized).
- Create: `apps/api/src/test/forecast/recipe/import/import.lifecycle.test.ts`.

- [x] Write tests for lock409, no-cache400, all-invalid400, enqueue failure
  release, same owner/mode existing job reuse, mode/hash conflict409,
  owner mismatch404, status job absence404, cache expiration with retained
  job still status200, and checkpoint present but evicted job replay refusal.
- [x] Run API `bun test --serial src/test/forecast/recipe/import/import.lifecycle.test.ts`; RED missing queue, then GREEN with execute/status.
- [x] Create checkpoint service functions `hasImportCheckpoints(id)` and
  `summarizeImportCheckpoints(payload)`; DB access only here. The summary is
  called only after owner verification using job/cache, never a public ID
  lookup. Parse persisted reasons into shared Issue array, aggregate groups,
  and include orphan counts/errors from validated job metadata:

```ts
export const hasImportCheckpoints = async (id:string):Promise<boolean> =>
  (await prisma.fGRecipeImportCheckpoint.count({where:{import_id:id}})) > 0;
export const summarizeImportCheckpoints = async (payload:FGRecipeImportJobPayloadDTO):Promise<ResponseFGRecipeImportResultDTO> => {
  const stored = await prisma.fGRecipeImportCheckpoint.findMany({
    where:{import_id:payload.import_id},orderBy:{fg_code:"asc"},
  });
  const groups = stored.map(row=>RecipeImportGroupResultSchema.parse({
    fg_code:row.fg_code,outcome:row.outcome,row_count:row.row_count,
    reasons:RecipeImportIssueSchema.array().parse(row.reasons),
  }));
  const byOutcome = (outcome:RecipeImportGroupResultDTO["outcome"]) =>
    groups.filter(group=>group.outcome===outcome).length;
  return ResponseFGRecipeImportResultSchema.parse({
    import_id:payload.import_id,total_fg:payload.total_fg,total_rows:payload.total_rows,
    created:byOutcome("created"),replaced:byOutcome("replaced"),appended:byOutcome("appended"),
    skipped_fg:byOutcome("skipped"),
    rows_applied:groups.filter(group=>group.outcome!=="skipped").reduce((n,group)=>n+group.row_count,0),
    rows_skipped:payload.orphan_rows+groups.filter(group=>group.outcome==="skipped").reduce((n,group)=>n+group.row_count,0),
    groups,orphan_errors:payload.orphan_errors,
  });
};
```

- [x] Add queue RECIPE_IMPORT `${prefix}recipe-import`; queue config:

```ts
export const recipeImportQueue = new Queue<FGRecipeImportJobPayloadDTO>(QUEUES.RECIPE_IMPORT,{connection:bullConnection});
export const enqueueFGRecipeImport = async (payload:FGRecipeImportJobPayloadDTO):Promise<void> => {
  await recipeImportQueue.add("recipe-import",payload,{
    jobId:payload.import_id,attempts:3,backoff:{type:"exponential",delay:5000},
    removeOnComplete:{age:3600,count:100},removeOnFail:false,
  });
};
```

- [x] Execute first checks existing queue job: validate payload, verify owner,
  require same mode; retained queued/active/completed returns mapped state.
  Failed job is terminal, return400 rather than secretly restart. Without
  job acquire token lock EX60 NX; recheck job under lock. If any checkpoint
  already exists and job absent, return409 “Sesi import telah berakhir;
  gunakan file baru untuk operasi baru”. This prevents replay after eviction.
- [x] Load owner-scoped cache and require valid_fg>0; store immutable selected
  request `{actor_email,mode,payload_hash}` in Redis `recipe:import:request:id`
  via SET NX EX3600 and compare if existing. Under own lock create payload
  including preview totals/orphan metadata; cache TTL3600, enqueue, accepted
  state queued. Same request can re-enqueue after enqueue failure with no
  checkpoints; changed mode/hash rejected409. Retained job is authoritative
  after Redis request TTL. Do not delete request marker on enqueue failure.
- [x] Finally release own token through compare-token Lua, never unconditional
  DEL that might remove a later owner's lock:

```ts
await redisClient.eval(
  "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",
  1,lockKey,lockToken,
);
```

- [x] Status getJob first: absent/other actor404; parse payload and job state,
  validate returnvalue when completed. For active/failed compute current
  partial summary from checkpoint service. Waiting/delayed/waiting-children/
  prioritized→queued; active/completed/failed map directly; unknown404.
  Retryable failures with queued/delayed job are not terminal in FE. Return
  sanitized failure reason only when failed, attempts_made from job,
  progress from group checkpoint count/total_fg, completed100, other<=99.
  No DB job-state fallback. Public endpoint never accepts actor from input.
- [x] Run lifecycle test + API gate; lifecycle 5 pass, API gate exit 0.
- [ ] Commit `feat(recipe): use Redis BullMQ lifecycle with retry summaries`.

**Task 7 evidence:** focused lifecycle test was run against the existing
`.env.test` PostgreSQL/Redis services (5 tests, 15 assertions, exit 0); API
`bun run gate` passed conventions (0 errors/warnings), architecture (21 tests),
and TypeScript (exit 0). Sandbox-localhost denial required an escalated rerun;
no database or environment was created/changed.

**Verification:** conventional pipeline preserved; one checkpoint only;
status404 after job eviction, safe no-replay, immutable mode, owner guards.

### TASK 8: Atomic bulk recipe import and checkpoint retry safety

**REQUIRED SKILL:** `backend-service`, `backend-import-pipeline`, `backend-type-safety`, `backend-testing`

**Owner:** BE-import. **Depends on:** Task 7.
**Files:**
- Create: `apps/api/src/modules/application/forecast/recipe/import/bulk/bulk.upsert.ts`.
- Modify: `apps/api/src/modules/application/forecast/recipe/import/import-checkpoint.service.ts`.
- Create: `apps/api/src/test/forecast/recipe/import/import.bulk.test.ts`.

- [x] Add real DB tests replace/append/empty-header/description, duplicate and
  identical RM lines, source ordering across FG, and retry after commit:

```ts
test("append retry reuses the committed checkpoint", async () => {
  const preview = await importService.preview(file,ACTOR);
  await applyRecipeImportChunk(preview.import_id,preview.groups,"append",ACTOR);
  const first = await prisma.fGRecipeItem.findMany({where:{fg_id:fg.id},orderBy:{id:"asc"}});
  await applyRecipeImportChunk(preview.import_id,preview.groups,"append",ACTOR);
  const second = await prisma.fGRecipeItem.findMany({where:{fg_id:fg.id},orderBy:{id:"asc"}});
  expect(second).toEqual(first);
  expect(await prisma.fGRecipeImportCheckpoint.count({where:{import_id:preview.import_id}})).toBe(1);
});
```

- [x] Run API `bun test --serial src/test/forecast/recipe/import/import.bulk.test.ts`; RED missing bulk module, then GREEN.
- [x] Implement `chunkRecipeGroups(groups:RecipeImportGroupDTO[],targetRows=500)`
  with groups never split and oversize group alone. Implement export
  `applyRecipeImportChunk(import_id,groups,mode,actor): Promise<void>` as one
  transaction maxWait10s/timeout120s:

```ts
await prisma.$transaction(async tx => {
  await tx.$queryRaw<Array<{locked:string}>>(Prisma.sql`
    SELECT pg_advisory_xact_lock(hashtextextended(${import_id},0))::text AS locked
  `);
  const completed = await tx.fGRecipeImportCheckpoint.findMany({where:{import_id,fg_code:{in:groups.map(group=>group.fg_code)}}});
  const keys = new Set(completed.map(row=>row.fg_code));
  const pending = groups.filter(group=>!keys.has(group.fg_code));
  if (!pending.length) return;
  await applyPendingRecipeGroups(tx,import_id,pending,mode,actor);
}, {maxWait:10000,timeout:120000});
```

  Define private `applyPendingRecipeGroups(tx,import_id,pending,mode,actor)`
  in bulk.upsert.ts. It performs these set-based statements in this order:
  lock FG by cached IDs ORDER BY id FOR UPDATE, assert cached ID still maps
  same code/non-deleted; lock distinct RM IDs ORDER BY id FOR SHARE, assert
  barcode/non-deleted/non-Others. Query existing recipe and item counts once.
  Turn newly invalid groups into skipped checkpoints with row numbers.
  Upsert all valid headers with parameterized VALUES ON CONFLICT(fg_id):
  replace updates description; append updates description only for header
  with zero existing items; both set updated_by/updated_at. Delete items
  only for valid replace FG IDs. Insert all item rows and checkpoint records.

- [x] Enforce item order in set-based insert by supplying explicit sequence
  IDs allocated in source ordinal order before insertion, not trusting
  INSERT RETURNING order. Query `nextval(pg_get_serial_sequence('fg_recipe_items','id'))`
  with generate_series ordinal ORDER BY ordinal once; map allocated IDs to
  flattened items in JS. SQL inserts include id/fg_id/rm_id/quantity/flag and
  timestamps through Prisma.sql/join. Append gets newer IDs after lock;
  sequence gaps on rollback are acceptable. Test other concurrent imports.

```ts
type SequenceRow = { ordinal:number; id:number };
const ids = await tx.$queryRaw<SequenceRow[]>(Prisma.sql`
  SELECT ordinal::int AS ordinal,
    nextval(pg_get_serial_sequence('fg_recipe_items','id'))::int AS id
  FROM generate_series(1,${items.length}) AS ordinal ORDER BY ordinal
`);
const tuples = items.map((item,index) => {
  const id = ids[index]?.id;
  if (id === undefined) throw new Error("Alokasi urutan bahan gagal");
  return Prisma.sql`(${id},${item.fg_id},${item.rm_id},${item.quantity}::numeric,${item.use_size_calc},NOW(),NOW())`;
});
for (let offset=0; offset<tuples.length; offset+=500) {
  await tx.$executeRaw(Prisma.sql`
    INSERT INTO fg_recipe_items(id,fg_id,rm_id,quantity,use_size_calc,created_at,updated_at)
    VALUES ${Prisma.join(tuples.slice(offset,offset+500))}
  `);
}
```

- [x] Bound every VALUES statement to 500 rows inside the same transaction;
  never split an FG commit to satisfy a SQL parameter limit. Include a group
  exceeding 500 items and the 50k-row boundary in focused integration tests.
- [x] Test transaction rollback after item insert and before checkpoint by
  throwing from a scoped pg query spy or DB constraint fixture; retry commits
  once. Test two concurrent apply calls same import, two separate append imports,
  manual upsert/delete races using deterministic DB lock barriers, RM deletion
  and identity reassignment. No production test-only failure flags.
- [x] Run bulk tests plus all recipe service tests and API gate: 67 recipe tests,
  192 assertions; focused 50k boundary; API gate exit 0.
- [ ] Commit `feat(recipe): apply grouped imports with atomic checkpoints`.

**Task 8 evidence:** bulk integration tests use `.env.test` PostgreSQL/Redis;
all recipe tests 67 pass/0 fail, API gate convention/architecture/typecheck
exit 0. Coverage includes same-import retry/concurrency, separate appends on
one FG, delete/reassignment invalidation, rollback, explicit CSV row ordering,
501-item statements, and 50,000 rows. Source-order regression initially
failed, then passed after global row-number sort.

**Verification:** unchanged IDs/counts on replay, whole-group atomic writes,
description mode matrix, preserve duplicates/order, same parent locks as CRUD.

### TASK 9: Worker process, HTTP endpoints, upload limits, and RBAC

**REQUIRED SKILL:** `backend-controller-routes`, `backend-import-pipeline`, `backend-export-csv`, `backend-service`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Owner:** BE HTTP/controller; serialized registry writes. **Depends on:** Tasks 5,8.
**Files:**
- Create: `apps/api/src/modules/application/forecast/recipe/import/queue/recipe-import.worker.ts`.
- Create: `apps/api/src/modules/application/forecast/recipe/import/import.controller.ts`, `import.route.ts` at that directory.
- Modify: `apps/api/src/modules/application/forecast/recipe/recipe.controller.ts`, `recipe.route.ts` at that directory.
- Modify: `apps/api/src/worker.ts`, `apps/api/src/lib/get.file.ts`.
- Create: `apps/api/src/test/forecast/recipe/import/import.worker.test.ts`, `import.routes.test.ts` at that directory.
- Modify: `apps/api/src/test/forecast/recipe/recipe.routes.test.ts`.
- Create: `apps/api/src/test/lib/get.file.test.ts` if existing tests do not cover optional status.

- [x] Write worker replay/crash tests and route status/auth/error tests first.
  Mint non-system read-only and write-only tokens from existing encryptAccess
  fixture using TEST_STAFF_ID. HTTP case table covers every new endpoint:

```ts
test("read-only actor cannot start recipe import", async () => {
  const fd = new FormData();
  fd.append("file",new File([validCsv],"recipes.csv",{type:"text/csv"}));
  const response = await app.request("/api/app/forecast/recipe/import/preview",{
    method:"POST",headers:{Authorization:`Bearer ${readToken}`},body:fd,
  });
  expect(response.status).toBe(403);
});
test("list export requires recipe read", async () => {
  const response = await app.request("/api/app/forecast/recipe/export/csv?recipe_state=with_recipe",{
    headers:{Authorization:`Bearer ${noPermToken}`},
  });
  expect(response.status).toBe(403);
});
```

- [x] Run new worker/routes + existing recipe routes; RED was missing worker
  module before implementation; existing recipe route coverage also passes.
- [x] Implement `processFGRecipeImportJob(job): Promise<ResponseFGRecipeImportResultDTO>`:
  parse validated payload; owner comes from signed-server enqueue metadata,
  not file; compare cached hash to job hash when cache exists. First summarize
  checkpoints. If groups.length=total_fg, return summary even if cache expired.
  Otherwise require owner cache; missing means throw sanitized expiry error
  while retaining partial checkpoints. Chunk ALL groups including preview
  invalid groups: bulk helper records skipped checkpoints without recipe writes.
  ExtendTTL3600 before each chunk; applyRecipeImportChunk; summarize;
  updateProgress <=99 until every group is processed; final100 and returnvalue
  summary. Throw infrastructure failures for BullMQ retry; never catch as
  completed success. No DB lifecycle writes/hooks.
- [x] Add worker factory with concurrency1/lockDuration60000. Retain preview
  through retries; completed removes preview best-effort, failed removes only
  when attempts exhausted. Cleanup errors cannot turn successful DB job into
  failed outcome; log sanitized messages. Request marker TTL handles its own
  cleanup. Registration in separate process:

```ts
attachWorkerLogging(QUEUES.RECIPE_IMPORT, createFGRecipeImportWorker());
```

- [x] Make GetUploadedFile optional `sizeErrorStatus:400|413=400` second
  parameter. Both content-length and actual file-size limit paths throw
  PayloadTooLargeError only when requested; existing callers unchanged.
  Add Hono bodyLimit on Recipes upload max11MiB before multipart parse,
  onError throws PayloadTooLargeError. Reject >10MiB file in helper/service.
- [x] Implement controller handlers via getValidated/service/sendSuccess.
  Preview uploads use GetUploadedFile(c,413), actor from RequestUser; audit
  “Pratinjau import resep {id}” after success. Execute logs enqueue ID/mode,
  not completed success. Preview GET/status GET no audit. CSV attachment:

```ts
return new Response(new Uint8Array(buffer),{
  status:200,headers:{
    "Content-Type":"text/csv; charset=utf-8",
    "Content-Disposition":`attachment; filename="recipes-${Date.now()}.csv"`,
  },
});
```

- [x] Mount import route and export statics before /:fg_slug; every import
  subroute has write requirePerm, UUID param and JSON/query validate. CSV/
  report both read permission and QueryFGRecipeExportSchema validation:

```ts
recipeRoute.get("/export/csv",requirePerm("forecast:recipe:read"),validate("query",QueryFGRecipeExportSchema),exportCsvHandler);
recipeRoute.get("/export/print",requirePerm("forecast:recipe:read"),validate("query",QueryFGRecipeExportSchema),exportPrintHandler);
recipeRoute.route("/import",importRoute);
importRoute.post("/execute",requirePerm("forecast:recipe:write"),validate("json",RequestFGRecipeImportSchema),executeHandler);
importRoute.get("/preview/:import_id",requirePerm("forecast:recipe:write"),validate("param",ParamFGRecipeImportSchema),getPreviewHandler);
importRoute.get("/status/:import_id",requirePerm("forecast:recipe:write"),validate("param",ParamFGRecipeImportSchema),getStatusHandler);
```

- [x] Route tests assert preview201, execute202, GET200, explicit-mode validation
  422 using existing validator standard, no-cache400, owner/status404,
  lock/mode409, >bytes/rows413. CSV Content-Type/BOM/disposition and report
  safeParse. Include write-only import actor success without inventory RM
  permissions and read-only export success; do not require invented keys.
- [x] Run API scoped tests and `bun run gate`: recipe/upload suite 75 pass,
  gate exit 0. Ran `bun run test:migration`: 14 pass; two existing Purchase
  guards reject `.env.test` because they require their separate disposable
  `127.0.0.1:55439/purchase_hardening_test`; no DB was created or substituted.
- [ ] Commit `feat(recipe): expose queued import and scoped export routes`.

**Task 9 evidence:** worker, route, and upload integration tests use existing
test services (8 focused tests/33 assertions; full suite 75 tests/225
assertions). API gate passes. CSV BOM/disposition and report schema validated;
write/read RBAC and cache/job owner boundaries are checked. Migration test
limitation is the same pre-existing Purchase disposable-DB guard documented
in Task 2.

**Verification:** worker registered in separate process; all new endpoints
permission/owner/limits/errors correct; existing FG upload still uses400.

### TASK 10: Frontend typed import/export transport

**REQUIRED SKILL:** `frontend-service`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`

**Owner:** FE. **Depends on:** Task 3 only; live BE not required.
**Files:**
- Modify: `apps/web/src/features/forecast/recipe/recipe.service.ts`, `apps/web/src/test/forecast/recipe/recipe.service.test.ts`.
- Create: `apps/web/src/features/forecast/recipe/import/import.service.ts`.
- Create: `apps/web/src/test/forecast/recipe/import/import.service.test.ts`.

- [x] Extend service mock with apiFetchBlob; test scoped list mapping, dropped
  pagination for export, report parse, preview FormData, explicit execute mode,
  UUID paths, transport errors bubbling, no inventory endpoint calls:

```ts
it("execute sends explicit append mode", async () => {
  apiFetchMock.mockResolvedValueOnce({import_id:id,state:"queued"});
  await importService.execute({import_id:id,mode:"append"});
  expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe/import/execute",{
    method:"POST",json:{import_id:id,mode:"append"},
  });
});
```

- [x] Run web `bun run test src/test/forecast/recipe/recipe.service.test.ts src/test/forecast/recipe/import/import.service.test.ts`; RED on missing export methods/import service, then GREEN.
- [x] Add recipe_state to existing `toParams`. Export/report accepts
  QueryFGRecipeExportDTO (no page/take) and transport through existing helpers:

```ts
export const exportCsv = (query:QueryFGRecipeExportDTO):Promise<Blob> =>
  apiFetchBlob(`${BASE}/export/csv`,{searchParams:{...query},headers:{Accept:"text/csv"}});
export const exportRows = async (query:QueryFGRecipeExportDTO):Promise<ResponseFGRecipeReportDTO[]> =>
  ResponseFGRecipeReportSchema.array().parse(await apiFetch(`${BASE}/export/print`,{searchParams:{...query}}));
```

- [x] Create import transport with direct shared DTO/schema imports, explicit
  returns and response parsing (no local mirror):

```ts
const BASE = "/forecast/recipe/import";
export const preview = async (file:File):Promise<ResponseFGRecipeImportPreviewDTO> => {
  const formData = new FormData(); formData.append("file",file);
  return ResponseFGRecipeImportPreviewSchema.parse(await apiFetch(`${BASE}/preview`,{method:"POST",formData}));
};
export const getPreview = async (id:string):Promise<ResponseFGRecipeImportPreviewDTO> =>
  ResponseFGRecipeImportPreviewSchema.parse(await apiFetch(`${BASE}/preview/${id}`));
export const execute = async (body:RequestFGRecipeImportDTO):Promise<ResponseEnqueueFGRecipeImportDTO> =>
  ResponseEnqueueFGRecipeImportSchema.parse(await apiFetch(`${BASE}/execute`,{method:"POST",json:body}));
export const getStatus = async (id:string):Promise<ResponseFGRecipeImportStatusDTO> =>
  ResponseFGRecipeImportStatusSchema.parse(await apiFetch(`${BASE}/status/${id}`));
```

- [x] Run service tests and web typecheck: 10 pass, typecheck exit 0; update
  existing expected toParams objects for explicit recipe_state key.
- [ ] Commit `feat(recipe): add typed import and export transport`.

**Task 10 evidence:** `bun run test` for recipe/import service tests: 10 pass;
`bun run typecheck`: exit 0. Tests verify FormData upload, UUID lifecycle
paths, explicit mode, recipe-only endpoint paths, export scope without paging,
shared print-row parsing, and transport error bubbling.

**Verification:** auth/SSR remains centralized; no API mirror or arbitrary
cast; mode has no default; only Recipes paths used.

### TASK 11: Two table URL state, query factory, and route composition

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`, `frontend-dev-flow`, `rbac-permissions`

**Owner:** FE. **Depends on:** Task 10.
**Files:**
- Create: `apps/web/src/features/forecast/recipe/recipe-search.schema.ts` (FE-only URL wrapper, no wire mirror).
- Modify: `apps/web/src/features/forecast/recipe/recipe.queries.ts`, `use.recipe.ts` at that directory.
- Modify: `apps/web/src/app/(application)/forecast/recipe.tsx` to layout Outlet.
- Create: `apps/web/src/app/(application)/forecast/recipe/index.tsx`, `import.tsx` at that route directory.
- Generated: `apps/web/src/routeTree.gen.ts` through router tooling only.
- Modify: `apps/web/src/test/forecast/recipe/recipe.queries.test.ts`, `use.recipe.test.tsx`.
- Create: `apps/web/src/test/forecast/recipe/recipe-search.test.ts`.

- [x] Tests use two namespaced states: `recipes` and `missing`; flat URL fields
  `recipes_search/page/take/sortBy/sortOrder`, `missing_search/page/take/sortBy/sortOrder`.
  Preserve old flat query links by parsing them into recipes namespace when
  explicit namespaced values absent. Query factories include recipe_state:

```ts
it("scopes use distinct cache keys", () => {
  expect(recipeQueries.list({recipe_state:"with_recipe",search:"A"}).queryKey)
    .not.toEqual(recipeQueries.list({recipe_state:"without_recipe",search:"A"}).queryKey);
});
it("changing recipe pagination preserves missing pagination", () => {
  const next = patchRecipeTableSearch(initial,"recipes",{page:3});
  expect(next.recipes_page).toBe(3);
  expect(next.missing_page).toBe(initial.missing_page);
});
```

- [x] Run queries/hooks/search tests; record RED.
- [x] Define wrapper schema using fields from QueryFGRecipeSchema.shape;
  name `RecipePageSearchSchema` and inferred FE-only `RecipePageSearch`.
  Implement `recipeTableQuery(search,scope):QueryFGRecipeDTO` and
  `patchRecipeTableSearch(search,scope,patch):RecipePageSearch` in this file.
  Map namespace fields explicitly; validate through shared Query schema.
  Strip legacy fields on the first change; do not forward wrapper to API.
  Scope union `"recipes"|"missing"` is UI-only and not a wire enum.
- [x] Adapt `useRecipeTableState(scope)` to existing debounce/history guards;
  write only scope keys, reset page on its search/sort/take. Add page correction
  when fresh result total puts page beyond max, bounded so no refetch loop.
  Use skipToken for unused list/detail queries and retain mutation cache
  prefixes and forecastRmKeys invalidation. Keep two loaders sharing factory:

```ts
loader: ({context,deps}) => Promise.all([
  context.queryClient.ensureQueryData(recipeQueries.list(recipeTableQuery(deps.search,"recipes"))),
  context.queryClient.ensureQueryData(recipeQueries.list(recipeTableQuery(deps.search,"missing"))),
]),
```

- [x] Convert parent recipe.tsx to layout `createFileRoute(...)( {component:Outlet})`
  with no list loader; create index route with read guard/search/loader and
  RecipeList. Create the import route in Task13 after its wizard exists. Keep index URL `/forecast/recipe` normalized by Router;
  update hook route IDs/paths and old link/test references consistently.
  Parent must not impose read requirement on write-only import page.
- [x] Generate route tree with existing Vite/router build, then typecheck.
  Test history restore, search debounce, independent paging, page correction,
  route loader keys, no list rendered on import, read/write guards. Commit
  `feat(recipe): add independent list state and route layout`.

**Verification:** two lists independently restore state; list route no longer
acts as import UI parent; FE tests operate against shared mocks without BE.


Execution evidence (2026-10-01): search module initially missing (RED); legacy debounce assertion then failed after namespace migration. Updated scoped assertions and independent paging/bounded correction coverage: 21 tests pass across search/hooks/query files. Vite build regenerated route tree and succeeded; typecheck passed. Import route and its read/write guard cases remain Task13.

### TASK 12: Two bordered tables and complete RM collapse

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing`

**Owner:** FE. **Depends on:** Task 11.
**Files:**
- Modify: `apps/web/src/features/forecast/recipe/components/index.tsx`, `components/table/columns.tsx` at that feature.
- Create: `apps/web/src/features/forecast/recipe/components/recipe-table.tsx`, `recipe-material-details.tsx`, `recipe-toolbar.tsx` at that components directory.
- Update existing tests: `apps/web/src/test/forecast/recipe/components/index.test.tsx`, `columns.test.tsx` at that test components directory.

- [ ] In list orchestrator call useRecipeTableState twice and scoped queries,
  render Recipes Card first, missing Card second; shared dialog state can
  select either table row. Place Import button under write Can. Toolbar is
  scoped to each table; its export/print props connect Task14 actions.
- [x] Use existing DataTable expansion; do not change shared DataTable:

```tsx
<DataTable
  tableId="forecast-recipe-with"
  getRowId={row=>row.fg_slug}
  columns={columns}
  data={data}
  page={meta?.page ?? 1}
  pageSize={meta?.take ?? 25}
  total={meta?.total ?? 0}
  onPageChange={state.setPage}
  onPageSizeChange={state.setPageSize}
  renderSubComponent={recipe=><RecipeMaterialDetails recipe={recipe}/>}
/>
```

- [x] Add expand column with keyboard Button and aria-expanded, using TanStack
  row methods; count label “Baris Bahan”. Missing table ID
  `forecast-recipe-without`, no expansion, Can-gated “Buat Resep”:

```tsx
{
  id:"expand",header:"",enableHiding:false,enableSorting:false,
  cell:({row})=><Button type="button" variant="ghost" size="icon"
    aria-label={row.getIsExpanded()?"Tutup detail bahan":"Lihat detail bahan"}
    aria-expanded={row.getIsExpanded()} onClick={row.getToggleExpandedHandler()}>
    <ChevronDown className={cn("size-4",row.getIsExpanded() && "rotate-180")}/>
  </Button>,
}
```

- [x] Implement RecipeMaterialDetails props `{recipe:ResponseFGRecipeDTO}`,
  show description, then semantic Table header/body with #, Barcode RM, Nama
  RM, Satuan, Quantity, Gunakan perhitungan ukuran. Iterate items by index
  (duplicates supported); display null as em dash, boolean Ya/Tidak and
  Intl.NumberFormat id-ID maximumFractionDigits6. Every cell bordered,
  horizontal overflow mobile, no arbitrary colored palettes.
- [x] Separate loading/error/empty per Card and keep unaffected Card usable;
  change “aktif” text to “FG yang tersedia, termasuk FG Others”. Existing
  editor/delete remain write-gated; read users use collapse/cetak.
- [x] Update existing tests intentionally affected by two-table/count labels.
  New presentation does not require component RED; verify browser matrix in
  Task15. Run web `bun run test:ui`, palette test and `bun run check`.
- [ ] Commit `feat(recipe): show separate recipe tables and material details`.

**Verification:** two visible tables, full duplicate item details, keyboard
expand, independent loading/error/empty and distinct persistence IDs.


Execution evidence (2026-10-01): two scoped queries/cards, distinct persistence IDs, fresh-total page correction, sortable headers and write-gated edit/delete implemented. Full UI suite: 99 files, 667 tests pass; web check including palette/architecture and typecheck passed (one known F005 warning for the planned FE-only URL wrapper). Import navigation waits for Task13 route; export/print actions wait for Task14. Browser matrix remains Task15.

### TASK 13: Import query/hooks/state and four-stage wizard

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`

**Owner:** FE. **Depends on:** Task 10, Task11 layout.
**Files:**
- Create: `apps/web/src/app/(application)/forecast/recipe/import.tsx`.
- Create: `apps/web/src/features/forecast/recipe/import/import.queries.ts`, `use.import.ts`.
- Create: `apps/web/src/features/forecast/recipe/import/components/index.tsx`.
- Create: `apps/web/src/features/forecast/recipe/import/components/sections/upload-section.tsx`, `preview-section.tsx`, `execute-section.tsx`, `result-section.tsx`.
- Create: `apps/web/src/test/forecast/recipe/import/import.queries.test.ts`, `use.import.test.tsx`.

- [ ] After the wizard export exists, register `/forecast/recipe/import` with
  the write permission guard, regenerate the route tree using the existing
  Vite/router build and typecheck. Verify a write-only actor can enter and a
  read-only actor is denied.
- [ ] Write hook/query RED tests: empty ID uses skipToken even manual refetch;
  polling queued/active and stops completed/failed; selected mode absent blocks
  execute; replace/append sent exactly; new file resets mode/id; previous
  request cannot advance wizard after restart; terminal once invalidates both
  recipe prefix and forecastRmKeys even failed with partial counts.

```ts
it("terminal failure invalidates partial import caches once", async () => {
  const invalidation = vi.spyOn(queryClient,"invalidateQueries");
  statusMock.mockResolvedValue({...statusFixture,state:"failed",result:{...resultFixture,rows_applied:1}});
  const {result} = renderHook(()=>useRecipeImportStatus(id),{wrapper});
  await waitFor(()=>expect(result.current.failed).toBe(true));
  expect(invalidation).toHaveBeenCalledWith({queryKey:["forecast.recipes"],type:"all"});
  expect(invalidation).toHaveBeenCalledWith({queryKey:forecastRmKeys.all,type:"all"});
});
```

- [ ] Run web `bun run test src/test/forecast/recipe/import/import.queries.test.ts src/test/forecast/recipe/import/use.import.test.tsx`; record RED.
- [ ] Implement factory `recipeImportQueries.preview(id)` and `.status(id)`
  keys `['forecast.recipe.import','preview'|'status',id]`; status polling1s
  while not terminal; queryFn skipToken for blank ID. Define
  `useActionRecipeImport` with typed preview/execute mutations, errors
  ApiClientError; `useRecipeImportPreview(id)`, `useRecipeImportStatus(id)`;
  `useRecipeImportWizard()` coordinates step/id/file/mode/errors. Use generation
  ref/Abort-safe result gating on restart. Mode type RecipeImportModeDTO|null.
  Terminal effect tracks import ID Set and invalidates once for each ID.
- [ ] Wizard presentation delegates logic to hooks. Four numbered steps with
  Indonesian labels; Upload dropzone, File input `.csv`, limits text, header
  explanation/barcode text advice; preview shows FG + baris + group validity,
  statuses and issues, mode cards with full approved explanations. Mode UI:

```tsx
<Button variant={mode==="replace"?"default":"outline"}
  aria-pressed={mode==="replace"} onClick={()=>setMode("replace")}>
  Ganti resep yang ada
</Button>
<Button variant={mode==="append"?"default":"outline"}
  aria-pressed={mode==="append"} onClick={()=>setMode("append")}>
  Tambahkan bahan ke resep yang ada
</Button>
<Button disabled={mode===null || validFg===0 || isPending} onClick={onExecute}>
  Mulai Import
</Button>
```

- [ ] Mark all rows in invalid FG as “Dilewati” even individually valid ones;
  show source row and error; separate anonymous row errors. Ganti File resets
  preview and mode. Display warning append upload-new repeats content.
  Progress uses server progress only. Failure result shows partial counts/
  sanitized reason and “Kembali ke Recipes”/“Import File Baru”; no misleading
  safe retry button that uploads anew. Completed skipped groups produce
  “Import selesai dengan data yang dilewati”. Results distinguish created,
  replaced, appended, skipped FG and applied/skipped rows.
- [ ] Existing wizard/components use layout references but no local wire
  schema or copied unrelated state. Import page guard write. Result/navigation
  refresh both lists; readonly users never enter wizard.
- [ ] Run focused hook tests, `bun run test:logic`, `bun run test:ui`,
  `bun run check`. Browser evidence Task15. Commit
  `feat(recipe): add two-mode CSV import wizard`.

**Verification:** UI mode explicit, source errors understandable, polling and
terminal counters/invalidation correct including partial failure.


Execution evidence (2026-10-01): RED missing query/hook modules. Initial GREEN: 7 focused tests; added polling terminal and stale enqueue regressions, included in full suites. Factory uses skipToken and 1s polling; wizard generation gates preview/enqueue responses, explicit modes, file limits/reset; terminal cache invalidation includes partial failure. Four sections and write-guarded route implemented, routeTree generated by successful Vite build. Full logic: 110 files/751 tests; UI: 99 files/667 tests; check passed with existing URL-wrapper warning. Actual browser permission/visual cases remain Task15.

### TASK 14: Export downloads and single/list print actions

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`

**Owner:** FE. **Depends on:** Tasks 10,12.
**Files:**
- Create: `apps/web/src/features/forecast/recipe/components/recipe-print.ts`.
- Create: `apps/web/src/features/forecast/recipe/components/recipe-export-actions.tsx`.
- Modify: `apps/web/src/features/forecast/recipe/use.recipe.ts`, `components/recipe-toolbar.tsx`, `components/table/columns.tsx`.
- Create: `apps/web/src/test/forecast/recipe/recipe-print.test.ts`, `use.recipe-export.test.tsx`.

- [x] Write print helper tests for escaped text, all rows independent of
  collapse, duplicate sequence/booleans, one recipe and missing list column
  sets, null barcode, title/scope, popup-blocked result. Hook tests export
  scope/search/sort but never page/take, download object URL cleanup in finally,
  open popup synchronously before awaiting report, close on failure.
- [x] Run web focused tests; record RED.
- [x] Define pure `recipeReportOptions(rows,scope,title)` returning
  PrintReportOptions, using typed shared rows. with_recipe columns all nine,
  no-recipe first3 only; labels in Indonesian, flag Ya/Tidak, quantity numeric.
  Define `singleRecipeReport(recipe)` converting detail items to same report
  row shape. Define `writeRecipePrint(win,rows,scope,title):void` using canonical
  HTML helper; no custom raw HTML interpolation:

```ts
export const writeRecipePrint = (win:Window, rows:ResponseFGRecipeReportDTO[], scope:"with_recipe"|"without_recipe", title:string):void => {
  win.document.open();
  win.document.write(renderCanonicalPrintHtml(recipeReportOptions(rows,scope,title)));
  win.document.close();
};
```

- [x] Extend action hook with `useActionRecipeExport` or separate export hook
  in same feature. Read permissions gate toolbar buttons, print row requires
  read. ExportCsv mutation generic `<Blob,ApiClientError,QueryFGRecipeExportDTO>`;
  report fetch mutation `<ResponseFGRecipeReportDTO[],ApiClientError,...>`.
  Open blank popup at click; then request report and write or close on error.
  Single print uses detail transport for current complete recipe, same flow.
  Disable duplicate actions and empty list. Error global through errorAtom.
  Filenames distinguish `recipes` vs `fg-belum-ada-recipes`.

```ts
const url = URL.createObjectURL(blob);
try {
  const link = document.createElement("a");
  link.href=url; link.download=filename; link.click();
} finally { URL.revokeObjectURL(url); }
```

- [x] Wire RecipeExportActions on both toolbars, single print action in
  Recipes columns; note no-recipe CSV is follow-up list, not import template.
  Plain label “Print PDF” or “Cetak / Simpan PDF” matches approved browser flow.
- [x] Run print/action tests + web check. Commit
  `feat(recipe): export and print complete filtered recipe data`.

**Verification:** correct scoped all-results output, popup blocked actionable,
print escaped and complete, no leaking token into URL, URL cleanup.


Execution evidence (2026-10-01): focused print/export/list tests 9 pass (7 print/action assertions plus 2 existing list cases). RED missing print helper/action hook; GREEN verifies HTML escaping, duplicates/flags/null barcode, scope-only export, object URL cleanup on failure, synchronous popup, blocked popup and full detail fetch. Web check passed (existing F005 URL-wrapper warning). Actual print/browser rendering remains Task15.

### TASK 15: Integration contract docs, Postman, and complete UIT matrix

**REQUIRED SKILL:** `module-documentation`, `backend-testing`, `frontend-testing`, `frontend-ui-design`, `webapp-testing`

**Owner:** controller. **Depends on:** Tasks 9,14. **Scope:** contract/docs,
integration assertions, prepared UI cases; no unrelated application refactor.
**Files:**
- Create: `apps/api/docs/application/forecast/recipe/README.md`.
- Create: `apps/api/docs/application/forecast/recipe/frontend-integration.md`.
- Modify: `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (upsert Recipes folder).
- Create: `docs/testing/forecast-recipe-fe-uit.md`.
- Create: `docs/superpowers/reviews/2026-09-30-recipes-import-export-print-verification.md`.
- Modify: `apps/api/src/test/forecast/recipe/import/import.routes.test.ts` for real response parsing.

- [x] Parse a real serialized response using shared schemas in route tests:

```ts
const response = await app.request("/api/app/forecast/recipe/import/status/"+importId,{
  headers:{Authorization:`Bearer ${writeToken}`},
});
expect(response.status).toBe(200);
const body: unknown = await response.json();
const envelope = z.object({data:ResponseFGRecipeImportStatusSchema}).parse(body);
expect(envelope.data.result.total_rows).toBe(3);
```

- [x] READMEs document actual implemented schema verbatim, endpoints/status,
  read/write matrix, grouping/quantity/description rules, missing barcode,
  retry checkpoint role, expiry404, separate follow-up CSV, limits, indexed
  model and additive migration; reference global conventions/auth/errors.
  Integration doc includes actual transport/query/hook functions and shared
  contract commit. Never fabricate errors or describe target as implemented.
- [x] Postman scope upsert includes scoped list, detail, preview multipart,
  preview GET, execute JSON explicit mode, status, CSV/report GET, existing
  PUT/DELETE and materials lookup. Preserve root/other scopes and auth vars.
  From API run `bun run postman:validate`; no remote postman:push authorized.
- [x] Write complete UIT case matrix BEFORE servers/browser. Authorized
  fixtures must be established on dev/test deployment; no production.
  Preparation records concrete real FG/RM IDs and cleanup, without printing
  credentials. Cases requiring unavailable fixtures stay blocked, not passed.
  Canonical fixture definitions (create only if authorized during execution):

| Fixture | Definition |
| --- | --- |
| UIT-RCP-A | FG with normal RM barcode `00123`; description `Deskripsi lama`; item qty9 false |
| UIT-RCP-B | FG without recipe |
| UIT-RCP-C | FG Others, no recipe |
| UIT-RCP-E | FG with empty header/no items |
| UIT-RCP-D | Soft-deleted FG (negative case) |
| UIT-RM-1 | Normal non-deleted RM barcode `00123`, unit KG |
| UIT-RM-N | Normal RM without barcode, used by a separate existing recipe |
| UIT-RM-O | RM Others with barcode `UIT-OTH` (invalid ingredient) |
| UIT-RCP-MULTI | Recipe with enough existing items for >1 print page, order known |

  Actor R: non-system read-only Recipes. Actor W: non-system read+write.
  Actor X: non-system no Recipes permissions. Browser viewport1280×900 and
  390×844; API via existing Vite proxy at :3001, auth helper prerequisites
  from frontend-testing references. Exact matrix:

| Case | Actor/precondition | Actions | Observable expected result |
| --- | --- | --- | --- |
| U01 | R, A/B/C/E exist | Open Recipes | Two tables, A in top, B/C/E bottom, no Import/Buat/Hapus |
| U02 | X | Direct Recipes and import URLs | Permission redirect/403; no data leak |
| U03 | W | Direct import URL | Wizard only; no parent list rendered |
| U04 | R | Search A top, C bottom; change each page/take | Independent URL/query changes and counts; history restores both |
| U05 | R, A repeats RM | Expand/collapse by keyboard | aria-expanded, exact duplicate rows/quantities/order/flags, no per-row network lookup |
| U06 | R | Trigger each table loading/error/empty using controlled network | Independent states and no false “no data” on error |
| U07 | W, B/C empty | Upload valid CSV; inspect preview with mode unset | FG/baris counts, no execution until mode explicitly selected |
| U08 | W, A qty9 old description | Replace with qty1 TRUE, qty1 FALSE, qty5 FALSE and new description | A has exactly3 rows/new description; unrelated recipe untouched |
| U09 | W, A baseline restored | Append same3 rows | Old row first, then3 CSV rows; old description retained |
| U10 | W, B/C/E | Import both modes on new/empty recipes | Description CSV used; FG Others accepted; records move to top |
| U11 | W | Mixed CSV: A valid+unknown barcode; B valid | Entire A skipped, B applied; all A preview rows marked skipped |
| U12 | W | Blank code, negative/7-decimal qty, flag blank, RM Others, conflicting descriptions | Row/group reasons in Indonesian; eligible group continues |
| U13 | W, UIT-RM-N | Export its recipe then import | Export keeps row/blank barcode; import skips FG with exact helpful message |
| U14 | W | Double-click execute/reload retained session | One job; no repeat append; mode locked after execute |
| U15 | W, backend crash harness | Commit chunk then kill/restart isolated worker | Retry same job; item IDs/counts unchanged for committed groups |
| U16 | W, missing cache harness | Expire cache before remaining chunk | Failed with partial counts; no false full success or silent replay |
| U17 | W, another actor job | Preview/status/execute foreign import ID | 404 and no owner/count leak |
| U18 | R, search matching >page size | Export each table | All filtered rows, correct scope/headers/BOM/CRLF, FG-only CSV explained |
| U19 | R, A and MULTI | Print one and list with collapse closed | Entire ingredients, repeating header/page breaks/signatures, no app shell |
| U20 | R | Print missing list; deny popup once; fail report request once | Correct columns and actionable popup/error state; no blank orphan popup |
| U21 | W | Create/delete/import then return list, page now empty | Both counts refresh and only affected out-of-range page corrects |
| U22 | W/R | Repeat key UI cases mobile/keyboard | Bordered readable tables, horizontal overflow, reachable controls/focus, no hidden mode descriptions |

- [ ] Prepare one browser flow covering matrix in order, fixture restoration
  between replace/append via authorized API, API response capture, console/
  page errors and screenshots per affected state. Case U15/U16 use isolated
  worker/cache only, not disrupting shared active jobs. Record fixture state
  before mutation and restore it after cases; delete only created test records.
- [ ] Execute prepared flow in one server/browser lifecycle after prerequisites
  and fixture authorization are satisfied. Reuse healthy servers/browser;
  record blocked cases honestly. Failure captures URL/status/visible state,
  enters systematic-debugging, then reruns only affected checks.
- [ ] Open both CSV variants in Excel macOS through appropriate app skill at
  execution time, verify Unicode/BOM, leading-zero handling, quoted descriptions,
  literal formula marker, numeric qty and TRUE/FALSE. Excel auto-numbering is
  addressed by importing barcode as text; raw CSV round-trip remains exact.
- [ ] Commit docs/integration tests: `docs(recipe): document CSV print and import integration`.

**Verification:** Postman JSON validated, real BE response shared safeParse,
complete matrix evidence (pass/blocked/fail) and no claim from build alone.


Execution evidence (2026-10-01): shared response parse route test 4 pass/24 assertions with existing .env.test; documentation includes actual schema and FE service/hooks; Postman Recipes upsert validated. Full U01–U22 case contract recorded in docs/testing/forecast-recipe-fe-uit.md. User explicitly chose “Tunda UIT browser; catat sebagai blocked”: no browser/server lifecycle or dev writes; executable fixture-dependent harness and Excel opening remain deferred/pending. Independent security review proceeds with limitations recorded.

### TASK 16: Backend security gate

**REQUIRED SKILL:** `backend-security-review`, `rbac-permissions`

**Owner:** BE reviewer/controller. **Depends on:** BE Task9 and integration evidence.
**Files:** create `docs/superpowers/reviews/2026-09-30-recipes-import-export-print-security-evidence.md`.

- [x] Announce `Invoking backend-security-review for Security review.` Apply
  selected mode: STEP pauses before review; FULL proceeds. Both modes pause
  after findings for explicit go-ahead before remediation/next layer.
- [x] Review all routes auth/active/requirePerm, UUID/query/body/multipart,
  Redis request/job owner isolation, no job-state table fallback, no replay
  after queue eviction, parser bytes/rows limit, SQL/advisory lock input,
  CSV formulas/text encoding and typed job/cache parsing. Review checkpoint
  transaction and retry semantics; no raw credentials or DB stack exposure.
- [x] Record rule IDs, file:line, base/contract/content SHAs and findings.
  Security evidence uses exact marker fields, populated from actual review:

```text
Scope: apps/api
Skill: backend-security-review
Findings: enumerate verified findings or verified zero findings
Remediation: actual changes or not required
Re-review: actual command/review evidence
Status: PASS only when every blocking finding is closed
```

  The marker block above is a format contract; do not copy an unearned PASS.
- [ ] After explicit gate approval, verify feedback under receiving-code-review,
  correct one finding at a time with scoped tests, then re-review touched code.
  Record unavailable evidence as blocked rather than PASS.

**Verification:** inspected route/SQL/upload/owner tables, findings closed and
user checkpoint approval recorded; security gate never inferred from tests.


Execution evidence (2026-10-01): backend-security-review and rbac-permissions applied inline. S01 medium: execute distinguishes inaccessible/missing400 vs owner-unchecked checkpoint409; retained job correctly returns404. Q01 quality follow-up: new recipes never produce created outcome. Report records content/base/contract hashes and audit tables. Fixed approval checkpoint pending; no remediation applied. User deferred browser UIT explicitly.

### TASK 17: Backend final scoped tests and quality review gate

**REQUIRED SKILL:** `backend-testing`, `backend-code-review`, `backend-type-safety`, `verification-before-completion`

**Owner:** BE reviewer/controller. **Depends on:** Task16 approved closure.
**Files:** verification report; application fixes only when reviewed/authorized.

- [x] From API run fresh:

```bash
bun test --serial src/test/forecast/recipe/ src/test/forecast/rm/rm-forecast.bom.shared.test.ts
bun run test:migration
bun run gate
```

- [x] Confirm retry/order/cap/owner scenarios, schema-generated client current,
  no stale cache result mistaken for fresh command. Failed tests enter
  systematic-debugging before review claim.
- [x] Announce `Invoking backend-code-review for Backend quality review.`
  Apply selected mode and fixed pause after findings. Review SOP rules,
  transaction boundaries, checkpoint uniqueness and no master FK, no per-item
  ORM upserts/N+1, helper ownership, CSV losslessness, reporting counts,
  realtime master changes under locks and tests that prove actual behavior.
- [ ] Record findings/solutions/re-review after authorization; repeat only
  affected tests plus relevant gate after changes.

**Verification:** fresh test/migration/gate exit0, no unresolved critical
findings, explicit gate approval. Does not alone prove deployment readiness.


Execution evidence (2026-10-01): recipe/RM84 pass250 assertions; fresh HTTP4 pass26 assertions; API gate pass; migration14 pass2 existing Purchase guards (full exit0 unavailable without forbidden DB override). backend-code-review loaded catalog and all applicable references; zero critical, two suggestions (retry internal progress double count, missing import/manual barrier coverage). Report backend-quality.md records findings. Fixed Task17 checkpoint pending, no suggestion fixes applied.

### TASK 18: Frontend security gate

**REQUIRED SKILL:** `frontend-security-review`, `rbac-permissions`

**Owner:** FE reviewer/controller. **Depends on:** Task14/15 UI evidence.
**Files:** extend same security evidence document after BE writer completes;
serialize same-file edits. Scope line becomes `apps/api, apps/web` only once
both scopes have actual evidence.

- [ ] Announce `Invoking frontend-security-review for Security gate.`
  STEP pauses before review; both modes pause after findings. Inspect read/
  write route guards, Can/sidebar consistency, trusted apiFetch pipeline,
  popup/report HTML escaping, no new credential persistence/VITE secrets,
  no unvalidated redirect, owner error handling, no auth retry loop.
- [ ] Record frontend-security-review checklist/evidence and concrete fixes.
  Keep Status non-PASS until both scopes are verified; do not erase BE findings.
- [ ] After explicit approval implement verified findings with tests and
  re-review; subsequent HTML/transport changes reopen affected security checks.

**Verification:** browser/API guard evidence and XSS/auth checklist closed;
permission denied account is non-system; mandatory human checkpoint recorded.

### TASK 19: Frontend final logic/UI checks and quality review gate

**REQUIRED SKILL:** `frontend-testing`, `frontend-code-review`, `frontend-type-safety`, `verification-before-completion`

**Owner:** FE reviewer/controller. **Depends on:** Task18 approved closure.
**Files:** verification report; scoped changes only for reviewed findings.

- [ ] From web run fresh:

```bash
bun run test:logic
bun run test:ui
bun run test src/test/arch/palette.arch.test.ts
bun run check
bun run build
```

- [ ] Review integration parse tests and full UIT matrix; component test
  success is not a substitute for visual evidence. Record browser/Excel cases
  still unavailable; readiness remains conditional on their completion.
- [ ] Announce `Invoking frontend-code-review for Code review checklist.`
  Apply selected mode and fixed pause after findings. Check contracts,
  independent namespaced state, page correction, query keys/skipToken,
  terminal failure cache invalidation, component boundaries, UI copy,
  tokens/accessibility and print output/error handling.
- [ ] After authorization process findings, update existing tests for approved
  behavior, rerun relevant checks/browser cases and close re-review.

**Verification:** logic/UI/palette/check/build pass for current content,
urgent findings resolved, explicit checkpoint approval and visual limitations
visible. No component-TDD waiver request needed under testing policy.

### TASK 20: Whole-branch review, fresh gates, and branch handoff

**REQUIRED SKILL:** `requesting-code-review`, `receiving-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Owner:** controller. **Depends on:** Task17 and Task19 approved closures.
**Files:** this plan, verification/security reports, final documentation.

- [ ] Review entire merge-base-to-HEAD change range, including uncommitted
  fixes; record actual base SHA/contract commit/mode/owners. Verify spec
  acceptance1–12 against locations and commands, then code quality. Any
  delegated reviewer receives the same approved context/file ownership;
  do not restart brainstorming or let implementers approve their own checks.
- [ ] Resolve verified findings and reopen affected track review/test gates;
  no passing evidence copied from previous content.
- [ ] Run root documentation/workflow/parity/security checks:

```bash
bun run check:workflow
bun run check:parity
bun run check:security
git diff --check
```

  Run shared `bun run gate`, API `bun run test` and `bun run test:migration`
  and `bun run gate`, web `bun run gate`, `bun run test:ui`, `bun run build`
  for final content. Root gate alone does not cover all those tests.
- [ ] Write actual evidence report: command/cwd/content SHA/exit/freshness,
  RED/GREEN cases, migration and indexes, browser/Excel artifacts, security/
  quality findings, approvals, remaining risks. K6/TestSprite skipped—not
  requested. Do not invent logs or fill security PASS before reviews.
- [ ] Verify staged files with `git diff --cached --check`; commit coherent
  final evidence with Conventional Commit and hooks enabled. Implementation
  finish must not rewrite unrelated docs or user changes.
- [ ] Use finishing-a-development-branch for integration decision. Publishing/
  push/PR follows session authorization and tool permissions; expose draft
  readiness if checks blocked. PR to main describes concrete user outcome,
  the minimal retry checkpoint, CSV/print scope and fresh validation. Inspect
  current CI/reviews before any ready-to-merge claim. No deploy implied.

**Verification:** approved requirements implemented and independently checked,
track/whole-branch reviews closed, current gates pass, limitations reported;
Implementation complete ≠ Ready to merge ≠ Ready to deploy.

## SOP Compliance carried into execution

| Backend rule | Task/evidence |
| --- | --- |
| R005/CS1 shared SSOT/base pairs | Task3 tested contract + BE re-export; Task10 direct FE imports |
| R002 mutation audit | Task9 preview/execute audit, enqueue wording accurate |
| R003 transactions/data integrity | Task8 advisory→FG→RM locks, item/checkpoint same commit |
| R007 single-write error mapping | Task7/8 scoped Prisma exception checks; no silent P2002 replay |
| R004/R006 JSON/default routes | Task9 sendSuccess; CSV documented file-response exception |
| D1/N1/N2/L1-L3/B1/S1/C1/C2 | Task4–9 helpers at service boundary, architecture gates17/20 |
| Index design | Task2 checkpoint PK; Task4 existing item indexes/EXPLAIN |
| SQL typing/whitelist/R001/R008 | Tasks4/5/8, typed rows/TransactionClient/parameterized fragments |
| R009/F007 no coerce | Task3 explicit CSV boundary + strict wire/URL helpers |
| Import pipeline | Tasks6–9 Redis/BullMQ separate worker, owner/caps/lock/checkpoint tests |
| Export CSV | Tasks3/5/9/15 exact headers, BOM/CRLF/cap/round-trip/Excel |
| Backend scoped tests/security/quality | Tasks16/17/20; real Prisma, narrow Redis/queue mocks only |

| Frontend rule | Task/evidence |
| --- | --- |
| F001/F006 type safety/returns | Tasks10/11/13/14; web typecheck/security/quality |
| F002/F004 mutation names/generics | Tasks11/13/14 useForm/useAction with explicit Response/ApiClientError/Request |
| F003 component size advisory | Tasks12–14 split table/detail/wizard/actions; component-refactoring only if >400 |
| F005 no mirrors | Task3 canonical schema; Tasks10/11 FE wrapper maps shared fields |
| F007 no coerce | Task3 conversion boundary; Task11 shared validated URL helpers |
| FS1/FL1-FL3/FN1 | Tasks10–14 own transport, shared query/hook imports allowed, leaf-prefix files; FL1–FL3 cover schema/service/query boundaries, while helper placement is a separate ownership review |
| UI/print | Tasks12/14/15 full-width semantic tokens/Poppins/grayscale print/browser evidence |
| RBAC | Tasks9/11/12/13/14/16/18 non-system actors, routes/Can/sidebar |
| Testing/security/quality | Tasks15/18/19/20 logic RED/GREEN; visual presentation checks; existing UI suite retained |

## Evidence ledger during execution

Use the verification report from Task15 and update one row after each task.
Fields: task, layer, owner, inherited mode, base/contract/content SHA, loaded
skills, exact touched files, RED/GREEN/visual commands and exits, SOP rule
locations, findings/remediation/re-review, user checkpoint when applicable.
Unavailable command/fixture has explicit reason and remaining work; blanks
are not evidence. Database evidence and actual contract SHA are populated
before consumer dispatch. Only controller edits this plan/ledger.

## Plan self-review and requirement coverage

| Spec acceptance | Tasks |
| --- | --- |
| 1 partition/empty/Others/deleted/search/page | 4,11,12,15 |
| 2 full ordered collapse/barcode/description/count | 3,12,15 |
| 3 replace/append/new/empty descriptions | 6,8,13,15 |
| 4 duplicates/flags/order | 3,5,8,12,15 |
| 5 invalid group/master validation | 3,6,8,13,15 |
| 6 locked master/concurrency/atomicity | 8,9,16,17 |
| 7 retry/crash/mode/cache/counters | 2,7,8,9,13,15 |
| 8 statuses/RBAC/owner | 7,9,11,15,16,18 |
| 9 CSV round-trip/empty barcode/formula/leading zero | 3,5,6,15 |
| 10 all-results/cap race/MIME/headers | 5,9,10,14,15 |
| 11 single/list/no-recipe print/popup/escaping | 10,14,15,18 |
| 12 cache invalidation/both-table transitions | 11,13,15,19 |

The two-model draft was replaced by one checkpoint with no job lifecycle
persistence. Status404 after queue eviction is intentional compatibility.
Every code task names layer skills/owner/dependency/verification; scope,
type/function naming and placeholder scan reviewed before plan submission.
Execution mode/executor PENDING is the required authoring state, not an
unfinished business requirement. No implementation commands have been run
during authoring.

## User handoff after plan review

First approve this revised spec/plan. Only then choose execution mode:
1 = FULL EXECUTION; 2 = STEP-BY-STEP. Record that choice in Execution Context.
After mode, ask executor: subagent-driven with two-stage reviews (recommended)
or inline executing-plans. Resolve worktree before execution. FULL still stops
at canonical fixed security/code-review gates; STEP stops before every layer
and after gate findings. Do not interpret a mode number as executor choice.

## Task16 approved remediation evidence — 2026-10-01

User approved remediation and continuation. S01 RED2 failures, GREEN6 lifecycle tests; owned session before lock/checkpoint, foreign/missing404, expired owner evidence never enqueues. Q01 RED2 outcomes, GREEN84 recipe/RM tests with250 assertions after intentional worker assertion changes. API gate passed. Migration14 pass/2 unchanged Purchase guards; no DB/env override. Security report re-reviewed and updated PASS for scoped backend inspection; Task17 quality gate remains separate.

## Task17 approved follow-up — 2026-10-01

User “Lanjutkan” approved both suggestions. Retry progress RED/GREEN; four real PostgreSQL FG-lock barrier cases cover import/manual upsert/delete both orders and replay. Focused bulk/worker19 pass65 assertions. Backend quality re-review closes both suggestions; API gate repeated. Browser UIT remains explicitly deferred; Purchase migration guards unchanged.

## Final architecture correction — 2026-10-01

The earlier checkpoint migration entries are historical and superseded. The
current implementation follows `backend-import-pipeline`: Redis owns preview
and temporary result summaries, BullMQ owns lifecycle/progress/terminal result,
and the worker performs chunked transactional upserts. `FGRecipeImportCheckpoint`,
its Prisma model, migration, and migration test were removed. No additional
database table or environment is required for recipe import.

## Task18 security checkpoint — 2026-10-01

frontend-security-review and rbac-permissions applied inline: route/Can/sidebar, credential persistence, redirects, React text/canonical print escaping, apiFetch auth behavior and env inspected. F01 medium: refetchInterval does not stop on401/403/429 despite retry:false; no review fix applied before approval. Report frontend-security-evidence.md. Checkpoint approved by latest user instruction; F01 fixed and re-reviewed; UIT browser remains deferred.

## Final execution authorization — 2026-10-01

User “lanjutkan semua Task hingga selesai kecuali UIT Browser” authorizes every remaining implementation/review remediation checkpoint. FULL / INLINE continues in existing workspace. Browser U01–U22 remain BLOCKED. Task18 F01 RED3 -> GREEN6 and code re-review closed. Task19 feature-layer helper ownership and popup exception recovery fixed; popup RED1 -> GREEN5, combined14 tests pass. The helper relocation is not an FL1–FL3 architecture finding. Task20 whole-branch review and comprehensive checks executed; final results/limitations in verification report. Historical pending/unchecked entries above remain the original step-level ledger; final status matrix below supersedes checkpoint-pending text without claiming unrun visual checks.

| Tasks | Final status |
| --- | --- |
| 1–14 | Implementation complete; scoped contracts/backend/frontend tests recorded in commits/evidence |
| 15 | Documentation/Postman/integration complete; UIT browser deferred by user; real Excel opening blocked because Excel and Orca CLI unavailable |
| 16–18 | Scoped security/backend quality findings remediated and re-reviewed |
| 19 | Frontend quality findings remediated; final automated checks in verification report; browser visual evidence deferred |
| 20 | Whole-branch review and automated CI verification completed; historical Purchase failures resolved in local CI remediation on2026-10-01. Browser UIT/Excel visual evidence remain deferred; see latest verification section. |

No new database, .env.test override, dev fixture/account, browser UIT, remote publish, merge or deploy performed. Existing user spec edits are preserved unstaged.

Final implementation commit29f1850. Root workflow/parity/security/diff checks PASS after commit; security checker79 files/2 scopes. Existing spec edits preserved. Complete automated counts: shared332; recipe/BOM89; FE logic762/UI667; API whole-suite2311 pass/30 Purchase failures; migration14 pass/2 Purchase guard errors. Scoped implementation complete; integration remains blocked as recorded.

## DeepSeek review remediation — 2026-10-01

**REQUIRED SKILL:** receiving-code-review, systematic-debugging, backend-service, backend-controller-routes, backend-schema-dto, backend-type-safety, backend-import-pipeline, backend-testing, frontend-schema-dto, frontend-service, frontend-query-hooks, frontend-type-safety, frontend-ui-design, frontend-testing, backend-security-review, frontend-security-review, verification-before-completion.

User approved fixing verified review findings; FULL/INLINE and existing workspace continue. Initial HEAD3cc693ba security gate PASS; C1a–c are historical, C1d stale hashes/docs fixed. Public preview schema excludes worker master IDs; internal snapshot schema retains identity for master-lock validation. Snapshot gzip-base64 reduces Redis storage without changing caps/TTL/owner/idempotency. Completed status uses checkpoints and returns409 if incomplete. PUT audit distinguishes missing/empty and populated BOM under same lock. FE shared CRUD response parsing, typed Query test objects, row-only form subscriptions, explicit buttons and stable columns implemented. N3 ordinal stateless row key retained for duplicates; N4 namespaced UI-only schema exception retained. S3 mitigated, full snapshot/session-count memory remains a capacity consideration. Final code/test/review details live in review-issues.md and verification.md. No database/schema migration, env override, Purchase change or browser UIT.
