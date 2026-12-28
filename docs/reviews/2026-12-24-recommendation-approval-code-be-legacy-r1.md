# CODE review r1 — Recommendation approval, track be-legacy

- Reviewed commit: 1b96792902 (range 635ad3cbfe..1b96792902, apps and packages, branch feature/recommendation-approval-v3-be-legacy)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices (L1 T47 and T48; L2 T49)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca workers
- Verdict: REVISE (L1: 1 high, 5 medium, 2 low; L2: 1 medium, 5 low)
- Round: 1
- Review checkout: detached scratch checkout at 1b96792902; `git status --short` empty before and after

## Slice L1

Verdict: REVISE
Summary: [Certain] Approve tunggal dapat melewati guard BR21 jika WO baru terlihat setelah pembacaan awal untuk menentukan unit. T48 juga membuka harga pemasok melalui izin Forecast dan dapat mengembalikan data dari keadaan yang berbeda dalam satu respons.

Findings:
- id: L1-R1-F1
  severity: high
  rule: BR21, BR27, D14
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:167
  evidence: `lockUnitsOfWorkOrderId` mengembalikan `null` jika WO belum terlihat. Jika pembuatan WO DRAFT 10 kg di unit new-flow selesai sebelum pemeriksaan kepemilikan di baris 171, pemeriksaan itu menemukan WO. Guard di baris 149–152 dan pemeriksaan tahap di `rm-work-order.shared.ts:150` sama-sama dilewati. Approve lama dapat menyimpan status `APPROVED` tanpa approval Rekomendasi. Forecast RM memakai pola yang sama di `rm-forecast.service.ts:465–477`.
  fix: Setelah item terkunci dan WO cocok dengan item serta periode, tolak request jika pembacaan awal gagal menentukan lock set WO tersebut. Gunakan `STALE_RM_WORK_ORDER` agar percobaan ulang mengambil lock sesuai urutan.

- id: L1-R1-F2
  severity: medium
  rule: BR20, A20, T47
  path: apps/api/src/test/purchase/po/candidates/candidates.legacy-closing.test.ts:134
  evidence: T47 meminta 503 sebelum backfill dan `api.md:276` mendokumentasikan `RECOMMENDATION_NOT_RELEASED`. Tes ini justru mengharuskan approve menjawab 200 ketika `approval_released_at` masih `null`. Pada tahap tersebut, write lama dapat memakai set legacy parsial. Kedua read T48 sudah memeriksa release.
  fix: Gunakan guard release yang sama pada write T47 setelah pemeriksaan izin dan sebelum klasifikasi unit. Uji 503 beserta ketiadaan perubahan pada WO, koreksi, dan histori.

- id: L1-R1-F3
  severity: medium
  rule: BR21, S05
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:502
  evidence: Token yang hanya memegang `forecast:rm:submit` dapat menerima `unit_price`, `currency`, `min_buy`, dan `locked_rate` pada baris new-flow. Bukti keamanan be-legacy di baris 82–83 menyatakan baris tersebut tidak membawa harga. BR21 memberi izin untuk membaca total kuantitas.
  fix: Batasi DTO new-flow pada data yang diizinkan untuk tampilan total. Uji respons mentah dengan token Forecast tanpa izin baca Purchase agar harga pemasok tidak ikut terkirim.

- id: L1-R1-F4
  severity: medium
  rule: BR27, AC27e
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.approvers.service.ts:42
  evidence: Pemindaian kandidat, pembacaan approver WO, dan pemeriksaan penutupan grup utama memakai snapshot terpisah. Jika alokasi terakhir 10 kg menutup grup utama setelah pemindaian, respons dapat mengosongkan kotak tanda tangan tetapi tetap menyertakan nama dan URL approver WO grup itu.
  fix: Baca kelayakan unit, daftar approver, dan kedua kotak tanda tangan dalam satu transaksi baca-saja `RepeatableRead`. Tambahkan tes dengan penutupan unit di antara pembacaan.

- id: L1-R1-F5
  severity: medium
  rule: A19, AC49
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:445
  evidence: Status WO dibaca di baris 403, lalu alokasi dijumlahkan lewat kueri terpisah. Jika approve menambah alokasi dari 60 kg menjadi 80 kg di antara kueri, baris dapat menjawab `DRAFT` dengan `approved_qty: 80` dan `allocated_qty: 80`. Sebelum commit kedua totalnya 60 kg. Sesudah commit WO berstatus `APPROVED`.
  fix: Baca cakupan, status, dan jumlah alokasi dalam satu snapshot. Uji respons saat approve menambah 20 kg selama pembacaan.

