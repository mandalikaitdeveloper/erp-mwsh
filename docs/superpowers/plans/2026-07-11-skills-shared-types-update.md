# Skills Update for Shared-Types (SP2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Update 7 project skills so their documented conventions match the post-SP1 `@erp/shared` model (single-source schemas + enums, FE direct import, `z.date()`, contract-first parallel BE/FE).

**Architecture:** Docs-only edits to `.agents/skills/**` (`.claude/skills/*` are symlinks that inherit). No `apps/api` / `apps/web` code changes. Each skill is one task: apply the exact edits, verify no stale artifact remains + the new pattern is present, commit.

**Tech Stack:** Markdown skill files (SKILL.md), zod 4.4.3 conventions, `@erp/shared` workspace package.

## Global Constraints

- **Docs-only.** No file under `apps/api/` or `apps/web/` may change. Only `.agents/skills/**` (+ this plan).
- Edit the canonical file in `.agents/skills/<name>/SKILL.md`; the `.claude/skills/<name>` symlink inherits it — never edit `.claude` copies.
- Target conventions (verbatim from spec §4): schemas authored in `packages/shared/src/<path>/<f>.schema.ts`; FE imports **directly** from `@erp/shared/<path>/<f>.schema` (no local mirror file); enums from `@erp/shared` (never `@prisma/client`, never `@/shared/types`); Response dates `z.date()` (never `z.string().datetime()`); base-schema-only (no `RequestCreate*`/`RequestUpdate*`); BE module file = `export * from "@erp/shared/..."` + BE-internal.
- Stale artifacts to eliminate from the 7 files: `mirror 1:1` / `mirror backend` language, `@/shared/types`, `z.string().datetime()`, "backend first then frontend" sequencing.
- Every FE skill gets the **transition guard**: existing FE modules keep their local mirror until SP4 — do not migrate mid-unrelated-task.
- Work on `feature/skills-shared-types-update`; commit trailer `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`. Explicit git staging (external tooling active).
- Do NOT touch `frontend-code-review` (its "Module Mirror" = directory-path mirroring, still valid).

---

## File Structure

**Modified (7 skill files, all under `.agents/skills/`):**

- `backend-schema-dto/SKILL.md` — location, date example, mirror rule, enum rule, cross-ref.
- `frontend-schema-dto/SKILL.md` — full rewrite (direct import + extend pattern).
- `frontend-service/SKILL.md` — type-chain diagram, enum + DTO import lines.
- `backend-dev-flow/SKILL.md` — sequencing (parallel), Layer B location.
- `frontend-dev-flow/SKILL.md` — prerequisite, per-layer row, sync rule, transition guard.
- `module-documentation/SKILL.md` — §B#3 path, §C#2 diff-gate, frontend-integration template, Sources table.
- `frontend-query-hooks/SKILL.md` — 4 example-import lines.

---

### Task 1: backend-schema-dto (BE authoritative — do first)

**Files:** Modify `/.agents/skills/backend-schema-dto/SKILL.md`

**Interfaces:**

- Produces: the canonical description of where schemas are authored (`packages/shared`), the enum rule, and the FE-imports-directly language that Tasks 2–7 reference.

- [ ] **Step 1: Replace the Location line** — add the shared authoring source + BE re-export.

Old:

```
**Location:** `apps/api/src/modules/application/[feature]/[feature].schema.ts`
```

New:

````
**Location (source):** `packages/shared/src/<path>/[feature].schema.ts` (`<path>` mirrors the BE module tree, minus `application/`).
**BE module file** `apps/api/src/modules/application/[feature]/[feature].schema.ts` re-exports the contract:
```ts
export * from "@erp/shared/<path>/[feature].schema";
// + BE-internal schemas here (service/worker payloads that never cross the wire)
````

The frontend imports the same `@erp/shared/<path>/[feature].schema` directly — no mirror.

```

- [ ] **Step 2: Fix the Response date field in the Complete Example** — wire-shape dates coerce.

Old:
```

    is_active:  z.boolean(),
    created_at: z.string().datetime(),

});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

```
New:
```

    is_active:  z.boolean(),
    created_at: z.date(),

});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

```

