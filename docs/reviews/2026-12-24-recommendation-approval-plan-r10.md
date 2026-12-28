# PLAN review r10 — Recommendation approval

- Reviewed commit: c0a4929b42 (delta dd99dcd2ba..c0a4929b42)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_d51a26cb9dbd)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 12 medium, 4 low
- Round: 10; the user lifted the cap at r5 ("fixed review hingga approve")
- Review checkout: detached scratch checkout at c0a4929b42; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Graf 91 task dan 141 dependensi asiklik, tanpa edge antartrek paralel. T75 perlu fixture yang memungkinkan revise dan cancel sama-sama berhasil. T90 masih dapat berhenti pada komentar sumber, dan bukti integrasi AC23l baru mencakup satu dari tiga kasus rasio pecahan.

Round 9 findings now in this slice:

- P1-R9-F1, P3-R9-F1: fixed — T79 memeriksa `cancelled_line_qty` di basis data, dan T80 merender field kontrak PO.
- P1-R9-F2, P4-R9-F2: fixed — T79 dan T80 memakai body dan respons GET dari fixture bersama sesuai PL2. T86 memuat pemeriksaan browser dari dialog hingga route.
- P1-R9-F3: partly fixed — T90 mencantumkan konstanta Zod dan deklarasi Prisma yang diharapkan, tetapi daftar untuk `RecommendationSignOffEndReason` melewatkan satu hit sumber.
- P1-R9-F4, P4-R9-F1: partly fixed — T52 menentukan skenario URL hingga request, tetapi nama file tes tidak cocok dengan glob `test:logic`.
- P1-R9-F5, P3-R9-F3: fixed — N17 mencakup bukti pembatalan, dan tabel Shared files mencatat perubahan parser oleh T18.
- P2-R9-F1: partly fixed — T32 dan T43 menetapkan pemilik dan pemeriksaan urutan lock. Fixture integrasi T75 masih perlu menentukan baris PO yang dibatalkan.
- P2-R9-F5: fixed — Bagian P1 di T78 menunjuk T25 untuk item save dan T26 untuk helper supplier.
- P4-R9-F4: fixed — Ringkasan PJ2 menyatakan bahwa replay mengembalikan detail PO terkini.
- PS: partly fixed — Graf dan urutan merge konsisten. Pemeriksaan glob T52 dan daftar hit T90 masih perlu diperbaiki.

Findings:

- id: P1-R10-F1
  severity: medium
  rule: D14, T07, BR15
  path: docs/plans/2026-12-24-recommendation-approval.md:174
  evidence: T75 mengharuskan revise commit saat cancel menunggu supplier lock, lalu cancel ikut commit. Jika keduanya memakai baris PO yang sama, revise hanya berhasil ketika `open_qty` nol, sesuai `flow.md:392–398`. Cancel positif kemudian ditolak oleh pemeriksaan outstanding di `po.service.ts:1647–1658`.
  fix: Gunakan satu PO dengan baris tertutup yang terhubung ke unit dan baris lain yang masih terbuka untuk cancel. Periksa keberhasilan kedua transaksi dan gunakan `FOR UPDATE NOWAIT` dari koneksi ketiga untuk membuktikan cancel yang menunggu belum memegang PO lock.

- id: P1-R10-F2
  severity: medium
  rule: L115, PL4, N14
  path: docs/plans/2026-12-24-recommendation-approval.md:189
  evidence: `packages/shared/src/enums.ts:414` menyebut `RecommendationSignOffEndReason` dalam komentar. T90 mencantumkan file itu untuk konstanta Zod, tetapi tidak mencantumkan komentar tersebut untuk pencarian nama Prisma. Aturan berhenti mencakup hit sumber di luar daftar.
  fix: Catat komentar itu sebagai hit yang diharapkan, atau tetapkan bahwa pemeriksaan caller mengecualikan komentar. Cantumkan sumber audit sebagai baca-saja di Files dan Ownership.

- id: P1-R10-F3
  severity: medium
  rule: AC23l, G2, N17
  path: docs/plans/2026-12-24-recommendation-approval.md:178
  evidence: `README.md:235` menetapkan tiga kasus rasio pecahan. Fixture T79–T80 hanya menghubungkan dialog dan route untuk kasus pertama. Kasus `1/300` dengan sisa 2 unit dan kasus `active_qty = 0` dengan sisa 0,01 ROLL masih dibuktikan terpisah sebelum QA.
  fix: Tambahkan kedua kasus ke fixture bersama. Minta T80 memeriksa bucket yang dirender dan body aktual. Minta T79 mengirim body tersebut dan memeriksa hasil penyimpanan serta GET.

