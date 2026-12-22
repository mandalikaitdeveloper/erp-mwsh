# Review — qc special test, PLAN r1

- Reviewed SHA: 9ec22e33b
- Reviewer: codex (Orca 1.4.314, Codex 0.179.0), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Author: claude-opus-5-5 (this session)
- Verdict: REVISE (7 high, 12 medium, 1 low)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Rencana belum siap dieksekusi. Reset basis data, replay foto lama, kunci sampling, dan urutan migrasi hook bermasalah. Sejumlah verifikasi juga melewatkan aturan stok, akses foto, dan tampilan.

Findings:
- id: F1
  severity: high
  rule: D13, L290
  path: docs/plans/2026-12-21-qc-special-test.md:142-144
  evidence: N6 menempatkan tabel beku baru setelah DELETE qc_issues. Lihat apps/api/src/test/setup.ts:35-56 dan src/test/qc/qc.fixture.ts:43-64. Menurut data.md:54-56, qc_issues dan qc_decision_defects mereferensikan tabel baru. PostgreSQL menolak TRUNCATE jika tabel perujuk tidak ikut dalam perintah itu, meskipun kosong. Baris 58-61 yang dikutip N6 menghapus notifikasi, hitungan, lot, dan item.
  fix: Rencanakan satu TRUNCATE eksplisit untuk seluruh rantai FK terkait pada kedua reset. Uji reset dengan transaksi POSTED dan REVERSED dalam sampling-standard.reset.test.ts.
- id: F2
  severity: high
  rule: S11, S19, L234
  path: docs/plans/2026-12-21-qc-special-test.md:136-139
  evidence: N4 menolak enam foto setelah lookup pertama, sebelum memperoleh lock. Dalam apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts:517-544, permintaan lama baru melakukan commit ketika pengiriman ulang menunggu lock. Lookup awal belum melihat hasilnya. T12 akan mengembalikan 422, sedangkan AB26 mewajibkan replay. Uji lama juga mengharapkan enam unggahan.
  fix: Untuk jumlah berlebih, periksa ulang replay di bawah lock PO dan Incoming sebelum menolak, tanpa unggahan. Sertakan berkas AB26 di T12. Pertahankan bukti satu keputusan dan hasil lama. Uji nol unggahan serta selaraskan api.md dan flow.md.
- id: F3
  severity: high
  rule: BR5, H06, L227
  path: docs/plans/2026-12-21-qc-special-test.md:140-141
  evidence: N5 hanya memakai SPECIAL dan empat atribut versi. qc/internal/sampling-plan.calc.utils.ts:61-75 dan api.md:102-106 menyertakan seluruh tuple, termasuk lot_qty, is_provisional, sel, n, Ac, Re, dan pemeriksaan penuh. Dua rencana berbeda pada versi sama akan memiliki kunci sama menurut N5.
  fix: Pertahankan seluruh tuple. Tambahkan awalan SPECIAL dan ganti flag di bagian versi. Uji perubahan kuantitas dan n pada versi tetap, pilihan manual, serta kompatibilitas kunci visual.
- id: F4
  severity: high
  rule: FS12, L319
  path: docs/plans/2026-12-21-qc-special-test.md:62
  evidence: T18 mengganti useIssueReverse dan mensyaratkan typecheck lulus. T23 baru mengubah issue/components/issue-detail.tsx:40,224,255-263 yang memanggil reverse.mutateAsync. qc/use.qc-command.ts:72-86 tidak menyediakan metode itu. Dialog masih memakai kontrak lama.
  fix: Pindahkan hook, pemilik halaman, dialog, pemanggil, mock, dan uji ke satu tugas. Alternatifnya, tambahkan hook baru di T18 dan migrasikan pemanggil sebelum menghapus hook lama di T23.
