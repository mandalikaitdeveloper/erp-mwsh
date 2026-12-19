# DESIGN+PLAN review r1 — qc BA number and defect photos

- Reviewed commit: `c8ec1ca21`
- Reviewer: Codex CLI, model gpt-6.3-astra, effort high, `codex exec -s read-only`
- Author: Claude Code (claude:opus-5.5)

## Reply

Verdict: REVISE
Summary: [Certain] Desain dan rencana memiliki celah pada replay keputusan lama, sumber foto BA, validasi lima foto, dan konsistensi tanggal nomor BA. Perubahan juga memenuhi kriteria Full menurut aturan repositori. Persetujuan perlu menunggu perbaikan temuan high dan medium.

Findings:
- id: F1
  severity: high
  rule: S11, T08, FS10, FS12, H06
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:90-95
  evidence: `incoming.decision.controller.ts:38-46` memvalidasi schema sebelum memanggil service. `incoming.decision.service.ts:155-169` memeriksa foto sebelum `storedReplay`. HOLD tanpa foto atau keputusan dengan enam foto yang tersimpan sebelum perubahan akan mendapat 422 saat dikirim ulang. `use.incoming-decide.ts:15-20` tidak menganggap penolakan tersebut sebagai hasil pasti setelah replay. Pengguna yang kehilangan respons pertama dapat terjebak dalam status tidak pasti.
  fix: Pisahkan validasi struktur yang kompatibel dengan permintaan lama dari aturan baru. Periksa replay berdasarkan aktor, scope, key, dan hash sebelum menerapkan aturan baru. Tambahkan pengujian replay lintas versi, konflik payload, dan pemulihan FE.

- id: F2
  severity: high
  rule: BR50, BR52, AC69, FD06
  path: docs/modules/qc/final-decision/api.md:21
  evidence: `prints/ba-hold-print.ts:14-23` mengambil foto melalui `holdSample`. `incoming-decision-forms.ts:108-114` mengambil cacat `SAMPLE` dari keputusan pertama jika HOLD tidak memiliki sampel sendiri. `incoming.decision.service.ts:218-227` menyimpan cacat HOLD lanjutan sebagai `SORTING`. Endpoint baru hanya mengembalikan foto keputusan yang diminta. Pada sisa lot lama, foto yang diminta dan foto yang dicetak bisa berbeda.
  fix: Tetapkan sumber temuan dan foto BA untuk HOLD lanjutan. Selaraskan pemilihan `decisionSlug`, isi endpoint, dan bagian II–III cetakan. Tambahkan pengujian lot dengan keputusan pertama dan HOLD lanjutan yang memiliki foto berbeda.

- id: F3
  severity: high
  rule: BR50, S10, T01, AB23
  path: docs/modules/qc/final-decision/README.md:423
  evidence: SOP menyatakan service dan permintaan langsung menolak HOLD tanpa foto melalui aturan shared. `incoming.decision.service.ts:56,153-155` hanya menerima tipe `z.output` dan memanggil `checkDecisionPhotos`. Fungsi tersebut tidak memeriksa kewajiban foto per baris. T9 membatasi perubahan helper pada perubahan pesan. `incoming.decision-lot.fixture.ts:32-36` juga memanggil service langsung tanpa parsing schema.
  fix: Terapkan aturan shared pada jalur service sebelum penyimpanan keputusan baru, dengan mempertahankan replay F1. Uji service langsung dan multipart HTTP secara terpisah. Pastikan keduanya menghasilkan path kesalahan yang sama.

- id: F4
  severity: medium
  rule: BR53, H06, T01, AC71, AC72
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:46-49
  evidence: T9 menjanjikan `422 QC_DEFECT_PHOTO_INVALID`. Setelah konstanta menjadi 5, `incoming-decision.schema.ts:35` menolak `file_position: 6`. `incoming-multipart.shared.ts:79-81` menghasilkan `VALIDATION_ERROR` sebelum service berjalan. Enam foto lama dengan slug dapat mencapai pemeriksaan service dan menghasilkan kode berbeda. Pesan di schema juga masih berbunyi `"Maksimal 30 foto"`.
  fix: Tentukan kode dan path penolakan untuk setiap bentuk kelebihan foto. Selaraskan schema, parser multipart, service, dan dokumentasi. Uji enam file baru, enam slug lama, kombinasi keduanya, dan enam foto pada satu baris.

