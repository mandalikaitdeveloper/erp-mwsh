# PLAN review r12 — Recommendation approval

- Reviewed commit: 441a1ffe28 (delta 69621c0bd1..441a1ffe28)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_34213a2f58be)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 13 medium, 6 low
- Round: 12; the user lifted the cap at r5 ("fixed review hingga approve")
- Review checkout: detached scratch checkout at 441a1ffe28; `git status --short` empty before and after

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi asiklik, tanpa dependensi antartrek paralel. T92 menambahkan dua file golden fixture, tetapi hak tulisnya tidak mencakup tes arsitektur yang mewajibkan daftar nama file persis.

Round 11 findings now in this slice:
- P1-R11-F1: fixed — T80 mengaktifkan “Batalkan sisa” dan memeriksa kapasitas yang dirender untuk rasio `1/300`.
- P1-R11-F2: partly fixed — T92 menetapkan fixture, runner, dan persetujuan bisnis. Daftar file pada tes arsitektur masih perlu diperbarui.
- P1-R11-F3: fixed — Files T75 dan Ownership integrasi memuat kedua sumber Purchase sebagai baca-saja. Ownership `fe-recommendation` juga memuat konfigurasi Vitest.
- P2-R11-F2: fixed — T75 mengunci PO terlebih dahulu pada mutasi dan memastikan cancel sedang menunggu supplier sebelum `NOWAIT`.
- P2-R11-F4: fixed — T26 mencantumkan sumber audit General save. Files T75 dan Ownership integrasi mencantumkan kedua sumber Purchase.
- P3-R11-F3: fixed — Ownership `be-approve` mencantumkan tes rate limiter. Files T75 dan Ownership integrasi mencantumkan `po.service.ts`.
- P3-R11-F4: fixed — T79 membandingkan JSON GET mentah dan memeriksa ketiadaan `cancelled_line_qty` sebelum parsing.
- P4-R11-F3: fixed — T80 memeriksa split bucket, body, dan kapasitas yang dirender setelah pengisian otomatis.
- P4-R11-F4: fixed — Ownership `fe-recommendation` mencantumkan `apps/web/vitest.logic.config.ts` sebagai baca-saja.
- PS: partly fixed — Graf lolos pemeriksaan statis. Rujukan baru ke skema PO dalam Verification T79 belum tercatat di Files dan Ownership.

Findings:
- id: P1-R12-F1
  severity: medium
  rule: T13, L148, ADR 0019
  path: docs/plans/2026-12-24-recommendation-approval.md:195
  evidence: T92 menandai `golden-fixtures.arch.test.ts` sebagai baca-saja. Tes tersebut membandingkan isi folder dengan daftar nama persis di `apps/api/src/test/arch/golden-fixtures.arch.test.ts:258–276`. Dua file baru T92 akan menggagalkan tes itu. N6 juga menetapkan file tersebut sebagai milik basis.
  fix: Beri `be-cancel` hak tulis atas assertion daftar file itu di T92. Sesuaikan N6 dan Ownership, lalu tambahkan kedua nama tanpa melonggarkan assertion.

- id: P1-R12-F2
  severity: low
  rule: T13, ADR 0019
  path: docs/plans/2026-12-24-recommendation-approval.md:195
  evidence: Verification T92 menjalankan `check:golden` sebelum commit sesuai urutan `feature-execute` langkah 5–7. `scripts/check-golden-fixtures.ts:117–125,133–140` membaca revisi Git dan memakai `HEAD` sebagai default. Hasil hijau pada tahap itu belum mencakup fixture baru.
  fix: Jalankan `check:golden` di T45 setelah commit T92. Catat rentang yang mencakup commit fixture di ledger `be-cancel`.

