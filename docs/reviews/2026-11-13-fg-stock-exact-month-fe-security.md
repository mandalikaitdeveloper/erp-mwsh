# Frontend security evidence — "Belum SO bulan ini" marker

Skill: frontend-security-review
Scope: apps/web (`src/features/inventory/stock-condition/stock-total-cell.tsx`, `src/features/inventory/{rm,fg}/stock/components/table/columns.tsx`, `src/features/forecast/rm/components/recommendation-columns.tsx`)
Findings: none
Remediation: none needed
Re-review: Checked at 0de59958. The marker renders `last_balance` and `stock_last_balance` from the `@erp/shared` DTOs as React text (no `dangerouslySetInnerHTML`, no HTML string, no print template). No permission layer, route guard, token, storage, redirect, env variable, upload, download, or new request changed. The values are display only; no client value becomes an authority. The columns are not in the CSV or print reports. `bun run check:security --base f813b050` after this file.
Status: PASS
