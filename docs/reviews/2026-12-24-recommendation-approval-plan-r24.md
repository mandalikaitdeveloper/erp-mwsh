# PLAN review r24 — Recommendation approval

- Reviewed commit: 60de76a9ec (delta fc8f7c58dd..60de76a9ec)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_fe488c1acdbc)
- Verdict: P1 REVISE h1 m2; P2 APPROVED l1; P3 REVISE h1 m3; P4 REVISE h1 m3 l1
- Round: 24; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 60de76a9ec; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** T11 sudah memperbaiki fixture sign-off legacy. Pembatalan penuh untuk kasus pecahan masih bertentangan dengan aturan penyimpanan, dan bukti integrasi belum memastikan dialog mengirim payload yang valid.

Round 23 findings now in this slice:
- P1-R23-F1: fixed — T11 memakai fixture terpisah dengan semua WO `APPROVED` dan menguji 422 saat satu WO masih `DRAFT`.
- P2-R23-F2: fixed — T11 mempertahankan fixture WO `DRAFT` untuk regresi `approve-bulk` T47.
- P3-R23-F1: partly fixed — T79–T80 menambahkan kasus penutupan pecahan, tetapi pasangan nilai yang diwajibkan BR29 belum dapat disimpan.
- P3-R23-F2: fixed — T43 menguji batas manual nol. T81 menghitung dan mencatat setiap baris dengan kapasitas manual negatif tanpa mengubah data.
- P4-R23-F1: fixed — T11 memakai MAKER valid, semua WO `APPROVED`, alokasi terbuka, dan tanpa baris APPROVER sebelum sign-off.
- PU1: fixed — T78 membuktikan replay di check 4 untuk unit bersama. T12 membuktikan rollback dan pembacaan ulang setelah `P2002` untuk unit berbeda.
- PU2: fixed — T74 menetapkan urutan tunggu dan T78 memindahkan kedua lookup pada mutasi yang relevan. `flow.md:188–193` menetapkan bahwa planning group yang tetap menghasilkan himpunan unit kosong.
- PU3: fixed — T77 mengambil kotak tanda tangan dari grup utama A dan entri approver dari WO yang masih terlihat, termasuk unit B.
- PS: partly fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan edge antartrek paralel. Empat referensi ke nomor lebih besar sesuai N14. Mutasi untuk penutupan pecahan belum tercakup.

Findings:
- id: P1-R24-F1
  severity: high
  rule: design, BR29, R28
  path: docs/modules/forecast/recommendation-approval/flow.md:515
  evidence: Untuk G11, setiap alokasi 0,01 kg memerlukan `cancelled_line_qty` tepat 0,00666… unit. `data.md:91,182–186` menetapkan dua desimal dan mewajibkan konversi dari total tersimpan. Menyimpan 0,00 menghasilkan 0 kg. Menyimpan 0,01 menghasilkan 0,015 kg, melampaui alokasi. T79 memeriksa pasangan nilai di database hanya untuk kasus 1–4.
  fix: Tetapkan representasi penutupan yang memenuhi Q-R23a dan batas eksak. Selaraskan kontrak penyimpanan serta buktikan kedua kolom, total baris, dan sisa reservasi pada T79 dan G11.

- id: P1-R24-F2
  severity: medium
  rule: BR29, L268, PN2
  path: docs/plans/2026-12-24-recommendation-approval.md:197
  evidence: T79 mendeskripsikan bucket alokasi nol pada body kasus kelima. `po.schema.ts:27–28,147–155` mewajibkan minimal 0,01 untuk setiap entri alokasi. `cancel-dialog.tsx:164–171` menyaring baris bernilai nol, lalu memvalidasi body yang masih memuat entri alokasi. T64 tidak menjadwalkan penyaringan entri tersebut. Daftar langkah checkbox T80 juga tidak menyebut kasus kelima.
  fix: Pertahankan nol di form dan keluarkan entri alokasi nol dari payload di T64. Tetapkan `allocation_cancellations: []` pada fixture T79. Buktikan input manual dan checkbox “Batalkan sisa” di T80.

