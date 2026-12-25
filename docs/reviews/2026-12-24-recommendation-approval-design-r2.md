# DESIGN review r2 — Recommendation approval

- Reviewed commit: e35a140b4e (delta 0286eaffbe..e35a140b4e, plus the full docs at that commit)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_cd65f2542584
- Verdict: REVISE (S1, S2, S3, S4)
- Review checkout: detached scratch checkout at e35a140b4e; `git status --short` empty before and after
- First attempt: the same round on the Orca account failed on the usage limit; four Orca luna workers were stopped before any reply. No reply of that attempt is used.

## Slice S1

Verdict: REVISE

Summary: **[Certain]** Putaran kedua memperbaiki sebagian besar temuan S1. Masih ada celah pada cutover, idempotency lintas siklus, penguncian perpindahan planning group, dan retensi riwayat.

Round 1 findings of slice S1:

- S1-F1: fixed — `data.md:174–184` memasukkan unit WO yang memenuhi wo-signature BR30 ke dalam legacy set.
- S1-F2: fixed — `data.md:185–188` menghentikan API dan worker selama cutover.
- S1-F3: partly fixed — BR27 mendefinisikan penyelesaian legacy, tetapi penutupan endpoint lama belum lengkap.
- S1-F4: fixed — `flow.md:21–24` menggunakan lifecycle event terbaru, termasuk `EMPTY_ENDED`.
- S1-F5: fixed — `flow.md:29–32` mendefinisikan recovery empty confirmation di bawah EXCLUSIVE lock.
- S1-F6: partly fixed — `flow.md:108` melindungi unit asal dan tujuan, tetapi belum menjamin keanggotaan aktual setelah lock.
- S1-F7: fixed — `flow.md:62` menggunakan conditional update. AC20d mencakup parallel writers.
- S1-F8: fixed — D2 diterapkan melalui BR9, BR11, AC15b, dan pemisahan Draft PO berdasarkan item.
- S1-F9: fixed — D1 diterapkan melalui grouping supplier dan currency pada BR9, BR10, dan AC10b.
- S1-F10: fixed — `data.md:59` menyimpan snapshot Priority pada allocation.
- S1-F11: partly fixed — Perhitungan D4 diterapkan tanpa pro rata, tetapi AC23d bertentangan dengan BR16 dan A8.
- S1-F12: fixed — `flow.md:103–106` mendefinisikan perubahan allocation guard pada WO writers.
- S1-F13: fixed — `flow.md:60` mengembalikan WO ke DRAFT dan membersihkan approval snapshot.
- S1-F14: partly fixed — Unique index `maker_sign_off_id` mencegah approval ganda, tetapi replay lintas siklus dan retensi hasil belum lengkap.
- S1-F15: fixed — `flow.md:119–126` menetapkan supplier lock sebelum item lock pada approve.
- S1-F16: partly fixed — Draft core dan pembacaan lifecycle event menggunakan batch. WO approval primitive masih membutuhkan pembacaan per WO.
- S1-F17: fixed — `flow.md:270–274` menolak replace yang menghapus atau menurunkan Recommendation allocation.
- S1-F18: fixed — BR14, AC20e, dan AC44 membatasi konfirmasi kosong pada satu bulan.
- S1-F19: fixed — BR21 dan BR27 menetapkan pengecualian akses Kandidat WO untuk legacy.
- S1-F20: fixed — D5 diterapkan pada Actors, permission matrix, dan aturan API.
- S1-F21: fixed — D3 menetapkan system actor sebagai `created_by`, dengan Manager SC tercatat pada sign-off.
- S1-F22: fixed — BR19 dan AC35 mengizinkan revise under act-as sesuai D8.
- S1-F23: partly fixed — SOP decisions sudah tersedia, tetapi belum mencantumkan unique index baru pada `maker_sign_off_id`.
- S1-F24: fixed — Kedua referensi source yang dilaporkan telah diperbaiki.

Findings:

- id: S1-R2-F1
  severity: high
  rule: BR20, D12
  path: docs/modules/forecast/recommendation-approval/data.md:174
  evidence: Wo-signature BR23 mengizinkan maker revoke dengan WO tetap APPROVED. WO yang disetujui setelah `released_at`, kemudian maker sign-off dicabut, tidak masuk legacy set. Unit tersebut masuk alur baru dengan WO APPROVED. Primitive approval menolak status tersebut pada `rm-work-order.shared.ts:156`.
  fix: Definisikan transisi untuk WO APPROVED hasil migrasi yang masuk alur baru. Pertahankan snapshot dan riwayat persetujuan sebelumnya. Tambahkan migration test untuk skenario maker revoke.

- id: S1-R2-F2
  severity: high
  rule: D12, D14, BR3
  path: docs/modules/forecast/recommendation-approval/flow.md:108
  evidence: Planning group move mengambil unit lock sebelum item lock, tanpa pemeriksaan ulang unit asal. Dua transaksi dapat membaca asal A, lalu memindahkan item secara berurutan ke B dan C. Transaksi kedua tidak mengunci B, sehingga perubahan terhadap unit B yang sudah WAITING_APPROVAL dapat lolos. Perubahan planning group juga memengaruhi WO item tersebut pada beberapa bulan.
  fix: Kunci seluruh unit terdampak pada setiap periode. Setelah item lock diperoleh, resolusi ulang keanggotaan dan batalkan transaksi apabila lock set sudah tidak lengkap.

- id: S1-R2-F3
  severity: medium
  rule: BR14b
  path: docs/modules/forecast/recommendation-approval/flow.md:108
  evidence: Planning group move dan AC40 mengakhiri confirmation ketika tujuan CONFIRMED_EMPTY, tanpa syarat quantity positif. Pemindahan WO dengan quantity 0 tetap memenuhi definisi unit kosong pada BR14.
  fix: Akhiri confirmation hanya apabila unit tujuan memiliki WO dengan quantity di atas 0 setelah perpindahan. Tambahkan kasus quantity 0 pada AC40.

- id: S1-R2-F4
  severity: high
  rule: S11, BR6, BR14
  path: docs/modules/forecast/recommendation-approval/flow.md:85
  evidence: Submit hanya membawa fingerprint dan confirm empty tidak membawa identitas lifecycle. Submit yang berhasil, kemudian ditolak, dapat dikirim ulang saat REVISION_REQUIRED dengan fingerprint sama. Request lama tersebut membuat MAKER baru tanpa keputusan submit baru. Replay confirm empty juga dapat membuat confirmation baru setelah siklus EMPTY_ENDED.
  fix: Ikat submit dan confirm empty pada lifecycle version atau idempotency key yang persisten. Terapkan perlindungan yang sama pada `include_empty`.

