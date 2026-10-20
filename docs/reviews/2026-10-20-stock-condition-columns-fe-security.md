# Frontend security evidence — stock condition column group

Skill: frontend-security-review (Fast security check, flow §2.1)
Scope: apps/web/src/features/inventory/stock-condition, apps/web/src/features/inventory/fg/stock, apps/web/src/features/inventory/rm/stock, apps/web/src/features/outlet/stock, apps/web/src/components/ui/table/data-table-grid.tsx
Findings: none
Remediation: not needed
Re-review: bun run check:security after this file; bun run --cwd apps/web check, test:logic (1693 passed), test:ui (1090 passed) green on the working tree

Checked:
- Authorization: no route guard, `<Can>`, sidebar `perm:`, or permission key changed. The Adjust and Reject buttons keep their `<Can>` gates. Backend `requirePerm` unchanged.
- Tokens and storage: no Web Storage, cookie, or token code in the diff.
- Rendering: the new cells render numbers from the `@erp/shared` response DTOs through `String` or `toLocaleString`; no `dangerouslySetInnerHTML`, no HTML from user input, no URL or redirect built.
- Input flow: no query parameter, search field, or request body changed.
- Integrity: presentation only. The TERSEDIA column is removed; `available_qty` stays in the contract and the API. No mutation, idempotency key, or stock field changed.
- DataTable grid: column drag is now limited to the leaf header row. No data or state leaves the browser.
- Dependencies: none added.

Status: PASS