- id: P1-R12-F3
  severity: low
  rule: N14, L228
  path: docs/plans/2026-12-24-recommendation-approval.md:182
  evidence: Verification T79 merujuk `packages/shared/src/purchase/po/po.schema.ts:412–421` untuk perilaku parsing `allocations[]`. Sumber itu belum tercantum di Files T79 atau Ownership integrasi pada baris 413.
  fix: Cantumkan skema PO sebagai sumber baca-saja di kedua tempat.

Coverage: Seluruh plan, delta, empat slice ronde 11 beserta disposisinya, dan bagian dokumen modul yang dirujuk P1. Pemeriksaan mendalam mencakup kontrak, basis, fork, ownership, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, bukti AC/AB/BR lintas track, rehearsal, records, dan QA.

Limitations: Review statis menggunakan checkout dan delta yang diberikan. SHA dan posisi sesi belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Empat temuan ronde 11 tentang be-core dan race revise–cancel sudah ditutup. Graf 92 task dan 143 dependensi bebas siklus, tanpa dependensi antartrek paralel. Kontrak Priority Forecast RM dan beberapa verifikasi be-core masih perlu diperjelas.

Round 11 findings now in this slice:
- P2-R11-F1: fixed — T32 memeriksa `exchange_rate_history_id` menjadi null dan `cancelled_line_qty` tetap sama segera setelah revise.
- P2-R11-F2: fixed — T75 menunggu cancel tertahan di lock supplier, lalu menguji `NOWAIT` dengan mutasi yang mengambil lock PO lebih dahulu.
- P2-R11-F3: fixed — T26 menguji kedua import dari DRAFT ke WAITING_APPROVAL dan APPROVED, dengan 409, rollback, dan tanpa event perpindahan.
- P2-R11-F4: fixed — Files T26 mencantumkan sumber General save. Files T75 dan Ownership integrasi mencantumkan dua sumber Purchase.
- P1-R11-F3, P3-R11-F3: fixed — Bagian yang terkait T75 sudah mencantumkan sumber pemeriksaan `open_qty` dan helper lock Purchase.
- PS: partly fixed — Graf, pengecualian nomor task, dan urutan merge konsisten. Sumber audit writer T32 masih belum lengkap di Files dan Ownership.

Findings:
- id: P2-R12-F1
  severity: medium
  rule: H06, L446
  path: docs/plans/2026-12-24-recommendation-approval.md:132
  evidence: T29 menempatkan filter Priority di `rm-forecast.schema.ts`, yang hanya mengekspor ulang skema bersama pada baris 1–18. T6 mencantumkan folder kontrak RM, tetapi belum menentukan perubahan dan tes untuk `priority`, `work_order_priority`, dan `has_allocation` pada kontrak Forecast RM. `QueryForecastRmFieldsSchema` saat ini belum menerima `priority` (`packages/shared/src/forecast/rm/rm-forecast.schema.ts:42–68`).
  fix: Tetapkan field query dan respons Forecast RM beserta tes skemanya di T6. Jadikan T29 konsumen kontrak yang sudah dikunci.
- id: P2-R12-F2
  severity: medium
  rule: D12, D14, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:132
  evidence: T29 menguji versi yang sudah usang dan penantian pada unit lock. Priority dan WO writer memakai unit lock SHARED (`flow.md:239`), sementara lock baris WO ditetapkan pada `flow.md:227`. Dua PATCH dengan `expected_version` yang sama masih dapat sama-sama lulus tes yang direncanakan jika implementasi membaca versi sebelum mengunci baris WO.
  fix: Nyatakan bahwa pemeriksaan versi berjalan setelah lock baris WO atau melalui update atomik dengan syarat versi. Uji dua PATCH serentak dengan versi awal yang sama. Periksa satu sukses, satu 409 `STALE_RM_WORK_ORDER`, dan satu baris `PRIORITY_UPDATED`.
