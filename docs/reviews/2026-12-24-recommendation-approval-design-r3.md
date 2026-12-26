# DESIGN review r3 — Recommendation approval

- Reviewed commit: 89f0f007c5 (delta e35a140b4e..89f0f007c5)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_023d904169c6
- Verdict: REVISE (S1, S2, S3, S4)
- Review checkout: detached scratch checkout at 89f0f007c5; `git status --short` empty before and after

## Slice S1

Verdict: REVISE

Summary: **[Certain]** Sebagian besar perbaikan ronde 2 telah diterapkan. Masih terdapat masalah pada konsistensi cutover, penguncian perpindahan unit, idempotency, riwayat WO, dan integritas kuantitas alokasi.

Round 2 findings of slice S1:

- S1-R2-F1: fixed — BR20 memasukkan unit dengan WO APPROVED meskipun maker sudah revoke.
- S1-R2-F2: partly fixed — Seluruh periode awal dikunci, tetapi perubahan himpunan periode selama transaksi belum diperiksa.
- S1-R2-F3: fixed — AC40 membedakan perpindahan WO dengan quantity positif dan nol.
- S1-R2-F4: partly fixed — Lifecycle ID dan idempotency key tersedia, tetapi penyimpanan hasil submit masih bertentangan dengan status HTTP.
- S1-R2-F5: partly fixed — Hasil approval disimpan permanen, tetapi urutan pemeriksaan replay masih bertentangan dengan algoritma approve.
- S1-R2-F6: fixed — Request `EMPTY` memiliki bentuk dan cabang penulisan tersendiri.
- S1-R2-F7: partly fixed — Riwayat PO menggunakan event permanen, tetapi riwayat perubahan WO masih mengikuti keanggotaan terkini.
- S1-R2-F8: fixed — AC23d dan AC23e mencakup persetujuan ulang dengan dan tanpa kuantitas yang dibatalkan.
- S1-R2-F9: partly fixed — Seluruh endpoint legacy telah dicantumkan, tetapi kontrak `approvers` berbeda dengan acceptance criteria.
- S1-R2-F10: fixed — AC41b dan AB14 melarang penambahan alokasi lain pada Recommendation line.
- S1-R2-F11: partly fixed — Batch approval tersedia, tetapi batas transaksi dan cakupan WO belum konsisten.
- S1-R2-F12: fixed — SOP decisions mencantumkan partial unique `maker_sign_off_id` dan empat CHECK sign-off.
- S1-R2-F13: fixed — Definisi Priority dan Confirmed Empty pada product-context.md sesuai BR2 dan BR14.
- S1-R2-F14: fixed — Aktivasi bergantung pada release time yang disimpan setelah backfill lengkap.
- S1-R2-F15: fixed — Supplier lock telah ditambahkan pada urutan replace.

Findings:

- id: S1-R3-F1
  severity: high
  rule: BR20, R3
  path: docs/modules/forecast/recommendation-approval/data.md:215
  evidence: Backfill memasukkan unit berdasarkan kondisi WO terkini. Pemeriksaan `approval_released_at IS NULL` hanya disebut pada statement terakhir. Jika script dijalankan ulang setelah approval pertama pada alur baru, unit tersebut memenuhi kondisi backfill dan dapat berubah menjadi legacy.
  fix: Kunci release setting dan periksa release time sebelum setiap perubahan legacy set. Jika release sudah aktif, script selesai tanpa perubahan.

- id: S1-R3-F2
  severity: high
  rule: BR3, D12, D14, R4
  path: docs/modules/forecast/recommendation-approval/flow.md:140
  evidence: Langkah 3 hanya membaca ulang planning group. WO bulan Maret dapat dibuat dan diajukan setelah pembacaan awal periode. Perpindahan kemudian berlangsung tanpa mengunci unit Maret karena planning group masih sama.
  fix: Baca ulang planning group dan seluruh periode WO setelah item lock. Ulangi transaksi jika himpunan unit berubah. Pastikan WO writer menggunakan penguncian yang kompatibel.

- id: S1-R3-F3
  severity: high
  rule: BR20, BR3, R3
  path: docs/modules/forecast/recommendation-approval/flow.md:145
  evidence: Unit legacy A berstatus DRAFT setelah maker revoke masih dapat memiliki WO APPROVED menurut wo-signature BR23. Jika item berpindah ke unit baru B yang berstatus DRAFT, pemeriksaan tahap mengizinkan perpindahan. Batch approval B kemudian mensyaratkan seluruh WO berstatus DRAFT pada flow.md:252.
  fix: Definisikan pemeriksaan perpindahan lintas flow yang menjaga konsistensi approval, allocation, dan riwayat. Tambahkan kasus perpindahan WO APPROVED dari unit legacy.

- id: S1-R3-F4
  severity: medium
  rule: BR12, S11, R1
  path: docs/modules/forecast/recommendation-approval/flow.md:104
  evidence: Hasil pertama hanya disimpan untuk status 200. Kontrak submit pada api.md:78 menetapkan status 201 untuk keberhasilan pertama. Replay submit berisiko kehilangan hasil tersebut dan gagal pada pemeriksaan lifecycle.
  fix: Simpan hasil seluruh respons sukses signed mutation, termasuk 201 untuk submit.

- id: S1-R3-F5
  severity: medium
  rule: BR12, S11, R1
  path: docs/modules/forecast/recommendation-approval/flow.md:214
  evidence: Algoritma memeriksa jumlah WO sebelum membaca idempotency key. Jika jumlah WO bertambah setelah revise, replay yang sebelumnya berhasil dapat menerima 422. Ini bertentangan dengan AC46 dan aturan pengembalian hasil pertama.
  fix: Periksa replay sebelum validasi yang bergantung pada keadaan bisnis terkini. Pertahankan validasi struktur request dan akses.

- id: S1-R3-F6
  severity: medium
  rule: BR12, BR4
  path: docs/modules/forecast/recommendation-approval/flow.md:101
  evidence: Setelah approval, lifecycle ID adalah APPROVER. Request approve dengan key baru membawa MAKER ID sehingga pemeriksaan nomor 3 menghasilkan `SIGN_OFF_STALE`. Cabang `ALREADY_APPROVED` pada flow.md:115 dan :231 tidak tercapai.
  fix: Bedakan approval yang sudah selesai pada siklus aktif dari MAKER ID milik siklus sebelumnya sebelum menentukan hasil.

