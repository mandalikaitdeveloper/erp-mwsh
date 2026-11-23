# Plan review r1 — wo-signature

- Reviewed SHA: fecee200e6e251fd8e5e86adab6d843743623089
- Reviewer: codex:gpt-6-luna, effort high, read-only
- Date: 2026-11-23

## Reply

Verdict: REVISE
Summary: [Certain] Ada temuan medium pada pengujian migrasi, pemetaan AC8, cakupan replay dan route Prodev, audit log, serta executor. HEAD cocok dengan commit yang diminta.

Findings:
- id: F1
  severity: medium
  rule: D13, L148
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:49,86-89
  evidence: T4 mencantumkan schema, migration, dan shared schema, tetapi tidak mencantumkan file tes migrasi. Verifikasinya hanya menjalankan `test:migration`; N2 meminta pencarian assertion nama constraint tanpa mencatat hasilnya. Constraint baru mencakup invariant data pada `data.md`.
  fix: Tambahkan file tes migrasi ke T4 dan ownership contract. Uji CHECK, indeks unik parsial, serta rejection constraint sebelum implementasi migrasi.

- id: F2
  severity: medium
  rule: L007
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:56-57,103-106
  evidence: N7 memetakan AC8 hanya ke T11. AC8 mengharuskan kotak candidates tetap menampilkan S3 setelah signature dihapus; T12 memiliki implementasi pembacaan approver yang menghasilkan kotak tersebut.
  fix: Petakan AC8 ke T12 dan tambahkan tes pembacaan snapshot sesudah signature dinonaktifkan. Pertahankan T11 untuk pengujian penyimpanan snapshot saat approval.

- id: F3
  severity: medium
  rule: S11, AB2
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:52,93-95
  evidence: T7 menyebut AC9 dan race paralel AC10, tetapi tidak menyebut replay permintaan sign yang sama. README AB2 dan S11 menetapkan replay sign menghasilkan 409; replay revoke menghasilkan 404.
  fix: Cantumkan tes first-failure untuk replay sign dan revoke pada tugas endpoint terkait. Pastikan replay tidak membuat baris atau efek tambahan.

- id: F4
  severity: medium
  rule: BR16, AB5
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:55
  evidence: T10 mencakup AC4 dan AC6, tetapi tidak menyebut tes sign dan revoke Prodev saat act-as. BR16 dan AB5 mewajibkan penolakan tersebut.
  fix: Tambahkan kasus act-as 403 untuk sign dan revoke Prodev ke verifikasi T10.

- id: F5
  severity: medium
  rule: S02, BR18
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:54-55
  evidence: T9 dan T10 menambah endpoint sign dan revoke, tetapi verifikasinya tidak memeriksa activity log. AC29 hanya menguji log untuk RM, sedangkan BR18 berlaku bagi semua unit.
  fix: Tambahkan assertion activity log untuk sign dan revoke Discontinue serta Prodev.

- id: F6
  severity: medium
  rule: feature-plan, Full plan step 5
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:133-134
  evidence: `Main executor` dan kedua `Parallel executors` sudah terisi, padahal Execution mode masih `PENDING`. Skill `feature-plan` menyatakan executor tidak boleh diisi sebelum pilihan start bundle.
  fix: Ubah field executor menjadi `PENDING`; rekam pilihan setelah start bundle disetujui.

Coverage: Plan lengkap; README (BR1–BR19, AC1–AC35, AB1–AB6); `api.md`, `data.md`, `flow.md`, `ui.md`; feature-plan skill; flow §6.2–§6.4; backend dan frontend rules; Vitest logic/UI config; API dan shared package scripts; pencarian repo untuk `approved_by`, print callers, serta constraint assertions; verifikasi HEAD terhadap commit target.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau implementasi runtime; review ini terbatas pada kelengkapan dan konsistensi plan.

## Dispositions

- F1: accepted. T4 now lists `apps/api/src/test/migration/recommendation-sign-off.migration.test.ts`, written before the SQL, with the cases of data.md; ownership row updated; N2 records the L148 search result.
- F2: accepted. AC8 maps to T11 (store) and T12 (read after deactivation).
- F3: accepted. T8, T9, T10 test sign replay (409, one row) and revoke replay (404).
- F4: accepted. T10 tests act-as 403 on Prodev sign and revoke.
- F5: accepted. T9 and T10 assert the activity log rows on sign and revoke.
- F6: rejected. The executors are not pre-filled: the user answered one roster question per track in this session (Main executor `claude:sonnet`, be `claude:sonnet`, fe `claude:sonnet`), and `start-feature` step 4.7 says to copy each track executor as the user chose it. The Executor rule forbids an executor without an explicit answer. Execution mode stays `PENDING` for the start bundle. The plan now names the source of each answer.
