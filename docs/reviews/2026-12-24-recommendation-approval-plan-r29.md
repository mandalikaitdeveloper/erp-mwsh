# PLAN review r29 — Recommendation approval

- Reviewed commit: 9d8c563031 (delta 140641700c..9d8c563031)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_62e1ac3791bf)
- Verdict: P1 REVISE m3 l2; P2 REVISE m1 l2; P3 REVISE m2 l1; P4 APPROVED l4
- Round: 29; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at 9d8c563031; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Urutan D9 → A → B, kontrak blocker, dan tipe pencarian Prodev sudah selaras. Migration B masih menerima dua bentuk data yang melanggar kontrak dan belum menjamin rollback atomik saat deployment gagal.

Round 28 findings now in this slice:

- P1-R28-F1, P3-R28-F1: fixed — T73, T74, T81, T82, dan runbook memakai satu migrasi `20261224120000_po_allocation_cancel_unit` sebelum A dan B.
- P1-R28-F4: partly fixed — T49 menambahkan kasus regresi `23514`. SQL pada SHA review masih menerima pasangan yang seharusnya ditolak.
- P1-R28-F5, P2-R28-F1, P4-R28-F1: fixed — T27 memeriksa kedua owner, sebab per item, dan detail PO. T53 dan T59 memakai DTO yang sama untuk bukti render.
- P3-R28-F3: fixed — N16 menetapkan blok milik tiap cabang, T73 memiliki hasil merge, dan T95 memeriksa kedua set field dalam satu respons serta menjalankan regresi amend.
- P4-R28-F2: fixed — T18 memiliki deklarasi `ProdevDetailSearch` dan memeriksa `priority` pada hasil parser serta pemanggilan `patch`.
- PU1: fixed — T78 membuktikan replay pada check 4 untuk unit bersama. T12 mempertahankan pembacaan ulang setelah rollback `P2002` untuk unit terpisah.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong ketika planning group tetap. Ini mendukung jadwal T30 dan T74.
- PU3: fixed — T77 memeriksa kedua kotak tanda tangan A kosong dan entri approver WO B tetap tampil.
- PS: partly fixed — Graf lolos. Instruksi checkout be-basis dan cakupan review T95 masih perlu diselaraskan.

Findings:

- id: P1-R29-F1
  severity: medium
  rule: D13
  path: apps/api/prisma/migrations/20261230000100_recommendation_approval/migration.sql:55
  evidence: Dengan `end_reason = NULL` dan `end_note = 'abc'`, CHECK bernilai `UNKNOWN` dan PostgreSQL menerima baris itu. `data.md:158–162` mewajibkan `end_note = NULL`.
  fix: Gunakan `IS NOT DISTINCT FROM 'REJECTED'` pada cabang pertama. Pertahankan kasus `23514` di T49 dan ikat fork ke kontrak yang telah diperbaiki.

- id: P1-R29-F2
  severity: medium
  rule: D13, A29
  path: apps/api/prisma/migrations/20261230000100_recommendation_approval/migration.sql:89
  evidence: CHECK `rm_work_order_changes_unit_shape_check` menerima `unit_scope = NULL`, `unit_planning_group = 'FFO'`, dan `unit_prodev_projection_id = NULL`. Hasilnya `UNKNOWN`, padahal `data.md:181–183` hanya mengizinkan ketiga kolom null atau identitas unit lengkap.
  fix: Wajibkan `unit_scope IS NOT NULL` pada cabang identitas unit. Tambahkan kasus `23514` untuk `unit_scope` null dengan salah satu kolom identitas terisi.

