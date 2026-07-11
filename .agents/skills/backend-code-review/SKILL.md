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
2. Apply the matching **Checklist** rule below; fall back to General Rules if none matches
3. Output must follow the **Required Output Format** exactly

Always include actionable fixes. Use `File:Line` references when available.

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