- id: S1-R3-F7
  severity: medium
  rule: BR12, BR4, R1
  path: docs/modules/forecast/recommendation-approval/flow.md:34
  evidence: Lifecycle ID ditentukan oleh timestamp terbaru dengan UUID sebagai pemecah seri. Jika MAKER dan APPROVER memiliki timestamp sama, urutan UUID dapat memilih MAKER meskipun unit APPROVED.
  fix: Gunakan ID baris aktif sesuai tahap. Tetapkan urutan lifecycle yang monoton untuk transisi tanpa baris aktif.

- id: S1-R3-F8
  severity: medium
  rule: BR22, D11, R9
  path: docs/modules/forecast/recommendation-approval/api.md:169
  evidence: Riwayat perubahan WO masih dibaca dari WO yang berada dalam unit saat ini. Baris 175 secara eksplisit memindahkan riwayat tersebut bersama WO. Perubahan quantity saat WO berada di FFO kemudian tampil sebagai riwayat FP_LOCAL.
  fix: Simpan identitas unit saat perubahan WO terjadi. Pertahankan data historis yang sudah ada dan tetapkan cara membacanya.

- id: S1-R3-F9
  severity: medium
  rule: D09, S22, R6, R7
  path: docs/modules/forecast/recommendation-approval/flow.md:252
  evidence: Satu unit tidak memiliki batas WO. Batch approval menggunakan satu `UPDATE ... FROM (VALUES ...)` dan satu `createMany` untuk seluruh perubahan WO. Jumlah parameter dan ukuran transaksi dapat melampaui batas yang disebutkan pada baris 262. R7 juga mensyaratkan penanganan unit yang melampaui batas.
  fix: Gunakan operasi set-based dengan parameter terbatas. Tetapkan batas transaksi dan penanganan unit besar yang konsisten dengan R6 dan R7.

- id: S1-R3-F10
  severity: medium
  rule: BR7, BR25, R6
  path: docs/modules/forecast/recommendation-approval/flow.md:252
  evidence: Batch approval menyatakan seluruh WO dari unit yang lolos menjadi APPROVED. BR7 hanya menyetujui WO dengan quantity positif. Penggantian primitive juga belum menyebut pembaruan `updated_by` seperti primitive lama pada `rm-work-order.shared.ts:166`.
  fix: Batasi batch approval pada WO dengan quantity positif. Pertahankan pembaruan metadata dan snapshot primitive yang digantikan.

- id: S1-R3-F11
  severity: high
  rule: BR16, BR27, R5
  path: docs/modules/forecast/recommendation-approval/api.md:189
  evidence: Data cancellation lama dinyatakan tetap. Berdasarkan flow.md:383, cancellation lama 1 ROLL dapat tersimpan sebagai 1 pada alokasi 200 PCS. Cancellation berikutnya sebesar 1 ROLL menambah 100 PCS, sehingga total tersimpan 101 PCS meskipun 200 PCS telah dibatalkan.
  fix: Definisikan rekonsiliasi cancellation historis berdasarkan bukti transaksi dan rasio tersimpan. Pertahankan audit dan verifikasi kuantitas sebelum cutover.

- id: S1-R3-F12
  severity: medium
  rule: D14, R4
  path: docs/modules/forecast/recommendation-approval/flow.md:237
  evidence: Supplier yang berubah hanya ditolak jika berada di luar himpunan supplier terkunci. Jika item X berubah dari supplier A ke B, dan B sudah dikunci untuk item Y, perubahan lolos. AC55 mengharapkan `SUPPLIER_CHANGED`.
  fix: Bandingkan preferred supplier setiap item sebelum dan sesudah item lock.

- id: S1-R3-F13
  severity: medium
  rule: BR16, R12
  path: docs/modules/forecast/recommendation-approval/api.md:184
  evidence: `has_allocation` bernilai false ketika allocated quantity sama dengan cancelled quantity. Baris alokasi masih ada, sehingga BR16 tetap melarang reset dan discard. UI akan mengaktifkan tindakan yang ditolak backend.
  fix: Definisikan `has_allocation` berdasarkan keberadaan baris alokasi, termasuk alokasi yang dibatalkan seluruhnya.

- id: S1-R3-F14
  severity: low
  rule: BR27, R3
  path: docs/modules/forecast/recommendation-approval/README.md:215
  evidence: AC27c dan AC45 mengharapkan 409 dari `approvers` read. Kontrak collection endpoint pada api.md:209 menetapkan bahwa unit selesai dan unit alur baru dikeluarkan dari hasil.
  fix: Selaraskan acceptance criteria dengan kontrak collection endpoint dan uji hasil setelah filter.

- id: S1-R3-F15
  severity: low
  rule: D13
  path: docs/modules/forecast/recommendation-approval/data.md:165
  evidence: Definisi tabel mewajibkan `po_slug` null untuk move event. CHECK yang dirinci hanya mewajibkan `work_order_id` terisi dan belum menjamin kondisi null tersebut.
  fix: Lengkapi CHECK untuk kedua bentuk event beserta kolom wajib dan kolom yang harus null.

Coverage: Seluruh 15 temuan S1 ronde 2, keputusan D1–D8, arahan R1–R13 terkait slice S1, serta delta model data, constraints, lifecycle, migration, cutover, allocation, dan history.

Limitations: Review berada pada tahap DESIGN. Identitas commit mengikuti delta yang diberikan. Tidak ada file yang diubah, perintah Git, test, atau gate yang dijalankan.
## Slice S2

Verdict: REVISE

Summary: [Certain] Delta sudah memperbaiki sebagian besar temuan S2. Risiko masih terbuka pada idempotensi, konsistensi satuan pembatalan, batas transaksi, concurrency, dan pemilihan unit bulk approve.

Round 2 findings of slice S2:

