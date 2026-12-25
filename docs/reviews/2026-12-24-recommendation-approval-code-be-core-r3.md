# CODE review r3 — Recommendation approval, track be-core

- Reviewed commit: a41d5c90dd (delta d0d59b802a..a41d5c90dd)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_49138f40fd48
- Verdict: REVISE (2 medium, 1 low; no high)
- Round: 3
- Review checkout: detached scratch checkout at a41d5c90dd; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Dua temuan medium masih terbuka. Tiga indikator PO masih menjumlahkan kuantitas lintas satuan, dan kueri Recommendation dapat menahan koneksi setelah aplikasi mengirim HTTP 504.

Findings:
- id: R3-F1
  severity: medium
  rule: BR15, BR24, D07
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.blockers.shared.ts:84
  evidence: `perPo` menjumlahkan `open_qty` untuk `DRAFT_PO_CREATED`, `DRAFT_PO_OPEN`, dan `PO_PENDING_APPROVAL`. Satu PO dengan 10 kg dan 3 PCS menghasilkan `open_qty: 13`. `api.md:156` memakai bentuk `blocking_pos[]` untuk semua indikator PO, dan `flow.md:398–403` menetapkan kuantitas tersebut per baris dalam satuan barisnya.
  fix: Pertahankan `open_qty` per baris untuk semua indikator PO. Deduplikasi slug saat menghitung `draft_po_count` atau menampilkan tautan PO.
- id: R3-F2
  severity: medium
  rule: S22, API4
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.service.ts:87
  evidence: `statement_timeout` dimulai ulang untuk setiap SQL. Jika satu kueri dimulai 45 detik setelah transaksi dibuka, PostgreSQL dapat menjalankannya hingga detik ke-95. Saat Prisma mencapai batas 50 detik, driver mengantrekan `ROLLBACK` di belakang kueri aktif. Koneksi masih terpakai setelah aplikasi mengirim 504 pada detik ke-60. [PostgreSQL](https://www.postgresql.org/docs/17/runtime-config-client.html#GUC-STATEMENT-TIMEOUT) · [Prisma 7.9.1](https://github.com/prisma/prisma/blob/7.9.1/packages/client-engine-runtime/src/transaction-manager/transaction-manager.ts#L409-L420) · [node-postgres 8.21.0](https://github.com/brianc/node-postgres/blob/pg%408.21.0/packages/pg/lib/client.js#L557-L569)
  fix: Batasi setiap statement dengan sisa waktu transaksi atau batalkan kueri aktif saat batas tercapai. Uji bahwa kueri yang mulai mendekati batas transaksi melepas koneksi sebelum 504.
- id: R3-F3
  severity: low
  rule: AC20d, T07
  path: apps/api/src/test/forecast/rm/rm-forecast.work-order-guards.test.ts:234
  evidence: Tes hanya memeriksa `ended_at < secondClock`. Jika penulis kedua menimpa timestamp dengan `NOW()` dari PostgreSQL yang masih sebelum jam palsu tahun 2031, tes tetap lulus.
  fix: Bandingkan `ended_at` akhir dengan timestamp persis yang ditulis penulis pertama.

Round 2 status:
- C1-R2-F1: fixed. `bulk.upsert.ts:165` memeriksa `lockedRows` terhadap rencana. Tes menyisipkan SKU beserta WO sebelum `FOR UPDATE` dan mengharapkan 409.
- C1-R2-F2: partly fixed. Tes menangkap penimpaan dengan `secondClock`. Nilai akhir masih perlu dibandingkan dengan timestamp penulis pertama.
- C1-R2-F3: fixed. `item-import-group-move.test.ts:266` membandingkan jumlah seluruh statement untuk batch 20 dan 100 baris.
- C2-R2-F1: partly fixed. `PO_OPEN_QTY` memakai kuantitas per baris dan `draft_po_count` menghitung slug unik. Tiga indikator lain masih menjumlahkan kuantitas lintas satuan.
- C2-R2-F2: fixed. `recommendation.service.ts:201` memakai hasil parse sebagai batas cursor. Tes key `" FFO"` memeriksa bahwa halaman melewati FFO.
- C2-R2-F3: fixed. Pemeriksaan AST mencakup `router.get(PATH, ...)`. Fixture membuktikan registrasi tersebut terdeteksi saat `requireReleased` absen.
- C3-R2-F1: fixed. Tes memasang alokasi PO terbuka, memeriksa penolakan Trash, lalu mengharapkan 409 `RECOMMENDATION_HAS_OPEN_PO` dari `revise`.
- C3-R2-F2: fixed. Tes memakai dua `unit_id` berbeda pada satu PO dan mengharapkan kuantitas `[3, 10]` per baris.

Coverage: Review statis seluruh delta yang diberikan untuk `a41d5c90dd`, delapan temuan ronde 2, dan timeout pada empat endpoint baca Recommendation. Filter Priority laporan tetap menjadi perbaikan ARC pada fase merge.

Limitations: Tes dan gate tidak dijalankan. Saat boot, saya menjalankan `bun run team:whoami`, yang memanggil Git secara internal dan gagal mengambil `origin/staging`. Identitas commit mengikuti delta yang diberikan.

## Dispositions (orchestrator, ARC)

- R3-F1 (medium): accepted. The worker asked the same question in its r2 report. Keep `open_qty` per PO line for every PO cause
  (`DRAFT_PO_CREATED`, `DRAFT_PO_OPEN`, `PO_PENDING_APPROVAL`, `PO_OPEN_QTY`), with the unit of the line. Count distinct POs for `draft_po_count` and the PO links.
- R3-F2 (medium): accepted, with the simplest bound. Set the statement timeout of the read to the app timeout minus the transaction timeout
  (60 s − 50 s = 10 s). A statement then starts at the latest at 50 s and ends at the latest at 60 s. Each statement reads one bounded batch,
  so 10 s is enough. Do not use `transaction_timeout`: CI runs PostgreSQL 16, which does not have it. Test that the statement timeout is 10 s.
- R3-F3 (low): accepted as its fix line says.
