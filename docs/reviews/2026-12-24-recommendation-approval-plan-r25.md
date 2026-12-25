# PLAN review r25 — Recommendation approval

- Reviewed commit: 7c685d9a01 (delta 60de76a9ec..7c685d9a01)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_6095e57d06ec)
- Verdict: P1 REVISE h1 m2 l1; P2 REVISE m1; P3 REVISE h1 m3; P4 REVISE h1 m3 l1
- Round: 25; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 7c685d9a01; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Aturan pembulatan baru masih dapat membuat penutupan penuh ditolak ketika satu alokasi hanya terisi sebagian. T79 dan T80 juga memakai ekspektasi payload yang berbeda untuk penutupan penuh. Graf 92 tugas memiliki 143 dependensi, tanpa siklus atau dependensi antartrek paralel.

Round 24 findings now in this slice:
- P1-R24-F1, P3-R24-F1, P4-R24-F1: fixed — G11 kini menetapkan `cancelled_qty` 0,01 kg per alokasi, membagi `cancelled_line_qty` menjadi 0,01/0,01/0,00, dan memeriksa kedua kolom setelah baca ulang. F1 mencatat kasus tambahan.
- P1-R24-F2: partly fixed — T64, T79, dan T80 menyepakati payload kosong untuk kasus 5. Fixture kasus 1 masih bertentangan dengan aturan yang sama.
- P1-R24-F3, P3-R24-F4: fixed — M79-5 menguji kembali batas `active_line_qty` saat penutupan dan memeriksa respons atau reservasi tersimpan.
- P3-R24-F2: fixed — T15 menetapkan urutan `created_at, id`. T43 memakai urutan yang sama dan membuktikan WO mana yang menerima pembatalan.
- P3-R24-F3: fixed — G12 kini menguji pembatalan parsial 100 PCS dari alokasi dan mengharapkan 422 ketika batas bawah nol dihapus.
- P4-R24-F2: partly fixed — T80 mencakup kedua jalur input pada kasus 5. Jalur untuk menampilkan hasil setelah dialog menutup masih belum ditetapkan.
- P4-R24-F3, P4-R24-F5: fixed — T47 memeriksa ulang identitas unit sebelum memakai hasil closure guard, menambah tes dengan barrier, dan mencatat kedua berkas basis sebagai baca-saja.
- P4-R24-F4: fixed — T80 memasang tab Kandidat WO melalui router dan memeriksa permintaan ulang untuk kategori serta periode yang sama setelah approve dan revise.
- PU1: fixed — T78 membuktikan replay di check 4 untuk unit bersama. T12 membuktikan rollback dan pembacaan ulang setelah `P2002` untuk unit berbeda.
- PU2: fixed — T74 menetapkan titik tunggu dan T78 memutasi kedua lookup. `flow.md:188–193` menetapkan bahwa item save yang mempertahankan planning group melewati unit lock.
- PU3: fixed — T77 memeriksa kotak tanda tangan grup utama A dan entri approver yang tetap terlihat dari unit B.
- PS: partly fixed — Graf dan urutan merge lulus pemeriksaan. Fixture lintas trek dan tabel ownership masih memiliki ketidaksesuaian di bawah.

Findings:
- id: P1-R25-F1
  severity: high
  rule: design, BR29, D13
  path: docs/modules/forecast/recommendation-approval/flow.md:525
  evidence: Ambil baris 0,02 unit dengan rasio 10 kg per unit, alokasi 0,03/0,08/0,09 kg, dan penerimaan 0,01 unit. Penutupan sisa 0,01 unit mengisi alokasi pertama sebesar 0,003 unit dan alokasi kedua sebesar 0,007 unit. Metode sisa terbesar membagikan 0,00 dan 0,01 unit. Bagian kedua tetap tunduk pada aturan parsial, tetapi 0,01 unit setara dengan 0,10 kg dan melampaui alokasi 0,08 kg. Aturan tersebut dapat menghasilkan 422 untuk penutupan yang dijamin BR29.
  fix: Tetapkan cara menyimpan bagian alokasi yang terisi sebagian tanpa melampaui kapasitasnya. Tambahkan kasus ini ke T43 dan T79. Buktikan respons sukses, kedua kolom alokasi, total pembatalan baris, dan reservasi yang tersisa.

