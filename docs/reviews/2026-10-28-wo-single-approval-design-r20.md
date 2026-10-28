# Design review r20 — wo-single-approval

Reviewed commit: 7065d362 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE

Summary: [Certain] Dua temuan medium masih terbuka: aturan flag yang dihilangkan saling bertentangan, dan AC20 belum menetapkan cakupan auth untuk GET list/detail. Risiko `publish` tetap diberikan ke pemegang `order`; ini sesuai keputusan pengguna dan tercatat sebagai risiko.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:89-96
  evidence: Baris 89–92 menetapkan flag yang dihilangkan tetap memakai nilai tersimpan pada replace, financials, dan amend. Baris 94–96 menyatakan tanpa batasan endpoint bahwa klien yang tidak mengirim flag menyimpan `false`.
  fix: Batasi perilaku `false` pada draft create. Tegaskan replace, financials, dan amend mempertahankan nilai tersimpan.

- id: F2
  severity: medium
  rule: T02
  path: docs/modules/purchase/wo-single-approval/README.md:116; docs/modules/purchase/wo-single-approval/api.md:16-17
  evidence: `GET /po` dan `GET /po/:slug` mengubah response, tetapi tidak tercantum dalam daftar path AC20 yang mensyaratkan tes 401/403. AC20 hanya meminta parse schema dan field baru untuk GET tersebut, tanpa menetapkan tes auth.
  fix: Masukkan kedua GET ke daftar AC20. Wajibkan tes 401, 403 tanpa permission kategori, serta sukses dengan kedua field baru.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; approval hierarchy README; legacy business-flow §§2, 4, 5, 6; review r1–r19 dan disposisi; backend/frontend catalogs, SOP decisions, Codebase findings pada semua path yang diminta. Cek idempotency, lock order, races, N+1, S05/S14, kontrak API, acceptance criteria, serta OWASP A01–A10 dan API1–API10 yang relevan.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Implementasi dan topologi deploy tidak ditinjau; temuan terikat pada commit `7065d362`.

## Dispositions

- F1 accepted: the H06 paragraph limits `false` to draft create and points to "Omitted flags".
- F2 accepted (T02): `GET /po` and `GET /po/:slug` are in the AC20 path list (401, 403, success with both fields).
