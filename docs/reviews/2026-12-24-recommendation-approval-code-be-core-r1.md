# CODE review r1 — Recommendation approval, track be-core

- Reviewed commit: 1c4b1e897c (range 635ad3cbfe..1c4b1e897c, apps and packages, branch feature/recommendation-approval-v3-be-core)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 parallel slices (C1 writers T24-T26; C2 reads and Priority T27-T29; C3 signed actions T30-T33)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca workers
- Verdict: REVISE (C1: 5 high, 2 medium, 5 low; C2: 9 medium, 3 low; C3: 1 high design, 4 medium, 3 low)
- Round: 1
- Review checkout: detached scratch checkout at 1c4b1e897c; `git status --short` empty before and after

## Slice C1

Verdict: REVISE
Summary: [Certain] Pada `1c4b1e897c`, beberapa jalur restore dan impor dapat memasukkan WO ke unit `WAITING_APPROVAL` atau `APPROVED` tanpa memeriksa unit tujuan. Edit dan impor FG juga mengambil lock dalam urutan yang berlawanan.

Findings:
- id: C1-R1-F1
  severity: high
  rule: BR3, AC40g, D14
  path: apps/api/src/modules/application/forecast/internal/sign-off/recommendation-group-move.shared.ts:395
  evidence: Perubahan supplier mengecualikan item di Trash. Setelah pembacaan ulang di baris 461, restore tanpa lock `SUPPLIER_CATEGORY` dapat mengembalikan WO 10 kg ke `FP_LOCAL` yang masih `DRAFT`. Perubahan supplier `LOCAL` → `IMPORT` lalu memindahkan WO itu ke `FP_IMPORT` yang sudah `APPROVED`, tanpa lock tujuan atau event perpindahan. Restore biasa dan impor restore tanpa sel supplier sama-sama dapat mengalami race ini.
  fix: Ambil lock shared `SUPPLIER_CATEGORY` sebelum membaca unit pada semua jalur restore. Pertahankan lock itu sampai commit.

- id: C1-R1-F2
  severity: high
  rule: BR3, AC40g, D14
  path: apps/api/src/modules/application/forecast/internal/sign-off/recommendation-group-move.shared.ts:566
  evidence: Impor dapat membaca item sebagai live di baris 538, lalu item masuk Trash sebelum `readItemGroupStates`. Pembacaan sebelum dan sesudah lock sama-sama melewatkan item itu. `guardItemBatch` tidak punya `restoreUnits` untuknya, tetapi `bulk.upsert.ts:323` tetap memulihkan item dan dapat mengembalikan WO ke unit yang sudah diajukan.
  fix: Cocokkan ID dan status Trash hasil klasifikasi awal dengan baris yang terkunci. Tolak perubahan klasifikasi dengan `RECOMMENDATION_LOCK_SET_CHANGED` sebelum menulis.

- id: C1-R1-F3
  severity: high
  rule: BR3, AC40g, D14
  path: apps/api/src/modules/application/item/import/bulk/bulk.upsert.ts:141
  evidence: Impor memprediksi tujuan sebelum mengambil lock domain. Misalnya, item di Trash masih memilih supplier A dan file menunjuk supplier B yang terbaca `LOCAL`. Jika B berubah menjadi `IMPORT` sebelum lock domain, pembacaan ulang hanya memeriksa identitas WO menurut A. Impor lalu memulihkan item dengan B dan memasukkan WO ke `FP_IMPORT`, walau yang dikunci dan diperiksa adalah `FP_LOCAL`.
  fix: Ambil lock domain sebelum prediksi. Hitung ulang tujuan restore dari data yang terkunci dan tolak transaksi jika identitas tujuan berbeda.