- id: P1-R25-F2
  severity: medium
  rule: BR29, RA3, L268
  path: docs/plans/2026-12-24-recommendation-approval.md:198
  evidence: Kasus 1 menutup seluruh 2 ROLL. Fixture T79 mengirim 1 ROLL pada alokasi dan 1 ROLL pada manual. T64 dan `ui.md:377` mewajibkan `allocation_cancellations: []` dan `manual_cancel_qty: 0` untuk setiap penutupan penuh. T80 mengharuskan payload dialog sama persis dengan fixture T79, sehingga implementasi yang mengikuti RA3 akan gagal pada kasus 1.
  fix: Selaraskan setiap payload penutupan penuh di fixture dengan RA3. Pertahankan asersi pembagian 1 ROLL dan 1 ROLL pada form. Tambahkan kontrol parsial untuk membuktikan pengiriman bucket dalam satuan baris dan selaraskan bukti AC23i.

- id: P1-R25-F3
  severity: medium
  rule: AC62, L217, L268
  path: docs/plans/2026-12-24-recommendation-approval.md:199
  evidence: T80 mengharuskan dialog menampilkan kuantitas ketiga alokasi setelah kasus 5 sukses. `cancel-dialog.tsx:176–185` menutup dialog saat sukses. Pada reload AC62, `cancel-dialog.tsx:72–83,199–206` membangun ulang form hanya dari baris dengan `open_qty > 0`, sehingga baris yang sudah ditutup juga hilang. T64 menetapkan reload, tetapi belum menetapkan tampilan kuantitas pembatalan yang diwajibkan AC62.
  fix: Tetapkan di T64 tampilan kuantitas pembatalan setelah reload AC62, termasuk saat sisa baris nol. Untuk sukses biasa, arahkan T80 ke tampilan yang menerima data setelah dialog menutup. Pertahankan asersi kedua kolom alokasi di T79.

- id: P1-R25-F4
  severity: low
  rule: N14, N16
  path: docs/plans/2026-12-24-recommendation-approval.md:515
  evidence: T15 menambah `ALLOCATION_STABLE_ORDER` dan memakainya pada query alokasi `resolveDetail`. Baris ownership `be-basis` dan tabel Shared files hanya menyebut mapping alokasi `resolveDetail`. Keduanya belum mencatat perubahan query atau pemilik konstanta yang dipakai T43.
  fix: Tambahkan query alokasi dan konstanta ke seam T15 pada kedua tabel. Nyatakan bahwa be-cancel memakai konstanta tersebut saat mengubah `cancelPurchaseOrder`.

Coverage: Seluruh plan dan delta, dengan pemeriksaan mendalam T1–T23, T68–T89, dan T90. Pemeriksaan meliputi kontrak, migrasi dua fase, basis, fork, dependency graph, ownership, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, matriks AC/AB/BR, rehearsal, GitHub, dan QA.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Sumber dump produksi masih `PENDING` di N2.
## Slice P2

Verdict: REVISE  
Summary: **[Certain]** T31 sudah merangkai alur Prodev yang diminta, tetapi memeriksa `EMPTY_ENDED` setelah panggilan `confirm-empty` berikutnya. Jalur pemulihan pada panggilan itu dapat menutupi kegagalan restore untuk mengakhiri konfirmasi.

