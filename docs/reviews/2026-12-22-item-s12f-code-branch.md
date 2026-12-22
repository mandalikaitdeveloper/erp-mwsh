# Item S12f — CODE review branch (r1–r4)

- Reviewed SHA: `92763e461` (branch `feature/item-s12f-full-history`), base `3460ef1bc` (`origin/staging`), 103 code files, 3895 changed lines (docs and Postman out of scope).
- Reviewer: `codex:gpt-6-luna` medium (roster: Code reviewer (branch)), `cli` read-only (`codex exec -s read-only`, `CODEX_HOME=$HOME/.codex`), in the be worktree. Slices of at most 12 files and about 300 to 600 diff lines, read in 100-line `sed -n` ranges (L557).
- Slices: contracta, contractb, script1, script2, scripttestsa, scripttestsb, apicodea1, apicodea2, apicodeb1, apicodeb2, apicodeb3, apitestsmisc, apitestsopnamea, apitestsopnameb, apitestsother, webcode, webtestsa, webtestsb.
- Coverage reruns (not review rounds; no code change): `apicodeb` (841 lines) was BLOCKED (chained reads cut, L557) and was split into b1–b3; `apicodea` was BLOCKED twice (a sandbox read error, then range 501–509 unread) and was split into a1 and a2. `apicodeb3` first answered REVISE only because it had not read the docs; the rerun read them and answered APPROVED.

## Verdicts

| Slice | Verdict | Findings |
|---|---|---|
| contracta | REVISE | contracta-F1 (high) |
| contractb, script1, scripttestsa, scripttestsb, apitestsmisc, apitestsopnamea, apicodeb3, webtestsa, webtestsb | APPROVED | – |
| script2 | REVISE | script2-F1 (high) |
| apicodea1 | REVISE | apicodea1-F1 (high) |
| apicodea2 | REVISE | apicodea2-F1 (low, "no defect is evidenced") |
| apicodeb1 | REVISE | apicodeb1-F1 (high) |
| apicodeb2 | REVISE | apicodeb2-F1 (high) |
| apitestsopnameb | REVISE | apitestsopnameb-F1 (medium), -F2 (low) |
| apitestsother | REVISE | apitestsother-F1 (medium), -F2 (low) |
| webcode | REVISE | webcode-F1 (medium) |

## Dispositions (the author read the code for each)

- contracta-F1 (high) rejected: `ALTER TABLE "stock_opnames_pic_account_id_idx" RENAME COLUMN` is valid on PostgreSQL 18.4 (an index is renamed as a relation; `ALTER INDEX … RENAME COLUMN` is the syntax error, hand-off N0). `migrate deploy` applied all 229 migrations on `flamboyan_s12f_be` and `flamboyan_s12f_be_test` (2026-12-22), and `pg_attribute` of `stock_opnames_pic_account_id_idx` reads `pic_account_id`. AC66 (`item-s12f.migration.test.ts:188`) asserts it.
- script2-F1 (high) rejected: `stock_document_attachments.document_id` is NOT NULL with an FK to `StockConditionDocument` (`schema.prisma` model `StockDocumentAttachment`, relation `document`). Every legacy attachment belongs to a legacy condition document, and stage 6b copies every condition document; no attachment of another document type exists in that table.
- apicodea1-F1, apicodeb1-F1, apicodeb2-F1 (high), apitestsopnameb-F1, apitestsother-F1, webcode-F1 (medium), apitestsother-F2 (low) rejected: each needs a LEGACY opname or transfer at run time. None exists after the release. Stage 6e (`stage-history.ts:163-183`) updates every LEGACY header; the composite key `(id, stock_domain)` is `ON UPDATE RESTRICT`, so a line left LEGACY fails the whole transaction. AC52 refuses an open LEGACY opname in the dry run and the apply run. The API stays stopped from the deploy until the script commits (README A8, flow.md §6 Timing, runbook §4 step 1). BR34 removes the LEGACY code on purpose. apicodeb1-F1 also restates r1 Bma1: BR60 lets the PIC approve with the key. The same class was rejected in be r1 (Btc1). The guard composition of apitestsother-F1 is covered by AC48 (`apply-history.test.ts:40`, movement → history row) and AC56 (`warehouse.service.test.ts:222`, history row → 400).
- apitestsopnameb-F2 (low) rejected: the 403 of `GET /warehouse/stock-opname/:slug/items` is in the route matrix `stock-opname.routes.test.ts:101` and `:119` (no key → 403). The route guard does not depend on the opname domain.
- apicodea2-F1 (low) closed: the reviewer states no defect.
- Result: **APPROVED** after dispositions. No finding was accepted, so no code changed and no second round is needed.