- id: S1-R2-F5
  severity: medium
  rule: S11, BR12, AC16c
  path: docs/modules/forecast/recommendation-approval/flow.md:88
  evidence: BR12 dan AC16c menjanjikan stored result, tetapi replay membaca allocation yang masih ada. Setelah Draft PO dihapus, hasil replay kehilangan slug awal. Kondisi replay juga bertumpang tindih dengan kondisi stale request pada baris 82.
  fix: Simpan hasil approval awal dalam transaksi yang sama. Tetapkan prioritas pemeriksaan replay dan stale submission secara eksplisit.

- id: S1-R2-F6
  severity: high
  rule: BR8, BR14
  path: docs/modules/forecast/recommendation-approval/api.md:78
  evidence: Body approve menambahkan `maker_sign_off_id` untuk setiap unit. Unit kosong tidak memiliki MAKER. `flow.md:172` memeriksa identitas MAKER sebelum cabang empty, sedangkan langkah penulisan pada baris 189 membuat APPROVER dengan maker id.
  fix: Definisikan bentuk request khusus unit kosong. Pisahkan klasifikasi dan penulisan normal approval dari empty confirmation sebelum validasi MAKER.

- id: S1-R2-F7
  severity: medium
  rule: D11, BR22
  path: docs/modules/forecast/recommendation-approval/api.md:131
  evidence: Riwayat `DRAFT_PO_CREATED` bersumber dari allocation `created_at`. Replace menghapus dan membuat ulang allocation, sehingga timestamp historis dapat berubah. Penghapusan Draft PO menghilangkan sumber event tersebut. Riwayat WO juga menggunakan keanggotaan unit saat dibaca, yang dapat berubah setelah planning group move.
  fix: Simpan identitas unit dan waktu event ketika event terjadi. Pertahankan event pembuatan Draft PO setelah replace dan delete.

- id: S1-R2-F8
  severity: medium
  rule: BR16, D4
  path: docs/modules/forecast/recommendation-approval/README.md:197
  evidence: AC23d menjanjikan tidak ada Draft PO baru ketika quantity WO tetap. Untuk WO 100 kg dengan 40 kg cancelled, quantity tetap 100 kg menghasilkan Draft PO baru sebesar 40 kg menurut BR16 dan A8.
  fix: Batasi AC23d pada WO yang seluruh quantity-nya masih dialokasikan. Tambahkan pengujian quantity tetap setelah cancellation.

- id: S1-R2-F9
  severity: medium
  rule: BR27, D7
  path: docs/modules/forecast/recommendation-approval/flow.md:254
  evidence: Penutupan legacy hanya menyebut WO approve, correction, dan add-to-draft. Wo-signature BR26–BR27 menggunakan candidate-approve keys untuk approver sign dan revoke. API baris 147 hanya menolak kedua tindakan tersebut pada unit alur baru.
  fix: Terapkan pemeriksaan BR27 pada seluruh endpoint legacy yang menggunakan candidate keys, termasuk approver sign dan revoke.

- id: S1-R2-F10
  severity: high
  rule: BR11, BR26, BR28, D2
  path: docs/modules/forecast/recommendation-approval/flow.md:270
  evidence: Replace menjaga Recommendation allocation yang lama, tetapi belum melarang penambahan allocation legacy pada line yang sama. Purchase dapat mempertahankan allocation 30 kg dari Recommendation dan menambah allocation 20 kg dari WO legacy. Line tersebut memiliki dua allocation dan tetap memperoleh pengecualian BR26.
  fix: Tegakkan satu allocation per Recommendation line pada seluruh jalur perubahan Draft PO, termasuk replace.

- id: S1-R2-F11
  severity: medium
  rule: D09
  path: docs/modules/forecast/recommendation-approval/flow.md:191
  evidence: Desain masih menggunakan WO approval primitive untuk setiap WO positif. `rm-work-order.shared.ts:140–161` menjalankan period check, pembacaan WO, rate snapshot, dan approver snapshot per pemanggilan. Batch draft core tidak menghilangkan pembacaan tersebut.
  fix: Definisikan WO approval dalam batch dengan data yang sudah dibaca dan divalidasi di bawah lock.

- id: S1-R2-F12
  severity: low
  rule: D13
  path: docs/modules/forecast/recommendation-approval/README.md:271
  evidence: SOP decisions belum mencantumkan partial unique `maker_sign_off_id`. `data.md:173` masih menyebut tiga CHECK, sementara terdapat empat CHECK sign-off yang harus ditangani.
  fix: Selaraskan daftar unique indexes dan CHECK pada SOP decisions, data rules, serta migration notes.

- id: S1-R2-F13
  severity: medium
  rule: BR2, BR14
  path: docs/product-context.md:42
  evidence: Priority didefinisikan sebagai urutan angka yang diisi PPIC, padahal BR2 menetapkan enum dengan default NON_PRIORITY. Baris 44 juga menyebut PPIC mengonfirmasi kosong sebelum Manager SC, bertentangan dengan BR14.
  fix: Selaraskan kedua definisi dengan BR2 dan BR14.

- id: S1-R2-F14
  severity: low
  rule: BR20
  path: docs/modules/forecast/recommendation-approval/data.md:181
  evidence: BR20 dan A20 menyatakan legacy set dan release time disimpan dalam satu transaksi. Backfill General WO baru berjalan setelah transaksi Migration B selesai.
  fix: Selaraskan aturan cutover dengan batas transaksi aktual. Tetapkan keberhasilan backfill lengkap sebagai syarat aktivasi API baru.

- id: S1-R2-F15
  severity: low
  rule: D14
  path: docs/modules/forecast/recommendation-approval/flow.md:138
  evidence: Global lock order menetapkan supplier sebelum PO, tetapi daftar lock Draft PO replace melewatkan supplier lock.
  fix: Cantumkan supplier lock pada urutan replace sesuai kontrak `lockPurchaseOrder`.

Coverage: Seluruh 24 temuan S1 putaran pertama, Dispositions, keputusan D1–D8, serta delta data model, state computation, migration, cutover, allocation, dan history.

Limitations: Review terbatas pada delta dan source yang diizinkan. Identitas commit tidak diverifikasi melalui Git. Migrasi dan race conditions belum diverifikasi secara empiris karena review berada pada tahap DESIGN. Tidak ada file yang diubah dan tidak ada test atau gate yang dijalankan.
## Slice S2

Verdict: REVISE
Summary: [Certain] Mayoritas temuan ronde 1 sudah diperbaiki. Risiko masih terbuka pada idempotensi, urutan lock, konversi pembatalan alokasi, dan pemrosesan bulk.

