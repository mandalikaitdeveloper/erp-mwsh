# FE Enum Migration to @erp/shared (SP4a) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Repoint all 20 frontend `@/shared/types` enum imports to `@erp/shared`, convert `activity-log` to the thin-file pattern, and trim the duplicated enum block from `apps/web/src/shared/types.ts` — zero behavior change.

**Architecture:** Smoke-test one file first (first-ever production `@erp/shared` import in the frontend), then batch-repoint the rest (import-source-only edits), then rewrite `activity-log.schema.ts` as shared re-exports + FE-only additions (consumer paths unchanged), then per-symbol-grep trim of `@/shared/types`. Every task gates on the real `apps/web` typecheck; activity-log additionally gates on its existing schema test.

**Tech Stack:** TypeScript 6 (`verbatimModuleSyntax`, bundler resolution), Vite 8, Vitest 4, zod 4.4.3, `@erp/shared` workspace package.

## Global Constraints

- **Frontend only:** every change under `apps/web/**`. No `apps/api`, no `packages/shared`.
- Import swaps are **source-only**: symbol names stay identical; no other line may change in repointed files.
- `@/shared/types` symbols are deleted **only** with zero remaining importers (per-symbol grep first). FE-only types stay: `ImportPreviewResponseDTO`, `IssuanceTypeEnumDTO`, `RedisProduct`, `RedisRawMaterial`.
- activity-log: FE-only exports (`ResponseActivityLogListSchema`+DTO, `CLEAN_JOB_STATES`, `CleanJobState`) MUST survive; consumer import paths MUST NOT change. If `LOG_ACTIVITIES` values ever differ from shared `LogActivities` — STOP, escalate (verified identical today: CREATE/UPDATE/DELETE/CLEAN/LOGIN/LOGOUT).
- Verification invariants: `apps/web` typecheck 0 errors; `bun scripts/check-parity.ts` stays `enum-parity: 0 error, module-parity: 60 warn`; vitest affected tests pass.
- Branch `feature/fe-cleanup-parity`; explicit git staging (never `git add -A`); commit trailer `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.

---

## File Structure

**Modified:**
- 20 feature files (import line only) — full list in Task 1 + Task 2.
- `apps/web/src/features/activity-log/activity-log.schema.ts` — rewritten as thin file (Task 3).
- `apps/web/src/shared/types.ts` — enum block removed, FE-only types kept (Task 4).

**No files created or deleted.**

---

### Task 1: Smoke test — first production `@erp/shared` import

**Files:**
- Modify: `apps/web/src/features/suppliers/supplier.schema.ts:2`

**Interfaces:**
- Produces: proof that `@erp/shared` resolves under the app's real tsconfig + vite pipeline. Tasks 2–4 depend on this gate.

- [ ] **Step 1: Repoint exactly one import line.**

Old (line 2):
```ts
import { SupplierSource } from "@/shared/types";
```
New:
```ts
import { SupplierSource } from "@erp/shared";
```

- [ ] **Step 2: Real typecheck gate.**

Run: `cd apps/web && bun run typecheck`
Expected: exit 0, 0 errors. (`SupplierSource` const array resolves from `@erp/shared`; value-position usage `z.enum(SupplierSource)` unchanged.)

- [ ] **Step 3: Real vite build gate.**

Run: `cd apps/web && bun run build 2>&1 | tail -3`
Expected: build completes (`✓ built` / nitro output), no resolve error for `@erp/shared`.
If either gate fails: STOP — fix `@erp/shared` resolution (exports map / tsconfig) before any batch work; do not proceed to Task 2.

- [ ] **Step 4: Commit.**
```bash
git add apps/web/src/features/suppliers/supplier.schema.ts
git commit -m "refactor(web): first @erp/shared enum import (smoke test, suppliers)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: Batch repoint the remaining 19 files