- id: P2-R12-F3
  severity: medium
  rule: BR15, T07, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:135
  evidence: Skenario supplier lock mengharapkan penerimaan 10 unit mengubah `open_qty` dari 10 ke 0. Penerimaan fisik dengan `coverage_rule = COUNT` tidak mengurangi `open_qty` sampai QC count mencatat koreksi (`apps/api/src/lib/purchase-coverage/coverage.ts:14–16,34–40,62–67`). Dengan fixture COUNT, revise yang membaca sesudah lock tetap menjawab 409.
  fix: Sebutkan fixture penerimaan DIRECT atau LEGACY, atau commit koreksi COUNT dalam transaksi pemegang lock. Periksa bahwa coverage riil berubah dari 10 ke 0 sebelum mengharapkan revise sukses.
- id: P2-R12-F4
  severity: medium
  rule: BR16, BR22, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:135
  evidence: T32 memeriksa ID alokasi dan ketiga kuantitasnya. Tes itu masih lulus jika revise mengosongkan `recommendation_sign_off_id` dan `work_order_priority` sekaligus. Pasangan null memenuhi CHECK, tetapi menghilangkan kaitan ke APPROVER dan snapshot yang dibaca oleh Draft PO per WO (`data.md:89,97–98,208–209`).
  fix: Isi fixture T32 dengan tautan APPROVER dan snapshot Priority yang non-null. Bandingkan seluruh baris alokasi sebelum dan segera sesudah revise.
- id: P2-R12-F5
  severity: low
  rule: T02, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:131
  evidence: T28 menyebut 403 lintas scope tanpa kasus token yang tidak memiliki satu pun key untuk `draft-pos` dan `history`. T29 tidak mencantumkan sukses PATCH Priority dalam sesi act-as. Keduanya tercantum pada matriks tes `api.md:291–293`.
  fix: Tambahkan 403 dengan token tanpa key pada kedua read dan 200 dengan sesi act-as berizin `forecast:rm:submit` pada PATCH Priority.
- id: P2-R12-F6
  severity: low
  rule: N14, L228
  path: docs/plans/2026-12-24-recommendation-approval.md:407
  evidence: Verification T32 merujuk writer di `po.service.ts`, `amend.service.ts`, `deleted-draft.service.ts`, dan `purchase-order-lines.shared.ts`. Files T32 dan Ownership be-core belum mencantumkan keempat sumber audit tersebut.
  fix: Cantumkan keempat path sebagai sumber baca di Files T32 dan Ownership be-core. Pertahankan pemilik tulis sesuai N16.

Coverage: Seluruh plan, delta, empat slice ronde 11 beserta disposisinya, disposisi terdahulu, bagian dokumen modul yang dirujuk T24–T34, dan sumber terkait. Pemeriksaan mencakup matriks AC/AB/BR, dependensi, bukti integrasi, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA dan identitas posisi belum diverifikasi secara independen karena pemeriksaannya memerlukan Git. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Graf 92 tugas asiklik dan tidak memiliki dependensi langsung antartrek paralel. Verifikasi golden fixture masih bisa lulus tanpa membaca fixture baru. Plan juga perlu memperjelas izin mutasi, pengujian kuota bersama, dan bukti MOQ pada preview.

Round 11 findings now in this slice:
- P1-R11-F2: partly fixed — T92 menambahkan delapan kasus golden, runner, dan persetujuan bisnis. Pemeriksaan diff masih memakai `HEAD` sebelum commit.
- P3-R11-F1: fixed — T35 dan T37 memeriksa `429 RATE_LIMIT_EXCEEDED` saat kuota habis, sesuai PN3.
- P3-R11-F2: fixed — T35 memakai body valid yang sama untuk token `submit` saja dan token `approve`, dengan hasil 403 dan 200.
- P3-R11-F3: fixed — Ownership `be-approve` mencantumkan tes limiter. Files T75 dan Ownership integrasi mencantumkan `po.service.ts`.
- P3-R11-F4: fixed — T79 membandingkan JSON GET mentah dan memeriksa ketiadaan `cancelled_line_qty` sebelum parsing.
- P2-R11-F2: fixed — T75 menunggu cancel tertahan pada supplier lock. Mutasinya mengambil PO lock lebih dahulu secara eksplisit, sehingga `NOWAIT` harus gagal.
- P1-R11-F1, P4-R11-F3: fixed — T80 menjalankan “Batalkan sisa” dan memeriksa kapasitas yang dirender pada kasus `1/300`.
- P1-R11-F3, P2-R11-F4: fixed — Sumber baca T75 kini tercantum di Files dan Ownership integrasi.
- PS: partly fixed — Keempat referensi ke ID yang lebih tinggi tercatat sebagai pengecualian N14. T79 masih memiliki satu sumber baca yang belum dicatat.

