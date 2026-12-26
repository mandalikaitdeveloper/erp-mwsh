# PLAN review r21 — Recommendation approval

- Reviewed commit: 7dd181c3be (delta 6ca94b2aaf..7dd181c3be)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_d23139740054)
- Verdict: P1 APPROVED, P3 APPROVED, P2 REVISE (2 high), P4 REVISE (1 medium); 3 low
- Round: 21; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 7dd181c3be; `git status --short` empty before and after

## Slice P1

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium yang terbuka di slice P1. Jadwal T74 mengatasi batas pool, dan mutasi M78-10 membuktikan bahwa replay K3 harus berhenti di check 4. Satu referensi baca-saja masih perlu dicatat.

Round 20 findings now in this slice:

- P1-R20-F1, P2-R20-F1, P3-R20-F1, P4-R20-F1: fixed — T74 mengantrekan satu General save, menjalankan 19 sisanya secara berurutan, dan menahan replay sampai total mencapai 2010 WO.
- P1-R20-F2, P4-R20-F2: fixed — Antrean bersama mencakup build API dan web. Setiap worktree FE meminta slot sebelum build API pertama.
- P1-R20-F3: fixed — M78-10 melewati check 4 dan mengharuskan spy mendeteksi percobaan insert kedua.
- P1-R20-F4, P3-R20-F3: fixed — `rm-forecast.service.ts` tercantum sebagai sumber baca-saja untuk T74 di `Files` dan Ownership `integration`.
- PS: partly fixed — Graf 92 tugas dengan 143 dependensi bebas siklus dan edge antartrek paralel. Empat pengecualian penomoran sesuai N14. Satu referensi baru T74 masih belum tercatat.

Findings:

- id: P1-R21-F1
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:189
  evidence: Verification T74 merujuk `apps/api/src/config/prisma.ts:6` sebagai dasar perhitungan kapasitas pool. Path itu belum tercantum di `Files` T74 atau Ownership `integration` pada baris 498.
  fix: Cantumkan `apps/api/src/config/prisma.ts` sebagai sumber baca-saja untuk T74 di kedua tempat.

Coverage: Seluruh plan, delta, dan empat slice ronde 20 beserta disposisinya. Pemeriksaan mendalam mencakup T1–T23, T68–T89, dan T90, termasuk kontrak, basis, Fork SHA, ownership fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, bukti AC/AB/BR lintas trek, rehearsal, records, dan QA. `flow.md:188–193` menetapkan bahwa perubahan pemasok yang mempertahankan planning group tidak mengambil lock unit. T25 menguji perilaku yang dipakai T30 dan T74. T12 tetap membuktikan jalur P2002 untuk permintaan tanpa unit yang sama.

Limitations: Review statis baca-saja. SHA mengikuti input review. Perilaku runtime dan ketersediaan dump produksi belum diverifikasi. Tidak ada file yang diubah. Git, tes, mutasi, dan gate tidak dijalankan.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** T24–T26 belum menjaga Work Order saat item masuk atau keluar dari Trash di semua scope. Perbaikan putaran 20 menutup masalah kapasitas pool di T74 dan menetapkan tes pesan 422 di T52 sebagai regresi.

Round 20 findings now in this slice:
- P1-R20-F1 / P2-R20-F1 / P3-R20-F1 / P4-R20-F1: fixed — T74 mengantrekan satu General save, menjalankan 19 save berikutnya secara berurutan, dan menahan lock A sampai total mencapai 2010 WO. Puncak penggunaan pool adalah enam koneksi.
- P2-R20-F2 / P4-R20-F4: fixed — T52 menguji pesan di input, dialog tetap terbuka, dan `errorAtom` kosong sebagai regresi. T24 membuktikan respons 422 dari route, dan N18 menetapkan mutasi untuk assertion UI.
- P1-R20-F2 / P4-R20-F2: fixed — Execution Context memasukkan build API dan web ke antrean per mesin. Setiap worktree FE meminta slot sebelum build API pertamanya.
- P1-R20-F3: fixed — M78-10 melewati check 4 dan meminta spy mencatat percobaan insert kedua. T12 tetap membuktikan rollback dan read-back `P2002` secara terpisah.
- P1-R20-F4 / P3-R20-F3: fixed — `saveWorkOrder` tercantum sebagai sumber baca-saja di `Files` T74 dan Ownership integrasi.
- PS: fixed — Graf 92 tugas dan 143 dependensi bebas siklus, memakai empat pengecualian penomoran N14, dan tidak memiliki edge langsung antartrek paralel.

