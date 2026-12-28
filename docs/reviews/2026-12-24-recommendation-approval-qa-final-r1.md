# QA final review r1 — Recommendation approval (T88)

- Reviewed commit: 7500eca699 (code 4774048336; later commits docs only)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE (11 medium, 4 low)
- Round: 1
- Review checkout: detached scratch checkout at 7500eca699; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Seluruh 117 AC dalam lingkup dan AB1–AB15 memiliki baris black box. Lima posisi memiliki catatan self-review, T85 berakhir APPROVED pada `4774048336`, dan delapan bukti keamanan mencakup commit tersebut. Beberapa baris QA masih menyatakan PASS tanpa assertion yang membuktikan seluruh hasil yang diklaim.

Findings:
- id: QA1-F1
  severity: medium
  rule: L379, AC38
  path: docs/qa/2026-12-24-recommendation-approval.md:137
  evidence: Kasus 201 unit pada BB35 dan BB76 memakai tahun `3000 + index` di `recommendation.reject.routes.test.ts:140` dan `recommendation.confirm-empty.routes.test.ts:122`. Skema membatasi tahun hingga 2100 di `recommendation.schema.ts:115`. Kedua tes tetap dapat menerima 400 jika batas 200 unit dihapus.
  fix: Gunakan 201 unit unik dengan tahun valid. Untuk konfirmasi kosong, gunakan satu periode. Periksa bahwa 200 unit lolos validasi dan 201 ditolak karena panjang daftar.

- id: QA1-F2
  severity: medium
  rule: L379, BR7
  path: docs/qa/2026-12-24-recommendation-approval.md:68
  evidence: BB7 dan BB8 mengklaim snapshot tanda tangan level 2. `recommendation-approval.approve.test.ts:77` dan `:92` mengharapkan `approved_signature_id: null`. Tes route pada `:173–191` memeriksa respons dan log. WB7 juga melewatkan tes ID MAKER lama dalam daftar buktinya.
  fix: Tambahkan bukti tanda tangan aktif seperti `recommendation-cross-track.revise-flows.test.ts:279–286`. Untuk WB7, rujuk juga assertion ID lama di `recommendation-approval.approve.order.test.ts:75–91`.

- id: QA1-F3
  severity: medium
  rule: L379, AC10c
  path: docs/qa/2026-12-24-recommendation-approval.md:75
  evidence: BB14 mengklaim pratinjau menampilkan dua Draft PO untuk 130 baris. `recommendation-approval.approve.test.ts:188–192` memeriksa hasil simpan. `recommendation-approval.plan.test.ts:42–47` memeriksa helper pengelompokan. Kedua tes tidak memanggil pratinjau untuk kasus tersebut.
  fix: Jalankan pratinjau dengan fixture 130 baris dan periksa `merge_po_count: 2`.

- id: QA1-F4
  severity: medium
  rule: L379, AC5
  path: docs/qa/2026-12-24-recommendation-approval.md:66
  evidence: BB5 menyatakan strip menampilkan item yang diblokir. `recommendation-signed-dialogs.test.tsx:238–246` hanya memeriksa dialog ditutup, unit dibaca ulang, dan toast sukses kosong. Tes route membuktikan isi respons API.
  fix: Rujuk assertion render di `recommendation-blocker-strip.test.tsx:85–100`. Periksa hasil render setelah baca ulang jika klaimnya mencakup alur tersebut.

- id: QA1-F5
  severity: medium
  rule: L379, BR3
  path: docs/qa/2026-12-24-recommendation-approval.md:65
  evidence: BB4 mencakup perubahan kuantitas pada unit `APPROVED`. Tes General di `rm-forecast.work-order-guards.test.ts:123`, Discontinue di `material-work-order.guards.test.ts:177`, dan Prodev di `work-order.guards.test.ts:110` memakai `WAITING_APPROVAL`. Bukti `APPROVED` hanya menguji perubahan Priority.
  fix: Tambahkan rujukan tes perubahan kuantitas pada `APPROVED`, atau batasi klaim baris pada kombinasi yang dibuktikan.

