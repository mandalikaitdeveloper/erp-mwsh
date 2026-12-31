# CODE review r1 (fe) — Purchase Payment month filter

Reviewed commit: `0b4f9dcfd` · Reviewer: Codex CLI 0.179.0, `gpt-6.1-sol`, effort high

Verdict: REVISE
Summary: [Certain] Ada satu temuan medium dan satu low terkait state picker dan draft. Pemisahan kueri bulan per tab sesuai BR25–BR29.

Findings:

- id: F1
  severity: medium
  rule: FD04
  path: apps/web/src/features/purchase/payment/components/payment-filters.tsx:238
  evidence: '[Certain] Buka November 2026, pilih November 2027, lalu gunakan Back. Trigger kembali menampilkan November 2026, tetapi panel tetap menampilkan tahun 2027. Memilih Des mengirim 2027-12. MonthPicker menyimpan viewYear hanya saat mount (month-picker.tsx:29), sedangkan key pemanggil hanya bergantung pada label. Tes baru tidak mencakup navigasi lintas tahun.'
  fix: Sinkronkan tahun tampilan dengan perubahan nilai dari URL. Tambahkan regresi Back/Forward lintas tahun untuk due_month dan paid_month.

- id: F2
  severity: low
  rule: "-"
  path: apps/web/src/features/purchase/payment/components/payment-filters.tsx:239
  evidence: '[Certain] Dengan due_month=2026-11 dan currency=USD, buka Filter, tekan Reset Semua, lalu pilih ulang Nov 2026. Panel tetap terbuka dan draft tetap tersimpan. Handler hanya memanggil onChange; penutupan bergantung pada perubahan applied (baris 194–199). Nilainya tidak berubah dalam skenario ini. Perilaku tersebut bertentangan dengan ui.md dan N4: setiap pilihan bulan membuang draft serta menutup panel.'
  fix: Buang draft secara eksplisit dalam handler pilihan bulan. Tambahkan tes pemilihan ulang bulan aktif dengan draft yang sudah berubah.

Coverage: Memeriksa seluruh diff dan ketujuh berkas berikut:

- payment-search.ts
- components/payment-filters.tsx
- components/payment-page.tsx
- payment-search.test.ts
- payment-filters.test.tsx
- payment-page.test.tsx
- components/ui/form/month-picker.tsx

Juga memeriksa README BR25–BR29/AC37–AC45, ui.md, seluruh plan, bukti keamanan FE, katalog aturan, DESIGN.md, testing-policy, dan checklist terkait. Memeriksa kontrak bulan, query factory, hooks, dan komponen forecast sebagai dependensi.

### Coverage (owasp.md)

- Idempotency: n/a: perubahan tidak menambah mutation, double submit, atau alur lost-answer.
- Race conditions: not found: filter masuk dalam query key; jawaban bulan lama memiliki cache terpisah.
- N+1: not found: pembentuk kueri dan hooks tidak menambah panggilan per baris; service tidak berubah.
- A01 Access control / API1 / API5 / API7: n/a: tidak ada perubahan otorisasi, redirect, atau URL tujuan server. Backend disetujui terpisah. Tenant isolation n/a, S09.
- A02 Misconfiguration / API8: n/a: konfigurasi dan header tidak berubah.
- A03 Supply chain: n/a: dependensi tidak berubah.
- A04 Cryptography: n/a: token, secret, dan implementasi kriptografi tidak berubah.
- A05 Injection: not found: bulan divalidasi melalui schema bersama dan label dirender sebagai teks React.
- A06 Insecure design / API6: not found: bulan hanya membatasi pembacaan; nominal tetap berasal dari server.
- A07 Authentication / API2: n/a: alur autentikasi tidak berubah.
- A08 Data integrity: n/a: perubahan hanya membaca data.
- A09 Logging and alerting: n/a: tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: not found: parser membuang bulan malformed dan tahun di luar 2000–2100 tanpa melempar error.
- API3 Object properties: not found: field tambahan hanya filter; tidak mengirim owner, permission, atau nominal sebagai otoritas.
- API4 Resource consumption: not found: pagination, ukuran halaman, dan mekanisme infinite query tetap.
- API9 Inventory: n/a: tidak ada endpoint baru.
- API10 Third-party APIs: n/a: tidak ada integrasi eksternal baru.

Limitations: Review statis terhadap target 0b4f9dcfd dan diff yang diberikan. Tidak menjalankan git, tes, gate, atau browser. Hasil 38 tes logic, 85 tes UI, typecheck, conventions, dan arch berasal dari bukti author. Layout 390 px dan aksesibilitas runtime belum diverifikasi secara visual.

## Disposition

- F1: accepted, fixed in `d1bf187a2`. A month that comes from outside mounts the picker again; two tests cover Back and Forward across years.
- F2: accepted, fixed in `d1bf187a2`. A month pick discards the draft itself; one test picks the active month again.
