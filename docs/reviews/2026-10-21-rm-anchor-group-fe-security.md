# Frontend security evidence — RM anchor group (T13–T15)

Skill: frontend-security-review (gate for apps/web change on track fe)
Scope: apps/web/src/features/forecast/settings (anchor group service, queries, hooks, form schema, section, form dialog, preview dialog), apps/web/src/features/forecast/rm (planning columns, recommendation columns, need override dialog, index, planning navigation), apps/web/src/components/layout/sidebar.config.ts, apps/web/src/features/rbac/permission/permission-scopes.ts
Findings: none
Remediation: not needed
Re-review: verified on feature/rm-paper-tester-fe post CODE review r1 fixes (C1–C4, C6–C14); test:logic src/test/forecast src/test/layout (49 files, 452 passed, exit 0), test:ui src/test/forecast (50 files, 438 passed, exit 0), check:conventions (0 error, 0 warn, exit 0), check:arch (4 files, 9 passed, exit 0) all green; full web typecheck is run by the orchestrator with large heap.

Checked:
- Authorization: Section actions (create, edit, delete) gated by `<Can perm={PERMISSIONS.forecastRm.anchorGroups}>`. Route `/forecast/settings` keeps existing `forecast:read` guard. Recommendation tab "Kertas Tester" in `sidebar.config.ts` gated by `PERMISSIONS.forecastRm.read`. Need override action keeps `PERMISSIONS.forecastRm.adjust`. Scope `forecast-rm-anchor-group` registered in `permission-scopes.ts`. Backend `requirePerm` aligns with plan and `api.md` (verify after BE merge).
- Tokens and session: No Web Storage (`localStorage`/`sessionStorage`), cookie, or token manipulation introduced in diff.
- Transport: All endpoints invoked strictly through `apiFetch` in `anchor-group.service.ts`. Error handling and refresh lifecycle preserved.
- Rendering: No `dangerouslySetInnerHTML`. All group names, barcodes, and numbers rendered via safe React nodes with `formatQuantity` / `formatNumber`. No dynamic external URL/href or print HTML generated.
- Input flow & integrity: Form values validated with Zod 4 schemas (`anchor-group-form.schema.ts`), converted via `toAnchorGroupRequest` without `z.coerce`, and server errors (409 conflict, 422 validation) cleanly mapped onto form fields via `handleApiFormError`. Destructive delete requires explicit confirmation via `ConfirmDialog`.
- Env and secrets: No `import.meta.env` or `VITE_*` keys introduced.
- Dependencies: No new dependencies added to `package.json`.

Status: PASS
