# QA final review r1 — PO cancel allocation unit (D9, T30)

- Reviewed commit: 0024dc1140
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L655)
- Verdict: REVISE (5 medium, 6 low; no high)
- Round: 1
- Review checkout: detached scratch checkout at 0024dc1140; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Laporan memiliki baris untuk seluruh 36 AC, 16 BR, dan 10 abuse case. Lima temuan medium memerlukan bukti tambahan sebelum QA dapat menyatakan PASS. Delta juga menampilkan marker `LINE` sebagai satuan dan mengubah teks contoh respons C11.

Findings:
- id: QA1-F1
  severity: medium
  rule: L379, AC23
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:75
  evidence: BB23 menyatakan bahwa hasil reload menampilkan kuantitas setiap baris yang dikirim. Assertion di `apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx:408`, `:473`, dan `:500` masing-masing memeriksa satu baris. Tes C2 di `apps/web/src/test/purchase/po/po.cancel-dialog.integration.test.tsx:383` hanya memeriksa `items[0]`.
  fix: Kirim dua baris dengan kuantitas berbeda. Periksa hasil keduanya setelah reload, termasuk satu baris dengan Open nol.

- id: QA1-F2
  severity: medium
  rule: L379
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:91
  evidence: BB39 menandai PASS untuk `localOrder` saja. Tes positif di `apps/web/src/test/purchase/po/rbac.test.tsx:219`–`:224` memberi `localOrder` dan `localAmend`. Tes dengan `localOrder` saja di `:227`–`:230` hanya memeriksa bahwa “Ubah PO” tersembunyi.
  fix: Buka menu dalam tes `localOrder` saja dan pastikan “Batalkan Sisa” terlihat.

- id: QA1-F3
  severity: medium
  rule: L379
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:95
  evidence: BB43 menyatakan bahwa checkbox tetap kosong untuk tiga input invalid. Tes bucket di atas sisa WO, `apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx:287`–`:297`, memeriksa pesan dan jumlah request. Tes itu tidak membaca status checkbox.
  fix: Periksa status checkbox pada skenario tersebut atau batasi klaim checkbox pada dua skenario yang mengujinya.

- id: QA1-F4
  severity: medium
  rule: L508, BR11
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:118
  evidence: WB11 menyatakan PASS untuk urutan yang mencakup PO tidak ditemukan dan penolakan status 422. Tes yang dirujuk di `apps/api/src/test/purchase/po/po.cancel-allocation-unit.test.ts:325`–`:338` mengulang versi lama dan membuktikan 409. Rujukan lainnya menguji marker, kategori, dan pemulihan UI. Tidak ada assertion yang dirujuk untuk slug PO yang tidak ada atau status terlarang dengan versi terkini.
  fix: Tambahkan atau rujuk kasus untuk 404 pada slug yang tidak ada dan 422 pada PO `CANCELLED` dengan versi terkini. Rujuk juga kontrol 403 sebelum validasi body dari WB20.

- id: QA1-F5
  severity: medium
  rule: L508, AB10
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:133
  evidence: WB26 menandai AB10 PASS. Dua tes yang dirujuk mengirim PATCH langsung dan membuktikan penolakan marker serta penerimaan split kosong. AB10 juga menetapkan bahwa parser tab lama menolak entri nol atau presisi berlebih sebelum PATCH. Kedua tes itu tidak menjalankan jalur browser tersebut.
  fix: Catat hasil API dan hasil tab lama secara terpisah. Sertakan assertion untuk pesan form dan ketiadaan PATCH, atau tandai bagian tab lama sebagai belum terbukti.

- id: QA1-F6
  severity: low
  rule: DS-M07, AC23
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:245
  evidence: “Akan dikirim ulang” menampilkan `2 LINE` untuk C2, yang memakai ROLL. `cancel_unit` adalah marker kontrak. Tes di `apps/web/src/test/purchase/po/po.cancel-dialog.integration.test.tsx:401` dan `:416` memakai marker yang sama untuk membentuk teks harapan.
  fix: Gunakan nama satuan baris PO dan periksa teks `2 ROLL` pada tes C2.

