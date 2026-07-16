# Frontend SOP Gate — Design Spec

- **Date:** 2026-07-16
- **Branch:** `feature/super-admin-dev-edit`
- **Status:** Design approved, pending implementation plan
- **Scope:** New sub-project, follow-up to the "monorepo SOP/agentic tooling gap" review (2026-07-16, 4 sub-projects already done: CI gate parity, GEMINI.md restructure, dev-flow skill clarity, AGENTS.md). Raised separately after those closed, when `docs/conventions/sop-design-rules.md` and `architecture-tests.md` were re-examined and confirmed still BE-only.

## 1. Problem

`docs/conventions/{sop-design-rules,check-conventions,architecture-tests}.md` are backend-only by explicit design (root `CLAUDE.md`: "Frontend ... exempt"). That's a deliberate scoping decision, not a bug — but it means every rule in those three docs has a **machine gate**: `apps/api`'s `check:conventions` (ts-morph, R002-R007) + `check:arch` (ArchUnitTS, L1-L3/D1/B1/C1/C2/N1/N2/S1), both wired into `pre-commit`/`pre-push`/CI (confirmed working end-to-end as of sub-project 1).

`apps/web` has an equally detailed prose rulebook — `frontend-dev-flow`'s "Code Hygiene SOP" (no `any`, DRY, no dead code, ≤300-line components, leaf-prefix naming), `frontend-query-hooks`'s 5-way hook split + single-source queryKey/queryFn, `frontend-schema-dto`'s no-local-mirror Iron Law — but **zero machine gate**. `apps/web`'s own `check` script is `tsc --noEmit`, nothing else, and (partial mitigation confirmed this session) `strict`+`noUnusedLocals`+`noUnusedParameters` are already on in `apps/web/tsconfig.json`, so implicit `any` and literally-unused bindings are already caught. Everything else in the FE rulebook is enforced only by human code review (`frontend-code-review` skill, not auto-invoked).

### Compliance snapshot (sampled against the actual codebase before finalizing scope — numbers below are real counts, not estimates)

| Candidate rule | Violations found | What that means for severity |
|---|---|---|
| Explicit `any` | 4 | Small — safe as `error` |
| `useMutation` missing explicit generic | 1 | Small — safe as `error` |
| Component file > 300 lines | 5 (up to 418 lines) | Real existing debt — must not be `error` on day one |
| Schema layer importing service/queries/hooks (layer direction) | 0 | Clean — safe as `error` |
| Cross-feature `.service.ts` import | 0 | Clean — safe as `error` |
| Cross-feature `.queries.ts` / hook / type import | 19+ (pervasive: `usePermissions` alone used in 11 modules) | **Not a violation** — this is the correct, DRY-mandated reuse pattern (`frontend-query-hooks`: "queryKey & queryFn HANYA di sini"); a rule that forbade this would force developers to violate that same skill's DRY rule. Confirmed via a real example (`outlet` reusing `warehouseQueries`) during brainstorming — not gated at all |
| Local schema mirror (`Request/Response/Query*Schema = z.object()` defined locally instead of imported from `@erp/shared`) | 10+ of 32 `.schema.ts` files (likely more) | `frontend-dev-flow` **explicitly** calls this expected, deferred legacy debt: "Transisi (sampai SP4): modul FE lama masih punya schema mirror lokal. Biarkan ... Migrasi FE penuh dilacak sebagai SP4." Must be `warn`, not `error` — gating it `error` now would contradict the project's own stated migration policy |

Two rules were reshaped mid-brainstorm by this data, not assumed upfront:
- **Hook naming** was originally going to check "entity-prefixed hook names" (the exact mistake made earlier this session: `useStockList` should've been `useFGStockList`). That turned out to be **not mechanically checkable** — no static analysis can know "Stock" should have been "FGStock" without domain knowledge. Replaced with what IS mechanically real: a hook whose body calls `useMutation` must be named `useForm*` or `useAction*` (enforces the 5-way split's WRITE/ACTION naming, not entity semantics).
- **Cross-feature import** was originally going to ban `.service.ts` *and* `.queries.ts` imports across features (mirroring BE's S1 literally). The compliance scan showed 19+ legitimate `.queries.ts`/hook reuse sites and a live counter-example during Q&A — narrowed to `.service.ts` only.

## 2. Goal

Give `apps/web` the same shape of machine-gated design-time rulebook `apps/api` already has — a `docs/conventions/frontend-*` trio, a `check-conventions.ts` (ts-morph) + `src/test/arch/` (ArchUnitTS) pair wired into `apps/web/package.json`'s existing `check`/`gate` scripts — without inventing new CI/lefthook/turbo plumbing (sub-project 1 already made those generic; wiring `apps/web`'s own scripts is sufficient).

