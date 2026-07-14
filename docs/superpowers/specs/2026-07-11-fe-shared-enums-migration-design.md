# FE Enum Migration to @erp/shared (SP4a) — Design Spec

- **Date:** 2026-07-11
- **Status:** Approved (brainstorm), pending implementation plan
- **Sub-project:** SP4a (first, safe slice of SP4). SP1–SP3 done. SP4b (deferred) = schema-mirror deletion + 5 feature merges + orphan disposition + `--strict` flip.
- **Scope:** Repoint every frontend `@/shared/types` enum import to `@erp/shared`, retire the now-duplicated enum block in the FE-local types file, and convert `activity-log` to the thin-file pattern (shared re-exports + FE-only additions). **Frontend only — no `apps/api` / `packages/shared` changes.**

---

## 1. Goal

Remove the frontend's duplicated enum source. SP1 put the canonical enums in `@erp/shared/enums`; SP2 documented FE importing from `@erp/shared`; but 20 FE files still import enums from the FE-local `apps/web/src/shared/types.ts`. SP4a repoints them and deletes the duplicated enum definitions — a single enum source in code, zero behavior change.

## 2. Non-Goals

- No touching the schema **mirrors** that carry FE-only form preprocessing (`emptyToNull`, `queryBool`, `.refine`, `.transform`) — `suppliers/supplier`, `inventory/fg`, `inventory/rm`, `user/user`, and the DUP set. Those migrate in **SP4b** when their modules are restructured (avoids rework).
- No feature **moves/merges**, no **orphan** deletion, no **`--strict`** flip — all **SP4b**.
- No `apps/api` or `packages/shared` changes.

## 3. Current State (facts)

- `apps/web/src/shared/types.ts` exports: canonical enums (`STATUS`, `FG_STATUS`, `ROLE`, `GENDER`, `ISSUANCE_TYPE`, `SupplierSource`, `TRANSFER_*`, `MOVEMENT_*`, `WAREHOUSE_TYPE`, `OUTLET_TYPE`), their `z.enum` wrappers + DTO types, `ApiSuccessResponse`/`Errors`, and FE-only helper types.
- **20 files** import from `@/shared/types` (features `.ts` + `.tsx` components). The **union of symbols imported** is exactly 8, all present in `@erp/shared`: `FG_STATUS`, `GENDER`, `OUTLET_TYPE`, `SupplierSource`, `WAREHOUSE_TYPE`, `FGStatusEnumDTO`, `OutletTypeDTO`, `WarehouseTypeDTO`.
- **FE-only** exports (NOT in `@erp/shared`, must stay): `ImportPreviewResponseDTO`, `IssuanceTypeEnumDTO`, `RedisProduct`, `RedisRawMaterial`. None of the 20 import these.
- `activity-log` does not import `@/shared/types` (defines `LOG_ACTIVITIES`/`LogActivitySchema`/`LogActivity` locally). **It is NOT a clean 1:1 mirror** (corrected on review): the FE file carries **3 FE-only exports absent from shared** — `ResponseActivityLogListSchema` (+`ResponseActivityLogListDTO`), `CLEAN_JOB_STATES`, `CleanJobState` — so the file cannot simply be deleted. Values of `LOG_ACTIVITIES` are verified identical to shared `LogActivities` and the Prisma enum (`CREATE/UPDATE/DELETE/CLEAN/LOGIN/LOGOUT`). Shared additionally exports `ParamActivityLogSchema` (FE lacks it — fine).
- `@erp/shared` is already an `apps/web` dependency. **No production `@erp/shared` import exists in `apps/web/src` yet** — prior "verified" resolution was a synthetic tsc probe with its own minimal tsconfig, not the real app tsconfig/vite pipeline. SP4a is the first real use → §4.1 mandates a smoke-test-first step.
- `@/shared/types` exports **both** `const SupplierSource` and `type SupplierSource` under one name; `@erp/shared` exports only the const (the type is `SupplierSourceDTO`). Both current import-sites (`suppliers/supplier.schema.ts`, `inventory/rm/rm.schema.ts`) use it in **value position only** (verified), so the repoint is safe — but the trim step must re-confirm no type-position import appears (§5).
- Parity gate (SP3): `enum 0 error, module 60 warn`. SP4a must not change either count (no dir/enum structural change).

## 4. Execution Model

### 4.1 Repoint the 20 enum importers — smoke-test first
**Step 0 (smoke test):** repoint exactly ONE file (`apps/web/src/features/suppliers/supplier.schema.ts`), then run the real gates — `cd apps/web && bun run typecheck` and `bunx vite build` (or the dev-server boot) — to prove `@erp/shared` resolves under the app's actual tsconfig (`verbatimModuleSyntax`, bundler resolution) and vite pipeline. This is the first production `@erp/shared` import in the frontend; if it fails, stop and fix resolution before any batch work.

Then, for the remaining files, change the import source only:
```ts
// before
import { FG_STATUS, GENDER, type FGStatusEnumDTO } from "@/shared/types";
// after
import { FG_STATUS, GENDER, type FGStatusEnumDTO } from "@erp/shared";
```
Symbol names are identical; values are identical (SP3 enum-parity proves `@erp/shared` == Prisma == the FE arrays). No other line changes.