- [ ] **Step 3: Add the enum rule** — insert after the "Use `z.input<>` for Request/Query/Param..." line, before "## Complete Example":

```

**Enums:** import canonical arrays from `@erp/shared/enums` (value-matched to Prisma). Never redefine inline; never `import { X } from "@prisma/client"` — that would leak Prisma into `@erp/shared` and the frontend. Example: `import { SupplierSource } from "@erp/shared/enums"; source: z.enum(SupplierSource)`.

```

- [ ] **Step 4: Replace the "Frontend mirrors" rule** in the Rules section.

Old:
```

- Frontend mirrors schema 1:1 — field changes = API contract change, sync both

```
New:
```

- Frontend imports the same schema from `@erp/shared` — one source, no mirror to drift (see `frontend-schema-dto`)

```

- [ ] **Step 5: Replace the cross-reference line.**

Old:
```

- `frontend-schema-dto` — frontend must mirror this schema 1:1

```
New:
```

- `frontend-schema-dto` — frontend imports this schema directly from `@erp/shared`

````

- [ ] **Step 6: Verify** — no stale artifacts, new pattern present.

Run: `grep -nE "mirror.*1:1|z\.string\(\)\.datetime|@prisma/client" .agents/skills/backend-schema-dto/SKILL.md || echo "CLEAN"`
Expected: `CLEAN`
Run: `grep -c "@erp/shared" .agents/skills/backend-schema-dto/SKILL.md`
Expected: ≥ 4

- [ ] **Step 7: Commit**
```bash
git add .agents/skills/backend-schema-dto/SKILL.md
git commit -m "docs(skills): backend-schema-dto -> @erp/shared source + coerce.date + enum rule

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
````

---

### Task 2: frontend-schema-dto (full rewrite)

**Files:** Modify `/.agents/skills/frontend-schema-dto/SKILL.md` (replace entire file)

**Interfaces:**

- Consumes: Task 1's "FE imports directly" language.
- Produces: the FE direct-import + optional `.extend()` pattern referenced by `frontend-service` and `frontend-query-hooks`.

- [ ] **Step 1: Overwrite the whole file** with:

````markdown
---
name: frontend-schema-dto
description: Use when a frontend feature (TanStack Start, ERP Flamboyan) needs request/response/query DTOs — the contract now lives in `@erp/shared`, imported directly (no local mirror). Covers importing shared schemas, deriving DTOs, enums from `@erp/shared`, and the optional local `.extend()` for form-only fields. Data-layer entry of frontend-dev-flow.
---

# Frontend — Zod Schema & DTO (Data Layer)

The BE↔FE contract is a **single source** in `@erp/shared`. The frontend **imports it directly** — there is no hand-copied mirror file and no drift.

**Import location:** `@erp/shared/<path>/[feature].schema` (`<path>` mirrors the BE module tree, e.g. `master/unit/unit.schema`). Enums from `@erp/shared`.

## Step 1 — Import the contract

```ts
import {
  RequestUnitSchema,
  type RequestUnitDTO,
  ResponseUnitSchema,
  type ResponseUnitDTO,
  QueryUnitSchema,
  type QueryUnitDTO,
} from "@erp/shared/master/unit/unit.schema";
import { STATUS } from "@erp/shared";
```
````

**Rules:**

- **Do NOT re-declare the schema.** Import `Request/Response/Query/Param[Feature]Schema` + `[Feature]DTO` from `@erp/shared`. The shared file already exports both halves (R005).
- **Enums from `@erp/shared`** — never `@/shared/types`, never a local copy.
- DTO helpers come from the shared file: `z.input<>` for Request/Query/Param, `z.infer<>` for Response. Response dates are `z.date()` (shared handles it).
- Use `Query[Feature]Schema` in `validateSearch` for type-safe URL state (see `frontend-query-hooks`).

## Step 2 — FE-only fields (only when needed)

If a form needs a field that is NOT part of the wire contract (e.g. `confirm_password`), create `apps/web/src/features/<module>/[feature].schema.ts` containing ONLY the extension:

```ts
import { RequestUnitSchema } from "@erp/shared/master/unit/unit.schema";
import { z } from "zod";

// Form-only superset — never sent verbatim to the API.
export const RequestUnitFormSchema = RequestUnitSchema.extend({
  confirm: z.string(),
});
export type RequestUnitFormDTO = z.input<typeof RequestUnitFormSchema>;
```

No FE-only field → no file. Do not create a local file just to re-export the shared schema.

## Transition (until SP4)

Existing FE modules still carry a hand-copied local mirror schema. **Leave them** — do not migrate mid-unrelated-task. Full FE migration (delete mirrors, repoint imports, reorg paths to match BE) is tracked as SP4.

## Red Flags — STOP

- Re-declaring `Request/Response[Feature]Schema` in a feature file → import from `@erp/shared` instead.
- `import { STATUS } from "@/shared/types"` → use `@erp/shared`.
- `z.string().datetime()` for a date field → the shared Response uses `z.date()`.
- Creating a local `[feature].schema.ts` that only re-exports the shared one → delete it, import directly.

## Cross-References

- `frontend-dev-flow` — orchestrator + directory/naming.
- `frontend-service` — consumes the imported DTOs (next layer).
- `frontend-query-hooks` — `Query[Feature]Schema` in `validateSearch` + queryOptions.
- `backend-schema-dto` — where the shared schema is authored (the contract source).
- `frontend-ui-design` — components consume `Response[Feature]DTO`.

````

- [ ] **Step 2: Verify.**
Run: `grep -nE "mirror|@/shared/types|z\.string\(\)\.datetime" .agents/skills/frontend-schema-dto/SKILL.md || echo "CLEAN"`
Expected: `CLEAN`
Run: `grep -c "@erp/shared" .agents/skills/frontend-schema-dto/SKILL.md`
Expected: ≥ 5

- [ ] **Step 3: Commit**
```bash
git add .agents/skills/frontend-schema-dto/SKILL.md
git commit -m "docs(skills): rewrite frontend-schema-dto to direct @erp/shared import

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
````

---

### Task 3: frontend-service

**Files:** Modify `/.agents/skills/frontend-service/SKILL.md`

- [ ] **Step 1: Replace the type-chain diagram** (the fenced block after "**Type chain end-to-end (WAJIB sinkron):**").

Old (first three lines of the block):

```
Backend Zod schema (apps/api/src/modules/application/[module]/[sub]/[sub].schema.ts)
        ↓ mirror 1:1
Frontend Zod schema ([feature].schema.ts)
        ↓ z.input / z.infer
```

New:

```
Shared Zod schema (packages/shared/src/<path>/[feature].schema.ts)   ← single source
        ↓ import (BE re-exports; FE imports directly, no mirror)
DTO types from @erp/shared/<path>/[feature].schema
        ↓ z.input / z.infer
```

- [ ] **Step 2: Replace the example enum import.**

Old:

```
import { STATUS } from "@/shared/types";
```

New:

```
import { STATUS } from "@erp/shared";
```

- [ ] **Step 3: Replace the example DTO import.**

Old:

```
import type { Query[Feature]DTO, Request[Feature]DTO, Response[Feature]DTO } from "./[feature].schema";
```

New:

```
import type { Query[Feature]DTO, Request[Feature]DTO, Response[Feature]DTO } from "@erp/shared/<path>/[feature].schema";
```

- [ ] **Step 4: Verify.**
      Run: `grep -nE "mirror 1:1|@/shared/types|from \"\./\[feature\]\.schema\"" .agents/skills/frontend-service/SKILL.md || echo "CLEAN"`
      Expected: `CLEAN`

- [ ] **Step 5: Commit**

```bash
git add .agents/skills/frontend-service/SKILL.md
git commit -m "docs(skills): frontend-service type-chain + imports -> @erp/shared

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: backend-dev-flow

**Files:** Modify `/.agents/skills/backend-dev-flow/SKILL.md`

- [ ] **Step 1: Replace the sequencing line.**

Old:

```
Always build backend first (bottom-up: Database → Routes), then frontend (`frontend-dev-flow`).
```

New:

```
Build order is **contract-first, then parallel**: do Layer A (Database) → Layer B (Schema, authored in `packages/shared`) in order — they decide the shape. **Once Layer B is committed, `frontend-dev-flow` can start in parallel** (it imports the same `@erp/shared` schema) while the backend continues Layer C (Service) → D/E (Controller/Routes) → F (Testing).
```

