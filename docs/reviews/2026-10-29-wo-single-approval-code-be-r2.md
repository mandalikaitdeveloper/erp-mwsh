# CODE review be r2 — wo-single-approval, fix-only

Reviewed commit: a5a545c1 (worktree ERP-FLAMBOYAN-wosa-be) · Reviewer: codex-cli 0.165.0 `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: fix diff c2ededc3..a5a545c1 -- apps (5 files)

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Review `a5a545c1` menemukan regresi lock pada create tanpa hook dan celah pembuktian concurrency. Tiga temuan medium masih terbuka.

Round-1 status:
- s2-F1: partly — `po.service.ts:1886` mengunci gabungan WO sebelum hook; create pada `:1510` menambah inversi warehouse, lihat F1.
- s2-F2: fixed — `flow.md:85–90` kini menetapkan hierarchy sebelum gate. Perubahan dokumentasi tidak termasuk diff `apps` yang diberikan.
- s3-F1: fixed — `candidates.bulk-approve.test.ts:165–175` mewajibkan bulk fulfilled dan mengklasifikasikan kegagalan single.
- s3-F2: partly — `candidates.bulk-approve.test.ts:282–339` menambah bukti bulk shared serta tiga writer nyata; import dan bukti writer exclusive masih kurang.
- s3-F3: fixed — `candidates.bulk-approve.test.ts:423–438` menahan supplier lain dan mewajibkan replace selesai sebelum lock dilepas.
- s3-F4: fixed — `inventory/supplier-category-lock.test.ts:35–45` mengganti reset global dengan cleanup scoped; forecast params ikut terhapus melalui cascade.
- s3-F5: fixed — `settings.routes.test.ts:45–49` menghilangkan ketergantungan pada environment runner; kelemahan assertion baru tercatat sebagai F4.

Findings:

- id: F1
  severity: medium
  rule: D14; README SOP D14
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1510
  evidence: |
    Create tanpa hook kini mengambil WO sebelum warehouse pada baris 1513.
    Replace tetap mengambil warehouse pada baris 1868, lalu WO pada baris 1886.

    Skenario: create supplier A mengirim item RM-A dengan alokasi WO-B milik RM-B.
    Request lolos schema; pemeriksaan pasangan RM–WO baru berjalan melalui validateDraftItems setelah lock.
    Replace valid supplier B memegang warehouse W dan menunggu WO-B.
    Create memegang WO-B dan menunggu W. Terbentuk deadlock.
    Sebelum fix, create tanpa hook mengambil warehouse sebelum collectWorkOrders.
  fix: Ambil warehouse sebelum seluruh lock WO, lalu jalankan hook. Tambahkan held-lock test dengan pasangan RM–WO salah.

- id: F2
  severity: medium
  rule: T07, BR18, AC41
  path: apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts:305
  evidence: |
    Daftar writer hanya mencakup update, deactivation, dan preferred-link.
    Supplier import chunk tidak diuji melawan bulk pada kedua urutan AC41.
    Tes import terpisah hanya membuktikan menunggu holder exclusive.

    Tes baru juga memakai holder exclusive (`supplier-category-lock.fixture.ts:16`).
    Writer yang keliru memakai shared tetap menunggu holder tersebut.
    Setelah release, writer dan bulk dapat berjalan bersama; jadwal tertentu tetap menghasilkan seluruh assertion yang diharapkan.
    Probe shared pada baris 282 membuktikan mode bulk, belum mode writer.
  fix: Tambahkan import nyata pada kedua urutan. Tahan lock shared dan buktikan setiap writer exclusive tetap menunggu sebelum menulis.

- id: F3
  severity: medium
  rule: T07
  path: apps/api/src/test/purchase/po/candidates/candidates.merge-lock-order.test.ts:84
  evidence: |
    Loop menunggu dua blocker, tetapi setelah 150 percobaan langsung COMMIT tanpa assertion barrier tercapai.
    Bila merge terlambat mencapai lock, cancel dapat selesai setelah release, lalu merge berjalan sendiri.
    Urutan lama yang salah dapat lolos; assertion akhir hanya membuktikan kedua operasi selesai.
  fix: Gagalkan setup ketika dua waiter belum teramati. Identifikasi kedua transaksi dan pastikan interleaving tercapai sebelum release.

- id: F4
  severity: low
  rule: T03; testing-policy
  path: apps/api/src/test/purchase/po/settings/settings.routes.test.ts:46
  evidence: |
    Tes membuat sendiri `bool({ default: true })`, kemudian memeriksa hasilnya.
    Default produksi `config/env.ts:90` tidak digunakan oleh assertion tersebut.
    Mengubah default produksi menjadi false tetap meloloskan tes karena assertion produksi hanya memeriksa tipe boolean.
  fix: Gunakan spec konfigurasi produksi dalam environment terisolasi, atau muat modul konfigurasi melalui subprocess dengan variabel sengaja dihilangkan.

Coverage: Lima file fix dibaca penuh, satu file per command, maksimal 150 baris. Diperiksa: tiga dokumen target, seluruh plan, tiga record round 1, hook kandidat, helper lock WO, publish/cancel, supplier/RM writers, fixture lock, builder, serta cascade cleanup. Fokus D14, BR12, BR18, T06, T07, AC37, AC41, AC43.

Limitations: Analisis statis; tes, gate, git, dan operasi tulis tidak dijalankan. Binding commit mengikuti diff serta worktree yang diberikan. Regresi deadlock belum direproduksi. Diff hanya mencakup `apps`; perubahan dokumentasi s2-F2 hanya dikonfirmasi melalui teks worktree.


## Dispositions (author; the user asked to fix every finding, 2026-10-29)

- F1 (medium, D14) — **accepted.** `createDraft` locked the WOs (added in `c02baef1`) before the destination warehouse, while
  `replaceDraft` locks the warehouse first. Fix: `createDraft` resolves and locks the warehouse, then the WOs in id order,
  then runs the candidate hook (supplier → RM → warehouse → WO, README D14). New held-lock test
  "a create with a WO of another RM and a replace on the same warehouse and WO do not deadlock"
  (`candidates.merge-lock-order.test.ts`): RED `40P01` with the `a5a545c1` order, GREEN with the fix; create is refused 422 for
  the wrong RM–WO pair, replace saves.
- F2 (medium, T07, BR18, AC41) — **accepted.** The supplier import chunk (`processSupplierImportJob`) joins the AC41 writer list
  in both orders. New test per writer kind: "<writer> waits while bulk holds SUPPLIER_CATEGORY shared" (a writer that took the
  lock shared passes straight through). RED: with `SupplierService.update` changed to the shared form, `Received: "done"`;
  restored, empty diff.
- F3 (medium, T07) — **accepted.** `whileHoldingWorkOrder` and the new F1 test call `waitForBlockedWriters`, which fails the test
  when two writers of this database do not wait on a row lock before the holder commits. The merge test is RED with the old
  replace order (hook before the WO lock): `40P01`; GREEN 3 of 3 with the fix.
- F4 (low, T03) — **accepted.** The default test loads the real `src/config/env.ts` in a `Bun.spawnSync` subprocess with
  `PURCHASE_PO_APPROVAL_ENABLED` removed. RED with the production default changed to `false` (`Received: "false"`); passes
  with and without the variable in the runner.

Round-1 items marked partly: s2-F1 → F1, s3-F2 → F2; both closed by these fixes.

Verification: `typecheck:heap` clean; `check:conventions` 0/0; `check:arch` 23/23;
`src/test/{purchase,suppliers,inventory}` 2112/2112.