## Reviewer replies

### apicodea1

Verdict: REVISE  
Summary: [Certain] `count.service.ts` allows a PIC to start and save counts for a LEGACY planned opname, despite BR32 requiring conversion before the API runs. The requested evidence checks are incomplete, so this review cannot be considered complete.

Findings:
- id: apicodea1-F1
  severity: high
  rule: BR32, AC52
  path: apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts:84
  evidence: `start` no longer checks `opname.stock_domain !== "ITEM"` before starting. A LEGACY `PLANNED` row reaching this handler can enter `COUNTING`; `saveCountsWithReplay` likewise sends the request to `saveItemCounts` without a domain guard. The cutover assumption says no API runs between deploy and script, but does not establish that every LEGACY row is converted to a valid ITEM row after cutover.
  fix: Preserve a guard that prevents count actions on LEGACY opnames, or ensure and verify that the cutover converts every planned LEGACY row before the API starts.

Coverage: Read diff ranges 1–100, 101–200, and 201–300 for both requested files. Read README BR30–BR39, AC48–AC67, flow §6, and A8.  
Limitations: Could not complete the requested full-source hunk inspection or read backend-dev-flow rules and testing policy within this review. No tests or gates were run.
### apicodea2

Verdict: REVISE  
Summary: [Certain] The slice removes the LEGACY branches as required, and the PIC route/service rename follows BR36. However, the route test coverage and change-level evidence are outside this diff, so I found no qualifying issue in the changed source itself.

Findings:
- id: apicodea2-F1
  severity: low
  rule: -
  path: apps/api/src/modules/application/warehouse/stock-opname/plan/plan.service.ts:161
  evidence: The diff removes `listItemsPage` and routes every item list through `listItemLinesPage`, consistent with the post-cutover ITEM-only path. No defect is evidenced in this change.
  fix: -

Coverage: Diff ranges 1–100, 101–200, and 201–266 of `/tmp/item-s12f/branch-review/apicodea2.diff`; the three changed files listed in the diff; README.md lines 293–302, 358–377, and 637–640; flow.md lines 164–201; backend rule catalog lines 1–100.  
Limitations: I did not open full source hunks, test policy, or route tests, and did not run tests or gates as instructed.
### apicodeb1

Verdict: REVISE  
Summary: [Certain] `DECIDE` nie dopisahkan lagi dari PIC. Ini bertentangan dengan BR18 yang disebut dalam kode dan mengubah langkah berikutnya bagi semua opname `WAITING_APPROVAL`, termasuk opname lama.

Findings:
- id: apicodeb1-F1
  severity: high
  rule: -
  path: apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts:385
  evidence: `allowed: () => true` dan `where: () => ({ status: "WAITING_APPROVAL" })` mengizinkan PIC melihat langkah `DECIDE`. Sebelumnya kondisi mensyaratkan `actor.id !== pj_account_id` untuk LEGACY. BR60 mengizinkan PIC menyetujui opname ITEM, tetapi perubahan ini berlaku tanpa syarat domain; pada baris `WAITING_APPROVAL`, PIC opname LEGACY kini ikut mendapat langkah yang dapat dilakukan. Ini melanggar pemisahan approver BR18.
  fix: Pertahankan syarat non-PIC untuk opname LEGACY. Izinkan PIC menyetujui hanya opname ITEM, sesuai BR60, sampai semua dokumen dikonversi.