- id: L1-R1-F6
  severity: medium
  rule: BR27, AC27e, AC28d, D09
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.units.shared.ts:146
  evidence: SQL mengambil 500 WO sebelum memfilter flow. Pemindaian berhenti setelah 20 halaman. Jika 10.000 WO DRAFT new-flow terurut sebelum satu WO legacy yang masih terbuka, `listCandidates` memberi 403 kepada pemegang candidate key dan `approvers` melewatkan unit tersebut. Jumlah kueri juga bertambah untuk setiap halaman tersembunyi.
  fix: Terapkan filter flow dan kelayakan legacy sebelum limit baris yang ditampilkan. Tentukan 403 dari keberadaan unit legacy yang memenuhi syarat di kategori dan periode itu. Uji unit yang berada setelah batas pemindaian saat ini.

- id: L1-R1-F7
  severity: low
  rule: -
  path: apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts:446
  evidence: `assertLegacyUnitsOpenAfterLock` menduplikasi pemeriksaan identitas dan penutupan di `candidates.service.ts:149–153`. Kedua salinan harus ikut berubah saat aturan lock set diperbaiki.
  fix: Koordinasikan satu helper dengan pemilik `recommendation-gate.shared.ts` dan gunakan dari kedua layanan.

- id: L1-R1-F8
  severity: low
  rule: T07
  path: apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts:814
  evidence: Tes race ini menyebut penolakan karena tahap DRAFT setelah WO dibuat. Sekarang fixture memakai unit new-flow, sehingga `RECOMMENDATION_FLOW_UNIT` berlaku dengan atau tanpa WO yang dibuat oleh transaksi lain. Aserinya tidak membuktikan keputusan tahap bergantung pada pembacaan setelah lock.
  fix: Gunakan unit legacy untuk tes race tersebut dan buat hasil sebelum serta sesudah commit berbeda. Pertahankan tes 409 `RECOMMENDATION_FLOW_UNIT` sebagai kasus terpisah.

Coverage: CODE putaran 1 untuk `1b96792902`, slice L1 T47–T48. Saya memeriksa approve tunggal dan bulk, koreksi simpan dan hapus, izin per kategori, formula dan cakupan total, filter nama serta URL tanda tangan, pre-release 503, tes, segmen arch E2, dan bukti keamanan. Tiga perubahan asersi 422 ke 409 sesuai untuk fixture new-flow. Bukti T49 mendukung pengamatan bahwa Prisma mengirim file sebagai satu batch. Uji per pernyataan tetap membuktikan fungsi `BEGIN` dan `COMMIT`, sehingga perbedaan penjelasan di `data.md:235–237` tidak membuka temuan desain.

Limitations: Review statis memakai diff yang diberikan, file kerja, dan log penulis. Saya tidak menjalankan Git, `team:whoami`, tes, atau gate. Perilaku Prisma pada T49 dinilai dari bukti penulis.

## Slice L2

Verdict: REVISE
Summary: [Certain] Backfill dapat menyimpan waktu rilis meski sebuah WO General yang sah membuat pemeriksaan cutover gagal. Bukti T49 menunjukkan Prisma 7.9.1 mengirim satu batch per file, berlawanan dengan `data.md:236`, dan kedua bukti rollback tetap berlaku.

Findings:
- id: L2-R1-F1
  severity: medium
  rule: BR20, A20
  path: apps/api/scripts/recommendation-legacy-backfill.ts:52
  evidence: WO General FFO berstatus APPROVED tanpa PO dapat tetap tersimpan saat item masuk Trash. Guard lama di `item-trash.service.ts:87` tidak memeriksa WO. Resolver mengembalikan `null` untuk item di Trash, lalu skrip melewatinya dan menyimpan `approval_released_at`. Pemeriksaan T49 di `recommendation-approval.migration.test.ts:748` menghitung WO tersebut sebagai satu celah. Setelah item dipulihkan, pengulangan skrip berhenti di baris 74 tanpa menambahkan unit.
  fix: Periksa kelengkapan legacy di dalam transaksi sebelum menyimpan waktu rilis. Batalkan transaksi dan tampilkan ID WO yang perlu dibereskan sebelum operator mengulang backfill.
- id: L2-R1-F2
  severity: low
  rule: "-"
  path: apps/api/src/test/migration/recommendation-approval.migration.test.ts:1031
  evidence: Komentar menyebut `migrate deploy` mengeksekusi statement satu per satu. Pada mutasi `r01` tanpa `BEGIN`, hanya proof (a) yang gagal. Proof (b) tetap membuktikan deploy berstatus gagal, `finished_at` tetap null, dan perubahan B di-rollback.
  fix: Jelaskan bahwa proof (a) sengaja mengirim statement terpisah untuk membuktikan wrapper. Selaraskan penjelasan batch Prisma di catatan migrasi.