- id: C1-R1-F4
  severity: high
  rule: BR3, AC40g, D14
  path: apps/api/src/modules/application/item/item-trash.service.ts:145
  evidence: Jika restore membaca item yang masih live, set lock-nya kosong. `lockTrashedItem` dapat mengembalikan `false`, lalu Trash paralel commit sebelum `updateMany`. Restore itu tetap berhasil tanpa guard. Jika unit diajukan setelah Trash, WO kembali ke unit `WAITING_APPROVAL`. Cabang Trash biasa memakai pola yang sama ketika pemeriksaan baris di baris 137 mengembalikan `false`.
  fix: Hentikan transisi jika pemeriksaan baris terkunci gagal. Jalankan `updateMany` hanya setelah pemeriksaan unit berhasil pada baris yang sama.

- id: C1-R1-F5
  severity: high
  rule: BR3, A14, D14
  path: apps/api/src/modules/application/item/fg/fg-plan-purchase.service.ts:49
  evidence: Prediksi melewatkan item di Trash. Jika FG berawalan `KT` dipulihkan setelah prediksi, validasi di baris 54–59 melihat item live, tetapi fence tetap kosong. Mengaktifkan `plan_purchase` dapat memindahkan WO dari `FP_IMPORT` ke `TESTER` yang sudah `WAITING_APPROVAL` tanpa penolakan atau event.
  fix: Periksa bahwa seluruh item yang akan ditulis tercakup dalam prediksi awal. Tolak dengan `RECOMMENDATION_LOCK_SET_CHANGED` jika item baru muncul setelah prediksi.

- id: C1-R1-F6
  severity: medium
  rule: A28, BR22, AC48
  path: apps/api/src/modules/application/forecast/internal/sign-off/recommendation-group-move.shared.ts:618
  evidence: Impor dapat mengubah kategori atau supplier sekaligus memulihkan item. Jalur restore hanya memeriksa stage dan tidak memasukkan WO ke `guardGroupMove` atau pencatatan perpindahan. Contohnya, WO `DRAFT` 10 kg dengan alokasi tersisa 6 kg dapat dipulihkan ke grup lain setelah PO ditutup. Kedua unit bisa berstatus terbuka, tetapi A28 tetap melarang perpindahan itu. Perpindahan yang sah juga kehilangan pasangan `WO_MOVED_OUT` dan `WO_MOVED_IN`.
  fix: Jalankan guard A28 dan pencatatan event untuk restore yang mengubah identitas grup. Pertahankan pemeriksaan restore untuk semua scope.

- id: C1-R1-F7
  severity: medium
  rule: D14
  path: apps/api/src/modules/application/item/item.service.ts:739
  evidence: Edit FG mengambil lock baris `forecast_groups` lewat `prepareForecastChange` sebelum lock unit di baris 745. Impor mengambil lock unit dahulu, lalu lock `forecast_groups` di `bulk.upsert.ts:153`. Jika keduanya menyentuh grup forecast dan unit Recommendation yang sama, masing-masing dapat memegang lock yang sedang ditunggu transaksi lain.
  fix: Samakan urutan pengambilan lock unit dan baris `forecast_groups` pada kedua jalur.

- id: C1-R1-F8
  severity: low
  rule: AC20d, T07
  path: apps/api/src/test/forecast/rm/rm-forecast.work-order-guards.test.ts:220
  evidence: Tes membaca baris konfirmasi yang sama menurut ID dan menerima `ended_by` dari salah satu penulis. Jika predikat `ended_at IS NULL` dihapus, kedua penulis dapat memperbarui baris itu dan semua assertion tetap lulus.
  fix: Atur urutan kedua penulis secara deterministik dan buktikan bahwa penulis kedua tidak menimpa `ended_by` atau `ended_at` penulis pertama.