- id: P1-R10-F4
  severity: low
  rule: L102, L120, PL3
  path: docs/plans/2026-12-24-recommendation-approval.md:151
  evidence: `prodev-priority-request.test.tsx` masuk suite UI. `apps/web/vitest.logic.config.ts:7–9` hanya memilih file TSX dengan nama `use.*.test.tsx`. Perintah logic T52 dapat lulus tanpa menjalankan tes URL hingga request.
  fix: Gunakan nama `use.prodev-priority-request.test.tsx` dan perbarui Files serta Verification agar kasus PL3 berjalan di suite logic.

Coverage: Seluruh plan dan disposisi ronde 9, delta yang diberikan, serta bagian dokumen modul yang dirujuk irisan P1. Pemeriksaan mencakup kontrak, basis, fork, ownership, urutan merge, launch group, slot tes, checkpoint keamanan, CODE review, ledger, bukti AC/AB/BR, mutasi integrasi, rehearsal, records, dan QA.

Limitations: Review statis menggunakan checkout dan delta yang diberikan. SHA dan identitas posisi tidak diverifikasi karena pemeriksaannya memanggil Git. Tidak ada file yang diubah. Git, tes, gate, dan rehearsal tidak dijalankan.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Graf 91 tugas asiklik dan tidak memiliki dependensi antartrek paralel. Bukti urutan lock revise–cancel dan verifikasi perpindahan WO lewat import masih perlu diperbaiki.

Round 9 findings now in this slice:
- P2-R9-F1: partly fixed — T32 dan T43 menetapkan pemilik kedua helper dan menguji urutan lock. Hasil yang diminta T75 belum sesuai dengan kondisi baris yang masih bisa dibatalkan.
- P2-R9-F2: fixed — T31 menguji reject dengan fingerprint yang cocok dan confirm-empty dengan WO kuantitas nol, masing-masing pada satu unit berisi 2.001 WO.
- P2-R9-F3: partly fixed — T26 menguji perpindahan sukses dan kedua event, tetapi syarat fixture tujuan saling bertentangan dan pembacaan riwayat import belum ditugaskan.
- P2-R9-F4: fixed — T24 memaksa reset dan discard atas alokasi 100 yang dibatalkan penuh, lalu memeriksa 409 dan alokasi tetap tersimpan. Matriks AC52 menunjuk T24.
- P2-R9-F5: fixed — T25 dan T29 mencantumkan ketiga sumber baca di Files dan Ownership. T78 menunjuk T25 untuk item save dan T26 untuk helper supplier.
- PS: partly fixed — Seluruh dependensi valid. Dua sumber baca audit T32 masih belum tercakup lengkap di Files dan Ownership.

Findings:
- id: P2-R10-F1
  severity: medium
  rule: D14, T07, BR15
  path: docs/plans/2026-12-24-recommendation-approval.md:174
  evidence: T75 meminta revise berhasil sebelum cancel yang menunggu supplier lock dapat commit. Jika cancel mengurangi sisa pada baris yang terhubung ke unit, `open_qty` sebelum cancel masih positif dan revise wajib menjawab 409. Jika cancel memakai baris lain, tes tidak membuktikan kapan revise membaca sisa baris yang dibatalkan. `flow.md:392–398` dan `po.service.ts:1645–1658` menetapkan kedua kondisi tersebut.
  fix: Gunakan satu baris terhubung dengan sisa positif. Buktikan revise selesai dengan 409 saat cancel masih menunggu, lalu buktikan revise berhasil setelah cancel menutup sisa baris itu. Pertahankan pemeriksaan urutan lock dan mutasinya.

- id: P2-R10-F2
  severity: medium
  rule: AC40e, BR14b, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:125
  evidence: T26 meminta semua unit terdampak berstatus DRAFT atau REVISION_REQUIRED sekaligus menyebut dua tujuan CONFIRMED_EMPTY. Tujuan termasuk unit terdampak menurut `flow.md:188–190`. T26 memeriksa event tersimpan, sementara T28 membuktikan riwayat dengan writer T24 dan T25 tanpa menjalankan kedua import.
  fix: Pisahkan kasus perpindahan biasa dari kasus tujuan CONFIRMED_EMPTY untuk masing-masing import. Uji WO positif dan WO nol. Di T28, baca riwayat asal dan tujuan setelah import sungguhan dan periksa event serta status konfirmasinya.

