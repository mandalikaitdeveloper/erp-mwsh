# Skills Update for Shared-Types (SP2) — Design Spec

- **Date:** 2026-07-11
- **Status:** Approved (brainstorm), pending implementation plan
- **Sub-project:** SP2 of 4 (SP1 shared-types SOP — DONE; SP3 BE↔FE parity gate; SP4 FE cleanup).
- **Scope:** Update the project skills so their documented conventions match the post-SP1 reality (`@erp/shared` single-source schemas + enums, contract-first parallel BE/FE). **Docs-only — no application code changes.**

---

## 1. Goal

SP1 made `@erp/shared` the single source for BE↔FE zod schemas + enums and migrated the backend. But the skills still teach the **pre-SP1** world: "frontend mirrors backend 1:1", enums from `@/shared/types`, `z.string().datetime()`, and "always build backend first, then frontend". Agents (and humans) following these skills now fight the codebase. SP2 corrects the skills to the new model.

## 2. Non-Goals

- No changes to `apps/web` / `apps/api` code. The existing FE still holds hand-copied mirror schemas until **SP4** (FE reorg + migration). SP2 documents the target pattern; SP4 applies it to code.
- No new skills (the workflow entry-point was already added to `start-feature`).
- No BE↔FE parity gate (that is **SP3**).

## 3. Current State (facts)

- **SP1 shipped** (`d4710ad..ceb28fb`): `@erp/shared/enums.ts` + `http.ts` + `[path]/[f].schema.ts` (25 files), BE re-exports for all 28 modules, Prisma enums decoupled. `turbo run check`/`typecheck` green.
- **FE resolution verified:** `apps/web` (moduleResolution `bundler`) resolves both `@erp/shared` (root) and `@erp/shared/<path>/<f>.schema` (wildcard `"./*"` export). `@erp/shared` is already an `apps/web` dependency + symlinked. So the taught import pattern works today.
- **Stale skills identified (7):**
  - Major rewrite (6): `backend-schema-dto`, `frontend-schema-dto`, `frontend-service`, `backend-dev-flow`, `frontend-dev-flow`, `module-documentation`.
  - Minor (1): `frontend-query-hooks` (3 example-import lines).
- `frontend-code-review`'s "Module Mirror" line = **directory-path** mirroring (still valid; SP4 fixes the actual FE paths) — **not** changed here.
- Skills are edited once in `.agents/skills/**`; `.claude/skills/*` are symlinks that inherit the edit.

## 4. Target Pattern (what the skills must teach)

### 4.1 Schema authoring & consumption

- **Author** contract schemas in `packages/shared/src/<path>/<f>.schema.ts` (mirrors BE module tree). 4-pair contract: `Request`/`Query`/`Param` → `z.input<>`, `Response` → `z.infer<>`.
- **Response dates** use `z.date()` (not `z.string().datetime()`) — works both sides (BE `Date` → JSON string → FE coerce → `Date`).
- **Enums** from `@erp/shared/enums` (canonical, value-matched to Prisma); never redefine inline, never `import from "@prisma/client"` into shared.
- **Base schema only** (no `RequestCreate*`/`RequestUpdate*`); consumers apply `.partial()`/`.pick()`/`.omit()`.
- **BE** module `<f>.schema.ts` = `export * from "@erp/shared/<path>/<f>.schema"` + BE-internal-only schemas (service/worker payloads that never cross the wire).
- **FE** imports the contract **directly** from `@erp/shared/<path>/<f>.schema` — **no scaffolded local schema file**. Enums from `@erp/shared`.
- **FE-only fields** (form-only, never on the wire): create `apps/web/src/features/<m>/<f>.schema.ts` **only when needed**, containing just the extension:
  ```ts
  import { RequestUnitSchema } from "@erp/shared/master/unit/unit.schema";
  export const RequestUnitFormSchema = RequestUnitSchema.extend({
    /* form-only */
  });
  ```
  No FE-only field → no file.

### 4.2 Sequencing: contract-first → parallel

- FE prerequisite: **the shared schema file exists** (Database + Schema layers of `backend-dev-flow` done + committed), **not** "backend finished".
- Once the shared schema (Layer B) is committed, `frontend-dev-flow` may start **in parallel** with the remaining backend layers (Service → Controller/Routes → Test) — both sides import the same `@erp/shared` artifact.
- Response field shape still requires the DB shape decided first (Layer A → B stays backend-owned, in order).

### 4.3 Transition guard (fold into skills, one line each)

> Existing FE module still has a hand-copied local mirror schema? Leave it — do not opportunistically migrate mid-unrelated-task. Full FE migration is tracked as SP4.

## 5. Per-Skill Change List

