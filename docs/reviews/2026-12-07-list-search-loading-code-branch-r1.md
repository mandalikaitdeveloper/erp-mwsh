# CODE branch review r1 — list search loading

- Stage: CODE (whole branch), 9 slices of at most 12 files (`.agents/prompt-review.md` rule 8)
- Reviewed commit: `41254017c`; base `04325cb9e` (merge base of `origin/main`)
- Reviewer: Codex CLI via Orca, model `gpt-6-luna`, effort `high`; read-only detached worktree `/private/tmp/list-search-loading/review-wt`, `git status` clean before and after
- Slice A also covered the skill docs with the workflow-docs checks (D8 Q1, T21b)
- Result: all 9 slices `APPROVED`, 0 findings. The CODE branch gate is closed at `41254017c`.

## Slice A — Orca `ctx_c01805529040`

Files: `.agents/skills/frontend-api-client/SKILL.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/frontend-dev-flow/references/architecture.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-route/SKILL.md`, `.agents/skills/frontend-route/references/errors-and-pending.md`, `.agents/skills/frontend-route/templates/list-route.md`, `apps/web/src/components/table-load-error.tsx`, `apps/web/src/lib/loader-prefetch.ts`, `apps/web/src/test/components/table-load-error.test.tsx`, `apps/web/src/test/lib/loader-prefetch.test.ts`, `apps/web/src/test/lib/loader-probe.ts`

Reviewer reply (verbatim):

Verdict: APPROVED
Summary: [Certain] Slice A’s helper, error component, tests, and workflow guidance support non-blocking list loads, cached query errors, and retry. No findings.

Findings:
- None.

Coverage: .agents/skills/frontend-api-client/SKILL.md; .agents/skills/frontend-code-review/SKILL.md; .agents/skills/frontend-dev-flow/references/architecture.md; .agents/skills/frontend-dev-flow/references/rules.md; .agents/skills/frontend-route/SKILL.md; .agents/skills/frontend-route/references/errors-and-pending.md; .agents/skills/frontend-route/templates/list-route.md; apps/web/src/components/table-load-error.tsx; apps/web/src/lib/loader-prefetch.ts; apps/web/src/test/components/table-load-error.test.tsx; apps/web/src/test/lib/loader-prefetch.test.ts; apps/web/src/test/lib/loader-probe.ts; AGENTS.md; docs/plans/2026-12-07-list-search-loading.md (Discovery/BR/AC, Design, Tasks); c98ee282c precedent.
Limitations: No tests or gates run, as required. OWASP write, race, idempotency, and N+1 concerns are n/a because the slice is frontend-only routing and query prefetch; workflow-doc grep found consistent guidance.

## Slice B — Orca `ctx_fb429b43710e`

Files: `apps/web/src/app/(application)/forecast/discontinue.tsx`, `apps/web/src/app/(application)/forecast/index.tsx`, `apps/web/src/app/(application)/forecast/others.tsx`, `apps/web/src/app/(application)/forecast/recipe/index.tsx`, `apps/web/src/app/(application)/forecast/rm.tsx`, `apps/web/src/app/(application)/forecast/sales-analytics.tsx`, `apps/web/src/test/forecast/forecast-list-loaders.test.ts`, `apps/web/src/test/forecast/forecast-route-loader.test.ts`

Reviewer reply (verbatim):

Verdict: APPROVED
Summary: [Certain] Seluruh enam route Forecast dan dua tes loader cocok dengan BR1–BR7, D2/D5, serta checklist review; tidak ada finding.

Findings:
- None.

Coverage: apps/web/src/app/(application)/forecast/discontinue.tsx; apps/web/src/app/(application)/forecast/index.tsx; apps/web/src/app/(application)/forecast/others.tsx; apps/web/src/app/(application)/forecast/recipe/index.tsx; apps/web/src/app/(application)/forecast/rm.tsx; apps/web/src/app/(application)/forecast/sales-analytics.tsx; apps/web/src/test/forecast/forecast-list-loaders.test.ts; apps/web/src/test/forecast/forecast-route-loader.test.ts. Juga dibaca: AGENTS.md (diberikan), plan bagian Discovery/Design/Tasks, precedent c98ee282c, loader-prefetch.ts, table-load-error.tsx, rules.md, DESIGN.md DS-M04/DS-W03, testing-policy.md, serta security checklist/owasp.md.
Limitations: Tes/gate tidak dijalankan sesuai instruksi. OWASP yang tidak relevan: idempotency, race, N+1, supply chain, crypto, injection, logging, API3/API4/API6/API9/API10 n/a; ini hanya loader/read-path, tanpa mutasi, payload API, dependency, credential, query-per-row, atau inventory changes. A01/API1/API5 guard tetap ada; A02/A04/A07 unchanged; A05 no untrusted rendering; A06 no new flow; A08 read-only; A09 no new logging; A10 dropped promises catch rejection; API7 no user URL.