- [ ] **Step 2: Update Layer B row** in the Layer → Skill table.

Old:

```
| B | Zod Schema & DTO | `backend-schema-dto` |
```

New:

```
| B | Zod Schema & DTO (source in `packages/shared`, BE re-exports) | `backend-schema-dto` |
```

- [ ] **Step 3: Verify.**
      Run: `grep -nE "backend first.*then frontend|Always build backend first" .agents/skills/backend-dev-flow/SKILL.md || echo "CLEAN"`
      Expected: `CLEAN`
      Run: `grep -c "parallel" .agents/skills/backend-dev-flow/SKILL.md`
      Expected: ≥ 1

- [ ] **Step 4: Commit**

```bash
git add .agents/skills/backend-dev-flow/SKILL.md
git commit -m "docs(skills): backend-dev-flow -> contract-first parallel BE/FE

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: frontend-dev-flow

**Files:** Modify `/.agents/skills/frontend-dev-flow/SKILL.md`

- [ ] **Step 1: Replace the prerequisite line.**

Old:

```
**Prasyarat:** Backend selesai. Endpoint stabil, schema backend terdefinisi di `apps/api/src/modules/application/[module]/[sub]/[sub].schema.ts`.
```

New:

```
**Prasyarat:** shared contract sudah ada — `packages/shared/src/<path>/[feature].schema.ts` (Layer A+B `backend-dev-flow` selesai & di-commit). FE **tidak** menunggu backend selesai; FE jalan paralel begitu schema di `@erp/shared` ada, karena kedua sisi impor artefak yang sama.
```

- [ ] **Step 2: Update the per-layer table schema row.**

Old:

```
| Zod schema/DTO (mirror backend 1:1) | `frontend-schema-dto` |
```

New:

```
| Zod schema/DTO (import langsung dari `@erp/shared`) | `frontend-schema-dto` |
```

- [ ] **Step 3: Replace the 1:1-sync rule** (the bullet in "SOP — Module Path & Naming Mirror Backend").

Old:

```
- Schema field, enum, dan response shape WAJIB sinkron 1:1 dengan backend Zod schema. Kalau backend ekspor enum (`APStatusEnum`, `STATUS`), frontend re-derive dari sumber yang sama (`@/shared/types`) atau salin enum value persis.
```

New:

```
- Schema, DTO, dan enum di-impor langsung dari `@erp/shared/<path>/[feature].schema` + `@erp/shared` — satu sumber, tidak ada mirror/salin. Directory-path FE tetap cermin BE (navigasi), tapi kontrak tipe = shared.
```

- [ ] **Step 4: Add the transition guard** — append after that same bullet list (before "## Arsitektur Direktori"):

```
> **Transisi (sampai SP4):** modul FE lama masih punya schema mirror lokal. Biarkan — jangan migrasi saat mengerjakan hal lain. Migrasi FE penuh dilacak sebagai SP4.
```

- [ ] **Step 5: Verify.**
      Run: `grep -nE "Backend selesai|mirror backend 1:1|@/shared/types|sinkron 1:1" .agents/skills/frontend-dev-flow/SKILL.md || echo "CLEAN"`
      Expected: `CLEAN`

- [ ] **Step 6: Commit**

```bash
git add .agents/skills/frontend-dev-flow/SKILL.md
git commit -m "docs(skills): frontend-dev-flow -> shared-contract prereq + parallel + transition guard

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: module-documentation

**Files:** Modify `/.agents/skills/module-documentation/SKILL.md`

- [ ] **Step 1: Update the intro mirroring line.**

Old:

```
Lock the data contract before coding starts. Schema mirroring between `apps/api/` and `apps/web/` is 1:1 — this doc is the source of truth both sides mirror.
```

New:

```
Lock the data contract before coding starts. The schema itself is a single source in `@erp/shared` (both sides import it); this doc captures the surrounding contract — endpoints, errors, auth, flows — not a schema to mirror.
```

- [ ] **Step 2: Replace the §C #2 diff gate.**

Old:

```
2. **Diff = 0** — fields, enums, optional/required, defaults are identical BE↔FE. State explicitly: "diff vs BE = empty"
```

New:

```
2. **Single source** — BE and FE import the same `@erp/shared/<path>/[feature].schema`. There is no mirror to diff (drift is impossible by construction).
```

- [ ] **Step 3: Update the §C #3 parse test wording** (keep the test — it validates the shared schema vs real BE output).

Old:

```
3. **Parse test passes** — real BE response passes `ResponseSchema.safeParse()` in `bun test`
```

New:

```
3. **Parse test passes** — a real BE response passes `@erp/shared` `ResponseSchema.safeParse()` in `bun test` (validates the shared schema against actual serialized output)
```

- [ ] **Step 4: Update the frontend-integration.md template line.**

Old:

```
Include: BE Zod schema verbatim + field table; FE mirror schema (`z.input`/`z.infer`, `z.date()`, enums from `@/shared/types`); endpoint table with status codes matching controller; **full service code** (exported functions, not class); **5 hooks full code** (READ/WRITE/ACTION/TableState/QueryWrapper) with queryKey + invalidation; Mermaid CRUD flows; BE edge cases (debounce, trash mode, FK pre-check, import wizard).
```

New:

```
Include: the shared Zod schema location (`@erp/shared/<path>/[feature].schema`) + field table (no FE mirror to restate — both sides import it); enums from `@erp/shared`; endpoint table with status codes matching controller; **full service code** (exported functions, not class); **5 hooks full code** (READ/WRITE/ACTION/TableState/QueryWrapper) with queryKey + invalidation; Mermaid CRUD flows; BE edge cases (debounce, trash mode, FK pre-check, import wizard).
```

- [ ] **Step 5: Update the §B #3 + Sources-table schema path.**

