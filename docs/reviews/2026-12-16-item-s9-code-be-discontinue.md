Reviewer: codex:gpt-6-luna, effort low (user, start bundle 2026-12-16), cli `codex exec -s read-only`, detached review checkouts; `git status --short` empty after each round.

# be-discontinue CODE r1 (reviewed 9d61d8d39)
## Slice bd1
Verdict: REVISE  
Summary: [Certain] Perhitungan konversi resep dan filter anchor lama sesuai aturan yang diperiksa. Namun, `resetAnchor` menghapus anchor berdasarkan ID yang dikirim tanpa memastikan ID itu milik FG Discontinue; ini memungkinkan pengguna berizin menghapus anchor item lain.

Findings:
- id: F1
  severity: high
  rule: S05
  path: apps/api/src/modules/application/forecast/discontinue/discontinue.service.ts:138
  evidence: `deleteMany` hanya memfilter `item_id`, bulan, dan tahun. Pemanggil dapat mengirim ID item apa pun; jika item tersebut memiliki anchor, endpoint menghapusnya tanpa validasi tipe FG atau status DISCONTINUE. Ini melewati pemeriksaan yang dilakukan `saveAnchor` di baris 112.
  fix: Validasi item sebagai FG Discontinue sebelum penghapusan, dan kembalikan 404 jika tidak memenuhi syarat. Tambahkan kasus layanan atau rute untuk ID item RM, FG ACTIVE, dan ID tidak dikenal.

## Slice bd2
Verdict: REVISE  
Summary: **[Likely]** Ada temuan medium pada aktivitas log: nama FG dalam deskripsi anchor diambil dari hasil layanan tanpa pembersihan karakter kontrol. Tes untuk tiga berkas route belum dapat dieksekusi karena dependensi S9a, jadi cakupan route saya nilai dari isi tes.

Findings:
- id: F1
  severity: medium
  rule: S26
  path: apps/api/src/modules/application/forecast/discontinue/discontinue.controller.ts:26
  evidence: `result.sku` dan `result.anchor?.sku` dimasukkan langsung ke deskripsi `logActivity`; SKU berasal dari data item dan dapat berisi karakter kontrol. Aturan S26 mensyaratkan karakter kontrol dibuang dari setiap log controller yang mencatat nilai pengguna.
  fix: Bersihkan karakter kontrol dari SKU sebelum menyusun deskripsi aktivitas, termasuk pada semua log di controller yang sama.

## Slice bd3
Verdict: REVISE  
Summary: [Certain] Alur simpan memakai transaksi, idempotensi, filter baris lama, dan lock yang sesuai urutan desain. Cakupan yang ditinjau belum memenuhi pemeriksaan T09 untuk membuktikan jumlah query tidak bertambah saat jumlah baris meningkat.

Findings:
- id: F1
  severity: low
  rule: T09
  path: apps/api/src/test/forecast/discontinue/material-work-order.service.test.ts:37
  evidence: Tes service memeriksa hasil simpan, replay, dan perubahan data, tetapi tidak membandingkan jumlah statement untuk input kecil dan besar. T09 mensyaratkan pemeriksaan jumlah statement untuk variasi ukuran input.
  fix: Tambahkan tes jumlah statement untuk simpan dengan sedikit dan banyak baris, lalu pastikan jenis baris dan cabang pemrosesannya tercakup.

## Slice bd4
Verdict: REVISE  
Summary: [Certain] Saya menemukan satu celah batas ekspor: hitungan kandidat tidak membatasi jumlah Work Order yang dibaca setelahnya. Jika satu bulan memiliki lebih dari 50.000 Work Order item, daftar material menolak hasilnya, tetapi ekspor ALL tetap bisa berakhir dengan 400 setelah membaca baris hingga batas internal. Perilaku ini tidak konsisten dengan AB4 dan S18.

Findings:
- id: F1
  severity: medium
  rule: S18, S22
  path: apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:395
  evidence: Ekspor ALL memeriksa batas lewat `countMaterialCandidates`, lalu memanggil `loadMaterialRows` pada baris 396. Hitungan kandidat menghitung gabungan item dari resep dan Work Order, tetapi `loadMaterialRows` juga menolak jika jumlah Work Order saja melebihi `REPORT_MAX_ROWS` pada baris 73–80. Jadi, jika terdapat lebih dari 50.000 Work Order item sementara jumlah kandidat unik tetap paling banyak 50.000 karena sebagian besar Work Order memiliki item yang sama dengan resep, ekspor melewati pemeriksaan batas lalu gagal dengan 400 saat membaca Work Order. Input ini mungkin memerlukan ketidakkonsistenan data, tetapi tetap mungkin pada skema saat ini.
  fix: Pastikan hitungan kandidat dan pembacaan laporan menerapkan batas yang sama pada jumlah baris. Pertimbangkan menghitung batas gabungan tanpa bergantung pada banyaknya Work Order mentah, atau batasi laporan berdasarkan jumlah Work Order dan samakan batas tersebut pada pemeriksaan awal.

