# Design-Time SOP Enforcement — Design Spec

**Date:** 2026-06-19
**Status:** Draft — pending review
**Scope:** Backend design workflow (`api/src/modules/**`) only
**Source areas:** `docs/conventions/sop-design-rules.md` (new), `.claude/CLAUDE.md` (append), spec/plan templates

---

## 1. Overview

The `/brainstorming` and `/writing-plans` skills are generic (superpowers plugin). They have no knowledge of this project's `backend-*` SOPs, so specs and plans drift from the rules — schema variants get invented, services skip `$transaction`, handlers miss `logActivity`, files land in the wrong layer. The drift is only caught later by the commit-time gates (ArchUnitTS L1–S1, ts-morph R002–R007), forcing rework and burning tokens.

**Goal:** shift SOP enforcement **left** — make the design artifacts (spec + plan) provably address the same rules the gates enforce, *before any code is written*. SOP-correct design → SOP-correct code → gates pass on the first commit.

**Principle:** the design artifacts must answer the rules, not just be told about them. A passive "follow the SOPs" note is too easy to skip; a **mandatory mapping** forces explicit verification.

### Non-goals

- Editing the superpowers skill files (fragile — cached plugin, global across projects, overwritten on update).
- Editing the `backend-*` skill files (a prior attempt doing this across 7 files was reverted as destructive). The directive **references** them; it does not change them.
- A runtime linter that parses spec/plan natural language (rejected as low-value, hard to validate NL).
- Frontend design workflow (has its own `frontend-*` skills).

---

## 2. Keputusan Desain

### 2.1 Lever = both `CLAUDE.md` files (not skill edits)

Per superpowers' own instruction-priority rule, **user `CLAUDE.md` overrides skill behavior**. Both `CLAUDE.md` (root) and `.claude/CLAUDE.md` are project-scoped, version-controlled, and always in context. The drift problem affects work governed by both, so both must carry the directive. To stay DRY: the **authoritative directive** lives in root `CLAUDE.md`; `.claude/CLAUDE.md` carries a short **must-comply pointer** to it. This steers `/brainstorming` and `/writing-plans` without touching any skill file — non-destructive and reversible by reverting two files.

### 2.2 Single distilled rule doc, not scattered references

The `backend-*` skills are long and prose-heavy. A designer (human or AI) needs a **terse, objective checklist** at design time. `docs/conventions/sop-design-rules.md` distills only the **enforceable / objective** rules — every gate rule (L1–S1, R002–R07) plus a few hard SOP constraints (Iron Law DTO, functional-not-class, audit log) — each phrased as "what the spec must specify." Subjective guidance stays in the `backend-*` skills, which the directive also points to.

### 2.3 Mandatory "SOP Compliance" section, not optional guidance