- id: C1-R1-F9
  severity: low
  rule: T02, T24
  path: apps/api/src/test/forecast/discontinue/material-work-order.guards.test.ts:53
  evidence: Kasus Discontinue 422 dan Hapus 409 memanggil `saveWorkOrders` langsung. Kasus alokasi batal penuh pada reset General dan discard Prodev juga memakai service. T24 meminta bukti dari respons HTTP untuk ketiga jalur itu.
  fix: Tambahkan kasus `app.request` untuk respons 422 dan 409 yang diminta T24. Periksa juga bahwa WO dan alokasi tetap utuh.

- id: C1-R1-F10
  severity: low
  rule: D14, T07
  path: apps/api/src/test/item/item-import-group-move.test.ts:187
  evidence: Tes menyebut urutan lock supplier, tetapi fixture hanya mengubah kategori dan tidak mengisi sel supplier. Probe `NOWAIT` hanya memeriksa item, sehingga tes tetap lulus jika lock supplier dipindah sebelum lock unit.
  fix: Gunakan baris dengan sel supplier yang memindahkan WO. Probe baris supplier dan item saat impor menunggu lock unit.

- id: C1-R1-F11
  severity: low
  rule: D09, N4
  path: apps/api/src/test/item/import/import.worker.test.ts:472
  evidence: Perbandingan 50 dan 500 baris membuat item tanpa WO. Pengukuran `+21` membuktikan jumlah statement tetap untuk fixture itu. Lock unit, pemeriksaan stage, dan penulisan event perpindahan tidak terpicu.
  fix: Tambahkan perbandingan jumlah statement pada dua ukuran batch yang benar-benar memindahkan WO dan menulis event.

- id: C1-R1-F12
  severity: low
  rule: AGENTS.md §Coding guidelines 3
  path: apps/api/src/modules/application/prodev/work-order/work-order.service.ts:59
  evidence: Prodev menyalin agregasi Decimal dan bentuk error 422 dari `rm-work-order.shared.ts:60`. Kedua salinan saat ini menghitung `allocated_qty − cancelled_qty` dengan hasil yang sama.
  fix: Pakai satu helper yang dapat dipanggil kedua modul melalui batas arsitektur yang disetujui. Pertahankan satu agregasi untuk seluruh batch.

Coverage: Review statis C1, T24–T26. Saya memeriksa guard kuantitas dan Trash, pembacaan ulang setelah lock, `EMPTY_ENDED`, identitas baris perubahan WO, serta perpindahan lewat edit item, `plan_purchase`, perubahan supplier, dan kedua impor. Saya juga memeriksa tes terkait dan bukti keamanan yang disediakan.
Limitations: Saya tidak menjalankan tes atau gate. Implementasi track lain dinilai berdasarkan dokumen. Saat boot, saya menjalankan `bun run team:whoami`, yang memanggil Git secara internal dan gagal membaca `origin/staging`. Review dilanjutkan dari diff yang disediakan tanpa perubahan berkas.

## Slice C2

Verdict: REVISE
Summary: [Certain] Slice C2 dapat mengembalikan status, hitungan Priority, dan riwayat dari snapshot yang berbeda. Pembacaan PO juga mengabaikan alokasi dari siklus persetujuan sebelumnya, dan CSV Forecast RM belum mendukung Priority.

Findings:
- id: C2-R1-F1
  severity: medium
  rule: BR4, BR22, A29
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.service.ts:109
  evidence: `GET unit` membaca status dan fingerprint dalam satu transaksi, lalu menghitung Priority dalam transaksi lain. Jika PATCH mengubah satu WO di antaranya, respons dapat membawa fingerprint lama dengan hitungan Priority baru. `GET units` mengulang pola ini di baris 199–201. `GET unit/history` di baris 138–139 dapat mengambil daftar WO sebelum perpindahan dan event `WO_MOVED_OUT` sesudahnya. Pemeriksaan keberadaan Projection juga berjalan di luar snapshot pada baris 100.
  fix: Pakai satu transaksi `RepeatableRead` read-only per respons. Di dalamnya, periksa keberadaan Projection setelah pemeriksaan scope, lalu baca status, keanggotaan WO, dan data pendukung.

