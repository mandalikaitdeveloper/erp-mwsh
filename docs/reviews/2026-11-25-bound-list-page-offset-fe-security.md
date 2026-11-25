# Frontend security evidence — bound list page offset (fe track)

Skill: frontend-security-review
Scope: apps/web/src/components/ui/table/data-table-pagination.tsx, apps/web/src/components/ui/table/data.tsx, apps/web/src/features/purchase/po (po-list.schema.ts, po.queries.ts), apps/web/src/features/outlet/safety-stock/safety-stock-preferences.ts, apps/web/src/features/inventory/issuance/channel/channel.queries.ts, apps/web/src/features/warehouse/stock-opname/stock-opname.queries.ts (tasks T11, T12, T13, commits f32cbf57e, 3ffe5625c, 34cc0c46c)
Findings: none. Checked: no new route, mutation, token, redirect, env value, upload, or print builder. No `dangerouslySetInnerHTML`; the info text is a static string plus `formatNumber(MAX_LIST_WINDOW)`. The window math comes from `@erp/shared/lib/boundary`; `apps/web` holds no copy (FT02). The only `localStorage` use (safety-stock preferences) is old, non-sensitive UI state and its schema keys did not change. The UI bound is UX only: the backend `withListWindow` check (be track, T7) is the authority, so a hand-made request with a high `page` still gets a 422 `VALIDATION_ERROR`. Verify after merge: the be track routes reject `page × take > 10,000`.
Remediation: not needed
Re-review: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (conventions, arch, typecheck, 440 test files, 3869 tests passed); `bun run check:parity` exit 0 (0 error, 0 warn). Branch-wide `check:security` scan is run by the orchestrator at O7.
Status: PASS