## 3. Design

### 3.1 Tool & file structure — mirrors `apps/api` exactly

```
apps/web/
├── scripts/
│   ├── check-conventions.ts          # entry point, same CLI shape as apps/api's (--rule filter)
│   └── conventions/
│       ├── _shared.ts                # Severity/Violation/ConventionRule types + AST helpers
│       ├── index.ts                  # aggregates rules[]
│       ├── f001-no-any.ts
│       ├── f002-mutation-hook-naming.ts
│       ├── f003-component-line-limit.ts
│       ├── f004-usemutation-generic.ts
│       ├── f005-no-schema-mirror.ts
│       └── fs1-no-cross-feature-service-import.ts
├── src/test/arch/
│   ├── layers.arch.test.ts           # FL1-FL3
│   └── naming.arch.test.ts           # FN1
└── package.json                      # new check:conventions / check:arch scripts, restructured check/gate
```

`_shared.ts` reuses the exact `Severity`/`Violation`/`ConventionRule` interface shape from `apps/api/scripts/conventions/_shared.ts` (copy, don't import cross-package — `apps/api` and `apps/web` don't share a scripts/ dependency today and this isn't the place to start). Helpers adapted to FE paths: `bySuffix` filters on `/src/features/` instead of `/src/modules/`.

`archunit` + `ts-morph` added as `apps/web` devDependencies (already present in `apps/api`, same versions).

### 3.2 Rule definitions

| ID | Severity | Check | Violations today |
|---|---|---|---|
| **F001** no explicit `any` | `error` | ts-morph: any `TypeReference`/`AsExpression` node with type text `any`, excluding `.d.ts` and test files | 4 |
| **F002** mutation-hook naming | `error` | For each exported fn in `use.*.ts` files: if body contains a `useMutation(` call and fn name doesn't start with `useForm` or `useAction`, flag | 0 (new check, need fresh count at implementation time) |
| **F003** component ≤300 lines | `warn` | Line count of files under `features/**/components/**/*.tsx` | 5 |
| **F004** `useMutation` explicit generic | `error` | `useMutation(` call with zero type arguments | 1 |
| **F005** no local schema mirror | `warn` | Exported const in a `features/**/*.schema.ts` file named `Request*Schema`/`Response*Schema`/`Query*Schema`/`Param*Schema` whose initializer is a bare `z.object(...)` call (not `.extend()` chained onto an imported identifier) | 10+ of 32 files |
| **FS1** no cross-feature `.service.ts` import | `error` | Import specifier matching `@/features/<other-module>/**/*.service` where `<other-module>` ≠ the importing file's own top-level feature segment | 0 |
| **FL1-FL3** layer direction (ArchUnitTS) | `error` | `*.schema.ts` ↛ `.service/.queries/use.*/components`; `*.service.ts` ↛ `.queries/use.*/components`; `*.queries.ts` ↛ `use.*/components` | 0 |
| **FN1** leaf-prefix naming (ArchUnitTS) | `error` | Sub-module files (`features/[module]/[sub]/`) named `[sub].schema.ts`/`[sub].service.ts`/`[sub].queries.ts`/`use.[sub].ts` — not repeating the parent module name | 0 in sample (needs full scan at implementation) |

**Explicitly not a rule (confirmed during brainstorming, not an oversight):** cross-feature `.queries.ts` or hook import. This is the DRY-mandated single-source-of-queryKey pattern (`frontend-query-hooks`) — gating it would force violations of that same skill.

### 3.3 Wiring — `apps/web/package.json`

```json
{
  "scripts": {
    "typecheck": "tsc --noEmit",
    "check:conventions": "bun scripts/check-conventions.ts",
    "check:arch": "vitest run src/test/arch/",
    "check": "bun run check:conventions && bun run check:arch && bun run typecheck",
    "gate": "bun run check && vitest run",
    "test": "vitest run"
  }
}
```

Mirrors `apps/api`'s `check` = conventions+arch+typecheck, `gate` = check+full test suite. No changes needed to `turbo.json`, `lefthook.yml`, or `.github/workflows/sop-gate.yml` — all three already call `turbo run check`/`gate` generically (sub-project 1) and will pick this up automatically once `apps/web`'s own scripts do real work.

**`warn`-severity rules (F003, F005) never fail the gate** — `check-conventions.ts`'s exit code only reflects `error`-severity violations, matching `apps/api`'s existing `R007`-is-advisory precedent exactly.

### 3.4 New docs

- `docs/conventions/frontend-sop-design-rules.md` — mirrors `sop-design-rules.md`'s structure: rule list + gate ID + an **SOP Compliance** table template for frontend specs/plans to fill in (same mechanism root `CLAUDE.md`'s Backend SOP section mandates for BE — this doc gives FE the same tool, though *making it mandatory* for FE specs is a policy question for `CLAUDE.md`, tracked as follow-up, not this spec's call to make unilaterally).
- `docs/conventions/frontend-check-conventions.md` — mirrors `check-conventions.md`: rule table (F001/F002/F004/FS1 = error, F003/F005 = warn), run commands, exemption-list convention (mirrors BE's `R002_EXEMPT` pattern for future use).
- `docs/conventions/frontend-architecture-tests.md` — mirrors `architecture-tests.md`: FL1-FL3/FN1 table, ArchUnitTS usage note (runs under `vitest`, not `bun test`, since that's `apps/web`'s test runner).

Existing BE doc file names (`sop-design-rules.md`, `check-conventions.md`, `architecture-tests.md`) are **not renamed** to `backend-*` — they're referenced by exact path from root `CLAUDE.md` and every `backend-*` skill; renaming is a bigger blast-radius change than this spec needs to make. `frontend-*` siblings are additive.

## 4. Out of scope

- Full `SP4` schema-mirror migration (the actual fix for F005's 10+ violations) — tracked as its own initiative per `frontend-dev-flow`'s existing text, not started here. This spec only adds the `warn` visibility.
- Route-file "thin, no business logic" check — fuzzy to detect mechanically without high false-positive risk, deferred.
- Making the SOP Compliance section *mandatory* for frontend specs (a `CLAUDE.md` policy change, parallel to the existing Backend SOP mandate) — this spec creates the doc/template FE would need for that, but doesn't flip the mandate on; that's a separate decision for the user.
- Any Code Hygiene SOP item not listed in §3.2 (e.g. "no dead code" beyond what `noUnusedLocals`/`noUnusedParameters` already catch, DRY constant-centralization, JSX-repetition extraction) — those remain code-review-only for now.

## 5. Verification plan

- Each rule file gets a companion... no — **these are lint rules, not application code; the "test" is running the rule against the actual `apps/web` tree and confirming the violation count matches this spec's compliance snapshot** (§1 table) at implementation time. A mismatch means either the rule's AST logic is wrong or the codebase changed since this spec was written — investigate before shipping.
- After wiring, run `bun run gate` in `apps/web` and confirm: `error`-severity violations = 0 (F001/F002/F004/FS1/FL1-3/FN1), exit code 0; `warn`-severity violations (F003/F005) print but don't fail.
- Run `bunx turbo run gate` from repo root and confirm `apps/web:check`/`apps/web:gate` now do real work (not just `tsc --noEmit`) without needing any change to `turbo.json`/`lefthook.yml`/CI.

## 6. Related

- Sub-project 1 (done, same overall review): CI gate ↔ local hook parity — the reason no turbo/lefthook/CI change is needed here; that plumbing is already generic.
- `docs/conventions/sop-design-rules.md` / `check-conventions.md` / `architecture-tests.md` — the BE originals this spec's FE docs mirror.
- `frontend-dev-flow`, `frontend-query-hooks`, `frontend-schema-dto`, `frontend-code-review` skills — source of every rule in §3.2; this spec adds machine enforcement, doesn't invent new policy.
