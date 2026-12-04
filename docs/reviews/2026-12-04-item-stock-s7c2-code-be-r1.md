# CODE review be r1 — item stock S7c2

Reviewed commit: 40f375ed6 (feature/item-stock-s7c2-be; diff 033a8bb17..40f375ed6 -- apps/api, 7132 lines, 45 files)
Reviewer: Codex CLI gpt-6-luna, effort high, `codex exec -s read-only`, 10 slices of at most 5 files in parallel (tests with their source), detached worktree item-stock-s7c2-review-be (`git status` clean before and after)
Author: Claude Code (claude:sonnet)
Verdict: REVISE (6 medium, 2 low). B6, B7, B8, B9 APPROVED.

## Dispositions (orchestrator, 2026-12-04)

| Finding | Sev | Disposition |
|---|---|---|
| B1-F1 concurrent same idempotency key with another payload answers P2002, not 409 | medium | rejected for S7c2 as pre-existing: the base `033a8bb17` test `apps/api/src/test/lib/item-stock-ledger.test.ts:700` already asserts P2002; S7c2 does not change that path. Listed for the user as a pre-existing item |
| B1-F2 Decimal to number in refusal details above the safe integer range | low | rejected for S7c2 as pre-existing: base `item-stock-ledger.ts:98` (`QTY_LIMIT`) and `:138-140` (`toNumber()`); listed as pre-existing |
| B2-F1 freeze test name says PLANNED, POSTED, CANCELLED but covers POSTED only | low | accepted |
| B3-F1 item Trash on the RM route with an FG id answers 409 ITEM_HAS_ACTIVE_OPNAME, not 404 | medium | accepted (new guard of T13) |
| B4-F1 outside_only and the percent sort load every line before the page | medium | rejected for S7c2 as pre-existing design: base `plan.service.ts:214` documents that these need the computed result; one opname holds the items of one Warehouse; listed as pre-existing |
| B5-F1 a corrections replay through the count save writes a second activity log | medium | accepted |
| B5-F2 the correction key check is not serialized across opnames | medium | accepted: serialize by idempotency key (transaction advisory lock on the key) and add a parallel cross-opname test |
| B10-F1 LEGACY freeze tests miss edit draft and approve receipt | medium | accepted for approve receipt; edit draft is n/a: PUT on a LEGACY transfer answers 409 `STOCK_TRANSFER_DOMAIN_INVALID` (S7c1 decision f) |

## Raw replies


### B1

Verdict: REVISE  
Summary: [Certain] Saya menemukan dua masalah: tabrakan kunci idempotensi dapat keluar sebagai error Prisma mentah, dan detail saldo dapat kehilangan presisi. Jalur freeze serta tes status dan replay yang tercakup sesuai dengan aturan yang diperiksa.

Findings:
- id: F1
  severity: medium
  rule: S11, E03
  path: apps/api/src/lib/item-stock-ledger.ts:651
  evidence: Saat insert gerakan gagal, kode hanya memetakan konflik `posting_group_id`; konflik unik lain dilempar ulang. Tes di `apps/api/src/test/lib/item-stock-ledger.test.ts:689-705` mengharapkan `P2002` ketika dua item memakai scope dan kunci idempotensi yang sama secara bersamaan, padahal S11 mensyaratkan payload berbeda menghasilkan 409 `IDEMPOTENCY_CONFLICT`.
  fix: Serialkan permintaan berdasarkan scope dan kunci sebelum pemeriksaan replay, atau ulangi transaksi setelah konflik unik untuk membaca pemenang; kembalikan hasil replay atau `IDEMPOTENCY_CONFLICT` sesuai hash.

- id: F2
  severity: low
  rule: D07
  path: apps/api/src/lib/item-stock-ledger.ts:150
  evidence: `QTY_LIMIT` di baris 110 mengizinkan saldo hingga `9999999999999999.99`, tetapi `before.qty.toNumber()` dan konversi serupa dapat melewati batas presisi aman JavaScript. Detail penolakan untuk saldo besar dapat berbeda dari nilai Decimal di database.
  fix: Pertahankan presisi detail saldo dengan representasi desimal yang tepat, atau batasi nilainya sebelum mengonversinya ke `number`; tambahkan kasus batas di atas `Number.MAX_SAFE_INTEGER`.

Coverage: Memeriksa ledger, tes ledger, tes adjust dan reject freeze, diff target, aturan backend, serta dokumen rencana dan bukti keamanan. Meninjau replay, freeze termasuk jalur LEGACY, urutan lock, shortage, SQL bertag, akses, dan cakupan tes terkait. Tidak menemukan masalah lain pada berkas yang ditetapkan.
Limitations: Tidak menjalankan tes, gate, atau scan keamanan sesuai instruksi. Review ini terbatas pada slice B1; route dan pemeriksaan penuh cabang tidak diverifikasi.