- id: P2-R10-F3
  severity: medium
  rule: AB15, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:380
  evidence: Matriks memetakan AB15 hanya ke T25, yang menguji item save terhadap writer WO. T26 menyisipkan WO langsung. T30 menguji submit yang menunggu supplier lock. Keduanya melewatkan race antara writer supplier dan pembuatan WO melalui General save, yang mengambil unit lock lalu item lock di `rm-forecast.service.ts:272–273`.
  fix: Tambahkan race deterministik di T26 yang menjalankan writer supplier dan General save untuk bulan baru. Periksa 409 pada pihak yang menemukan perubahan dan pastikan tidak ada WO yang pindah ke unit yang belum dikunci. Petakan bukti itu ke AB15.

- id: P2-R10-F4
  severity: medium
  rule: BR16, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:131
  evidence: T32 menguji status DRAFT dan baris `RESET`. `flow.md:403–405` juga mewajibkan pengosongan snapshot persetujuan dan pemertahanan alokasi. Alur T76 memeriksa snapshot baru setelah approve ulang, sehingga snapshot lama yang masih tersimpan sesaat setelah revise bisa lolos.
  fix: Lengkapi kasus sukses T32 dengan WO yang memiliki snapshot dan alokasi. Segera setelah revise, periksa snapshot kosong dan alokasi tetap utuh.

- id: P2-R10-F5
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:400
  evidence: T32 mencantumkan `purchase-coverage/coverage.ts` sebagai baca-saja di Files, tetapi Ownership be-core tidak mencantumkannya. T32 juga mengaudit `purchase-order.shared.ts:777–786`, yang belum tercantum sebagai baca-saja di Files T32 maupun Ownership be-core.
  fix: Tambahkan kedua sumber ke Ownership be-core sebagai baca-saja dan tambahkan `purchase-order.shared.ts` ke Files T32. Pertahankan hak tulis helper Purchase pada be-cancel.

Coverage: Seluruh rencana, delta, keempat slice putaran 9, dan disposisinya diperiksa. Pemeriksaan mendalam mencakup T24–T34, bagian desain yang dirujuk, bukti AC/AB/BR, serta hubungan dengan tugas integrasi. Pemeriksaan split mencakup 141 dependensi, kepemilikan fungsi, urutan merge, grup peluncuran, checkpoint keamanan, Codex CODE review, ledger, hand-off, slot tes, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA dan posisi sesi tidak diverifikasi karena pemeriksaannya memerlukan Git. Tidak ada file yang diubah dan tidak ada tes, gate, atau rehearsal yang dijalankan.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Graf 91 tugas memiliki 141 dependensi, tanpa siklus atau dependensi antartrek paralel. T75 masih perlu menetapkan fixture yang memungkinkan revise dan cancel berhasil pada PO yang sama. T79 perlu mencocokkan respons awal API dengan fixture yang dipakai dialog.

Round 9 findings now in this slice:

- P1-R9-F1, P3-R9-F1: fixed — T79 memeriksa `cancelled_line_qty` di database. T80 memakai field respons PO yang disetujui.
- P1-R9-F2, P4-R9-F2: fixed — Sesuai PL2, T79 mengirim body dari fixture bersama ke route asli. T80 memeriksa serialisasi dan hasil reload dari fixture itu.
- P3-R9-F2: fixed — Langkah ketiga mengirim sisa 1 ROLL. T79 memeriksa total tersimpan 3 ROLL dan 1,00 kg.
- P1-R9-F5, P3-R9-F3: fixed — N17 mencatat AC23i, AC23l, dan AC62. Tabel Shared files mencatat perubahan parser oleh T18.
- P2-R9-F1: partly fixed — T43 memeriksa urutan lock helper Purchase. T75 memakai helper produksi, tetapi fixture untuk dua transaksi yang berhasil belum ditetapkan.
- PS: partly fixed — Graf dan urutan merge konsisten. Beberapa file yang dirujuk Verification belum tercantum sebagai baca-saja.

Findings:

- id: P3-R10-F1
  severity: medium
  rule: D14, T07, PJ3
  path: docs/plans/2026-12-24-recommendation-approval.md:174
  evidence: T75 mengharapkan revise dan cancel sama-sama commit saat cancel menunggu lock supplier. Jika keduanya memakai baris alokasi yang sama, revise memerlukan `open_qty = 0`, sedangkan cancel positif memerlukan sisa yang dapat dibatalkan. `flow.md:392–397` dan `po.service.ts:1645–1658` menetapkan kedua syarat tersebut.
  fix: Pakai satu PO mutable dengan baris alokasi unit yang sudah tertutup dan baris manual lain yang masih terbuka. Mulai revise setelah cancel teramati menunggu lock supplier. Periksa kedua hasil dan buktikan mutasi yang membalik urutan lock gagal.

