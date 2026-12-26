# PLAN review r22 — Recommendation approval

- Reviewed commit: 7ec06568e8 (delta 7dd181c3be..7ec06568e8)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_5a662e507339)
- Verdict: REVISE (P1, P2, P3, P4); 6 high (4 unique), 1 medium, 1 low
- Round: 22; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 7ec06568e8; `git status --short` empty before and after

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** Filter Trash di T11 dapat membuat tanda tangan legacy yang valid terbaca usang saat cutover. Graf 92 tugas dan 143 dependensi bebas siklus, tanpa dependensi antartrek paralel setelah fork.

Round 21 findings now in this slice:

- P1-R21-F1: fixed — T74 dan Ownership `integration` mencantumkan `apps/api/src/config/prisma.ts` sebagai sumber baca-saja pada baris 190 dan 499.
- P2-R21-F1: partly fixed — T11 memverifikasi filter Prodev dan Discontinue, dan T31 memverifikasi konfirmasi kosong. T11 belum membatasi filter ke alur baru.
- P4-R21-F2: fixed — T14 menguji rute Kandidat WO dengan WO alur baru berstatus `APPROVED`, respons 409 `RECOMMENDATION_FLOW_UNIT`, dan tanpa penulisan data.
- PS: partly fixed — Graf lulus pemeriksaan, termasuk empat pengecualian N14. Catatan ledger putaran 21 masih menghitung satu temuan tanpa ID.

Findings:

- id: P1-R22-F1  
  severity: high  
  rule: BR20, BR27, H06  
  path: docs/plans/2026-12-24-recommendation-approval.md:127  
  evidence: T11 menambahkan filter Trash pada pembaca bersama. `recommendation-stage.shared.ts:50–69` memakai pembaca itu untuk menghitung tahap legacy. Jika tanda tangan MAKER Discontinue masih valid saat cutover dan mencakup satu WO milik item di Trash, filter mengubah fingerprint tanpa perubahan data. Tahap turun dari `DIAJUKAN` ke `DRAFT`, lalu `sign-off.approver.shared.ts:63–65` menolak tanda tangan approver dengan 422. `data.md:227–230` mensyaratkan tanda tangan lama tetap valid.  
  fix: Batasi filter baru pada pembacaan konten alur Recommendation. Tambahkan regresi T11 untuk Prodev dan Discontinue yang membuktikan fingerprint, tahap, dan kelanjutan proses tanda tangan legacy pada data sebelum cutover.

- id: P1-R22-F2  
  severity: low  
  rule: L448  
  path: docs/plans/2026-12-24-recommendation-approval.md:643  
  evidence: Ledger mencatat tiga temuan low sebagai diterima. Dokumen review putaran 21 hanya memiliki dua ID low, `P1-R21-F1` dan `P4-R21-F2`.  
  fix: Catat dua temuan low berdasarkan ID yang tercantum dan jelaskan selisih pada ringkasan historis.

Coverage: Seluruh plan dan delta, keempat slice putaran 21 beserta disposisinya, serta pemeriksaan mendalam T1–T23, T68–T89, dan T90. Pemeriksaan mencakup kontrak, ownership fungsi, urutan merge, slot tes, grup peluncuran, checkpoint keamanan, CODE review, bukti AC/AB/BR dan mutasi integrasi, rehearsal, records, serta QA. `flow.md:188–193` dan T25 mendukung asumsi tanpa unit lock saat planning group tetap. T78 menguji replay K3 pada check 4, dan T12 menguji rollback serta pembacaan ulang setelah `P2002`.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Ketersediaan dump produksi belum diverifikasi.
## Slice P2

Verdict: REVISE  
Summary: **[Certain]** Plan sudah menjadwalkan perbaikan utama putaran 21. Filter Trash masih perlu menjaga sign-off legacy, dan jalur discard Prodev masih dapat menghapus WO yang seharusnya muncul kembali setelah restore.

Round 21 findings now in this slice:
- P2-R21-F1: fixed — T11 menambahkan filter Trash. T25 dan T26 membuktikan restore, dan T31 membuktikan konfirmasi kosong pada Prodev dan Discontinue.
- P2-R21-F2: fixed — T24 membaca `deleted_at` di bawah lock item dan menguji bahwa save bulanan dengan target nol mempertahankan WO, termasuk saat Trash commit setelah pembacaan material.
- PS: fixed — Graf memiliki 92 tugas dan 143 dependensi. Tidak ada siklus atau edge antartrek paralel. Keempat dependensi bernomor lebih tinggi sesuai N14.

