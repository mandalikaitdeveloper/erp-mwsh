# DESIGN review r1 — rm-supplier-currency

- Reviewed commit: 2f85c8ca2a4b52ffec9eae99da48cf9313f95c8b
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only
- Author: claude-opus-5-5 (orchestrator)

Verdict: REVISE  
Summary: [Certain] Desain belum menjamin kompatibilitas insert dari API lama selama migrasi. Desain juga belum menetapkan perilaku indikator draft pada dialog supplier compare ketika mata uang link berbeda dari mata uang supplier.

Findings:
- id: F1
  severity: medium
  rule: D01, D14
  path: docs/modules/inventory/rm-supplier-currency/data.md:45
  evidence: Urutan migrasi menetapkan `NOT NULL` sebelum membuat trigger `BEFORE INSERT`. Jika ada insert API lama setelah backfill tetapi sebelum trigger aktif, insert dapat gagal atau membuat backfill gagal. Desain tidak menetapkan transaksi migrasi atau lock yang menutup celah tersebut.
  fix: Buat trigger sebelum backfill dan `NOT NULL`, lalu jalankan migrasi dalam transaksi atau lock tabel selama backfill dan perubahan constraint. Tambahkan skenario uji untuk insert API lama selama migrasi.
- id: F2
  severity: medium
  rule: D09
  path: apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts:26
  evidence: `findMergeDrafts` hanya memilih draft dengan `po.currency = s.currency`. Dialog compare memakainya di baris 75–87. Skenario: supplier ber-default IDR memiliki link USD dan draft USD; compare tidak menemukan draft USD, sehingga `merge_draft` tidak cocok dengan aturan BR8. AC10 menguji aksi kandidat, tetapi tidak menguji indikator compare.
  fix: Tentukan bahwa compare mencari draft berdasarkan mata uang link, lalu tambahkan kriteria penerimaan yang mencakup draft USD saat default supplier IDR.

Coverage: README, data, flow, api, dan ui; user decisions; Codebase findings dan SOP decisions; model Prisma Supplier, SupplierMaterial, PurchaseOrder; `rm-write.shared.ts`, `supplier-resolve.shared.ts`, import upsert RM, `po.service.ts`, `amend.service.ts`, `candidates.service.ts`, `suppliers.service.ts`, schema RM, `rm-supplier-table.tsx`; pencarian writer dan pembaca `supplier_materials`/`suppliers.currency`; aturan backend, frontend, dan seluruh baris OWASP.

### Coverage (owasp.md)
- Idempotency: n/a — perubahan ini mengelola harga master, bukan POST stok, uang, atau dokumen.
- Race conditions: found — desain mengusulkan lock link, tetapi urutan migrasi belum menutup celah insert API lama (F1).
- N+1: not found — pembacaan relasi yang ditinjau memakai include atau query batch; tidak ada pola per baris yang diusulkan.
- A01 Access control / API1 / API5 / API7: n/a — desain tidak menambah route, scope objek, atau URL outbound.
- A02 Misconfiguration / API8: n/a — desain tidak mengubah konfigurasi transport atau body limit.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan kredensial atau token.
- A05 Injection: not found — SQL writer yang ditinjau memakai tagged template.
- A06 Insecure design / API6: found — perilaku draft compare belum ditetapkan untuk mata uang link berbeda (F2).
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: found — urutan migrasi dapat menolak insert versi API lama (F1); posted PO tidak diubah.
- A09 Logging and alerting: n/a — desain tidak mengubah logging atau alerting.
- A10 Exceptional conditions: n/a — desain tidak mengubah penanganan error.
- API3 Object properties: not found — kontrak yang diusulkan memakai enum mata uang bersama dan field opsional.
- API4 Resource consumption: n/a — desain tidak menambah endpoint atau beban permintaan.
- API9 Inventory: n/a — tidak ada route publik atau integrasi baru.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga baru.

Limitations: Review hanya mencakup desain dan kode yang disebut atau ditemukan melalui pencarian baca-saja. Saya tidak membaca seluruh file aturan yang dirujuk, tidak menjalankan tes atau gate, dan tidak memeriksa perilaku implementasi yang belum dibuat.
## Dispositions

- F1: accepted. The trigger is created before the backfill and before `NOT NULL` (data.md Migration notes, README D01, AC13). No table lock is needed: an insert before the trigger is filled by the backfill, an insert after it by the trigger.
- F2: accepted. Confirmed at `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts:75-87`. BR8 now covers the compare `merge_draft`; AC10a added; flow.md names the three callers of `findMergeDrafts`. Business rule touched: BR8 (extended, not changed in meaning).