**Files (modify import line only, same swap `"@/shared/types"` → `"@erp/shared"`):**
```
apps/web/src/features/master/outlet/use.outlet-picker.ts:5
apps/web/src/features/master/outlet/outlet.service.ts:2
apps/web/src/features/master/fg/fg.schema.ts:2
apps/web/src/features/master/warehouse/warehouse.schema.ts:2
apps/web/src/features/master/warehouse/use.warehouse-picker.ts:5
apps/web/src/features/inventory/outlet/outlet.schema.ts:2
apps/web/src/features/inventory/outlet/components/index.tsx:13
apps/web/src/features/inventory/outlet/components/outlet-form-dialog.tsx:21
apps/web/src/features/inventory/fg/fg.service.ts:3
apps/web/src/features/inventory/fg/fg.schema.ts:2
apps/web/src/features/inventory/fg/use.fg.ts:8
apps/web/src/features/inventory/fg/components/fg-filter-dialog.tsx:14
apps/web/src/features/inventory/fg/components/form/create.tsx:13
apps/web/src/features/inventory/fg/components/form/edit.tsx:15
apps/web/src/features/inventory/fg/components/table/columns.tsx:15
apps/web/src/features/inventory/warehouse/warehouse.schema.ts:2
apps/web/src/features/inventory/warehouse/components/index.tsx:13
apps/web/src/features/inventory/warehouse/components/warehouse-form-dialog.tsx:21
apps/web/src/features/inventory/rm/rm.schema.ts:2
```

- [ ] **Step 1: Apply the swap to all 19 files** (portable loop — BSD sed, while-read):

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN
grep -rlE "from ['\"]@/shared/types['\"]" apps/web/src --include="*.ts" --include="*.tsx" | while IFS= read -r f; do
  sed -i '' 's#from "@/shared/types"#from "@erp/shared"#g' "$f"
done
```
(Each file's import keeps its exact symbol list — `import { OUTLET_TYPE, type OutletTypeDTO } from "@erp/shared";` etc. Only the source string changes.)

- [ ] **Step 2: Verify zero `@/shared/types` imports remain in features.**

Run: `grep -rnE "from ['\"]@/shared/types['\"]" apps/web/src --include="*.ts" --include="*.tsx" || echo "ALL REPOINTED"`
Expected: `ALL REPOINTED`.

- [ ] **Step 3: Typecheck gate.**

Run: `cd apps/web && bun run typecheck`
Expected: exit 0. (All 8 symbols — `FG_STATUS, GENDER, OUTLET_TYPE, SupplierSource, WAREHOUSE_TYPE, FGStatusEnumDTO, OutletTypeDTO, WarehouseTypeDTO` — exist in `@erp/shared` with identical names.)

- [ ] **Step 4: Affected vitest (fg has tests).**

Run: `cd apps/web && bunx vitest run src/test 2>&1 | tail -4`
Expected: suites pass (no behavior change — values identical per SP3 enum-parity).

- [ ] **Step 5: Commit (explicit paths).**
```bash
git add apps/web/src/features
git commit -m "refactor(web): repoint enum imports @/shared/types -> @erp/shared (19 files)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```
(`git add apps/web/src/features` is acceptable here: Step 2 proved the only diffs under it are the 19 import lines.)

---

### Task 3: activity-log → thin-file pattern

**Files:**
- Modify: `apps/web/src/features/activity-log/activity-log.schema.ts` (full rewrite)
- Test (existing, regression net): `apps/web/src/test/activity-log/activity-log.schema.test.ts`

**Interfaces:**
- Consumes: `@erp/shared/activity-log/activity-log.schema` (exports `Query/Response/RequestActivityLogSchema` + DTOs, `ParamActivityLogSchema`+DTO) and `LogActivities` from `@erp/shared`.
- Produces: same export surface as today — `LOG_ACTIVITIES`, `LogActivitySchema`, `LogActivity`, `Query/Response/RequestActivityLogSchema`+DTOs, `ResponseActivityLogListSchema`+DTO, `CLEAN_JOB_STATES`, `CleanJobState` — so NO consumer changes (8 consumers keep importing `./activity-log.schema`).

- [ ] **Step 1: Run the existing schema test BEFORE the change (baseline green).**

Run: `cd apps/web && bunx vitest run src/test/activity-log 2>&1 | tail -3`
Expected: PASS (baseline).

