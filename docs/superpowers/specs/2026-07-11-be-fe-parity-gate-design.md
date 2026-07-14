# BE↔FE Parity Gate (SP3) — Design Spec

- **Date:** 2026-07-11
- **Status:** Approved (brainstorm), pending implementation plan
- **Sub-project:** SP3 of 4 (SP1 shared-types — DONE; SP2 skills — DONE; SP4 FE cleanup — next).
- **Scope:** A cross-package parity gate: `enum↔Prisma` value parity (enforced) + `module/path` parity BE↔FE (warn-only, becomes SP4's target list and flips to enforced in SP4).

---

## 1. Goal

Keep the BE↔FE contract structurally honest going forward:
1. **enum-parity (enforced):** the canonical `@erp/shared/enums` arrays must stay value-equal to the Prisma enums they mirror — so a Prisma enum change can't silently drift the shared contract.
2. **module-parity (warn-only now):** surface every frontend feature/route that has no backend module, and every FE path that doesn't mirror its BE module — producing the precise cleanup/reorg list for SP4.

## 2. Non-Goals

- No FE code changes, no orphan deletion, no path reorg — that is **SP4**. SP3 only *detects*.
- No change to the existing backend `check:conventions` / `check:arch` engines (they are apps/api-scoped; parity is cross-package).
- module-parity is **not enforced** in SP3 (it cannot pass until SP4).

## 3. Current State (facts)

- Check engines are apps/api-scoped: `apps/api/scripts/check-conventions.ts` (ts-morph, rules `r002..r007` in `scripts/conventions/`), `apps/api/src/test/arch/*.arch.test.ts` (archunit). Neither sees `apps/web`.
- `@erp/shared/enums.ts` (SP1): const arrays + `z.enum` wrappers + DTO types. Prisma enums in `apps/api/prisma/schema.prisma`: `STATUS, SupplierSource, SupplierCurrency, LogActivities, GENDER, FGStatus, WarehouseType, OutletType`.
- Root gate wiring already exists: `lefthook.yml` pre-commit runs `turbo run check --filter=...[HEAD]`; `.github/workflows/sop-gate.yml` runs backend checks with `working-directory: apps/api`.
- FE has ~9 orphan route dirs with no BE module (`bom, consolidation, finance, forecasts, manufacturing-v2, purchase, recipes, recomendation-v2, settings`) + path mismatches (`features/exchange-rate` vs BE `master/exchange-rate`, `features/inventory/unit` vs BE `master/unit`, etc.).

## 4. Architecture

**Home:** `scripts/check-parity.ts` (repo root, Bun). Cross-package — reads `apps/api/src/modules/**`, `apps/web/src/**`, `apps/api/prisma/schema.prisma`, `packages/shared/src/enums.ts`. Runs from repo root.

**Two checks, one script:**
| Check | Severity (SP3) | Exit impact |
|---|---|---|
| enum-parity | ERROR | non-zero on any mismatch |
| module-parity | WARN | zero (unless `--strict`) |

**Flags:** `--strict` promotes module-parity warnings to errors (exit 1). Off in SP3; **SP4 turns it on** after cleanup (one-line change to the wiring).

**Wiring:**
- Root `package.json`: `"check:parity": "bun scripts/check-parity.ts"`.
- Root `lefthook.yml` pre-commit: new job `parity` → `bun scripts/check-parity.ts` (global, always runs — not affected-filtered; the script is fast, reads a handful of files).
- Root `lefthook.yml` pre-push: same in the `gate` phase.
- CI: a step in `.github/workflows/sop-gate.yml` (root-cwd) → `bun scripts/check-parity.ts`.

**Output** (grouped, mirrors the conventions linter style):
```
enum-parity: 0 error
module-parity: 11 warn
  WARN orphan       (application)/bom            — no BE module
  WARN path         features/exchange-rate       — should be features/master/exchange-rate (BE application/master/exchange-rate)
  ...
<n> error, <m> warn
```
Exit: `errors > 0 ? 1 : 0` (module warnings never fail unless `--strict`).

## 5. enum-parity Logic (ERROR)

1. **Shared arrays:** `await import("packages/shared/src/enums.ts")`; keep exports whose runtime value is an array of strings (`Array.isArray(v) && v.every(x => typeof x === "string")`). This selects the const arrays and skips `z.enum` wrappers (ZodEnum objects) + DTO types (erased).
2. **Prisma enums:** read `apps/api/prisma/schema.prisma`; match `/^enum\s+(\w+)\s*\{([^}]*)\}/gm`; members = non-empty trimmed lines inside the block.
3. **Pairing:** normalize each name `n.replace(/_/g, "").toUpperCase()`; a shared array pairs with a Prisma enum iff normalized names are equal. (Auto-discovers `FGStatus↔FG_STATUS`, `WarehouseType↔WAREHOUSE_TYPE`, `OutletType↔OUTLET_TYPE`, and the exact-name pairs.)
4. **Compare:** member **sets** (order-independent). For a paired mismatch, report members present on one side only. Any mismatch → error.
5. **Unpaired** (shared-only `ROLE`/`MOVEMENT_*`/`TRANSFER_*`/`ISSUANCE_TYPE`; Prisma-only `LogActivities`) → printed as `info` (skipped), never an error.

Expected on current `main`: **0 errors** (SP1 authored the shared arrays to match Prisma).

## 6. module-parity Logic (WARN)

1. **BE module set:** every dir under `apps/api/src/modules/**` that contains a `*.route.ts` (a real endpoint surface). Record each by its path relative to `modules/application/` (e.g. `master/exchange-rate`, `inventory/fg`, `suppliers/fragrance`) + its leaf. `auth` (under `modules/auth`, outside `application/`) is a recognized module.
2. **FE surface set:** route dirs under `apps/web/src/app/(application)/<X>` (ignore `index.tsx`, `route.tsx`) and feature dirs under `apps/web/src/features/<X>` (+ nested sub-dirs).
3. **Classify each FE entry by leaf name:**
   - **orphan** — leaf not present anywhere in the BE module set → `WARN orphan: <fe-path> — no BE module`.
   - **path-mismatch** — leaf exists in BE, but the FE relative path ≠ the mirror target `features/<be-relative-path>` → `WARN path: <fe-path> — should be features/<be-relative-path> (BE application/<be-relative-path>)`.
   - **match** — FE relative path equals the mirror target → silent.
4. **`--strict`:** any warn (orphan or path) counts as an error → exit 1.

The warn list is the machine-generated SP4 backlog: orphans → delete; path-mismatches → move.

## 7. Testing

`scripts/check-parity.ts` is logic-bearing → TDD with fixtures (Bun test):
- **enum-parity:** fixture pair (matching enums → 0 error; a Prisma enum with an extra member → 1 error naming the member; a normalized-name pair `FG_STATUS`/`FGStatus` → matched).
- **module-parity:** fixture trees (an orphan FE dir → 1 orphan warn; an FE path not mirroring BE → 1 path warn; a correctly-mirrored dir → silent; `--strict` → those warns become errors).
- **integration on the real repo:** enum-parity 0 error; module-parity emits ≥ the 9 known orphans; exit 0 without `--strict`.

Tests live in `scripts/__tests__/check-parity.test.ts` (co-located under root `scripts/`); run via `bun test scripts/`. Fixtures under `scripts/__tests__/fixtures/` (tiny fake enum/schema/tree files).

## 8. Cross-SP Handoff

- **SP4** consumes the module-parity warn list (orphans to delete, paths to move), then **flips `--strict` on** (lefthook + CI) so module-parity becomes enforced once the tree is clean. The flip is a one-line wiring change named here.

## 9. Risks

| Risk | Mitigation |
|---|---|
| Prisma enum regex misses a block format (multi-line, comments) | Test fixture with comments + `@map`; the block regex tolerates inner comment lines (members = lines matching `/^\w+/`). |
| Importing `packages/shared/src/enums.ts` pulls zod at runtime | Fine — Bun runs TS; enums.ts only imports `zod` (already a dep). Filter to string arrays avoids touching the zod objects. |
| module-parity matcher too fuzzy → false orphans/mismatches | Warn-only in SP3, human-reviewed as the SP4 list; leaf-based orphan + explicit mirror-target path keeps it deterministic and readable. |
| Parity job slows pre-commit | Reads a handful of files (no ts-morph/archunit); sub-second. Not affected-filtered because it's global + cheap. |
| enum-parity false error on an intentionally shared-only enum | Only *paired* (normalized-name-equal) enums are compared; unpaired are skipped, not errored. |

## 10. SOP Compliance

**N/A.** SP3 adds a root `scripts/check-parity.ts` + wiring (lefthook/CI/root package.json) — no changes under `apps/api/src/modules/**` (no schema/service/controller/route/migration). The backend SOP design gate does not apply. The new check *complements* `check:conventions`/`check:arch` without modifying them.