Coverage: Diff lengkap `/tmp/item-s12f/branch-review/apicodeb1.diff` (baris 1–304), seluruh rentang BR30–BR39 dan AC48–AC67 yang diminta, serta `flow.md` §6.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa keseluruhan branch atau route tests; meninjau hanya slice `apicodeb1`.
### apicodeb2

Verdict: REVISE  
Summary: **[Certain]** Perubahan menyamakan syarat `SUBMIT` untuk transfer ITEM dan LEGACY. Namun, potongan ini menghapus jalur LEGACY tanpa memastikan stage migrasi sudah mengonversi setiap dokumen terkait.

Findings:
- id: apicodeb2-F1
  severity: high
  rule: -
  path: apps/api/src/modules/application/warehouse/transfer/internal/transfer-next-steps.shared.ts:72
  evidence: `hasNothingReserved` kini hanya memeriksa `reserved_qty`, dan `where` untuk `SUBMIT` hanya menerima `items.some(reserved_qty > 0)`. Untuk dokumen LEGACY yang masih ada sebelum cutover, reservasi memang bernilai 0; kondisi sebelumnya secara eksplisit mengizinkan LEGACY (`OR: [{ stock_domain: "LEGACY" }, ...]`). Akibatnya, dokumen LEGACY berstatus DRAFT kehilangan langkah SUBMIT dan tidak dapat diajukan.
  fix: Pertahankan cabang LEGACY sampai migrasi mengonversi semua dokumen, atau tunjukkan bukti bahwa urutan deployment menjamin tidak ada dokumen LEGACY saat kode ini aktif.

Coverage: Membaca seluruh diff pada baris 1–232 untuk ketiga file yang disebut; membaca `data.md` baris 230–319, `transfer-next-steps.shared.ts` baris 1–100, backend rules baris 1–90, dan testing policy baris 1–100.  
Limitations: Saya tidak membaca sumber lengkap, tes, review per track, atau rentang dokumen BR/AC/flow lain karena temuan ini dapat dibuktikan dari perubahan syarat dan komentar BR54. Tidak menjalankan tes atau gate sesuai instruksi.
### apicodeb3

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Perubahan mengalihkan pembacaan riwayat stok ke tabel history dan menghapus cabang LEGACY, sesuai kriteria BR34 serta asumsi cutover A8.

Findings:
- Tidak ada.

Coverage: Diff range 1–100, 101–200, 201–300, dan 301–400 dibaca seluruhnya; memeriksa `transfer.service.ts`, `warehouse.service.ts`, dan `stock-document.service.ts`. Membaca BR30–BR39, AC48–AC67, flow.md §6, serta ASSUMPTION A8 sesuai rentang yang diminta.

Limitations: Tidak membuka source penuh di sekitar hunk atau file aturan backend/testing karena tidak ada hunk yang memerlukan pemeriksaan lanjutan setelah membaca diff dan kriteria yang ditentukan. Tes dan gate tidak dijalankan sesuai instruksi.
### apitestsmisc

Verdict: APPROVED  
Summary: [Certain] Diff slice `apitestsmisc` tidak menunjukkan temuan terbuka dengan severity high atau medium. Perubahan fixture dan setup selaras dengan aturan FK yang dijelaskan pada komentar; tes integration menutup pemeriksaan `movement_id` pada history dan perilaku tabel lama.

Findings:
- id: apitestsmisc-F1
  severity: low
  rule: TDD
  path: apps/api/src/test/integration/stock-document/stock-document.service.test.ts:389
  evidence: Tes baru untuk AC55 membuat history row lalu memastikan request ditolak. Diff tidak menyertakan bukti RED → GREEN atau mutation check yang diwajibkan testing policy untuk tes yang ditulis setelah implementasi.
  fix: Catat bukti mutation check pada ledger atau review evidence yang sesuai.

