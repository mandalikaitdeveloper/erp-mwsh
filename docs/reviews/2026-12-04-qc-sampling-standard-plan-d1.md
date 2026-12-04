# PLAN delta review d1 — QC sampling standard

- Reviewed commit: `c346d640e` (branch `feature/qc-aql-engine`)
- Stage: PLAN, delta round 1 after the plan approval (delta `6c72a9495..c346d640e`). The user
  asked for it on 2026-12-04, after the merge of the PR base and the ADR 0026 change
- Reviewer: Codex CLI through Orca (dispatch `ctx_60cbff3a1dc1`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, positions `ARC` and `SA`)
- Verdict: REVISE (4 findings: 1 high, 2 medium, 1 low)
- `git status --short` in the review worktree after the review: clean, HEAD `c346d640e`
- Dispositions: 4 accepted, 0 rejected. No fix changes a BR, AC, or AB row.
- Structure of the fix: no new task. Three new cases (T11.20, T13.11, T20.13), one more proof
  step in N11 and T16, and a new test slot on port 5432.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Saya meninjau delta PLAN di c346d640e dan perubahan staging yang bersinggungan dengan Standar Sampling. Port PostgreSQL yang dicatat memblokir verifikasi kontrak, dan rencana belum membuktikan batas 500 baris melalui jalur produksi. Perbaiki slot tes dan cakupan verifikasi sebelum mengunci kontrak.

Findings:
- id: F1
  severity: high
  rule: D01, D13, ADR 0011
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1368
  evidence: Delta menetapkan Postgres pada 127.0.0.1:55441 untuk slot contract dan be. T6 dan T9 memanggil seluruh suite test:migration. apps/api/src/test/migration/purchase-index-plans.test.ts:19 langsung menolak target yang gagal isMigrationTestDatabaseUrl. apps/api/src/test/test-environment.ts:88–93 dan :122–126 menerima target lokal pada 5432 atau target CI khusus pada 55439. Untuk suite paralel di T36, apps/api/scripts/test-parallel.ts:122–125 juga menolak 55441 sebelum koneksi. Probe pg_isready dan migrate deploy pada ledger membuktikan koneksi dan migrasi, tetapi keduanya melewati guard suite tersebut.
  fix: Tetapkan database _test terpisah pada localhost:5432 untuk T6, T9, dan suite paralel T36. Perbarui target dan scope perintah pada Environment per track. Pertahankan guard serta isolasi database dan Redis.
  disposition: Accepted. The two track test databases now sit on 127.0.0.1:5432 (`flamboyan_qcs_contract_test`, `flamboyan_qcs_be_test`); the copies on 55441 are dropped. `Execution Context` → Environment per track names the port, the guard lines, and the command scope of each slot. Proof: `purchase-index-plans.test.ts` ran with 15 pass on the new `contract` target. Lesson L465.

- id: F2
  severity: medium
  rule: ADR 0026 §3, D09, D10, S22, T09
  path: docs/plans/2026-12-04-qc-sampling-standard.md:303
  evidence: T11.4 membuktikan halaman default 25. T11.5 membandingkan 1 dan 26 baris. N11 dan T16 meminta EXPLAIN ANALYZE umum pada database pengembangan. ADR 0026:65–74 meminta EXPLAIN (ANALYZE, BUFFERS) untuk query halaman dan count pada take=500. Pengukuran memakai database tes dengan volume fixture dan setiap filter yang didukung. Kedua bukti yang direncanakan dapat lulus tanpa pernah mengukur halaman 500 baris atau count dengan filter status.
  fix: Tambahkan fixture 500 baris pada T11 dan gunakan fixture itu untuk review T16. Rekam kedua query pada take=500, dengan urutan tetap, tanpa filter serta dengan DRAFT dan PUBLISHED. Terapkan aturan indeks ADR 0026 hanya jika hasil pengukuran memerlukannya.
  disposition: Accepted. New case T11.20: one draft and 499 published versions, `take` 500 returns 500 rows. N11 and the T16 row add `EXPLAIN (ANALYZE, BUFFERS)` of the page query and the count query at `take` 500 on that fixture, on the track test database: no filter, `DRAFT`, `PUBLISHED`. An index migration follows only from a measured plan, as `ARC` work. Lesson L466.