Round 24 findings now in this slice:
- P2-R24-F1: partly fixed — T31 menambahkan Trash, `confirm-empty`, discard dengan versi lama, dan restore. Bukti `EMPTY_ENDED` masih diperiksa setelah aksi berikutnya.
- PU1: fixed — T78 membuktikan replay di check 4 untuk permintaan dengan unit yang sama. T12 mempertahankan rollback dan read-back `P2002` untuk permintaan tanpa unit bersama.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong saat planning group tetap. T25 mengujinya dengan lock yang ditahan, sesuai skenario T30 dan T74.
- PU3: fixed — T77 mengambil kotak tanda tangan dari grup utama dan entri approver dari WO yang tampil, termasuk unit B.
- PS: fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan edge antartrek paralel. Empat referensi ke nomor lebih tinggi tercatat di N14.

Findings:
- id: P2-R25-F1
  severity: medium
  rule: BR14b, AC40g, L268
  path: docs/plans/2026-12-24-recommendation-approval.md:150
  evidence: T31 menempatkan pengakhiran konfirmasi pada `confirm-empty` berikutnya. `flow.md:179` mewajibkan `restoreItem` mengakhiri konfirmasi saat WO positif kembali. Jika restore hanya mengembalikan WO, unit sudah terbaca DRAFT menurut `flow.md:19`. Pemulihan pada panggilan berikutnya kemudian dapat menyimpan `EMPTY_ENDED` sesuai `flow.md:32–35`, sehingga tes tetap lulus.
  fix: Periksa baris konfirmasi yang sama segera setelah `restoreItem` selesai, sebelum aksi bertanda tangan berikutnya. Pastikan `ended_at` terisi, `end_reason` bernilai `EMPTY_ENDED`, dan WO kembali ke konten unit. Uji pemulihan konfirmasi yang masih aktif pada fixture terpisah.

Coverage: Seluruh plan dan delta, dengan pemeriksaan mendalam T24–T34 terhadap dokumen modul, disposisi terdahulu, kode sumber terkait, serta pemetaan AC, AB, dan BR. Pemeriksaan struktur mencakup Fork SHA, kepemilikan fungsi, urutan merge, bukti integrasi, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, `team:whoami`, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P3

Verdict: REVISE  
Summary: **[Certain]** Aturan penutupan yang baru dapat menolak pembatalan penuh ketika alokasi terakhir hanya terisi sebagian. Aturan kapasitas amend dan fixture T79–T80 juga perlu diselaraskan sebelum eksekusi.

Round 24 findings now in this slice:

- P1-R24-F1: fixed — T43 dan T79 memeriksa kedua kolom alokasi, total baris, dan sisa reservasi untuk kasus G11.
- P1-R24-F2: fixed — T64 menghapus entri alokasi nol dari payload. T79 dan T80 memakai split kosong untuk kedua jalur input kasus 5.
- P1-R24-F3: fixed — M79-5 menerapkan kembali batas `active_line_qty` pada penutupan dan memeriksa respons atau reservasi tersimpan.
- P3-R24-F1: fixed — R28 kini mengizinkan pasangan `0.01/0.01/0.00` unit dan `0.01` kg per alokasi pada G11.
- P3-R24-F2: fixed — T15 menetapkan `created_at, id`. T43 memeriksa bahwa detail PO dan pembatalan memilih alokasi pertama yang sama.
- P3-R24-F3: partly fixed — G12 menambah pembatalan parsial 100 PCS, tetapi T92 masih mengharapkan penutupan 150 PCS gagal saat batas bawah nol dihapus.
- P3-R24-F4: fixed — T79 menjalankan M79-5 secara terpisah dari mutasi konversi satuan.
- P4-R24-F1: fixed — T79 membaca ulang kedua kolom. T80 merender respons penutupan dari fixture yang sama.
- P4-R24-F2: fixed — T80 kini memasukkan kasus 5 pada jalur input manual dan jalur “Batalkan sisa”.
- PU1: fixed — `flow.md:124–126` menetapkan replay pada check 4 untuk permintaan yang berbagi unit. T12 mempertahankan read-back setelah `P2002`.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan lock unit kosong saat planning group tetap, sesuai skenario T30 dan T74.
- PU3: fixed — T77 memeriksa kotak tanda tangan grup utama A dan entri approver WO unit B yang masih terbuka.
- PS: partly fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan edge antartrek paralel. Empat dependensi ke nomor lebih tinggi sesuai N14. Fixture penutupan masih memberi instruksi yang bertentangan.