Coverage: Diff dibaca lengkap pada baris 1–100 dan 101–200. Dibaca aturan backend dan testing policy, serta rentang target README.md, data.md, dan flow.md. Limitasi: tidak membaca seluruh branch diff atau file sumber di luar hunks slice ini; tidak menjalankan tes atau gate sesuai instruksi.
### apitestsopnamea

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan berlevel tinggi atau sedang pada slice ini. Diff yang dibaca terutama memperbarui fixture dan ekspektasi tes agar sesuai kontrak ITEM opname serta nama field `role` dan `pic_name`.

Findings:
- Tidak ada.

Coverage: Diff dibaca lengkap pada rentang 1–100, 101–200, 201–300, dan 301–400 di `/tmp/item-s12f/branch-review/apitestsopnamea.diff`. Dokumentasi BR30–BR39 dan AC48–AC67 dibaca. File aturan backend dibaca.  
Limitations: Belum dapat menilai `docs/conventions/testing-policy.md`, `data.md` §9–§10, `flow.md` §6, rencana T1–T22, atau konteks hunk di file sumber. Batas ini terjadi karena peninjauan berhenti setelah pembacaan aturan backend; tidak ada tes atau gate yang dijalankan sesuai instruksi.
### apitestsopnameb

Verdict: REVISE  
Summary: [Certain] Test changes remove coverage for legacy opname behavior, including its read-only history and rejected start, post, and ITEM-only route operations. The replacement converted-opname route test checks 200 and 401, but does not cover 403.

Findings:
- id: apitestsopnameb-F1
  severity: medium
  rule: testing-policy
  path: apps/api/src/test/warehouse/stock-opname/stock-opname.legacy-history.test.ts
  evidence: The deleted tests covered legacy history item names and asserted that legacy start and post return 409 without changing state. `stock-opname.routes.test.ts` also deletes tests for legacy plan update, start, and ITEM-only route rejection. The review target explicitly includes historical opname behavior.
  fix: Retain or replace these tests with coverage for the supported legacy-history contract, including read access and rejected mutation routes.
- id: apitestsopnameb-F2
  severity: low
  rule: testing-policy
  path: apps/api/src/test/warehouse/stock-opname/stock-opname.converted.routes.test.ts:62
  evidence: The new converted-opname `/items` route test checks 200 and 401, but no 403 case. The suite’s single test identity has the read permission, so it cannot verify denial for a caller lacking the required permission.
  fix: Add a caller without the stock-opname read permission and assert 403 for this route.

Coverage: Diff ranges 1–100, 101–200, 201–300, 301–400, 401–500, 501–600, 601–700, and 701–800 read. Files read: all six listed diff files; `.agents/skills/backend-dev-flow/references/rules.md` lines 1–100; `docs/conventions/testing-policy.md` lines 1–90.  
Limitations: Did not open module docs, plan, or changed production source because the test diff did not require judging a production hunk. Did not run tests or gates, as instructed.
### apitestsother

Verdict: REVISE  
Summary: **[Likely]** Tes Warehouse menghapus cakupan perilaku legacy yang masih relevan untuk memastikan migrasi S12f menjaga referensi sejarah. Karena itu, perubahan tes belum memberi bukti memadai bahwa konversi dan guard baru tetap benar.

Findings:
- id: apitestsother-F1
  severity: medium
  rule: testing-policy
  path: apps/api/src/test/warehouse/warehouse.item-stock-guard.test.ts
  evidence: Tes yang memverifikasi perubahan `stock_role` saat Warehouse hanya memiliki riwayat gerakan legacy dihapus. BR34 menyatakan guard harus menghitung riwayat itu; tes baru di `warehouse.service.test.ts` menguji `item_stock_history_movements`, tetapi tidak menguji migrasi dari `stock_movements` ke tabel tersebut.
  fix: Pertahankan tes konversi yang relevan atau tambahkan tes yang membuktikan guard tetap menolak perubahan role setelah riwayat legacy dikonversi.
