# Frontend Security Review — purchase-draft-po-core, track fe-legacy (T47, T48)

Scope: 1cec274f52..HEAD — apps/web/src/features/purchase/po/candidates, apps/web/src/app/(application)/purchase/candidates, apps/web/src/features/forecast/recommendation/components, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/routeTree.gen.ts
Skill: frontend-security-review
Entry points reviewed: 3 (no mutation is new)
- `/purchase/candidates` → `LegacyCandidatesPage` → `candidatesQueries.list` → `GET /purchase/po/candidates/<category>` (existing; candidate key of the category). The row actions (Setujui WO, Koreksi, Tambah ke PO) are the existing card and dialog, unchanged.
- Old URLs `/purchase/candidates/fragrance|general-local|general-import` → fixed redirect to `/purchase/candidates?category=…`.
- Unit panel tab "Total Pembelian" → `useRecommendationPurchaseTotals` → `GET /forecast/recommendation/unit/purchase-totals` (`requireAnyPerm(forecast:rm:submit, forecast:rm:approve)`, api.md:30; verify after the be-read merge, T52).

Findings:
1. `apps/web/src/components/layout/sidebar.config.ts` (item "Kandidat WO Lama", `perm: LEGACY_CANDIDATE_KEYS`) — FS01 (severity: low, info). The item shows for any of the six candidate keys, but the route guard also needs the read key of the category. A holder of a candidate key without the read key sees the item and then gets a 403 page. Nothing leaks: the guard (`requireLegacyCandidatesCategory`) and the API decide.
2. `apps/web/src/features/purchase/po/candidates/components/legacy-candidates-page.tsx` — FS06 (severity: low, info). A 403 of the category read shows the empty state "Tidak ada unit lama yang belum selesai" and not the access error. This is the specified behaviour (AC32, ui.md → Kandidat WO Lama). A real permission loss looks like an empty list, but the picker already lists only categories where the user holds a candidate key and the read key, and the API stays the boundary.
3. `apps/web/src/features/purchase/po/candidates/candidates.legacy-guard.ts`, the `purchase-totals` read, and the candidate list read — FS01 (verify after merge). The matching `requirePerm` keys are not in this worktree (be-read track). The keys in the UI match api.md: candidate key and read key for the candidate list, `forecast:rm:submit` or `forecast:rm:approve` for purchase totals.

Checked, no issue:
- Authorization (FS01): route guard `requireLegacyCandidatesCategory` (candidate key and read key, `isSuperAdmin` bypass from the store), sidebar `perm`, and the tab gate use `PERMISSIONS` keys only. A Forecast key adds no category to Kandidat WO Lama. The write controls stay under the existing `<Can>` and key checks of the old card. No new inline super-admin logic.
- Tokens and session (FS02): no Web Storage, no token in a URL or query key, no server-side store write (the guard returns when the user is not loaded yet, as `requirePurchaseOrderListCategory`).
- Transport (FS07, FS08): all calls go through the existing services and `apiFetch`. The tab uses the existing query factory and hook.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no print builder change. Values such as `row.status`, `sku`, `name`, `unit_name` render as React text.
- Redirects (FS04): the three old routes redirect to a fixed path with a fixed category. The guard redirect adds only the first allowed category to the validated search (`category`, `month`, `year`). No user-supplied target.
- Client trust (FF05, FS09–FS12): no new mutation, no `idempotency_key` change, no authority field in a request. Search params hold the category and the period only (FS11); no personal data in the URL.
- Env and dependencies (FS05): no `VITE_*` value, no package change.

Remediation: none needed. Findings 1 and 2 are rejected with evidence: both follow the approved ui.md rows (sidebar by candidate key; 403 shows the empty state) and neither gives access. Finding 3 is re-checked after the be-read merge.
Re-review: `bun run check:security -- --base 1cec274f52 --head HEAD` → `security-quality: PASS (23 changed files, 1 security scope(s))`
Status: PASS
