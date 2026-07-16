# FE Structure Parity (SP4b) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** FE tree mirrors the BE module tree exactly (one documented exception: `settings`), all 60 module-parity warnings resolved, `--strict` enforced in lefthook + CI.

**Architecture:** Five phases, strictly ordered: (1) delete premature FE-first routes/features/mocks + cascade-delete orphaned pickers; (2) merge/move mis-pathed real features to BE-mirror paths + rename routes; (3) convert remaining schema mirrors to thin-files over `@erp/shared`; (4) add the parity allowlist (TDD); (5) flip `--strict`. Every phase gates on typecheck + vitest + vite build + a strictly-decreasing parity warn count.

**Tech Stack:** TypeScript 6, Vite 8 + TanStack Router (file-based, `routesDirectory: 'app'`), Vitest 4, zod 4.4.3, `@erp/shared`, Bun, lefthook.

## Global Constraints

- Scope: only `apps/web/**`, `scripts/parity/**`, `scripts/__tests__/**`, `lefthook.yml`, `.github/workflows/sop-gate.yml` (+docs). **No `apps/api`, no `packages/shared`.**
- **Verify-before-rm:** every deletion is preceded by an importer grep proving zero survivors outside the deletion set. A surviving importer → repoint it to the canonical feature, do NOT delete the file it needs.
- Thin-files: run a **full-export inventory** of the old file first (SP4a activity-log lesson); every FE-only export must survive; consumer import paths unchanged. Stop-condition: undocumented FE↔shared divergence → escalate.
- Gates after every task: `cd apps/web && bun run typecheck` (0), `bunx vitest run` (green), `bun run build` (OK), `bun scripts/check-parity.ts` (warn count strictly decreasing; final 0).
- `--strict` flips ONLY in the last task, gated on `module-parity: 0 warn`.
- Branch `feature/fe-structure-parity`; explicit git staging (never `git add -A`); trailer `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
- Reference worked example for thin-files (real file, in repo): `apps/web/src/features/activity-log/activity-log.schema.ts`.

---

## File Structure

**Deleted (Task 1):** 8 route families + 3 inventory-sub route dirs, features `inventory/{transaction,period,monitoring}` + `master/account`, all of `src/mocks/`, pickers `master/{outlet,warehouse,fg}`.
**Moved (Task 2):** features `inventory/outlet`→`outlet`, `inventory/warehouse`→`warehouse`, `inventory/unit`+`master/unit`→`master/unit`, `exchange-rate`→`master/exchange-rate`, `master/rm` picker→into `inventory/rm`; route dirs `outlets`→`outlet`, `warehouses`→`warehouse`, `inventory/units`→`master/unit`, `exchange-rate`→`master/exchange-rate`; matching `src/test/` dirs move with features.
**Rewritten (Task 3):** schema files of `suppliers/supplier`, `inventory/fg`, `inventory/rm`, `user/user`, `outlet`, `warehouse`, `master/unit`, `master/exchange-rate` → thin-files.
**Created (Task 4):** `scripts/parity/allowlist.ts`; modified: `scripts/parity/module-parity.ts`, `scripts/__tests__/module-parity.test.ts`, `scripts/check-parity.ts`.
**Modified (Task 5):** `lefthook.yml`, `.github/workflows/sop-gate.yml`.

---

### Task 1: Delete premature FE-first modules (+ cascade)

**Files:**
- Delete route dirs: `apps/web/src/app/(application)/{bom,recipes,manufacturing-v2,purchase,finance,consolidation,recomendation-v2,forecasts}` and `apps/web/src/app/(application)/inventory/{transaction,do,gr,count,period,return,tg,tg-rm}`
- Delete features: `apps/web/src/features/inventory/{transaction,period,monitoring}`, `apps/web/src/features/master/account`
- Delete: `apps/web/src/mocks` (entire dir)
- Cascade (verify first): `apps/web/src/features/master/{outlet,warehouse,fg}`

- [ ] **Step 1: Pre-delete survivor scan.** For each feature/picker about to die, prove zero importers outside the deletion set:

```bash
cd /Users/flamboyan/Documents/ERP-FLAMBOYAN
DEAD='features/inventory/transaction|features/inventory/period|features/inventory/monitoring|features/master/account|src/mocks/|features/master/outlet|features/master/warehouse|features/master/fg|\(application\)/(bom|recipes|manufacturing-v2|purchase|finance|consolidation|recomendation-v2|forecasts)|\(application\)/inventory/(transaction|do|gr|count|period|return|tg|tg-rm)'
for target in "features/inventory/transaction" "features/inventory/period" "features/inventory/monitoring" "features/master/account" "mocks/" "features/master/outlet" "features/master/warehouse" "features/master/fg"; do
  echo "--- $target survivors:"
  grep -rln "$target" apps/web/src --include="*.ts" --include="*.tsx" | grep -vE "$DEAD" || echo "  ZERO ✓"