- id: QA1-F6
  severity: medium
  rule: L379, S05
  path: docs/qa/2026-12-24-recommendation-approval.md:191
  evidence: BB102 dan BB130 menjanjikan kode error yang sama untuk Projection yang ada dan yang tidak ada. `recommendation.unit.routes.test.ts:230–237` hanya memeriksa status 403. Assertion kesamaan kode tersedia untuk `draft-pos` dan `history`.
  fix: Bandingkan kode error kedua respons `GET /unit`, atau batasi klaim kesamaan kode pada endpoint yang memiliki assertion tersebut.

- id: QA1-F7
  severity: medium
  rule: L379, BR20
  path: docs/qa/2026-12-24-recommendation-approval.md:199
  evidence: BB138 mengklaim 503 dan tanpa perubahan untuk setiap mutasi sebelum rilis. Rujukan di `recommendation-guard.routes.test.ts:116–153` hanya menjalankan GET. Rujukan Purchase hanya menjalankan approve.
  fix: Rujuk tes prarilis untuk Priority, Submit, Tolak, Konfirmasi Kosong, dan Mulai Revisi. Cantumkan assertion perubahan data untuk setiap klaim tersebut.

- id: QA1-F8
  severity: medium
  rule: L379, AB1
  path: docs/qa/2026-12-24-recommendation-approval.md:182
  evidence: BB121 juga mengklaim approve mengambil WO dan preferred supplier dari server. `recommendation-approval.approve.route.test.ts:128–142` hanya mengirim entri `EMPTY` yang ditambahi field terlarang. Tes membuktikan 400 dan tidak ada perubahan, tetapi tidak menjalankan jalur yang mengambil sumber data tersebut.
  fix: Rujuk juga tes approve `SIGNED` yang memeriksa data WO dan preferred supplier pada Draft PO yang dibuat.

- id: QA1-F9
  severity: medium
  rule: BR1, BR4
  path: docs/qa/2026-12-24-recommendation-approval.md:209
  evidence: Rujukan WB1 hanya menguji planning group dan Discontinue. Rujukan WB4 di `recommendation-flow.stage.test.ts:73`, `:117`, dan `:137` tidak memeriksa `APPROVED` bersama tautan Draft PO sebagai atribut terpisah.
  fix: Rujuk `recommendation.units.routes.test.ts:102–117` untuk Projection dan `:87–99` untuk `APPROVED` bersama `draft_po_count`.

- id: QA1-F10
  severity: medium
  rule: BR21b
  path: docs/qa/2026-12-24-recommendation-approval.md:231
  evidence: WB23 menyatakan pembuat dan pengubah terakhir dapat menyetujui WO. `recommendation-approval.approve.test.ts:368` hanya mengatur `updatedBy` ke aktor approve. `prodev-source.fixture.ts:99` menetapkan pembuat ke akun lain.
  fix: Tambahkan kasus saat aktor approve adalah pembuat WO dan pengubah terakhirnya adalah akun lain.

- id: QA1-F11
  severity: medium
  rule: L379, AC61
  path: docs/qa/2026-12-24-recommendation-approval.md:176
  evidence: AC61 mengharuskan tombol Konfirmasi Kosong nonaktif untuk pilihan legacy saja. `recommendation-sheet.test.tsx:349–357` memeriksa teks alasan setelah klik. Tes itu tetap dapat lulus jika klik juga membuka dialog.
  fix: Periksa `aria-disabled="true"` dan pastikan klik tidak membuka dialog.

- id: QA1-F12
  severity: low
  rule: T4
  path: docs/plans/2026-12-24-recommendation-approval.md:693
  evidence: SHA dan putusan PLAN r30 sesuai dengan rekaman review. Pemetaan konsumen ada di `api.md:104–106`. Klaim bahwa checklist dan grep diperiksa di setiap ronde tidak didukung oleh rekaman yang dirujuk. R30 mencatat pemeriksaan delta oleh reviewer.
  fix: Bedakan bukti review PLAN dari self-review ARC. Cantumkan hasil checklist ARC yang tersimpan dan beri tanggal pada pemeriksaan yang dilakukan belakangan.

