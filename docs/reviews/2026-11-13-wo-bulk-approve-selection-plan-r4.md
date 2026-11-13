# PLAN review r4 (addendum A1) — wo-bulk-approve-selection

Reviewed commit: f16ae6b4
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (fresh session, r1–r3 records attached)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Ada dua celah verifikasi kategori RM: transport `/planning/report` tidak diuji lewat service-nya, dan route tests tidak mencakup seluruh endpoint report. Plan juga masih menyebut semua tugas frontend, bertentangan dengan addendum backend dan contract.

Findings:
- id: F1
  severity: medium
  rule: FQ01, AC5
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:44
  evidence: T14 menyatakan verifikasi akan memeriksa parameter `apiFetch` untuk `/planning/report`, tetapi file uji yang dijalankan tidak mencakup `apps/web/src/test/forecast/rm/planning.service.test.ts`. Uji query di `rm.queries.test.ts` memalsukan `planningService.report`; uji service yang ada hanya memeriksa parameter umum dan belum mencakup `category_slugs`.
  fix: Tambahkan `planning.service.test.ts` ke Files dan perintah Verification T14. Tegaskan assertion bahwa `category_slugs` diteruskan ke `apiFetch` untuk `/planning/report`.

- id: F2
  severity: medium
  rule: T02, AC3
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:43
  evidence: T13 hanya menguji 400 untuk `POST /report/csv`, bukan `/report/print`. `rm-forecast.route.ts:56-57` mendaftarkan keduanya dengan schema yang sama. Matriks otorisasi di `rm-forecast.routes.test.ts:55-74` tidak mencantumkan kedua endpoint report, meski AC3 meminta pemeriksaan 401 dan 403 untuk report POST.
  fix: Tambahkan kasus invalid filter dan 401/403 untuk `/report/print` serta `/report/csv` pada T13 Verification.

- id: F3
  severity: low
  rule: feature-plan, Task rules
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:26
  evidence: Preamble menyatakan “All tasks are `fe`”, sedangkan T11–T13 ber-track `contract` dan `be`. Baris 16–17 juga menyatakan “Frontend only” dan tanpa perubahan kontrak, bertentangan dengan addendum A1 di baris 19–21.
  fix: Tandai pernyataan tersebut sebagai cakupan perubahan dasar WO, lalu jelaskan bahwa addendum menambahkan track contract, backend, dan frontend.

Coverage: AGENTS.md, CLAUDE.md, product-context.md, ai-development-flow.md termasuk §6.2–6.3 dan §7, feature-plan, backend/frontend rules, testing policy, print-report dan referensi frontend; README serta ui.md purchase; README dan api.md serta ui.md forecast RM; plan lengkap, diff addendum, dan review PLAN r1–r3. Saya memeriksa sumber terkait pada backend RM, shared schemas, route forecast, service/query/hook frontend RM, print host dan halaman host, PO print/detail/candidates, konfigurasi Vitest, serta keberadaan jalur tes yang disebut.

Limitations: Saya tidak menjalankan tes, gate, link checker, atau browser check sesuai instruksi. Saya memeriksa keberadaan jalur tes, tetapi tidak membuka setiap berkas tes yang sudah ada.
## Dispositions

- F1 accepted. T14 lists and runs `planning.service.test.ts` and asserts `category_slugs` in the `/forecast/rm/planning/report` search params.
- F2 accepted. T13 covers 400 on `POST /report/print` too, and adds 401 and 403 for both report POSTs to the auth matrix.
- F3 accepted. The brief and the task preamble scope "frontend only" to T0–T10 and name the addendum tracks.