done
```
Expected: `ZERO ✓` for every target. Any survivor → STOP for that item: repoint the survivor to the canonical feature (e.g. `features/outlet` post-Task-2) and re-run; only delete once zero.

- [ ] **Step 2: Delete (git rm, exact paths).**

```bash
git rm -rq "apps/web/src/app/(application)/bom" "apps/web/src/app/(application)/recipes" \
  "apps/web/src/app/(application)/manufacturing-v2" "apps/web/src/app/(application)/purchase" \
  "apps/web/src/app/(application)/finance" "apps/web/src/app/(application)/consolidation" \
  "apps/web/src/app/(application)/recomendation-v2" "apps/web/src/app/(application)/forecasts"
for d in transaction do gr count period return tg tg-rm; do git rm -rq "apps/web/src/app/(application)/inventory/$d" 2>/dev/null || true; done
git rm -rq apps/web/src/features/inventory/transaction apps/web/src/features/inventory/period \
  apps/web/src/features/inventory/monitoring apps/web/src/features/master/account apps/web/src/mocks
git rm -rq apps/web/src/features/master/outlet apps/web/src/features/master/warehouse apps/web/src/features/master/fg
```

- [ ] **Step 3: Gates.**
Run: `cd apps/web && bun run typecheck` → 0 errors (proves survivor scan was right).
Run: `cd apps/web && bunx vitest run 2>&1 | tail -3` → green (no test dirs referenced deleted features — verify: `ls apps/web/src/test/inventory` shows only `fg outlet rm unit warehouse`).
Run: `cd apps/web && bun run build 2>&1 | tail -2` → OK (routeTree regenerates without deleted routes).
Run: `cd /Users/flamboyan/Documents/ERP-FLAMBOYAN && bun scripts/check-parity.ts | grep module-parity` → warn count ≤ 13 (60 − 47 orphan warns from deleted surfaces; record exact number).

- [ ] **Step 4: Commit.**
```bash
git commit -m "refactor(web)!: delete premature FE-first modules (no BE counterpart)

6 mock-driven families (manufacturing-v2, purchase, finance, consolidation,
recomendation-v2, forecasts), stubs (bom, recipes), FE-first inventory subs,
master/account, monitoring, all mocks, and cascade-orphaned pickers
(master/{outlet,warehouse,fg}). Recovery path: git history. Per SP4b spec.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: Merge/move mis-pathed features + route renames

**Files:** moves per table below + importer updates + `src/test/` moves.

**Interfaces:**
- Produces the final feature paths Tasks 3–5 rely on: `features/outlet`, `features/warehouse`, `features/master/unit`, `features/master/exchange-rate`, picker `features/inventory/rm/use.rm-picker.ts`.

- [ ] **Step 1: Move features (git mv) + fold pickers.**

```bash
cd /Users/flamboyan/Documents/ERP-FLAMBOYAN
git mv apps/web/src/features/inventory/outlet apps/web/src/features/outlet
git mv apps/web/src/features/inventory/warehouse apps/web/src/features/warehouse
git mv apps/web/src/features/exchange-rate apps/web/src/features/master/exchange-rate
# master/unit merge: inventory/unit (full feature) becomes the base; keep the
# picker hook from master/unit under a non-colliding name.
git mv apps/web/src/features/master/unit/use.unit.ts /tmp/use.unit-picker.ts.bak 2>/dev/null || true
diff apps/web/src/features/master/unit/unit.schema.ts apps/web/src/features/inventory/unit/unit.schema.ts || echo "(schemas differ — inventory/unit wins; picker schema dies)"
git rm -rq apps/web/src/features/master/unit
git mv apps/web/src/features/inventory/unit apps/web/src/features/master/unit
mv /tmp/use.unit-picker.ts.bak apps/web/src/features/master/unit/use.unit-picker.ts 2>/dev/null || true
git add apps/web/src/features/master/unit/use.unit-picker.ts 2>/dev/null || true
# rm picker fold:
git mv apps/web/src/features/master/rm/use.rm-picker.ts apps/web/src/features/inventory/rm/use.rm-picker.ts
# master/rm remainder (rm.schema/service/queries — picker support files): check survivors, expect only use.rm-picker.ts needed them
grep -rln "features/master/rm" apps/web/src --include="*.ts" --include="*.tsx" | grep -v "features/master/rm/" || git rm -rq apps/web/src/features/master/rm
```
Note: if `use.rm-picker.ts` imports its siblings (`master/rm/rm.queries` etc.), move those too into `inventory/rm/` (rename to `rm-picker.queries.ts` if colliding) — decide by reading the import lines; typecheck is the referee.