## Dispositions
| Slice | Finding | Disposition |
|---|---|---|
| bd1 | F1 (high, S05) | accepted — resetAnchor validates the FG item (FG type, DISCONTINUE, not in Trash) before the delete and answers 404 otherwise, as saveAnchor does |
| bd2 | F1 (medium, S26) | accepted — strip control characters from every user-derived value in the controller's activity log descriptions |
| bd3 | F1 (low, T09) | accepted — statement-count test for a small and a large Work Order save |
| bd4 | F1 (medium, S18, S22) | accepted — the ALL export pre-check applies the same bound as the reads (count the Work Orders too, or one shared bound), so an export fails before reading |

# be-discontinue CODE r2 (reviewed f5fab9f63)
## Slice bd1
Verdict: REVISE
Summary: [Certain] Temuan bd1 yang diterima sudah diperbaiki: reset memvalidasi FG Discontinue sebelum menghapus anchor, dan tes mencakup ID RM, FG ACTIVE, Trash, serta ID tidak dikenal. Temuan bd2–bd4 juga sudah ditangani, tetapi tes baru untuk hitungan batas ekspor ALL melewatkan kasus ketika Work Order melebihi batas sementara jumlah anchor lebih kecil.

Findings:
- id: F1
  severity: medium
  rule: S18, S22
  path: apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:389
  evidence: `countMaterialReadRows` hanya menghitung anchor yang memenuhi syarat BR1, sedangkan `loadMaterialRows` membaca dan membatasi semua anchor milik FG Discontinue pada periode itu, termasuk anchor FG yang tidak lagi memiliki baris resep terhitung. Jika jumlah anchor mentah melebihi `maxRows` tetapi jumlah anchor BR1 dan Work Order tidak, pemeriksaan awal lolos; pembacaan kemudian mengambil `maxRows + 1` baris dan melempar 400. Ini mengulangi ketidaksesuaian pra-pemeriksaan dan pembacaan yang hendak dicegah temuan bd4.
  fix: Selaraskan hitungan anchor pra-pemeriksaan dengan filter `loadMaterialRows`, atau ubah query pembacaan agar hanya mengambil anchor BR1 yang dihitung. Tambahkan tes dengan lebih dari batas anchor mentah yang tidak lolos BR1.
- id: F2
  severity low
  rule: T09
  path: apps/api/src/test/forecast/discontinue/material-work-order.service.test.ts:295
  evidence: `countSaveStatements` memanggil `spyOn(pg.Client.prototype, "query")`, lalu memulihkan spy hanya setelah `saveWorkOrders` sukses. Jika simpan melempar, `spyRestore()` tidak berjalan dan spy tertinggal untuk tes selanjutnya.
  fix: Pulihkan spy dalam blok `finally`, termasuk ketika `saveWorkOrders` gagal.

## Slice bd2
Verdict: REVISE  
Summary: [Certain] Tiga temuan bd2 yang diterima sudah diperbaiki: SKU FG, SKU anchor, dan ID reset dibersihkan sebelum masuk ke deskripsi log. Temuan bd1, bd3, dan bd4 juga memiliki perubahan serta tes yang sesuai; delta menambahkan satu celah batas pada pemeriksaan jumlah baris untuk ekspor.

Findings:
- id: F1
  severity: medium
  rule: S18, S22
  path: apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:397
  evidence: `countMaterialReadRows` menghitung `MAX(jumlah anchor, jumlah Work Order)`, tetapi `loadMaterialRows` membaca dan membatasi kedua kelompok secara terpisah hingga `maxRows`. Bulan dengan 40.000 anchor dan 40.000 Work Order menghasilkan pemeriksaan 40.000, lalu membaca 80.000 baris mentah sebelum gabungan material diproses; pemeriksaan awal tidak menjamin beban baca sesuai batas laporan.
  fix: Batasi jumlah baris mentah gabungan dengan `anchors + work_orders` dan tolak ekspor sebelum pemanggilan `loadMaterialRows` jika jumlah itu melewati batas.
- id: F2
  severity: medium
  rule: T09
  path: apps/api/src/test/forecast/discontinue/material-work-order.service.test.ts:297
  evidence: Tes membandingkan jumlah pemanggilan `pg.Client.prototype.query`, tetapi memanggil `spy.mockRestore()` hanya setelah `saveWorkOrders` selesai. Jika penyimpanan gagal, spy tetap terpasang dan dapat mencemari tes berikutnya.
  fix: Pulihkan spy dalam blok `finally` agar pemulihan selalu terjadi, termasuk saat penyimpanan melempar error.