## Slice C — Orca `ctx_56b00d2fba76`

Files: `apps/web/src/app/(application)/inventory/fg/index.tsx`, `apps/web/src/app/(application)/inventory/fg/stock/index.tsx`, `apps/web/src/app/(application)/inventory/fg/stock/summary/index.tsx`, `apps/web/src/app/(application)/inventory/issuance/channels/index.tsx`, `apps/web/src/app/(application)/inventory/issuance/fg/rekap/index.tsx`, `apps/web/src/app/(application)/inventory/issuance/rm/index.tsx`, `apps/web/src/app/(application)/inventory/issuance/rm/rekap/index.tsx`, `apps/web/src/app/(application)/inventory/rm/index.tsx`, `apps/web/src/app/(application)/inventory/rm/stock/summary/index.tsx`, `apps/web/src/test/inventory/inventory-list-loaders.test.ts`, `apps/web/src/test/inventory/issuance/issuance-routes.test.tsx`

Reviewer reply (verbatim):

Verdict: APPROVED
Summary: [Certain] Reviewed all 11 slice files against the plan, precedent, and applicable frontend rules. No actionable findings were identified.

Findings:
- None.

Coverage: apps/web/src/app/(application)/inventory/fg/index.tsx; apps/web/src/app/(application)/inventory/fg/stock/index.tsx; apps/web/src/app/(application)/inventory/fg/stock/summary/index.tsx; apps/web/src/app/(application)/inventory/issuance/channels/index.tsx; apps/web/src/app/(application)/inventory/issuance/fg/rekap/index.tsx; apps/web/src/app/(application)/inventory/issuance/rm/index.tsx; apps/web/src/app/(application)/inventory/issuance/rm/rekap/index.tsx; apps/web/src/app/(application)/inventory/rm/index.tsx; apps/web/src/app/(application)/inventory/rm/stock/summary/index.tsx; apps/web/src/test/inventory/inventory-list-loaders.test.ts; apps/web/src/test/inventory/issuance/issuance-routes.test.tsx.
Limitations: Did not run tests or gates per instruction. Integrity classes idempotency, races, and N+1 are n/a because this slice changes read-only route prefetch behavior; OWASP backend rows are n/a because no backend files changed.

## Slice D — Orca `ctx_95e4a32501f4`

Files: `apps/web/src/app/(application)/outlet/$slug/index.tsx`, `apps/web/src/app/(application)/outlet/bardat/index.tsx`, `apps/web/src/app/(application)/outlet/index.tsx`, `apps/web/src/app/(application)/outlet/sales/index.tsx`, `apps/web/src/app/(application)/outlet/stock/index.tsx`, `apps/web/src/app/(application)/prodev/index.tsx`, `apps/web/src/features/outlet/components/index.tsx`, `apps/web/src/test/outlet/components/outlet-list-load-error.test.tsx`, `apps/web/src/test/outlet/outlet-list-loaders.test.ts`, `apps/web/src/test/prodev/logic/prodev-list-loader.test.ts`

Reviewer reply (verbatim):

Verdict: APPROVED
Summary: [Certain] Saya memeriksa seluruh file slice D terhadap plan, aturan frontend, dan keamanan; tidak ada temuan yang memenuhi ambang finding. [Certain] Loader outlet mempertahankan guard, redirect, gate user dan 404 awaited; query list dimulai tanpa menahan route dan UI outlet menempatkan error/retry di area tabel.

Findings:
- None.