- [ ] **Step 2: Rewrite `activity-log.schema.ts` as the thin file:**

```ts
import { z } from "zod";
import { LogActivities } from "@erp/shared";
import { ResponseActivityLogSchema } from "@erp/shared/activity-log/activity-log.schema";

// Contract = single source in @erp/shared; this file only re-exports it and
// adds FE-only compositions (list envelope, clean-job UI states).
export {
    QueryActivityLogSchema,
    type QueryActivityLogDTO,
    ResponseActivityLogSchema,
    type ResponseActivityLogDTO,
    RequestActivityLogSchema,
    type RequestActivityLogDTO,
} from "@erp/shared/activity-log/activity-log.schema";

// Legacy FE names, aliased to the shared canonical enum (values identical).
export const LOG_ACTIVITIES = LogActivities;
export const LogActivitySchema = z.enum(LogActivities);
export type LogActivity = (typeof LogActivities)[number];

// ─── FE-only: list envelope composition ───────────────────────────
export const ResponseActivityLogListSchema = z.object({
    items: z.array(ResponseActivityLogSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
});
export type ResponseActivityLogListDTO = z.infer<typeof ResponseActivityLogListSchema>;

// ─── FE-only: clean-job status (BullMQ states shown in UI) ────────
export const CLEAN_JOB_STATES = [
    "waiting",
    "active",
    "completed",
    "failed",
    "delayed",
] as const;
export type CleanJobState = (typeof CLEAN_JOB_STATES)[number];
```

- [ ] **Step 3: Run the existing schema test AFTER (must stay green — same surface, same values).**

Run: `cd apps/web && bunx vitest run src/test/activity-log 2>&1 | tail -3`
Expected: PASS, same suite counts as Step 1.

- [ ] **Step 4: Typecheck gate (all 8 consumers resolve unchanged).**

Run: `cd apps/web && bun run typecheck`
Expected: exit 0.

- [ ] **Step 5: Commit.**
```bash
git add apps/web/src/features/activity-log/activity-log.schema.ts
git commit -m "refactor(web): activity-log schema -> thin file over @erp/shared

Mirrored Query/Response/Request now re-export the shared contract; FE-only
list envelope + CLEAN_JOB_STATES kept. Consumer paths unchanged.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: Trim `@/shared/types` + final verification

**Files:**
- Modify: `apps/web/src/shared/types.ts`

- [ ] **Step 1: Per-symbol zero-importer proof BEFORE deleting.**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN
for s in STATUS FG_STATUS ROLE GENDER ISSUANCE_TYPE SupplierSource SupplierCurrency \
         TRANSFER_STATUS TRANSFER_LOCATION_TYPE MOVEMENT_TYPE MOVEMENT_ENTITY_TYPE \
         MOVEMENT_LOCATION_TYPE MOVEMENT_REF_TYPE WAREHOUSE_TYPE OUTLET_TYPE \
         WarehouseTypeEnumSchema OutletTypeEnumSchema RoleEnumSchema StatusEnumSchema \
         FGStatusEnumSchema GenderEnumSchema IssuanceTypeEnumSchema TransferStatusEnumSchema \
         TransferLocationTypeEnumSchema MovementTypeEnumSchema MovementEntityTypeEnumSchema \
         MovementLocationTypeEnumSchema MovementRefTypeEnumSchema \
         WarehouseTypeDTO OutletTypeDTO RoleEnumDTO StatusEnumDTO FGStatusEnumDTO \
         GenderEnumDTO ApiSuccessResponse Errors; do
  hits=$(grep -rn "\b$s\b" apps/web/src --include="*.ts" --include="*.tsx" | grep -v "src/shared/types.ts" | grep -c "$s" || true)
  [ "$hits" = "0" ] && echo "DELETABLE $s" || echo "KEEP      $s ($hits refs)"
done
```
Expected: all listed symbols `DELETABLE` (the 20 repoints + activity-log removed every importer; `ApiSuccessResponse`/`Errors` verified zero importers already). Any `KEEP` → leave that symbol in the file (do NOT force-delete) and note it in the commit message.