Round 1 findings of slice S2:
- S2-F1: fixed — BR9 dan BR10 menggunakan supplier serta currency sebagai grouping key.
- S2-F2: partly fixed — Supplier dikunci sebelum item, tetapi perubahan supplier selama pengambilan lock belum ditangani.
- S2-F3: fixed — Submit membaca ulang preferred supplier setelah item lock.
- S2-F4: partly fixed — `maker_sign_off_id` mencegah duplikasi lintas siklus, tetapi hasil request awal belum disimpan.
- S2-F5: fixed — APPROVER dan WO approval ditulis sebelum Draft PO dan allocation.
- S2-F6: fixed — D2 diterapkan melalui pemisahan Draft PO untuk item yang sama.
- S2-F7: fixed — Priority disimpan sebagai snapshot pada allocation.
- S2-F8: fixed — Pengecualian BR26 diterapkan pada kedua sisi pemeriksaan.
- S2-F9: fixed — BR28 melarang penghapusan atau pengurangan allocation Recommendation melalui replace.
- S2-F10: partly fixed — `findMergeDrafts` mengecualikan Draft PO Recommendation, tetapi replace masih memiliki celah pencampuran.
- S2-F11: fixed — BR16 menggunakan allocated − cancelled sesuai D4.
- S2-F12: partly fixed — Perhitungan open quantity sudah mengikuti satuan PO line, tetapi konversi cancellation allocation belum ditangani.
- S2-F13: fixed — Revise menggunakan PO lock dan menetapkan perilaku ketika koreksi QC membuka kembali line.
- S2-F14: fixed — Revise mengembalikan status WO ke DRAFT dan writer guard mengikuti batas BR16.
- S2-F15: fixed — D3 menggunakan system actor sebagai `created_by` serta mempertahankan separation of duties Purchase.
- S2-F16: fixed — Replace dan delete mengambil unit lock lama dan baru sebelum PO lock.
- S2-F17: partly fixed — Batas transaksi ditetapkan, tetapi operasi database per Draft PO tetap bertambah mengikuti jumlah slot.
- S2-F18: fixed — Dialog mendukung pemilihan beberapa bulan sesuai D6.
- S2-F19: partly fixed — Checkbox dan perubahan preview ditangani, tetapi kontrak approve untuk unit kosong belum lengkap.
- S2-F20: fixed — `PO_ALLOCATED` hanya dicatat saat commercial approval.
- S2-F21: fixed — AC36 menguji correction request, draft delete, dan revise.
- S2-F22: fixed — Revise diizinkan dalam act-as sesuai D8.
- S2-F23: partly fixed — Referensi Codebase findings dan BR21b diperbaiki, tetapi referensi BR5 masih keliru.

Findings:
- id: S2-R2-F1
  severity: high
  rule: S11, BR12, A17
  path: docs/modules/forecast/recommendation-approval/flow.md:77–94
  evidence: Bulk approve berhasil untuk unit A dan melewati unit B karena supplier belum tersedia. Respons hilang. Setelah supplier B diperbaiki, pengiriman ulang request dapat menyetujui B dan membuat Draft PO baru. Selain itu, penghapusan Draft PO A mengubah hasil replay. Keduanya bertentangan dengan hasil tersimpan yang dijanjikan BR12 dan AC16c.
  fix: Simpan identitas request, request hash, dan hasil lengkap dalam transaksi approval. Pertahankan `maker_sign_off_id` sebagai perlindungan terhadap keputusan lintas siklus.

- id: S2-R2-F2
  severity: high
  rule: D14
  path: docs/modules/forecast/recommendation-approval/flow.md:119–132
  evidence: Approve membaca supplier S1 untuk item X sebelum memperoleh item lock. Preferred supplier kemudian berubah menjadi S2 dalam kategori yang sama. Approve memperoleh lock X, membaca S2, lalu membutuhkan supplier lock S2. Draft create lain dapat memegang lock S2 dan menunggu X. Urutan tersebut kembali menghasilkan deadlock.
  fix: Validasi ulang kumpulan supplier setelah item lock. Jika terdapat supplier di luar kumpulan yang dikunci, ulangi transaksi dengan kumpulan lock baru.

- id: S2-R2-F3
  severity: high
  rule: BR16, D4, S4-1 BR6–BR8
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1634–1643
  evidence: Cancellation membandingkan jumlah pembatalan PO line dengan allocation cancellation tanpa konversi satuan. Contoh, allocation 200 PCS pada line 2 ROLL dengan faktor 100 PCS/ROLL. Pembatalan 1 ROLL memerlukan pengurangan allocation sebesar 100 PCS. Baris 1680 menyimpan `cancel_qty` langsung pada allocation. Batas revisi dan quantity pembelian berikutnya dapat menjadi salah.
  fix: Gunakan faktor konversi yang tersimpan pada PO line untuk validasi cancellation. Tambahkan acceptance criterion revisi setelah pembatalan PO dengan satuan berbeda.

- id: S2-R2-F4
  severity: medium
  rule: D09, S22
  path: docs/modules/forecast/recommendation-approval/flow.md:199–205
  evidence: Sebanyak 200 unit dengan WO item yang sama dapat menghasilkan 200 Draft PO untuk satu supplier dan satu currency. Desain menjalankan write step per slot. Jumlah operasi database tetap bertambah menurut jumlah slot, dan rumus batas slot tidak mencakup pemisahan akibat D2.
  fix: Siapkan identitas seluruh Draft PO dan line sebelum penulisan. Gunakan batch insert lintas slot dan tetapkan batas slot yang mencakup duplikasi item.

- id: S2-R2-F5
  severity: medium
  rule: BR8, A15, AC43
  path: docs/modules/forecast/recommendation-approval/api.md:71
  evidence: `GET units` hanya menyediakan `months`, `limit`, dan `truncated`. Jika satu bulan memiliki 201 unit siap, 200 unit yang sudah diproses dapat tetap memenuhi batas hasil query. Unit terakhir tidak memiliki mekanisme pagination atau filter stage untuk dijangkau melalui tindakan berikutnya.
  fix: Terapkan filter stage atau pagination sebelum limit. Uji tindakan kedua hingga seluruh 201 unit selesai.

- id: S2-R2-F6
  severity: medium
  rule: BR8, BR14, AC9
  path: docs/modules/forecast/recommendation-approval/api.md:78
  evidence: Request approve mencantumkan `maker_sign_off_id` untuk setiap unit. Unit kosong tidak memiliki MAKER sign-off menurut BR14. Kontrak belum mendefinisikan nilai yang sah untuk unit kosong.
  fix: Definisikan bentuk request unit kosong dan nonkosong secara eksplisit. Validasi keduanya menggunakan klasifikasi server.

- id: S2-R2-F7
  severity: medium
  rule: BR16, D4, A8
  path: docs/modules/forecast/recommendation-approval/README.md:197
  evidence: AC23d mengharapkan tidak ada Draft PO baru ketika quantity WO tetap. Jika WO 100 kg memiliki allocation 100 kg dan cancellation 40 kg, D4 mewajibkan Draft PO baru sebesar 40 kg.
  fix: Tambahkan kondisi bahwa seluruh quantity WO masih teralokasi pada AC23d. Tambahkan kasus quantity tetap setelah cancellation.

