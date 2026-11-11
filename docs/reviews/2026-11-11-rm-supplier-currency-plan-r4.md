# PLAN review r4 — rm-supplier-currency

- Reviewed commit: 9d402ad3f3b29b2e1f796e1230fa4078742e1984
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only
- Author: claude-opus-5-5 (orchestrator)

Verdict: REVISE  
Summary: **[Certain]** Temuan PLAN r1–r3 sudah ditangani. Masih ada satu file yang perlu masuk cakupan T13: validasi form PO tetap menolak sinkronisasi harga saat mata uang PO berbeda.

Findings:
- id: F1
  severity: medium
  rule: L007, FA01
  path: docs/plans/2026-11-11-rm-supplier-currency.md:37
  evidence: T13 mencakup `po-editor.tsx`, `po-line-editor.tsx`, dan tes PO, tetapi tidak mencakup `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`. Skema itu masih menambahkan error ketika mata uang PO berbeda dari mata uang supplier dan `sync_master_price` aktif (baris 64–71). Akibatnya, perubahan komponen saja tetap membuat form menolak perilaku BR7.
  fix: Tambahkan `po.form.schema.ts` ke Files dan Ownership T13. Pastikan tes logika T13 memverifikasi skema menerima `sync_master_price` saat mata uang PO berbeda.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, bagian 6–7 `docs/ai-development-flow.md`, skill `feature-plan`, aturan backend dan OWASP, aturan frontend, testing policy, lima dokumen modul, rencana, serta disposisi PLAN r1–r3. Mencari referensi penulis/pembaca `SupplierMaterial` dan penggunaan `Supplier.currency` pada kode; mencocokkan jalur terkait yang dinamai rencana. Menilai BR1–BR11, AC1–AC13, AB1–AB5, urutan contract/backend/frontend, dependensi, ownership, kontrak API, idempotensi S11/T08, race D12–D14/T07, dan N+1 D09/T09. OWASP: Idempotency—tidak ditemukan celah baru; Race conditions—tercakup oleh T10; N+1—T2 serta pengujian pembaca T3/T8/T9; A01/API1/API5/API7—tidak ada perubahan scope atau URL; A02/API8—tidak ada perubahan konfigurasi; A03—tidak ada dependency; A04—tidak ada perubahan kriptografi; A05—SQL dan migrasi tercakup; A06/API6—abuse cases dipetakan; A07/API2—tidak ada perubahan autentikasi; A08—migrasi, pasangan harga-mata uang, dan race tercakup; A09—activity log dipertahankan, alerting tidak berubah; A10—validasi dan jalur error tercakup; API3—kontrak shared tercakup; API4—tidak ada endpoint atau batas resource baru; API9—Postman tercakup; API10—tidak ada integrasi pihak ketiga baru. CodeGraph tidak tersedia karena checkout ini tidak memiliki indeks.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan menilai rencana dan kode yang dirujuk; implementasi rencana belum ditinjau.
## Dispositions

- F1: accepted. Confirmed at `po.form.schema.ts:64-71`. Added to T13 Files (fe owns `components/form/`) with a Verification step. Author sweep of `apps/web/src/features` found one more stale caller, `po-currency-select.tsx:15-20` (notice says sync is disabled); added to T13. Plan note N7 lists the full sweep.