- S2-R2-F1: partly fixed — Hasil pertama disimpan, tetapi validasi jumlah WO masih mendahului pemeriksaan replay.
- S2-R2-F2: partly fixed — Supplier di luar kumpulan lock ditolak, tetapi perubahan menuju supplier yang sudah dikunci belum ditolak sesuai R4.
- S2-R2-F3: partly fixed — Konversi cancellation sudah benar untuk transaksi baru, tetapi nilai historis belum ditangani.
- S2-R2-F4: partly fixed — Penulisan lintas slot sudah menggunakan batch, tetapi transaksi satu unit belum memiliki batas WO.
- S2-R2-F5: partly fixed — Filter dan cursor tersedia, tetapi definisi READY belum mencakup semua penyebab kegagalan approve.
- S2-R2-F6: fixed — Request menggunakan discriminated union `SIGNED` dan `EMPTY`, dengan klasifikasi terpisah.
- S2-R2-F7: fixed — AC23d dan AC23e sesuai perhitungan D4 dan A8.
- S2-R2-F8: fixed — Event pembuatan dan penghapusan Draft PO tersimpan secara append-only.
- S2-R2-F9: fixed — BR28 dan AC41b melarang penambahan allocation legacy pada Recommendation line.
- S2-R2-F10: partly fixed — Category picker memeriksa read key, tetapi belum memeriksa candidate key pada kategori yang sama.
- S2-R2-F11: fixed — Definisi Priority dan Confirmed Empty telah diselaraskan.
- S2-R2-F12: fixed — BR5 menunjuk `candidates.service.ts:186–193` dengan benar.

Findings:

- id: S2-R3-F1
  severity: high
  rule: S11, BR12, R1
  path: docs/modules/forecast/recommendation-approval/flow.md:214–220
  evidence: Bulk approve berhasil dengan 1900 WO. Setelah revision menambah jumlah WO menjadi 2100, replay request yang sama dapat menerima 422 sebelum membaca hasil tersimpan. Selain itu, `flow.md:104` hanya menyimpan respons 200, sedangkan `api.md:78` menetapkan submit berhasil dengan 201.
  fix: Periksa replay sebelum validasi yang bergantung pada kondisi database terkini. Simpan hasil seluruh respons sukses, termasuk submit dengan 201.

- id: S2-R3-F2
  severity: medium
  rule: BR12, A17
  path: docs/modules/forecast/recommendation-approval/flow.md:99–118
  evidence: Setelah approve, lifecycle id adalah id APPROVER. Request dengan key baru membawa id MAKER sehingga pemeriksaan nomor 3 mengembalikan `SIGN_OFF_STALE`. Cabang `ALREADY_APPROVED` yang dijanjikan A17 tidak tercapai.
  fix: Tetapkan urutan pemeriksaan yang membedakan approval selesai pada siklus aktif dan sign-off dari siklus sebelumnya.

- id: S2-R3-F3
  severity: medium
  rule: D14, R4
  path: docs/modules/forecast/recommendation-approval/flow.md:175–176
  evidence: Item X memakai supplier A dan item Y memakai supplier B. Preferred supplier X berubah menjadi B sebelum item lock diperoleh. Karena B sudah termasuk kumpulan supplier yang dikunci, perubahan tersebut lolos meskipun R4 dan AC55 meminta `SUPPLIER_CHANGED`.
  fix: Bandingkan preferred supplier setiap item sebelum dan sesudah item lock. Tolak unit yang mengalami perubahan.

- id: S2-R3-F4
  severity: high
  rule: BR16, D4, R5
  path: docs/modules/forecast/recommendation-approval/api.md:189
  evidence: Delta menyatakan “Rows already stored do not change”. Allocation 300 PCS pada line 3 ROLL dengan rasio 100 dapat memiliki cancellation historis sebesar 1 setelah pembatalan 1 ROLL. Pembatalan 1 ROLL berikutnya menghasilkan 101 PCS, padahal jumlah yang benar adalah 200 PCS.
  fix: Definisikan normalisasi cancellation historis sebelum writer baru digunakan. Tambahkan migration test dan pengujian cancellation lanjutan.

- id: S2-R3-F5
  severity: medium
  rule: D09, S22, R6, R7
  path: docs/modules/forecast/recommendation-approval/flow.md:252–275
  evidence: Request satu unit tidak memiliki batas WO. Chunking hanya ditetapkan untuk insert Draft PO, sedangkan batch WO approval menggunakan satu `UPDATE ... FROM (VALUES ...)`. Jumlah parameter dapat melampaui batas PostgreSQL. R7 juga meminta respons untuk unit yang melampaui batas WO.
  fix: Tetapkan batas transaksi untuk unit tunggal, batas parameter setiap statement, dan respons ketika batas terlampaui.

- id: S2-R3-F6
  severity: high
  rule: BR7, BR14, R6
  path: docs/modules/forecast/recommendation-approval/flow.md:252–255
  evidence: Batch approval menetapkan APPROVED untuk “all WOs of the passing units”. Unit dengan WO 30 kg dan WO 0 kg akan mengubah kedua WO. BR7 hanya mengizinkan approval WO dengan quantity di atas 0.
  fix: Batasi UPDATE dan change rows pada WO positif dari entry `SIGNED`. Entry `EMPTY` hanya menulis confirmation.

- id: S2-R3-F7
  severity: high
  rule: BR3, D14, R4
  path: docs/modules/forecast/recommendation-approval/flow.md:140–145
  evidence: Planning group move membaca daftar bulan sebelum memperoleh lock. Apabila WO Februari dibuat dan diajukan setelah pembacaan tersebut, pemeriksaan ulang planning group tetap dapat lolos. Unit Februari yang WAITING_APPROVAL tidak termasuk kumpulan lock.
  fix: Validasi ulang seluruh unit dan periode terdampak setelah item lock. Ulangi transaksi apabila kumpulan lock berubah.

- id: S2-R3-F8
  severity: medium
  rule: BR7, BR8, R7, R13
  path: docs/modules/forecast/recommendation-approval/api.md:76
  evidence: Definisi READY mencantumkan `SUPPLIER_MISSING`, `RATE_MISSING`, dan `RM_PERIOD_FINALIZED`, tetapi melewatkan `SIGN_OFF_STALE`. Sebanyak 200 unit dengan MAKER fingerprint berbeda dapat terus memenuhi filter READY dan menghalangi unit siap berikutnya.
  fix: Gunakan seluruh kondisi kesiapan approve, termasuk perbandingan fingerprint terhadap MAKER snapshot, sebelum pagination.