Old (§B #3 row):

```
| 3 | DTO / Schema (SSOT) | **Verbatim Zod block** from `.schema.ts` + field table + `z.input`/`z.infer` DTOs + Prisma enums. No fabrication. |
```

New:

```
| 3 | DTO / Schema (SSOT) | **Verbatim Zod block** from `packages/shared/src/<path>/[feature].schema.ts` (the source; BE re-exports it) + field table + `z.input`/`z.infer` DTOs + `@erp/shared` enums. No fabrication. |
```

Old (Sources table row):

```
| `apps/api/src/modules/application/<scope>/*.schema.ts` | Verbatim Zod → §B #3 |
```

New:

```
| `packages/shared/src/<path>/*.schema.ts` (source; BE `apps/api/.../*.schema.ts` re-exports) | Verbatim Zod → §B #3 |
```

- [ ] **Step 6: Update the "FE schema not diffed" Common Mistakes row** (diff is now moot).

Old:

```
| FE schema not diffed against BE | §C #2: diff fields+enums+defaults; diff = bug |
```

New:

```
| FE re-declaring a schema instead of importing `@erp/shared` | Import the shared schema directly; there is no mirror to diff |
```

- [ ] **Step 7: Verify.**
      Run: `grep -nE "diff vs BE = empty|FE mirror schema|@/shared/types|mirror.*1:1 —" .agents/skills/module-documentation/SKILL.md || echo "CLEAN"`
      Expected: `CLEAN`

- [ ] **Step 8: Commit**

```bash
git add .agents/skills/module-documentation/SKILL.md
git commit -m "docs(skills): module-documentation -> single-source (@erp/shared), retire diff gate

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: frontend-query-hooks (minor — imports only)

**Files:** Modify `/.agents/skills/frontend-query-hooks/SKILL.md`

- [ ] **Step 1: Repoint the three `[feature].schema` import lines** (use `replace_all` per exact string; they appear once each).

`import type { Query[Feature]DTO } from "./[feature].schema";`
→ `import type { Query[Feature]DTO } from "@erp/shared/<path>/[feature].schema";`

`import { Query[Feature]Schema } from "@/features/[feature]/[feature].schema";`
→ `import { Query[Feature]Schema } from "@erp/shared/<path>/[feature].schema";`

`import type { Request[Feature]DTO, Response[Feature]DTO, Query[Feature]DTO } from "./[feature].schema";`
→ `import type { Request[Feature]DTO, Response[Feature]DTO, Query[Feature]DTO } from "@erp/shared/<path>/[feature].schema";`

- [ ] **Step 2: Repoint the enum import.**

Old:

```
import { STATUS } from "@/shared/types";
```

New:

```
import { STATUS } from "@erp/shared";
```

- [ ] **Step 3: Verify.**
      Run: `grep -nE "@/shared/types|from \"\./\[feature\]\.schema\"|@/features/\[feature\]/\[feature\]\.schema" .agents/skills/frontend-query-hooks/SKILL.md || echo "CLEAN"`
      Expected: `CLEAN`

- [ ] **Step 4: Commit**

```bash
git add .agents/skills/frontend-query-hooks/SKILL.md
git commit -m "docs(skills): frontend-query-hooks example imports -> @erp/shared

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 8: Cross-skill consistency sweep + retrieval verification

**Files:** none (verification; fixups only if a residual is found)

- [ ] **Step 1: Residual stale-artifact sweep across all 7 files.**

Run:

```bash
grep -rnE "mirror 1:1|mirror backend|@/shared/types|z\.string\(\)\.datetime|Backend selesai|Always build backend first" \
  .agents/skills/backend-schema-dto .agents/skills/frontend-schema-dto .agents/skills/frontend-service \
  .agents/skills/backend-dev-flow .agents/skills/frontend-dev-flow .agents/skills/module-documentation \
  .agents/skills/frontend-query-hooks || echo "ALL CLEAN"
```

Expected: `ALL CLEAN` (any hit that is a deliberately-quoted "old, do not use" example inside a Red-Flags block is acceptable — read each hit to confirm; otherwise fix and re-commit).

- [ ] **Step 2: Symlink propagation check.**

Run: `for s in backend-schema-dto frontend-schema-dto frontend-service backend-dev-flow frontend-dev-flow module-documentation frontend-query-hooks; do grep -q "@erp/shared" ".claude/skills/$s/SKILL.md" && echo "$s OK" || echo "$s FAIL"; done`
Expected: all `OK`.

- [ ] **Step 3: Confirm no app code touched (docs-only).**

Run: `git diff --name-only main..HEAD | grep -vE "^\.agents/skills/|^docs/superpowers/" || echo "DOCS ONLY"`
Expected: `DOCS ONLY`.

- [ ] **Step 4: Retrieval verification (2 highest-value skills).**

Dispatch a fresh subagent for each of `frontend-schema-dto` and `backend-dev-flow`. Prompt: give it ONLY that skill file, ask a realistic authoring question ("A dev is adding the `master/size` frontend feature — where do the schema/DTOs come from, and can they start before backend is done?"). The answer MUST show: FE imports `@erp/shared/master/size/size.schema` directly (no mirror), enums from `@erp/shared`, and FE may start once the shared schema is committed (parallel). It must NOT produce `mirror 1:1`, `@/shared/types`, or "wait for backend to finish". Record pass/fail; if fail, tighten the skill and re-commit.

- [ ] **Step 5: Commit any fixups.**

```bash
git add .agents/skills
git commit -m "docs(skills): SP2 consistency-sweep fixups

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>" || echo "nothing to commit"
```

---

## Self-Review Notes

- **Spec coverage:** spec §5 table row-for-row → Tasks 1–7 (backend-schema-dto=T1, frontend-schema-dto=T2, frontend-service=T3, backend-dev-flow=T4, frontend-dev-flow=T5, module-documentation=T6, frontend-query-hooks=T7). §6 verification → per-task grep + T8 sweep + retrieval. §4.3 transition guard → T2 Step 1 + T5 Step 4. §2/§9 docs-only → Global Constraints + T8 Step 3.
- **Placeholder scan:** every edit gives exact old→new strings or full file content; no "update accordingly".
- **Consistency:** import path shape `@erp/shared/<path>/[feature].schema` and enum import `@erp/shared` identical across T2, T3, T5, T7; `z.date()` used in T1, referenced in T2; transition-guard wording aligned T2/T5.
- **`frontend-code-review` intentionally excluded** (path-mirror, not schema-mirror) — Global Constraints.