- id: F5
  severity: high
  rule: L120, T11, AB12
  path: docs/plans/2026-12-21-qc-special-test.md:53
  evidence: apps/api/scripts/test-parallel.ts:42,71-85 meneruskan --path-ignore-patterns **/migration/** pada pengujian terarah. Perintah T9 mengecualikan qc-special-test.migration.test.ts. T6 menjalankan test:migration sebelum berkas itu tersedia. T9 juga meminta RED tanpa T6 setelah reset bergantung pada tabel T6.
  fix: Jalankan bun run --cwd apps/api test:migration di T9 sesuai apps/api/package.json:30. Pisahkan uji QC biasa. Gunakan skema sementara di basis data _test dan buktikan kegagalan tiap constraint pada commit.
- id: F6
  severity: high
  rule: BR11, BR14, BR18, AC32, L007
  path: docs/plans/2026-12-21-qc-special-test.md:104
  evidence: AC32 hanya menunjuk T22, sedangkan README.md:229 meminta API dan UI. incoming.decision.service.ts:239-245 menyalin lot.hold_qty saat menyimpan HOLD. Nilainya masih 1.000 sebelum posting. AC25 di T13 memakai RECHECK sehingga tidak menguji held_qty atau nomor BA.
  fix: Tambahkan uji HOLD di T13 untuk nomor BA, held_qty dan saldo 987, satu Goods Issue 13, serta dasar sortir 984. Uji kegagalan setelah penulisan stok dan pastikan semua perubahan dibatalkan sesuai flow.md:38.
- id: F7
  severity: medium
  rule: S10, BR4, AC9, AC26
  path: docs/plans/2026-12-21-qc-special-test.md:50
  evidence: T6 meminta skema item menguji total_issue_qty sampai n. Item api.md:29-41 hanya membawa sampling_plan_key dan tidak membawa n. Nilai n tersedia setelah perhitungan rencana di T12. T12 hanya menyebut kolom asing generik untuk AB1.
  fix: Uji bilangan bulat nonnegatif dan jumlah baris di skema. Uji batas n dengan rencana eksplisit dan di bawah lock untuk 13 dan 14. Uji pemalsuan kuantitas serta baris Goods Issue dengan hasil 422 tanpa posting.
- id: F8
  severity: medium
  rule: H06, BR13, BR14
  path: docs/plans/2026-12-21-qc-special-test.md:55
  evidence: T6 dan T11 menjanjikan special_test_position tanpa menyebut skema dan pemetaan baris yang dipakai. incoming.schema.ts:411 memakai decision-defect.schema.ts:7-14. incoming-decision-view.shared.ts:138 memakai qc/internal/decision-defect.shared.ts:8-16. Keduanya belum membawa identitas uji. incoming-decision-rules.shared.ts:14,37 hanya mengambil source dan defect_qty.
  fix: Cantumkan berkas kanonis atau jelaskan ekstensi khusus Incoming. Uji identitas baris visual dan khusus pada detail, replay tersimpan, dan riwayat terkunci. Pastikan perhitungan mengenali baris destruktif.
- id: F9
  severity: medium
  rule: S11, T02, T08, AB2
  path: docs/plans/2026-12-21-qc-special-test.md:54-57
  evidence: T13 hanya menghitung efek permintaan identik. README.md:251 juga meminta hasil pertama dan penolakan payload berbeda. T10 menguji perpindahan paralel tanpa membedakannya dari pengiriman identik. Verifikasi tidak mencakup cakupan kunci per aktor atau 404 dan 422 endpoint baru pada api.md:11.
  fix: Uji replayed dan isi hasil pertama, perubahan hanya pada special_tests dengan kunci sama, aktor berbeda, serta dua permintaan identik paralel. Tambahkan slug tidak ditemukan dan body tidak valid pada pengujian route T10.
- id: F10
  severity: high
  rule: BR23, D14, T07, T11
  path: docs/plans/2026-12-21-qc-special-test.md:58
  evidence: T14 hanya menguji pembalikan sebelum atau sesudah keputusan. README.md:187 juga mensyaratkan sisa belum diputuskan positif. AB10 pada README.md:260 mencakup Penyerahan dan keutuhan batch serta dokumen lanjutan. Belum ada pengujian persaingan pembalikan dengan keputusan akhir.
  fix: Uji saldo nol tanpa keputusan akhir, pembalikan ganda, persaingan dengan keputusan akhir dan Tolak seluruh lot, serta penolakan setelah Penyerahan. Pastikan stok hanya kembali sekali dan dokumen lanjutan tetap utuh. Jalankan AB9 pada lot yang mengizinkan kedua debit HOLD.
- id: F11
  severity: medium
  rule: S05, S19, BR10, AB11
  path: docs/plans/2026-12-21-qc-special-test.md:56-59
  evidence: T12 hanya menguji jumlah dan kewajiban foto. api.md:58-62 mensyaratkan setiap file_position dipakai tepat sekali lintas uji. T15 hanya memeriksa daftar Purchasing. purchase/internal/reject-followup.shared.ts:96-99 dan purchase/po/reject-followup/reject-followup.service.ts:123-132 juga menentukan akses langsung lewat slug foto.
  fix: Uji posisi ganda lintas kartu, berkas tanpa pemilik, foto lama lintas lot, dan jalur kesalahan per kartu. Uji 404 untuk slug foto destruktif pada PO yang sama. Pastikan foto visual, sortir, dan uji nondestruktif yang masuk REJECT tetap tersedia.
- id: F12
  severity: medium
  rule: FS12, FQ08, DS-M07
  path: docs/plans/2026-12-21-qc-special-test.md:153-155
  evidence: ui.md:202-207 meminta daftar kode setelah pemeriksaan replay untuk Balik. N9 dan T18 tidak mencantumkannya. issue.service.ts:498-518 memeriksa akses sebelum replay kedua, lalu status, versi, dan dependensi. T18, T19, T21, dan T23 belum memverifikasi seluruh jalur FQ08.
  fix: Daftarkan hanya kode yang terbukti muncul setelah replay, termasuk QC_SPECIAL_SAMPLE_LOT_DECIDED. Uji penolakan pasti, pengiriman ulang identik, 429, 422 generik, konflik kunci, dan pergantian identitas saat offline tanpa pengiriman. Uji keberhasilan dengan pemuatan ulang gagal, penutupan dialog, serta replay penetapan A setelah tanda berpindah ke B.
- id: F13
  severity: medium
  rule: FD05, FQ01
  path: docs/plans/2026-12-21-qc-special-test.md:62
  evidence: incoming.queries.ts:16-17,54-58 hanya membedakan slug, scope, dan standard. use.sampling-standard.ts:134-139 hanya menginvalidasi Incoming untuk publish dan set-default. T18 menguji panggilan service. T20 menguji cache kartu. Keduanya belum membuktikan pemisahan Query atau invalidasi setelah set-special-default.
  fix: Cantumkan incoming.queries.test.ts. Uji VISUAL dan SPECIAL pada versi sama dengan kunci berbeda. Uji invalidasi detail Incoming dan rencana terkait setelah perpindahan tanda.
- id: F14
  severity: medium
  rule: L102, L120, L217
  path: docs/plans/2026-12-21-qc-special-test.md:67
  evidence: T23 dan May write pada baris 163 hanya menyediakan po-reject-followup.test.ts untuk AC44. apps/web/vitest.logic.config.ts:7-11 menjalankan berkas itu. vitest.ui.config.ts:6-12 hanya menjalankan berkas .test.tsx non-hook. Uji logika tersebut tidak merender komponen Purchasing.
  fix: Tambahkan berkas .test.tsx untuk PoRejectFollowups ke Files dan May write. Buktikan tiga baris visual beserta foto tampil, sedangkan baris destruktif dan fotonya tidak tampil.
- id: F15
  severity: medium
  rule: L007, L217, FQ01
  path: docs/plans/2026-12-21-qc-special-test.md:86-109
  evidence: AC8, AC9, AC20-22, AC25, AC37, AC40, dan tindakan AC41 belum memiliki pengujian UI. AC41 hanya menguji cetakan. T22 memberi angka 3 untuk AC30 dan AC31, padahal README.md:227-228 meminta 5 dan 3. AC31 juga meminta Goods Issue 13 pada daftar dan Riwayat. AC24 dan AC29 belum memiliki uji logika FE sesuai README.md:221,226.
  fix: Petakan setiap nilai layar ke T19-T23. Pisahkan skenario 5 dan 3. Uji tanpa pengiriman pada AC24, penolakan 39 dan keberhasilan 26 pada AC29, serta ketiga pilihan dan alasan Release pada AC43. Tambahkan keberhasilan nondestruktif di gudang tujuan pada AC39.
- id: F16
  severity: medium
  rule: BR16, BR17, L007
  path: docs/plans/2026-12-21-qc-special-test.md:64-66
  evidence: incoming-decision-forms.ts:167-186 menyalin semua baris SAMPLE ke isian visual, termasuk foto setelah koreksi. Kartu khusus kosong pada AC33 belum membuktikan isian visual bersih. api.md:132 mengulang uji saat sampel dipakai kembali. ui.md:116 meminta satu tampilan per Goods Issue. AC36 menguji versi standar, tanpa kasus pemakaian ulang.
  fix: Uji Cek ulang, Mulai Cek, dan koreksi dengan baris campuran. Pastikan hanya data visual yang disalin. Uji laporan saat sampel dipakai kembali, diganti, atau dibalik. Periksa status, satu kemunculan tiap Goods Issue, dan Total Good tanpa pengurangan ganda.
- id: F17
  severity: medium
  rule: L111, flow §6.2, feature-plan Task rules 2
  path: docs/plans/2026-12-21-qc-special-test.md:50-52
  evidence: T6 menyebut satu commit penguncian, tetapi T7 masih mengubah incoming-decision.schema.ts untuk BR24. T8 mencatat SHA sesudah keduanya. T6 juga memasukkan apps/api/src/test/setup.ts, sedangkan docs/ai-development-flow.md:324-337 melarang perubahan apps/api/src dalam commit penguncian. docs/team.md:283 menetapkan ARC sebagai pemilik setup.ts.
  fix: Tetapkan satu commit kontrak lengkap berisi migrasi, enum, skema, dan aturan item. Pisahkan reset sebagai pekerjaan ARC. Bedakan SHA kontrak dari SHA awal worktree dan verifikasi keduanya sebelum BE dan FE berjalan.
- id: F18
  severity: medium
  rule: feature-plan Ownership rules, docs/team.md §Hand-offs
  path: docs/plans/2026-12-21-qc-special-test.md:157-167
  evidence: T15 memakai track be-purchase tanpa baris kepemilikan. Jalurnya sudah dimiliki be. T16 dan T24 menulis bukti keamanan di luar May write masing-masing. T8 hanya mencatat SHA. T17 dan T25 tidak menetapkan perubahan PRD saat penggabungan sebagaimana docs/team.md:298-306.
  fix: Gunakan track be untuk T15. Cantumkan jalur bukti per track dan pisahkan gate dari baris pemeriksaan mandiri. Tetapkan ARC untuk mencatat contract-locked dengan Next BE, FE serta built pada penggabungan terakhir. Batasi perubahan README dan ui.md oleh ARC pada sel status sesuai docs/team.md:288-291.
- id: F19
  severity: medium
  rule: DS-O04, DS-W01
  path: docs/plans/2026-12-21-qc-special-test.md:65-70
  evidence: ui.md:82 mematikan Simpan saat jumlah sampel berlebih. ui.md:42-43 menggunakan Hapus untuk kartu yang belum tersimpan. docs/DESIGN.md:613-616,694-699 mewajibkan validasi saat menyimpan dan label Keluarkan untuk baris sementara. T26 hanya mencatat pengecualian DS-F04.
  fix: Selaraskan rancangan dan uji T21 dengan kedua aturan atau catat pengecualian yang disetujui secara eksplisit.
- id: F20
  severity: low
  rule: feature-plan Task rules, L227
  path: docs/plans/2026-12-21-qc-special-test.md:66-67
  evidence: T22 dan T23 mengubah layar tetapi tidak mencantumkan frontend-design sebelum frontend-ui. T22 juga mengubah incoming-final-form.schema.ts tanpa frontend-forms. T11 merujuk N8 untuk pemisahan samples, padahal N8 membahas penggantian aturan dan QA.
  fix: Tambahkan skill yang sesuai dan arahkan T11 ke api.md:123-132 serta incoming-decision-view.shared.ts:138-149.

Coverage: [Certain] HEAD 9ec22e33b, AGENTS.md, CLAUDE.md, product-context.md, kelima dokumen special-test, T1-T31, N1-N9, BR1-BR24, AC1-AC45, AB1-AB12, kepemilikan, dependensi, dan serah terima. Saya memeriksa feature-plan, plan-checks, katalog BE dan FE, DESIGN, kebijakan pengujian, skema Prisma dan shared, migrasi, layanan QC dan Purchasing, hook, komponen, cetakan, pengujian terkait, serta konfigurasi runner.
Limitations: [Certain] Tinjauan statis pada commit yang ditentukan. Sesuai instruksi, saya tidak mengubah berkas atau menjalankan pengujian, gate, maupun browser. Implementasi baru belum tersedia untuk diverifikasi saat runtime.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | accepted — N6: T7 (setup.ts) and T10 (qc.fixture.ts) replace the Goods Issue row deletes with one TRUNCATE of the whole FK chain with the new table; reset test case with POSTED and REVERSED issues |
| F2 | accepted — api.md Order of the checks, flow.md, N4, T13: above a limit no upload; refuse only after the second replay lookup under the PO and Incoming locks; the AB26 file joins T13 |
| F3 | accepted — api.md Plan key and N5: the whole tuple with `SPECIAL` first and `is_special_default`; T12 tests quantity and n changes and the unchanged visual key |
| F4 | accepted — T19 adds `useIssueReverseCommand`; T24 moves `issue-detail.tsx` and removes the old hook (N7, N9) |
| F5 | accepted — T10 runs `test:migration`; the migration test uses the scratch-schema pattern to show each write passes before and fails after |
| F6 | accepted — T14 adds the AC32 HOLD case (held 987, BA number, one Goods Issue, base 984) and the rollback case; N3 names `incoming.decision.service.ts:239-245` |
| F7 | accepted — T6 tests whole non-negative values and sums; T13 tests 13 and 14 against the plan and AB1 with a quantity and a Goods Issue line field |
| F8 | accepted — N10: shared line schema in T6, mapping in T12, rules in T13; T12 tests detail, replay, and locked history |
| F9 | accepted — T14 AB2 and T11: replayed first result, changed body conflict, other actor, identical parallel; T11 adds 404 and 422 |
| F10 | accepted — T15: undecided 0, double reversal, races with the final decision and Tolak seluruh lot, after Penyerahan; T14 AB9 on a `COUNT` lot |
| F11 | accepted — T13 photo cross-card and orphan cases; T16 the 404 of a destructive photo slug, other photos stay readable |
| F12 | accepted — N9 and T19: only post-replay codes of the reversal; FQ08 paths in T19 and T24 |
| F13 | accepted — T19: query key with the purpose, invalidation after `set-special-default`, `incoming.queries.test.ts` |
| F14 | accepted — T24: `po-reject-followups.test.tsx` (new) in Files and May write |
| F15 | accepted — AC map and T21–T24 cover AC8, AC9, AC20–AC22, AC24, AC25, AC29, AC37, AC40, AC41 action, AC30 = 5 and AC31 = 3 apart, AC31 list and Riwayat, AC43 three choices, AC39 destination non-destructive |
| F16 | accepted — T21 start values copy only visual lines; T23 Laporan Kualitas with reused, replaced, and reversed samples |
| F17 | accepted — T6 holds migration, enum, schemas, and the item rule; T7 (setup.ts) and T8 (calculations) after it; contract SHA T6 and fork SHA T8, checked in T9 |
| F18 | accepted — T16 on track `be`; security evidence paths in May write; T9 sets `contract-locked`, T18 and T26 name ARC's merge rows and `built`; T27 edits status cells only. The pointer text in the other READMEs is SA work, done now in T1 |
| F19 | accepted — ui.md: "Simpan" stays on with the sample message (DS-O04); the card remove is "Keluarkan" (DS-W01); T21 and T22 test both |
| F20 | accepted — `frontend-design` on T23 and T24, `frontend-forms` on T23; T12 points to api.md and `incoming-decision-view.shared.ts:138-149` |