- id: S2-R3-F9
  severity: medium
  rule: BR8, S22, R7
  path: docs/modules/forecast/recommendation-approval/ui.md:187–190
  evidence: Dialog membentuk batch 200 unit siap, kemudian checkbox menambahkan seluruh entry `EMPTY`. Tambahan satu unit kosong menghasilkan 201 entry dan respons 400.
  fix: Terapkan batas unit dan WO terhadap gabungan entry `SIGNED` dan `EMPTY` sebelum preview.

- id: S2-R3-F10
  severity: medium
  rule: BR22, R9
  path: docs/modules/forecast/recommendation-approval/api.md:169–175
  evidence: Riwayat WO masih dibaca berdasarkan keanggotaan unit sekarang. Perpindahan WO dari FFO ke FP_LOCAL memindahkan riwayat perubahan lama ke FP_LOCAL. Ini mempertahankan masalah identitas historis pada S1-R2-F7.
  fix: Pertahankan identitas unit saat setiap perubahan WO terjadi. Gunakan identitas tersebut dalam history read.

- id: S2-R3-F11
  severity: medium
  rule: A16, BR28, R10
  path: docs/modules/forecast/recommendation-approval/flow.md:361–362
  evidence: Delta mengizinkan allocation legacy pada line baru dalam Recommendation Draft PO. `README.md:377` menetapkan bahwa legacy flow tidak pernah menambahkan allocation pada draft tersebut.
  fix: Selaraskan aturan replace dengan A16. Tambahkan acceptance criterion untuk penambahan allocation legacy melalui line baru.

- id: S2-R3-F12
  severity: medium
  rule: BR16, R12
  path: docs/modules/forecast/recommendation-approval/api.md:184
  evidence: `has_allocation` bernilai false ketika allocated quantity sama dengan cancelled quantity. Allocation tersebut masih ada, sehingga UI mengaktifkan Reset atau Hapus meskipun BR16 melarangnya.
  fix: Hitung `has_allocation` berdasarkan keberadaan allocation row, termasuk allocation yang seluruh quantity-nya dibatalkan.

- id: S2-R3-F13
  severity: medium
  rule: S05, D7, R11
  path: docs/modules/forecast/recommendation-approval/ui.md:32
  evidence: Pemegang `purchase:po:local:candidate-approve` dan `purchase:po:import:read` dapat melihat kategori import pada picker. Endpoint Kandidat WO kategori import tetap menolak akses karena candidate key kategori import tidak tersedia.
  fix: Batasi pilihan kategori legacy pada kategori yang memenuhi permission list dan read secara bersamaan.

Coverage: Delta commit `89f0f007c5`, 12 temuan S2 ronde 2, keputusan D1–D8, dan arah perbaikan R1–R13. Pemeriksaan mencakup transaksi approve, grouping, allocation, duplicate prevention BR26, replace, revision, cancellation, draft deletion, commercial approval, dan separation of duties Purchase.

Limitations: Identitas commit mengikuti informasi review yang diberikan. Pemeriksaan terbatas pada delta dan source yang diizinkan. Tidak ada perubahan file, perintah Git, test, atau gate yang dijalankan.
## Slice S3

Verdict: REVISE
Summary: [Certain] Delta telah memperbaiki sebagian besar temuan ronde 2. Masih terdapat konflik pada idempotensi, batas bulk approve, penutupan akses legacy, dan penguncian data.

Round 2 findings of slice S3:

- S3-R2-F1: partly fixed — Penyimpanan request hash dan hasil tersedia, tetapi aturan replay bertentangan dengan status 201 submit.
- S3-R2-F2: fixed — BR7 mewajibkan kesamaan tiga fingerprint. BR13 memisahkan pemeriksaan reject.
- S3-R2-F3: partly fixed — Discriminated union tersedia, tetapi penambahan unit kosong dapat melampaui batas request.
- S3-R2-F4: partly fixed — Matriks endpoint legacy tersedia, tetapi kondisi penutupan akses baca belum konsisten.
- S3-R2-F5: fixed — Pemeriksaan scope berjalan sebelum pencarian unit, dengan pengujian AC50.
- S3-R2-F6: fixed — Supplier lock ditambahkan pada replace dan cakupan writer audit ditetapkan.
- S3-R2-F7: partly fixed — Response revise dan kategori PO diperbaiki, tetapi DTO `draft-pos` belum lengkap.
- S3-R2-F8: partly fixed — Filter dan cursor tersedia, tetapi batas WO untuk satu unit dihapus.
- S3-R2-F9: partly fixed — API memisahkan error request dan cause unit, tetapi pemetaan UI belum konsisten.
- S3-R2-F10: partly fixed — Activity log berada di controller setelah commit, tetapi jumlah statement masih bergantung pada jumlah WO.
- S3-R2-F11: fixed — Event pembuatan Draft PO disimpan secara append-only.
- S3-R2-F12: fixed — AC23d dan AC23e menerapkan perhitungan D4.
- S3-R2-F13: fixed — Permission matrix menggunakan `forecast:rm:unfinalize`.
- S3-R2-F14: fixed — Definisi Priority dan Confirmed Empty telah diselaraskan.
- S3-R2-F15: fixed — BR5 merujuk `candidates.service.ts:186-193`.

Findings:

- id: S3-R3-F1
  severity: high
  rule: S11, T08, R1
  path: docs/modules/forecast/recommendation-approval/flow.md:104
  evidence: Hasil pertama hanya disimpan untuk status 200, sedangkan `api.md:78` menetapkan status 201 untuk submit. Submit yang berhasil dapat kehilangan hasil replay yang diwajibkan AC16f. Pemeriksaan jumlah WO pada langkah pertama approve juga dapat menggagalkan replay ketika jumlah WO berubah setelah transaksi awal.
  fix: Simpan hasil seluruh status sukses, termasuk 201. Periksa replay sebelum validasi keadaan bisnis yang dapat berubah. Tambahkan pengujian replay setelah perubahan jumlah WO dan pengujian scope key antar-actor.

- id: S3-R3-F2
  severity: medium
  rule: BR12, R1
  path: docs/modules/forecast/recommendation-approval/flow.md:101
  evidence: Lifecycle unit APPROVED adalah ID APPROVER. Request approve membawa ID MAKER. Pemeriksaan lifecycle menghasilkan `SIGN_OFF_STALE` sebelum cabang `ALREADY_APPROVED` pada baris 115 dapat berjalan.
  fix: Definisikan pemeriksaan khusus untuk MAKER yang telah disetujui oleh APPROVER aktif. Pertahankan penolakan terhadap MAKER dari siklus sebelumnya.