- id: F5
  severity: medium
  rule: BR48, D14, AC62
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:83-87
  evidence: N1 mempertahankan seluruh pemanggil. `incoming.count.service.ts:66-82` menentukan `occurredOn` sebelum memperoleh lock. `incoming-count-posting.shared.ts:267` kemudian memanggil generator yang membaca waktu lagi di `qc.shared.ts:151`. Transaksi yang menunggu dari pukul 23.59 WIB sampai 00.00 WIB dapat menyimpan tanggal 19 dengan nomor tanggal 20. `count-report-print.ts:53-54` mencetak kedua nilai tersebut.
  fix: Tentukan satu tanggal bisnis untuk penyimpanan dan nomor BA. Gunakan tanggal yang sama pada kedua generator BA dan kedua pemanggil. Tambahkan pengujian pergantian hari selama transaksi menunggu lock.

- id: F6
  severity: medium
  rule: D12, D14, T07, AB25
  path: docs/modules/qc/final-decision/README.md:393
  evidence: AB25 mengharapkan dua HOLD bersamaan selalu menghasilkan dua nomor. `incoming-lock.shared.ts:69-83` mengunci PO, Incoming, dan lot sebelum generator berjalan. Dua permintaan pada lot yang sama dapat menghasilkan konflik versi. Dua permintaan pada PO yang sama dapat terserialisasi sebelum mencapai advisory lock nomor.
  fix: Gunakan dua PO, Incoming, dan lot independen dengan tipe BA, tanggal WIB, serta key berbeda. Buktikan kedua transaksi berhasil dengan nomor berurutan. Pisahkan pengujian konflik versi dan replay paralel.

- id: F7
  severity: medium
  rule: D09, T09, FD06, FQ07
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:50-53
  evidence: T10 tidak menentukan pembacaan foto secara batch atau pemeriksaan N+1. Memanggil `defectPhotoLink` untuk setiap foto tetap menghasilkan dua pembacaan database per foto menurut `incoming.decision.service.ts:118-127`. T13 hanya menyebut pemeriksaan path pada pengujian service. `rules/testing.md:149-152` mewajibkan pencatatan keterbatasan penghitung query dan pemeriksaan manual.
  fix: Tentukan satu pemeriksaan akses Incoming dan pembacaan terkelompok berdasarkan keputusan. Gunakan `presignedFileLink` secara lokal. Catat pemeriksaan D09, `EXPLAIN ANALYZE`, dan keterbatasan T09. Uji seluruh `apiFetchMock.mock.calls`, termasuk path dan `isCurrent`.

- id: F8
  severity: medium
  rule: BR52, FS03, FS06, FQ07
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:53
  evidence: T13 menguji kegagalan request, tetapi belum menguji respons sukses yang tidak lengkap atau tidak aman. `incoming-decision.service.ts:49-56` menolak URL tidak aman. `incoming.queries.ts:25-33,59-66` memeriksa identitas sebelum dan sesudah pembacaan serta memakai `gcTime: 0`. `ba-hold-print.ts:54` mengganti tautan yang hilang dengan string kosong. Respons dua tautan untuk tiga foto dapat menghasilkan BA tanpa seluruh bukti.
  fix: Pertahankan pemeriksaan identitas, masa cache nol, dan `isSafeFileUrl` untuk setiap tautan. Cocokkan seluruh slug yang dibutuhkan sebelum mencetak. Uji slug hilang, duplikat, URL tidak aman, pergantian sesi, dan HOLD lama dengan lebih dari lima foto.