Coverage: `apps/web/src/app/(application)/outlet/$slug/index.tsx`; `apps/web/src/app/(application)/outlet/bardat/index.tsx`; `apps/web/src/app/(application)/outlet/index.tsx`; `apps/web/src/app/(application)/outlet/sales/index.tsx`; `apps/web/src/app/(application)/outlet/stock/index.tsx`; `apps/web/src/app/(application)/prodev/index.tsx`; `apps/web/src/features/outlet/components/index.tsx`; `apps/web/src/test/outlet/components/outlet-list-load-error.test.tsx`; `apps/web/src/test/outlet/outlet-list-loaders.test.ts`; `apps/web/src/test/prodev/logic/prodev-list-loader.test.ts`; `apps/web/src/lib/loader-prefetch.ts`; `apps/web/src/components/table-load-error.tsx`; precedent `git show c98ee282c`; plan discovery, D1–D6, dan T12/T13. Integrity: idempotency n/a (read-only route); race conditions n/a (no writes); N+1 tidak ditemukan pada slice ini (loader memulai paling banyak satu request per list/grid). OWASP: A01/API1/API5/API7 tidak ditemukan; A02/API8 n/a (tidak ada konfigurasi); A03 n/a (tidak ada dependensi); A04 n/a (tidak ada kriptografi); A05 tidak ditemukan (tidak ada interpolasi/injeksi baru); A06/API6 tidak ditemukan; A07/API2 tidak berubah; A08 n/a (tidak ada mutasi data); A09 n/a (tidak ada logging); A10 tidak ditemukan (rejection ditangani helper dan pesan UI generik); API3 n/a (tidak mengubah payload/DTO); API4 tidak ditemukan (paging tetap menggunakan factory); API9 n/a (tidak mengubah inventaris API); API10 n/a (tidak ada integrasi pihak ketiga).
Limitations: Saya tidak menjalankan tes, gate, atau browser sesuai instruksi reviewer. Saya hanya meninjau file diff slice D; status worktree bersih saat mulai.

## Slice E — Orca `ctx_eec0e997062d`

Files: `apps/web/src/app/(application)/activity-log/index.tsx`, `apps/web/src/app/(application)/integration-client/index.tsx`, `apps/web/src/app/(application)/master/charge-category/index.tsx`, `apps/web/src/app/(application)/master/unit/index.tsx`, `apps/web/src/features/user/user-access.ts`, `apps/web/src/test/activity-log/activity-log-loader.test.ts`, `apps/web/src/test/integration-client/integration-client-loader.test.ts`, `apps/web/src/test/master-unit/unit-route-loader.test.ts`, `apps/web/src/test/master/charge-category/charge-category-route-loader.test.ts`, `apps/web/src/test/user/user.route-guard.test.ts`

Reviewer reply (verbatim):

Verdict: APPROVED
Summary: [Likely] Keempat route loader memulai query melalui startQuery tanpa menunggu daftar, dan guard tetap berada di beforeLoad; helper juga menelan rejection secara aman. Tes mengaitkan setiap loader dengan key query hook dan mencakup dua cabang akses user; tidak ditemukan temuan pada slice ini.

Findings:
- none

Coverage: AGENTS.md; docs/plans/2026-12-07-list-search-loading.md (Discovery BR1–BR7, AC1–AC9, Design D1–D6, Tasks); apps/web/src/app/(application)/activity-log/index.tsx; apps/web/src/app/(application)/integration-client/index.tsx; apps/web/src/app/(application)/master/charge-category/index.tsx; apps/web/src/app/(application)/master/unit/index.tsx; apps/web/src/features/user/user-access.ts; apps/web/src/test/activity-log/activity-log-loader.test.ts; apps/web/src/test/integration-client/integration-client-loader.test.ts; apps/web/src/test/master-unit/unit-route-loader.test.ts; apps/web/src/test/master/charge-category/charge-category-route-loader.test.ts; apps/web/src/test/user/user.route-guard.test.ts; git show c98ee282c; apps/web/src/lib/loader-prefetch.ts; apps/web/src/components/table-load-error.tsx.
Limitations: [Certain] Tidak menjalankan test/gate sesuai instruksi. Irisan ini adalah loader, helper, dan tes; pemeriksaan state UI error/layout bukan scope file irisan. Race, idempotency, dan N+1: n/a karena perubahan hanya prefetch read-only routing; baris OWASP backend tidak berlaku pada frontend-only slice.

## Slice F — Orca `ctx_7bf451176d98`

Files: `apps/web/src/app/(application)/purchase/po/approvals/index.tsx`, `apps/web/src/app/(application)/purchase/po/deleted-drafts/index.tsx`, `apps/web/src/app/(application)/purchase/po/index.tsx`, `apps/web/src/app/(application)/warehouse/index.tsx`, `apps/web/src/app/(application)/warehouse/stock-opname/index.tsx`, `apps/web/src/app/(application)/warehouse/transfer/index.tsx`, `apps/web/src/test/purchase/po/po-list-loaders.test.ts`, `apps/web/src/test/purchase/po/routes.test.ts`, `apps/web/src/test/purchase/tracking/tracking-loader-guard.test.ts`, `apps/web/src/test/warehouse/transfer/transfer.routes.test.ts`, `apps/web/src/test/warehouse/warehouse-list-loaders.test.ts`