- id: S3-R3-F3
  severity: medium
  rule: S22, D09, R6, R7
  path: docs/modules/forecast/recommendation-approval/api.md:105
  evidence: R7 meminta 413 untuk unit yang melampaui batas WO. Delta menghapus batas untuk request satu unit. `flow.md:262–275` membagi insert menjadi chunk, tetapi keseluruhan transaksi tetap tidak memiliki batas jumlah WO. Jumlah statement juga bertambah mengikuti jumlah chunk.
  fix: Terapkan batas WO dan response 413 sesuai R7. Selaraskan strategi batch dengan jumlah query yang ditetapkan R6.

- id: S3-R3-F4
  severity: medium
  rule: BR7, BR14, R7
  path: docs/modules/forecast/recommendation-approval/api.md:76
  evidence: Definisi `READY` tidak mencantumkan `SIGN_OFF_STALE` akibat perbedaan fingerprint MAKER. Definisi `EMPTY` juga mencakup unit legacy yang kosong dan belum dikonfirmasi. Kedua kondisi dapat memasukkan unit yang pasti ditolak ke dalam cakupan approve-all.
  fix: Selaraskan filter `READY` dan `EMPTY` dengan seluruh kondisi klasifikasi approve. Pastikan unit legacy tidak menjadi kandidat konfirmasi kosong alur baru.

- id: S3-R3-F5
  severity: medium
  rule: BR8, D6, R2, R7
  path: docs/modules/forecast/recommendation-approval/ui.md:190
  evidence: Dialog membentuk batch hingga 200 unit siap, kemudian checkbox menambahkan seluruh unit kosong. Sebanyak 200 unit siap ditambah satu unit kosong menghasilkan request 201 unit dan status 400. Selain itu, AC20e belum membedakan bulan entry `SIGNED` dari bulan entry `EMPTY`.
  fix: Terapkan batas pada gabungan kedua jenis entry sebelum preview. Selaraskan AC20e dengan AC44 dan kontrak multi-month.

- id: S3-R3-F6
  severity: medium
  rule: BR27, D7, R3
  path: docs/modules/forecast/recommendation-approval/api.md:209
  evidence: AC27c dan AC45 menetapkan 409 untuk akses `approvers` pada unit legacy selesai atau unit alur baru. Tabel endpoint hanya menghilangkan unit tersebut dari hasil. Kondisi penolakan ketika tidak ada unit legacy tersisa juga belum ditetapkan untuk daftar kandidat.
  fix: Tetapkan response daftar campuran dan penolakan setelah akses legacy ditutup. Selaraskan AC27c, AC45, dan cakupan chore retirement, termasuk route, grant RBAC, serta guard UI.

- id: S3-R3-F7
  severity: medium
  rule: S01, R11
  path: docs/modules/forecast/recommendation-approval/ui.md:32
  evidence: Pengguna dengan `purchase:po:local:candidate-approve` dan `purchase:po:import:read` mendapat pilihan kategori import. Namun, `api.md:207` menolak akses daftar import karena pengguna tidak memiliki candidate key import.
  fix: Gunakan irisan kategori yang dapat dibaca dan kategori kandidat yang diizinkan. Uji kombinasi permission lintas kategori.

- id: S3-R3-F8
  severity: high
  rule: BR20, D7, R3
  path: docs/modules/forecast/recommendation-approval/data.md:215
  evidence: Backfill dinyatakan idempotent, tetapi pemeriksaan `approval_released_at IS NULL` hanya berlaku pada statement terakhir. Pengulangan script setelah unit alur baru disetujui dapat menambahkan unit tersebut ke legacy set.
  fix: Periksa release setting di bawah lock sebelum mengisi legacy set. Setelah cutover, pengulangan script harus menghasilkan nol perubahan.

- id: S3-R3-F9
  severity: high
  rule: BR3, D14, R4
  path: docs/modules/forecast/recommendation-approval/flow.md:140
  evidence: Planning group move membaca daftar bulan sebelum mengambil lock. Setelah item lock, langkah ketiga hanya membaca ulang planning group. WO baru yang dibuat pada bulan Februari di antara kedua pembacaan dapat ikut berpindah tanpa pemeriksaan stage unit tujuan Februari.
  fix: Validasi ulang seluruh cakupan bulan dan unit setelah lock. Ulangi transaksi ketika cakupan berubah. Tambahkan pengujian race move terhadap pembuatan WO pada bulan lain.

- id: S3-R3-F10
  severity: medium
  rule: D14, R4
  path: docs/modules/forecast/recommendation-approval/flow.md:176
  evidence: `SUPPLIER_CHANGED` hanya berlaku jika supplier baru berada di luar locked set. Jika item X berubah dari supplier A ke B dan item Y sudah memakai B, perubahan X lolos pemeriksaan. AC55 mewajibkan penolakan ketika preferred supplier berubah.
  fix: Bandingkan preferred supplier per item sebelum dan sesudah item lock. Tambahkan skenario kedua supplier berada dalam locked set.

- id: S3-R3-F11
  severity: medium
  rule: H01, BR22, R12
  path: docs/modules/forecast/recommendation-approval/api.md:74
  evidence: Response `draft-pos` telah menambahkan `po_category`. Namun, kontrak masih belum menetapkan identitas WO, item, quantity, snapshot Priority, dan `allocated_qty` yang dibutuhkan `ui.md:125`.
  fix: Lengkapi DTO row dan paged envelope sesuai seluruh kebutuhan tab Draft PO per WO.

- id: S3-R3-F12
  severity: medium
  rule: BR16, BR24, R12
  path: docs/modules/forecast/recommendation-approval/api.md:184
  evidence: `has_allocation` bernilai true hanya ketika allocated melebihi cancelled. WO dengan allocation 100 kg yang seluruhnya dibatalkan menghasilkan false. UI kemudian mengaktifkan Reset dan Hapus meskipun BR16 dan AC23c masih melarang tindakan tersebut.
  fix: Hitung `has_allocation` berdasarkan keberadaan allocation. Uji allocation yang seluruh quantity-nya dibatalkan.