- id: QA1-F13
  severity: low
  rule: "-"
  path: docs/plans/2026-12-24-recommendation-approval.md:906
  evidence: Ledger mencatat batas browser, keputusan low-only, batas r7, dan pengecualian L664. Persetujuan penggunaan bukti otomatis sebagai pengganti prosedur manual tercatat di laporan QA baris 13 dan Q6, tetapi tidak sebagai baris `decision` di ledger.
  fix: Salin keputusan yang sudah diberikan beserta tanggalnya ke ledger.

- id: QA1-F14
  severity: low
  rule: L384, L508
  path: docs/qa/2026-12-24-recommendation-approval.md:5
  evidence: Header memakai SHA pengujian QA awal `c560c0ac76`. Bagian keamanan menyebut re-review lama sebagai yang terbaru, padahal Q3 mencatat pembaruan ke `4774048336`. WB19 masih menyebut sitasi `:327` setelah Q1 memperbaikinya. Dua judul pada WB25 adalah judul `describe`, bukan judul tes.
  fix: Gunakan SHA kode akhir di header dan catat SHA masing-masing pengujian di Environment. Perbarui ringkasan keamanan, catatan WB19, dan judul tes WB25.

- id: QA1-F15
  severity: low
  rule: L192, L208
  path: docs/qa/2026-12-24-recommendation-approval.md:201
  evidence: Ringkasan browser tidak memetakan hasil Konfirmasi Kosong ke baris QA, meski ledger baris 929 mencatatnya. Screenshot masih dirujuk dari `/tmp`. Bukti state BB118 dan BB136 juga belum memetakan state kosong tab Sheet dan Riwayat yang tercantum di `ui.md:505–506`.
  fix: Tautkan hasil Konfirmasi Kosong ke baris yang relevan. Simpan bukti browser di lokasi QA yang ditetapkan dan petakan assertion komponen untuk state yang tersisa.

Coverage: Saya mencocokkan seluruh AC dan AB dalam lingkup, 30 BR aktif, serta BR29 sebagai dependensi SB1 yang dirujuk ke D9. Saya memeriksa lima posisi di ledger, status penutupan 91 berkas review, disposisi T85 r1–r7, delapan re-review keamanan, dan keputusan prosedur pengguna. Sampel black box mencakup BB1, BB2, BB4–BB9, BB13, BB14, BB16, BB17, BB19, BB24, BB29, BB35, BB42, BB54, BB55, BB68, BB76, BB102, BB115–BB118, BB121–BB124, BB130, dan BB136–BB138. Sampel white box mencakup WB1, WB2, WB4–WB7, WB11, WB13, WB19, WB23, WB25, dan WB31–WB34.

Limitations: Review statis dan read-only. Saya membaca sumber lokal, delta fix6, serta ringkasan verifikasi tersimpan. Saya tidak memverifikasi identitas checkout lewat Git, mengaudit ulang seluruh diff produk, menjalankan tes atau gate, maupun mengulang browser.
## Dispositions (orchestrator, ARC and QA)

All findings accepted. They are evidence gaps of the report, not product defects; no finding names wrong production behavior.

- QA1-F2, F4, F6, F8, F9, F14, F15: the QA worker fixes the citations or narrows the claims (dispatch ctx_a55d1600033c, branch `-qa3`).
- QA1-F1, F3, F5, F7, F10, F11: the test worker reuses an existing test or writes the missing one (dispatch ctx_63755fed85c5, branch `-fix7`). F1 is a weak test: the 201-unit cases pass on the year bound, not on the list length.
- QA1-F12: the self-review ARC row now keeps the reviewer evidence apart from the late ARC check.
- QA1-F13: a `decision | QA method` ledger row names the source of the automated-evidence method.

The test delta of fix7 is code. The next QA final review round reviews it as CODE (as the D9 QA final review did), so no separate CODE round runs.