Findings:

- id: P3-R25-F1  
  severity: high  
  rule: design, BR29, R28, Q-R23a  
  path: docs/modules/forecast/recommendation-approval/flow.md:525  
  evidence: Baris 0,02 unit pada rasio 6 kg per unit dapat memiliki tiga alokasi berurutan sebesar 0,02, 0,05, dan 0,05 kg. Setelah 0,01 unit diterima, penutupan sisa 0,01 unit mengisi alokasi pertama sebesar 0,02 kg dan alokasi kedua sebesar 0,04 kg. Metode sisa terbesar memberi alokasi kedua bagian tersimpan 0,01 unit. Aturan parsial lalu mengonversinya menjadi 0,06 kg, melampaui batas 0,05 kg, sehingga penutupan ditolak. G11 hanya menguji penutupan yang mengisi semua alokasi secara penuh.  
  fix: Tetapkan cara menyimpan bagian alokasi terakhir yang terisi sebagian saat penutupan. Pertahankan jumlah bagian dalam satuan baris dan batas alokasi dalam satuan item. Tambahkan skenario ini ke T43 dan T92 dengan asersi kedua kolom serta reservasi yang tersisa.

- id: P3-R25-F2  
  severity: medium  
  rule: BR29, RA1  
  path: docs/plans/2026-12-24-recommendation-approval.md:162  
  evidence: Untuk dua alokasi tertutup pada G11, `allocated_qty` dan `cancelled_qty` adalah 0,01 kg. Bagian `cancelled_line_qty` sebesar 0,01 unit setara dengan 0,015 kg. Rumus kapasitas T43 membulatkan nilai itu ke atas menjadi 0,02 kg dan menghasilkan kapasitas −0,01 kg. T43 sekaligus menetapkan kapasitas nol. Jika kapasitas negatif ikut dijumlahkan, amend dapat menolak pengurangan yang masih dapat ditampung alokasi lain. Tes amend yang direncanakan hanya memakai pembatalan eksak di bawah nilai tersimpan.  
  fix: Tetapkan kapasitas minimum nol sebelum menjumlahkannya. Uji alokasi G11 yang bagiannya dibulatkan ke atas bersama alokasi lain yang masih dapat menampung seluruh pengurangan.

- id: P3-R25-F3  
  severity: medium  
  rule: RA3, BR29, PL2  
  path: docs/plans/2026-12-24-recommendation-approval.md:198  
  evidence: Kasus 1 T79 membatalkan seluruh sisa 2 ROLL, tetapi fixture mengharapkan payload dengan 1 ROLL pada entri alokasi dan 1 ROLL pada bucket manual. `ui.md:377` mewajibkan split kosong pada semua penutupan. T80 membandingkan payload dialog dengan fixture itu secara persis. Mutasi T80 yang mengharapkan kasus 1 mengirim 100 juga bergantung pada payload lama.  
  fix: Pertahankan asersi tampilan bucket 1+1 dan gunakan split kosong untuk payload penutupan kasus 1. Uji pengiriman bucket dalam satuan baris pada langkah parsial terpisah dan arahkan mutasi satuan ke langkah itu.

- id: P3-R25-F4  
  severity: medium  
  rule: RA4, T13, L009  
  path: docs/plans/2026-12-24-recommendation-approval.md:211  
  evidence: T92 mengharapkan mutasi yang menghapus batas bawah nol menolak pembatalan 150 dan 100 PCS. Pembatalan 150 PCS menutup seluruh sisa dan melewati batas manual menurut T43. Hanya pembatalan parsial 100 PCS yang harus berubah menjadi 422. Mutasi G11 juga memprediksi total 0,00 untuk pembulatan biasa. Pembulatan *half up* atas tiga bagian 0,00666… menghasilkan total 0,03.  
  fix: Tetapkan RED G12 pada pembatalan parsial 100 PCS saja. Untuk G11, sebutkan operasi mutasinya dan hasil RED yang sesuai dengan operasi tersebut.

