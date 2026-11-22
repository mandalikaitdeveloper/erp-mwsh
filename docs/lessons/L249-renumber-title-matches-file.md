# L249 — Check each lesson title id after a renumber

Date: 2026-11-22 · Area: docs · Source: review · Status: active
Keywords: lessons, renumber, merge, title, id, collision

## Symptom

The branch review r3 found C4 F1 (medium). After the second renumber, `L242-psql-prisma-schema-param.md` had the
title `# L247` and `L243-access-from-rbac-registry.md` had `# L248`.

## Cause

The renumber script first set each title to its new id. A second regex pass over the bodies then mapped the ids
237–243 again. The new ids 242 and 243 were inside that range. `lessons.ts check` does not compare a title with its file name.

## Rule

After a lesson renumber, check that each title id equals the id in its file name.

## Guard

`lessons-learned` → Merge two branches, step 3: check each title id against its file name. A `lessons.ts check` rule is not built yet.

## Evidence

Review file `docs/reviews/2026-11-22-stock-opname-code-branch-r3.md` (C4 F1). Branch `feature/stock-opname-gudang`.