- [ ] **Step 2: Rewrite `apps/web/src/shared/types.ts`** keeping ONLY the FE-only block (plus any `KEEP` symbols from Step 1):

```ts
// FE-only shared types. Enums + HTTP envelope moved to @erp/shared (SP4a) —
// import them from "@erp/shared" instead.

export type ImportPreviewResponseDTO = {
    total: number;
    valid: number;
    invalid: number;
    preview: unknown[];
    errors: {
        row: number;
        error: unknown;
    }[];
};

// Issuance type exists only as an FE concept for now (no Prisma enum).
import { z } from "zod";
export const ISSUANCE_TYPE = ["OFFLINE", "ONLINE", "SPIN_WHEEL", "GARANSI_OUT", "B2B", "LAIN_LAIN", "BAGI_VIAL"] as const;
export const IssuanceTypeEnumSchema = z.enum(ISSUANCE_TYPE);
export type IssuanceTypeEnumDTO = z.infer<typeof IssuanceTypeEnumSchema>;

export type RedisProduct = {
    id: number;
    code: string;
    name: string;
    type?: string;
    size: string;
};

export type RedisRawMaterial = {
    id: number;
    name: string;
};
```
Note: `ISSUANCE_TYPE` also exists in `@erp/shared` — but `IssuanceTypeEnumDTO` is FE-only per the spec §3 comparison. If Step 1 marked `ISSUANCE_TYPE`/`IssuanceTypeEnumSchema` DELETABLE (no importer), drop them here too and keep only the three FE-only types; follow Step 1's evidence over this template.

- [ ] **Step 3: Full gates.**

Run: `cd apps/web && bun run typecheck` → exit 0.
Run: `cd apps/web && bunx vitest run 2>&1 | tail -4` → all suites pass.
Run: `cd /Users/mandalika/Documents/ERP-FLAMBOYAN && bun scripts/check-parity.ts | head -2 && bun scripts/check-parity.ts >/dev/null 2>&1; echo exit=$?`
Expected: `enum-parity: 0 error`, `module-parity: 60 warn`, `exit=0` (unchanged).

- [ ] **Step 4: Scope check.**

Run: `git diff --name-only main..HEAD | grep -vE "^apps/web/|^docs/superpowers/" || echo "FE ONLY"`
Expected: `FE ONLY`.

- [ ] **Step 5: Commit.**
```bash
git add apps/web/src/shared/types.ts
git commit -m "refactor(web): retire duplicated enum block from @/shared/types

Enums + envelope now come from @erp/shared (single source). FE-only types
(ImportPreviewResponseDTO, Redis*, issuance) retained.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review Notes

- **Spec coverage:** §4.1 smoke-first → Task 1 (one file + real typecheck + vite build, STOP-gate). §4.1 batch → Task 2 (19 exact files). §4.3 thin-file → Task 3 (full file content; FE-only exports kept; consumer paths unchanged; existing schema test as before/after regression net). §4.2 trim → Task 4 (per-symbol zero-importer proof, evidence-over-template rule). §5 gates → Tasks 1–4 steps + Task 4 Step 3/4 (typecheck, vitest, parity 60-warn invariant, FE-only scope). §3 SupplierSource duality → covered by Task 4 Step 1 (`SupplierSource` in the grep list; both import-sites already repointed as value-position).
- **Placeholder scan:** all code steps carry complete code; all run steps carry command + expected output; no TBD.
- **Type consistency:** export names in Task 3 file match the FE consumer surface (`LOG_ACTIVITIES/LogActivitySchema/LogActivity/...List.../CLEAN_JOB_STATES/CleanJobState`) and the shared names (`LogActivities`, `Query/Response/RequestActivityLogSchema`) verified from the actual files. Task 4 symbol list matches the actual `@/shared/types` export inventory.
- **Behavior invariance:** no value changes anywhere; enum values proven identical by SP3's enforced enum-parity; activity-log surface identical (aliases). Existing tests + typecheck are the proof, run in every task.