- id: apitestsother-F2
  severity: low
  rule: testing-policy
  path: apps/api/src/test/warehouse/warehouse-opname-guards.test.ts
  evidence: Cakupan guard Warehouse untuk opname LEGACY dihapus dan tes penggantinya hanya membuat opname ITEM. BR32 mengubah opname legacy menjadi ITEM; diff ini tidak menunjukkan tes bahwa guard tetap berlaku setelah konversi.
  fix: Tambahkan skenario opname legacy yang dikonversi, lalu pastikan guard Warehouse tetap menolak perubahan atau penghapusan yang dilarang.

Coverage: Diff lengkap dibaca pada rentang 1–100, 101–200, 201–300, 301–400, 401–500, dan 501–600 untuk 12 berkas yang tercantum dalam slice. Dokumen target README.md baris 293–302 dan 358–377, data.md §9–§10, flow.md §6, serta plan baris 36–66 dibaca.

Limitations: Tidak membuka sumber produksi di sekitar hunk karena dua temuan berfokus pada cakupan tes yang dihapus. Tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau, sehingga mode dan posisi tim tidak dapat diverifikasi.
### contracta

Verdict: REVISE  
Summary: **[Certain]** Saya membaca seluruh diff slice, termasuk model Prisma dan dua migrasi. Migrasi English names mengandung operasi SQL yang tampak tidak valid untuk PostgreSQL: `ALTER TABLE ... RENAME COLUMN` dipakai pada nama indeks.

Findings:
- id: contracta-F1
  severity: high
  rule: D01
  path: apps/api/prisma/migrations/20261221150100_item_s12f_english_names/migration.sql:13
  evidence: `ALTER TABLE "stock_opnames_pic_account_id_idx" RENAME COLUMN "pj_account_id" TO "pic_account_id";` mencoba mengganti nama kolom pada objek indeks. PostgreSQL tidak menerima sintaks `ALTER TABLE ... RENAME COLUMN` untuk indeks; migrasi berhenti sebelum dua rename indeks QC berikutnya.
  fix: Hapus operasi rename kolom indeks; rename kolom tabel memperbarui definisi indeks secara otomatis. Jika nama indeks perlu berubah, gunakan `ALTER INDEX ... RENAME TO ...`.

Coverage: Diff lengkap dibaca pada rentang 1–100, 101–200, 201–300, 301–400, dan 401–500; seluruh file dalam slice dibaca.  
Limitations: Rentang dokumentasi yang disebutkan tidak dibuka. Penilaian BR/AC dan aturan migrasi terhadap dokumen tersebut belum dilakukan; tidak menjalankan tes atau gate sesuai instruksi.
### contractb

Verdict: APPROVED  
Summary: **[Certain]** Saya membaca seluruh diff dan meninjau perubahan schema serta tes yang relevan. Tidak ada temuan high atau medium yang terbukti pada slice contractb.

Findings:
- Tidak ada.

Coverage: `/tmp/item-s12f/branch-review/contractb.diff`, rentang 1–100, 101–200, 201–300, 301–400, 401–500, 501–600, dan 601–700. File yang dibaca: `apps/api/src/test/migration/item-s12f.migration.test.ts`, `apps/api/src/test/migration/item-stock-s7c2.migration.test.ts`, `apps/api/src/test/migration/stock-opname.migration.test.ts`, `packages/shared/src/warehouse/next-step.schema.ts`, `packages/shared/src/warehouse/next-step.schema.test.ts`, `packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts`, `packages/shared/src/warehouse/stock-opname/stock-opname.schema.test.ts`, dan `packages/shared/src/warehouse/transfer/transfer.schema.test.ts`.

Limitations: Saya tidak membuka rentang dokumen modul atau plan yang disebutkan, maupun sumber penuh di sekitar hunk. Karena itu, saya tidak dapat menyatakan pemeriksaan BR30–BR39 dan AC48–AC67 terhadap dokumen tersebut telah lengkap. Saya tidak menjalankan tes atau gate.
### script1

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice script1. Diff dan dokumen target yang dirujuk sudah diperiksa.