Findings:
- id: P2-R21-F1
  severity: high
  rule: BR3, BR14, A14, AC40g
  path: docs/plans/2026-12-24-recommendation-approval.md:140
  evidence: **[Certain]** Di luar delta. T25 menganggap pembaca isi unit sudah mengecualikan item di Trash. `apps/api/src/modules/application/forecast/internal/sign-off/sign-off-content.shared.ts:87–127` menerapkan `deleted_at IS NULL` hanya pada GENERAL. Query PRODEV dan DISCONTINUE tetap menyertakan WO item di Trash. Bila satu-satunya WO positif pada unit DRAFT Discontinue masuk Trash, unit masih terbaca berisi dan menolak konfirmasi kosong. T11 tidak menjadwalkan perubahan filter ini.
  fix: Jadwalkan filter item aktif untuk pembacaan isi unit new-flow di T11 sebelum Fork SHA. Buktikan di T25–T26 bahwa Trash mengeluarkan WO dari isi unit dan restore mengembalikannya, termasuk pada Prodev dan Discontinue.

- id: P2-R21-F2
  severity: high
  rule: BR3, A14, AC40g, D14
  path: docs/plans/2026-12-24-recommendation-approval.md:139
  evidence: **[Certain]** Di luar delta. `apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:62–101` memasukkan WO lama milik item di Trash ke batch bulanan. Untuk item tanpa kebutuhan dan stok nol, target menjadi nol. `planSave` dan `applySave` pada `:234–277` lalu dapat menghapus WO DRAFT tanpa alokasi secara permanen. Setelah itu, restore tidak bisa mengembalikan WO sebagaimana disyaratkan A14. Koreksi pembaca isi unit pada F1 saja tidak mencegah penghapusan ini.
  fix: Tambahkan verifikasi T24 bahwa save bulanan mempertahankan WO milik item di Trash. Periksa `deleted_at` di bawah lock item sebelum menyusun perubahan. Uji Trash → save Discontinue → restore, termasuk saat Trash commit di antara pembacaan material dan pengambilan lock item.

Coverage: T24–T34, matriks AC/AB/BR terkait, disposisi putaran 20, serta bukti integrasi yang memakai be-core. Saya memeriksa Fork SHA, graf dependensi, ownership fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. Cabang tanpa perpindahan grup di T30 dan T74 didukung oleh `flow.md:188–193` dan verifikasi T25.

Limitations: Pemeriksaan statis terhadap checkout dan delta yang diberikan. SHA mengikuti input review. Tidak ada file yang diubah. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan.
## Slice P3

Verdict: APPROVED
Summary: **[Certain]** Tidak ada temuan terbuka pada P3. T38 mempertahankan satu log DELETE untuk draft biasa, dan jadwal replay T74 kini memakai paling banyak enam dari sepuluh koneksi pool.