- id: F3
  severity: medium
  rule: ADR 0026 §§1, 4, FD04, FQ07
  path: docs/plans/2026-12-04-qc-sampling-standard.md:896
  evidence: T6.8 menguji 500 pada schema. T13.4 menguji input yang ditolak. T19.2 hanya menyebut take 25 dan probe take 1. T20.4 hanya memindahkan halaman pada ukuran default. FE yang selalu meminta 25 atau endpoint yang mengembalikan maksimum 100 masih dapat lulus kasus tersebut. DataTablePagination sudah menawarkan 500 pada apps/web/src/components/ui/table/data-table-pagination.tsx:30. Tetangga Incoming menguji respons 200 dan data.take=500 melalui route di apps/api/src/test/qc/incoming/incoming.routes.test.ts:86–95.
  fix: Tambahkan kontrol positif GET dengan take=500 dan periksa take serta jumlah baris yang dikembalikan. Tambahkan varian T20.4 yang memilih 500 dan memeriksa take yang masuk ke URL serta permintaan. Sebutkan 25 sebagai default pada T19.2 dan ui.md.
  disposition: Accepted. New case T13.11: `GET` with `take=500` returns 200, `take` 500, and every row. New case T20.13: the size select offers 10 to 500, and a choice of 500 reaches the URL and the request. T19.2 names 25 as the default and passes a `take` of the URL. The `ui.md` Pager row gets the size select in the `SA` follow-up commit after this one (the user answered the boundary question). Lesson L466.

- id: F4
  severity: low
  rule: D10
  path: docs/modules/qc/sampling-standard/api.md:30
  evidence: Rujukan lama menunjuk boundary.ts:74, yaitu deklarasi MAX_LIST_WINDOW pada basis lama. Rujukan baru boundary.ts:90 tetap menunjuk konstanta itu. Simbol yang dinamai dalam teks, withListWindow, dideklarasikan pada packages/shared/src/lib/boundary.ts:117. Perkalian ada pada :102–105. Angka 10.000 benar.
  fix: Rujuk :117 untuk withListWindow. Gunakan :90 jika menyebut konstanta batas secara terpisah.
  disposition: Accepted. `api.md` → Request bounds cites `boundary.ts:117` for `withListWindow` and `:90` for `MAX_LIST_WINDOW`. No lesson: a one-step slip.

Coverage: Saya memeriksa diff 6c72a9495..c346d640e pada plan, lima dokumen modul, dan L462–L464. Saya mencocokkan rujukan kode, termasuk bentuk pendek, dengan schema Prisma, test reset, helper QC, schema Incoming, mapper, penyimpanan keputusan, dan urutan lock. Staging memisah incomingListSelect dari incomingInclude dan mengubah bind coverage menjadi satu array. Detail tetap memakai incomingInclude. Lock PO dan supplier → Incoming → replay → lot → warehouse serta bentuk hash lama tetap cocok dengan N5 dan flow.md. Test reset tetap menghapus QCDecision pada :45 dalam transaksi yang sama. Perubahan tambahan memindahkan penghapusan ItemStockMovement sebelum transfer. ADR 0025 dan StockDomain menyentuh jalur transfer item, sedangkan Incoming memanggil stock-ledger yang sama. Optimasi scope Issue dan Handover tidak mengganti scope Incoming.

