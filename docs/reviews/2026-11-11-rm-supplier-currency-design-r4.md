# DESIGN review r4 — rm-supplier-currency

- Reviewed commit: 0cf6f5da45b25585e95d8f889f7074858f2ec445
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only
- Author: claude-opus-5-5 (orchestrator)

Verdict: REVISE  
Summary: [Certain] Perbaikan r1 dan r2 tertutup, dan D09 kini menetapkan batch untuk `syncSuppliers`. Dua celah desain masih terbuka: pembaca harga PO tetap memakai mata uang supplier, dan keputusan D14 belum menetapkan urutan lock lengkap lintas penulis.

Findings:
- id: F1
  severity: high
  rule: D09, D14
  path: docs/modules/inventory/rm-supplier-currency/README.md:81
  evidence: BR6 menyatakan harga master dipakai saat mata uang link sama dengan mata uang PO. Namun validasi draft tetap memakai `currencyMismatch` terhadap `Supplier.currency` (`apps/api/src/modules/application/purchase/po/po.service.ts:1514`, `:1888`), dan pengecekan kelengkapan PO juga membandingkan PO dengan supplier (`po.service.ts:1231`). Skenario: supplier default IDR punya link USD dan PO USD; desain mengharuskan harga master dipakai, tetapi aturan mismatch yang didokumentasikan menolaknya. BR7 juga menghapus guard mismatch dari alur sync, tanpa menyelaraskan guard pemakaian harga.
  fix: Tetapkan secara konsisten apakah kecocokan memakai `SupplierMaterial.currency` atau `Supplier.currency`. Perbarui BR6, Codebase findings, cakupan PO editor, dan kriteria penerimaan untuk draft USD dengan supplier default IDR dan link USD.

- id: F2
  severity: medium
  rule: D14
  path: docs/modules/inventory/rm-supplier-currency/README.md:143
  evidence: D14 menyebut semua writer mengunci baris link `ORDER BY id`, tetapi tidak menetapkan urutan lock sumber daya lengkap atau lock baris yang belum ada. Kode saat ini berbeda: RM form/builder mengunci RM lalu link (`rm-write.shared.ts:37-46`); PO mengunci supplier, RM, lalu link (`po.service.ts:1488-1496`); import mengunci supplier, lalu RM dan link (`bulk.upsert.ts:31-62`); amend mengunci PO lalu link (`amend/amend.service.ts:34-36`, `:136-139`). Lock link saja tidak mencegah deadlock ketika penulis menahan sumber daya sebelumnya dalam urutan berbeda.
  fix: Dokumentasikan satu urutan lock lintas writer, termasuk supplier, PO, RM, dan link; jelaskan perlakuan insert link baru dan tunjukkan tiap writer mengikuti protokol tersebut. Sesuaikan uji race untuk menguji interleaving antarpasangan writer.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`, PRD dan business flow Purchase; seluruh lima dokumen modul dan disposition review r1–r3; model Supplier, SupplierMaterial, PurchaseOrder; RM form/builder, import RM, PO draft/amend/candidates/supplier compare, RM forecast, recipe materials, RM list/export/sheet, shared RM/candidate schemas, serta komponen PO editor dan line editor. Pencarian writer/readers `supplier_materials` dan penggunaan `suppliers.currency` menemukan writer produksi RM form/builder, RM import, PO draft/amend; reader yang masih mengambil currency supplier tercantum di Codebase findings dan mencakup calon F1. Aturan backend/frontend dan seluruh baris OWASP diperiksa.

### Coverage (owasp.md)
- Idempotency: n/a — perubahan harga master tidak menambah POST stok, uang, atau dokumen.
- Race conditions: found — F2; keputusan lock belum menetapkan urutan lengkap lintas writer. F1 juga menciptakan ketidakselarasan aturan pembacaan harga.
- N+1: not found — D09 menetapkan batch pada `syncSuppliers`; pembacaan yang diperiksa memakai include atau batch.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada route atau scope baru, ataupun URL outbound.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a — tidak ada dependensi baru.
- A04 Cryptography: n/a — tidak ada perubahan kredensial atau token.
- A05 Injection: not found — SQL writer yang diperiksa memakai tagged template.
- A06 Insecure design / API6: found — F1 mempertentangkan kriteria pemakaian harga dengan guard mismatch PO; F2 belum mengunci protokol lintas writer.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: found — F1 membuat perilaku harga PO ambigu; F2 belum memastikan konsistensi transaksi dan lock lintas writer.
- A09 Logging and alerting: not found — keputusan pengguna mensyaratkan activity log untuk penulisan harga dari PO; tidak ada perubahan alerting.
- A10 Exceptional conditions: not found — desain mempertahankan kegagalan bila link supplier tidak tersedia.
- API3 Object properties: not found — skema mengusulkan enum mata uang bersama dan field request wajib.
- API4 Resource consumption: not found — D09 menangani query per baris pada `syncSuppliers`; tidak ada endpoint atau beban permintaan baru.
- API9 Inventory: n/a — tidak ada route atau integrasi baru.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga baru.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Implementasi desain pada commit ini belum tersedia untuk ditinjau; tinjauan kode hanya memverifikasi alur yang dirujuk dan ditemukan lewat pencarian baca-saja.
## Dispositions

- F1: accepted as a clarity fix. The cited lines are the code today (Codebase findings), and BR6 already set the per-line rule, but it did not name the three compares it replaces. BR6 now names `po.service.ts:1514`, `:1888`, `:1231` and the PO editor files; AC7a added (default IDR supplier, USD link, USD PO). The meaning of BR6 did not change, so no user question (L022).
- F2: accepted. Confirmed the order supplier → PO → RM → link in the code: `po.service.ts:1047-1058` (comment on the Supplier-first order of `lockPurchaseOrder`), `bulk.upsert.ts:26-57`, `rm-write.shared.ts:37-44`, `amend.service.ts:34`. D14 now states the order; flow.md has a Lock order table per writer and the rule for a new link (serialized by the RM row lock).