Round 20 findings now in this slice:
- P1-R20-F1 / P2-R20-F1 / P3-R20-F1 / P4-R20-F1: fixed — T74 mengantrekan satu General save, lalu menyelesaikan 19 save berurutan sebelum H2 melepas A. Replay memperoleh lock setelah jumlah WO mencapai 2010.
- P1-R20-F2 / P4-R20-F2: fixed — Build API dan web masuk antrean bersama. Worktree FE meminta slot sebelum build API pertama. `docs/plans/2026-12-24-recommendation-approval.md:544`, `:559–566`.
- P1-R20-F3: fixed — M78-10 melewati check 4 dan mengharuskan spy menangkap percobaan insert kedua pada race K3. `docs/plans/2026-12-24-recommendation-approval.md:388`.
- P1-R20-F4 / P3-R20-F3: fixed — T74 mencantumkan `rm-forecast.service.ts` sebagai sumber baca-saja di `Files` dan Ownership `integration`. `docs/plans/2026-12-24-recommendation-approval.md:189`, `:498`.
- P3-R20-F2: fixed — T38 menguji tepat satu log DELETE dengan slug PO untuk draft biasa, serta satu log per unit untuk draft Recommendation. `docs/plans/2026-12-24-recommendation-approval.md:153`.
- PS: fixed — Pemeriksaan statis menemukan 92 tugas dan 143 dependensi tanpa siklus atau edge antartrek paralel. Empat dependensi bernomor lebih tinggi sesuai N14.

Findings:
Tidak ada.

Coverage: Seluruh plan dan delta, keempat slice putaran 20 beserta disposisinya, dan pemeriksaan mendalam T35–T46 serta T92 terhadap dokumen modul. Pemeriksaan mencakup matriks AC/AB/BR, bukti integrasi, seam basis, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. `flow.md:188–195` menetapkan set unit kosong saat grup tetap, dan T25 menguji perilaku yang dipakai T30 dan T74. Replay K3 diuji di check 4, dengan rollback dan pembacaan ulang setelah P2002 diuji terpisah di T12.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Ketersediaan dump produksi belum diverifikasi.
## Slice P4

Verdict: REVISE

Summary: **[Certain]** Verifikasi replay `Tambah ke PO` di T47 masih mengharapkan `replayed: true` dari permintaan HTTP, padahal flag itu hanya tersedia di service. Graf 92 tugas dan 143 dependensi bebas siklus, memenuhi empat pengecualian N14, dan tidak memiliki dependensi antartrek paralel setelah fork.

Round 20 findings now in this slice:

- P1-R20-F1, P2-R20-F1, P3-R20-F1, P4-R20-F1: fixed — T74 mengantrekan satu General save, lalu menjalankan 19 save berurutan sebelum H2 melepas A. Puncak pemakaian pool adalah enam koneksi.
- P1-R20-F2, P4-R20-F2: fixed — Antrean per mesin mencakup build API dan web. Ketiga worktree FE meminta slot sebelum build API pertama.
- P2-R20-F2, P4-R20-F4: fixed — T52 memperlakukan pesan 422 sebagai regresi UI, mengamati `errorAtom` pada store tersendiri, dan merujuk RED envelope ke T24.
- P4-R20-F3: partly fixed — Mutasi replay kini menambahkan guard prematur di `addToDraft`. Klaim bukti RED/GREEN T14 untuk HTTP 409 pada jalur Kandidat WO masih perlu diperjelas.
- P1-R20-F3: fixed — M78-10 melewati check 4 dan membuat spy mengamati percobaan insert kedua. T12 tetap membuktikan pemulihan P2002 untuk race lintas unit.
- P1-R20-F4, P3-R20-F3: fixed — `rm-forecast.service.ts` tercantum sebagai sumber baca-saja untuk T74 di `Files` dan Ownership.
- PS: partly fixed — Graf, urutan merge, dan checkpoint lulus pemeriksaan statis. Dua klaim verifikasi T47 masih terbuka.

Findings:

- id: P4-R21-F1
  severity: medium
  rule: S11, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:162
  evidence: T47 meminta replay HTTP menunjukkan `replayed: true`, detail PO terkini, dan jumlah activity log tetap. `candidates.controller.ts:49–56` memakai flag tersebut untuk melewati activity log, lalu hanya mengirim `data` dengan status 201. Tes rute yang ada di `buckets.routes.test.ts:266–278` memeriksa detail dan activity log melalui HTTP. Pemanggilan service langsung dapat memeriksa flag, tetapi tidak menjalankan jalur activity log di controller.
  fix: Tetapkan bukti rute berupa HTTP 201, slug yang sama, versi dan baris terbaru, serta jumlah key row, alokasi, dan activity log yang tetap. Jika flag internal juga perlu dibuktikan, beri assertion service tersendiri. Pertahankan kontrak HTTP saat ini.