- id: P1-R24-F3
  severity: medium
  rule: L009, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:394
  evidence: M79-3 menargetkan konversi satuan pada kasus 2. Mutasi T79 lainnya memeriksa penggabungan draft, batas WO, dan urutan versi. Semuanya dapat gagal sesuai rencana tanpa menguji cabang penutupan eksak pada kasus kelima.
  fix: Tambahkan mutasi scratch T79 yang menerapkan batas `active_line_qty` pada penutupan penuh. Buktikan kasus kelima gagal pada respons rute atau reservasi tersimpan, lalu lulus setelah pemulihan.

Coverage: Seluruh plan dan delta, dengan pemeriksaan mendalam T1–T23, T68–T89, dan T90. Pemeriksaan mencakup kontrak, migrasi dua fase, basis, fork, ownership fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, bukti AC/AB/BR, rehearsal, GitHub, dan QA.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Sumber dump produksi masih `PENDING` di N2.
## Slice P2

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium yang terbuka pada P2. Satu temuan low masih terbuka karena T31 belum menguji alur Prodev dari Trash hingga restore dalam satu skenario.

Round 23 findings now in this slice:
- P2-R23-F1: fixed — T29 memeriksa `deleted_at` di bawah lock item dan menguji respons 404 serta Priority, versi, dan riwayat WO yang tetap sama.
- P2-R23-F2: fixed — T11 memakai fixture legacy Discontinue dengan semua WO `APPROVED` untuk sign-off. Fixture dengan satu WO `DRAFT` mengharapkan 422 `RECOMMENDATION_NOT_ALL_APPROVED`.
- P2-R23-F3: not fixed — T31 berhenti setelah `confirm-empty` berhasil. T25 menguji discard dan restore dengan fixture `CONFIRMED_EMPTY`.
- PS: fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan edge antartrek paralel. Empat dependensi ke nomor lebih tinggi sesuai N14.

Findings:
- id: P2-R24-F1
  severity: low
  rule: PZ4, AC40g, L268
  path: docs/plans/2026-12-24-recommendation-approval.md:149
  evidence: T31 membuktikan `confirm-empty` setelah Trash, lalu tes berhenti. Urutan discard dan restore di T25 dimulai dari fixture konfirmasi pada baris 143.
  fix: Tambahkan satu skenario Prodev di T31 melalui jalur produksi. Jalankan Trash, `confirm-empty`, discard dengan versi WO lama, lalu restore. Pastikan discard menjawab 404, restore mengembalikan WO ke konten unit, dan konfirmasi berakhir dengan `EMPTY_ENDED`.

Coverage: Seluruh plan dan delta, dengan pemeriksaan mendalam T24–T34 dan pemetaan AC, AB, dan BR terkait. Saya memeriksa ownership fungsi, urutan merge, bukti integrasi, grup peluncuran, slot tes, security checkpoint, CODE review, ledger, dan hand-off. `flow.md:188–193` mendukung asumsi T30 dan T74 bahwa perubahan supplier dalam planning group yang sama melewati unit lock. Replay untuk permintaan dengan unit yang sama selesai pada check 4. T12 tetap menguji rollback dan pembacaan ulang setelah P2002 untuk permintaan tanpa unit bersama.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, `team:whoami`, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Pembatalan penuh dengan rasio pecahan belum bisa memenuhi aturan penyimpanan BR29. Rencana juga belum menetapkan urutan alokasi yang sama untuk respons PO dan pembatalan, serta belum membuktikan dua kasus baru dengan mutasi yang tepat.

Round 23 findings now in this slice:
- P3-R23-F1: partly fixed — T43, T79, T80, dan G11 mencakup kasus 0,02 unit. Kolom `cancelled_line_qty` masih tidak bisa menyimpan hasil pembagian eksaknya.
- P3-R23-F2: fixed — T43 menguji pembatalan parsial 100 PCS pada data lama dengan kapasitas manual negatif. T81 menghitung dan mencatat baris terdampak.
- P3-R23-F3: fixed — T43 memakai baris item dengan rasio 1/1 untuk tes rute. Faktor 1 tanpa rasio tetap diuji di helper dan G9.
- PS: partly fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan edge antartrek paralel. Urutan alokasi yang dibutuhkan kedua trek belum memiliki seam bersama.