### B2

Verdict: REVISE  
Summary: [Certain] Implementasi freeze import sesuai alur yang ditinjau. Satu uji menyebut tiga status opname nonaktif, tetapi hanya menguji `POSTED`.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/src/test/warehouse/item-stock/import/import.freeze.test.ts:93
  evidence: Uji bernama “PLANNED, POSTED, or CANCELLED” membuat opname `COUNTING`, lalu mengubahnya langsung menjadi `POSTED` (baris 94–95). Status `PLANNED` dan `CANCELLED` tidak diuji.
  fix: Uji `PLANNED`, `POSTED`, dan `CANCELLED` secara terpisah, lalu pastikan preview berhasil untuk tiap status.

Coverage: [Certain] Memeriksa diff dan isi keempat berkas dalam cakupan, aturan backend dan checklist review yang diminta, bukti security yang tersedia, serta bagian rencana dan dokumentasi modul terkait. Meninjau alur freeze preview, execute, worker, kegagalan job, dan status hasil.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review tidak mencakup route, controller, atau berkas lain di luar slice B2.

### B3

Verdict: REVISE
Summary: **[Certain]** Pemeriksaan Trash dapat mengungkap keberadaan item di luar tipe yang diminta. Perbaiki pemeriksaan scope sebelum menyetujui perubahan.

Findings:
- id: F1
  severity: medium
  rule: S05
  path: apps/api/src/modules/application/item/shared/item-trash.shared.ts:84
  evidence: **[Certain]** Pada rute RM dengan ID item FG yang memiliki baris opname aktif, `assertNoActiveTransfer` tidak menemukan item bertipe RM dan kembali tanpa error. `assertNoActiveOpname(tx, id)` lalu menemukan baris FG dan mengembalikan 409 `ITEM_HAS_ACTIVE_OPNAME`, bukan 404 `NOT_FOUND`. Ini membocorkan bahwa ID di luar scope terkait opname aktif.
  fix: Pastikan item ada, bertipe sesuai rute, dan masih aktif di dalam transaksi sebelum menjalankan guard berbasis ID. Kembalikan 404 jika tipe tidak cocok.

Coverage: Meninjau lima berkas slice, aturan backend dan checklist code-review, security-review, serta auth; mencocokkan guard, status, lock order, retensi, Warehouse, dan kasus uji dengan plan serta dokumen modul. Tidak mengangkat F4 yang sudah ditolak dalam bukti security.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi.

### B4

Verdict: REVISE  
Summary: [Certain] Ditemukan satu masalah batas biaya pada daftar ITEM. Saya tidak menjalankan tes atau gate, sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: S22
  path: apps/api/src/modules/application/warehouse/stock-opname/plan/plan.service.ts:298
  evidence: Saat `outside_only` atau `sortBy=difference_pct` aktif, query mengambil semua baris yang cocok tanpa `LIMIT`; pagination baru diterapkan setelah seluruh hasil dimuat dan diproses di memori (baris 303–313). Tes start juga membuat opname dengan 6.000 item, sehingga jumlah baris ini tidak dibatasi oleh `take`.
  fix: Hitung perbedaan dan filter atau urutkan hasil di SQL sebelum `LIMIT`/`OFFSET`, agar kedua opsi tetap mengikuti batas halaman.

Coverage: Memeriksa seluruh diff lima file, aturan backend dan checklist code/security/auth, perilaku LEGACY dan ITEM terhadap dokumen API, snapshot serta urutan kunci, dan tes perubahan. Meninjau evidence keamanan; tidak mengulang temuan F4 yang ditolak.
Limitations: Tidak menjalankan tes atau gate. Review dibatasi pada file slice, konteks dokumen yang disebutkan, dan dependensi langsung yang dibaca.

### B5

Verdict: REVISE
Summary: [Certain] HEAD cocok dengan `40f375ed6`. Saya menemukan dua celah replay: hitungan ulang membuat activity log duplikat, dan koreksi bersamaan pada opname berbeda dapat memakai key yang sama.

Findings:
- id: F1
  severity: medium
  rule: S11
  path: apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts:246
  evidence: Replay koreksi pada `saveItemCounts` kembali lebih awal. Namun `saveCountsHandler` selalu memanggil `logActivity` setelah `saveCounts` berhasil (`count.controller.ts:26-28`), sehingga permintaan replay tetap mencatat activity log kedua.
  fix: Kembalikan penanda replay dari service dan lewati `logActivity` saat replay. Tambahkan pemeriksaan replay melalui handler atau route.
