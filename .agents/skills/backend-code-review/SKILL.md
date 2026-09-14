---
name: backend-code-review
description: Use when the user requests a review, analysis, or improvement of backend files (e.g., `.ts`) under the `apps/api/` directory. Do NOT use for frontend files (e.g., `.tsx`). Supports pending-change review, code snippets review, and file-focused review.
---

# Backend Code Review

## Review modes

- **Pending-change**: review staged/working-tree files before commit
- **Code snippet**: user pastes a function/class/module excerpt
- **File-focused**: user points to specific files under `apps/api/`

Do NOT use for frontend code (`.tsx`, `web/`) or code outside `apps/api/`.

## How to use

1. Identify the review mode; keep scope tight to what the user provided
2. Apply the **Mandatory SOP Gate** below — not optional, runs before the Checklist
3. Apply the matching **Checklist** rule below; fall back to General Rules if none matches
4. Output must follow the **Required Output Format** exactly, citing the rule ID (e.g. `R002`) on any finding that maps to one

Always include actionable fixes. Use `File:Line` references when available.

## Mandatory SOP Gate

This review is the **last gate** in `backend-dev-flow`'s Pre-Commit Checklist — run it after `backend-security-review` and `backend-testing`, not standalone.

1. Read [`docs/conventions/sop-design-rules.md`](../../../docs/conventions/sop-design-rules.md) — the binding rule catalog (`R001`-`R009`, `D1`, `L1-L3`, `N1/N2`, `B1`, `C1/C2`, `S1`). Cite the rule ID in any finding that maps to one, e.g. `### 1. Missing logActivity (R002)`.
2. Confirm these gates were actually applied — don't re-derive them, flag Critical if visibly skipped:
   - `backend-security-review` — `requirePerm` per route, raw SQL safety, sensitive-data exposure, file upload/worker checks (routes/queue changes only)
   - `rbac-permissions` Checklist B (BE section) — every route gated explicitly, no inherited auth from a parent router
   - `backend-testing` — unit service test + integration route test exist for the changed behavior
3. Inline checks for `apps/api/src/modules/application/**` — most-missed in practice:

| Rule ID | Check | Critical if |
|---|---|---|
| Schema single-source | `[feature].schema.ts` re-exports `@erp/shared`, no local `z.object` for Request/Response/Query/Param | Local schema object found |
| R009 | No `z.coerce.*` anywhere in the diff | Any `z.coerce.number/boolean/date` |
| R001 | No `any` / `as any` / `Record<string, any>` / bare `Function` / lazy `unknown` | Any of these patterns |
| R002 | Every POST/PUT/PATCH/DELETE handler calls `logActivity`/`logActivityFor` after service success | Mutating handler with no `logActivity` call |
| R004 | Controller returns `sendSuccess(c, data, status)`, never raw `c.json(...)` | Raw `c.json` in a controller |
| R006 | Route file `export default`s the Hono instance | Missing default export |
| Validate middleware | Every mutating route has `validate("json"\|"query"\|"param", <Schema>)` before the handler | Handler reads `c.req.json()`/params with no `validate(...)` in the chain |
| R003 | ≥2 DB mutations in one function wrapped in `prisma.$transaction` | Sequential mutations, no transaction |
| R007 | Single `update`/`delete`/`upsert` has try/catch mapping `P2025`/`P2002` via `src/lib/prisma-errors.ts` | Unguarded mutation (incl. `findUniqueOrThrow`) with no error mapping |

## Checklist

| Scope | Rule file |
|---|---|
| `apps/api/prisma/` (DB schema) | [references/db-schema-rule.md](references/db-schema-rule.md) |
| Controller/service/schema/routes layering | [references/architecture-rule.md](references/architecture-rule.md) |
| DB operations outside service methods | [references/repositories-rule.md](references/repositories-rule.md) |
| Prisma Client usage, `$transaction`, raw SQL | [references/sqlalchemy-rule.md](references/sqlalchemy-rule.md) |

## General Review Rules (fallback)

**Security:** SQL injection, SSRF, command injection, hardcoded secrets, auth gaps, insecure direct object references

**Performance:** N+1 queries, missing DB indexes, memory leaks, blocking async ops

**Code quality:** DRY violations, SRP violations, deep nesting, magic numbers, poor naming, missing error handling, incomplete types

**Testing:** Missing coverage for new code, tests not testing behavior, flaky patterns, missing edge cases

## Required Output Format

### Template A (findings exist)

```markdown
# Code Review Summary

Found <X> critical issues need to be fixed:

## 🔴 Critical (Must Fix)

### 1. <brief description>

FilePath: <path> line <line>
<relevant code snippet>

#### Explanation
<detailed explanation>

#### Suggested Fix
1. <fix description>
2. <code example> (optional)

---

Found <Y> suggestions for improvement:

## 🟡 Suggestions (Should Consider)

### 1. <brief description>

FilePath: <path> line <line>

#### Explanation
<explanation>

#### Suggested Fix
1. <fix>

---

Found <Z> optional nits:

## 🟢 Nits (Optional)

### 1. <brief description>

FilePath: <path> line <line>

#### Suggested Fix
- <minor suggestion>

---

## ✅ What's Good

- <positive feedback>
```

- Omit empty sections
- If issues > 10: summarize as "Found 10+ ..." and list only first 10
- Keep blank lines between sections
- If any fix requires code changes, ask: "Would you like me to apply the suggested fix(es)?"

### Template B (no issues)

```markdown
## Code Review Summary

✅ No issues found.
```
