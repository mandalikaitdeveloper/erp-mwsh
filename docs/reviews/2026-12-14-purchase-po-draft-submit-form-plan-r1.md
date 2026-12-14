# PLAN review r1 — purchase PO draft submit form

Reviewer: codex gpt-6-luna medium (read-only) · Commit dcc8a44eb · User roster answer 2026-12-14

Verdict: REVISE  
Summary: [Certain] Beberapa klaim utama sesuai kode, termasuk detail PO yang menyediakan biaya, termin, flags, payable, dan `completeness_missing`. Namun rencana belum menutup risiko kehilangan data saat PUT, pembaruan flags, serta hasil PATCH yang tidak pasti; urutan versi submit juga belum dirancang dengan aman.

Findings:
- id: F1
  severity: high
  rule: FS12, DS-M07
  path: docs/plans/2026-12-14-purchase-po-draft-submit-form.md:79
  evidence: PATCH finansial tidak memakai idempotency key, sementara service memanggil `apiFetch` tanpa `throwOnUnknownOutcome`. Jika server berhasil menyimpan tetapi jawaban hilang, UI tidak dapat memastikan apakah PATCH berhasil. Rencana membahas kegagalan submit setelah PATCH, tetapi tidak membahas hasil PATCH yang tidak pasti. PATCH menghapus dan membuat ulang biaya serta termin, lalu menaikkan versi.
  fix: Rancang penanganan hasil PATCH yang tidak pasti dan pemulihan versi sebelum melanjutkan atau mengulang submit. Tambahkan AC dan verifikasi untuk jawaban PATCH yang hilang.

- id: F2
  severity: high
  rule: H01, FF02
  path: apps/web/src/features/purchase/po/use.po.ts:484
  evidence: Hook `updateFinancials` dan service-nya hanya menerima `expected_version`, `charges`, dan `payment_terms`. Kontrak PATCH menerima `no_additional_charges` dan `vat_exempt` juga. Karena alur baru membutuhkan pilihan flags, sheet tidak dapat menyimpan flags melalui hook/service yang ada, meskipun UI dan BR3 mensyaratkannya.
  fix: Sertakan kedua flags dalam tipe input hook dan service; tambahkan uji converter dan panggilan service untuk flags.

- id: F3
  severity: high
  rule: D11, A08
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1991
  evidence: Replace draft selalu menghitung biaya dari `body.charges ?? []` dan termin dari `body.payment_terms ?? []`, lalu menghapus seluruh baris lama sebelum membuat penggantinya. Saat ini converter mengirim nilai biaya dan termin dari state awal, sehingga wizard menyimpan ulang nilai itu; jika nilai tidak termuat atau tidak terkirim, PUT menghapusnya. WO draft juga masuk ke wizard yang sama dan dapat di-replace.
  fix: Tambahkan AC yang mengedit manual dan WO draft yang sudah memiliki biaya/termin, lalu pastikan payload PUT mempertahankan semua nilai tersimpan setelah langkah biaya dihapus.

- id: F4
  severity: medium
  rule: FS10, FS12
  path: docs/plans/2026-12-14-purchase-po-draft-submit-form.md:82
  evidence: Desain menyatakan recap menerima versi hasil refetch. Hook PATCH hanya menjadwalkan invalidasi tanpa menunggu refetch; respons PATCH sendiri sudah memuat versi baru. Submit memakai slot idempotensi untuk perintah submit, tetapi tidak memperbaiki race saat recap masih memegang versi lama.
  fix: Teruskan versi dari respons PATCH langsung ke recap/submit, atau tunggu refetch sukses dan gunakan hasil segarnya. Tambahkan AC untuk stale 409 pada PATCH dan submit.

- id: F5
  severity: medium
  rule: DS-F05
  path: docs/modules/purchase/flow-simplify/ui.md:159
  evidence: Wizard baru tetap memenuhi jumlah langkah minimum, tetapi `Ringkasan` diposisikan sebagai ringkasan wizard. DS-F05 mensyaratkan pengguna mengirim hanya dari ringkasan; desain baru menyimpan draft melalui tombol “Buat Draf” dan memisahkan recap pengajuan.
  fix: Tegaskan apakah ringkasan wizard hanya meninjau draft atau juga langkah pengiriman. Rekonsiliasi perilaku tombol dengan DS-F05 dan catat keputusan ERP jika memang menyimpang.

- id: F6
  severity: low
  rule: FQ01, L102
  path: docs/plans/2026-12-14-purchase-po-draft-submit-form.md:110
  evidence: T1 menjalankan `test:logic` pada path tes, tetapi Verification menuliskan nama perintah dengan `-- src/test/purchase/po`; T2 memakai `test:ui` meski belum menentukan file `.test.tsx`. Tabel juga tidak menyebut rule IDs, padahal template Standard meminta aturan yang berlaku per task.
  fix: Tetapkan file tes `.test.ts` dan `.test.tsx` secara eksplisit, gunakan selector yang diterima skrip masing-masing, dan cantumkan rule IDs yang relevan pada tiap task.

Coverage: AGENTS.md, CLAUDE.md, plan, delta ui.md, `completeness.utils.ts`, `po.route.ts`, `po.controller.ts`, bagian relevan `po.service.ts`, `po.schema.ts`, `po-editor.tsx`, `po-wizard-steps.ts`, `po-form-payload.ts`, `po-editor-defaults.ts`, `submit-dialog.tsx`, `po-detail-actions.tsx`, `use.po.ts`, `po.service.ts`, migration payment guard, feature-design, feature-plan, frontend-dev-flow rules, DESIGN.md DS-F/DS-M/DS-B.

Limitations: [Certain] Tidak menjalankan Git, tes, atau perintah yang menulis. Tidak membaca seluruh berkas besar; pemeriksaan kode mengikuti batas baca bertahap yang diminta.
## Dispositions (commit 1f4ce05fb)
- F1 fixed: BR8, AC13, lost-answer check in T1.
- F2 fixed: T1 widens hook and service type with the two flags.
- F3 fixed: BR9, AC14, payload test in T1.
- F4 fixed: recap takes the PO of the PATCH response; AC15.
- F5 fixed: DS-F05 note in the plan Design and in ui.md.
- F6 fixed: explicit test files and rule IDs per task.
