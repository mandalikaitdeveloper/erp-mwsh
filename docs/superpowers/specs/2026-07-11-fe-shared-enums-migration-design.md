# FE Enum Migration to @erp/shared (SP4a) — Design Spec

- **Date:** 2026-07-11
- **Status:** Approved (brainstorm), pending implementation plan
- **Sub-project:** SP4a (first, safe slice of SP4). SP1–SP3 done. SP4b (deferred) = schema-mirror deletion + 5 feature merges + orphan disposition + `--strict` flip.
- **Scope:** Repoint every frontend `@/shared/types` enum import to `@erp/shared`, retire the now-duplicated enum block in the FE-local types file, and fully migrate the one clean schema module (`activity-log`). **Frontend only — no `apps/api` / `packages/shared` changes.**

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
- `activity-log` is a false positive in the earlier count — it defines `LOG_ACTIVITIES`/`LogActivitySchema`/`LogActivity` **locally** and does not import `@/shared/types`. Its shared counterpart `packages/shared/src/activity-log/activity-log.schema.ts` exists and is complete (uses `LogActivities` from `@erp/shared/enums`).
- `@erp/shared` is already an `apps/web` dependency + resolves under bundler resolution (verified in SP2).
- Parity gate (SP3): `enum 0 error, module 60 warn`. SP4a must not change either count (no dir/enum structural change).

## 4. Execution Model

### 4.1 Repoint the 20 enum importers
For each of the 20 files, change the import source only:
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

### 4.3 Fully migrate `activity-log`
- Delete `apps/web/src/features/activity-log/activity-log.schema.ts` (local `LOG_ACTIVITIES` + `LogActivity*` + Query/Response/Request schemas).
- Repoint its consumers (service, hooks, components) to `@erp/shared/activity-log/activity-log.schema`.
- **Name reconciliation:** FE uses `LOG_ACTIVITIES` (array), `LogActivitySchema` (`z.enum`), `LogActivity` (type). Shared exposes `LogActivities` (array, from `@erp/shared/enums`) + `Query/Response/RequestActivityLogSchema` + DTOs. Map consumers accordingly (`LogActivity` → `z.infer` of shared enum or the shared DTO; `LogActivitySchema` → `z.enum(LogActivities)` from `@erp/shared`). Verify `LOG_ACTIVITIES` values match `LogActivities`; if they differ, **stop** — that is a real contract discrepancy, not a mechanical rename.

## 5. Verification (per step + final)

- `bunx turbo run typecheck` → web 0 errors (repoints resolve; activity-log consumers resolve).
- `cd apps/web && vitest run` → affected-module tests pass (activity-log + any repointed feature with tests). No behavior change expected.
- `grep -rE "from ['\"]@/shared/types['\"]" apps/web/src` returns **only** files importing the retained FE-only types (or empty).
- No deleted symbol still imported: for each removed export, `grep -r "<name>" apps/web/src` is empty.
- `bun scripts/check-parity.ts` → `enum-parity: 0 error`, `module-parity: 60 warn` (unchanged).
- Scope: `git diff --name-only main..HEAD` touches only `apps/web/**` (+ this spec/plan). No `apps/api`, no `packages/shared`.

## 6. Cross-SP Handoff (SP4b)

SP4b picks up everything deferred: delete the preprocessed schema mirrors (import shared base + re-layer FE preprocessing per `frontend-schema-dto`), merge the 5 duplicated feature pairs (`fg/rm/outlet/warehouse/unit` in `master/` + `inventory/`), classify + dispose the 11 orphan routes (delete/keep/rename — a product decision), then flip `--strict` on in `lefthook.yml` + CI so module-parity becomes enforced.

## 7. Risks

| Risk | Mitigation |
|---|---|
| A deleted `@/shared/types` symbol is still imported somewhere non-obvious | Per-symbol `grep` before deletion (§4.2, §5); delete only zero-importer symbols. |
| `activity-log` `LOG_ACTIVITIES` values differ from shared `LogActivities` | §4.3 stop-condition: verify value equality; a diff is a real discrepancy, escalate not rename. |
| Repoint accidentally changes behavior | Import-source-only change; identical symbol names + values (SP3-proven). typecheck + vitest confirm. |
| Parity count drifts | SP4a makes no dir/enum structural change; §5 asserts `60 warn` unchanged. |

## 8. SOP Compliance

**N/A.** SP4a changes only `apps/web/**` (frontend import repoints + one FE schema deletion + FE-local types trim). No changes under `apps/api/src/modules/**` — backend SOP design gate does not apply.
