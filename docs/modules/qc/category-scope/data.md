# QC category scope keys — data

Status: implemented (branch `feature/item-s12d-followups`, plan d). Rules: [README](README.md) BR5.

No table and no column. Role keys live in `roles.permissions String[]` (`apps/api/prisma/schema.prisma:242-258`).

## Data migration (BR5)

One migration `<timestamp>_qc_category_scope_keys`, SQL only, after the last migration of `staging`. Pattern of
`20261021090000_rm_anchor_group_permission`, one statement per category:

```sql
UPDATE "roles"
SET "permissions" = array_append("permissions", 'qc:category:fragrance:read')
WHERE 'purchase:po:fragrance:read' = ANY("permissions")
  AND EXISTS (SELECT 1 FROM unnest("permissions") AS p(key) WHERE p.key LIKE 'qc:%')
  AND NOT ('qc:category:fragrance:read' = ANY("permissions"));
-- the same for import and local
```

- It adds keys only; it removes no key (README Clarifications).
- A second run changes nothing (the `NOT ... = ANY` guard; AC9).
- System roles have no keys and pass every check; the statement does not touch them.
- The seed (`apps/api/prisma/seed.ts:143-176`) grants no QC role today; no seed change.

## Delete strategy (D11)

Not applicable: no record. An administrator removes a key in the role editor.