- id: C2-R1-F2
  severity: medium
  rule: BR11, BR16, BR22
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.history.shared.ts:40
  evidence: `draft-pos` hanya mengambil alokasi dari APPROVER terbaru. Pada AC23, PO pertama menyisakan alokasi aktif 60 kg dan persetujuan kedua membuat PO 20 kg. Tab hanya mengembalikan PO 20 kg. Pada AC23d, persetujuan kedua tanpa PO baru membuat tab kosong walaupun alokasi lama masih ada.
  fix: Baca alokasi dari semua APPROVER yang sesuai dengan identitas unit. Pertahankan Priority yang tersimpan pada setiap alokasi dan uji dua siklus persetujuan.

- id: C2-R1-F3
  severity: medium
  rule: BR15, BR24
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.read.shared.ts:268
  evidence: Panel hanya memeriksa PO yang tertaut ke APPROVER aktif. Jika PO siklus pertama sudah diterima 100 kg sebelum revisi, lalu koreksi penerimaan membuka kembali 20 kg setelah persetujuan kedua, revisi menolak berdasarkan PO itu. Panel tetap tidak mengirim `PO_OPEN_QTY`. `flow.md:398` memakai setiap PO non-CANCELLED yang menampung alokasi WO unit.
  fix: Hitung blocker revisi dari alokasi seluruh WO unit dalam snapshot yang sama. Gunakan aturan coverage yang sama dengan aksi revisi.

- id: C2-R1-F4
  severity: medium
  rule: BR14, AC43c, AC61
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.read.shared.ts:282
  evidence: `!legacy && !state.hasPositiveWorkOrder` memaksa `empty: false` untuk unit legacy tanpa WO. Pilihan itu jatuh ke alasan “Pilih unit kosong” di `ui.md:323`, padahal AC61 meminta “Unit lama diselesaikan di alur lama”. Tes `recommendation.units.routes.test.ts:146` mengunci nilai yang salah.
  fix: Turunkan `empty` dari keberadaan WO di atas nol. Gunakan `flow` dan `stage` untuk menentukan kelayakan tab `EMPTY` dan aksi konfirmasi.

- id: C2-R1-F5
  severity: medium
  rule: BR1, C10
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.read.shared.ts:211
  evidence: Cabang `withRows` memasukkan Projection yang memiliki WO, sign-off, atau baris legacy tanpa memeriksa status Projection. Setelah Projection menjadi `FINISHED`, WO yang masih tersimpan membuatnya tetap muncul di Sheet dan menambah `counts.all`. `ui.md:328` membatasi Sheet pada Projection terbuka.
  fix: Terapkan syarat `OPEN` pada kedua jalur enumerasi. Tambahkan kasus Projection `FINISHED` dengan WO yang masih tersimpan.

- id: C2-R1-F6
  severity: medium
  rule: BR8, BR24
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.read.shared.ts:261
  evidence: Query periode hanya menerima WO dengan kuantitas positif, dan baris 295–296 memakai filter yang sama. Unit `WAITING_APPROVAL` dengan WO 30 kg pada periode terbuka dan WO 0 kg pada periode finalized dapat masuk `READY`. Langkah klasifikasi di `flow.md:311` menetapkan `RM_PERIOD_FINALIZED` untuk periode dari sebuah WO, tanpa batas kuantitas.
  fix: Periksa periode semua WO unit saat menentukan `RM_PERIOD_FINALIZED`. Pertahankan syarat kuantitas positif untuk pemeriksaan pemasok.

- id: C2-R1-F7
  severity: medium
  rule: H01, T29
  path: packages/shared/src/forecast/rm/rm-forecast.schema.ts:320
  evidence: Query ketat `POST /forecast/rm/report/csv` menolak `priority`. `RmPlanningColumnSchema` di `packages/shared/src/forecast/rm/rm-planning.schema.ts:22` juga tidak memuat `work_order_priority`, sehingga kolom tersebut ditolak pada POST maupun ekspor GET. Mapper CSV RM belum membaca nilainya.
  fix: Tambahkan filter dan kolom ke kontrak CSV Forecast RM. Petakan nilai WO pada periode laporan dan kosongkan sel saat baris tidak memiliki WO.