- id: S3-R3-F13
  severity: medium
  rule: H01, BR8, R12
  path: docs/modules/forecast/recommendation-approval/ui.md:444
  evidence: Form Setujui masih memetakan 422 menjadi cause per unit. `api.md:119` menetapkan 422 `RECOMMENDATION_BATCH_TOO_LARGE` sebagai error seluruh request. `api.md:233` juga belum menentukan response `SUPPLIER_CHANGED` untuk single-unit approve.
  fix: Lengkapi pemetaan HTTP error per endpoint. Tampilkan error seluruh request melalui dialog dan gunakan result row untuk cause pada response bulk 200.

- id: S3-R3-F14
  severity: low
  rule: S11
  path: docs/modules/forecast/recommendation-approval/api.md:232
  evidence: Rule S11 menetapkan kode `IDEMPOTENCY_CONFLICT`, sedangkan delta memperkenalkan `RECOMMENDATION_IDEMPOTENCY_CONFLICT` ketika menggunakan primitive `assertSameRequest`.
  fix: Selaraskan kode error dengan S11 dan kontrak primitive yang digunakan.

Coverage: Delta ronde 3, seluruh 15 temuan S3 ronde 2, penerapan D1–D8 dan R1–R13, kontrak API, RBAC, act-as, legacy cutover, replay, batas bulk, activity log, abuse cases, serta konsumen endpoint pada UI.

Limitations: SHA tidak diverifikasi secara independen karena Git dilarang. Review terbatas pada delta dan pemeriksaan konteks yang diizinkan. Tidak ada file yang diubah, dan tidak ada test atau gate yang dijalankan.
## Slice S4

Verdict: REVISE

Summary: [Certain] Delta ronde 3 memperbaiki sebagian besar temuan S4. Masih ada ketidaksesuaian pada replay, batas persetujuan massal, seleksi unit kosong, akses legacy, dan riwayat unit.

Round 2 findings of slice S4:

- S4-R2-F1: partly fixed — Hasil pertama disimpan, tetapi pemeriksaan batas WO mendahului replay.
- S4-R2-F2: partly fixed — Lifecycle ID tersedia, tetapi penyimpanan hasil hanya berlaku untuk 200, sedangkan Submit menghasilkan 201.
- S4-R2-F3: partly fixed — Payload `SIGNED` dan `EMPTY` tersedia, tetapi seleksi masih mencakup unit kosong yang sudah dikonfirmasi.
- S4-R2-F4: partly fixed — Cursor dan filter tersedia, tetapi batas WO untuk satu unit dihapus, bertentangan dengan R7.
- S4-R2-F5: partly fixed — Kedua cakupan dibedakan, tetapi sumber seleksi unit kosong masih bertentangan antara UI dan API.
- S4-R2-F6: fixed — Provisioning Manager SC mencakup permission pembacaan layar.
- S4-R2-F7: partly fixed — Category picker menggunakan purchase read key, tetapi belum memeriksa candidate key per kategori.
- S4-R2-F8: fixed — `DRAFT_PO_CREATED` dan `PO_ALLOCATED` memiliki event persisten.
- S4-R2-F9: fixed — Total Kandidat WO mencakup WO DRAFT dengan alokasi.
- S4-R2-F10: partly fixed — Cause codes telah dipetakan, tetapi beberapa kondisi tombol dan request-level errors masih belum konsisten.
- S4-R2-F11: partly fixed — Kontrol Reset dan Hapus dinonaktifkan berdasarkan `has_allocation`, tetapi definisi field tersebut terlalu sempit.
- S4-R2-F12: fixed — Kandidat WO masuk daftar invalidasi setelah approve dan revise.
- S4-R2-F13: fixed — Definisi Priority dan Confirmed Empty mengikuti BR2 dan BR14.
- S4-R2-F14: fixed — Setujui disembunyikan pada stage APPROVED.

Findings:

- id: S4-R3-F1
  severity: medium
  rule: R1, BR12, S11, DS-M07
  path: docs/modules/forecast/recommendation-approval/flow.md:104
  evidence: Hasil pertama hanya disimpan untuk respons 200. Submit menghasilkan 201 menurut `api.md:78`. Akibatnya, pengiriman ulang Submit yang kehilangan respons tidak memperoleh hasil pertama sebagaimana AC16f.
  fix: Simpan hasil seluruh mutasi sukses, termasuk Submit dengan respons 201. Pertahankan respons 200 untuk replay.

- id: S4-R3-F2
  severity: medium
  rule: R1, BR12
  path: docs/modules/forecast/recommendation-approval/flow.md:214
  evidence: Pemeriksaan batas 2.000 WO mendahului pemeriksaan idempotency pada langkah kedua. Jika jumlah WO berubah setelah persetujuan pertama, replay dapat menghasilkan 422 meskipun hasil pertama sudah tersimpan.
  fix: Jalankan pemeriksaan replay sebelum validasi yang bergantung pada kondisi unit saat ini.

- id: S4-R3-F3
  severity: medium
  rule: R1, BR12, A17
  path: docs/modules/forecast/recommendation-approval/flow.md:101
  evidence: Setelah approve, lifecycle ID menjadi ID APPROVER. Request dengan key baru dan MAKER ID sebelumnya langsung ditolak oleh pemeriksaan ketiga. Hasil `ALREADY_APPROVED` yang dijanjikan pada baris 115 tidak tercapai.
  fix: Selaraskan urutan klasifikasi persetujuan yang sudah selesai dengan pemeriksaan lifecycle. Pertahankan penolakan terhadap request dari siklus sebelumnya.

- id: S4-R3-F4
  severity: medium
  rule: R6, R7, S22
  path: docs/modules/forecast/recommendation-approval/api.md:104
  evidence: R7 menetapkan 413 untuk satu unit yang melampaui batas WO. Delta menghapus batas tersebut. AC54 bahkan mewajibkan persetujuan satu unit berisi 2.500 WO. Pembagian statement dalam chunk tidak membatasi ukuran transaksi.
  fix: Terapkan batas WO per unit dan respons 413 sesuai R7. Tampilkan alasan serta tindakan pemulihan pada dialog.