- id: P4-R21-F2
  severity: low
  rule: L009, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:162
  evidence: T47 merujuk RED/GREEN T14 untuk klaim bahwa `Tambah ke PO` melalui Kandidat WO menghasilkan 409 dan menghindari 422 lama. Verification T14 pada baris 129 menetapkan 409 untuk create dan replace langsung. Kasus Kandidat WO yang disebutnya menguji 403 untuk WO DRAFT dan merge yang berhasil untuk WO legacy terbuka. Tidak ada kasus rute Kandidat WO dengan WO new-flow berstatus APPROVED yang dapat menghasilkan bukti RED/GREEN yang dirujuk T47.
  fix: Tambahkan kasus rute tersebut ke Verification T14. Gunakan WO new-flow berstatus APPROVED dengan supplier, kategori, dan versi yang valid, lalu periksa 409 `RECOMMENDATION_FLOW_UNIT` serta ketiadaan write. T47 dapat menjalankannya ulang sebagai regresi.

Coverage: Plan lengkap, delta yang diberikan, semua slice dan disposisi R20, serta pemeriksaan mendalam T47–T67 dan T91. Saya mencocokkan bukti AC/AB/BR, keluaran basis, ownership fungsi, bukti lintas trek, urutan merge, grup peluncuran L215, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. `flow.md:190–193` menetapkan bahwa item save dengan planning group tetap tidak mengambil unit lock. T25 membuktikan aturan itu, dan T30 serta T74 menggunakannya.

Limitations: Review statis baca-saja. SHA mengikuti input review. Perilaku runtime, hasil mutasi, dan ketersediaan dump produksi belum diverifikasi. Git, tes, gate, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Dispositions (orchestrator, 2026-12-24)

P1 and P3 are APPROVED. P2 has two high findings outside the delta; P4 has one medium.
Rule: every finding is ACCEPTED, the low findings included.
Directions labels: PX1–PX3

Directions:
- PX1 Trashed items in PRODEV and DISCONTINUE units (P2-R21-F1): A14 says a Trash removes the item's WOs from the unit
  content and a restore brings them back. Today only the GENERAL query filters `deleted_at IS NULL`
  (sign-off-content.shared.ts:87-127). be-basis T11 adds the same filter to the PRODEV and DISCONTINUE content reads before
  the Fork SHA (no new business rule: the GENERAL rule applied to all three scopes). T25 and T26 prove Trash and restore
  on a Prodev and a Discontinue unit (content, empty state, confirm empty).
- PX2 Discontinue monthly save keeps trashed WOs (P2-R21-F2): the monthly batch (material.service.ts:62-101) must skip the
  WOs of a trashed item, and `planSave` / `applySave` (:234-277) must never delete or change them, so a restore can bring
  them back (A14). The check reads `deleted_at` under the item lock before the change set is built. T24 owns it, with
  tests: Trash → Discontinue save → restore keeps the WO; and the race where the Trash commits between the material read
  and the item lock.
- PX3 Legacy replay through HTTP (P4-R21-F1, and the low findings): T47 proves the replay through the route: 201, same slug,
  current version and lines, unchanged key rows, allocations, and activity log count; the `replayed` flag is a separate
  service assertion. T14 adds the Kandidat WO route case with an APPROVED new-flow WO → 409 RECOMMENDATION_FLOW_UNIT and no
  write; T47 reruns it as a regression. T74 lists `config/prisma.ts` as read. Apply each low finding as written.
- PS Rerun the sweep with every check of round 3.