Findings:
- id: P3-R24-F1
  severity: high
  rule: design, BR29, D13
  path: docs/modules/forecast/recommendation-approval/flow.md:515
  evidence: Pada G11, masing-masing alokasi 0,01 kg membutuhkan `cancelled_line_qty` eksak sebesar 1/150 unit. Kolom `numeric(18,2)` di `data.md:255` membulatkannya menjadi 0,01 unit. Nilai itu setara dengan 0,015 kg dan melampaui alokasi. Menyimpan 0,00 unit sambil mencatat pembatalan 0,01 kg juga melanggar rumus pasangan di `data.md:182–187`.
  fix: Tetapkan representasi yang mempertahankan pembagian eksak, atau aturan penyimpanan khusus penutupan yang eksplisit dan konsisten dengan pembacanya. Tambahkan asersi kedua kolom setelah pembacaan ulang dari database di T43 dan T79.

- id: P3-R24-F2
  severity: medium
  rule: BR29, N16
  path: docs/plans/2026-12-24-recommendation-approval.md:161
  evidence: T43 membagi pembatalan mengikuti urutan respons PO. Query alokasi `resolveDetail` dan `cancelPurchaseOrder` sama-sama tanpa `orderBy` di `po.service.ts:128–139` dan `:1600–1602`. Jika dua WO masing-masing memegang 100 PCS dan 100 dari 200 PCS sudah diterima, perbedaan urutan dapat membebankan pembatalan sisa 100 PCS ke WO yang berbeda.
  fix: Tetapkan satu urutan stabil dengan pemutus seri sebelum fork. Pakai urutan itu pada detail PO dan pembatalan. Uji WO mana yang menerima pembatalan saat sisa baris lebih kecil dari total kapasitas alokasi.

- id: P3-R24-F3
  severity: medium
  rule: BR29, T13, L009
  path: docs/plans/2026-12-24-recommendation-approval.md:210
  evidence: Mutasi G12 menghapus batas bawah nol. Pembatalan 150 PCS adalah penutupan penuh, sehingga melewati batas manual yang hanya berlaku untuk pembatalan parsial. Pembatalan manual 10 PCS tetap ditolak dengan batas 0 maupun −50. Kedua hasil G12 tetap sama setelah mutasi.
  fix: Tambahkan kasus parsial T43 ke G12. Pembatalan 100 PCS seluruhnya dari alokasi dengan `manual_cancel_qty: 0` harus lulus. Tanpa batas bawah nol, kasus itu harus mendapat 422.

- id: P3-R24-F4
  severity: medium
  rule: L009, PF5, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:197
  evidence: T79 menambah kasus penutupan pecahan setelah T43, tetapi tetap menunjuk M79-1 sampai M79-4. M79-3 memeriksa satuan bucket pada langkah pertama kasus 2. Payload penutupan G11 mengisi semua bucket alokasi dengan nol, sehingga mutasi itu tidak menguji pembagian eksak oleh rute.
  fix: Tambahkan mutasi T79 yang menonaktifkan pembagian eksak saat penutupan. Catat RED pada status respons atau alokasi yang tersimpan, lalu GREEN setelah pemulihan.

Coverage: Plan, delta, semua slice dan disposisi ronde 23, serta pemeriksaan mendalam T35–T46 dan T92. Saya memeriksa matriks AC/AB/BR, seam basis, kepemilikan fungsi, urutan merge, bukti lintas trek, slot tes, grup peluncuran, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. `flow.md:124–126` mendukung replay di check 4 untuk unit yang sama, dengan read-back P2002 tetap di T12. `flow.md:188–193` mendukung skenario T30 dan T74 saat planning group tetap.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Ketersediaan dump produksi belum diverifikasi.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Perbaikan utama pada fixture sign-off dan bulk approve legacy sudah masuk. Bukti untuk pembatalan penuh dengan rasio pecahan masih bertentangan dengan aturan penyimpanan, dan dua skenario lintas trek perlu verifikasi tambahan.

Round 23 findings now in this slice:
- P1-R23-F1, P2-R23-F2, P4-R23-F1: fixed — T11 memakai fixture APPROVER dengan semua WO berstatus `APPROVED` dan kasus terpisah dengan satu WO `DRAFT` yang mengharapkan 422.
- P4-R23-F2: fixed — T47 menjadikan kasus Trash sebagai regresi T11. Mutasi mengharapkan `RECOMMENDATION_NOT_SUBMITTED` dan WO tetap `DRAFT`.
- P4-R23-F3: fixed — T47 menguji `RM_PERIOD_FINALIZED` tanpa perubahan data. Mutasinya membalik urutan guard untuk membuktikan prioritas yang ditetapkan PZ4.
- P3-R23-F1: partly fixed — T79 memasukkan pembatalan penuh 0,02 unit sebagai kasus kelima. Daftar kasus checkbox di T80 masih mencakup empat kasus sebelumnya.
- PS: partly fixed — Graf lulus pemeriksaan dependensi. Matriks AC53 dan daftar berkas mutasi T47 masih perlu dilengkapi.