Coverage: Plan dan delta `7c685d9a01`, semua slice dan disposisi ronde 24, serta T35–T46 dan T92 secara mendalam. Pemeriksaan mencakup pemetaan AC/AB/BR, perubahan basis yang dipakai kedua trek, ownership fungsi, urutan merge, bukti integrasi, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Ketersediaan dump produksi belum diverifikasi.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Aturan pembulatan baru dapat menolak penutupan PO yang sah atau mencatat pembatalan melebihi alokasi. Fixture T79–T80 juga bertentangan dengan payload T64, dan uji race T47 memasang barrier sebelum identitas unit asal dibaca.

Round 24 findings now in this slice:

- P1-R24-F1, P3-R24-F1, P4-R24-F1: fixed — T79 memeriksa kedua kolom tersimpan dan sisa reservasi untuk G11. Kasus berbeda, saat alokasi terakhir hanya terisi sebagian, masih gagal pada F1.
- P1-R24-F2, P4-R24-F2: partly fixed — T64 menyaring entri nol dan T80 mencakup kedua jalur kasus 5. Payload kasus penutupan lainnya dan bukti render masih perlu diperbaiki.
- P1-R24-F3, P3-R24-F4: fixed — M79-5 menerapkan batas `active_line_qty` pada penutupan dan memeriksa respons atau nilai yang tersimpan.
- P3-R24-F2: fixed — T15 menetapkan urutan `created_at, id` sebelum fork. T43 memakai urutan yang sama dan memeriksa WO yang menerima pembatalan.
- P4-R24-F3: partly fixed — T47 memvalidasi ulang identitas sebelum memakai hasil closure guard. Barrier yang ditulis belum memastikan transaksi pertama membawa identitas lama.
- P4-R24-F4: fixed — T80 memasang tab lewat router dan memeriksa request ulang dengan kategori dan periode yang sama setelah approve dan revise.
- P4-R24-F5: fixed — T47 dan baris ownership `be-legacy` memasukkan `sign-off-content.shared.ts` sebagai target mutasi di salinan terpisah.
- PS: partly fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan edge antartrek paralel. Ownership untuk berkas tambahan T80 belum lengkap.

Findings:

- id: P4-R25-F1  
  severity: high  
  rule: design, BR29, R28  
  path: docs/modules/forecast/recommendation-approval/flow.md:525  
  evidence: Ambil baris 0,02 unit dengan rasio 5 kg per unit dan empat alokasi berurutan sebesar 0,01, 0,01, 0,04, dan 0,04 kg. Setelah penerimaan 0,01 unit, penutupan 0,01 unit mengisi tiga alokasi pertama sebesar 0,002, 0,002, dan 0,006 unit. Metode sisa terbesar memberi satu sen kuantitas kepada alokasi ketiga. Alokasi itu masih parsial, sehingga 0,01 unit tersimpan dikonversi menjadi 0,05 kg dan melampaui batasnya 0,04 kg. Aturan pada baris 532–533 akan menolak penutupan atau menyimpan nilai yang melanggar batas.  
  fix: Batasi pembulatan untuk alokasi yang hanya terisi sebagian. Pastikan jumlah pembagian tersimpan tetap sesuai dengan bagian alokasi. Tambahkan kasus penerimaan parsial ini ke T43, T79, dan T80.