- id: C2-R1-F8
  severity: medium
  rule: H03
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.service.ts:151
  evidence: Decoder hanya memeriksa tipe empat elemen. Cursor yang mendekode ke `[2027,13,"UNKNOWN","bad"]` lolos sebagai posisi keyset dan dapat menghasilkan halaman kosong dengan 200. Tes cursor di `recommendation.units.routes.test.ts:300` hanya memeriksa string yang gagal didekode.
  fix: Validasi rentang tahun dan bulan, serta pasangan `kind` dan `key`. Tolak cursor yang tidak valid dengan 400 sebelum membaca database.

- id: C2-R1-F9
  severity: medium
  rule: S22, T27
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.service.ts:200
  evidence: `GET units` mengirim seluruh daftar ke pembaca status sebelum menerapkan `limit`. Query `loadLatestSignOffs` di `recommendation-stage.shared.ts:84` memakai empat parameter per unit Prodev. Dengan 1.400 Projection terbuka pada 12 bulan yang diminta, query itu membutuhkan 67.200 parameter. Batas PostgreSQL yang dicatat di `flow.md:329` adalah 65.535.
  fix: Baca status unit dalam batch maksimal 1.000 di dalam snapshot yang sama. Gabungkan hasil sebelum menghitung tab dan memotong halaman.

- id: C2-R1-F10
  severity: low
  rule: N9, T02
  path: apps/api/src/test/forecast/recommendation/recommendation-guard.routes.test.ts:33
  evidence: Regex hanya mengenali nama variabel yang berakhiran `Route` dan path dengan tanda kutip ganda. Satu registrasi baru dengan tanda kutip tunggal dapat terlewat sementara tes tetap lulus karena registrasi lain masih cocok.
  fix: Temukan registrasi melalui AST TypeScript, lalu periksa bahwa setiap handler rute memasang `requireReleased`.

- id: C2-R1-F11
  severity: low
  rule: AC2, T01
  path: apps/api/src/test/forecast/recommendation/recommendation.priority.routes.test.ts:98
  evidence: Tes AC2 mengubah Priority satu WO dan mengembalikannya ke `NON_PRIORITY`. Tes tidak membuktikan bahwa WO bulan berikutnya mulai dari `NON_PRIORITY` ketika WO bulan sebelumnya masih `PRIORITY`.
  fix: Buat WO bulan berikutnya melalui jalur simpan normal. Periksa Priority kedua WO secara terpisah.

- id: C2-R1-F12
  severity: low
  rule: T27, T02
  path: apps/api/src/test/forecast/recommendation/recommendation.units.routes.test.ts:224
  evidence: Suite `GET units` menguji empat penyebab penghambat READY secara terpisah. Kasus empat penyebab serentak dengan pemeriksaan `owners`, `action`, dan `rows` hanya ada pada `GET unit` di `recommendation.unit.routes.test.ts:352`. T27 meminta pembuktian pada kedua endpoint.
  fix: Tambahkan satu respons `GET units` dengan keempat penyebab serentak. Periksa setiap kode, pemilik, tindakan, dan baris item yang berlaku.

Coverage: Review statis CODE putaran 1, slice C2, untuk `1c4b1e897c` dan tugas T27–T29. Saya memeriksa kontrak respons, blocker dan tab, BR27, cursor, scope sebelum 404, guard 503, batching, riwayat, filter dan CSV, serta urutan lock, stage, versi, dan event pada PATCH Priority.