- id: F9
  severity: medium
  rule: BR53, AC71, FF05
  path: docs/modules/qc/final-decision/ui.md:176
  evidence: `decision-defect-lines.tsx:77-93` menyalin file secara asinkron dengan status `preparing` per baris. Dua baris dapat mulai menyalin ketika jumlah foto masih empat. Pemeriksaan sebelum `await` saja memungkinkan keduanya menambahkan foto. T14 hanya membuktikan tombol mati ketika jumlah sudah lima.
  fix: Periksa jumlah terbaru seluruh baris tepat sebelum menambahkan hasil salinan. Uji pemilihan beberapa file sekaligus, penyalinan paralel dari dua baris, penghapusan selama penyalinan, serta pembukaan draft lama dengan lebih dari lima foto.

- id: F10
  severity: medium
  rule: BR10, BR50, BR53, AC8, H06
  path: docs/modules/qc/lot-inspection/api.md:77-86
  evidence: Kontrak dasar masih menyebut 30 file, 1–5 foto setiap baris, dan 30 foto per keputusan. Baris 168 memakai batas 30 untuk `QC_DEFECT_PHOTO_INVALID`. `final-decision/README.md:297` juga menyatakan tanpa syarat bahwa baris tanpa foto diterima. Delta BR50 dan BR53 menetapkan aturan berbeda.
  fix: Tandai aturan lama yang digantikan. Nyatakan batas lima foto gabungan pada kontrak aktif dan tabel kesalahan. Batasi AC8 tanpa foto pada Release dan Cek ulang.

- id: F11
  severity: medium
  rule: BR12, AC66
  path: docs/modules/qc/final-decision/README.md:355
  evidence: AC66 menggunakan dua baris AC65 dengan Total Reject 10 dan mengharapkan Release di bawah Re. Data acuan pada baris 286 menetapkan Re 8. `decision-calculation.ts:120-123` mewajibkan alasan Release ketika rekomendasinya HOLD.
  fix: Gunakan dua baris dengan total di bawah 8 untuk kasus Release. Pertahankan kasus Cek ulang secara terpisah. Nyatakan kondisi alasan dan jumlah pemeriksaan sebelumnya.

- id: F12
  severity: medium
  rule: H07
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:46-47
  evidence: T6 mengunci kontrak setelah shared gate dan dua typecheck. `docs/ai-development-flow.md:333-337` serta `rules/api.md:135-140` juga mewajibkan `bun run check:parity` sebelum pencatatan contract SHA. Verifikasi tersebut tidak tercantum.
  fix: Tambahkan pemeriksaan parity pada T6. Jadikan hasilnya syarat hand-off T7.

- id: F13
  severity: medium
  rule: -
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:3
  evidence: `docs/ai-development-flow.md:113-114` menetapkan Standard untuk satu track. T6 mengubah kontrak shared, T8–T12 mengubah backend, dan T13–T16 mengubah frontend. N2 juga mengakui perubahan kontrak yang memutus kompatibilitas. Ketiganya merupakan pemicu Full. Rencana hanya menjadwalkan CODE review seluruh branch.
  fix: Selaraskan tier dan tahapan review dengan Full. Jika pengguna memang memberikan pengecualian Standard untuk perubahan ini, catat pengecualian tersebut secara eksplisit beserta cakupan review penggantinya.

- id: F14
  severity: medium
  rule: -
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:59-60
  evidence: T19–T20 dan Execution Context baris 138–139 membatasi QA pada AC60–AC72, AB23–AB25, dan BR48–BR53. `final-decision/README.md:363` masih menetapkan AC1–AC59 dan BR1–BR47. `docs/qa/README.md:3-5` menetapkan laporan akhir untuk seluruh pekerjaan branch. Laporan supplier batch sebelumnya menyebut branch berbeda pada baris 3.
  fix: Tetapkan cakupan QA terintegrasi yang konsisten. Catat bukti sebelumnya yang masih berlaku, commit asalnya, dan pengujian regresi yang perlu diulang untuk perubahan kontrak ini.