- id: F2
  severity: medium
  rule: S11, T08
  path: apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts:625
  evidence: `correct` mengunci baris opname, lalu mencari key secara global sebelum membuat koreksi (`:621-625,650-655`). Dua transaksi pada opname berbeda dapat sama-sama tidak menemukan key lalu membuat koreksi. Constraint yang direncanakan unik pada `(idempotency_key, stock_opname_item_id)` tidak mencegah kasus ini. Tes saat ini menguji key lintas opname secara berurutan, bukan bersamaan.
  fix: Serialisasikan pemeriksaan dan pembuatan berdasarkan `idempotency_key` secara global, atau tegakkan keunikan key global dalam penyimpanan. Tambahkan tes paralel lintas opname yang mengharapkan satu efek dan satu `409 IDEMPOTENCY_CONFLICT`.

Coverage: Saya memeriksa empat berkas target, aturan backend-dev-flow, checklist code/security/auth, serta kecocokan jalur LEGACY, kontrak, lock, scope, SQL, N+1, dan idempotensi.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi.

### B6

Verdict: APPROVED  
Summary: [Certain] HEAD adalah `40f375ed6`. Tidak ditemukan temuan pada lima berkas dalam slice ini.

Findings:
- None.

Coverage: Route permissions dan validasi, body limits, logging aktivitas, idempotency response, test negatif dan cakupan LEGACY, fixture, serta kecocokan dengan plan, API docs, dan security evidence. Menilai S01, S02, S05–S06, S11, D09, D12–D14, H02–H05, T02, T07–T08, dan A30.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak meninjau implementasi service di luar slice; perilaku service dinilai hanya melalui kontrak dan tes yang tersedia.

### B7

Verdict: APPROVED  
Summary: [Certain] SHA cocok, dan saya tidak menemukan masalah pada file dalam irisan ini. Perilaku ITEM dan jalur LEGACY sesuai dengan kontrak serta keputusan desain yang dirujuk.

Findings:
- Tidak ada.

Coverage: Diff dan isi kelima file; aturan backend, checklist code/security/auth; BR/AC, lock order, scope, permission, idempotency, dan bukti security self-review.  
Limitations: Tes dan gate tidak dijalankan sesuai instruksi; review dibatasi pada file dan acuan yang disebutkan.

### B8

Verdict: APPROVED
Summary: [Certain] HEAD cocok dengan `40f375ed6`. Tidak ditemukan masalah pada perubahan di slice B8.

Findings:
None.

Coverage: Membaca empat file yang ditentukan, diff target, aturan backend dan checklist review; mencocokkan freeze, hold, lock order, scope, idempotency, N+1, SQL, error, serta jalur LEGACY dengan plan, ADR, dan dokumentasi modul.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi.

### B9

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan masalah pada berkas slice B9. Keputusan hold, freeze, kompatibilitas LEGACY, dan lock order sesuai dengan dokumen yang dirujuk.

Findings:
- Tidak ada temuan.

Coverage: Membaca lima berkas slice dan diff-nya; memeriksa N6, BR57, BR61, AC18–AC21, lock order D12–D14, idempotency S11, N+1 D09, scope S01/S05, dan kasus negatif terkait. F4 yang sudah ditolak tidak diajukan ulang.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review ini tidak mencakup implementasi route dan service di luar berkas slice.

### B10

Verdict: REVISE  
Summary: [Certain] Ada satu celah cakupan uji pada perilaku freeze transfer LEGACY.

Findings:
- id: F1
  severity: medium
  rule: T11
  path: apps/api/src/test/warehouse/stock-opname/transfer-freeze.test.ts:133
  evidence: Uji freeze LEGACY memeriksa submit, prepare, request-send, approve-send, send, reject-send, cancel, dan saveReceipt. Uji tidak mencakup edit draft atau approveReceipt setelah receipt disimpan sebelum opname dimulai. Keduanya menyentuh sisi yang dibekukan menurut aturan BR57 pada `docs/modules/warehouse/transfer/flow.md:300` dan `:308`, sehingga regresi pada jalur tersebut tidak terdeteksi.
  fix: Tambahkan kasus yang mengedit draft LEGACY saat sumber dibekukan dan yang menyetujui receipt LEGACY yang sudah disimpan saat tujuan dibekukan. Pastikan keduanya menolak dengan 409 tanpa perubahan data.

Coverage: Memverifikasi SHA, membaca empat file uji dan diff-nya, serta mencocokkan cakupan dengan aturan backend, checklist code/security/auth, plan T7–T15, dan aturan freeze serta lock order pada dokumen modul.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Reviewed hanya file dalam slice B10.