- id: S2-R2-F8
  severity: medium
  rule: BR22, D11
  path: docs/modules/forecast/recommendation-approval/api.md:132
  evidence: Event `DRAFT_PO_CREATED` berasal dari `created_at` allocation. Replace menghapus dan membuat ulang allocation menurut `data.md:148–151`. Penghapusan Draft PO juga menghilangkan allocation. Akibatnya, waktu pembuatan historis dapat berubah atau event pembuatan dapat hilang.
  fix: Pertahankan waktu dan referensi pembuatan asli melalui replace. Gunakan sumber riwayat yang tetap tersedia setelah Draft PO dihapus.

- id: S2-R2-F9
  severity: medium
  rule: A16, BR26, BR28
  path: docs/modules/forecast/recommendation-approval/flow.md:267–274
  evidence: Replace hanya menolak allocation baru dari WO new-flow dan perubahan allocation Recommendation. Request replace masih dapat menambahkan allocation legacy pada line Recommendation. Ini bertentangan dengan A16 dan memperluas pengecualian BR26 terhadap quantity legacy pada line tersebut.
  fix: Terapkan larangan penambahan allocation legacy melalui replace pada Draft PO Recommendation.

- id: S2-R2-F10
  severity: medium
  rule: BR27, D7
  path: docs/modules/forecast/recommendation-approval/api.md:159–161
  evidence: Kandidat WO dapat dibuka menggunakan candidate key lama. Supplier lookup yang diperlukan untuk "Tambah ke PO" masih membutuhkan `purchase:po:<category>:read`. Pemegang candidate key tanpa read key dapat membuka tindakan, tetapi gagal memuat supplier.
  fix: Selaraskan permission supplier lookup untuk alur legacy dengan BR27 dan pertahankan pemeriksaan kategori.

- id: S2-R2-F11
  severity: medium
  rule: BR2, BR14
  path: docs/product-context.md:42–44
  evidence: Definisi Priority menggunakan urutan angka, sedangkan BR2 menetapkan enum `PRIORITY` dan `NON_PRIORITY`. Definisi Confirmed Empty juga menambahkan konfirmasi PPIC, sedangkan BR14 hanya membutuhkan konfirmasi Manager SC.
  fix: Selaraskan kedua definisi dengan BR2 dan BR14.

- id: S2-R2-F12
  severity: low
  rule: "-"
  path: docs/modules/forecast/recommendation-approval/README.md:130
  evidence: BR5 masih menunjuk `candidates.service.ts:197-205`. Validasi preferred supplier berada pada baris 186–193.
  fix: Perbaiki referensi tersebut.

Coverage: Delta ronde 2 commit `e35a140b4e`, seluruh disposisi S2, penerapan D1–D8, transaksi approve, grouping, snapshot Priority, idempotensi, replace, cancellation, revision, draft deletion, dan commercial approval.

Limitations: SHA diperoleh dari informasi review yang diberikan. Tidak ada verifikasi SHA melalui git, perubahan file, pengujian, atau gate yang dijalankan.
## Slice S3

Verdict: REVISE

Summary: **[Certain]** Sebagian besar temuan S3 telah diperbaiki. Kontrak idempotensi, bulk approve unit kosong, pemeriksaan fingerprint, dan penutupan akses legacy masih memerlukan perbaikan.

Round 1 findings of slice S3:

- S3-F1: partly fixed — `maker_sign_off_id` membedakan siklus approval, tetapi penyimpanan request hash dan hasil transaksi belum tersedia.
- S3-F2: fixed — `api.md:31–36` menerapkan permission quantity sesuai D5.
- S3-F3: fixed — A13 menetapkan cakupan seluruh scope bagi kedua key baru.
- S3-F4: fixed — `api.md:72` dan AB7 mewajibkan pemeriksaan keanggotaan WO setelah lock.
- S3-F5: fixed — BR9 dan BR10 menerapkan grouping berdasarkan supplier dan currency tanpa mengubah master price.
- S3-F6: fixed — BR10 dan AC37 menerapkan system actor sesuai D3.
- S3-F7: partly fixed — Urutan lock diperluas, tetapi tabel lock replace belum konsisten dengan urutan global.
- S3-F8: fixed — `api.md:152` menggunakan map `recommendation_lines` pada level PO.
- S3-F9: partly fixed — BR27 menetapkan pengecualian legacy, tetapi endpoint `approvers` belum tercakup.
- S3-F10: partly fixed — Guard khusus tab tersedia, tetapi pilihan kategori pengguna legacy belum mengikuti scope permission.
- S3-F11: partly fixed — Enam key dan kondisi penutupan telah ditetapkan. Seluruh route yang memakai key tersebut belum tercakup.
- S3-F12: fixed — `api.md:50–55` menetapkan provisioning melalui editor RBAC.
- S3-F13: partly fixed — Bentuk response dan enum tersedia, tetapi beberapa response belum konsisten dengan tindakan dan kebutuhan UI.
- S3-F14: partly fixed — UI mengirim fingerprint, sign-off ID, dan `include_empty`. Kontrak unit kosong masih bertentangan dengan BR14.
- S3-F15: fixed — `api.md:121–122` dan blocking matrix mencakup supplier yang hilang ketika approve.
- S3-F16: partly fixed — Batas unit, WO, body, dan rate tersedia. Mekanisme membaca sisa unit siap dan response 413 belum lengkap.
- S3-F17: partly fixed — `logActivities` dan penyimpanan reason lengkap tersedia. Penulisan Draft PO masih dilakukan per slot.
- S3-F18: fixed — A19 memasukkan WO yang telah teralokasi penuh dalam total Kandidat WO.
- S3-F19: partly fixed — Matriks endpoint baru dan AC35 tersedia. Pengujian perubahan akses legacy masih belum lengkap.
- S3-F20: fixed — BR19, API, dan permission matrix mengizinkan revise dalam act-as sesuai D8.
- S3-F21: fixed — D2, D4, serta sumber dan pilihan desain owner A12 telah dicatat.
- S3-F22: partly fixed — Referensi self-approval dan `ConflictError` diperbaiki. Referensi BR5 masih menunjuk baris lama.

Findings:

- id: S3-R2-F1
  severity: high
  rule: S11, T08, BR12
  path: docs/modules/forecast/recommendation-approval/flow.md:77
  evidence: S11 mewajibkan idempotency key, request hash, dan hasil pertama. Approve dengan sign-off ID yang sama tetapi grouping berbeda dapat menghasilkan `ALREADY_APPROVED`. Penghapusan Draft PO juga mengubah hasil replay pada baris 89–91. Selain itu, submit lama dapat mengajukan kembali unit yang telah ditolak apabila fingerprint tetap sama.
  fix: Pertahankan sign-off ID sebagai identitas siklus. Simpan idempotency key, request hash, scope actor, dan hasil transaksi. Uji perubahan payload serta replay lintas siklus.