### 4.2 Trim `apps/web/src/shared/types.ts`
After all repoints:
- **Delete** each enum array, `z.enum` wrapper, DTO type, and `ApiSuccessResponse`/`Errors` **iff it has zero remaining importers** in `apps/web/src` (deterministic `grep` per symbol before deleting).
- **Keep** the FE-only types: `ImportPreviewResponseDTO`, `IssuanceTypeEnumDTO`, `RedisProduct`, `RedisRawMaterial` (and anything else still imported).
- The file remains (trimmed), not deleted — it still holds FE-only helper types.

### 4.3 Migrate `activity-log` to the thin-file pattern (NOT delete — corrected on review)
The FE file carries 3 FE-only exports (`ResponseActivityLogListSchema`+DTO, `CLEAN_JOB_STATES`, `CleanJobState`) that shared lacks, so it becomes a **thin local file** per SP2's `frontend-schema-dto` rule ("local file only for FE-only content"), not a deletion:
- **Replace the mirrored parts** (`QueryActivityLogSchema`, `ResponseActivityLogSchema`, `RequestActivityLogSchema` + DTOs) with `export ... from "@erp/shared/activity-log/activity-log.schema"` re-exports.
- **Replace the local enum trio:** `LOG_ACTIVITIES` → re-export `LogActivities` from `@erp/shared` (keep the old name as an alias re-export if consumers use it, or update consumers — implementer's choice, verified by typecheck); `LogActivitySchema` → `z.enum(LogActivities)`; `LogActivity` → `(typeof LogActivities)[number]`. Values verified identical (`CREATE/UPDATE/DELETE/CLEAN/LOGIN/LOGOUT`); if a diff ever appears, **stop** — real contract discrepancy, escalate.
- **Keep** the 3 FE-only exports (`ResponseActivityLogListSchema`+DTO = FE list-envelope composition; `CLEAN_JOB_STATES`/`CleanJobState` = FE job-status UI state) in the thin file, now composing over the re-exported shared schema.
- Consumers keep importing from `./activity-log.schema` — **no consumer path changes**.

## 5. Verification (per step + final)

- `bunx turbo run typecheck` → web 0 errors (repoints resolve; activity-log consumers resolve).
- `cd apps/web && vitest run` → affected-module tests pass (activity-log + any repointed feature with tests). No behavior change expected.
- `grep -rE "from ['\"]@/shared/types['\"]" apps/web/src` returns **only** files importing the retained FE-only types (or empty).
- No deleted symbol still imported: for each removed export, `grep -r "<name>" apps/web/src` is empty. Specifically re-confirm no **type-position** use of `SupplierSource` remains before removing the `type SupplierSource` alias (§3).
- Smoke-test gate (§4.1 Step 0) passed before any batch repoint: one-file repoint + real `apps/web` typecheck + vite build.
- `bun scripts/check-parity.ts` → `enum-parity: 0 error`, `module-parity: 60 warn` (unchanged).
- Scope: `git diff --name-only main..HEAD` touches only `apps/web/**` (+ this spec/plan). No `apps/api`, no `packages/shared`.

## 6. Cross-SP Handoff (SP4b)

SP4b picks up everything deferred: delete the preprocessed schema mirrors (import shared base + re-layer FE preprocessing per `frontend-schema-dto`), merge the 5 duplicated feature pairs (`fg/rm/outlet/warehouse/unit` in `master/` + `inventory/`), classify + dispose the 11 orphan routes (delete/keep/rename — a product decision), then flip `--strict` on in `lefthook.yml` + CI so module-parity becomes enforced.

## 7. Risks

| Risk | Mitigation |
|---|---|
| First real `@erp/shared` import in the frontend fails under the app's actual tsconfig/vite (prior verification was a synthetic probe) | §4.1 Step 0 smoke test: one file first, real typecheck + vite build, before any batch repoint. |
| A deleted `@/shared/types` symbol is still imported somewhere non-obvious | Per-symbol `grep` before deletion (§4.2, §5); delete only zero-importer symbols. |
| `SupplierSource` dual export (`const` + `type` under one name) — shared has const only | Both import-sites verified value-position today; §5 re-confirms no type-position use before removing the type alias; type users get `SupplierSourceDTO`. |
| Deleting FE-only activity-log exports (`ResponseActivityLogListSchema`, `CLEAN_JOB_STATES`, `CleanJobState`) breaks consumers | §4.3 thin-file pattern keeps them; no consumer path changes. |
| `activity-log` `LOG_ACTIVITIES` values differ from shared `LogActivities` | Verified identical now; §4.3 stop-condition stays: any future diff is a real discrepancy, escalate not rename. |
| Repoint accidentally changes behavior | Import-source-only change; identical symbol names + values (SP3-proven). typecheck + vitest confirm. |
| Parity count drifts | SP4a makes no dir/enum structural change; §5 asserts `60 warn` unchanged. |

## 8. SOP Compliance

**N/A.** SP4a changes only `apps/web/**` (frontend import repoints + one FE schema deletion + FE-local types trim). No changes under `apps/api/src/modules/**` — backend SOP design gate does not apply.
