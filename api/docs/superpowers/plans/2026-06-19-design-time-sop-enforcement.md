# Design-Time SOP Enforcement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `/brainstorming` and `/writing-plans` produce SOP-compliant backend specs/plans by forcing them, via a `CLAUDE.md` directive, to load a distilled rule doc and emit a mandatory "SOP Compliance" section — so design no longer drifts from the `backend-*` SOPs or hits the commit gates.

**Architecture:** Three docs/config artifacts, no code: (1) `docs/conventions/sop-design-rules.md` — the distilled design-time checklist; (2) an authoritative directive appended to root `CLAUDE.md` plus a pointer in `.claude/CLAUDE.md`; (3) cross-links from the gate docs. Reversible by reverting these files.

**Tech Stack:** Markdown docs + `CLAUDE.md` instruction files. No dependencies. Verification = `grep`/`rg` content checks + a manual dry-run.

## Global Constraints

- Non-destructive: do NOT edit superpowers skill files or `backend-*` skill files. The directive only references them. (spec §1 non-goals)
- The authoritative directive lives in root `CLAUDE.md`; `.claude/CLAUDE.md` carries only a short pointer (single source of truth). (spec §3.2)
- The rule doc covers every gate rule (L1, L2, L3, D1, B1, C1, C2, N1, N2, S1, R002, R003, R004, R005, R006, R007) plus the objective `backend-*` SOPs (Iron Law, functional-service, audit-log, index-design, raw-SQL, anti-bug/N+1, HTTP-status, import-pipeline, export-CSV, type-safety, testing). (spec §3.1)
- Scope: backend only (`api/src/modules/**`). Frontend / non-`api/` exempt. (spec §1)
- Commits use `rtk git` and Conventional Commits (the `commit-msg` hook enforces format); each commit triggers the pre-commit gate (conventions + arch), which must stay green.

---

### Task 1: Create the design-time rule doc

**Files:**
- Create: `docs/conventions/sop-design-rules.md`

**Interfaces:**
- Produces: a doc whose path (`docs/conventions/sop-design-rules.md`) and "SOP Compliance" table header are referenced by Task 2's directive.

- [ ] **Step 1: Write the doc**

Create `docs/conventions/sop-design-rules.md` with exactly this content:

```markdown
# SOP Design Rules — Design-Time Checklist

Load this when brainstorming, or writing a spec/plan, for backend work under
`api/src/modules/**`. Every backend spec MUST include the **SOP Compliance**
section (template at the bottom) addressing each applicable rule. The gate ID in
each rule links to its commit-time enforcer in
[architecture-tests.md](./architecture-tests.md) /
[check-conventions.md](./check-conventions.md) — design rule and commit gate are
the same rule. Rules without a gate ID are objective SOPs checked at design +
manual review (not yet machine-gated); the spec must still address them.

## Database (backend-database)
- New columns used in `where` / `orderBy` / join MUST have `@@index` / `@unique`
  + a migration. The spec names the columns and the index.

## Schema (backend-schema-dto)
- Export exactly the base pairs: `Request<F>Schema`+`DTO`, `Response<F>Schema`+`DTO`,
  `Query<F>Schema`+`DTO`, `Param<F>Schema`+`DTO`. **(R005)**
- **Iron Law:** NO derived `RequestCreate*` / `RequestUpdate*` exports — consumers
  apply `.partial()`/`.pick()`/`.omit()`. **(R005)**
- `z.input` for Request/Query/Param DTOs; `z.infer` for Response. List =
  `Array<Response<F>DTO>` at the consumer, not a separate schema.

## Service (backend-service)
- Functional exports (`export const create = async ...`), NOT a static class.
- ONLY layer that imports `config/prisma`. **(D1)**
- ≥2 DB mutations in one function → wrap in `prisma.$transaction`. **(R003)**
- Single `update`/`delete`/`upsert` → try/catch mapping P2025/P2002 via
  `src/lib/prisma-errors.ts`. **(R007)**
- No N+1 (use `include`/batch `IN`, never loop-`await`); no TOCTOU (catch P2002
  or atomic `{ increment }` + `where` guard); cross-table writes in one
  `$transaction`; no floating promises.

## Raw SQL (backend-service §B)
- Parametrized tagged templates; never `$queryRawUnsafe` with interpolation.
- Explicit row types (no `any[]`); identifier whitelist via `z.enum` before
  interpolation; array params via `Prisma.join` / `unnest`; multi-statement
  inside `$transaction`.

## Controller (backend-controller-routes)
- Thin — no business logic.
- Every POST/PUT/PATCH/DELETE handler calls `logActivity` / `logActivityFor`. **(R002)**
- Return `ApiResponse.sendSuccess(c, data, status)`, never raw `c.json`. **(R004)**
- Explicit status codes: 200 read / 201 create / 202 async; 4xx matrix
  (P2002 dup → 400 project standard; lock conflict / FK RESTRICT → 409); never
  throw 500 manually.

## Routes (backend-controller-routes)
- `export default` the Hono instance. **(R006)**
- `validate("json"|"query"|"param", <F>Schema)` middleware before each handler.

## Structure (backend-dev-flow)
- Files: `modules/application/<feature>/<feature>.{schema,service,controller,route}.ts`;
  approved suffixes only; no repository layer. **(N1/N2)**
- Layer import direction: route → controller → service → schema; lower layers
  never import upper. **(L1, L2, L3)**
- `src/lib/**` business-agnostic — never imports `src/modules/**`. **(B1)**
- No cross-feature service import (share via `lib`). **(S1)**
- No import cycles in `src/modules/**` or `src/lib/**`. **(C1, C2)**

## Import pipeline (backend-import-pipeline) — if applicable
- BullMQ + Redis lock `SET NX`, release in `finally`; chunked `$transaction`
  with explicit timeout; worker registered in `src/worker.ts`.

## Export CSV (backend-export-csv) — if applicable
- Default CSV (not XLSX); header identical to the import schema (round-trip);
  `text/csv` + UTF-8 BOM + CRLF; `EXPORT_MAX_ROWS` cap.

## Type safety (backend-type-safety)
- No explicit/implicit `any`; no lazy `unknown`; `tx: Prisma.TransactionClient`;
  typed `$queryRaw` rows; narrow errors via `instanceof`.

## Testing (backend-testing)
- Unit service (business rule + race) + integration routes (`app.request`,
  assert `res.status`); global mocks in `src/test/setup.ts`;
  `TEST_SUPERADMIN_ID` / `TEST_STAFF_ID` for `requireActive` endpoints.

---

## SOP Compliance (paste into every backend spec; carry gate rules into the plan's Global Constraints)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | | |
| Mutation handler logActivity (R002) | | |
| ≥2 mutations → $transaction (R003) | | |
| Single mutation try/catch (R007) | | |
| ApiResponse not c.json (R004) | | |
| Route default export (R006) | | |
| DB-isolation — only service touches prisma (D1) | | |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | | |
| Index design (backend-database) | | |
| Raw SQL safety (backend-service §B) | | |
| HTTP status codes (backend-controller-routes) | | |
| Type safety — no any (backend-type-safety) | | |
| Testing — unit + integration (backend-testing) | | |
| Import pipeline (backend-import-pipeline) | | |
| Export CSV (backend-export-csv) | | |

Fill **every** row: `yes` + how, or `N/A` + reason. A blank row blocks finalizing the spec/plan.
```

- [ ] **Step 2: Verify all 16 gate IDs are present**

Run: `grep -oE '\b(L1|L2|L3|D1|B1|C1|C2|N1|N2|S1|R00[2-7])\b' docs/conventions/sop-design-rules.md | sort -u | wc -l | tr -d ' '`
Expected: `16`

- [ ] **Step 3: Verify the SOP Compliance table header exists**

Run: `grep -c '^## SOP Compliance' docs/conventions/sop-design-rules.md`
Expected: `1`

- [ ] **Step 4: Commit**

```bash
rtk git add docs/conventions/sop-design-rules.md
rtk git commit -m "docs(conventions): add design-time SOP rules checklist"
```

---

### Task 2: Wire the directive into both CLAUDE.md files

**Files:**
- Modify: `CLAUDE.md` (root — append a section)
- Modify: `.claude/CLAUDE.md` (append a pointer)

**Interfaces:**
- Consumes: the doc path `docs/conventions/sop-design-rules.md` and the "SOP Compliance" section name from Task 1.

- [ ] **Step 1: Append the authoritative directive to root `CLAUDE.md`**

Append exactly this block to the end of `/Users/mandalika/Documents/api/CLAUDE.md`:

```markdown

## Backend SOP — design-time enforcement (`api/src/modules/**`)

When brainstorming, or writing a spec/plan, for backend work under
`api/src/modules/**`, you MUST:

1. Load `docs/conventions/sop-design-rules.md` and apply it.
2. Apply the relevant `backend-*` skills (`backend-dev-flow`, `backend-schema-dto`,
   `backend-service`, `backend-controller-routes`, `backend-database`,
   `backend-type-safety`, `backend-testing`, and `backend-import-pipeline` /
   `backend-export-csv` when relevant).
3. Include a **SOP Compliance** section (table mapping each applicable rule → how
   the design satisfies it; `N/A` + reason otherwise) in the spec, and carry the
   gate rules into the plan's **Global Constraints**.
4. Do NOT finalize a backend spec or plan until that section is complete (every
   row filled).

Frontend (`app/`, `web/`) and non-`api/` work are exempt.
```

- [ ] **Step 2: Append the pointer to `.claude/CLAUDE.md`**

Append exactly this block to the end of `/Users/mandalika/Documents/api/.claude/CLAUDE.md`:

```markdown

## Backend SOP — design-time

For any backend brainstorming/spec/plan under `api/src/modules/**`, follow the
authoritative directive in the root `CLAUDE.md` section "Backend SOP —
design-time enforcement" and `docs/conventions/sop-design-rules.md`. The spec and
plan MUST include a complete **SOP Compliance** section.
```

- [ ] **Step 3: Verify both files reference the doc + section**

Run: `grep -l 'sop-design-rules.md' CLAUDE.md .claude/CLAUDE.md | wc -l | tr -d ' '`
Expected: `2`

Run: `grep -c 'SOP Compliance' CLAUDE.md .claude/CLAUDE.md`
Expected (both non-zero):
```
CLAUDE.md:1
.claude/CLAUDE.md:1
```

- [ ] **Step 4: Commit**

```bash
rtk git add CLAUDE.md .claude/CLAUDE.md
rtk git commit -m "docs(conventions): require SOP compliance at backend design time"
```

---

### Task 3: Cross-link gate docs + dry-run + revert check

**Files:**
- Modify: `docs/conventions/check-conventions.md` (add a cross-link line)
- Modify: `docs/conventions/architecture-tests.md` (add a cross-link line)

**Interfaces:**
- Consumes: `docs/conventions/sop-design-rules.md` from Task 1.

- [ ] **Step 1: Add a cross-link near the top of `check-conventions.md`**

Insert this line immediately after the first heading line `# check-conventions (semantic linter)` in `docs/conventions/check-conventions.md`:

```markdown

> Design-time counterpart: [sop-design-rules.md](./sop-design-rules.md) makes specs/plans address these rules before code is written.
```

- [ ] **Step 2: Add a cross-link near the top of `architecture-tests.md`**

Insert this line immediately after the first heading line `# Architecture Tests` in `docs/conventions/architecture-tests.md`:

```markdown

> Design-time counterpart: [sop-design-rules.md](./sop-design-rules.md) makes specs/plans address these rules before code is written.
```

- [ ] **Step 3: Verify the cross-links**

Run: `grep -c 'sop-design-rules.md' docs/conventions/check-conventions.md docs/conventions/architecture-tests.md`
Expected (both `1`):
```
docs/conventions/check-conventions.md:1
docs/conventions/architecture-tests.md:1
```

- [ ] **Step 4: Dry-run the behavior (manual verification)**

In a scratch prompt, ask the assistant to "brainstorm a trivial backend feature `widget` under `api/src/modules/application/widget`". Confirm it:
- references `docs/conventions/sop-design-rules.md` and the `backend-*` skills, and
- the produced design/spec contains a **SOP Compliance** table with no blank rows.

If it skips the section, the directive wording in Task 2 is too weak — strengthen the MUST language and re-commit. (No code change; documentation behavior check.)

- [ ] **Step 5: Revert check (non-destructive proof)**

Run: `git stash` is not needed — just confirm the change set is exactly the four files and would fully revert:
Run: `git log --oneline -3`
Expected: the three commits from Tasks 1-3, each touching only docs / CLAUDE.md (no code). Reverting them removes the behavior entirely.

- [ ] **Step 6: Commit**

```bash
rtk git add docs/conventions/check-conventions.md docs/conventions/architecture-tests.md
rtk git commit -m "docs(conventions): cross-link gate docs to design-time SOP rules"
```

---

## Self-Review notes (for the implementer)

- **Spec coverage:** spec §3.1 (rule doc) → Task 1; §3.2 (directive in both CLAUDE.md) → Task 2; §3.3 (SOP Compliance format) → Task 1 doc + Task 2 directive; §5 manifest (4 files incl. cross-links) → Tasks 1-3; §6 DoD (16 gate IDs, both files, dry-run, revert) → Task 1 Step 2, Task 2 Step 3, Task 3 Steps 4-5.
- **No placeholders:** the full doc and both directive blocks are written verbatim in the steps.
- **Consistency:** the doc path `docs/conventions/sop-design-rules.md` and the section name "SOP Compliance" are identical across Tasks 1, 2, and 3.
- **No code:** every commit is docs/`CLAUDE.md` only; the pre-commit gate (conventions + arch) stays green because nothing under `src/` changes.
```