- id: S3-R2-F2
  severity: high
  rule: BR7, BR12, S10
  path: docs/modules/forecast/recommendation-approval/api.md:171
  evidence: Kontrak `SIGN_OFF_STALE` membandingkan fingerprint request dengan fingerprint server. Ketentuan eksplisit untuk membandingkan fingerprint server dengan snapshot MAKER telah dihapus dari flow. Setelah perubahan konten dan reload, fingerprint request dapat sama dengan server meskipun MAKER menandatangani konten sebelumnya.
  fix: Wajibkan kesamaan fingerprint request, konten server, dan snapshot MAKER saat approve. Tetapkan pemeriksaan reject secara terpisah agar pemulihan unit stale tetap tersedia.

- id: S3-R2-F3
  severity: high
  rule: H01, BR14, AC9
  path: docs/modules/forecast/recommendation-approval/api.md:78
  evidence: Setiap elemen `units[]` membawa `maker_sign_off_id`. Unit kosong tidak memiliki MAKER menurut BR14. Klasifikasi pada `flow.md:172` juga memeriksa ID MAKER sebelum pengecualian unit kosong. UI pada `ui.md:289` mengambil unit siap saja untuk approve-all.
  fix: Definisikan bentuk request khusus unit kosong dan lewati pemeriksaan MAKER untuk bentuk tersebut. Tetapkan cara UI memasukkan unit kosong ke preview dan approve.

- id: S3-R2-F4
  severity: medium
  rule: S01, S05, BR21, BR27, D7
  path: docs/modules/forecast/recommendation-approval/api.md:155
  evidence: Endpoint `approvers` hilang dari tabel perubahan. `candidates.route.ts:52–54` masih menggunakan purchase read key. `add-to-draft` menggunakan purchase write key pada baris 58, 65, dan 72. Route approver sign dan revoke juga memakai candidate-approve pada `sign-off.route.ts:19–20`. Selain itu, AC27c membatasi tindakan pada unit legacy yang belum selesai, sedangkan flow hanya menetapkan pemeriksaan penutupan secara global.
  fix: Tetapkan key, scope kategori, dan kondisi penutupan setiap endpoint legacy. Cakup route approver, grant RBAC, dan pilihan kategori UI dalam chore retirement. Uji akses langsung, 401, 403, serta penolakan terhadap unit legacy yang selesai.

- id: S3-R2-F5
  severity: medium
  rule: S05, OWASP API1
  path: docs/modules/forecast/recommendation-approval/api.md:39
  evidence: Pemeriksaan scope berjalan setelah resolusi unit. Pemegang `forecast:rm:read` tanpa akses Prodev dapat menerima 403 untuk Projection yang ada dan 404 untuk ID yang tidak ada.
  fix: Periksa permission scope sebelum resolusi ID atau gunakan response out-of-scope yang konsisten dengan S05.

- id: S3-R2-F6
  severity: medium
  rule: D14
  path: docs/modules/forecast/recommendation-approval/flow.md:138
  evidence: Urutan global mewajibkan supplier row lock sebelum PO row lock. Baris Draft PO replace mencantumkan urutan 1, 2, 4, 5, 7 dan melewatkan lock nomor 3.
  fix: Selaraskan tabel replace dengan urutan global. Tetapkan seluruh writer yang memengaruhi pemeriksaan revise melalui writer audit.

- id: S3-R2-F7
  severity: medium
  rule: H01, BR8, BR22
  path: docs/modules/forecast/recommendation-approval/api.md:108
  evidence: Response revise menjanjikan sign-off ID baru, sedangkan revise hanya mengakhiri dua sign-off. Response `draft-pos` dan approve tidak menetapkan kategori PO yang dibutuhkan UI untuk memeriksa permission link pada `ui.md:208`.
  fix: Pisahkan response submit dan revise. Lengkapi DTO paginasi, kategori PO, detail cause, dan aturan count replay untuk setiap bulk action.

- id: S3-R2-F8
  severity: medium
  rule: D10, S06, S15, S22, AC43
  path: docs/modules/forecast/recommendation-approval/api.md:71
  evidence: GET units membatasi 200 unit dari seluruh stage. Sebanyak 200 unit selesai dapat memenuhi hasil sebelum unit siap terbaca. Mempersempit bulan juga tidak membantu jika satu bulan memiliki lebih dari 200 unit. Batas 64 KiB belum memiliki response 413.
  fix: Sediakan pagination atau filter ready pada server. Dokumentasikan response 413 dan 429, serta uji batas request dan kelanjutan approve-all.

- id: S3-R2-F9
  severity: medium
  rule: H01, BR8
  path: docs/modules/forecast/recommendation-approval/api.md:190
  evidence: Kalimat tersebut menyatakan seluruh error menjadi `cause` per unit dalam bulk request. Error autentikasi, act-as, duplicate unit, batch terlalu besar, dan rate limit berlaku terhadap seluruh request.
  fix: Bedakan error request dengan error klasifikasi unit. Tetapkan status HTTP dan jaminan tidak ada perubahan untuk request yang ditolak secara keseluruhan.

- id: S3-R2-F10
  severity: medium
  rule: D09, S02, BR25
  path: docs/modules/forecast/recommendation-approval/flow.md:202
  evidence: Draft core melakukan write step untuk setiap slot. Jumlah slot bertambah mengikuti jumlah WO, supplier, dan pemisahan item. Klaim bahwa jumlah query tidak bergantung pada jumlah baris belum terpenuhi. Activity log juga ditempatkan dalam transaksi pada baris 194 dan dalam controller pada baris 70.
  fix: Tetapkan batch insert dokumen dan alokasi lintas slot. Selaraskan lokasi activity log dengan S02 dan pertahankan perubahan domain dalam transaksi.

- id: S3-R2-F11
  severity: medium
  rule: BR22, S17
  path: docs/modules/forecast/recommendation-approval/api.md:132
  evidence: Event `DRAFT_PO_CREATED` menggunakan `created_at` alokasi. Replace menghapus dan menulis ulang alokasi, sedangkan delete menghilangkannya. Riwayat pembuatan dapat berubah waktu atau hilang.
  fix: Simpan atau baca fakta pembuatan Draft PO dari sumber historis yang bertahan setelah replace dan delete.

- id: S3-R2-F12
  severity: medium
  rule: BR16, D4
  path: docs/modules/forecast/recommendation-approval/README.md:198
  evidence: AC23d menyatakan quantity WO yang tidak berubah selalu menghasilkan nol Draft PO baru. WO 100 kg dengan 40 kg dibatalkan harus menghasilkan Draft PO baru 40 kg sesuai Q35 dan A8.
  fix: Tambahkan kondisi bahwa seluruh quantity WO masih teralokasi pada AC23d. Uji quantity tetap setelah pembatalan secara terpisah.