- id: P3-R10-F2
  severity: medium
  rule: PL2, N17, AC23i, AC23l
  path: docs/plans/2026-12-24-recommendation-approval.md:178
  evidence: T80 merender respons sebelum pembatalan dari fixture. T79 membandingkan GET asli hanya setelah pembatalan. Regresi yang mengirim `active_line_qty: 0` sebelum pembatalan pertama masih dapat lolos dari bukti gabungan jika GET setelah pembatalan mengembalikan nilai yang benar.
  fix: Bandingkan GET asli sebelum langkah 1 dan 2 dengan respons awal pada fixture. Untuk langkah 3, gunakan GET asli setelah langkah 2 sebagai respons awal yang sama.

- id: P3-R10-F3
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:134
  evidence: T35 merujuk `rate.limit.ts` dan `rm-work-order.shared.ts`. T43 merujuk `candidates.open-work-orders.shared.ts` dan `coverage.ts`. File tersebut belum tercantum sebagai sumber baca di Files dan Ownership trek terkait.
  fix: Tambahkan keempat sumber sebagai baca-saja pada tugas dan trek yang merujuknya.

Coverage: Seluruh rencana, delta, keempat slice ronde 9, dan disposisi yang relevan. Pemeriksaan mendalam mencakup T35–T46, seam basis, matriks AC/AB/BR, dan bukti integrasi yang terkait. Saya juga memeriksa kepemilikan fungsi, urutan merge, launch group, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA dan posisi sesi belum diverifikasi karena pemeriksaannya memanggil Git. Tidak ada file yang diubah. Git, tes, gate, dan rehearsal tidak dijalankan.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Perintah verifikasi T52 melewatkan tes URL Prodev, T91 belum membuktikan refetch PO sesuai izin, dan fixture integrasi pembatalan baru mencakup satu dari tiga skenario pecahan. Graf 91 tugas dan 141 dependensi asiklik, tanpa dependensi antartrek paralel.

Round 9 findings now in this slice:
- P1-R9-F1, P3-R9-F1: fixed — T79 membaca `cancelled_line_qty` dari database. T80 memakai field respons PO yang tersedia dalam kontrak.
- P1-R9-F2, P4-R9-F2: fixed — Sesuai PL2, T79 menguji body dan hasil GET fixture terhadap API asli. T80 memeriksa serialisasi dan render dari fixture yang sama.
- P1-R9-F3: fixed — T90 mencatat deklarasi Prisma dan SQL yang diharapkan, serta nama konstanta `RECOMMENDATION_SIGN_OFF_END_REASON` yang dipakai tes.
- P1-R9-F4, P4-R9-F1: partly fixed — T52 menetapkan empat skenario URL dan memeriksa request aktual, tetapi nama tesnya dikecualikan oleh `test:logic`.
- P1-R9-F5, P3-R9-F3: fixed — N17 mencatat bukti pembatalan T79–T80. Tabel Shared files mencatat perubahan parser oleh T18 dan kepemilikannya di T52.
- P2-R9-F4: fixed — T24 menguji 409 dan alokasi tetap tersimpan saat `allocated_qty = cancelled_qty = 100`. Matriks AC52 menunjuk T24 dan T52.
- P3-R9-F2: fixed — T79–T80 memakai detail setelah pembatalan 2 ROLL untuk membuktikan request sisa 1 ROLL dan penyimpanan total 3 ROLL serta 1,00 kg.
- P4-R9-F3: partly fixed — T91 menetapkan pesan penutupan dan satu request untuk aksi legacy. Verifikasinya belum memeriksa refetch PO dan caller Discontinue.
- P4-R9-F4: fixed — PJ2 menyatakan replay mengembalikan detail PO terkini dan tidak menulis.
- P4-R9-F5: fixed — T62 menjadikan retry dengan key yang sama sebagai regresi. Mutation check mengganti key saat retry.
- PS: partly fixed — Graf dan urutan merge lolos pemeriksaan statis. Entri baca-saja T91 dan cakupan fixture AC23l masih perlu diselaraskan.

Findings:
- id: P4-R10-F1
  severity: medium
  rule: L102, FD04, PL3
  path: docs/plans/2026-12-24-recommendation-approval.md:151
  evidence: T52 menjalankan `prodev-priority-request.test.tsx` lewat `test:logic`. `apps/web/vitest.logic.config.ts:7–10` hanya memasukkan tes TSX yang namanya diawali `use.`. Tes tersebut masuk suite UI, sehingga perintah logika bisa lulus tanpa menjalankan skenario URL Prodev.
  fix: Gunakan nama `use.prodev-priority-request.test.tsx` di Files dan Verification. Catat bahwa keempat skenario URL benar-benar dijalankan oleh perintah RED dan GREEN.

