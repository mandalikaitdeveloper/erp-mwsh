# CODE review r1 — be track, back-merge QC final decision (#995)

Reviewed SHA: 75762ff4d (be branch; diff 013311696..75762ff4d -- apps/api packages docs/architecture, 187 changed + 11 deleted files, 19 slices of at most 10 files)
Reviewer: codex:gpt-6-luna, effort high (user: high for CODE), `codex exec -s read-only` (cli row). Builder: claude:sonnet-5-5.

## Verdicts per slice

- baa: REVISE
- bab: APPROVED
- bac: APPROVED
- bad: APPROVED
- bae: APPROVED
- baf: APPROVED
- bag: REVISE
- bah: REVISE
- bai: APPROVED
- baj: APPROVED
- bak: APPROVED
- bal: APPROVED
- bam: APPROVED
- ban: APPROVED
- bao: APPROVED
- bap: REVISE
- baq: APPROVED
- bar: APPROVED
- bas: APPROVED

## Findings

### baa
- id: baa-F1
  severity: medium
  rule: D09
  path: apps/api/src/modules/application/me/notification/notification.service.ts:100
  evidence: `total` counts every scoped notification, but line 106 subtracts only broken rows found in current page. If page 1 contains a broken row and page 2 does not, page 2 total still includes that hidden row; page count and remaining-page navigation become wrong.
  fix: Count valid notifications across full scope, or make pagination and total use a query that excludes count notifications whose lot lacks an item.


### bag
- id: bag-F1
  severity: low
  rule: T04
  path: apps/api/src/test/me/notification/notification.routes.test.ts:248
  evidence: Test memasang `mock` pada `prisma.notification.findMany` di baris 252 agar route menerima lot tanpa item, lalu memulihkan method di baris 257. Aturan T04 melarang mock Prisma.
  fix: Ekstrak mapper menjadi fungsi teruji dengan fixture biasa, atau gunakan data relasional valid untuk menguji perilaku route tanpa mengganti Prisma.


### bah
- id: bah-F1
  severity: low
  rule: S13
  path: apps/api/src/test/migration/qc-lot-count.migration.test.ts:158
  evidence: `TRUNCATE "qc_count_box_findings", "qc_count_box_lines"` diharapkan berhasil (`toBeNull()`), meski tes sebelumnya memastikan `UPDATE` dan `DELETE` ditolak oleh guard pembekuan. Tes serupa ada di `qc-lot-quality.migration.test.ts:238`.
  fix: Tegaskan dan uji kebijakan `TRUNCATE` untuk tabel inspeksi immutable. Jika larangan berlaku di level database, tambahkan proteksi yang mencakup `TRUNCATE` dan ubah ekspektasi tes.


### bap
- id: bap-F1
  severity: medium
  rule: T06
  path: apps/api/src/test/qc/issue/issue.item.fixture.ts:176
  evidence: `cleanupIssueLots()` menjalankan `TRUNCATE TABLE "qc_count_box_findings", "qc_count_box_lines", "qc_lot_box_lines"` tanpa filter. Baris 196 juga menghapus `purchaseDocumentSequence` seluruh tahun berjalan. Test lain yang memakai tabel atau sequence tersebut bisa kehilangan fixture atau bertabrakan saat test paralel.
  fix: Hapus hanya baris milik fixture `PIQC-` melalui relasi pemilik. Jika tabel box tidak dapat dibersihkan terlingkup, gunakan isolasi database per worker atau fixture yang tidak membutuhkan truncate global.


## Dispositions

- baa-F1 accepted (fix dispatch): the total of the notification list must exclude the skipped broken rows across the scope (regression of the BE-SEC-03 fix).
- bag-F1 accepted (fix dispatch): the notification route test replaces the Prisma mock with relational data (T04).
- bah-F1 rejected: the TRUNCATE expectation is main's migration test design for the frozen inspection tables (the guard covers row UPDATE and DELETE); the #995 migration SQL is unchanged by plan BR9, and the tests come from main (`git show ed062d6ff:apps/api/src/test/migration/...`).
- bap-F1 rejected: test databases are isolated per worker (ADR 0011, `apps/api/scripts/test-parallel.ts`), and the files of one worker run one after another, so a scoped TRUNCATE in a cleanup cannot hit another running file; the same pattern is in `src/test/qc/qc.fixture.ts` `cleanupQcRows`.

## Raw outputs

/private/tmp/claude-501/s/314768547219/scratchpad/be-review/<slice>.out (session scratch).
