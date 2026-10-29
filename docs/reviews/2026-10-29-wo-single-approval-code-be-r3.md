# CODE review be r3 — wo-single-approval, fix-only

Reviewed commit: c7174f80 (worktree ERP-FLAMBOYAN-wosa-be) · Reviewer: codex-cli 0.165.0 `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: fix diff a5a545c1..c7174f80 -- apps (4 files)

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Fix produksi menutup inversi warehouse–WO. Dua celah pembuktian concurrency dan dua temuan low masih terbuka.

Round-2 status:
- F1: fixed — `apps/api/src/modules/application/purchase/po/po.service.ts:1511` mengambil warehouse sebelum WO pada `:1512`, sesuai urutan replace.
- F2: partly — `candidates.bulk-approve.test.ts:310` menambah import nyata pada kedua urutan; assertion exclusive pada `:347` masih berbasis waktu.
- F3: partly — `candidates.merge-lock-order.test.ts:89` mewajibkan dua waiter, tetapi tidak memastikan urutan antrean pembentuk siklus.
- F4: partly — `settings.routes.test.ts:50` membaca konfigurasi produksi, tetapi subprocess masih dapat memuat ulang variabel dari `.env`.

Findings:

- id: F1
  severity: medium
  rule: T07
  path: apps/api/src/test/purchase/po/candidates/candidates.merge-lock-order.test.ts:84
  evidence: |
    Barrier hanya menghitung backend terblokir. Urutan cancel sebelum merge tidak dipastikan.
    Dengan urutan lama, merge dapat memegang WO tinggi lalu mengantre WO rendah sebelum cancel.
    Kedua waiter terhitung. Setelah holder dilepas, merge mendapat WO rendah terlebih dahulu.
    Merge selesai, lalu cancel selesai. Seluruh assertion lolos meskipun inversi lock masih ada.

    Tes create baru pada :158–167 juga melepas warehouse dan WO sekaligus.
    Dengan urutan lama, create dapat memperoleh WO lalu warehouse sebelum replace melanjutkan.
    Hasil tetap create ditolak 422 dan replace berhasil, tanpa membuktikan perbaikan urutan.
  fix: |
    Untuk merge, mulai cancel dahulu dan buktikan waiter-nya sebelum memulai merge.
    Identifikasi transaksi serta blocker terkait sebelum release.
    Untuk create, gunakan holder terpisah dan release bertahap agar urutan lama pasti membentuk siklus.

- id: F2
  severity: medium
  rule: T07; BR18; AC41
  path: apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts:347
  evidence: |
    Promise.race dengan Bun.sleep(1_500) membuktikan writer belum selesai, bukan sedang menunggu advisory lock exclusive.
    Writer yang keliru memakai shared tetap dapat lolos jika pekerjaan sebelum atau sesudah lock melebihi 1.500 ms.
    Holder kemudian dilepas dan writer diselesaikan. Tidak ada pemeriksaan waiter, mode lock, atau state sebelum release.
  fix: Tunggu waiter aktual pada SUPPLIER_CATEGORY saat holder shared masih aktif. Periksa mode ExclusiveLock dan state sebelum release.

- id: F3
  severity: low
  rule: T06
  path: apps/api/src/test/purchase/po/candidates/candidates.merge-lock-order.test.ts:101
  evidence: |
    Jika barrier melempar, finally menjalankan COMMIT, tetapi await settled pada :105 dilewati.
    Writer yang masih berjalan dilepas bersamaan dengan masuknya afterEach(cleanup).
    Merge dapat menulis allocation atau purchaseCandidateDraftRequest setelah tahap cleanup tabel tersebut.
    Cleanup kemudian dapat gagal karena FK. Pola sama terdapat pada :165–169.
  fix: Setelah melepas holder, selalu tunggu seluruh writer selesai dalam finally. Teruskan error barrier sesudahnya.

- id: F4
  severity: low
  rule: T03; T06
  path: apps/api/src/test/purchase/po/settings/settings.routes.test.ts:50
  evidence: |
    childEnv menghilangkan variabel, tetapi Bun dijalankan dari apps/api tanpa --no-env-file.
    Bun dapat memuatnya kembali dari file environment.
    Jika file tersebut menetapkan true, perubahan default produksi menjadi false tetap meloloskan tes.
    Jika menetapkan false, default produksi yang benar dapat menghasilkan kegagalan palsu.
  fix: Tambahkan --no-env-file pada subprocess. Pertahankan variabel wajib melalui childEnv.

Coverage: Empat file fix dibaca penuh, maksimal 150 baris per command. Hash blob seluruhnya cocok dengan target diff. Diperiksa: AGENTS.md, CLAUDE.md, tiga dokumen modul, seluruh plan, record round 1–2, helper lock, hook kandidat, publish/cancel/delete, writer WO, supplier/import, RM/preferred-link/import, builder, serta cleanup. Fokus D14, BR12, BR18, T06, T07, AC41. Tidak ditemukan regresi produksi baru pada perubahan urutan lock.

Limitations: Analisis statis; tanpa git, tes, gate, atau perubahan file. Skenario temuan belum dieksekusi. Identitas commit mengikuti diff yang diberikan; kecocokan isi worktree dikonfirmasi melalui hash blob. `RTK.md` tidak ditemukan. Bukti security tersedia masih menyebut `15c09909`, bukan commit target.


## Dispositions (author; the user asked to fix every finding, 2026-10-29)

The reviewer found no new production regression; all four findings are about test proof. No production file changes in
this round.

- F1 (medium, T07) — **accepted.** Both lock-order tests now fix the queue order instead of counting waiters:
  - merge vs cancel: hold WO_LOW; start cancel and see it wait on the holder; then start the merge and see two blocked
    backends (the merge queues behind cancel on a tuple lock, so it is counted on any blocker, not on the holder only).
  - create vs replace: hold the WO; start create and see it wait on the holder; then start replace and see two blocked
    backends; release. With the old create order, create waits on the WO holding no warehouse, replace takes the
    warehouse and queues on the WO, and the release forms the cycle.
  RED/GREEN, 3 runs each: with the fixes 2/2 pass ×3; with the `a5a545c1` create order `40P01` ×3; with the replace hook
  before the WO lock `40P01` ×3. The service file was restored after each RED run (empty diff).
- F2 (medium, T07, BR18, AC41) — **accepted.** "<writer> waits while bulk holds SUPPLIER_CATEGORY shared" no longer uses a
  timer: it waits for an ungranted advisory lock on `SUPPLIER_CATEGORY` and requires mode `ExclusiveLock`, and checks that
  the supplier row and the preferred link are unchanged while the shared holder is open. RED with `SupplierService.update`
  changed to the shared form (no waiter, `Received + 1`); restored, empty diff.
- F3 (low, T06) — **accepted.** `runOrdered` releases every holder and awaits every writer in its `finally`, then rethrows a
  barrier failure, so no writer outlives the test and races the cleanup. The old `whileHoldingWorkOrder` is removed.
- F4 (low, T03, T06) — **accepted.** The subprocess runs with `--no-env-file`. RED with `PURCHASE_PO_APPROVAL_ENABLED=true`
  appended to `apps/api/.env` and the production default changed to `false`: `Received: "false"`. Both files restored.

Verification: `typecheck:heap` clean; `check:conventions` 0/0; `check:arch` 23/23;
`src/test/{purchase,suppliers,inventory}` 2112/2112.
