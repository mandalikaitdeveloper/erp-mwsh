# Security evidence — stock-import-wide-format

Skill: backend-security-review, frontend-security-review
Scope: apps/api/src/modules/application/inventory/rm/stock/import, apps/api/src/modules/application/inventory/fg/stock/import, apps/web/src/features/inventory/rm/stock/import, apps/web/src/features/inventory/fg/stock/import
Tier: Bug tier, Fast security check (`docs/ai-development-flow.md` §2.1), branch `bugfix/stock-import-wide-format`, diff `main...HEAD`.

Entry points reviewed: 4
- `POST /api/app/inventory/rm/stock/import/preview` → `rm/stock/import/import.service.ts` `preview` → `warehouseColumnCells`.
  The CSV is now `BARCODE` plus one column per `RAW_MATERIAL` warehouse slug. Each cell becomes one GOOD row.
- `POST /api/app/inventory/fg/stock/import/preview` → `fg/stock/import/import.service.ts` `preview` → `locationColumnCells`.
  The CSV is now `CODE` plus one column per `FINISH_GOODS` warehouse slug or outlet code. Each cell becomes one GOOD row.
- `rm/stock/import/components/steps/upload.tsx`, `fg/stock/import/components/steps/upload.tsx` → hint text only.

Findings: none

Checked, no issue:
- Authorization (S01): routes, `requirePerm` keys, and controllers are unchanged (`inventory:rm-stock:write`, `inventory:fg-stock:write`).
- Input validation: every header is matched against the active location set from the database. An unknown, ambiguous,
  or duplicate header fails the preview with 400 before any row is built. Cell values still pass
  `RMStockImportRowSchema` / `FGStockImportRowSchema` (non-negative, RM 2 decimals, FG integer).
- Integrity: `CONDITION` is set to `GOOD` on the server. The client can no longer pick HOLD or REJECT through the import,
  so the change narrows client authority. `QC_INCOMING` cells are still invalid. Duplicate item/location pairs are still invalid.
  The worker still parses every cached row again (SEC-BE-07) and the bulk writer is unchanged.
- Resource limits: `MAX_ROWS` 5000 still applies to data rows. Columns are unique known locations, so cells are at most
  5000 × the location count. `ParseCSV` keeps the 100 KB record limit, which bounds a header echoed in an error message.
- Error leakage: the RM 400 message lists active RM warehouse slugs. The caller already holds the stock write permission
  and sees these slugs in the warehouse filter. No stack, SQL, or internal id is returned.
- Raw SQL, N+1: no query changed. The preview still runs one warehouse read (plus one outlet read for FG) and one item read.
- Frontend (FS03): the hint is static text. No API call, token, redirect, env, or permission change.

Coverage (owasp.md):
- Broken access control: no change. Injection: none (headers are matched against a set, never used in SQL).
- XSS: none (static text; error text rendered as text). Idempotency and race: unchanged (Redis execute lock, worker row locks).
- N+1: none. Sensitive data: none. Vulnerable components: no dependency change.

Remediation: not needed

Re-review: `bun run check:security` → `security-quality: PASS (15 changed files, 2 security scope(s))` on c0573ae8.

Status: PASS