- id: S3-R2-F13
  severity: medium
  rule: S01, BR24
  path: docs/modules/forecast/recommendation-approval/ui.md:389
  evidence: Permission matrix memberi tindakan unfinalize kepada pemegang `forecast:rm:finalize`. Route sebenarnya menggunakan `forecast:rm:unfinalize` pada `rm-forecast.route.ts:155–162`.
  fix: Gunakan `forecast:rm:unfinalize` untuk owner blocker dan permission matrix pembukaan periode.

- id: S3-R2-F14
  severity: low
  rule: BR2, BR14
  path: docs/product-context.md:42
  evidence: Priority dijelaskan sebagai urutan angka, sedangkan BR2 menggunakan enum `PRIORITY` dan `NON_PRIORITY`. Baris 44 memberi PPIC tanggung jawab konfirmasi kosong, padahal BR14 menetapkannya kepada Manager SC.
  fix: Selaraskan kedua definisi dengan enum dan aktor yang telah disetujui.

- id: S3-R2-F15
  severity: low
  rule: -
  path: docs/modules/forecast/recommendation-approval/README.md:130
  evidence: BR5 masih merujuk `candidates.service.ts:197-205`. Temuan S3-F22 menetapkan referensi `186-193`, yang sudah diperbaiki pada bagian lain.
  fix: Selaraskan referensi BR5 dengan koreksi tersebut.

Coverage: Delta S3, 22 temuan putaran pertama, penerapan D1–D8, kontrak API, permission registry, route legacy, blocking matrix, replay, AB1–AB11, serta konsumen endpoint pada UI.

Limitations: SHA tidak diverifikasi secara independen karena Git dilarang. Kelengkapan writer audit belum dibuktikan pada desain. Review dilakukan dengan akses baca saja tanpa menjalankan test atau gate.
## Slice S4

Verdict: REVISE

Summary: [Certain] Sebagian besar temuan putaran pertama telah diperbaiki. Masih ada masalah pada keamanan pengiriman ulang, persetujuan massal, akses layar, dan konsistensi riwayat.

Round 1 findings of slice S4:

- S4-F1: partly fixed — Identitas pengajuan sudah ditambahkan, tetapi hasil awal persetujuan belum disimpan.
- S4-F2: fixed — Guard dan pemilihan kategori Kandidat WO sudah dipisahkan dari guard Purchase.
- S4-F3: fixed — Kontrol dan endpoint persetujuan WO lama dibatasi berdasarkan `flow`.
- S4-F4: partly fixed — Checkbox konfirmasi kosong tersedia, tetapi seleksi persetujuan belum mencakup unit kosong dan DRAFT.
- S4-F5: fixed — Filter multi-bulan tersedia sesuai D6.
- S4-F6: partly fixed — Fingerprint, sign-off ID, dan `empty` tersedia, tetapi kontrak sign-off ID untuk unit kosong belum jelas.
- S4-F7: partly fixed — Popover menampilkan seluruh penghambat, tetapi beberapa kondisi belum memiliki alasan dan tindakan yang lengkap.
- S4-F8: fixed — Manager SC dapat menolak menggunakan fingerprint terbaru setelah reload.
- S4-F9: fixed — Komputasi stage menggunakan kejadian terakhir, termasuk `EMPTY_ENDED`.
- S4-F10: fixed — Permission kuantitas, Priority, dan persetujuan dipisahkan sesuai D5.
- S4-F11: partly fixed — Sheet mencakup seluruh Projection, tetapi akses awal ke Sheet belum dijamin.
- S4-F12: fixed — BR27 menetapkan pengecualian dan penutupan akses legacy sesuai D7.
- S4-F13: partly fixed — WO yang teralokasi penuh masuk dalam total. Perlakuan terhadap WO yang sedang direvisi belum ditetapkan.
- S4-F14: fixed — Slug, label draft tanpa nomor, dan permission tautan sudah ditentukan.
- S4-F15: partly fixed — Jenis kejadian diperluas, tetapi riwayat pembuatan Draft PO dapat hilang.
- S4-F16: fixed — Satu alokasi per baris dan perhitungan kuantitas revisi mengikuti D2 dan D4.
- S4-F17: fixed — Priority historis disimpan pada alokasi.
- S4-F18: fixed — System actor menjadi pembuat Draft PO sesuai D3.
- S4-F19: fixed — Revise diizinkan saat act-as sesuai D8.
- S4-F20: fixed — Pemilik penghambat memiliki sumber atau penanda keputusan desain. Supplier juga dapat memblokir Setujui.
- S4-F21: partly fixed — Hierarki aksi Prodev dan Discontinue sudah ditentukan, tetapi aksi pada stage APPROVED masih kontradiktif.
- S4-F22: fixed — Print PDF tetap tersedia untuk CONFIRMED_EMPTY meskipun tabel kosong.
- S4-F23: partly fixed — Penguncian berdasarkan stage diperbaiki, tetapi kontrol reset dan discard belum mencakup batas alokasi.
- S4-F24: partly fixed — Batas 200 unit ditangani, tetapi pengambilan unit berikutnya belum dijamin.
- S4-F25: partly fixed — Penanganan hasil tidak pasti dan kegagalan refetch tersedia. Pengiriman ulang lintas siklus belum aman.
- S4-F26: fixed — Ukuran halaman RM dan Discontinue sudah dibedakan.
- S4-F27: fixed — Teks pratinjau tanda tangan dan nama peran diperbaiki.
- S4-F28: fixed — Tabel SOP decisions tersedia pada README.

Findings:

- id: S4-R2-F1
  severity: high
  rule: BR12, S11, DS-M07, AC16c
  path: docs/modules/forecast/recommendation-approval/flow.md:77–92
  evidence: Persetujuan massal menyetujui unit A dan melewati B karena supplier belum tersedia. Respons hilang. Supplier B kemudian dilengkapi. Kirim Ulang dapat menyetujui B dan membuat Draft PO tambahan. Hasil awal tidak disimpan.
  fix: Simpan identitas permintaan, hash payload, dan hasil lengkap persetujuan dalam transaksi yang sama. Kembalikan hasil tersebut saat replay.

- id: S4-R2-F2
  severity: high
  rule: S11, DS-M07
  path: docs/modules/forecast/recommendation-approval/flow.md:85–86
  evidence: Submit hanya membawa fingerprint. Konfirmasi kosong tidak memiliki identitas siklus. Setelah pengajuan ditolak tanpa perubahan isi, pengiriman ulang Submit lama dapat membuat pengajuan baru. Risiko serupa berlaku setelah unit kosong dikonfirmasi, diisi, lalu dikosongkan kembali.
  fix: Ikat kedua tindakan ke identitas permintaan dan siklus unit. Tambahkan acceptance criteria untuk pengiriman ulang setelah perubahan siklus.