- id: P1-R29-F3
  severity: medium
  rule: D11
  path: apps/api/prisma/migrations/20261230000100_recommendation_approval/migration.sql:2
  evidence: Migration B menjanjikan satu transaksi, tetapi file tidak memuat `BEGIN` dan `COMMIT`. Engine yang dipin menjalankan pernyataan SQL yang berhasil dipisahkan satu per satu. Jika langkah akhir gagal, DDL dan pengisian data sebelumnya dapat sudah tersimpan. [Kode engine Prisma yang dipin](https://raw.githubusercontent.com/prisma/prisma-engines/e922089b7d7502aff4249d5da3420f6fa55fc6ad/schema-engine/connectors/sql-schema-connector/src/flavour/postgres/connector/native/mod.rs)
  fix: Bungkus B dalam transaksi eksplisit dan pertahankan A sebagai migrasi tersendiri. Buktikan pada rehearsal bahwa kegagalan di akhir B mengembalikan perubahan B.

- id: P1-R29-F4
  severity: low
  rule: O7, SD2
  path: docs/plans/2026-12-24-recommendation-approval.md:148
  evidence: Deviasi pada baris 546 memindahkan be-basis ke worktree kontrak dan mewajibkan merge sebelum fe-basis. T17 masih menyatakan commit be-basis sudah ada di branch fitur. T23 hanya memerintahkan merge fe-basis sebelum mencatat Fork SHA.
  fix: Gunakan satu prosedur di T17 dan T23. Catat SHA be-basis yang lolos CODE review, gabungkan SHA itu dahulu, lalu verifikasi kedua head basis menjadi leluhur Fork SHA.

- id: P1-R29-F5
  severity: low
  rule: O7, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:210
  evidence: T95 menambahkan bukti gabungan D9 dan Recommendation beserta mutasinya. Cakupan eksplisit T85 masih menyebut T74–T80 saja.
  fix: Tambahkan T95 dan bukti mutasinya ke cakupan eksplisit T85.

Coverage: Delta `9d8c563031` untuk P1, disposisi r28, kontrak SQL dan DTO, basis, fork, ownership, merge, integrasi, rehearsal, records, dan QA. Pemeriksaan statis menemukan 87 tugas aktif dan 135 dependensi, tanpa siklus atau edge antartrek paralel. Plan mencatat lima trek setelah pemindahan be-cancel ke D9.

Limitations: Review baca-saja. Tes, gate, migrasi, dan rehearsal tidak dijalankan. SHA mengikuti delta yang diberikan. Saya sempat menjalankan skrip `team:whoami`, yang memanggil Git secara internal dan berhenti karena `origin/staging` tidak tersedia. Tidak ada file yang diubah.
## Slice P2

Verdict: REVISE  
Summary: **[Certain]** T27 sudah mencakup kontrak blocker. T32 menetapkan urutan lock supplier lalu PO, tetapi opsi penolakan dini masih dapat mengubah respons reversal yang berlaku. Graf 87 tugas aktif dengan 135 dependensi bebas siklus dan bebas dependensi antartrek paralel.

Round 28 findings now in this slice:
- P2-R28-F1, P1-R28-F5, P4-R28-F1: fixed — Bagian API di T27 memeriksa dua pemilik legacy, sebab per item, dan rincian `pos` melalui schema `@erp/shared` pada kedua endpoint.
- P2-R28-F2: partly fixed — T32 mencakup reversal legacy dan nonlegacy, tetapi syarat penolakan dini hanya menyebut pemeriksaan sampai versi PO.
- PU1: fixed — T78 membuktikan replay di check 4 untuk unit bersama. T12 membuktikan rollback dan pembacaan ulang setelah `P2002` untuk unit terpisah.
- PU2: fixed — `flow.md:188–195` menetapkan himpunan unit kosong saat grup tetap. T25 mengujinya, dan jadwal T30 serta T74 mempertahankan urutan lock supplier dan item.
- PU3: fixed — T77 memeriksa kedua kotak tanda tangan A kosong setelah A selesai, sementara entri approver WO B tetap tampil.
- PS: partly fixed — Graf, urutan peluncuran, dan gate track konsisten. Instruksi T23 masih perlu diselaraskan dengan perpindahan worktree `be-basis`.

Findings:
- id: P2-R29-F1
  severity: medium
  rule: D14, SE4
  path: docs/plans/2026-12-24-recommendation-approval.md:157
  evidence: Opsi penolakan dini hanya mewajibkan urutan izin kategori, replay, dan versi. `receipt.service.ts:266–308` juga memeriksa jenis item, QC lot, jumlah fisik, dan reversal terdahulu sebelum penolakan legacy. Receipt lama yang sudah pernah dibalik harus tetap mendapat `PURCHASE_RECEIPT_ALREADY_REVERSED`. Opsi T32 dapat mengembalikan `PURCHASE_RECEIPT_LEGACY_REVERSAL_REFUSED` untuk permintaan itu.
  fix: Pertahankan seluruh guard reversal pada urutan saat ini. Batasi perubahan T32 pada pengambilan lock supplier lalu PO.

- id: P2-R29-F2
  severity: low
  rule: T07, SE2
  path: docs/plans/2026-12-24-recommendation-approval.md:152
  evidence: T27 meminta bukti `MULTIPLE_PREFERRED_SUPPLIERS` pada kedua respons. Indeks parsial di `20261129130000_item_purchase_data/migration.sql:30` menolak fixture database biasa yang memiliki dua supplier preferred untuk satu item.
  fix: Tentukan fixture terisolasi yang memasok dua baris pada batas pembacaan supplier. Pertahankan indeks dan validasi payload kedua endpoint.

- id: P2-R29-F3
  severity: low
  rule: N14, O5
  path: docs/plans/2026-12-24-recommendation-approval.md:546
  evidence: Deviasi baru mewajibkan merge branch `be-basis` sebelum merge `fe-basis`. Verification T23 di baris 148 hanya memerintahkan merge `fe-basis`. Jika ARC mengikuti T23 saja, Fork SHA tidak memuat commit hasil `be-basis`.
  fix: Jadikan T23 acuan tunggal untuk kedua merge. Periksa bahwa kedua SHA yang lulus CODE review menjadi leluhur Fork SHA sebelum membuat worktree paralel.

Coverage: Delta r29, seluruh slice dan disposisi r28, T24–T34 beserta bagian modul dan sumber terkait, pemetaan AC/AB/BR yang terdampak, bukti integrasi, ownership fungsi, urutan merge, grup peluncuran, checkpoint keamanan, CODE review, ledger, hand-off, slot tes, migrasi dua fase, rehearsal, dan QA. Plan mencatat lima track setelah fork karena `be-cancel` pindah ke cabang D9.

Limitations: Review statis baca-saja. SHA mengikuti delta yang diberikan. Git, tes, gate, migrasi, dan rehearsal tidak dijalankan. Temuan berstatus DEFERRED dikecualikan sesuai disposisi r28.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Urutan migrasi D9 → A → B dan pembagian tanggung jawab merge sudah jelas. Delta masih memuat dua temuan medium pada kontrak preview dan validasi identitas unit di riwayat WO.

Round 28 findings now in this slice:

- P1-R28-F1: fixed — T73 memeriksa satu folder migrasi D9 sebelum A dan B. T74 memeriksa urutan yang sama di `_prisma_migrations`.
- P3-R28-F1: fixed — N2, T73, T74, T81, T82, dan runbook memakai `20261224120000_po_allocation_cancel_unit` sebagai migrasi tunggal yang memuat repair.
- P3-R28-F3: fixed — N16 membagi blok ketiga fungsi. T73 memiliki hasil merge, dan T95 memeriksa kedua set field dalam satu respons serta menjalankan regresi amend.
- PU1: fixed — T78 membuktikan replay pada check 4 untuk unit yang sama. T12 mempertahankan bukti rollback dan pembacaan ulang setelah `P2002` untuk unit terpisah.
- PU2: fixed — `flow.md:188–193` menetapkan bahwa planning group yang tetap menghasilkan himpunan unit kosong. T25 menguji cabang yang dipakai T30 dan T74.
- PU3: fixed — T77 memeriksa bahwa kedua kotak tanda tangan unit A kosong setelah A selesai, sementara entri approver WO unit B tetap tampil.
- PS: partly fixed — Seluruh 135 dependensi valid dan graf bebas siklus. Instruksi T23 masih perlu diselaraskan dengan lokasi baru `be-basis`.

Findings:

- id: P3-R29-F1  
  severity: medium  
  rule: BR8, BR24, AC5  
  path: `packages/shared/src/forecast/recommendation/recommendation-approval.schema.ts:107`  
  evidence: `api.md:189–191` mewajibkan `rows[]` beserta kode sebab per item untuk `SUPPLIER_MISSING` pada preview. Skema `skipped[]` tidak mendeklarasikan `rows`, sehingga parsing respons membuang rincian tersebut.  
  fix: Tambahkan `rows` pada skema preview dengan `RecommendationItemRowSchema`. Di T35, periksa bahwa respons untuk `SUPPLIER_MISSING` mempertahankan rincian item dan kode sebab setelah parsing.

- id: P3-R29-F2  
  severity: medium  
  rule: BR22, D13  
  path: `apps/api/prisma/migrations/20261230000100_recommendation_approval/migration.sql:89`  
  evidence: CHECK menerima `unit_scope = NULL`, `unit_planning_group = 'FFO'`, dan `unit_prodev_projection_id = NULL`. Cabang `RM_GROUP` menghasilkan `UNKNOWN`, yang diterima PostgreSQL. `data.md:181–183` mensyaratkan ketiga kolom kosong atau identitas unit yang lengkap.  
  fix: Buat cabang setiap scope menghasilkan `FALSE` saat `unit_scope` kosong. Tambahkan kasus regresi migrasi yang mengharapkan SQLSTATE `23514` untuk identitas parsial tersebut.

- id: P3-R29-F3  
  severity: low  
  rule: N6, O5  
  path: `docs/plans/2026-12-24-recommendation-approval.md:546`  
  evidence: Deviasi memindahkan T10–T17 ke worktree kontrak dan meminta dua merge sebelum fork. T17 masih menyatakan commit `be-basis` sudah ada di `<branch>`. T23 hanya memerintahkan merge `fe-basis`. Mengikuti T23 saja dapat menghasilkan Fork SHA tanpa seam `be-basis`.  
  fix: Perbarui hand-off T17 dan urutan merge T23. Sebelum mencatat Fork SHA, periksa bahwa SHA hand-off kedua basis merupakan leluhurnya.

Coverage: Delta `9d8c563031`, seluruh slice dan disposisi r28, T35–T42, serta pemindahan T43–T46 dan T92 ke rencana D9. Saya memeriksa kontrak, cakupan AC/AB/BR terkait, seam basis, kepemilikan fungsi, bukti integrasi, urutan merge, checkpoint keamanan, CODE review, ledger, hand-off, slot tes, dan satu tugas backend besar per peluncuran. Graf memiliki 87 tugas aktif tanpa dependensi antartrek paralel.

Limitations: Review statis baca-saja. Saya tidak menjalankan Git, tes, gate, migrasi, atau rehearsal. SHA merge D9, hasil rehearsal pada klon produksi, dan persetujuan nilai golden fixture belum terverifikasi.
## Slice P4

Verdict: APPROVED
Summary: **[Certain]** Delta PLAN r29 untuk P4 tidak menyisakan temuan high atau medium. Kontrak blocker sudah selaras dari API ke UI. Empat temuan low tersisa pada pembuktian tipe, kepemilikan, dan hand-off.

Round 28 findings now in this slice:
- P4-R28-F1, P1-R28-F5, P2-R28-F1: fixed — T27 memvalidasi `owners[]`, `pos[]`, dan kode item. T53 menguji nilai yang tampil dengan DTO kontrak, dan T59 memeriksa pemetaan kode.
- P4-R28-F2: partly fixed — T18 menambahkan `priority` opsional dari kontrak ke `ProdevDetailSearch`. Daftar izin tulis dan cara membuktikan panggilan `patch` masih perlu diselaraskan.
- P1-R28-F4: fixed — Untuk cakupan PLAN, T49 menambahkan kasus SQLSTATE `23514` sesuai SE1. Perubahan SQL B tetap dijadwalkan untuk ARC.
- PU1: fixed — T78 menguji replay pada check 4 untuk unit bersama. T12 menguji rollback dan pembacaan ulang setelah `P2002` untuk unit terpisah.
- PU2: fixed — `flow.md:188–193` menetapkan himpunan unit kosong saat planning group tetap. T25 menguji perilaku itu dengan unit lock ditahan, sesuai jadwal T30 dan T74.
- PU3: fixed — T48 dan T77 membuktikan kedua kotak tanda tangan grup utama A kosong setelah A selesai, sementara entri approver WO unit B tetap tampil.
- PS: partly fixed — Seluruh 135 dependensi valid dan bebas siklus. Catatan kepemilikan dan hand-off masih menyisakan ketidaksesuaian di bawah.

Findings:
- id: P4-R29-F1
  severity: low
  rule: N14, SE5
  path: docs/plans/2026-12-24-recommendation-approval.md:495
  evidence: T18 dan tabel Shared files memberi fe-basis kepemilikan deklarasi `ProdevDetailSearch`. Kolom `May write` hanya menyebut `DetailSearchSchema` dan `parseProdevDetailSearch`.
  fix: Tambahkan deklarasi `ProdevDetailSearch` ke `May write`. Catat `prodev/$id.tsx` dan `use.projection.ts` sebagai input baca-saja T18.
- id: P4-R29-F2
  severity: low
  rule: SE5, L268
  path: docs/plans/2026-12-24-recommendation-approval.md:143
  evidence: T18 mengklaim typecheck membuktikan `patch({ priority })`. `patch` berada di dalam hook dan tidak diekspor. `use.projection.ts:179–214` belum memiliki panggilan itu, dan T18 hanya mendapat akses baca ke berkas tersebut.
  fix: Uji secara statis bahwa `{ priority }` memenuhi `Partial<ProdevDetailSearch>` dari tes yang dimiliki T18. Buktikan panggilan hook yang sebenarnya di T52.
- id: P4-R29-F3
  severity: low
  rule: O7, Flow §7
  path: docs/plans/2026-12-24-recommendation-approval.md:148
  evidence: Deviasi pada baris 546 mengharuskan ARC menggabungkan head be-basis dari cabang kontrak sebelum fe-basis. T17 masih menyatakan commit be-basis sudah ada di `<branch>`, dan T23 hanya memerintahkan merge fe-basis. Mengikuti baris tugas saja dapat menghasilkan Fork SHA tanpa commit be-basis.
  fix: Jadikan head be-basis yang lulus CODE review sebagai keluaran eksplisit T17. Di T23, cantumkan kedua merge dan periksa bahwa kedua head menjadi leluhur Fork SHA.
- id: P4-R29-F4
  severity: low
  rule: N14
  path: docs/plans/2026-12-24-recommendation-approval.md:85
  evidence: T95 memiliki owner BE dan tercantum dalam Tracks serta Ownership. Ringkasan `Per position` masih membatasi tugas integrasi BE pada T74–T79, dan N17 belum mencatat bukti gabungan detail PO dari T95.
  fix: Tambahkan T95 ke daftar tugas BE dan catat bukti gabungannya di N17.

Coverage: Delta r29 untuk T47–T67 dan T91, keluaran fe-basis, disposisi r28 yang tidak ditunda, serta dependensi langsung pada kontrak dan integrasi. Saya memeriksa cakupan kasus legacy, Kandidat WO, backfill, blocker, Priority, tahap migrasi A/B dan rehearsal, serta graf 87 tugas aktif. Lima trek aktif mengikuti pemisahan D9. Graf tersebut tidak memiliki edge antartrek paralel. Checkpoint keamanan, CODE review, ledger, hand-off, slot tes, dan grup peluncuran tersedia untuk trek dalam cakupan.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, migrasi, dan rehearsal tidak dijalankan. Implementasi akhir CHECK B dan hasil rehearsal belum diverifikasi.
## Dispositions (orchestrator, 2026-12-24)

Delta-only round (user decision 2026-12-24). P4 APPROVED. No high finding.
Contract findings go to the contract executor (ARC), which is already fixing SE1 in the -contract worktree (dispatch
ctx_4e9902c0cb6f, extension msg_7bc7a43cad46): P1-R29-F1 (end_note CHECK, = SE1), P1-R29-F2 and P3-R29-F2 (unit_shape CHECK
accepts a partial identity), P1-R29-F3 (migration B gets explicit BEGIN and COMMIT; A stays separate), P3-R29-F1 (preview
`skipped[].rows` in @erp/shared). This docs launch only records them (T6 and T49 Verification, the ledger).
Directions labels: SF1–SF3

Directions:
- SF1 Reversal guards (P2-R29-F1): T32 keeps every reversal guard in its current order (`receipt.service.ts:250-308`: category
  permission, replay, version, item kind, QC lot, physical quantity, earlier reversal, legacy refusal); T32 changes only the lock
  acquisition to supplier then PO. Remove the early-refusal option.
- SF2 Contract records (P1-R29-F1..F3, P3-R29-F1, P3-R29-F2): T6 and T49 Verification name the 23514 cases for end_note and the
  partial unit identity, and the rollback proof of B; T35 checks that the preview response keeps `rows` and cause codes for
  SUPPLIER_MISSING after the parse; data.md states that B runs in one explicit transaction.
- SF3 Basis merge procedure (P1-R29-F4, P2-R29-F3, P3-R29-F3, P4-R29-F3; low but it covers the orchestrator's be-basis
  deviation): T17 outputs the be-basis head that passed its CODE review; T23 is the single procedure for both basis merges and
  checks that both reviewed heads are ancestors of the Fork SHA. Other lows: apply only P1-R29-F5 and P4-R29-F4 (T95 in T85 and
  the BE list) and P4-R29-F1 (T18 May write); the rest are deferred to execution.
- PS Rerun the sweep.