Findings:
- id: P3-R12-F1
  severity: medium
  rule: T13, ADR 0019
  path: docs/plans/2026-12-24-recommendation-approval.md:195
  evidence: T92 menjalankan `bun run check:golden` sebagai Verification. `feature-execute/SKILL.md:100–106` menempatkan Verification sebelum commit. `scripts/check-golden-fixtures.ts:100–125,135–140` membaca snapshot commit dan memakai `HEAD` secara default. Pemeriksaan dapat lulus saat fixture baru masih berada di working tree.
  fix: Tambahkan pemeriksaan pada T45 dengan `--head` yang menunjuk commit T92. Catat SHA dan hasilnya sebelum hand-off `be-cancel`.

- id: P3-R12-F2
  severity: medium
  rule: L009, N16, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:195
  evidence: T92 mewajibkan mutasi pembulatan helper `active_line_qty` milik T15. Files T92 menandai kedua lokasi helper sebagai baca-saja. N18 di baris 305–310 melarang trek mengubah kode produksi trek lain untuk mutasi, sehingga pelaksana T92 belum punya jalur yang sah untuk menghasilkan RED G8.
  fix: Tetapkan pemilik helper dan pelaksana mutasi G8. Izinkan perubahan sementara hanya di worktree scratch T92 dan catat bukti RED serta GREEN.

- id: P3-R12-F3
  severity: medium
  rule: H06, PN3
  path: docs/plans/2026-12-24-recommendation-approval.md:140
  evidence: T37 berhenti pada permintaan ke-11. Dengan konfigurasi default `rateLimiter`, permintaan itu mendapat `RATE_LIMIT_EXCEEDED` dan membuat blok. Permintaan ke-12 kemudian mendapat `RATE_LIMIT_BLOCKED` (`apps/api/src/middleware/rate.limit.ts:105–108,122–134,155–163`). Tes yang direncanakan tetap lulus meski limiter per aktor mengirim kode kedua yang tidak tercantum pada baris 429 `api.md:278`.
  fix: Nyatakan konfigurasi blok limiter per aktor di T35. Uji permintaan berikutnya setelah kuota habis dan cocokkan kode serta `Retry-After` dengan kontrak.

- id: P3-R12-F4
  severity: medium
  rule: AC14, BR10, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:348
  evidence: Matriks menempatkan AC14 hanya di T36, yang menguji hasil penyimpanan. T35 menyebut `min_buy` dalam pekerjaan, tetapi Verification tidak memeriksa `min_buy_notes[]`. Preview yang mengembalikan daftar kosong bisa lulus walaupun WO 40 kg dengan minimum 100 kg harus menghasilkan catatan (`README.md:197`, `api.md:161`).
  fix: Tambahkan tes RED di T35 yang memeriksa item, `quantity: 40`, dan `min_buy: 100` pada respons preview. Tambahkan T35 ke matriks AC14 dan pertahankan pemeriksaan kuantitas tersimpan di T36.

- id: P3-R12-F5
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:182
  evidence: Verification T79 merujuk `packages/shared/src/purchase/po/po.schema.ts:412–421` untuk menjelaskan pembuangan field asing saat parsing. Sumber itu belum tercantum sebagai baca-saja di Files T79 atau Ownership integrasi.
  fix: Cantumkan skema tersebut sebagai sumber baca di kedua tempat.