The spec (and the plan's Global Constraints) MUST contain a table mapping each applicable rule → how the design satisfies it, with `N/A + reason` for non-applicable rules. This converts "did the AI remember the SOPs?" into a visible, reviewable artifact. Drift becomes obvious in review instead of at commit.

---

## 3. Components

### 3.1 `docs/conventions/sop-design-rules.md` (new)

The design-time checklist. Structure: one section per backend layer + a cross-cutting section. Each entry = **rule → what the spec/plan must specify → gate ID** (traceable to the enforcing test).

Coverage (distilled from the `backend-*` skills + the two gate docs):

| Layer | Design-time rule (gate ID) |
|---|---|
| **Database** | New `where`/`orderBy`/join columns have `@@index`/`@unique` + migration (backend-database) |
| **Schema** | Exactly the 4 `XSchema`+`XDTO` pairs; base schema only; **no** `RequestCreate*`/`RequestUpdate*` variants (R005, Iron Law); `z.input` for Request/Query/Param, `z.infer` for Response |
| **Service** | Functional exports (not class); only layer importing `config/prisma` (D1); ≥2 mutations → `$transaction` (R003); single `update`/`delete`/`upsert` → try/catch P2025/P2002 (R007); no N+1 / TOCTOU |
| **Controller** | Thin (no business logic); every POST/PUT/PATCH/DELETE handler → `logActivity`/`logActivityFor` (R002); return `ApiResponse.sendSuccess` not `c.json` (R004); explicit 2xx/4xx status codes |
| **Routes** | `export default` Hono instance (R006); `validate("json"\|"query"\|"param", Schema)` middleware |
| **Structure** | `modules/application/<feature>/<feature>.{schema,service,controller,route}.ts`, approved suffixes only, no repository layer (N1/N2); layer import direction (L1–L3); `lib/**` business-agnostic (B1); no cross-feature service import (S1); no import cycles (C1/C2) |
| **Raw SQL** | parametrized tagged templates (never `$queryRawUnsafe` with interpolation); explicit row types (no `any[]`); identifier whitelist via `z.enum` before interpolation; array params via `Prisma.join`/`unnest`; multi-statement inside `$transaction` (backend-service B) |
| **HTTP status** | explicit 2xx (200 read / 201 create / 202 async) + 4xx matrix; `P2002` duplicate → 400 (project standard); lock conflict → 409; FK RESTRICT → 409; never throw 500 manually (backend-controller-routes C) |
| **Anti-bug** | no N+1 (`include`/batch `IN`, not loop-await); no TOCTOU (catch `P2002` or atomic `{ increment }` with `where` guard); cross-table writes in one `$transaction`; bulk ops chunked with explicit timeout; no floating promises (backend-service D) |
| **Import pipeline** | BullMQ + Redis lock `SET NX` with release in `finally`; chunked `$transaction` + explicit timeout; worker registered in `worker.ts` (backend-import-pipeline) |
| **Export CSV** | default CSV (not XLSX); header identical to import schema (round-trip); `text/csv` + UTF-8 BOM + CRLF; `EXPORT_MAX_ROWS` cap (backend-export-csv) |
| **Type safety** | no explicit/implicit `any`; no lazy `unknown`; `tx: Prisma.TransactionClient`; typed `$queryRaw` rows; narrow errors via `instanceof` (backend-type-safety) |
| **Testing** | unit service (business rule + race) + integration routes (`app.request`, assert `res.status`); global mocks in `setup.ts`; `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` for `requireActive` (backend-testing) |

Each gate ID links the design rule to its enforcing test in `architecture-tests.md` / `check-conventions.md`. Rules without a gate ID are objective SOP constraints checked at design + manual review (not yet machine-gated), so the spec must still address them.

### 3.2 `CLAUDE.md` directive (both files)

**Root `CLAUDE.md`** gets the authoritative directive section: when brainstorming, writing a spec, or writing a plan for backend work under `api/src/modules/**`, the assistant MUST (a) load `docs/conventions/sop-design-rules.md`, (b) apply the relevant `backend-*` skills, (c) include a "SOP Compliance" section per §3.3, and (d) not finalize the spec/plan until that section is complete. Frontend and non-`api/` work are exempt.

**`.claude/CLAUDE.md`** gets a short pointer line referring to the root directive, so the rule is present regardless of which file an agent weights first, without duplicating the full text (single source of truth = root `CLAUDE.md`).

### 3.3 "SOP Compliance" section format

Required in every backend spec; carried into the plan's **Global Constraints** by `writing-plans`.

```markdown
## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | yes | RequestXSchema/DTO, ResponseX, QueryX, ParamX; no derived variants |
| Mutation handler logActivity (R002) | yes | create/update/delete handlers call logActivity with <action> |
| ≥2 mutations → $transaction (R003) | yes | create wraps order + stockMovement in one $transaction |
| Single mutation try/catch (R007) | yes | update/delete mapped via prisma-errors.ts |
| DB-isolation (D1) | yes | only <feature>.service.ts imports config/prisma |
| Layer direction / naming / cycles (L1-S1, N1/N2) | yes | files under modules/application/<feature>/, canonical suffixes |
| Index design (backend-database) | yes | @@index on <columns> added in migration |
| ... | N/A | <reason> |
```

Rows for rules that don't apply are kept with `N/A + reason` so reviewers see they were considered, not forgotten.

---

## 4. Data Flow (how a feature gets designed after this change)

1. User starts `/brainstorming` for a backend feature.
2. The `.claude/CLAUDE.md` directive (always in context) makes the assistant load `sop-design-rules.md` + the relevant `backend-*` skills before proposing the design.
3. The design and the written spec include the "SOP Compliance" section, filled per §3.3.
4. `writing-plans` copies the gate rules into the plan's **Global Constraints**; each task references the rule(s) it must satisfy.
5. Implementation follows the SOP-correct plan → the commit-time gates (pre-commit / pre-push / CI) pass on the first try.

---

## 5. Manifest File

- `docs/conventions/sop-design-rules.md` (new) — the distilled design-time checklist (all sections in §3.1).
- `CLAUDE.md` (root, append) — the authoritative directive section.
- `.claude/CLAUDE.md` (append) — a short must-comply pointer to the root directive.
- `docs/conventions/check-conventions.md` / `architecture-tests.md` (touch, optional) — add a cross-link to the new doc so the gate docs and the design doc reference each other.

No code, no dependencies. Reversible by reverting three files.

---

## 6. Verifikasi / Definition of Done

- [ ] `docs/conventions/sop-design-rules.md` exists and covers every gate rule (L1–S1, R002–R007) plus the objective `backend-*` SOPs (Iron Law, functional-service, audit-log, index-design, raw-SQL, anti-bug/N+1, HTTP-status, import-pipeline, export-CSV, type-safety, testing).
- [ ] Root `CLAUDE.md` contains the authoritative directive; `.claude/CLAUDE.md` contains the must-comply pointer.
- [ ] A dry-run: start a mock backend `/brainstorming`; confirm the assistant loads the doc and the produced spec contains a complete "SOP Compliance" table.
- [ ] Each gate-backed design rule carries its gate ID, traceable to `architecture-tests.md` / `check-conventions.md`; non-gated rules are marked as design+review-only.
- [ ] Reverting the three files fully removes the behavior (non-destructive check).