- id: P4-R25-F2  
  severity: medium  
  rule: RA3, BR29, L268  
  path: docs/plans/2026-12-24-recommendation-approval.md:198  
  evidence: T64 mewajibkan split kosong untuk setiap penutupan. Kasus 1 T79 menutup seluruh 2 ROLL tetapi menetapkan payload berisi 1 ROLL alokasi dan 1 ROLL manual. T80 menuntut panggilan `apiFetch` sama persis dengan fixture itu. Implementasi yang mengikuti T64 akan gagal pada asersi T80.  
  fix: Simpan nilai yang ditampilkan di form dan payload sebagai ekspektasi terpisah. Gunakan split kosong untuk setiap langkah penutupan. Pindahkan mutasi satuan payload ke langkah pembatalan parsial yang masih mengirim entri alokasi.

- id: P4-R25-F3  
  severity: medium  
  rule: RA5, D14  
  path: docs/plans/2026-12-24-recommendation-approval.md:166  
  evidence: T47 menjeda request setelah pembacaan WO di `lockUnitsOfWorkOrderId`. Pembacaan itu hanya mengambil referensi WO. Planning group baru dibaca oleh `unitsOfWorkOrders` sebelum `lockUnits`. Jika perpindahan commit saat barrier tersebut, lookup pertama bisa langsung memilih unit tujuan. Validasi ulang kemudian melihat identitas yang sama dan skenario tidak membuktikan `STALE_RM_WORK_ORDER`. Lihat `recommendation-gate.shared.ts:54–61,105–112` dan `recommendation-stage.shared.ts:114–126`.  
  fix: Pasang barrier setelah identitas unit asal ditentukan dan sebelum unit lock diambil. Pertahankan kategori Kandidat WO pada fixture. Buktikan bahwa kedua endpoint mengembalikan stale tanpa menulis hasil approve.

- id: P4-R25-F4  
  severity: medium  
  rule: RA3, L217  
  path: docs/plans/2026-12-24-recommendation-approval.md:199  
  evidence: T80 mengharuskan dialog merender nilai alokasi kasus 5 setelah submit berhasil. `cancel-dialog.tsx:105` hanya merender baris dengan `open_qty > 0`, dan `:179` menutup dialog setelah sukses. Baris kasus 5 sudah tertutup. Bukti render yang ditulis tidak dapat dicapai lewat jalur tersebut.  
  fix: Tetapkan komponen yang benar-benar menampilkan nilai setelah penutupan. Uji melalui pembacaan ulang di detail PO atau jalur pemulihan AC62. Pertahankan asersi payload pada kedua kontrol dialog.

- id: P4-R25-F5  
  severity: low  
  rule: N14, N17  
  path: docs/plans/2026-12-24-recommendation-approval.md:504  
  evidence: T80 menambahkan `use.recommendation.ts` sebagai target mutasi dan membaca komponen Kandidat WO. Baris ownership `integration` belum mencantumkan kedua path tersebut. T62 juga masih mencantumkan AC53 sebagai bukti RED, padahal pengujian tab terpasang dijadwalkan di T80.  
  fix: Tambahkan kedua path sebagai read-only untuk integrasi. Catat mutasi hook di salinan terpisah. Tempatkan bukti AC53 pada T18 dan T80, lalu selaraskan N17 dan matriks.

Coverage: PLAN Full `feature/recommendation-approval-v3`, SHA yang diberikan `7c685d9a01`. Saya memeriksa T47–T67 dan T91, keluaran basis yang dipakai, matriks AC/AB/BR terkait, serta bukti integrasi T74–T80 yang menyentuh P4. Saya memeriksa migrasi dua fase, backfill, rehearsal, QA, ownership fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, dan hand-off. `flow.md:124–126` mendukung replay check 4 untuk unit bersama dan read-back `P2002` di T12 untuk unit berbeda. `flow.md:188–193` mendukung asumsi T30/T74 bahwa save yang mempertahankan planning group tidak mengambil unit lock.

Limitations: Review statis read-only. SHA mengikuti input review. Git, `team:whoami`, tes, gate, mutasi, dan rehearsal tidak dijalankan. Sumber dump produksi masih `PENDING`.
## Dispositions (orchestrator, 2026-12-24)