Findings:
- id: P2-R22-F1
  severity: high
  rule: BR20, BR27, PX1
  path: docs/plans/2026-12-24-recommendation-approval.md:127
  evidence: T11 menambahkan filter Trash ke pembaca bersama tanpa menetapkan batas untuk unit legacy. `recommendation-stage.shared.ts:54–70` memakai pembaca itu untuk mencocokkan fingerprint sign-off lama. Unit Prodev legacy dengan sign-off valid yang mencakup WO item di Trash dapat berubah dari `DIRILIS` menjadi `DRAFT` saat deploy. Mempertahankan empat field fingerprint saja tidak mencegah perubahan ini.
  fix: Batasi filter PX1 ke pembacaan unit new-flow. Tambahkan regresi bahwa stage dan fingerprint lama tetap sama pada fixture legacy Prodev dan Discontinue yang memiliki WO item di Trash.

- id: P2-R22-F2
  severity: high
  rule: BR3, A14, AC40g
  path: docs/plans/2026-12-24-recommendation-approval.md:140
  evidence: T31 memungkinkan konfirmasi kosong setelah satu-satunya WO positif Prodev masuk Trash. `prodev/work-order/work-order.service.ts:244–274` masih menerima discard berdasarkan ID dan versi WO tanpa memeriksa `items.deleted_at`. Trash hanya menaikkan versi item (`item-trash.service.ts:136–142`). Permintaan discard dari layar lama masih dapat menghapus WO DRAFT tanpa alokasi saat unit `CONFIRMED_EMPTY`. Restore kemudian tidak memiliki WO untuk dikembalikan.
  fix: Di T24, periksa status Trash di bawah lock item sebelum mengunci dan menghapus WO, mengikuti urutan lock yang disetujui. Uji Trash → konfirmasi kosong → discard dengan versi WO lama → restore, lalu buktikan WO tetap ada dan konfirmasi berakhir saat restore.

- id: P2-R22-F3
  severity: medium
  rule: BR3, PX2, L268
  path: docs/plans/2026-12-24-recommendation-approval.md:140
  evidence: Kedua kasus PX2 memakai WO yang sudah ada dengan target nol. Keduanya dapat lulus bila guard hanya melindungi cabang delete. `material.service.ts:245–248` memiliki cabang create dan update tersendiri untuk target positif.
  fix: Tambahkan kasus target positif yang dibaca sebelum Trash commit, masing-masing tanpa WO dan dengan WO yang kuantitasnya akan berubah. Buktikan save tidak membuat atau mengubah WO dan tidak menambah entri `skipped`.

Coverage: T24–T34, delta dan seluruh slice putaran 21, matriks AC/AB/BR terkait, ownership fungsi, urutan merge, bukti integrasi, launch L215, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. `flow.md:188–193` mendukung asumsi T30 dan T74 bahwa perubahan pemasok dalam planning group yang sama tidak mengambil unit lock. Replay dengan unit yang sama berhenti di check 4. T12 tetap menguji P2002 ketika kedua permintaan tidak berbagi unit.

Limitations: Review statis baca-saja. `team:whoami` memanggil Git secara internal dan gagal membaca `origin/staging`. SHA mengikuti input review. Tidak ada file yang diubah. Tes, gate, mutasi, dan rehearsal tidak dijalankan.
## Slice P3

Verdict: REVISE  
Summary: **[Certain]** T43 masih menyisakan dua celah integritas kuantitas. Pembatalan bisa dibebankan ke bagian manual yang kosong, dan amend bisa menerima kuantitas yang tidak dapat disimpan tanpa merusak konsistensi alokasi.

Round 21 findings now in this slice:

- P3 r21: fixed — P3 sudah APPROVED tanpa temuan terbuka pada ronde 21.
- P1-R21-F1: fixed — T74 dan Ownership `integration` mencantumkan `config/prisma.ts` sebagai referensi baca-saja.
- P2-R21-F1: fixed — T11 menambahkan filter Trash untuk konten Prodev dan Discontinue yang dipakai setelah fork.
- P4-R21-F2: fixed — T14 menguji Kandidat WO dengan WO new-flow berstatus APPROVED dan mewajibkan 409 tanpa write.
- PS: fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan edge antartrek paralel. Empat dependensi bernomor lebih tinggi sesuai N14.

Findings:

- id: P3-R22-F1
  severity: high
  rule: BR16, BR29, S10
  path: docs/plans/2026-12-24-recommendation-approval.md:159
  evidence: `outside delta`. T43 memeriksa outstanding dan batas alokasi, tetapi belum membatasi `manual_cancel_qty` terhadap bagian manual yang tersedia. `purchase-order.shared.ts:240–253` hanya memeriksa jumlah distribusi. Pada PO dengan alokasi 200 PCS, penerimaan 100 PCS, dan bagian manual 0, kirim `cancel_qty: 100`, `manual_cancel_qty: 100`, dan daftar pembatalan alokasi kosong. `po.service.ts:1634–1692` menerima jumlah tersebut dan menutup sisa baris tanpa mengurangi alokasi. PO menjadi `RECEIVED`, sehingga 200 PCS tetap dihitung sebagai reservasi oleh `po.service.ts:960–979`.
  fix: Tambahkan tes rute RED di T43 untuk distribusi tersebut. Validasi kapasitas manual dalam satuan baris sebelum write. Pastikan penolakan menjaga kuantitas, versi, dan status PO.

- id: P3-R22-F2
  severity: high
  rule: BR29, D07, D13
  path: docs/plans/2026-12-24-recommendation-approval.md:159
  evidence: `outside delta`. Ambil satu baris 9 unit tanpa bagian manual dengan rasio 1/300 kg per unit dan tiga alokasi sebesar 0,01 kg. Setelah masing-masing alokasi dibatalkan 1,50 unit, batas pembatalan eksaknya 0,005 kg per alokasi. Amend ke 6 unit lolos batas 4,50 unit di `amend.service.ts:339–346`. Namun, total baru hanya 0,02 kg, sedangkan tiga alokasi memerlukan sedikitnya 0,03 kg pada presisi penyimpanan `amend.service.ts:501–508`. T43 belum menetapkan penolakan untuk kondisi ini. Pemotongan pecahan dapat membulat kembali saat disimpan, sedangkan pemotongan yang dibatasi ke kelipatan 0,01 kg dapat mencapai `Error` generik di `amend.utils.ts:184`.
  fix: Hitung kapasitas potong pada presisi penyimpanan setiap alokasi. Jika total potongan tidak dapat disimpan, kembalikan 422 pada `ordered_qty` sebelum write. Tambahkan contoh tiga alokasi ini dan periksa bahwa seluruh baris tersimpan tetap sama.

Coverage: Seluruh plan dan delta, dengan pemeriksaan mendalam pada T35–T46 dan T92. Saya memeriksa pemetaan AC/AB/BR, seam basis, kepemilikan fungsi, urutan merge, bukti integrasi, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. `flow.md:188–193` mendukung asumsi T30 dan T74 tentang item save yang mempertahankan planning group. Replay dengan unit yang sama berhenti di check 4, sedangkan T12 menguji pemulihan P2002 untuk permintaan tanpa unit bersama.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Kedua temuan P4 putaran 21 sudah diperbaiki. Namun, filter Trash di T11 masih bisa membuat tanda tangan legacy Prodev dan Discontinue yang valid menjadi kedaluwarsa saat cutover.

Round 21 findings now in this slice:
- P4-R21-F1: fixed — T47 membuktikan replay HTTP 201 dengan slug yang sama, versi dan baris terkini, serta key row, alokasi, dan jumlah log yang tetap. Tes service memeriksa `replayed: true` secara terpisah.
- P4-R21-F2: fixed — T14 menambahkan tes rute Kandidat WO dengan WO new-flow berstatus APPROVED. Tes mengharapkan 409 `RECOMMENDATION_FLOW_UNIT` tanpa write. T47 menjalankannya kembali sebagai regresi.
- P2-R21-F1: partly fixed — T11, T25, dan T26 menambahkan bukti Trash dan restore untuk new-flow Prodev dan Discontinue, tetapi T11 belum membatasi filter ke alur baru.
- PS: fixed — Pemeriksaan graf menemukan 92 task dan 143 dependensi, tanpa siklus atau edge antartrek paralel. Empat dependensi bernomor lebih tinggi cocok dengan N14.

