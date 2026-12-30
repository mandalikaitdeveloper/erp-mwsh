# CODE review r1 — be-estimate track (Estimasi Pembelian read)

- Reviewed commit: 50401e216d (diff 4fd23bfb7f..50401e216d, apps/api)
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only, parallel slices
- Author: Claude Code (claude-sonnet-5-5 workers T8–T11, orchestrated by claude-opus-5-5)
- Slices: c1be-s1, c1be-s2
- Result: REVISE: c1be-s1-F1 medium (S22 row bound) accepted; design decision 2,000 rows, 422 `PURCHASE_ESTIMATE_TOO_LARGE` (api.md `b224902c08`, `5430efe842`); c1be-s2-F1 low (T02 field details) accepted; both fixed in c1be-fix1

## Slice c1be-s1

Verdict: REVISE  
Summary: **[Certain]** Endpoint ini dapat membaca dan mengembalikan semua WO dalam satu unit tanpa batas jumlah. Satu unit saja bukan batas ukuran yang terjamin, sehingga permintaan besar dapat melampaui anggaran waktu dan memori.

Findings:
- id: c1be-s1-F1
  severity: medium
  rule: S22
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.purchase-estimate.shared.ts:163
  evidence: `loadSourceRows` menerima seluruh `workOrderIds`, lalu mengambil semua baris tanpa batas; pemanggil meneruskannya langsung di `recommendation.service.ts:225`. Satu unit dengan banyak WO dapat membuat query, kalkulasi, dan respons membesar sampai timeout atau menghabiskan sumber daya. `api.md` bagian Limits menyebut “one unit only”, tetapi tidak menetapkan batas jumlah baris.
  fix: Tetapkan batas jumlah baris yang dapat diproses dan responskan kondisi batas secara jelas, atau gunakan pembacaan bertahap dengan batas ukuran yang eksplisit.

Coverage: Membaca diff lengkap pada rentang 1–200 dan 201–335. Membaca `AGENTS.md`, `CLAUDE.md`, `.agents/prompt-review.md`, katalog aturan backend serta checklist code review dan security review. Memeriksa `docs/product-context.md`; README BR1–BR9 dan SOP decisions; `api.md` bagian Response, Row set, Money rules, dan Limits; serta bagian relevan dari `ui.md`, `data.md`, dan `flow.md`. Membaca baris plan T8 penuh. Memeriksa kode layanan dan helper estimasi, skema respons shared, enum currency, skema Prisma terkait WO, alokasi, harga, dan kurs, serta berkas tes estimasi yang tersedia.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Tidak memeriksa bukti hasil tes atau security gate yang dilaporkan worker.

## Slice c1be-s2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Tes invalid query belum memastikan respons menunjuk field yang salah, sesuai detail ekspektasi AB2.

Findings:
- id: c1be-s2-F1
  severity: low
  rule: T02
  path: apps/api/src/test/forecast/recommendation/recommendation.purchase-estimate.routes.test.ts:91
  evidence: Kasus periode, unit, dan field tak dikenal hanya memeriksa status `400` dan kode `VALIDATION_ERROR` pada baris 91–115. Verifikasi T9 dan AB2 mengharapkan kesalahan pada field yang invalid; tes belum memastikan path field di respons.
  fix: Periksa detail validasi dan pastikan setiap input invalid menunjuk field yang sesuai.

Coverage: Diff lengkap dibaca dalam rentang 1–200, 201–400, 401–600, 601–800, dan 801–996. Dibaca penuh semua file yang berubah atau baru dalam diff: controller, route, re-export schema, tes route dan service, fixtures, guard test, dan migration test. Dibaca implementasi `recommendation.purchase-estimate.shared.ts`, `recommendation.service.ts`, migrasi M3, kontrak schema dan permission terkait. Dibaca penuh docs modul `README.md`, `ui.md`, `api.md`, `data.md`, `flow.md`; task plan T8, T9, T10, T11; AGENTS.md, CLAUDE.md, prompt-review, product context, aturan backend, testing, security, auth, serta checklist backend code review dan security review. Fokus AC4–AC10, AC12–AC13, AB1–AB2, BR3–BR10, urutan middleware, 401/403/400/503, activity log read, guard seluruh GET literal, dan tes M3 diperiksa. File frontend dan UI tidak berubah dalam slice; aturan frontend dan `docs/DESIGN.md` tidak berlaku pada perubahan ini.

### Coverage (owasp.md)
- Idempotency: n/a; slice hanya menambah endpoint GET dan tes migrasi permission.
- Race conditions: n/a; tidak ada transisi state atau write bisnis baru di slice.
- N+1: tidak ditemukan; query baca dibatch, dan tes membandingkan hitungan statement untuk 3 versus 60 baris.
- A01 Access control / API1 / API5 / API7: tidak ditemukan; route memakai permission khusus sebelum guard dan validasi. Tidak ada URL eksternal atau scope organisasi baru.
- A02 Misconfiguration / API8: tidak ditemukan pada route baru; body limit dan konfigurasi global tidak berubah.
- A03 Supply chain: n/a; tidak ada dependensi baru.
- A04 Cryptography: tidak ditemukan; tidak ada secret atau primitif kriptografi baru.
- A05 Injection: tidak ditemukan; SQL memakai tagged template dan input route divalidasi.
- A06 Insecure design / API6: tidak ditemukan; route hanya membaca harga server-side dan memiliki key khusus.
- A07 Authentication / API2: tidak ditemukan; tes route mencakup tanpa token dan izin yang tidak cukup.
- A08 Data integrity: tidak ditemukan; endpoint tidak mengubah data.
- A09 Logging and alerting: tidak ditemukan; GET tidak menulis activity log.
- A10 Exceptional conditions: tidak ditemukan; error 404 Projection tidak ditemukan diperiksa. Tes invalid query belum memeriksa path field; dicatat sebagai temuan low.
- API3 Object properties: tidak ditemukan; respons diperiksa dengan schema bersama dan tes melarang key harga pada forecast read lain.
- API4 Resource consumption: tidak ditemukan; query dibatasi pada satu unit/bulan, tanpa paging, dan pembacaan baris tidak bertambah per baris.
- API9 Inventory: tidak ditemukan; tidak ada route debug atau integrasi baru.
- API10 Third-party APIs: n/a; tidak ada konsumsi API pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Penilaian real-Postgres didasarkan pada kode tes serta penggunaan Prisma fixture, bukan hasil eksekusi.