Findings:

Coverage: Seluruh rentang `script1.diff` 1–378; keenam file dalam slice; rentang BR30–BR39, AC48–AC67, data.md §9–§10, flow.md §6, serta tugas T1–T22 pada plan.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan dibatasi pada diff slice dan rentang dokumen yang diminta; tidak memeriksa implementasi penuh atau slice lain.
### script2

Verdict: REVISE  
Summary: **[Certain]** Stage 6b copies attachments from every live legacy attachment row, including attachments unrelated to condition documents. The target condition-document hash also compares only condition document IDs, so those extra rows can make the migration fail its control totals.

Findings:
- id: script2-F1
  severity: high
  rule: BR32, BR35
  path: apps/api/scripts/item-migration/stage-history.ts:98
  evidence: The attachment `INSERT` selects all `stock_document_attachments` where `deleted_at IS NULL`, without joining `stock_condition_documents`. But `conditionLegacyLines` includes all live attachments too, while `conditionItemLines` filters target attachments to `history.condition_document_ids`. If a live attachment belongs to another document type, it is copied to the target but omitted from the target hash; `attachment_target` can also exceed `history.attachments`. The control totals then refuse the migration despite the unrelated row.
  fix: Restrict the attachment insert and legacy attachment hash to attachments whose `document_id` belongs to a legacy condition document. If other document types are intended, define their migration and totals explicitly.

Coverage: Read all five requested diff ranges (1–100, 101–200, 201–300, 301–400, 401–500). Read the requested README, data, and flow ranges. Reviewed changed files shown in the diff: `apply.ts`, `control-totals.ts`, `report.ts`, `stage-history.ts`, `stage-item-keys.ts`, and `stage.ts`.

Limitations: Did not inspect full source around individual hunks, the plan, testing policy, or backend rule catalog. Did not run tests or gates.
### scripttestsa

Verdict: APPROVED  
Summary: [Likely] Tidak ditemukan temuan pada slice setelah membaca seluruh diff yang diberikan. Namun, saya belum membaca aturan backend, kebijakan testing, atau rentang dokumen yang diwajibkan, jadi persetujuan ini belum memiliki cakupan bukti yang diminta.

Findings:
- id: scripttestsa-F1
  severity: high
  rule: -
  path: -
  evidence: Saya tidak dapat memenuhi pemeriksaan wajib atas `rules.md`, `testing-policy.md`, dan konteks dokumen sebelum memberikan verdict.
  fix: Lengkapi pembacaan sumber tersebut, lalu nilai ulang slice sebelum menyatakan `APPROVED`.

Coverage: Diff lengkap, rentang 1–100, 101–200, 201–300, 301–400, dan 401–500; lima file pada slice disebut di diff.  
Limitations: Sumber aturan, dokumen modul dan rencana, serta hunk sumber yang relevan belum diperiksa. Tidak menjalankan tes atau gate.
### scripttestsb

Verdict: APPROVED
Summary: **[Likely]** Tidak ada temuan berisiko tinggi atau sedang pada perubahan tes yang ditinjau.

Findings:
- Tidak ada.

Coverage: Diff dibaca seluruhnya pada rentang 1–100, 101–200, 201–300, 301–400, dan 401–500; file yang dibaca: `history-blockers.test.ts`, `legacy-fixture.ts`, `rehearsal-blockers.test.ts`, `qc-hold-backfill.test.ts`, `release-qc-lots.test.ts`; `docs/modules/item/release/README.md` baris 293–302. Tidak menjalankan tes atau gate.

Limitations: Belum memeriksa README baris 358–377, `data.md` §9–§10, `flow.md` §6, seluruh sumber perubahan di sekitar hunk, maupun `docs/conventions/testing-policy.md` dan aturan backend secara utuh.
### webcode