Coverage: Seluruh plan dan delta, keempat slice ronde 11 dan disposisinya, serta bagian dokumen modul dan kode yang dirujuk P3. Pemeriksaan mendalam mencakup T35–T46, T92, seam basis, matriks AC/AB/BR, dan bukti integrasi terkait. Saya memeriksa 143 dependensi, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis memakai checkout dan delta yang diberikan. SHA tidak diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi asiklik, tanpa dependensi langsung antartrek paralel. Perbaikan utama ronde 11 sudah masuk, tetapi verifikasi masih menyisakan celah pada refetch PO, pembatalan manual, dan alur legacy.

Round 11 findings now in this slice:
- P4-R11-F1: fixed — T91 menguji daftar LOCAL dan IMPORT dalam cache yang sama, serta token tanpa izin baca PO.
- P4-R11-F2: fixed — T91 merender aksi sign dan revoke pada panel RM dan Discontinue melalui `ErrorToastProvider`.
- P1-R11-F1, P4-R11-F3: fixed — T80 menjalankan “Batalkan sisa” dan memeriksa kapasitas yang tampil pada kasus `1/300`.
- P1-R11-F3, P4-R11-F4: fixed — Ownership mencatat konfigurasi Vitest dan kedua sumber baca T75.
- P3-R11-F4: fixed — T79 memeriksa JSON GET mentah sebelum parsing dan memastikan `cancelled_line_qty` tidak muncul.
- PS: partly fixed — Graf dan urutan merge konsisten. Daftar sumber baca dan pembagian bukti riwayat WO masih perlu diselaraskan.

Findings:
- id: P4-R12-F1
  severity: medium
  rule: BR27, R37, FD05
  path: docs/plans/2026-12-24-recommendation-approval.md:194
  evidence: Tes kategori T91 hanya mencakup `purchasePoKeys.list`. Layar PO juga memakai `feed` dan `linesFeed`. Key `detail` hanya membawa slug (`po.queries.ts:18–24`, `use.po.ts:149–156,249–254`). Filter yang benar untuk `list` masih bisa melewatkan detail LOCAL atau memuat ulang detail IMPORT tanpa izin.
  fix: Uji feed dan detail LOCAL serta IMPORT dalam cache yang sama. Ambil kategori detail dari respons PO yang tersimpan. Periksa bahwa detail tanpa kategori yang diketahui tidak ikut dimuat ulang.

- id: P4-R12-F2
  severity: medium
  rule: AC23i, AC23l, PN2
  path: docs/plans/2026-12-24-recommendation-approval.md:183
  evidence: Jalur manual T80 menyuruh penguji mengetik satu kuantitas pembatalan per langkah. Dialog hanya memiliki input per alokasi dan input `Manual`. `syncCancelQty` menjumlahkan keduanya (`cancel-dialog.tsx:122–139,246–277`). Pada kasus 1, mengetik `2` di `Manual` menghasilkan alokasi 0 dan manual 2.
  fix: Tetapkan input manual per bucket dari fixture. Pada kasus 1, isi `1` di input alokasi WO dan `1` di `Manual`. Periksa total dan body. Jalankan checkbox pada render terpisah dengan fixture yang sama.

- id: P4-R12-F3
  severity: medium
  rule: BR22, A29, N16
  path: docs/plans/2026-12-24-recommendation-approval.md:150
  evidence: T47 menunjuk writer bulk `APPROVED` di `candidates.service.ts:251`. Approve tunggal Kandidat WO dan Forecast RM sama-sama memakai `approveWorkOrderWithClient`, yang menulis baris `APPROVED` sendiri (`rm-work-order.shared.ts:168–178`). T24 memiliki file itu dan mengarahkan bukti `APPROVED` legacy ke T47. Satu tes baris bulk dapat lulus ketika writer tunggal masih menyimpan identitas kosong.
  fix: Tetapkan pemilik `approveWorkOrderWithClient` dan tes identitasnya secara eksplisit. Pertahankan bukti bulk di T47. Jika bukti route membutuhkan perubahan kedua trek, jalankan setelah merge.