- id: S4-R2-F3
  severity: medium
  rule: BR8, BR14, AC9
  path: docs/modules/forecast/recommendation-approval/ui.md:187–189, 288–291
  evidence: Setujui mengambil unit Menunggu Approval, sedangkan Setujui Semua yang Siap mengambil unit Siap. Checkbox konfirmasi kosong hanya muncul apabila payload sudah memuat unit kosong. AC9 membutuhkan unit kosong dan DRAFT dalam permintaan yang sama. `api.md:78` juga belum menetapkan apakah `maker_sign_off_id` boleh null.
  fix: Tetapkan seleksi lintas stage, penyertaan unit kosong, serta payload unit tanpa MAKER aktif.

- id: S4-R2-F4
  severity: medium
  rule: BR8, AC43
  path: docs/modules/forecast/recommendation-approval/api.md:71, 84–89
  evidence: GET units mengembalikan maksimal 200 unit tanpa filter stage atau cursor. Apabila respons memuat 200 unit selesai, unit siap berikutnya dapat tidak terjangkau. Batas 2.000 WO juga dapat menolak satu unit besar tanpa alternatif pemrosesan.
  fix: Definisikan pengambilan batch unit siap berikutnya. Tetapkan penanganan unit yang melampaui batas WO tanpa membagi persetujuan satu unit.

- id: S4-R2-F5
  severity: medium
  rule: BR8, BR9, D6
  path: docs/modules/forecast/recommendation-approval/ui.md:184
  evidence: Perubahan filter bulan membaca kembali seluruh unit siap. Desain belum membedakan perubahan cakupan Setujui untuk unit terpilih dan Setujui Semua yang Siap.
  fix: Pertahankan seleksi eksplisit pada persetujuan terpilih. Tampilkan dan konfirmasikan perubahan cakupan sebelum menjalankan preview.

- id: S4-R2-F6
  severity: medium
  rule: BR1, FS01
  path: docs/modules/forecast/recommendation-approval/api.md:50–55
  evidence: Provisioning Manager SC hanya menetapkan `forecast:rm:approve`. Seluruh pintu masuk Sheet masih membutuhkan permission pembacaan layar sesuai `ui.md:86–88`. Guard RM pada `apps/web/src/app/(application)/forecast/rm.tsx:29` juga mensyaratkan `forecast:rm:read`.
  fix: Tetapkan permission pembacaan minimum untuk membuka Recommendation dan Sheet pada provisioning Manager SC.

- id: S4-R2-F7
  severity: medium
  rule: BR21, BR27, D7
  path: docs/modules/forecast/recommendation-approval/ui.md:31
  evidence: Category picker membuka tiga kategori bagi seluruh pemegang candidate key lama. API pada `api.md:159` tetap membatasi akses per kategori. Pemegang candidate key tanpa purchase read key juga dapat membuka tab, tetapi lookup supplier untuk Tambah ke PO masih membutuhkan purchase read key.
  fix: Batasi kategori dan aksi legacy berdasarkan permission endpoint terkait. Pastikan alur Tambah ke PO tetap dapat diselesaikan.

- id: S4-R2-F8
  severity: medium
  rule: BR22, BR25
  path: docs/modules/forecast/recommendation-approval/api.md:130–136
  evidence: `DRAFT_PO_CREATED` bersumber dari alokasi aktif. Setelah Draft PO dihapus, sumber kejadian pembuatannya hilang. `PO_ALLOCATED` juga dicatat saat persetujuan komersial, tetapi tidak masuk daftar kejadian riwayat.
  fix: Pertahankan kejadian pembuatan dari snapshot audit setelah penghapusan. Sertakan kejadian alokasi dalam riwayat unit.

- id: S4-R2-F9
  severity: medium
  rule: BR16, BR21, D4
  path: docs/modules/forecast/recommendation-approval/ui.md:307
  evidence: Total Kandidat WO menggunakan WO berstatus APPROVED. BR16 mengembalikan WO ke DRAFT dengan alokasi tetap tersimpan. Desain belum menjamin bahwa total pembelian yang sudah dialokasikan tetap terlihat selama revisi.
  fix: Tentukan cakupan agregasi alokasi secara independen dari status WO saat ini.

- id: S4-R2-F10
  severity: medium
  rule: BR24, DS-G05, DS-W03
  path: docs/modules/forecast/recommendation-approval/ui.md:293–297
  evidence: Alasan tombol bulk belum mencakup kondisi pengguna memilih unit tanpa unit kosong yang memenuhi syarat. Tabel penghambat juga belum memetakan seluruh cause yang diperkenalkan pada `api.md:114–115`.
  fix: Lengkapi pemetaan penyebab, pemilik, tindakan, dan alasan tombol nonaktif untuk seluruh hasil yang dapat diterima layar.

- id: S4-R2-F11
  severity: medium
  rule: BR16, BR24, AC23c
  path: docs/modules/forecast/recommendation-approval/ui.md:30
  evidence: Helper penguncian membuka edit saat REVISION_REQUIRED. BR16 melarang reset dan discard pada WO yang masih memiliki alokasi, tetapi desain kontrol layar belum menetapkan kondisi khusus tersebut.
  fix: Nonaktifkan reset dan discard saat alokasi masih ada. Tampilkan alasan pada kontrol terkait.

- id: S4-R2-F12
  severity: medium
  rule: FD05, BR21
  path: docs/modules/forecast/recommendation-approval/ui.md:34
  evidence: Daftar invalidasi setelah mutasi mencakup Recommendation, Sheet, serta PO list dan detail. Query Kandidat WO tidak disebut, padahal approve dan revise mengubah total pembeliannya.
  fix: Sertakan query Kandidat WO dalam invalidasi setelah mutasi yang memengaruhi total pembelian.

- id: S4-R2-F13
  severity: medium
  rule: BR2, BR14
  path: docs/product-context.md:42–44
  evidence: Priority didefinisikan sebagai urutan angka kecil lebih dahulu, sedangkan BR2 menetapkan dua nilai enum. Confirmed Empty menyebut PPIC melakukan konfirmasi sebelum Manager SC menyetujui, bertentangan dengan BR14.
  fix: Definisikan Priority sebagai PRIORITY atau NON_PRIORITY. Definisikan Confirmed Empty sebagai konfirmasi Manager SC tanpa pengajuan PPIC.

