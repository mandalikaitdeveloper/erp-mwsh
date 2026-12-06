# Review CODE contract+be r1 (slice s, source) — item stock S7g

Reviewed SHA: `c8649e73a` · Reviewer: codex:gpt-6-luna effort medium, cli row `codex exec -s read-only` · Author: claude:claude-opus-5-5 (docs) or claude:sonnet workers (code)

Verdict: REVISE  
Summary: [Certain] Pembatalan tidak menulis change row yang mencatat perubahan sebelum dan sesudah, seperti diwajibkan S14. [Likely] Pembatalan juga dapat berhasil di database tanpa activity log jika pembacaan detail setelah commit gagal.  
Findings:
- id: F1
  severity: high
  rule: S14
  path: apps/api/src/modules/application/warehouse/item-stock/outlet-sales/outlet-sales.service.ts:448
  evidence: Transaksi hanya memperbarui status dan kolom pembatalan pada header, lalu menonaktifkan outlet rows. Tidak ada change row yang menyimpan nilai sebelum dan sesudah.
  fix: Tulis change row immutable berisi status sebelum dan sesudah, alasan, aktor, serta kunci idempotensi dalam transaksi pembatalan.
- id: F2
  severity: medium
  rule: S02
  path: apps/api/src/modules/application/warehouse/item-stock/outlet-sales/outlet-sales.service.ts:466
  evidence: Setelah transaksi commit, `cancel` memanggil `detail(slug)` sebelum mengembalikan hasil. Jika pembacaan itu gagal, controller tidak mencapai `logActivity`; retry kemudian dianggap replay dan juga tidak mencatat log.
  fix: Kembalikan DTO pembatalan dari hasil transaksi atau pastikan activity log tetap dicatat setelah commit, termasuk saat pembacaan detail gagal.

Coverage: Seluruh diff slice dibaca dalam bagian 300 baris; konteks diperiksa pada service, worker, ledger, route, schema, tes terkait, kontrak Prisma, dokumen S7g, plan, aturan backend, serta checklist review dan keamanan.  
Limitations: Tidak menjalankan git atau tes sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau; hasil pemeriksaan posisi tim dan status branch tidak dapat dipastikan.

Dispositions: F1 (S14) rejected (S7e header-field precedent `ItemStockOutletReturn`, status CHECK fixes the before state, movements of `cancel_posting_group_id`, user decision A39); F2 accepted (`9c6505329`).
