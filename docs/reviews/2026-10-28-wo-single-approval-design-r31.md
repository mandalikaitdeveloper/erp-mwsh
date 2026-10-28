# Design review r31 — wo-single-approval

Reviewed commit: 0a1632f4 · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only (first run stalled 37 min with no output and was stopped; this is the retry)

Verdict: REVISE
Summary: [Certain] Empat perbaikan r30 sudah tercermin pada `0a1632f4`. Satu celah medium tersisa: rollout belum menghentikan worker lama yang dapat melewati serialisasi supplier BR18.

Findings:

- id: F1
  severity: medium
  rule: S05, D14, T07
  path: docs/modules/purchase/wo-single-approval/data.md:35
  evidence: Rollout hanya menghentikan API, lalu memulai API dan web baru. Worker import berjalan terpisah melalui `apps/api/src/worker.ts:13`. Worker tersebut memanggil `bulkUpsertSuppliers` dalam transaksi (`apps/api/src/modules/application/suppliers/import/queue/supplier-import.worker.ts:114`). Helper mengubah `source`, `is_fragrance`, dan `deleted_at` tanpa lock RM (`apps/api/src/modules/application/suppliers/import/bulk/bulk.upsert.ts:64`). Skenario: bulk mengunci RM dan membaca supplier LOCAL; worker lama mengubahnya menjadi IMPORT lalu commit; bulk menyetujui menggunakan permission LOCAL. Menghentikan API saja tidak menutup race ini, sekalipun seluruh writer versi baru mengikuti BR18.
  fix: Cantumkan writer import supplier dan fragrance dalam cakupan BR18. Drain dan hentikan worker lama sebelum membuka bulk versi baru. Mulai kembali worker dengan implementasi lock baru. Tambahkan held-lock race import perubahan kategori melawan bulk.

Coverage: Kelima dokumen target dibaca penuh; AGENTS.md, CLAUDE.md, product context, purchase approval hierarchy, dan legacy business-flow §§2/4/5/6 diperiksa. Seluruh finding/disposisi r1–r30 dibandingkan dengan desain sekarang. Penolakan r6 F3 dan keputusan pengguna tetap dipertahankan. Seluruh klaim Codebase findings diperiksa pada source yang dirujuk. Semua 13 endpoint dibandingkan dengan AC20 dan tabel error. BR, AC1–AC45, abuse cases, SOP decisions, flag, permission, status, omission, serta rollout diperiksa lintas folder.

- Idempotency: not found; scope actor, hash, unique constraint, replay tersimpan, dan siklus key diperiksa.
- Race conditions: found F1; urutan supplier/RM/gudang/FG/periode/WO dan trigger diperiksa.
- N+1: not found; bulk dan pembacaan reservasi diperiksa manual.
- A01 Access control / API1 / API5 / API7: found F1; permission, kategori, dan hierarchy diperiksa. Tenant isolation n/a.
- A02 Misconfiguration / API8: found F1 pada rollout worker.
- A03 Supply chain: n/a; dependency tidak berubah.
- A04 Cryptography: n/a; kriptografi tidak berubah.
- A05 Injection: not found pada rancangan SQL dan jalur escaping print.
- A06 Insecure design / API6: found F1. Self-publish tetap risiko yang diterima pengguna.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: found F1; transaksi, history, dan audit flag diperiksa.
- A09 Logging and alerting: not found; activity log dan pengecualian replay diperiksa. Alerting tidak berubah.
- A10 Exceptional conditions: not found tambahan; kode error dan prioritas guard diperiksa.
- API3 Object properties: not found; mapping, omission, dan kompatibilitas schema strict diperiksa.
- API4 Resource consumption: not found; batas 100 dan query batch diperiksa.
- API9 Inventory: found F1 pada inventaris writer/deployment; cakupan endpoint dan Postman diperiksa.
- API10 Third-party APIs: n/a; integrasi eksternal tidak berubah.

Limitations: Review DESIGN; implementasi usulan dan topologi deployment belum diverifikasi. Race dianalisis dari source, tanpa reproduksi runtime. CodeGraph MCP tidak tersedia; RTK.md tidak ditemukan di root. Tidak mengubah file atau menjalankan tes, gate, maupun browser. HEAD cocok; working tree bersih.


## Dispositions

- F1 accepted, wider than reported. A grep for every writer of supplier category, supplier deactivation, and the preferred link found seven writers in three modules, including both import workers and the RM preferred-link writers. A per-writer RM row lock would touch each with its own lock order. BR18 now uses one transaction-scoped advisory lock `SUPPLIER_CATEGORY`: writers take it exclusive as their first statement, bulk WO approval takes it shared as its first statement, so it forms no cycle with row locks. AC41 covers each writer kind. BR15 rollout drains and stops the old worker before migrate.
