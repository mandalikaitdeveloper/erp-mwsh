# Frontend security evidence — recipe discontinue (fe track)

Skill: frontend-security-review (self-review of track fe, plan `docs/plans/2026-11-23-recipe-discontinue.md`, task T13)
Scope: apps/web/src/features/forecast/recipe (recipe-search.ts, recipe.service.ts, use.recipe.ts, components/recipe-filter-dialog.tsx, components/recipe-table.tsx, components/table/columns.tsx, components/table/fg-status-badge.tsx); route `apps/web/src/app/(application)/forecast/recipe/index.tsx` read only. Diff `0cb8f0ee9..HEAD`.
Findings: none.
Remediation: not needed.
Re-review: not needed, because no finding was raised and no fix was applied. Greps on the diff for `dangerouslySetInnerHTML`, `localStorage`, `sessionStorage`, `window.location`, `import.meta.env`, `fetch(`, and `navigate(` found no added line. `frontend-verify` greps 6a–6i: no hit on 168 added lines. The orchestrator runs `bun run check:security` at its O7 step.
Re-review: CODE review fe r1 F1 fix (BR6): `exportCsv`, `exportRows`, and the `params` callback of `useActionRecipeExport` now forward the enum-validated `fg_status` through `apiFetch` / `apiFetchBlob` only; no new finding.
Re-review: check:security on the integrated branch at 3568e2b9b: security-quality: PASS (42 changed files, 2 security scope(s)).
Re-review: check:security after integrating main at 8475d7e7f: security-quality: PASS (46 changed files, 2 security scope(s)).
Status: PASS

Checked:
- Authorization (FS01): no screen, route guard, `<Can>`, permission key, or sidebar entry changed. The route keeps `requirePermission(..., PERMISSIONS.forecastRecipe.read)`. The new filter and badge only read data. Route-side item, verify after the `be` merge: the list and report routes keep `requirePerm(forecast:recipe:read)` and validate `fg_status` with the shared schema (T7, T8).
- Tokens and session (FS02): no token, cookie, or Web Storage use added.
- Transport (FS07, FS08): the only call change adds `fg_status` to `searchParams` in `recipe.service.ts` (`toParams`). The call still goes through `apiFetch`. No new `fetch`.
- Env and bundle (FS05): no `VITE_*` value read or added.
- Rendering (FS03): the badge renders the constant label `FG_STATUS_LABEL.DISCONTINUE` as a React text node. It shows only for `fg_status === "DISCONTINUE"`. No HTML string, no `dangerouslySetInnerHTML`. Print builders are unchanged.
- Redirects (FS04): none added.
- Errors (FS06): no new error output.
- Client trust and integrity (FF05, FS09, FS10, FS11): `fg_status` is a filter, not an authority. The dialog narrows the value with `RecipeFgStatusSchema.safeParse`, and `recipeTableQuery` parses the whole query with the shared schema. The URL holds an enum value only, no personal data. No mutation is added, so `idempotency_key` does not apply. The report body spreads the query (`buildRecipeReportRequest`) and `RequestFGRecipeTableReportSchema.parse` rejects an unknown or `NEW_LAUNCHING` value.
- Uploads and downloads: not touched. `useActionRecipeExport` is unchanged.
- Dependencies: no package added.

Observation (not a finding): a manual URL with an invalid status, for example `recipes_fg_status=NEW_LAUNCHING`, fails `validateSearch` and shows the route error component. This matches the existing behavior for an invalid `recipes_size`. It exposes no data and needs no fix.

### Coverage (owasp.md)
- Idempotency: n/a — no mutation added.
- Race conditions: n/a — no write or business state changed.
- N+1: n/a — no call per row; the list call count is unchanged.
- A01 Access control / API1 / API5 / API7: n/a on the client — no guard or permission key changed; route-side check after the `be` merge (see Checked → Authorization).
- A02 Misconfiguration / API8: n/a — no env, header, or build config change.
- A03 Supply chain: n/a — no dependency or lockfile change.
- A04 Cryptography: n/a — no token, cookie, or secret change.
- A05 Injection: not found — the badge text is a constant React text node; the filter value is an enum validated by the shared schema.
- A06 Insecure design / API6: n/a — no business flow changed.
- A07 Authentication / API2: n/a — no auth code changed.
- A08 Data integrity: n/a — no mutation, callback, or queue.