| Skill                    | Type  | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------ | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **backend-schema-dto**   | major | Location → `packages/shared/src/<path>/<f>.schema.ts`; complete example moved there. **Response example date `z.string().datetime()` → `z.date()`.** BE module file shown as `export * from "@erp/shared/..."` + BE-internal note. Add enum rule (canonical `@erp/shared/enums`, never `@prisma/client`). "Frontend mirrors schema 1:1" rule + cross-ref → "Frontend imports the same schema directly (`frontend-schema-dto`)".                                                                                                                                                                                   |
| **frontend-schema-dto**  | major | Full rewrite. Description drops "mirror 1:1" / `@/shared/types`. Core pattern → direct `@erp/shared/<path>/<f>.schema` import + optional local `.extend()` file for FE-only fields. Old full-copy example replaced. Enums from `@erp/shared`. Transition guard added.                                                                                                                                                                                                                                                                                                                                             |
| **frontend-service**     | major | Type-chain diagram: `Backend schema → mirror 1:1 → Frontend schema` → `@erp/shared schema (single source) → BE re-export + FE direct import`. Example `STATUS` import `@/shared/types` → `@erp/shared`. DTO import line → `@erp/shared/<path>/<f>.schema`.                                                                                                                                                                                                                                                                                                                                                        |
| **backend-dev-flow**     | major | "Always build backend first, then frontend" → contract-first + parallel (§4.2). Layer B row location → `packages/shared`. Add the parallel-start line after Layer B.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **frontend-dev-flow**    | major | "Prasyarat: Backend selesai" → "Prasyarat: shared contract exists (`@erp/shared/<module>/<f>.schema.ts`)". Per-layer table schema/DTO row → `@erp/shared` direct import. "sinkron 1:1 ... `@/shared/types`" rule → "import from `@erp/shared`, no copy". Transition guard added.                                                                                                                                                                                                                                                                                                                                  |
| **module-documentation** | major | §B #3 source path `apps/api/.../*.schema.ts` → `packages/shared/src/<path>/<f>.schema.ts`. **§C #2 "Diff = 0 BE↔FE" gate → obsolete/N-A** (single source = no diff possible); replace with "single source: FE + BE import the same `@erp/shared` schema — no mirror to diff". **§C #3 parse-test stays** (real BE response passes `ResponseSchema.safeParse` — validates the shared schema vs actual BE output). `frontend-integration.md` template: stop restating an "FE mirror schema"; reference the shared schema + `@erp/shared` enums. CONVENTIONS.md date guidance: BE Response now also uses `z.date()`. |
| **frontend-query-hooks** | minor | 3 example-import lines: `./[feature].schema` → `@erp/shared/<path>/<feature>.schema`; `STATUS` from `@/shared/types` → `@erp/shared`. No structural change.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## 6. Verification

Skills are documentation — verify by **retrieval scenarios**, not code tests:

- For each rewritten skill, a fresh subagent (given only the skill) answers a realistic authoring question and must produce the **new** pattern (direct `@erp/shared` import, `z.date()`, enums from `@erp/shared`, parallel sequencing) with **no** stale artifacts (`mirror 1:1`, `@/shared/types`, `z.string().datetime()`, "backend first then frontend").
- Cross-skill consistency: grep the 7 files after edit — zero residual `mirror 1:1` / `@/shared/types` / `z.string().datetime()` (except where deliberately quoted as "old, do not use").
- Symlink propagation: `.claude/skills/<name>` reflects each edit.
- No `apps/web` / `apps/api` code changed (SP2 is docs-only): `git diff --name-only` touches only `.agents/skills/**` (+ this spec/plan).

## 7. Risks

| Risk                                                                          | Mitigation                                                                                                                                           |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Skill rewrite contradicts a still-stale skill not in the 7                    | Full grep sweep already done — the 7 are the complete set; `frontend-code-review` "Module Mirror" is path-mirroring (valid). Re-grep post-edit (§6). |
| Agents apply the new pattern to old FE modules mid-task (premature migration) | Transition guard line in every FE skill (§4.3).                                                                                                      |
| `frontend-query-hooks` (1263 words) over-edited                               | Scoped to 3 import lines only; no structural change.                                                                                                 |
| Skill edits land on a protected branch                                        | Work on `feature/skills-shared-types-update`; PR to `dev`.                                                                                           |

## 8. Cross-SP Handoff

- **SP3** (parity gate): the "no orphan FE feature without a BE module" + enum↔Prisma parity check. SP2's transition guard + `frontend-code-review` path-mirror line point at it.
- **SP4** (FE cleanup): applies §4.1 to actual FE code (delete local mirrors, repoint imports, reorg paths to match BE). SP2's transition guard defers all FE code changes to it.

## 9. SOP Compliance

**N/A.** SP2 edits only `.agents/skills/**` documentation — no changes under `apps/api/src/modules/**`, no schemas, services, controllers, routes, or migrations. Backend SOP design gate does not apply. (The skills' _content_ continues to teach R002–R007 + the 4-pair R005 contract; SP2 only updates where the schema lives and how FE consumes it.)