## Slice bd3
Verdict: REVISE  
Summary: [Certain] Temuan bd3 sudah ditangani: tes baru membandingkan jumlah query database untuk penyimpanan 1 dan 25 baris Work Order. [Certain] Delta menambahkan celah pada ekspor SELECTED: jumlah ID terpilih dibatasi, tetapi hasil CSV dapat melampaui batas setelah filter.

Findings:
- id: F1
  severity: medium
  rule: S18, S22
  path: apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:420
  evidence: Untuk SELECTED, pemeriksaan awal membatasi `selected_ids.length` dan jumlah baris mentah anchor/Work Order secara terpisah. Dua jumlah mentah yang masing-masing di bawah batas dapat menghasilkan lebih banyak dari `maxRows` kandidat unik setelah digabung. `loadMaterialRows` lalu membaca hasilnya dan kode merender semua baris terpilih tanpa memeriksa `rows.length`; akibatnya ekspor dapat menghasilkan lebih dari batas laporan.
  fix: Pastikan batas ekspor SELECTED berlaku pada jumlah baris yang akan dirender. Hitung kandidat terpilih sebelum membaca atau menolak hasil terpilih yang melebihi batas sebelum membangun CSV.

## Slice bd4
Verdict: APPROVED
Summary: [Certain] Temuan bd4 sudah diperbaiki: hitungan sumber yang membatasi pembacaan anchor dan Work Order kini diperiksa sebelum `loadMaterialRows`. Diff juga menambahkan tes yang memastikan ekspor ditolak sebelum pembacaan saat jumlah anchor melampaui batas.

Findings:
- Tidak ada.

## Dispositions
| Slice | Finding | Disposition |
|---|---|---|
| bd1 | F1 (medium) | accepted — merged with bd2 F1: one pre-check whose anchor filter equals the loadMaterialRows filter and whose bound is anchors + Work Orders (sum) |
| bd1 | F2 (low) | accepted — restore the query spy in `finally` (same as bd2 F2) |
| bd2 | F1 (medium) | accepted — see bd1 F1 |
| bd2 | F2 (medium) | accepted — see bd1 F2 |
| bd3 | F1 (medium) | to verify — accept only if a test shows a SELECTED export can render more rows than the cap; otherwise reject with that test as evidence |
| bd4 | – | APPROVED |
Author note: anchor pre-count already uses the read filter (BR1, DISCONTINUE_FG_WHERE), read unchanged; bd3 F1 not reproducible, test 'bd3 F1 (code review r2)' is the evidence.

## Round 3 (delta f5fab9f63..088825400)
### Slice bd1
Verdict: APPROVED
Summary: [Certain] Delta putaran ini memperbaiki temuan bd1 yang diterima: batas baca kini menjumlahkan baris anchor dan Work Order, dan spy dipulihkan dalam `finally`. Tes baru mencakup anchor yang gagal BR1, jumlah gabungan yang melampaui batas, dan ekspor SELECTED; saya tidak menemukan cacat baru pada delta.

Findings:
- Tidak ada.

### Slice bd2
Verdict: APPROVED  
Summary: [Certain] Temuan bd2 yang diterima sudah diperbaiki: hitungan batas memakai jumlah anchor dan Work Order yang dibaca, dan tes spy memulihkannya melalui `finally`. Delta tidak menambah cacat yang terlihat; tes SELECTED mendukung penolakan temuan bd3.

Findings:
- Tidak ada.

### Slice bd3
Verdict: APPROVED  
Summary: [Certain] Temuan bd1, bd2, dan bd3 yang diterima sudah diperbaiki. Delta menjumlahkan baris sumber yang dibaca sebelum ekspor, menjaga filter anchor BR1, dan memulihkan spy dalam `finally`; tes SELECTED menunjukkan batas terpilih sesuai dengan jumlah baris yang dirender.

Findings:
- Tidak ada.


# be-discontinue CODE r3 (reviewed 088825400): APPROVED in all slices. Change since: orchestrator found sign-off.routes.test.ts act-as approver case failing (FORBIDDEN, not ACT_AS_BLOCKED) after the S9a merge; the test setup now gives the acted-as account one candidate-approve key; middleware unchanged.
## Round 4 (delta 088825400..7bbbade67, test only)
Verdict: APPROVED  
Summary: [Certain] Perubahan delta memperbaiki fixture act-as dengan memberi akun yang diwakili izin kandidat-approve yang diperlukan route. Tes kini dapat mencapai `forbidActAs` dan memeriksa `ACT_AS_BLOCKED` pada kedua endpoint.

Findings:
- Tidak ada.