- [ ] **Step 2: Repoint all importers of moved paths.**

```bash
cd /Users/flamboyan/Documents/ERP-FLAMBOYAN
grep -rl "features/inventory/outlet" apps/web/src --include="*.ts" --include="*.tsx" | while IFS= read -r f; do sed -i '' 's#features/inventory/outlet#features/outlet#g' "$f"; done
grep -rl "features/inventory/warehouse" apps/web/src --include="*.ts" --include="*.tsx" | while IFS= read -r f; do sed -i '' 's#features/inventory/warehouse#features/warehouse#g' "$f"; done
grep -rl "features/inventory/unit" apps/web/src --include="*.ts" --include="*.tsx" | while IFS= read -r f; do sed -i '' 's#features/inventory/unit#features/master/unit#g' "$f"; done
grep -rl "features/exchange-rate" apps/web/src --include="*.ts" --include="*.tsx" | while IFS= read -r f; do sed -i '' 's#features/exchange-rate#features/master/exchange-rate#g' "$f"; done
grep -rl "features/master/rm/use.rm-picker" apps/web/src --include="*.ts" --include="*.tsx" | while IFS= read -r f; do sed -i '' 's#features/master/rm/use.rm-picker#features/inventory/rm/use.rm-picker#g' "$f"; done
grep -rl "features/master/unit/use.unit\"" apps/web/src --include="*.ts" --include="*.tsx" | while IFS= read -r f; do sed -i '' 's#features/master/unit/use.unit"#features/master/unit/use.unit-picker"#g' "$f"; done
```

- [ ] **Step 3: Rename route dirs + update `createFileRoute()` strings.**

```bash
git mv "apps/web/src/app/(application)/outlets" "apps/web/src/app/(application)/outlet"
git mv "apps/web/src/app/(application)/warehouses" "apps/web/src/app/(application)/warehouse"
mkdir -p "apps/web/src/app/(application)/master"
git mv "apps/web/src/app/(application)/inventory/units" "apps/web/src/app/(application)/master/unit"
git mv "apps/web/src/app/(application)/exchange-rate" "apps/web/src/app/(application)/master/exchange-rate"
# update the route-id strings inside the moved route files:
grep -rl "createFileRoute(\"/(application)/outlets" apps/web/src/app | while IFS= read -r f; do sed -i '' 's#/(application)/outlets#/(application)/outlet#g' "$f"; done
grep -rl "createFileRoute(\"/(application)/warehouses" apps/web/src/app | while IFS= read -r f; do sed -i '' 's#/(application)/warehouses#/(application)/warehouse#g' "$f"; done
grep -rl "createFileRoute(\"/(application)/inventory/units" apps/web/src/app | while IFS= read -r f; do sed -i '' 's#/(application)/inventory/units#/(application)/master/unit#g' "$f"; done
grep -rl "createFileRoute(\"/(application)/exchange-rate" apps/web/src/app | while IFS= read -r f; do sed -i '' 's#/(application)/exchange-rate#/(application)/master/exchange-rate#g' "$f"; done
# nav/link references to old URLs (sidebar/menus):
grep -rn "\"/outlets\"\|\"/warehouses\"\|/inventory/units\|\"/exchange-rate\"" apps/web/src --include="*.tsx" --include="*.ts" | head
```
Any nav-link hits from the last grep → update to the new URLs (`/outlet`, `/warehouse`, `/master/unit`, `/master/exchange-rate`).

- [ ] **Step 4: Move matching test dirs.**

```bash
git mv apps/web/src/test/inventory/outlet apps/web/src/test/outlet 2>/dev/null || true
git mv apps/web/src/test/inventory/warehouse apps/web/src/test/warehouse 2>/dev/null || true
git mv apps/web/src/test/inventory/unit apps/web/src/test/master-unit 2>/dev/null || true
git mv apps/web/src/test/exchange-rate apps/web/src/test/master-exchange-rate 2>/dev/null || true
# repoint their imports (already covered by Step 2 seds if run after; re-run the four seds over src/test to be sure)
```

