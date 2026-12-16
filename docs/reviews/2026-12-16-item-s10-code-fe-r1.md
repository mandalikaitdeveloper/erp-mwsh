# CODE review fe r1 — item slice S10 Outlet on items

- Reviewed commit: `3411b52a9` (track branch `feature/item-s10-outlet-fe`, diff `1a59b054c..3411b52a9`)
- Reviewer: Codex (Orca worker), model `gpt-6-luna`, effort `low`; run `run_9a3ebe88db4e`; detached review worktree `s10-review-fe`
- Slices (at most 10 files each): F1 Safety Stock; F2 detail code; F3 detail tests; F4 moved routes; F5 sidebar, scopes, loaders, invalidations; F6 and F7 link renames and the evidence; F8 and F9 renamed tests
- Result: APPROVED in all 9 slices. The fe track CODE loop is closed at `3411b52a9`.
- Note: the worker also edited `apps/web/src/test/qc/qc.render.tsx` (outside the T13 file list) to drop the removed `["outlet-stock"]` key; F5 reviewed and approved it.

## Raw replies

### F1 review complete

```text
Verdict: APPROVED | REVISE | BLOCKED
Summary: [Certain] The Safety Stock status labels and tones match the item contract, the preference key and default match BR8, and category lookup sends debounced text through the capped hook. I found no high or medium findings in slice F1.

Findings:
- None.

Coverage: [Certain] Reviewed the saved F1 diff, full scope panel and callers, item category hook/query/service, item labels, Safety Stock state and preference code, BR5–BR8 and AC7/AC9/AC11, relevant ui.md rows, frontend rule catalog, DESIGN.md, and CODE/security review checklists. No tests or gates were run, as instructed.
Limitations: [Certain] Did not inspect removed files or review slices outside F1, per the task scope.
```

### F2 CODE review approved

```text
Verdict: APPROVED
Summary: [Certain] Detail route and UI match BR11 and AC15. The  guard, conditional stock link, Trash hiding, and removed stock query are implemented as specified.

Findings:
- None.

Coverage: [Certain] Reviewed F2 diff, route loader, query/hook callers, detail component and header resolver, related permission and component tests, item stock route guard, ui.md, frontend rule catalog, security checklist, and DS-B01. The detail loader awaits one outlet query, uses no stock schema/query, and has no N+1 or mutation race path.
Limitations: [Certain] Did not run tests or gates as instructed; backend authorization and full security evidence are outside this F2 slice.
```

### F3 review approved

```text
Verdict: APPROVED
Summary: [Certain] F3 covers the AC15 detail behavior: both keys render the stock link and its exact destination, outlet:read alone hides it, Trash hides it, and the route guard rejects item-stock-only access. [Certain] The new tests assert rendered values and the route guard result, so these cases can fail on regressions.

Findings:
- None.

Coverage: Reviewed saved F3 diff, outlet detail component and header resolver, outlet detail route and query hook, AC15 module docs and plan. Checked all four requested AC15 UI cases and item-stock-only no-access guard; no N+1 or mutation behavior applies to this read-only slice.
Limitations: Did not run tests or gates as instructed; reviewed only slice F3, not other changed code.
```

### F4 review complete

```text
Verdict: APPROVED
Summary: [Certain] F4 moves the eight outlet item stock routes to , with the old FG route replaced and the old item-stock paths absent. Each retained route keeps its prior component, loader, and permission guard; I found no high or medium findings.

Findings:
- None.

Coverage: Reviewed F4 saved diff, all eight route files and generated route tree, route-path test, BR10/AC13 and relevant UI spec, frontend route/security rules, permissions, and internal route links.
Limitations: Did not run tests or gates, as instructed; the route test's assertions verify registered paths and absence of the old prefix but do not independently exercise rendering, guards, or loader behavior.
```

### F5 frontend review approved

```text
Verdict: APPROVED
Summary: [Certain] F5 matches BR10 and AC14: the sidebar has one Stok Outlet entry at /outlet/stock guarded by outlet:item-stock:read. The searched source contains no PERMISSIONS.outlet.stockRead or OUTLET_STOCK_QUERY_ROOT references, and the removed invalidation targeted the deleted legacy FG outlet-stock cache.

Findings:
- None.

Coverage: Checked the F5 saved diff, sidebar configuration and permission tests, permission scope behavior, relocated outlet stock routes and their guards, outlet detail loader changes, FG/RM cache invalidation call sites and current outlet item-stock query root, list-search test, QC render fixture, BR10/AC14 documentation, and source-wide searches for removed permission/query-root identifiers. Confirmed tests assert the single entry, path and permission, and absence of the duplicate label. No new mutation or row-loop HTTP behavior appears in this slice.
Limitations: Did not run tests or gates as instructed. Reviewed only slice F5; other review slices and API-side permission checks were outside this assignment.
```

### F6 review approved

```text
Verdict: APPROVED
Summary: [Certain] Semua link outlet item stock pada komponen slice F6 diarahkan ke rute /outlet/stock yang sesuai. Parameter path dan search tetap sama pada setiap perubahan.

Findings:
- None.

Coverage: Saya membaca seluruh diff F6, memeriksa pencarian /outlet/item-stock pada komponen fitur outlet, serta mencocokkan path, parameter, dan rute dengan apps/web/src/routeTree.gen.ts dan file route aktif.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi review, sehingga kompilasi aktual tidak diverifikasi langsung.
```

### F7 CODE review approved

```text
Verdict: APPROVED
Summary: [Certain] The F7 link renames consistently target the moved sales import routes, and the security evidence meets the requested format. No high or medium findings remain.

Findings:
- None.

Coverage: Checked all changed F7 paths in outlet-sales and card, their route context, the relevant module UI requirements, and  for , one column-one , and one line starting . Confirmed the reviewed paths contain no stale  link.
Limitations: Did not run tests or gates, as instructed; this review covers only slice F7.
```

### F8 review approved

```text
Verdict: APPROVED
Summary: [Certain] Perubahan test F8 mempertahankan pemeriksaan perilaku dan mengganti URL ke /outlet/stock. Guard test mencakup keenam route baru dengan izin yang sesuai.

Findings:
- None.

Coverage: Saya membaca diff F8, seluruh outlet-route-guards.test.ts, assertion layar dan navigasi yang berubah, keenam route baru beserta beforeLoad, dan konteks BR10/AC13. Guard menguji user belum termuat, tanpa izin, hanya izin layar lain, izin tepat, dan super admin.
Limitations: Saya tidak menjalankan test atau gate sesuai instruksi review. Saya hanya menilai slice F8 dan tidak meninjau test atau file yang tidak berubah.
```

### F9 CODE review approved

```text
Verdict: APPROVED
Summary: [Certain] Diff F9 consistently updates test route imports and expected links from  to . No high or medium findings are open.

Findings:
- None.

Coverage: Reviewed the saved F9 diff, the complete changed tests, the moved route declarations, the relevant warehouse stock callers and tests, plan tasks T11–T14, module BR10 and AC13, and frontend route, security, and design rules.
Limitations: Did not run tests or gates, as instructed; this slice changes test paths and assertions only.
```