- id: S4-R3-F5
  severity: medium
  rule: R2, R7, BR8, BR14
  path: docs/modules/forecast/recommendation-approval/ui.md:187
  evidence: Dialog membentuk batch hingga 200 unit siap. Checkbox pada baris 190 kemudian menambahkan setiap unit kosong. Batch 200 unit siap dan satu unit kosong menghasilkan 201 entri dan ditolak dengan 400.
  fix: Hitung ulang batas berdasarkan seluruh entri `SIGNED` dan `EMPTY`. Tampilkan cakupan akhir sebelum preview dan persetujuan.

- id: S4-R3-F6
  severity: medium
  rule: R2, R7, BR14, AC9
  path: docs/modules/forecast/recommendation-approval/ui.md:190
  evidence: Seleksi menggunakan `empty = true`, sehingga unit CONFIRMED_EMPTY dapat ikut dihitung. `api.md:97` juga mengarahkan sumber entri ke GET units dengan filter EMPTY, sedangkan UI melarang pembacaan ulang cakupan terpilih. AC9 mengharapkan empat entri tanpa langkah mencentang checkbox.
  fix: Batasi unit kosong pada unit alur baru yang belum dikonfirmasi. Ambil entri dari seleksi eksplisit untuk Setujui terpilih. Tambahkan langkah mencentang checkbox pada AC9.

- id: S4-R3-F7
  severity: medium
  rule: R11, BR21, BR27
  path: docs/modules/forecast/recommendation-approval/ui.md:32
  evidence: Pengguna dengan `purchase:po:local:candidate-approve` dan `purchase:po:fragrance:read` dapat melihat kategori fragrance pada picker. Endpoint kategori fragrance tetap membutuhkan candidate key kategori tersebut dan menghasilkan 403.
  fix: Untuk pengguna legacy, gunakan irisan permission pembacaan dan candidate key pada kategori terkait. Sesuaikan ketersediaan tindakan dengan permission masing-masing endpoint.

- id: S4-R3-F8
  severity: medium
  rule: R9, BR22
  path: docs/modules/forecast/recommendation-approval/api.md:169
  evidence: Riwayat WO masih dibaca dari WO yang menjadi anggota unit saat ini. Setelah WO pindah dari FFO ke FP_LOCAL, riwayat perubahan WO sebelumnya ikut pindah. R9 mengharuskan identitas unit historis tetap tersimpan.
  fix: Simpan identitas unit pada saat setiap event WO terjadi. Pastikan riwayat sebelum perpindahan tetap tersedia pada unit asal.

- id: S4-R3-F9
  severity: medium
  rule: R12, BR16, AC52
  path: docs/modules/forecast/recommendation-approval/api.md:184
  evidence: `has_allocation` bernilai true hanya jika `allocated_qty > cancelled_qty`. WO dengan alokasi 100 kg yang seluruhnya dibatalkan masih memiliki allocation row. UI akan mengaktifkan Reset dan Hapus meskipun BR16 melarangnya.
  fix: Definisikan `has_allocation` berdasarkan keberadaan allocation row. Tambahkan kasus alokasi yang seluruhnya dibatalkan pada AC52.

- id: S4-R3-F10
  severity: medium
  rule: R12, DS-G05, BR24
  path: docs/modules/forecast/recommendation-approval/ui.md:297
  evidence: Alasan pertama adalah “Pilih unit dulu”, padahal Setujui Semua yang Siap harus bekerja tanpa seleksi. Alasan Konfirmasi Kosong juga memeriksa kondisi kosong saja, sehingga seleksi yang seluruhnya CONFIRMED_EMPTY tidak memperoleh alasan yang tepat.
  fix: Tetapkan kondisi nonaktif dan alasan secara independen untuk setiap tombol massal berdasarkan unit yang memenuhi syarat.

- id: S4-R3-F11
  severity: medium
  rule: R12, DS-M01, DS-W03
  path: docs/modules/forecast/recommendation-approval/ui.md:443
  evidence: Form Setujui memetakan 422 sebagai cause per unit. `api.md:119` menetapkan `RECOMMENDATION_BATCH_TOO_LARGE` sebagai kegagalan seluruh request. Dialog belum menentukan penanganan yang sesuai.
  fix: Pisahkan pesan request-level dari hasil per unit. Tampilkan alasan dan tindakan untuk memperkecil batch.

- id: S4-R3-F12
  severity: medium
  rule: R3, D7, BR24
  path: docs/modules/forecast/recommendation-approval/ui.md:31
  evidence: Unit legacy tetap menggunakan kontrol dan petunjuk lama. Delta API menutup sign, revoke, dan tindakan lama pada setiap unit legacy yang selesai. Pengguna masih dapat melihat tindakan yang akan ditolak dengan `RECOMMENDATION_LEGACY_CLOSED`.
  fix: Sertakan kondisi selesai pada respons unit legacy. Sesuaikan kontrol dan indikator layar dengan penutupan akses tersebut.

- id: S4-R3-F13
  severity: medium
  rule: BR21, D5, AC49, AC51
  path: docs/modules/forecast/recommendation-approval/README.md:243
  evidence: AC49 menggunakan Purchase untuk membuka total Kandidat WO alur baru, tetapi permission matrix menolaknya. AC51 menggunakan Manager SC dan mengharapkan Mulai Revisi, padahal tindakan tersebut membutuhkan `forecast:rm:submit`.
  fix: Gunakan aktor dengan permission yang sesuai. Nyatakan pemegang kedua key secara eksplisit apabila dibutuhkan oleh skenario.

- id: S4-R3-F14
  severity: low
  rule: R3, AC27c, AC45
  path: docs/modules/forecast/recommendation-approval/README.md:239
  evidence: AC27c dan AC45 mengharapkan 409 untuk `approvers` read. `api.md:209` menetapkan bahwa endpoint tersebut menghilangkan unit yang tidak memenuhi syarat dari respons.
  fix: Selaraskan acceptance criteria endpoint koleksi dengan perilaku penyaringan pada kontrak API.

Coverage: Seluruh 14 temuan S4 ronde 2, penerapan D1–D8 dan R1–R13 dalam lingkup S4, serta delta terkait persetujuan, grouping preview, riwayat, permission, blocking indicators, Kandidat WO, dan acceptance criteria. Q30 tetap terpenuhi.