- [ ] **Step 5: Gates.** typecheck 0 · vitest green · build OK (routeTree regen) · `check-parity` — all 9 path warns + `outlets/warehouses/units` orphan warns gone; record count (expect ≤ 4: remaining = `settings` + any stragglers).

- [ ] **Step 6: Commit.**
```bash
git add -u apps/web/src && git add apps/web/src/features/master apps/web/src/features/outlet apps/web/src/features/warehouse
git commit -m "refactor(web)!: move features/routes to BE-mirror paths

outlet, warehouse, master/unit (merged picker+feature), master/exchange-rate;
rm picker folded into inventory/rm. Route URLs renamed accordingly.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: Schema thin-files (8 files)

**Files (rewrite each in place):** `apps/web/src/features/{suppliers/supplier,inventory/fg/fg,inventory/rm/rm,user/user,outlet/outlet,warehouse/warehouse,master/unit/unit,master/exchange-rate/exchange-rate}.schema.ts`

**Recipe per file** (worked example: `apps/web/src/features/activity-log/activity-log.schema.ts`):
1. **Inventory:** `grep -nE "^export" <file>` — record EVERY export (the SP4a lesson).
2. Classify each export: **mirrored** (identical intent exists in `@erp/shared/<be-path>/<f>.schema`) → replace with `export ... from "@erp/shared/..."` re-export; **FE-only** (form `z.preprocess`/`emptyToNull`, `queryBool`, list envelopes, UI consts) → keep verbatim, now composing over the re-exported shared schema; **FE-duplicate of shared behavior** (`user` email `.toLowerCase()`, `rm` `.refine(supplier XOR supplier_slug)`) → drop local, shared's version wins.
3. Consumer import paths unchanged (same file path). Export surface after == export surface before (names), verified by typecheck.
4. Stop-condition: a field/value diff between mirror and shared that is not a documented FE-only wrapper → STOP, escalate (contract discrepancy).
Shared paths: `suppliers/supplier`, `inventory/fg/fg`, `inventory/rm/rm`, `user/user`, `outlet/outlet`, `warehouse/warehouse`, `master/unit/unit`, `master/exchange-rate/exchange-rate` (all exist in `packages/shared/src/`).

- [ ] **Step 1:** Apply the recipe to `suppliers/supplier.schema.ts` (keep: `emptyToNull` preprocess wrappers on code/addresses/country/phone, `queryBool`, `SUPPLIER_SOURCE_VALUES`/`SupplierSourceSchema`/`SupplierSourceDTO` aliases over `@erp/shared` `SupplierSource`). Gate: typecheck + `bunx vitest run src/test/suppliers`.
- [ ] **Step 2:** `inventory/fg/fg.schema.ts` (keep: `emptyToNull` on category/unit, `queryBool`; enums via `@erp/shared` — already repointed in SP4a). Gate: typecheck + `bunx vitest run src/test/inventory/fg`.
- [ ] **Step 3:** `inventory/rm/rm.schema.ts` (keep: `queryBool`; DROP local `.refine(supplier XOR slug)` — shared has it). Gate: typecheck + `bunx vitest run src/test/inventory/rm`.
- [ ] **Step 4:** `user/user.schema.ts` (keep: `.refine(first_name|last_name)` update guard; DROP local email `.toLowerCase()` — shared has it). Gate: typecheck + `bunx vitest run src/test/user src/test/master/user`.
- [ ] **Step 5:** `outlet/outlet.schema.ts`, `warehouse/warehouse.schema.ts`, `master/unit/unit.schema.ts`, `master/exchange-rate/exchange-rate.schema.ts` — same recipe (post-move paths). Gate: typecheck + `bunx vitest run src/test/outlet src/test/warehouse src/test/master-unit src/test/master-exchange-rate`.
- [ ] **Step 6:** Full gates (typecheck, full vitest, build, parity unchanged vs Task 2). Commit:
```bash
git add apps/web/src/features
git commit -m "refactor(web): schema mirrors -> thin files over @erp/shared

Mirrored contract re-exported from shared; FE-only form/url wrappers kept;
FE duplicates of shared behavior dropped. Consumer paths unchanged.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: Parity allowlist (TDD)

**Files:**
- Create: `scripts/parity/allowlist.ts`
- Modify: `scripts/parity/module-parity.ts` (signature), `scripts/check-parity.ts` (pass list)
- Test: `scripts/__tests__/module-parity.test.ts`

