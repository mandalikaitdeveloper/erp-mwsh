# CODE review r1 slice B — po-payment-term

- Reviewer: codex gpt-6-luna high (read-only)
- Reviewed commit: fb8637d25
- Prompt: /tmp/po-payment-term/review/code-r1-B.prompt

Verdict: REVISE  
Summary: **[Certain]** Tes AC1–AC15 umumnya mencakup hasil yang dijanjikan, termasuk held-lock race dan status 401/403/422/409. AC14 belum menguji perilaku migrasi yang tertulis di kriterianya.

Findings:
- id: F1
  severity: medium
  rule: T03, T04
  path: [payment.term-choice.reallocate.test.ts:111](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-po-payment-term/apps/api/src/test/purchase/po/payment/payment.term-choice.reallocate.test.ts:111)
  evidence: Tes berlabel AC14 memanggil reallocation dengan pembayaran sintetis tanpa `remainder_choice`, lalu memeriksa hasil replay. AC14 mensyaratkan release berjalan pada PO yang sudah memiliki pembayaran, lalu detail memuat jumlah, jumlah dibayar, dan status termin yang tetap. Tes ini tidak menjalankan migrasi atau memverifikasi data sebelum dan sesudah migrasi.
  fix: Tambahkan tes migrasi yang memuat pembayaran dan termin sebelum migrasi, jalankan migrasi, lalu pastikan nilai AC14 tetap sama saat detail dibaca.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, kebijakan tes, katalog aturan backend dan OWASP, seluruh dokumen modul target, dokumen tetangga, serta plan. Membaca perubahan tes backend/shared dan memeriksa cakupan AC, request validation, replay, cancel, batas termin, caller test, serta tes race. Integritas: idempotency ditemukan dan diuji; race ditemukan dengan held-lock test; N+1 n/a karena irisan ini mengubah tes dan alokasi shared, tanpa pola query per baris. OWASP:  
- Idempotency: not found: tes replay, conflict, dan coverage terkait terlihat.
- Race conditions: not found: tes held-lock mencakup record dan cancel.
- N+1: n/a: tidak ada perubahan endpoint list atau pemanggilan per baris dalam irisan.
- A01 Access control / API1 / API5 / API7: not found: tes route memeriksa scope term lintas PO; tidak ada URL keluar.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi atau permukaan route.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: tidak ada perubahan kriptografi atau penyimpanan kredensial.
- A05 Injection: n/a: tidak ada perubahan query SQL atau output yang dirender.
- A06 Insecure design / API6: found: F1, perilaku kompatibilitas migrasi AC14 tidak diuji.
- A07 Authentication / API2: not found: jalur 401 diperiksa pada tes route yang berubah.
- A08 Data integrity: found: F1, tes tidak membuktikan nilai lama tetap utuh setelah migrasi.
- A09 Logging and alerting: n/a: tidak ada perubahan logging.
- A10 Exceptional conditions: not found: tes mencakup error 422 dan 409 pada request pembayaran.
- API3 Object properties: not found: schema test memeriksa field kontrak dan enum.
- API4 Resource consumption: not found: tes batas maksimal 20 termin ada.
- API9 Inventory: n/a: tidak ada perubahan inventaris endpoint.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan `team:whoami` gagal karena `origin/staging` tidak terjangkau; sesi tetap read-only.