- id: F15
  severity: medium
  rule: T01, T11
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:95-99
  evidence: N3 menyatakan `defectItem` perlu menerima foto opsional dan helper HOLD baru. `incoming.decision-body.fixture.ts:19-20,28-35` sudah menggunakan `[1]` sebagai posisi bawaan serta membuat file untuk setiap posisi. `incoming.decision-hold.test.ts:34,66` sudah menyimpan dan memeriksa foto. Sebaliknya, baris 154 menyimpan HOLD tanpa baris cacat melalui service. Kasus tersebut bertentangan dengan klaim README baris 167–168.
  fix: Gunakan kembali fixture yang tersedia. Tentukan perlakuan HOLD sisa lot tanpa baris cacat. Pisahkan fixture sejarah dari penyimpanan keputusan baru. Jangan mengubah pengujian lama secara massal hanya karena memuat kata HOLD.

- id: F16
  severity: low
  rule: FU10
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:54
  evidence: T14 mengubah pesan validasi, status tombol, dan lokasi petunjuk. Daftar REQUIRED SKILL langsung mencantumkan `frontend-ui`. `frontend-dev-flow/SKILL.md:72` dan `AGENTS.md` mewajibkan `frontend-design` sebelum perubahan layar.
  fix: Tambahkan `frontend-design` sebelum `frontend-ui`. Catat verifikasi visual untuk pesan per baris dan batas foto.

- id: F17
  severity: low
  rule: -
  path: docs/modules/qc/final-decision/README.md:3-6
  evidence: Status dan daftar Plans belum mencantumkan perubahan BA. `data.md:3` dan `ui.md:3` juga hanya mencantumkan perubahan supplier batch. `data.md:11` menjelaskan format baru `qc_counts.ba_number`, tetapi tidak menjelaskan format baru `qc_decisions.ba_number`. Klaim pemanggil cetak pada README baris 170 tidak memiliki nomor baris.
  fix: Tambahkan status planned dan tautan rencana BA pada dokumen terkait. Lengkapi kedua kolom BA pada data.md. Rujuk `use.ba-hold-print.ts:16-19` untuk klaim pemanggilan per foto.

- id: F18
  severity: low
  rule: -
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:115-119
  evidence: Matriks Ownership memberikan penulisan rencana kepada track docs setelah T16. T5 dan T7 sudah memerlukan perubahan rencana sebelum T16. T1 juga dimiliki SA, sedangkan matriks hanya mencantumkan ARC untuk docs.
  fix: Nyatakan hak tulis dokumen per fase dan pemilik metadata rencana. Selaraskan matriks dengan T1, T5, T7, serta T17.

Coverage:
### Coverage (owasp.md)
- Idempotency: found — F1. Scope, hash, penyimpanan hasil pertama, dan replay tersedia. Validasi baru dapat menutup jalur replay lama.
- Race conditions: found — F5, F6, F9. Advisory lock dan unique key tersedia. Pergantian hari, isolasi pengujian nomor, dan penyalinan foto paralel belum tercakup.
- N+1: found — F7. Endpoint batch mengatasi HTTP N+1 secara desain. Pemeriksaan query backend dan assertion lengkap FE masih kurang.
- A01 Access control / API1 / API5 / API7: found — F8 untuk perlindungan sesi FE. T10 mencakup 401, kedua pemeriksaan izin, dan 404 lintas Incoming. Tidak ada URL pengguna yang diambil server. Tenant n/a berdasarkan S09.
- A02 Misconfiguration / API8: not found — batas multipart, konfigurasi CORS, `secureHeaders`, dan timeout tetap berlaku. Keterbatasan CSP frontend sesuai FS08 tetap ada.
- A03 Supply chain: n/a — tidak ada perubahan dependensi atau lockfile.
- A04 Cryptography: n/a — tidak ada perubahan mekanisme autentikasi, kunci, atau penandatanganan. Tautan menggunakan mekanisme presign yang tersedia.
- A05 Injection: not found — generator menggunakan tagged-template SQL dan target statis. Cetakan menggunakan `escapeHtml` serta pemeriksaan skema URL. Kekurangan validasi respons batch tercatat pada F8.
- A06 Insecure design / API6: found — F1–F6 dan F9. AB23–AB25 tersedia, tetapi belum mencakup seluruh kondisi kegagalan. Rate limit global tersedia.
- A07 Authentication / API2: not found — endpoint menggunakan grup aplikasi terautentikasi dan izin baca. T10 mencakup token yang tidak tersedia. Tidak ada perubahan login atau refresh.
- A08 Data integrity: found — F1, F2, F3, F5. Nomor lama dipertahankan dan constraint unik tersedia. Replay, bukti cetak, validasi service, dan tanggal penyimpanan membutuhkan perbaikan. Outbox n/a karena tidak ada job baru.
- A09 Logging and alerting: not found — handler keputusan mencatat aktivitas setelah penyimpanan pertama. Endpoint baru hanya membaca. Tidak ada kebutuhan mencatat URL bertanda tangan. Aturan alerting belum tersedia dalam katalog.
- A10 Exceptional conditions: found — F1, F4, F8. Kode penolakan, hasil pengiriman ulang, dan respons tautan parsial belum konsisten.
- API3 Object properties: found — F3, F4. DTO baru membatasi respons pada `slug`, `url`, dan `expires_at`. Validasi keputusan pada jalur service belum terjamin.
- API4 Resource consumption: found — F7, F9. Batas ukuran file, multipart, dan timeout HTTP tersedia. Keputusan lama dapat memiliki 30 foto. Keterbatasan `statement_timeout` dan pool timeout tetap berlaku menurut S22.
- API9 Inventory: not found — endpoint baru memiliki konsumen BA pada `api.md:21` dan `ui.md:245`. T17 memperbarui Postman. Semua sel matriks izin terisi. AC60–AC72 memiliki layar atau tanda pisah.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga baru. Pembuatan tautan menggunakan helper presign lokal.