Limitations: Review terbatas pada delta dan konteks perbaikan yang diizinkan. Bagian print dan layar yang tidak berubah tidak ditinjau ulang. Tidak ada file yang diubah, perintah git, test, atau gate yang dijalankan.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding below is ACCEPTED for the doc author to fix. Duplicates across slices share one fix. The doc author
checks every cited path:line before the fix; a claim that does not hold is reported back with evidence (L207).

### Orchestrator check of the allocation cancel units (S1-R3-F11, S2-R3-F4)

The claim holds, and the defect is older than this feature:
- `allocated_qty` is in the item unit: `orderedEqualsManualPlusAllocated` (`purchase-order.shared.ts:466-474`) compares
  `quantityInItemUnit(ordered)` with `quantityInItemUnit(manual) + allocated`.
- The PO cancel (`po.service.ts:1634-1700`) checks `item cancel_qty = sum(allocation cancel_qty) + manual_cancel_qty`
  (`assertCancellationDistribution`, `purchase-order.shared.ts:240-253`), so the allocation `cancel_qty` is in the line
  unit. The service adds it to `cancelled_qty` (item unit) without a conversion.
- The web cancel dialog (`apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:54-69`) fills each
  allocation `cancel_qty` up to `active_qty` (item unit) from a remainder in the line unit.
- Production has no `item_unit_ratio_n` column yet (read-only probe 2026-12-24 on `mandalika`, `flamboyan`,
  `performance`: "column i.item_unit_ratio_n does not exist"). No production row is wrong today. The defect ships with
  item release 1.

### User decision of this round (L022)

- D9 (S1-R3-F11, S2-R3-F4): the user chose to fix the cancel units on this branch, with a data repair migration.
  The user accepts that the defect reaches production when item release 1 ships first.
  Direction: the API converts each allocation `cancel_qty` (line unit) to the item unit with the line ratio before the
  compare and the store. The web cancel dialog converts `active_qty` to the line unit before it fills the buckets.
  A data-preserving migration repairs every stored row of a line with a ratio other than 1: `cancelled_qty` =
  `cancelled_qty * n / d`, rounded to the column scale. Before any pre-fix row exists in the converted form, every such row
  is unconverted, so the repair runs once. The migration refuses (raises) when a repaired value would exceed
  `allocated_qty`, and it reports the row count. Add BR and AC rows, and a migration rehearsal on a production dump in the
  plan (memory rule: production data is never reset; `migrate deploy` only).

### Fix directions (inside the approved rules)

- R14 Replay order (S1-R3-F4, S1-R3-F5, S2-R3-F1, S3-R3-F1, S4-R3-F1, S4-R3-F2): check the idempotency key first,
  before every bound or state check. Store the first result for every success status (200 and 201).
- R15 Lifecycle id (S1-R3-F6, S1-R3-F7, S2-R3-F2, S3-R3-F2, S4-R3-F3): use a monotonic id (the sign-off row bigint
  id or a unit revision counter), never a timestamp with a UUID tie-break. An approve that carries the MAKER id that the
  current APPROVER row approved answers ALREADY_APPROVED, not SIGN_OFF_STALE.
- R16 Planning group move (S1-R3-F2, S2-R3-F7, S3-R3-F9, S1-R3-F3): after the locks, read the planning group and the
  month set again. On a change, answer 409 with a retry cause. A move of an item that has a WO in an unfinished legacy
  unit, in any moved month, answers 409 (technical default; write it as an ASSUMPTION for the start bundle).
- R17 Backfill (S1-R3-F1, S3-R3-F8): the backfill runs as one transaction that stops at once when the release time
  exists. Every statement keeps the guard.
- R18 Bounds (S1-R3-F9, S2-R3-F5, S3-R3-F3, S4-R3-F4): one unit is always accepted; AC54 stays. A request of several
  units has a total WO cap. Chunk every batch statement (UPDATE included) to a fixed row count. The query count is
  ceil(rows / chunk) per statement. Replace the 413 of R7 with this rule and state it in api.md.
- R19 Batch approval (S1-R3-F10, S2-R3-F6): set APPROVED only on WOs with qty > 0 (BR7). Write `updated_by` like
  the old primitive (`rm-work-order.shared.ts:166`).
- R20 Supplier change (S1-R3-F12, S2-R3-F3, S3-R3-F10): compare the preferred supplier per item (item → supplier map
  of the first read), not the membership in the locked set.
- R21 WO history (S1-R3-F8, S2-R3-F10, S4-R3-F8): the WO history of a unit keeps the unit identity at the time of the
  change (a snapshot column on the change row, or the move events as membership windows). Old rows without the snapshot
  show under the current unit; say so.
- R22 Allocation flag (S1-R3-F13, S2-R3-F12, S3-R3-F12, S4-R3-F9): `has_allocation` is true when any allocation
  row exists, also when it is fully cancelled.
- R23 Legacy allocations (S2-R3-F11): any line of a Recommendation Draft PO refuses a legacy allocation (README A16).
- R24 Bulk scope (S2-R3-F8, S2-R3-F9, S3-R3-F4, S3-R3-F5, S4-R3-F5, S4-R3-F6, S4-R3-F10): READY excludes units with
  SIGN_OFF_STALE. EMPTY excludes legacy units and CONFIRMED_EMPTY units. The dialog fills ready units up to the cap minus
  the selected empty units and shows the rest. Fix the button reasons for approve-all without a selection and for a
  selection of confirmed empty units. Fix the month split of AC20e.
- R25 Legacy reads and screens (S1-R3-F14, S3-R3-F6, S4-R3-F14, S4-R3-F12, S2-R3-F13, S3-R3-F7, S4-R3-F7): the
  `approvers` collection omits units (no 409); fix AC27c and AC45. The category picker shows a category only when the
  user holds both its candidate key and its read key. A finished legacy unit hides the old actions and shows the reason.
- R26 Contracts (S3-R3-F11, S3-R3-F13, S4-R3-F11, S3-R3-F14, S1-R3-F15): complete the `draft-pos` DTO for
  `ui.md:125`. Map 422 `RECOMMENDATION_BATCH_TOO_LARGE` as a request error. Define the single-unit SUPPLIER_CHANGED
  answer. Use the S11 code `IDEMPOTENCY_CONFLICT`. Add the CHECK that a move event has a null `po_slug`.
- R27 Actors (S4-R3-F13): AC49 uses a submit or approve holder; AC51 uses a `forecast:rm:submit` holder.