- id: L2-R1-F3
  severity: low
  rule: D13
  path: apps/api/src/test/migration/recommendation-approval.migration.test.ts:665
  evidence: Kasus negatif hanya memakai `DRAFT_PO_CREATED` dan `WO_MOVED_OUT`. Menghapus `PO_ALLOCATED` atau `WO_MOVED_IN` dari predikat CHECK tetap meloloskan tes. Kasus yang menyebut `po_number` null untuk ketiga event PO justru memberi `PO_ALLOCATED` nilai `"PO-1"`.
  fix: Jalankan kasus penolakan untuk setiap tipe event terkait. Gunakan `po_number: null` untuk ketiga kasus penerimaan yang menjanjikan nilai null.
- id: L2-R1-F4
  severity: low
  rule: T06
  path: apps/api/src/test/migration/recommendation-approval.migration.test.ts:997
  evidence: `roleCheckNamesRejected: false` mewakili dua keadaan, yaitu CHECK lama pulih atau CHECK hilang. Assertion rollback menerima keduanya.
  fix: Ambil definisi CHECK sebelum B. Bandingkan definisi itu dengan hasil setelah kegagalan pada kedua bukti rollback.
- id: L2-R1-F5
  severity: low
  rule: T06
  path: apps/api/src/test/migration/recommendation-approval.migration.test.ts:831
  evidence: Regex hanya memeriksa format waktu rilis. Nilai tetap seperti `2000-01-01T00:00:00.000Z` juga lolos, termasuk pada pemeriksaan pengulangan.
  fix: Ambil waktu database sebelum dan sesudah eksekusi CLI pertama. Pastikan nilai yang tersimpan berada dalam rentang tersebut.
- id: L2-R1-F6
  severity: low
  rule: T06
  path: apps/api/src/test/migration/recommendation-approval.migration.test.ts:880
  evidence: Tes visibilitas memakai database bersama tanpa menyiapkan ulang keadaan awal. Jika dijalankan setelah tes rollback atau race, setting sudah terisi dan hook yang ditunggu tidak dipanggil.
  fix: Siapkan keadaan sebelum rilis untuk setiap tes transaksi pada database disposable.

Coverage: Slice L2 pada `1b96792902`. Saya memeriksa CLI dan package script, keanggotaan legacy, perlindungan data produksi, transaksi rilis, constraint A dan B, fixture, serta bukti rollback dan mutasi.

Limitations: Tinjauan baca-saja. Saya tidak menjalankan Git, tes, gate, atau rehearsal pada klon produksi. Perilaku batch Prisma dinilai dari bukti mutasi T49.

## Dispositions (orchestrator, ARC)

All findings are accepted. The fix owner is the be-legacy track. Lows are fixed on this branch too.

- L1-R1-F1 (high): accepted. After the item lock, when the WO matches the item and the period but the first read did not resolve its lock set (the WO was not visible then), refuse with 409 `STALE_RM_WORK_ORDER` before any write, in the Kandidat WO approve and the Forecast RM approve. Held-lock test: a DRAFT WO of a new-flow unit created between the first read and the ownership check gets 409, and nothing is stored.
- L1-R1-F2 (medium): accepted. The T47 writes use the same release guard as the T48 reads (503 `RECOMMENDATION_NOT_RELEASED` after the permission check, before the unit classification); test the 503 and no change of the WO, the correction, or the history. Change the test that expects 200 before the release.
- L1-R1-F3 (medium): accepted. A token with only the forecast keys gets the new-flow rows without supplier price data (`unit_price`, `currency`, `min_buy`, `locked_rate`); test the raw response.
- L1-R1-F4, L1-R1-F5 (medium): accepted. The approvers read and the totals read each run their reads in one read-only `RepeatableRead` transaction (the be-basis snapshot wrapper where it fits); interleaving tests for both scenarios.
- L1-R1-F6 (medium): accepted. Apply the flow filter and the legacy eligibility in SQL before the row limit; decide the 403 by the existence of an eligible legacy unit in the category and period (one query); test a unit past the current scan limit; keep the statement count constant.
- L2-R1-F1 (medium): accepted. The backfill checks the legacy completeness inside its transaction before it stores the release time; a gap rolls back and prints the WO ids to settle. Test the Trash case.
- L1-R1-F7 (low): accepted. Use one helper for the identity and closed checks in both services; if it must live in a be-basis file (`recommendation-gate.shared.ts`), stop with Outcome: checkpoint and name the change, and the orchestrator routes it.
- L1-R1-F8, L2-R1-F2 to L2-R1-F6 (low): accepted as their fix lines say.
