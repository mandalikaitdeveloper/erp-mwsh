# FE Structure Parity (SP4b) — Design Spec

- **Date:** 2026-07-14
- **Status:** Approved (brainstorm), pending implementation plan
- **Sub-project:** SP4b — final slice of SP4 (SP1–SP3, SP4a done & merged). After this, module-parity is **enforced** (`--strict`).
- **Scope:** Delete premature FE-first modules, merge/move the duplicated features to mirror BE paths, convert the remaining preprocessed schema mirrors to thin-files, add a parity allowlist, flip `--strict` on. Frontend + `scripts/parity` + gate wiring only.

---

## 1. Goal

Make the FE tree mirror the BE module tree exactly (minus documented exceptions), eliminating the last 60 module-parity warnings, then enforce parity (`--strict` → ERROR) so drift can never silently return.

## 2. Non-Goals

- No BE changes (`apps/api`, `packages/shared` schemas untouched).
- No rebuilding of deleted FE-first features — they return later via contract-first flow (BE module + shared schema first). Git history is the recovery path.
- No URL-compat redirects for renamed routes (internal ERP; approved).

## 3. Current State (facts, from SP3 parity output + verified consumer analysis)

- 51 orphan route dirs + 4 orphan features; 9 path-mismatch warns; total 60.
- 6 mock-driven FE-first families (no BE): `manufacturing-v2`(+6 sub), `purchase`(+6), `finance`(+4), `consolidation`(+5), `recomendation-v2`(+4), `forecasts`(+2) — backed by `src/mocks/`, not BE.
- Stubs: `bom`, `recipes` (1 file each). Pure-UI page: `settings` (1 file, legitimately BE-less).
- FE-first inventory subs: `inventory/{transaction,do,gr,count,period,return,tg,tg-rm}` routes; features `inventory/{transaction,period,monitoring}`, `master/account`. `inventory/transaction` is substantial but its only role is FE-first (no BE) and it is the main consumer of the `master/*` pickers.
- Mis-pathed real features (have BE): routes `outlets`→BE `outlet`, `warehouses`→BE `warehouse`, `inventory/units`→BE `master/unit`, `exchange-rate`→BE `master/exchange-rate`; features `inventory/outlet`, `inventory/warehouse`, `inventory/unit`, `exchange-rate`.
- Duplicate pairs: `master/{fg,rm,outlet,warehouse,unit}` (pickers, 3–4f) vs the real features. **Cascade (verified):** after the deletions, `master/outlet`/`master/warehouse`/`master/fg` have zero surviving importers; only `inventory/rm/components/index.tsx` still imports `master/rm` + `master/unit`.
- Preprocessed schema mirrors still local: `suppliers/supplier`, `inventory/fg`, `inventory/rm`, `user/user` (carry `emptyToNull`, `queryBool`, `.refine`, list envelopes). SP4a's `activity-log` thin-file is the proven template.

## 4. Disposition (user-approved)

### 4.1 DELETE (routes + features + mocks + their tests)
- Route families: `bom`, `recipes`, `manufacturing-v2/**`, `purchase/**`, `finance/**`, `consolidation/**`, `recomendation-v2/**`, `forecasts/**`, `inventory/{transaction,do,gr,count,period,return,tg,tg-rm}`.
- Features: `inventory/{transaction,period,monitoring}`, `master/account`.
- `src/mocks/**` (consumers all die with the routes).
- Cascade deletes: pickers `master/outlet`, `master/warehouse`, `master/fg` (zero survivors — re-verify at execution time; any new survivor → repoint it to the canonical feature instead).

### 4.2 KEEP via allowlist
- `(application)/settings` — pure UI page, documented exception.

### 4.3 MERGE / MOVE (to BE-mirror paths)
| From | To | Kind |
|---|---|---|
| `master/rm` picker | fold into `features/inventory/rm` | fold (consumer: inventory/rm itself) |
| `master/unit` (3f) + `inventory/unit` (7f) | `features/master/unit` | merge |
| `inventory/outlet` (8f) | `features/outlet` | move |
| `inventory/warehouse` (7f) | `features/warehouse` | move |
| `exchange-rate` | `features/master/exchange-rate` | move |