**Interfaces:**
- Produces: `FE_ALLOWLIST: readonly string[]`; `checkModuleParity(be, fe, allowlist?: readonly string[])` — entries whose `display` is in `allowlist` are skipped.

- [ ] **Step 1: Failing test** (append to `scripts/__tests__/module-parity.test.ts`):
```ts
test("allowlist: exact display match is skipped; others still warn", () => {
  const fe: FEEntry[] = [
    { kind: "route", display: "(application)/settings", moduleRelPath: "settings", leaf: "settings" },
    { kind: "route", display: "(application)/bom", moduleRelPath: "bom", leaf: "bom" },
  ];
  const w = checkModuleParity(be, fe, ["(application)/settings"]);
  expect(w).toEqual([{ kind: "orphan", fe: "(application)/bom" }]);
});
```
Run: `bun test scripts/__tests__/module-parity.test.ts` → FAIL (arity/behavior).
- [ ] **Step 2: Implement.** `allowlist.ts`:
```ts
// Documented intentional FE-only surfaces (no BE module by design).
// Additions require review — this is the only escape hatch from --strict.
export const FE_ALLOWLIST: readonly string[] = [
  "(application)/settings", // pure UI page (renders rbac settings) — no data module
];
```
`checkModuleParity(be, fe, allowlist: readonly string[] = [])` → first line of loop: `if (allowlist.includes(e.display)) continue;`. CLI: `import { FE_ALLOWLIST } from "./parity/allowlist.ts";` and pass as third arg.
- [ ] **Step 3:** `bun test scripts/` → all pass. `bun scripts/check-parity.ts` → **`module-parity: 0 warn`** (settings skipped). If >0: list is the remaining stragglers — resolve them (delete/move/allowlist deliberately) before Task 5.
- [ ] **Step 4: Commit** (`scripts/parity/allowlist.ts scripts/parity/module-parity.ts scripts/check-parity.ts scripts/__tests__/module-parity.test.ts` + trailer): `feat(parity): allowlist for documented FE-only surfaces`.

---

### Task 5: Flip `--strict` + final verification

**Files:** Modify `lefthook.yml` (2 parity jobs), `.github/workflows/sop-gate.yml` (1 step)

- [ ] **Step 1: Precondition.** `bun scripts/check-parity.ts` → `0 error, 0 warn`; `--strict` → exit 0. If not, STOP (return to Task 4 Step 3).
- [ ] **Step 2: Flip wiring.** In `lefthook.yml`, both parity jobs: `run: bun scripts/check-parity.ts --strict`. In `.github/workflows/sop-gate.yml`, the `BE-FE parity gate` step: `run: bun scripts/check-parity.ts --strict`.
- [ ] **Step 3: Full final gates.** typecheck 0 · full vitest green · vite build OK · `bun test scripts/` green · `bunx lefthook run pre-commit` passes (strict parity green) · scope check: `git diff --name-only main..HEAD | grep -vE "^apps/web/|^scripts/|^lefthook.yml$|^\.github/|^docs/superpowers/" || echo SCOPED`.
- [ ] **Step 4: Commit** (`lefthook.yml .github/workflows/sop-gate.yml` + trailer): `feat(parity)!: enforce BE-FE module parity (--strict)`.

---

## Self-Review Notes

- **Spec coverage:** §4.1 deletions → T1 (with survivor scan = verify-before-rm). §4.2 allowlist keep → T4. §4.3 merges/moves + route renames + test moves → T2. §5 thin-files (8 files, keep/drop lists verbatim from spec) → T3. §6 allowlist + flip → T4+T5 (flip gated on 0 warn). §7 gates → every task's gate step; warn count monotonic (T1 record, T2 ≤4, T4 =0). §8 risks: survivor scan (T1S1), export inventory (T3 recipe #1), route regen via build gate, flip-last (T5S1).
- **Judgment points made explicit, not hidden:** `use.unit.ts` collision (picker renamed `use.unit-picker.ts` + import updates), `master/rm` remainder decision by importer grep, nav-link URL grep in T2S3. Typecheck is the referee everywhere.
- **Placeholder scan:** all steps carry exact commands/paths; thin-file task uses the recipe + per-file keep/drop lists + in-repo worked example (complete file contents for 8 rewrites intentionally live in the recipe + spec §5, matching the SP1 recipe-plan pattern).
- **Type consistency:** `checkModuleParity(be, fe, allowlist?)` matches existing `BEModule/FEEntry/ParityWarn` types from SP3; `FE_ALLOWLIST` name consistent T4↔spec §6.