Reviewer reply (verbatim):

Verdict: APPROVED
Summary: Tidak ditemukan finding pada enam route dan lima test yang diperiksa. Loader kini memulai query tanpa menunggu, mempertahankan guard, early return, mapping status, dan error component.

Findings:
- Tidak ada.

Coverage: apps/web/src/app/(application)/purchase/po/approvals/index.tsx; apps/web/src/app/(application)/purchase/po/deleted-drafts/index.tsx; apps/web/src/app/(application)/purchase/po/index.tsx; apps/web/src/app/(application)/warehouse/index.tsx; apps/web/src/app/(application)/warehouse/stock-opname/index.tsx; apps/web/src/app/(application)/warehouse/transfer/index.tsx; apps/web/src/test/purchase/po/po-list-loaders.test.ts; apps/web/src/test/purchase/po/routes.test.ts; apps/web/src/test/purchase/tracking/tracking-loader-guard.test.ts; apps/web/src/test/warehouse/transfer/transfer.routes.test.ts; apps/web/src/test/warehouse/warehouse-list-loaders.test.ts
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Security checks: permission guard tetap; tanpa perubahan token, redirect, mutation, URL PII, atau rendering konten tidak tepercaya. Idempotency dan race condition n/a karena perubahan hanya read-only loader routing; N+1 tidak terlihat karena tiap loader memulai satu query list, tanpa loop/per-row API call.

## Slice G — Orca `ctx_2c92640339ee`

Files: `apps/web/src/features/forecast/components/index.tsx`, `apps/web/src/features/forecast/others/components/index.tsx`, `apps/web/src/features/forecast/recipe/components/recipe-table.tsx`, `apps/web/src/features/forecast/rm/components/index.tsx`, `apps/web/src/features/inventory/issuance/channel/components/index.tsx`, `apps/web/src/features/inventory/issuance/fg/components/rekap.tsx`, `apps/web/src/features/inventory/issuance/rm/components/index.tsx`, `apps/web/src/features/inventory/issuance/rm/components/rekap.tsx`, `apps/web/src/test/forecast/components/forecast-list.test.tsx`, `apps/web/src/test/forecast/forecast-list-load-error.test.tsx`, `apps/web/src/test/inventory/issuance/issuance-load-error.test.tsx`

Reviewer reply (verbatim):

Verdict: APPROVED
Summary: [Certain] Saya meninjau kode dan test pada slice G terhadap BR/AC, D3, aturan frontend, dan checklist security. Komponen menampilkan error tabel generik dengan retry dan mempertahankan header/search; saya tidak menemukan temuan yang layak dilaporkan.

Findings:
- None

Coverage: apps/web/src/features/forecast/components/index.tsx; apps/web/src/features/forecast/others/components/index.tsx; apps/web/src/features/forecast/recipe/components/recipe-table.tsx; apps/web/src/features/forecast/rm/components/index.tsx; apps/web/src/features/inventory/issuance/channel/components/index.tsx; apps/web/src/features/inventory/issuance/fg/components/rekap.tsx; apps/web/src/features/inventory/issuance/rm/components/index.tsx; apps/web/src/features/inventory/issuance/rm/components/rekap.tsx; apps/web/src/test/forecast/components/forecast-list.test.tsx; apps/web/src/test/forecast/forecast-list-load-error.test.tsx; apps/web/src/test/inventory/issuance/issuance-load-error.test.tsx.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Integritas idempotency/race/N+1: n/a karena perubahan UI hanya membaca query; OWASP backend rows: n/a untuk slice frontend-only.

## Slice H — Orca `ctx_8e36f93f6130`

Files: `apps/web/src/features/activity-log/components/index.tsx`, `apps/web/src/features/integration-client/components/index.tsx`, `apps/web/src/features/integration-client/use.integration-client.ts`, `apps/web/src/features/master/charge-category/components/index.tsx`, `apps/web/src/features/master/unit/components/index.tsx`, `apps/web/src/test/activity-log/activity-log-load-error.test.tsx`, `apps/web/src/test/integration-client/integration-client-list-load-error.test.tsx`, `apps/web/src/test/integration-client/use.integration-client.test.tsx`, `apps/web/src/test/master-unit/components/unit-list-load-error.test.tsx`, `apps/web/src/test/master/charge-category/charge-category-list-load-error.test.tsx`