- id: QA1-F7
  severity: low
  rule: "-"
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:18089
  evidence: URL C11 sudah memakai `pcdlg-po-11`. Pesan utama berisi `pcdlg-line-11masih`, sedangkan `details[0].message` dan fixture pada `apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json:10692` memakai spasi.
  fix: Pulihkan spasi pada pesan utama agar sama dengan respons C11.

- id: QA1-F8
  severity: low
  rule: L508
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:119
  evidence: WB12 menyebut replay baris tertutup, tetapi melewatkan assertion replay pada `apps/api/src/test/migration/po-allocation-cancel-unit.migration.test.ts:395`–`:420`. WB13 juga melewatkan perbandingan respons C11 dan C13 dengan fixture di `apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts:419` dan `:447`, yang mencakup `VALIDATION_ERROR`.
  fix: Cantumkan judul tes dan baris assertion tersebut pada WB12 dan WB13.

- id: QA1-F9
  severity: low
  rule: AC27, AC28
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:79
  evidence: BB27 menyebut “the amend changes nothing” dan BB28 menyebut “the amend changes no column”. Golden G17 dan G18 justru memeriksa bahwa `manual_qty` berubah menjadi 0,01 dan 0,02. Tes service memeriksa bahwa kolom cancel alokasi dan reservasi tetap.
  fix: Sebutkan kolom alokasi dan reservasi yang tetap, lalu catat kenaikan `manual_qty`.

- id: QA1-F10
  severity: low
  rule: docs/qa/README.md:19
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:12
  evidence: Laporan mencatat bahwa seluruh black box memakai tes otomatis. T28 mengizinkan bukti komponen sambil menunggu izin browser, sedangkan README QA meminta pelaksanaan manual melalui web atau API. Daftar browser pada baris 100 juga melewatkan BB36 dan BB41–BB44, padahal baris 13 menyatakan bahwa setiap kasus UI diberi penanda.
  fix: Catat metode otomatis sebagai penyimpangan dari prosedur manual dan selaraskan penanda browser untuk seluruh kasus UI.

- id: QA1-F11
  severity: low
  rule: T4, .agents/prompt-review.md:222
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:633
  evidence: Kelima posisi memiliki baris self-review. Baris ARC menamai input `53fae2cb0c`, tetapi menyebut output sebagai “the commit of this row”. Baris itu juga mencatat bahwa self-review dibukukan saat persetujuan, sesudah titik yang ditetapkan T4.
  fix: Catat SHA yang memuat teks hasil self-review ARC dan pertahankan keterangan waktu pencatatannya.

Coverage: Saya memeriksa BB1–BB46, WB1–WB29, assertion yang dirujuk, lima baris self-review, 28 berkas review, dan delta kode `2c17446c73..0024dc1140`. Loop DESIGN, PLAN, CODE BE, CODE FE, dan CODE branch berakhir APPROVED dengan disposisi tercatat. Kedua catatan keamanan berstatus PASS. Ringkasan lima log QA sesuai dengan jumlah tes dalam laporan.

Limitations: Identitas checkout terhadap `0024dc1140` mengikuti delta dan catatan yang diberikan. Saya tidak menjalankan Git, tes, gate, atau browser. Perilaku tab lama dinilai dari spesifikasi dan bukti yang tersedia.

## Dispositions (orchestrator, QA)

- QA1-F1 to QA1-F5 (medium): accepted. Add each missing assertion (two-line reload, `localOrder` only, the checkbox state, 404 and 422 with the current
  version and the 403 before the body, the old tab parser). Where no test can prove a claim, narrow the claim and mark the rest not proven.
- QA1-F6 (low): accepted. The dialog shows the PO line unit name, not the `LINE` marker; the C2 test expects `2 ROLL`.
- QA1-F7 to QA1-F10 (low): accepted as their fix lines say.
- QA1-F11 (low): fixed by the orchestrator in the ledger (the ARC self-review row names `3846455a96`).