Limitations: Tes dan gate tidak dijalankan. Perilaku track lain dinilai terhadap dokumen yang disetujui. Perintah awal `team:whoami` memanggil Git secara tidak langsung dan gagal membaca `origin/staging`. Review menggunakan diff yang disediakan, tanpa verifikasi SHA lewat Git.

## Slice C3

Verdict: REVISE
Summary: [Certain] Jalur Trash dari edit Prodev dapat membuat `revise` melewati PO yang masih terbuka. Review statis juga menemukan deadlock pada submit Prodev, race pada konfirmasi kosong, dan dua masalah kontrak respons.

Findings:
- id: C3-R1-F1
  severity: high
  rule: BR3, BR15, BR16, D14
  path: apps/api/src/modules/application/prodev/projection/projection.service.ts:717
  evidence: **design.** Edit Projection memanggil `trashCreatedItems`, yang langsung mengisi `deleted_at` pada baris item di `:467–471`. Jalur ini melewati lock dan pemeriksaan stage unit. Contoh, FG buatan Prodev dengan `plan_purchase` aktif memiliki WO General 10 kg pada unit APPROVED dan PO dengan 10 kg terbuka. Setelah anggota itu dikeluarkan, `sign-off-content.shared.ts:150–155` menyaring WO tersebut. `recommendation.service.ts:537–553` lalu dapat meloloskan revisi tanpa memeriksa PO atau mengubah WO itu ke DRAFT.
  fix: Terapkan guard Trash BR3 pada penghapusan anggota dan Projection. Ambil lock unit sebelum lock item, lalu periksa ulang keanggotaan WO. Uji bahwa WO dengan PO terbuka tetap memblokir revisi.

- id: C3-R1-F2
  severity: medium
  rule: D14
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.service.ts:318
  evidence: Submit Prodev membaca Projection tanpa lock, mengunci item WO di `:340`, lalu menyisipkan MAKER yang mereferensikan Projection di `:343–355`. Edit Projection mengunci Projection `FOR UPDATE` sebelum mengunci item BOM yang sama (`projection.service.ts:640–652`, `prodev.lock.shared.ts:33–39`). Jika edit memegang Projection dan submit memegang item, edit menunggu item sementara pemeriksaan FK MAKER menunggu Projection.
  fix: Kunci baris Projection setelah lock unit dan sebelum lock item. Tambahkan uji dua transaksi dengan satu komponen BOM yang juga memiliki WO Prodev.

- id: C3-R1-F3
  severity: medium
  rule: E03, D14
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.service.ts:468
  evidence: `confirm-empty` membaca nama Projection tanpa lock, lalu menyisipkan APPROVER pada `:477–491`. Projection tanpa WO dapat dihapus di `projection.service.ts:786–798` di antara kedua langkah itu. Penyisipan kemudian gagal pada FK `schema.prisma:1192` dan menghasilkan 500. `api.md:271` menetapkan 404 `NOT_FOUND` untuk Projection yang sudah hilang.
  fix: Kunci dan verifikasi keberadaan setiap Projection sebelum menulis APPROVER. Tambahkan uji ketika penghapusan berkomit saat konfirmasi menunggu lock.

- id: C3-R1-F4
  severity: medium
  rule: BR15
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.revise.shared.ts:59
  evidence: `openByPo` menjumlahkan kuantitas berdasarkan `po_id`. Dua baris terkait dengan 10 kg dan 3 PCS terbuka menghasilkan `open_qty: 13`. `flow.md:398–403` menetapkan kuantitas terbuka dalam satuan tiap baris. Keputusan 409 tetap benar, tetapi detail kuantitasnya salah.
  fix: Pertahankan kuantitas terbuka per baris PO. Tambahkan uji satu PO dengan dua baris dalam satuan berbeda.