Reviewer reply (verbatim):

Verdict: APPROVED
Summary: [Certain] Meninjau slice H dan tidak menemukan masalah pada komponen error tabel, retry, atau perubahan hook. Loader, guard, query key, dan keterkaitan tes rute berada di luar file slice; security/OWASP berlaku n/a untuk rendering daftar read-only.

Findings:
- none

Coverage: apps/web/src/features/activity-log/components/index.tsx; apps/web/src/features/integration-client/components/index.tsx; apps/web/src/features/integration-client/use.integration-client.ts; apps/web/src/features/master/charge-category/components/index.tsx; apps/web/src/features/master/unit/components/index.tsx; apps/web/src/test/activity-log/activity-log-load-error.test.tsx; apps/web/src/test/integration-client/integration-client-list-load-error.test.tsx; apps/web/src/test/integration-client/use.integration-client.test.tsx; apps/web/src/test/master-unit/components/unit-list-load-error.test.tsx; apps/web/src/test/master/charge-category/charge-category-list-load-error.test.tsx; apps/web/src/lib/loader-prefetch.ts; apps/web/src/components/table-load-error.tsx; .agents/skills/frontend-dev-flow/references/rules.md; docs/DESIGN.md; docs/conventions/testing-policy.md; .agents/skills/frontend-code-review/SKILL.md; .agents/skills/frontend-security-review/SKILL.md; .agents/skills/backend-dev-flow/references/rules/owasp.md; docs/plans/2026-12-07-list-search-loading.md; AGENTS.md; precedent git show c98ee282c
Limitations: Tidak menjalankan test/gate sesuai instruksi. OWASP baris peraturan, idempotency, race, dan N+1 tidak relevan pada perubahan tampilan read-only; route-level behavior bukan bagian file yang ditugaskan.

## Slice I — Orca `ctx_3215d9d9f747`

Files: `apps/web/src/features/me/act-as/components/act-as-target-table.tsx`, `apps/web/src/features/purchase/po/components/approval-route.tsx`, `apps/web/src/features/purchase/po/components/po-approval-table.tsx`, `apps/web/src/features/user/components/index.tsx`, `apps/web/src/features/user/use.user.ts`, `apps/web/src/test/purchase/po/po-approval-load-error.test.tsx`, `apps/web/src/test/user/use.user.test.tsx`, `apps/web/src/test/user/user-act-as-views.test.tsx`, `apps/web/src/test/user/user-list-load-error.test.tsx`

Reviewer reply (verbatim):

Verdict: APPROVED
Summary: [Likely] Slice memenuhi aturan loading dan retry yang berlaku. Tidak ditemukan regresi yang didukung bukti pada berkas yang diperiksa. Pembatasan: tes dan gate tidak dijalankan sesuai instruksi.

Findings:
- None.

Coverage: apps/web/src/features/me/act-as/components/act-as-target-table.tsx; apps/web/src/features/purchase/po/components/approval-route.tsx; apps/web/src/features/purchase/po/components/po-approval-table.tsx; apps/web/src/features/user/components/index.tsx; apps/web/src/features/user/use.user.ts; apps/web/src/test/purchase/po/po-approval-load-error.test.tsx; apps/web/src/test/user/use.user.test.tsx; apps/web/src/test/user/user-act-as-views.test.tsx; apps/web/src/test/user/user-list-load-error.test.tsx; apps/web/src/lib/loader-prefetch.ts; apps/web/src/components/table-load-error.tsx; c98ee282c precedent; docs/plans/2026-12-07-list-search-loading.md Discovery BR1–BR7, AC1–AC9, Design D1–D6, slice tasks; requested frontend rules, design rules, and review checklists.
Limitations: Tidak menjalankan tes, gate, atau browser karena instruksi review melarangnya. Audit idempotensi, race, dan N+1: n/a, slice ini hanya mengubah tampilan state query baca dan wiring retry; OWASP backend: n/a, tidak ada perubahan backend.

## Dispositions

No findings. Note: `apps/web/src/app/(application)/user/index.tsx` is not in the diff: it calls `prefetchUserManagement`, which now returns `void` (`apps/web/src/features/user/user-access.ts`, slice E).