Saya memeriksa AC27, SOP D10 dan S22, tabel URL, kontrak API, T6.8, T11.4–T11.5, T13.4, T19.2, T20.4, T38.1, dan pemetaan AC27/BR16. Contoh default 25 dan sisa Versi 1 cocok. Angka 100 hanya menjadi masukan uji untuk 101 × 100 > 10.000. Angka 20 sebagai ukuran halaman hanya tercatat dalam riwayat keputusan. Pemakaian withListWindow sesuai dengan ADR 0013. Saya memeriksa parseListSearch dan route QC yang menggunakannya di staging. ADR 0026 §4 menamai daftar lama pada §2 untuk migrasi parser itu. Saya memeriksa ownership T6/T7, follow-up SA pada AC27 dan UI, serta SOP teknis ARC sesuai feature-design. Delta tidak menggeser ownership file implementasi antar-track.

Saya memeriksa perubahan staging pada ADR 0025–0026, aturan repo, dan L391 serta L422–L429. L422 relevan pada karakterisasi. T15.14 sudah meminta hash literal dari fork SHA. Worktree eksekusi BE dan FE memakai branch bernama sesuai L423. L424–L429 tidak bertentangan dengan langkah yang direncanakan. Dua dispatch T6 berhenti sebelum edit. Ledger membedakan hasil smoke probe dari hasil tugas sebagaimana L391. Saya mencocokkan renumber L422–L453 menjadi L430–L461 pada plan dan review records. Saya tidak menemukan perpindahan rujukan ke pelajaran lain.

### Coverage (owasp.md)
- Idempotency: not found: saya memeriksa hash opsional, replay di bawah lock, hasil pertama, dan T15.12–T15.14.
- Race conditions: not found: saya memeriksa urutan lock, pembacaan replay, guard satu draft, dan kasus held lock.
- N+1: found: F2. Saya memeriksa proyeksi list Incoming dan bind coverage, serta bukti jumlah query dan rencana eksekusi list versi.
- A01 Access control / API1 / API5 / API7: not found: saya memeriksa izin read/manage dan scope kategori Incoming. SSRF n/a karena delta tanpa URL keluar. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: found: F1 pada konfigurasi verifikasi. Saya memeriksa setup, guard suite, dan batas body yang dirujuk. CORS dan header di luar delta.
- A03 Supply chain: n/a: delta tidak mengubah dependensi atau lockfile fitur.
- A04 Cryptography: not found: saya memeriksa hash QC dan catatan L464. Algoritme token dan penyimpanan cookie berada di luar delta.
- A05 Injection: not found: saya memeriksa bind array, sort tetap pada list versi, dan tipe query. CSV dan HTML cetak berada di luar scope.
- A06 Insecure design / API6: not found: saya memeriksa otoritas server atas rencana, izin publikasi, dan guard versi. Bukti biaya list ada di F2.
- A07 Authentication / API2: not found: saya memeriksa 401/403, scope, dan disposisi r7 yang terkait. Delta tidak mengubah alur login atau refresh.
- A08 Data integrity: not found: saya memeriksa snapshot keputusan dan reset transaksional, serta guard status. Callback dan outbox n/a.
- A09 Logging and alerting: not found: saya memeriksa batas log body, aktivitas mutasi, dan catatan L464. Tidak ada perubahan alerting.
- A10 Exceptional conditions: found: F1 dan F3. Saya memeriksa kegagalan guard sebelum suite, penolakan 422, dan kontrol positif di batas yang diterima.
- API3 Object properties: not found: saya memeriksa field opsional pada item keputusan, DTO list/detail, dan pemisahan input dari nilai yang dihitung server.
- API4 Resource consumption: found: F2 dan F3. Saya memeriksa batas take, window, bentuk query, dan bukti untuk ukuran maksimum.
- API9 Inventory: not found: saya memeriksa daftar endpoint, konsumen UI, dan tugas Postman.
- API10 Third-party APIs: n/a: delta tanpa panggilan API pihak ketiga.

Limitations: Review statis pada commit c346d640e. Saya memakai kebijakan dari a997d53ae dan tidak menjalankan team:whoami karena perintah itu melakukan fetch. Worktree tetap bersih. Tes, build, gate, dan browser tidak dijalankan sesuai dispatch. Bukti runtime dan field PENDING menunggu tahap eksekusi atau QA.