Route renames (URL changes, approved): `outlets`→`outlet`, `warehouses`→`warehouse`, `inventory/units`→`master/unit`, `exchange-rate`→`master/exchange-rate`. Tests move with their features (`src/test/...` paths updated accordingly).

## 5. Schema Thin-Files (SP4a activity-log pattern)

`suppliers/supplier.schema.ts`, `inventory/fg/fg.schema.ts`, `inventory/rm/rm.schema.ts`, `user/user.schema.ts` (+ post-move `outlet`, `warehouse`, `master/unit`, `master/exchange-rate` schemas at their new homes):
- Mirrored `Request/Response/Query/Param` + DTOs → `export ... from "@erp/shared/<be-path>/<f>.schema"`.
- **Keep local (FE-only):** `emptyToNull`/`z.preprocess` form wrappers, `queryBool` URL coercion, list-envelope compositions, sort-key consts if FE-specific.
- **Drop local duplicates already in shared** (shared wins): `user` email `.toLowerCase()` transform, `rm` `.refine(supplier XOR supplier_slug)`.
- Consumer import paths unchanged (thin file keeps the same module path).
- Stop-condition: any value/field divergence FE-mirror vs shared that is not a documented FE-only wrapper → escalate, don't paper over.

## 6. Parity Allowlist + `--strict` Flip

- `scripts/parity/allowlist.ts`: `export const FE_ALLOWLIST = ["(application)/settings"] as const;` — documented intentional FE-only surfaces. `checkModuleParity` skips exact `display` matches; unit test covers skip + non-skip.
- After deletions+moves+thin-files leave `module-parity: 0 warn` (allowlist applied): flip gate wiring to `bun scripts/check-parity.ts --strict` in `lefthook.yml` (pre-commit + pre-push parity jobs) and `.github/workflows/sop-gate.yml`.
- End-state: enum-parity ERROR + module-parity ERROR; new FE surface without BE module fails the gate unless deliberately allowlisted.

## 7. Verification (per phase; deletions → merges/moves → thin-files → allowlist → flip)

- `cd apps/web && bun run typecheck` → 0 errors after every phase.
- `cd apps/web && bunx vitest run` → green (deleted features' tests deleted; moved features' tests moved + passing).
- `cd apps/web && bun run build` → vite build OK (routes tree regenerates; no dangling route imports).
- `bun scripts/check-parity.ts` → warn count strictly decreasing per phase; **0 warn** before the flip; `--strict` exit 0 after.
- Scope: `git diff --name-only main..HEAD` only `apps/web/**`, `scripts/parity/**`, `scripts/__tests__/**`, `lefthook.yml`, `.github/workflows/sop-gate.yml`, `docs/superpowers/**`.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Deletion breaks a hidden importer (picker/component reached from a kept feature) | Cascade verified pre-spec; re-verify per deletion with importer grep before `git rm`; typecheck+build gate each phase. |
| Merges (`master/unit`+`inventory/unit`) lose behavior | Merge = union of exports; existing tests move + must pass; typecheck catches missing symbols. |
| Route renames break deep links/bookmarks | Approved URL change (internal ERP). Router regen + build gate verify no dangling references. |
| Thin-file drops an FE-only behavior (like SP4a's near-miss) | §5 explicit keep-list per file; full-export inventory diff before rewrite (lesson from activity-log review); vitest as net. |
| `--strict` flips before warns reach 0 | Flip is the last phase, gated on `check-parity` = 0 warn. |
| routeTree.gen.ts stale after route dir changes | Vite build regenerates; build gate mandatory after route changes. |

## 9. SOP Compliance

**N/A.** SP4b touches `apps/web/**`, `scripts/parity/**`, and gate wiring only — no `apps/api/src/modules/**` changes. Backend SOP design gate does not apply.