Findings:
- id: P4-R22-F1
  severity: high
  rule: BR20, BR27, AC27c
  path: docs/plans/2026-12-24-recommendation-approval.md:127
  evidence: T11 menambahkan `deleted_at IS NULL` ke pembaca konten bersama untuk Prodev dan Discontinue tanpa batasan `flow`. Pembaca ini juga memasok fingerprint legacy (`sign-off-content.shared.ts:101–139`, `recommendation-stage.shared.ts:50–70`). Contoh cutover. Unit Discontinue memiliki tanda tangan MAKER yang valid, satu WO dari item yang sudah di Trash, dan satu WO DRAFT dari item aktif. Filter baru mengeluarkan WO pertama, mengubah fingerprint, dan membuat tahap lama terbaca `DRAFT`. Approve WO aktif kemudian dapat menjawab 422 karena gate mensyaratkan `DIAJUKAN` (`rm-work-order.shared.ts:149–150`, `recommendation-gate.shared.ts:28–32`). `data.md:227–230` mensyaratkan tanda tangan lama tetap valid.
  fix: Batasi filter Trash T11 ke konten `RECOMMENDATION`. Tambahkan regresi sebelum Fork SHA untuk unit legacy Prodev dan Discontinue yang memiliki tanda tangan valid dan WO item di Trash. Buktikan fingerprint dan tahap lama tetap sama, lalu pastikan T47 menguji approve WO aktif yang masih memenuhi syarat.

Coverage: Plan lengkap, delta, keempat slice dan Dispositions putaran 21, serta T47–T67 dan T91 terhadap dokumen modul dan keluaran fe-basis. Pemeriksaan mencakup matriks AC/AB/BR, bukti lintas trek T74–T80, ownership fungsi, urutan merge, grup peluncuran L215, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. `flow.md:188–193` menetapkan bahwa item save dengan planning group tetap tidak mengambil unit lock, dan T25 mengujinya. T74 membuktikan replay pada check 4, sedangkan T12 mempertahankan bukti read-back P2002.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Ketersediaan dump produksi belum diverifikasi.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.
Directions labels: PY1–PY4

Directions:
- PY1 Trash filter only for the new flow (P1-R22-F1, P2-R22-F1, P4-R22-F1): the PX1 filter changed a reader that also feeds
  the legacy fingerprint (recommendation-stage.shared.ts:50-70), so a valid legacy sign-off could turn stale at cutover with
  no data change. Apply `deleted_at IS NULL` for PRODEV and DISCONTINUE only on the new-flow content read (units with
  `flow` = the Recommendation flow, or a separate reader); the legacy fingerprint read stays byte-for-byte as today. T11
  tests both: a legacy unit with a trashed item keeps its stage and fingerprint; a new-flow unit drops the WO.
- PY2 Writers leave trashed items' WOs alone (P2-R22-F2, P2-R22-F3): every WO writer of the three scopes (Prodev discard and
  save, General save, Discontinue save) checks `items.deleted_at` under the item lock, in the approved lock order, and refuses
  a write to a WO of an item in Trash with the endpoint's existing not-found answer (no new code). T24 tests Trash →
  confirm empty → discard with the old WO version → restore (WO kept, confirmation ends at restore), and the Discontinue
  create and update branches for a positive target (material.service.ts:245-248), not only delete.
- PY3 D9 cancel and amend bounds (P3-R22-F1, P3-R22-F2): T43 bounds `manual_cancel_qty` by the available manual part in the
  line unit before any write (the 200/100/0 example → 422 with the existing cancel validation code; quantities, version, and
  status unchanged). Amend computes the cut capacity at the storage precision of each allocation; when the total cut cannot
  be stored, answer 422 on `ordered_qty` before any write (the three-allocation 1/300 example; all stored rows unchanged).
  Add both examples to the T92 golden set as new cases, approval PENDING for the start bundle like G1-G8.
- PY4 Low findings: apply each as written.
- PS Rerun the sweep with every check of round 3.