- id: S4-R2-F14
  severity: low
  rule: DS-B01, BR7
  path: docs/modules/forecast/recommendation-approval/ui.md:29
  evidence: Tabel keputusan menyatakan Setujui sebagai primary action pada WAITING_APPROVAL dan APPROVED. Tabel elemen pada baris 120 hanya mengizinkan Setujui pada WAITING_APPROVAL.
  fix: Selaraskan hierarki aksi APPROVED dengan Mulai Revisi.

Coverage: Seluruh 28 temuan S4 putaran pertama, disposisi D1–D8, delta terkait layar Recommendation, Kandidat WO, grouping preview, bulk actions, riwayat, print, permission, blocking indicators, dan acceptance criteria yang terdampak. Q30 tetap dipenuhi. D1–D8 telah dicatat sebagai aturan bisnis dan tidak dibuka kembali.

Limitations: Review terbatas pada delta dan konteks perbaikan yang diizinkan. Identitas commit mengikuti informasi pengguna. Tidak ada file yang diubah, perintah git, test, atau gate yang dijalankan.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding below is ACCEPTED for the doc author to fix. No finding of this round changes an approved
business rule, so no user question is needed (L022). Each fix stays inside the README rules and D1–D8 of r1.
The orchestrator spot-checked S3-R2-F13 (`rm-forecast.route.ts:156-157` uses `forecast:rm:unfinalize`). The doc
author checks every other cited path:line before the fix. A claim that does not hold is reported back with
evidence and stays open (L207). Duplicates across slices share one fix.

### Fix directions (inside the approved rules)

- R1 Replay and lifecycle identity (S1-R2-F4, S1-R2-F5, S2-R2-F1, S3-R2-F1, S4-R2-F1, S4-R2-F2, S1-F14, S2-F4,
  S3-F1, S4-F1): every signed mutation (submit, approve, reject, confirm-empty, revise) carries an
  `idempotency_key` (rule S11). Store the key, a request hash, and the first result in one table. A replay with the
  same key and hash returns the stored result. The same key with another hash returns 409. A new dialog open gets a
  new key. Each unit request also carries the lifecycle token it saw (the revision or sign-off id), so an old request
  cannot act on a later cycle. The stored result keeps the Draft PO slugs even after a delete.
- R2 Empty units in approve (S1-R2-F6, S2-R2-F6, S3-R2-F3, S4-R2-F3, S2-F19, S3-F14, S4-F4, S4-F6): define the
  per-unit body as a discriminated shape: a unit with WO qty > 0 carries `maker_sign_off_id`; an empty unit carries
  the empty marker and its fingerprint only. Order the classification so the empty branch runs first.
- R3 Legacy set (S1-R2-F1, S1-R2-F14, S1-R2-F9, S3-R2-F4, S1-F3, S3-F9, S3-F11): the legacy membership is per unit,
  fixed at release (user decision "periode lama tetap alur lama"). A WO approved later in a legacy unit, or a unit
  whose maker was revoked later, stays legacy until D7 closes it. Write the legacy set and the release time in one
  step; run the backfill inside it or before it. Close every old path at D7: approve, correction, add-to-draft,
  the `approvers` read, and the approver sign and revoke routes.
- R4 Concurrency (S1-R2-F2, S1-R2-F3, S2-R2-F2, S1-R2-F15, S3-R2-F6, S1-F6, S2-F2, S3-F7): re-read the source unit
  after its lock and retry or refuse on a change. A move ends the empty confirmation only when the moved WO has
  qty > 0. Lock the supplier, then re-read the preferred supplier under the item lock; on a change, refuse with
  a stale cause. Add the supplier lock to the replace lock list in the global order.
- R5 Allocation cancellation units (S2-R2-F3, S2-F12): convert the PO line cancel qty to the allocation unit with
  the line conversion factor before the compare and the subtract. Add an AC with 200 PCS on a 2 ROLL line.
- R6 Batch writes (S1-R2-F11, S2-R2-F4, S3-R2-F10, S1-F16, S2-F17, S3-F17): batch the WO approval reads and the
  Draft PO writes (createMany or one unnest insert per table), with a fixed query count per action. State the
  bounds that keep one transaction small.
- R7 List reads (S2-R2-F5, S3-R2-F8, S4-R2-F4, S4-R2-F5, S3-F16, S4-F24): add a stage filter and cursor paging to
  GET units, so the approve dialog reads only ready units. Define the 413 for a unit above the WO bound. The
  approve-all scope comes from a server query, not from the loaded page.
- R8 Revision math (S1-R2-F8, S2-R2-F7, S3-R2-F12, S1-F11): AC23d follows D4 and A8. WO 100 kg, 40 kg cancelled,
  qty unchanged → the next approve creates 40 kg. Fix AC23d; check every other AC with D4.
- R9 History (S1-R2-F7, S2-R2-F8, S3-R2-F11, S4-R2-F8, S4-F15): write each lifecycle event (DRAFT_PO_CREATED,
  PO_ALLOCATED, and the others) as an append-only event row at the time it happens. Replace and delete do not
  change those rows. History reads the event rows.
- R10 Replace (S1-R2-F10, S2-R2-F9, S2-F10): a replace on a Recommendation line refuses any new allocation from
  a legacy WO (A16).
- R11 Access (S2-R2-F10, S4-R2-F7, S4-R2-F6, S3-R2-F5, S3-F10, S3-F19): the old Kandidat WO "Tambah ke PO" keeps
  its existing need of `purchase:po:<category>:read`; the category picker shows only the categories the user can
  read. Manager SC provisioning names `forecast:rm:read` with `forecast:rm:approve`. Check the scope before the
  unit lookup, so a missing unit and a forbidden unit give the same answer.
- R12 Screens (S4-R2-F9, S4-R2-F10, S4-R2-F11, S4-R2-F12, S4-R2-F14, S3-R2-F7, S3-R2-F9, S3-R2-F13, S4-F7, S4-F11,
  S4-F13, S4-F21, S4-F23): Kandidat WO totals count each WO with an allocation, also when it is DRAFT in a revision.
  Map every cause of api.md to a blocking row. Disable reset and discard on a WO with an allocation, with the reason.
  Invalidate the Kandidat WO query after approve and revise. Make the Setujui stages consistent. Fix the revise
  and draft-pos responses (PO category for the link check). Split request-level errors from per-unit causes. Fix
  the unfinalize key.
- R13 Text (S1-R2-F12, S1-R2-F13, S2-R2-F11, S2-R2-F12, S3-R2-F14, S3-R2-F15, S4-R2-F13, S3-R2-F2, S1-F23, S2-F23,
  S3-F22): product-context.md: Priority is the enum PRIORITY or NON_PRIORITY with default NON_PRIORITY;
  Confirmed Empty is a Manager SC confirmation only. BR5 cites `candidates.service.ts:186-193`. List the partial
  unique index and all four sign-off CHECKs in SOP decisions. Restore the SIGN_OFF_STALE compare of the server
  fingerprint against the MAKER snapshot.
