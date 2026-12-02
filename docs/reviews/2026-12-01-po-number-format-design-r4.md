# DESIGN review r4 — po-number-format

- Reviewed commit: `c0aea5d81` (delta `4d8f9fc39..c0aea5d81`)
- Stage: DESIGN, round 4 (delta round; previous: [r3](2026-12-01-po-number-format-design-r3.md))
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 (`worker-start`, detached review worktree `po-number-format-review`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code, `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_5274d9bc7c26`, dispatch `ctx_f8159c19c67a`, message `msg_6ff56ffdc5ff`
- `git status --short` in the feature worktree and in the review worktree: empty before and after the review
- Author note: the first draft of this round's spec was derived with `sed` from the round 3 template (against L282). It was not sent; the sent spec came from a new round 4 template with only the SHA and the diff path filled in

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Delta menetapkan urutan lock yang benar untuk kedua trigger registry, tetapi urutan migrasi belum mencatat seluruh perubahan itu. Pemulihan akses, klasifikasi resend, dan beberapa kriteria uji masih perlu diperbaiki.

Findings:
- id: R4-F1
  severity: medium
  rule: D13, D14
  path: docs/modules/purchase/po-number-format/data.md:142
  evidence: Urutan migrasi berakhir dengan pembuatan satu guard. Tabel Changes pada baris 45–46 juga mewajibkan penggantian fungsi equivalent_check dan pembuatan delete_guard. Jika urutan migrasi diikuti apa adanya, advisory lock lama tetap mendahului lock PO.
  fix: Cantumkan penggantian fungsi equivalent_check dan pemasangan kedua guard dalam urutan migrasi.

- id: R4-F2
  severity: medium
  rule: D13, T07
  path: docs/modules/purchase/po-number-format/data.md:128
  evidence: purchase-order-numbers.migration.test.ts:8 dan :110–116 menjalankan backfill lama pada skema yang sudah dimigrasi. CI menjalankan migrate deploy sebelum test:migration (.github/workflows/sop-gate.yml:331–336). DELETE di baris 114 karena itu terkena guard baru saat PO pemilik masih ada.
  fix: Tetapkan fixture yang menjalankan backfill lama pada tahap skema sebelum guard baru, atau sesuaikan penyiapan fixture di transaksi tes agar backfill dapat diuji tanpa DELETE yang ditolak.

- id: R4-F3
  severity: medium
  rule: D14, T07
  path: docs/modules/purchase/po-number-format/flow.md:74
  evidence: Langkah amend masih mengaitkan lock RM dengan PO bertanggal pindah yang memiliki WO. Syaratnya adalah pindah bulan dan source selain MANUAL (data.md:82 dan amend.service.ts:70–75). AB10 memindahkan 10 ke 12 November dan secara eksplisit melewati lock RM. Tabel approve juga melewatkan validasi tanggal yang terjadi setelah approval ditandai dan sebelum alokasi (approval.service.ts:69–76, :296–297).
  fix: Pakai kondisi lock yang sama di kedua dokumen dan tempatkan validasi tanggal approve sebelum alokasi.

- id: R4-F4
  severity: medium
  rule: FS12
  path: docs/modules/purchase/po-number-format/flow.md:159
  evidence: Daftar approve dan submit melewatkan PO_INCOMPLETE dan WORK_ORDER_ALLOCATION_OVERFLOW, yang hanya muncul setelah lookup replay (approval.service.ts:27–39, :133–150, :280–295 dan po.service.ts:1276–1279). Jika kiriman pertama hilang sebelum sampai dan WO kemudian menyusut, resend mengembalikan 409 yang membuktikan tidak ada replay. Hook tetap menandai hasil tidak pasti karena kode itu tidak tercantum. Perhitungan kedua command juga dapat mengembalikan PO_DISCOUNT_EXCEEDS_SUBTOTAL setelah replay (approval.service.ts:173–179, :232–239 dan purchase-order.shared.ts:444–448).
  fix: Tambahkan kode literal eksklusif tersebut untuk approve dan submit. Pertahankan alur kelengkapan PO saat resend mengembalikan PO_INCOMPLETE.

- id: R4-F5
  severity: medium
  rule: FS12, FQ08
  path: docs/modules/purchase/po-number-format/ui.md:81
  evidence: Baris Elements mensyaratkan read untuk Periksa Akses, padahal AC72 mewajibkan tombol sesudah 403. Guard klien juga melempar 403 (po-capability-guard.tsx:135–139), sehingga slot pada PurchaseOrderDetailPage dapat ikut terlepas ke route error boundary. Tabel flow.md:143–147 belum menetapkan tampilan saat loading meski ui.md:58 menjanjikannya di setiap cabang.
  fix: Pisahkan izin Buka Form dari Periksa Akses. Tetapkan fallback tanpa data yang tetap terpasang saat guard menolak, termasuk saat refetch loading. Uji pencabutan izin klien selama satu percobaan.

- id: R4-F6
  severity: low
  rule: DS-M07
  path: docs/modules/purchase/po-number-format/ui.md:166
  evidence: Alert selalu meminta pengguna memilih Kirim Ulang. Baris 167 menyembunyikan tindakan itu jika resend mendapat 401, 403, atau 404.
  fix: Saat resend diblokir, ganti instruksi Kirim Ulang dengan alasan blokir dan tampilkan tindakan yang tersedia.

- id: R4-F7
  severity: medium
  rule: S11, T08
  path: docs/modules/purchase/po-number-format/README.md:353
  evidence: AC57 hanya membandingkan registry dan sequence dengan keadaan setelah approve. AC58 menghapus pemeriksaan satu kenaikan sequence dan tidak memeriksa registry. Submit yang terbit dengan nomor 001 tetapi memajukan counter ke 002 bisa memenuhi AC58, lalu penerbitan berikutnya melewatkan 002. Rujukan AC58 (po.flag-off-publish.test.ts:238) memanggil service dan tidak menjalankan activity log controller (approval.controller.ts:16–21).
  fix: Untuk kedua command, periksa tepat satu registry row dan satu kenaikan counter saat terbit, lalu bandingkan keduanya setelah replay. Jalankan pemeriksaan audit melalui route. Rujuk kasus paralel dan per aktor di po.flag-off-publish.test.ts:261, :287, :336, dan :347.

- id: R4-F8
  severity: medium
  rule: BR5, BR6, T07
  path: docs/modules/purchase/po-number-format/README.md:366
  evidence: Approve kedua di AC70 mulai dari last_value 998. Skenario R3-F9 yang tersisa mulai dari last_value 997 sementara 998 dan 999 sudah dipegang manual. Keduanya harus dilewati, dan counter harus tetap 997 pada 409.
  fix: Tambahkan fixture terpisah dengan last_value 997 serta klaim manual 998 dan 999. Periksa 409 dan bahwa counter serta PO tetap sama.

- id: R4-F9
  severity: medium
  rule: A4
  path: docs/modules/purchase/po-number-format/ui.md:212
  evidence: AC71 menyebut pengguna mengurutkan daftar, dan Elements menempatkan tindakan itu pada kolom. PO list tidak meneruskan onSortingChange (po-list-table.tsx:159–171); DataTable mengandalkan callback tersebut (data.tsx:249, :260–269). Klik header tidak mengirim sort_by. URL langsung mendukung sort_by dan sort_order (po-list-tabs.ts:57–66).
  fix: Pertahankan lingkup tanpa perubahan UI. Tulis AC71 sebagai pembacaan daftar dari URL dengan sort_by=po_number&sort_order=asc, dan jelaskan bahwa kolom menampilkan urutan dari endpoint.

- id: R4-F10
  severity: low
  rule: D13, T07
  path: docs/modules/purchase/po-number-format/README.md:388
  evidence: AB13 mengharapkan insert kedua berhasil. Seusai amend, PO A sudah punya satu registry row aktif. Unique current_po_id dan CHECK retired_at (migrasi 20261125050202_purchase_order_numbers:16, :29–34) menolak baris kedua jika fixture membuatnya aktif atau tidak mengisi retired_at.
  fix: Nyatakan bahwa insert langsung pada AB12 dan AB13 memakai bentuk alias retired yang sah, dengan current_po_id null dan retired_at terisi.

- id: R4-F11
  severity: low
  rule: S11, S14
  path: docs/modules/purchase/po-number-format/api.md:12
  evidence: Baris approve dan submit menyatakan status PENDING_APPROVAL dan DRAFT sebagai syarat umum endpoint. flow.md:54–55 memeriksa replay lebih dahulu, sehingga AC57 dan AC58 mengembalikan 200 saat PO sudah ORDERED.
  fix: Batasi prasyarat status dan aturan pelaksanaan yang mengikuti replay pada percobaan baru.

Round 3 check:
R3-F1: fixed — kedua trigger mengunci PO pemilik sebelum advisory lock, dan AB12 serta AB13 memisahkan dua hasil.
R3-F2: not fixed — guard dan cascade sudah ditetapkan, tetapi migration test yang berjalan setelah deploy masih perlu penanganan.
R3-F3: not fixed — urutan tulis submit dan fixture WO sudah tepat. Flow amend masih berbeda dari kondisi lock di data.md.
R3-F4: not fixed — FORBIDDEN, revisi kebijakan, dan kode diskon amend sudah tepat. Daftar approve dan submit masih melewatkan kode eksklusif setelah replay.
R3-F5: not fixed — AC68, AC72, dan lima jalur FQ08 sudah dicatat. Izin Periksa Akses dan ketahanan slot terhadap guard klien masih bertentangan.
R3-F6: fixed — AC69 mencakup dua snapshot lama. API membedakan snapshot baru, detail, dan daftar.
R3-F7: not fixed — versi dan riwayat sudah benar. Verifikasi counter, registry, audit route, dan tautan bukti paralel serta scope masih kurang.
R3-F8: fixed — AC39 memverifikasi dua klaim legacy FOM:2026 bernilai 26 sebelum amend. Fallback memilih 28 dan menghasilkan FOM20092026-028.
R3-F9: not fixed — AB1 dan kasus 998 bebas sudah benar. Kasus dua klaim manual dengan counter tetap 997 belum diuji.
R3-F10: not fixed — pengantar matriks dan kedua status sudah tepat. Prasyarat status di API masih mencakup replay secara keliru.
R3-F11: fixed — GET daftar punya baris Elements. Aksi sorting yang baru didokumentasikan perlu koreksi pada R4-F9.
Coverage: Delta 4d8f9fc39..c0aea5d81 pada README.md, api.md, data.md, flow.md, dan ui.md, serta 11 disposisi R3. Saya memeriksa konsumen endpoint, sumber data layar, izin, Screen pada setiap AC yang berubah, S11, D12–D14, dan D09. Contoh yang berubah menghasilkan FOM20092026-028, POI20261203001, POL20261204001, dan POL20261205998. Urutan teks AC71 adalah FOM lalu POI lalu kedua POL, dan AB12–AB13 sama-sama memakai seri POL:20261201 bernilai 1. Pencarian nilai dirancang sebagai satu kueri per alokasi, dan detail memakai supplier yang sudah dimuat.
Limitations: Review terbatas pada delta dan sumber pendukung. Perilaku runtime SQL dan UI tidak diuji. Tes dan gate tidak dijalankan.
```

## Dispositions (author, `claude:claude-opus-5-5`)

Every claim was checked against the code. No fix changed an approved rule or the scope, so no user question.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| R4-F1 | medium | Accepted | Fix: `data.md` → Migration lists step 5 (replace `purchase_order_numbers_equivalent_check()`, owner lock first) and step 6 (create the series guard and the delete guard) |
| R4-F2 | medium | Accepted | Confirmed: CI runs `migrate deploy` before `test:migration` (`.github/workflows/sop-gate.yml:331-336`); the test deletes all registry rows while their POs exist (`purchase-order-numbers.migration.test.ts:110-116`). Fix: `data.md` → Reference check: the test disables the delete guard inside its rolled-back transaction before that `DELETE` |
| R4-F3 | medium | Accepted | Fix: `flow.md` step 5 uses the condition of `amend.service.ts:70-75` (another month, source not `MANUAL`); the approve table checks the PO date rule after marking the approval and before the allocation (`approval.service.ts:69-70`) |
| R4-F4 | medium | Accepted | Confirmed `PO_INCOMPLETE` and `WORK_ORDER_ALLOCATION_OVERFLOW` (`packages/shared/src/purchase/po/po.schema.ts:252`, `:259`; `approval.service.ts:36`; `po.service.ts:1279`). Fix: both codes and `PO_DISCOUNT_EXCEEDS_SUBTOTAL` end the uncertain state of approve and submit; `PO_INCOMPLETE` runs the existing completeness flow |
| R4-F5 | medium | Accepted | Confirmed the client guard throws a 403 (`po-capability-guard.tsx:135-139`). Fix: while the slot holds an attempt, the page reads the capability result without the throw and renders the denial branch; a loading branch is defined; "Periksa Akses" needs no key. AC73; FQ08 path 6 |
| R4-F6 | low | Accepted | Fix: a blocked resend replaces the "Pilih Kirim Ulang" text with the blocked reason, and "Tutup" is the only footer action |
| R4-F7 | medium | Accepted | Fix: AC57, AC58 check exactly one new registry row and one step of `last_value` at the issue, compare all values after the replay, run through `app.request` for the activity log, and name the parallel and per-actor tests (`po.flag-off-publish.test.ts:261`, `:287`, `:336`, `:347`) |
| R4-F8 | medium | Accepted | Fix: AC74 holds `998` and `999` by manual numbers with `last_value` `997`: 409, and `last_value` stays `997` |
| R4-F9 | medium | Accepted | Confirmed: the list passes no `onSortingChange` (`po-list-table.tsx:159-171`); the URL search carries `sort_by` and `sort_order` (`po-list-tabs.ts:57-66`). Fix: the list Elements row and AC71 read the order from the URL search; no UI change |
| R4-F10 | low | Accepted | Fix: AB12 and AB13 insert a valid retired alias row (`current_po_id` null, `retired_at` and `retired_by` set) |
| R4-F11 | low | Accepted | Fix: `api.md` limits the status preconditions of approve and submit to a new attempt; a replay returns the first response whatever the status |

Candidate lessons: none new. R4-F9 is the rule of L170 (read the neighbor code path before an
option cites its behavior). The spec slip of this round is the rule of L282; it was caught before the send.
