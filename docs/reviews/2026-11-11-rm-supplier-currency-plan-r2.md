# PLAN review r2 — rm-supplier-currency

- Reviewed commit: a18b259facd3f496d311f8c156382be2fc3c7527
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only
- Author: claude-opus-5-5 (orchestrator)

Verdict: REVISE  
Summary: [Certain] Perbaikan F1 putaran pertama menutup temuan BR9: T13 kini menyebut pengujian default PO baru dari `Supplier.currency`. Dua celah masih terbuka: kepemilikan file tes migrasi tumpang tindih, dan verifikasi AB2 tidak menjalankan tes rute yang dipetakan.

Findings:
- id: F1
  severity: medium
  rule: §6.3 files with one writer; feature-plan Ownership rules
  path: docs/plans/2026-11-11-rm-supplier-currency.md:83-84
  evidence: Contract mencantumkan `apps/api/src/test/inventory/rm/supplier-currency.migration.test.ts`; BE mencantumkan seluruh `apps/api/src/test/inventory/rm/`, yang mencakup file yang sama.
  fix: Keluarkan file tes migrasi dari jalur yang boleh ditulis BE, atau pindahkan tes tersebut ke jalur milik contract yang tidak tumpang tindih.
- id: F2
  severity: medium
  rule: L007, T11
  path: docs/plans/2026-11-11-rm-supplier-currency.md:30-31, 76
  evidence: Peta aturan menyatakan AB2 diuji oleh tes otorisasi rute PO di T6 dan T7. Perintah verifikasi T6 hanya menjalankan tes service dan completeness; T7 menjalankan tes di direktori `amend/`, yang hanya memiliki `amend.service.test.ts`. `po.routes.test.ts` ada, tetapi tidak tercantum dalam verifikasi.
  fix: Sertakan tes rute PO yang memeriksa permission kategori dalam verifikasi AB2, atau petakan AB2 ke tes yang benar-benar dijalankan.

Coverage:  
Berkas dan cakupan yang diperiksa: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, bagian 6–7 `docs/ai-development-flow.md`, skill `feature-plan`, katalog aturan backend/frontend, testing policy, lima dokumen modul, rencana lengkap, temuan dan disposisi PLAN r1, keberadaan jalur yang dirujuk, serta pencarian penulis/pembaca `supplier_materials` dan `suppliers.currency`. BR1–BR11, AC1–AC13, AB1–AB5, urutan contract, dependency, ownership, idempotency, races, N+1, dan semua kategori OWASP tercakup dalam penilaian.

### Coverage (owasp.md)

- Idempotency: not found: T8 mempertahankan pengujian replay; perubahan tidak menambah endpoint idempoten.
- Race conditions: found: T10 meminta held-lock test untuk setiap baris tabel race di `flow.md`.
- N+1: found: T2 meminta pemeriksaan jumlah query `syncSuppliers`; T3, T8, dan T9 mencakup reader terkait.
- A01 Access control / API1 / API5 / API7: not found: tidak ada rute atau scope baru; tenant isolation n/a menurut S09; tidak ada URL eksternal baru.
- A02 Misconfiguration / API8: n/a: rencana tidak mengubah konfigurasi, CORS, atau route surface.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan autentikasi atau kriptografi.
- A05 Injection: found: rencana mencakup raw SQL upsert dan migrasi serta meminta tinjauan SQL.
- A06 Insecure design / API6: found: abuse case dipetakan ke tes; AB2 belum tercakup dalam perintah verifikasi.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi.
- A08 Data integrity: found: migrasi, pasangan harga-mata uang, dan race menjadi cakupan tugas.
- A09 Logging and alerting: found: BR7 mempertahankan activity log untuk PO sync; tidak ada perubahan alerting.
- A10 Exceptional conditions: found: tugas mencakup validasi kontrak, kegagalan sync tanpa link, dan rute terkait.
- API3 Object properties: found: contract lock menambah field currency bersama validasi shared dan DTO.
- API4 Resource consumption: n/a: tidak ada endpoint atau batas resource baru.
- API9 Inventory: found: T14 memperbarui Postman collection.
- API10 Third-party APIs: n/a: tidak ada integrasi pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. CodeGraph tidak tersedia karena repo tidak memiliki indeks; saya memakai pencarian kode dan pemeriksaan jalur secara read-only.
## Dispositions

- F1: accepted. The migration test moves to `apps/api/src/test/migration/supplier-material-currency.migration.test.ts`. Root cause was larger than the overlap: `test:migration` runs only `src/test/migration/` (`apps/api/package.json:28`), so the old path would never run under T1's command.
- F2: accepted. `po.routes.test.ts` holds the 403 cases for create, replace, and amend (`:64-75`); added to the T6 and T7 Verification and to the AB2 map row.