User decisions (2026-12-24, after r24):
- D9 leaves this plan. The PO cancel allocation unit fix (BR29 and every task, golden value, and case that serves it) moves to
  its own branch `bugfix/po-cancel-allocation-unit` (from staging, own plan and review). That branch merges into staging FIRST;
  this branch rebases on it before integration and depends on it (the BR16 floor and the revision checks read `cancelled_qty`
  in the item unit).
- Contract (T6, T8, T90) and be-basis (T10-T17) start before PLAN APPROVED, on the user's instruction (Plan gate override,
  2026-12-24), executor claude:opus (Sonnet is blocked until 2026-12-26 10:00 UTC). The review loop goes on.
- Round 25 finishes; its D9 findings go to the D9 branch, the other findings are fixed here.
Directions labels: SB1–SB4

Rule: every non-D9 finding is ACCEPTED. Every D9 finding is TRANSFERRED to bugfix/po-cancel-allocation-unit (not fixed here):
P1-R25-F1, P1-R25-F2, P1-R25-F3, P1-R25-F4 (low), P3-R25-F1, P3-R25-F2, P3-R25-F3, P3-R25-F4, P4-R25-F1, P4-R25-F2, P4-R25-F4.

Directions:
- SB1 Split D9 out (user decision). Keep every task id stable: each removed task keeps its row as `Moved to
  bugfix/po-cancel-allocation-unit (user 2026-12-24)` with no files, skill, or Verification. Remove: the be-cancel track
  (T43, T44, T45, T46, T92) and its ownership, ledger table, CODE review, and merge step; T7 (migration C); from T6 the column
  `cancelled_line_qty`, its CHECK and backfill, and the table `po_allocation_cancel_repairs`; from T8 the reset order of that
  table; from T15 `ALLOCATION_STABLE_ORDER`, `active_line_qty`, and the cancel allocation fields (keep the Recommendation seams);
  from T64 the D9 cancel dialog body rules; from T79-T81 the D9 cases (cases 1-5 of the cancel proof, the negative-manual count),
  keeping every Recommendation case; the golden section G1-G12 and the PR label rule; the N14 exception T45→T92; N18 rows M79-x
  that prove D9. In the module docs: replace README BR29 with a dependency row that points to
  docs/modules/purchase/po-cancel-allocation-unit/ and states the merge order; keep Q40, Q-R23a, Q-R23b in Clarifications with
  `moved to bugfix/po-cancel-allocation-unit`; remove the D9 parts of flow.md (PO cancel parts), data.md (`cancelled_line_qty`
  row, R28 rule, migration B step 5 D9 part, migration C, `po_allocation_cancel_repairs`), api.md (PO cancel row D9 fields),
  ui.md (cancel dialog Sent values). Every AC and AB that names only BR29 moves out; an AC that also names a Recommendation BR
  keeps the Recommendation part. Execution Context: add `Depends on: bugfix/po-cancel-allocation-unit merged into staging; rebase
  before O7`, the migration order (the Recommendation migration timestamps sort after the D9 migrations), and the Plan gate
  override for contract and be-basis with executor claude:opus. Update the track count, the matrix, and the sweep exceptions.
- SB2 T31 restore ends the confirmation (P2-R25-F1): check the same confirmation row right after `restoreItem` and before any
  next signed action: `ended_at` set, `end_reason = EMPTY_ENDED`, and the WO back in the unit content (flow.md:179). Test the
  restore of a still-active confirmation on its own fixture.
- SB3 T47 barrier place (P4-R25-F3): set the barrier after the origin unit identity is resolved (`unitsOfWorkOrders`) and before
  `lockUnits`; keep the Kandidat WO category in the fixture; both endpoints answer stale and write no approve.
- SB4 Integration read paths (P4-R25-F5, low): add both paths as read-only to the integration task, record the hook mutation in a
  separate copy, place the AC53 proof in T18 and T80, and align N17 and the matrix.
- PS Rerun the sweep with every check of round 3, with the new exception list after SB1.