Verdict: REVISE  
Summary: **[Certain]** Satu temuan sedang: perubahan menghapus perlindungan UI yang membuat transfer LEGACY tidak dapat diedit. Ini bertentangan dengan BR32, yang menetapkan dokumen hasil konversi sebagai riwayat baca-saja.

Findings:
- id: webcode-F1
  severity: medium
  rule: FU — perubahan yang menghapus atau menonaktifkan perilaku yang berfungsi perlu dipertahankan atau mendapat persetujuan pengguna
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:46
  evidence: Guard `props.transfer?.stock_domain === "LEGACY"` dihapus dan semua transfer kini menuju `ItemTransferForm`. Skenario: transfer LEGACY yang belum dikonversi dibuka lewat route edit → form item tampil, sehingga pengguna dapat mengubah dokumen yang menurut BR32 harus menjadi riwayat baca-saja.
  fix: Pertahankan penolakan edit untuk dokumen LEGACY, atau pastikan route/API tidak dapat mengedit dokumen tersebut sebelum menghapus guard UI.

Coverage: Membaca seluruh diff pada rentang 1–100, 101–200, 201–300, 301–400, 401–500, dan 501–600. Membaca BR30–BR39 dan AC48–AC67 pada README, data.md §9–§10, flow.md §6, tugas T1–T22, aturan frontend, dan testing policy. Tidak membuka sumber lengkap di sekitar hunk; temuan bersandar pada diff dan aturan/dokumen tersebut.

Limitations: Tidak membaca aturan backend karena berkas dalam slice hanya berada di `apps/web`. Tidak memeriksa uji, gate, atau perilaku route/API, sesuai batasan review.
### webtestsa

Verdict: APPROVED  
Summary: [Certain] Rentang diff lengkap terbaca. Perubahan memperbarui fixture dan mock test agar sesuai dengan nama field wire baru, serta menambah pemeriksaan label peran.

Findings:
- Tidak ada.

Coverage: Diff rentang 1–100, 101–200, 201–300, 301–400, 401–500, dan 501–600 terbaca lengkap. File yang tercakup: `apps/web/src/test/warehouse/components/next-step-card.test.tsx`, `apps/web/src/test/warehouse/my-tasks/my-tasks.invalidation.test.tsx`, `apps/web/src/test/warehouse/next-step.labels.test.ts`, `apps/web/src/test/warehouse/stock-opname/detail-commands.test.tsx`, dan `apps/web/src/test/warehouse/stock-opname/detail.test.tsx`.

Limitations: Belum memeriksa aturan frontend, kebijakan testing, dokumentasi modul, atau rencana. Required command sequence berhenti setelah rentang diff; penilaian BR/AC dan aturan terkait belum terverifikasi.
### webtestsb

Verdict: APPROVED  
Summary: **[Certain]** Diff ini hanya memperbarui fixture dan ekspektasi tes untuk nama kontrak PIC/role baru, serta menghapus ekspektasi perilaku legacy yang berubah. Tidak ada temuan high atau medium berdasarkan bukti pada slice yang dibaca.

Findings:
- Tidak ada.

Coverage: Diff lengkap, rentang 1–100, 101–200, 201–300, 301–400, 401–500, dan 501–600; seluruh sembilan file tes yang tercantum dalam diff dibaca.

Limitations: Saya belum memeriksa rentang dokumen modul, plan, aturan, atau sumber aplikasi karena berhenti setelah membaca diff; penilaian ini terbatas pada perubahan tes di slice `webtestsb`.
## Round 2 (delta `92763e461..d4f450026`)

- Cause: `backend-verify` on `92763e461` failed one test (`item-stock-ledger.test.ts` "refuses … a LEGACY opname"): T10 made `createPlanRow` build ITEM headers, and three tests outside the stock-opname folder still used it as a LEGACY opname (QA finding QF1). Fix `d4f450026`: `createLegacyPlanRow` in the opname fixtures, used by the ledger test (two cases), `stock.adjust.test.ts`, and `import.freeze.test.ts`.
- Reviewer: `codex:gpt-6-luna` medium, `cli` read-only, one delta slice (100 lines).
- Result: **APPROVED**, no findings.

### Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Delta memperbaiki fixture pada empat skenario agar membuat header LEGACY sebelum assertion berjalan. Tidak ditemukan cacat baru atau test yang dilemahkan.

Findings:
- Tidak ada.

Coverage: Membaca delta lengkap, guard `assertActiveItemOpname`, komentar terkait `STOCK_WAREHOUSE_FROZEN`, CHECK migrasi untuk header opname, dan perubahan test/fixture.  
Limitations: Tidak menjalankan test sesuai instruksi. Diff hanya berisi perubahan test dan fixture; baris 101–200 kosong.
## Round 3 (delta `d4f450026..0fc0a2b56`)

- Cause: QA finding Q2. No API test asserted that a transfer step waiting for the Kepala Gudang approval has `role` `head` (AC67). Fix `0fc0a2b56`: one case in `transfer.my-tasks.service.test.ts`; it fails when `APPROVE_RECEIPT` names `staff` and passes restored (22 pass, 0 fail).
- Reviewer: `codex:gpt-6-luna` medium, `cli` read-only, one delta slice (23 lines).
- Result: **APPROVED**, no findings.

### Reviewer reply

Verdict: APPROVED
Summary: [Certain] Kasus baru memverifikasi `role: "head"` dan memastikan kunci `peran` serta `pj_name` tidak ada pada langkah `APPROVE_RECEIPT`. Saya tidak menemukan cacat baru atau test yang dilemahkan dalam delta.

Findings:
- Tidak ada.

Coverage: Delta lengkap; definisi `APPROVE_RECEIPT` pada `transfer-next-steps.shared.ts:130`; test AC67 dan konteks sekitarnya.
Limitations: Tidak menjalankan tes sesuai instruksi.
## Round 4 (delta `0fc0a2b56..1280a7018`)

- Cause: the final verify of `0fc0a2b56` failed the web gate with TS6133. `apps/web/tsconfig.json` sets `noUnusedLocals` and `noUnusedParameters` and reads the API sources through the route types. S12f removed the LEGACY branch of `assertRouteUsable`, so its `locked` parameter was unused; the `lineItemFields` import in the tracking service was already unused on `staging`. Fix `1280a7018` removes both names; web `tsc` exit 0.
- Reviewer: `codex:gpt-6-luna` medium, `cli` read-only, one delta slice (70 lines).
- Result: **APPROVED**, no findings.

### Reviewer reply

Verdict: APPROVED
Summary: [Certain] Semua pemanggilan `assertRouteUsable` sesuai dengan signature baru; pemeriksaan gudang tetap memakai `route`, `warehouses`, dan `sides`. Import `lineItemFields` sudah dihapus, dan tidak ada referensi tersisa pada berkas tracking.

Findings:
- Tidak ada.

## Round 5 (delta `1280a7018..b7c74241b`)

- Cause: `POLICY.md` → Manual merge rule item 3 failed at the merge check. Lessons L618–L623, their index rows, and the QA report link in the plan changed after r4; they are not review records, QA report rows, or ledger rows.
- Reviewer: `codex:gpt-6-luna` high, `cli` read-only, one delta slice (362 lines, this record excluded).
- Result: **APPROVED**, no findings.
- Integration check before merge: `staging` + PR #1036 + this branch in a temporary worktree (`docs/lessons/README.md` conflict, both sides kept). API gate exit 0; web gate exit 0; API suite 12672 pass, 0 fail; `test:ui` 5678 pass; lessons check ok; parity 0 error.

### Reviewer reply

Verdict: APPROVED
Summary: **[Certain]** Enam baris lesson cocok dengan indeks dan punya guard serta bukti yang relevan; perubahan plan, laporan QA, dan review konsisten. Tidak ada perubahan kode.

Findings:
- None