Findings:
- id: P4-R24-F1
  severity: high
  rule: design, BR29, R28
  path: docs/modules/forecast/recommendation-approval/data.md:182
  evidence: T79 mengharapkan tiga alokasi masing-masing menyimpan `cancelled_qty = 0.01` kg setelah pembatalan penuh 0,02 unit pada rasio 3/2. `data.md:182–186,255` menyimpan `cancelled_line_qty` sebagai `numeric(18,2)` dan mensyaratkan hasil konversi eksak tidak melebihi alokasi. Untuk setiap alokasi, 0,00 unit menghasilkan 0,00 kg dan 0,01 unit menghasilkan 0,015 kg. Tidak ada nilai tersimpan yang memenuhi kedua aturan.
  fix: Pertahankan keputusan Q-R23a. Tetapkan representasi tersimpan untuk pembatalan penuh, termasuk aturan konversi yang berlaku. Uji kedua kolom alokasi dan kuantitas yang dirender pada fixture T79–T80.

- id: P4-R24-F2
  severity: medium
  rule: PN2, PZ1, L268
  path: docs/plans/2026-12-24-recommendation-approval.md:198
  evidence: Jalur manual T80 mencakup kelima kasus. Jalur `Batalkan sisa` menyebut kasus 1 dan langkah terakhir setiap kasus AC23l. Kasus kelima Q-R23a, yang memicu masalah asli pada distributor checkbox, dapat dilewati.
  fix: Tambahkan kasus kelima ke pengujian checkbox. Pastikan dialog menampilkan tiga bucket nol dan mengirim 0,02 pada bucket manual. Render respons penutupan dari fixture yang sama.

- id: P4-R24-F3
  severity: medium
  rule: D14, BR27
  path: docs/plans/2026-12-24-recommendation-approval.md:165
  evidence: T47 menempatkan closure guard sebelum `approveWorkOrderWithClient`. `recommendation-gate.shared.ts:105–112` menentukan unit sebelum mengambil lock. Validasi ulang identitas unit saat ini berada di `recommendation-gate.shared.ts:78–81`. Jika perpindahan grup commit di antaranya, guard baru dapat mengembalikan status penutupan unit asal sebelum validasi ulang berjalan.
  fix: Setelah scope cocok dan item terkunci, validasi ulang identitas unit sebelum memakai hasil closure guard. Tambahkan tes perpindahan grup dengan barrier yang membuktikan respons stale dan ketiadaan perubahan data.

- id: P4-R24-F4
  severity: medium
  rule: AC53, PF4, N17
  path: docs/plans/2026-12-24-recommendation-approval.md:482
  evidence: T18 membuktikan refetch query Kandidat WO yang aktif. T62 merujuk kembali ke tes hook itu. T80 hanya menyambungkan tab ke tautan `Total Pembelian`, sehingga belum ada tes yang menjalankan aksi approve atau revise saat tab hasil T62 terpasang.
  fix: Pertahankan tes hook T18. Tambahkan kasus T80 yang memasang tab Kandidat WO, menjalankan approve dan revise, lalu memeriksa request ulang daftar pada kategori dan periode yang terbuka.

- id: P4-R24-F5
  severity: low
  rule: PP1, N14, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:165
  evidence: Mutasi Trash pada T47 menyebut kode T11, tetapi `Files` T47 dan ownership `be-legacy` tidak mencantumkan `sign-off-content.shared.ts` sebagai target baca dan mutasi di salinan terpisah.
  fix: Cantumkan berkas tersebut di kedua tempat. Pertahankan kepemilikan be-basis dan jalankan mutasi melalui jalur N18 cara (a).