- id: P4-R10-F2
  severity: medium
  rule: BR27, R37, FD05, PL4
  path: docs/plans/2026-12-24-recommendation-approval.md:190
  evidence: T91 mewajibkan refetch PO yang boleh dibaca token. Verifikasinya hanya memeriksa WO, unit, dan Kandidat WO. Verifikasi sign dan revoke juga berhenti di RM dan Prodev, padahal `apps/web/src/features/forecast/discontinue/sign-off/use.sign-off.ts:13–21` memakai hook yang sama untuk keempat aksi.
  fix: Uji refetch PO dengan token yang memiliki dan tidak memiliki izin baca kategori. Jalankan skenario 409 melalui caller Discontinue juga. Periksa pesan yang tampil, refetch yang diizinkan, dan jumlah request mutasi.

- id: P4-R10-F3
  severity: medium
  rule: AC23l, G2, N17, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:178
  evidence: Fixture bersama T79–T80 menguji AC23i dan dua langkah dari kasus pertama AC23l. `docs/modules/forecast/recommendation-approval/README.md:235` juga meminta kasus `0,01 kg` dengan sisa 2 unit setelah pembulatan dan kasus sisa `0,01 ROLL` saat `active_qty` sudah nol. T15, T43, dan T64 membagi bukti komponen, tetapi kedua kasus itu belum masuk bukti lintas trek otomatis. Skenario browser T86 masih memerlukan persetujuan pengguna.
  fix: Tambahkan kedua kasus ke fixture T79–T80. Periksa kapasitas dan body dari dialog, lalu kirim body yang sama ke route asli dan periksa hasil penyimpanan serta responsnya.

- id: P4-R10-F4
  severity: low
  rule: N14, L228
  path: docs/plans/2026-12-24-recommendation-approval.md:404
  evidence: Files T91 menandai `apps/web/src/features/purchase/po/candidates/candidates.queries.ts` sebagai baca-saja. Baris Ownership `fe-recommendation` belum mencatat akses tersebut, meski direktori Purchase dialokasikan ke `fe-purchase`.
  fix: Cantumkan file tersebut sebagai baca-saja pada Ownership `fe-recommendation`.

Coverage: Seluruh plan dan disposisi ronde 9, dengan pemeriksaan mendalam T47–T67 dan T91, keluaran fe-basis, migrasi A/B, backfill, dan baris AC/AB/BR yang terkait. Pemeriksaan split mencakup graf, ownership fungsi, urutan merge, launch group, checkpoint keamanan, Codex CODE review, ledger, hand-off, slot tes, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA tidak diverifikasi lewat Git. Tidak ada file yang diubah. Tes, gate, dan rehearsal tidak dijalankan.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.

Directions:
- PM1 Revise against cancel (P1-R10-F1, P2-R10-F1, P3-R10-F1): split T75 into two cases that the rules allow. Case A: the
  cancel uses the allocation line of the unit with `open_qty` above 0; revise waits, cancel commits first, then revise reads
  `open_qty` and answers by flow.md:392-398 (state the expected code from the numbers). Case B: the cancel uses another line
  of the same PO and supplier; both commit, and the test proves the wait order and no 40P01. Give the numbers of each case.
- PM2 Cancel fixture (P1-R10-F3, P3-R10-F2, P4-R10-F3): the shared T79–T80 fixture holds every case of README:235 (the
  first case, `1/300` with 2 units left, and `active_qty = 0` with 0.01 ROLL left). T79 compares the real GET before and
  after each cancel with the fixture.
- PM3 Suites and refresh lists (P4-R10-F1, P4-R10-F2): name the URL test so `vitest.logic.config.ts` runs it (prefix `use.`),
  or run it in `test:ui` and say so in the Verification. T91 asserts the PO refetch, and the sign and revoke cases cover
  every query that `use.sign-off.ts:13-21` invalidates.
- PM4 Proof detail (P1-R10-F2, P2-R10-F2, P2-R10-F3, P2-R10-F4, and the low findings): add the `enums.ts:414` comment to
  the expected hits of T90; fix the T26 stage set for the CONFIRMED_EMPTY targets and prove their history with the T28
  reader in the integration tasks; add the AB15 race between a supplier writer and a WO created by the General save; T32
  asserts the cleared approval snapshot and the kept allocations right after revise.
- PS Rerun the sweep with every check of round 3.