- id: P4-R12-F4
  severity: medium
  rule: BR27, AC27e, AC28d
  path: docs/plans/2026-12-24-recommendation-approval.md:151
  evidence: T48 dan T77 dapat membuktikan daftar `units` sudah terfilter sambil melewatkan kotak tanda tangan. `candidates.approvers.service.ts:27–31` mengisi `approvers` dari `visibleIds` dan membaca `sign_off` serta `approver_sign_off` secara terpisah. `candidates-approvers.tsx:33–37` merender kedua field tersebut.
  fix: Jadikan grup utama kategori sebagai unit selesai atau new-flow dengan tanda tangan aktif. Periksa seluruh envelope. Pastikan unit tersebut absen dan nama serta URL tanda tangannya tidak muncul pada field mana pun.

- id: P4-R12-F5
  severity: low
  rule: N14, L228
  path: docs/plans/2026-12-24-recommendation-approval.md:412
  evidence: T64 mencantumkan `apps/web/src/lib/api.ts` sebagai sumber baca. Ownership `fe-purchase` belum mencatatnya. T18 juga mencantumkan `use-command-key.ts` dan `mutation-outcome.ts` sebagai sumber baca yang belum tercatat di Ownership `fe-basis`.
  fix: Tambahkan ketiga sumber sebagai baca-saja pada baris Ownership terkait.

Coverage: Pemeriksaan mendalam mencakup T47–T67, T91, keluaran fe-basis, dan bukti integrasi terkait. Saya memeriksa matriks AC/AB/BR, migrasi dua fase, backfill, rehearsal, kepemilikan fungsi, urutan merge, grup peluncuran L215, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA belum diverifikasi secara independen. Git, tes, gate, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.

Directions:
- PO1 Golden fixtures (P1-R12-F1, P3-R12-F1, P3-R12-F2): T92 owns the edit of the exact name list in
  `golden-fixtures.arch.test.ts:258-276` (move it from the basis list in N6 to T92). Run `bun run check:golden` after the
  T92 commit, against that commit, and record it in the ledger. G8 covers the T15 helper through its exported pure
  function with a hand value; the RED proof uses a local copy of the case inside the test file, not an edit of T15 code
  (N18).
- PO2 Contract and locks (P2-R12-F1, P2-R12-F2, P2-R12-F4): T6 names the Forecast RM shared schema edits (`priority`,
  `work_order_priority`, `has_allocation`) and their contract tests; T29 tests two PATCH requests with the same
  `expected_version` under the WO row lock of flow.md:227 (one 200, one 409); T32 keeps `recommendation_sign_off_id` and
  `work_order_priority` on the kept allocations.
- PO3 Fixture reality (P2-R12-F3, P3-R12-F3, P4-R12-F2, P3-R12-F4): use a `coverage_rule` whose receipt lowers `open_qty`, or
  add the QC count step; T37 asserts the 11th request `RATE_LIMIT_EXCEEDED` and the 12th `RATE_LIMIT_BLOCKED`; T80 types into
  the per-allocation input and the `Manual` input as `syncCancelQty` sums them; T35 asserts `min_buy_notes[]` for 40 kg
  against a minimum of 100 kg (AC14).
- PO4 Writers and renders (P4-R12-F1, P4-R12-F3, P4-R12-F4, and the low findings): T91 covers `list`, `feed`,
  `linesFeed`, and `detail` per category; T47 also guards the single approve path `approveWorkOrderWithClient`
  (rm-work-order.shared.ts:168-178), with its owner named in the Shared files table; T48 and T77 assert the approvers box
  (`sign_off`, `approver_sign_off`) as well as the units list.
- PS Rerun the sweep with every check of round 3.