Coverage: T47–T67 dan T91, keluaran basis, disposisi ronde 23, matriks AC/AB/BR, bukti integrasi, migrasi dua fase, rehearsal, dan QA. Graf 92 tugas memiliki 143 dependensi tanpa siklus atau edge antartrek paralel. Empat dependensi bernomor lebih tinggi sesuai N14. Saya juga memeriksa kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, dan hand-off. `flow.md:188–193` mendukung asumsi T30 dan T74 tentang item save yang mempertahankan planning group. Replay dengan unit yang sama selesai di check 4. T12 tetap membuktikan read-back setelah `P2002`.

Limitations: Review statis baca-saja pada SHA yang diberikan. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Ketersediaan dump produksi belum diverifikasi.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix. No new business rule: the high finding is a storage detail of the
user decision Q-R23a, so the orchestrator (ARC design) sets it below. It keeps Q-R23a and Q-R23b as decided.
Directions labels: RA1–RA6

Directions:
- RA1 Close storage (P1-R24-F1, P3-R24-F1, P4-R24-F1): a close stores `cancelled_qty = allocated_qty` on each allocation that
  it closes, so `active_qty` and `active_line_qty` are 0. `cancelled_line_qty` gets the share of the line cancel in the line
  unit at 2 decimals, by the largest-remainder method over the exact line equivalents, ties in the stable order of RA2, so the
  shares add up exactly to the allocation part of `cancel_qty`. State the close exception in BR29, flow.md part 8, and
  data.md (the R28 data rule and the `cancelled_line_qty` row): for a closed allocation the stored `cancelled_qty` is
  `allocated_qty` and is not derived from `cancelled_line_qty`, and the service test bound "exact converted total <=
  allocated_qty" applies to a partial cancel only. Name each reader of `cancelled_line_qty` (CodeGraph) and show that none
  re-derives `cancelled_qty` of a closed allocation. T43 and T79 assert both columns after a re-read from the database, the
  line total, and the reservation left (G11 values: 0.01/0.01/0.00 unit or the order RA2 gives, and 0.01 kg each).
- RA2 Stable allocation order (P3-R24-F2): set one order with a tie-breaker (for example `created_at, id`) before the fork.
  Use it in the PO detail read (`resolveDetail`) and in the cancel (`cancelPurchaseOrder`, `po.service.ts:128-139, 1600-1602`).
  T43 tests which WO takes the cancel when the line remainder is below the total allocation capacity (two WOs of 100 PCS,
  100 of 200 received).
- RA3 Close payload (P1-R24-F2, P4-R24-F2): the dialog keeps zero buckets in the form and leaves zero allocation entries
  out of the body (T64); the schema minimum 0.01 per entry stays (`po.schema.ts:27-28, 147-155`). A close accepts an empty
  split (`allocation_cancellations: []`, `manual_cancel_qty: 0`) and the server derives the split; a non-empty split must
  still add up to `cancel_qty`. Write this in BR29 part 8 and api.md. Do not send the close on the manual bucket. The T79
  fixture case 5 uses `allocation_cancellations: []`. T80 proves case 5 through the manual input and through the
  "Batalkan sisa" checkbox, and renders the close response of the same fixture.
- RA4 Mutations that discriminate (P1-R24-F3, P3-R24-F3, P3-R24-F4): add a T79 scratch mutation that applies the
  `active_line_qty` bound on a close; case 5 goes RED on the route response or the stored reservation, then GREEN after the
  restore (rows M79-x, N18). Add to G12 a T43 partial case: a 100 PCS cancel charged only to the allocations with
  `manual_cancel_qty: 0` passes; the mutation that removes the floor 0 gets 422.
- RA5 T47 closure guard after the lock (P4-R24-F3, P4-R24-F5): the closure guard result is used only after the scope matches,
  the items are locked, and the unit identity is validated again (`recommendation-gate.shared.ts:78-81, 105-112`). Add a
  barrier test for a group move between the guard and the lock: a stale answer and no data change. List the file in both
  places of T47, keep the be-basis owner, and run the mutation by N18 way (a).
- RA6 Tests on the mounted tab (P4-R24-F4, P2-R24-F1 low): keep the T18 hook test; add a T80 case that mounts the Kandidat WO
  tab, runs approve and revise, and checks the list request again for the open category and period. Add the T31 Prodev
  production-path case as the low finding says: Trash, confirm-empty, discard with the old WO version → 404, restore → the WO
  is back in the unit content, and the confirmation ends with EMPTY_ENDED.
- PS Rerun the sweep with every check of round 3.