Limitations: [Certain] HEAD sesuai `c8ec1ca21`. Review bersifat statis terhadap delta, rencana, dan kode yang tersedia. Tidak ada berkas yang diubah, dibuat, atau dihapus. Tes dan gate tidak dijalankan sesuai instruksi. `team:whoami` tidak dapat menjangkau `origin/main`, sehingga posisi tim belum terverifikasi. Worktree tidak memiliki indeks `.codegraph/`. Formulir asli FRM-QC-11 tidak tersedia untuk pemeriksaan visual independen.

## Dispositions

All 18 findings were checked against the code and accepted.

- F1, F3, F4: accepted. The Hold photo rule and the 5-photo cap move to one shared function that the service runs after the replay lookup (README SOP "Hold photo rule and cap", api.md, plan N2, N3, T9). Every refusal answers 422 `QC_DEFECT_PHOTO_INVALID`. AB26 added.
- F2: accepted. The BA prints the lines of the Hold or, for a held rest, of its first decision; BR52 names "the photos that it prints"; the print asks that decision (AC73, plan N5).
- F5: accepted. The generator takes the business date from its caller; AC74 added (plan N1).
- F6: accepted. AB25 uses two independent POs (plan N1).
- F7: accepted. One Incoming check, one photo query, local presign; D09 record in the BE evidence (plan N4, T10).
- F8: accepted. Identity checks, `gcTime: 0`, `isSafeFileUrl`, and a complete slug match before the print (plan N5, T13).
- F9: accepted. The count is checked again when a copied file is ready; draft cases added (ui.md, plan N6, T14).
- F10: accepted. lot-inspection api.md limits and AC8 now name BR50 and BR53.
- F11: accepted. AC66 uses Total Reject 5 below Re 8.
- F12: accepted. T6 runs `bun run check:parity`; T7 depends on it.
- F13: accepted. The tier is Full; one CODE loop per track plus the branch review (plan header, Execution Context).
- F14: accepted. QA scope names the re-run rows (plan N8).
- F15: accepted. N3 reuses `defectItem` and keeps the held rest without lines.
- F16: accepted. T14 loads `frontend-design`.
- F17: accepted. Status lines and plan links added; `qc_decisions.ba_number` row added to data.md; the caller line cited.
- F18: accepted. Ownership states the document writers per phase.

Candidate lessons: a Standard proposal for a change with a shared contract and two tracks (F13); a new request rule placed before the replay lookup (F1).