- id: C3-R1-F5
  severity: medium
  rule: BR13, H02
  path: packages/shared/src/forecast/recommendation/recommendation.schema.ts:461
  evidence: Alasan `"A\u0000B"` lolos validasi panjang. `recommendation.service.ts:416` meneruskannya ke `end_note`, sedangkan PostgreSQL menolak karakter NUL pada `varchar`. Request reject yang seharusnya mendapat error validasi berakhir dengan 500.
  fix: Tolak NUL pada schema `reason`. Uji 400 `VALIDATION_ERROR` serta pastikan sign-off dan baris idempotensi tetap utuh.

- id: C3-R1-F6
  severity: low
  rule: T08, N10
  path: apps/api/src/test/forecast/recommendation/recommendation.reject.routes.test.ts:498
  evidence: Uji reject dan confirm-empty membuktikan pencarian ulang sebelum batas WO dengan memasukkan kembali baris idempotensi secara langsung. Uji revise di `recommendation.revise.routes.test.ts:310–323` mengirim ulang request secara berurutan. Ketiga endpoint belum menguji dua request identik yang benar-benar berjalan paralel seperti disyaratkan N10.
  fix: Tambahkan dua request paralel per endpoint. Periksa satu transisi, satu hasil tersimpan, dan satu activity log per unit yang berhasil.

- id: C3-R1-F7
  severity: low
  rule: T07, T32
  path: apps/api/src/test/purchase/po/po.lock-order.test.ts:106
  evidence: Probe `NOWAIT` memeriksa urutan lock reversal. Fixture menautkan revisi ke baris yang masih terbuka dan mengharapkan 409. Disposisi `P2-R28-F3` di plan baris 674 meminta dua baris pada PO yang sama agar revisi dapat berkomit saat reversal menunggu.
  fix: Tautkan WO ke baris tertutup dan jalankan reversal pada baris lainnya. Pertahankan probe `NOWAIT` dan periksa bahwa revisi berhasil.

- id: C3-R1-F8
  severity: low
  rule: G04
  path: apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:805
  evidence: `row as unknown as Row` memaksa tipe hasil setelah kolom penanda lock dikeluarkan. G04 melarang cast ganda ini di modul.
  fix: Gunakan tipe hasil yang membedakan data PO dari kolom penanda lock.

Coverage: Slice C3 pada commit `1c4b1e897c`, termasuk T30–T33, urutan pemeriksaan, scope dan hash idempotensi, sign-off MAKER dan APPROVER, batas 64 KiB, activity log, aturan revisi, serta lock PO pada Purchase, QC, dan receipt reversal. Saya mencocokkan implementasi dan uji terkait dengan plan, kontrak API, dan bukti keamanan T33.

Limitations: Review statis berdasarkan diff dan berkas yang tersedia. Git, tes, dan gate tidak dijalankan sesuai batas review. Implementasi track lain dinilai dari dokumen yang disetujui.

## Dispositions (orchestrator, ARC)

All findings are accepted with the fix line of each finding as the direction. The fix owner is the be-core track. Lows are fixed on this branch too. If a finding is wrong when the fix owner reads the code, the owner rejects it with path:line evidence; a fix that needs a file outside the Ownership row stops with Outcome: checkpoint.

The five high findings of C1 are one class: a Trash, restore, supplier change, or import reads the item state before its locks and misses an item that changes state between the read and the lock. Direction: every group-move writer derives its lock set from a read under the item row lock (or re-reads after the domain lock and answers 409 `RECOMMENDATION_LOCK_SET_CHANGED` / retries when the set changed), the restore and the import restore take the SUPPLIER_CATEGORY lock like the other supplier paths, and the destination unit of a supplier change is locked and checked too. Add a held-lock test per path.

C3 high (design): the Prodev Projection edit that trashes created items (`trashCreatedItems`) is an item Trash writer. ARC decision: it takes the same group-move guard as `trashItem` (unit lock, stage check, the refusal codes of BR40), so a member removal cannot drop a WO of an APPROVED unit with an open PO from its unit content. The orchestrator adds the path to flow.md at the records task (T81/T82).
