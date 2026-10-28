# Design review r23 — wo-single-approval

Reviewed commit: e74b6418 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Celah completeness gate saat rollout masih terbuka. Temuan r22 belum tertutup.

Findings:
- id: F1
  severity: medium
  rule: BR5, BR15
  path: docs/modules/purchase/wo-single-approval/data.md:31-36
  evidence: Deploy 1 menjalankan `migrate deploy` sebelum menghentikan API lama. Selama jeda itu, API lama masih dapat menerima submit atau approve tanpa completeness gate. Klaim bahwa setiap operasi melewati gate belum terjamin.
  fix: Hentikan atau drain semua API lama sebelum migrasi. Jalankan migrasi, lalu mulai API baru dengan flag `true`. Tambahkan release check yang memastikan tidak ada API lama aktif.
  
Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen modul; approval hierarchy; legacy business-flow §§2, 4, 5, 6; backend/frontend rule catalogs; review r1–r22 dan disposisi; klaim Codebase findings pada semua path yang diminta; kontrak, SOP decisions, status, acceptance criteria, idempotensi, lock order, race, dan N+1.

Limitations: Topologi deployment tidak tersedia untuk diverifikasi. Implementasi, tes, dan gate tidak diperiksa atau dijalankan sesuai instruksi.

## Dispositions

- F1 accepted: deploy 1 stops every old API instance and runs a release check before `migrate deploy`; BR15 matches. A grep for "mixed", "before the API stops", and "stop-start" finds only the new order.
