# CODE review r6 — Recommendation approval, track fe-purchase

- Reviewed commit: 0ad76d48e9 (delta 00da4bf395..0ad76d48e9, apps only)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_b7cabefe563f
- Verdict: REVISE (2 medium, 1 low; no high)
- Round: 6
- Review checkout: detached scratch checkout at 0ad76d48e9; `git status --short` empty before and after

## Slice R6

Verdict: REVISE
Summary: [Certain] Pemeriksaan akses kini mengikuti RM dalam percobaan, tetapi penolakan sebelum POST pertama masih membekukan formulir sebagai hasil yang belum pasti. Detail draf yang sudah terhapus juga bisa tertinggal di cache bila dialog dilepas tepat saat respons 404 diproses.

Findings:
- id: R6-F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:142
  evidence: Saat akses ditolak sebelum POST pertama, `execute` melempar `ResendBlockedError`. `use-command-outcome.ts:169` sudah menandai percobaan sebagai terkirim, sehingga baris 261–264 menyimpannya sebagai `uncertain`. Formulir terkunci dan dapat menawarkan “Kirim Ulang” untuk payload lama setelah akses pulih, meski belum ada POST.
  fix: Catat penolakan sebelum POST pertama sebagai hasil pasti bahwa permintaan belum dikirim. Lepas percobaan, tampilkan alasan akses, dan pertahankan key lama hanya untuk pengiriman ulang yang hasil awalnya belum pasti.

- id: R6-F2
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:47
  evidence: Jika 404 domain diproses saat dialog A masih terpasang, `cleanAfterGone` menginvalidasi daftar tetapi mempertahankan detail A. Jika navigasi ke B melepas dialog sebelum efek `goneByResend` berjalan, `ended.current` masih `false` dan pembersihan di `po-delete-draft-dialog.tsx:83–92` melewatkan detail A.
  fix: Simpan slug yang dipastikan hilang di hook saat respons diterima. Hapus detail segera jika dialog sudah dilepas, atau saat hook dilepas jika dialog masih terpasang.

- id: R6-F3
  severity: low
  rule: FD05
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:48
  evidence: Untuk 404 domain pada pengiriman ulang saat dialog tetap terbuka, hook memanggil `invalidatePurchaseAndForecast`. Efek di `po-delete-draft-dialog.tsx:83–87` memanggil fungsi yang sama lagi untuk respons itu, sehingga pembacaan ulang dapat dimulai dua kali.
  fix: Jadikan hook satu-satunya pemicu invalidasi untuk respons 404 pengiriman ulang.

Round 1 status:
- R5-F1: partly fixed — Penolakan supplier dicatat per kategori dan RM. Guard memeriksa payload percobaan sebelum POST pertama dan saat pengulangan setelah refresh. Penolakan lokal sebelum POST pertama masih menghasilkan status keliru seperti pada R6-F1.
- R5-F2: fixed — `rm-supplier-compare-dialog.tsx:168–179` menyimpan key percobaan yang ditutup paksa dan membuang percobaan tersebut setelah pengiriman selesai, meski sheet WO lain sudah terbuka.
- R5-F3: partly fixed — `use.po-delete-draft.ts:47–62` menghapus detail jika 404 domain tiba setelah dialog dilepas. R6-F2 mencatat celah saat dialog dilepas di tengah pemrosesan respons.
- R5-F4: fixed — `delete-draft-form.schema.test.ts:36–48` menguji field tanpa batas dan memakai batas kontrak untuk menentukan kapan input panjang harus ditolak.

Coverage: Seluruh tujuh file dalam delta, empat disposisi ronde 5, serta jalur pengiriman dan pemanggil hook bersama yang relevan. Definisi hook bersama tidak muncul dalam delta. Reset cache Kandidat diperiksa pada jalur login, logout, dan lintas tab.
Limitations: Review statis tanpa Git, tes, atau gate. SHA mengikuti delta yang diberikan. `auth.cross-tab.ts` tersedia di checkout, tetapi tidak tercantum dalam delta ronde 6.

## Dispositions (orchestrator, ARC)

All findings are accepted inside the simplification.

- R6-F1 (medium): accepted. An access refusal before the first POST leaves (a `ResendBlockedError` from `beforeSend` of the first send) is a clean refusal, not an uncertain outcome: the form unlocks, no "Kirim Ulang" is offered, and the access reason shows. Use the existing hook seam that marks a send only when the request leaves, or classify `ResendBlockedError` of the first send as `refused` (without changing the behavior for other callers).
- R6-F2 (medium): accepted. A proving domain 404 evicts the detail of the confirmed slug in the mutation path itself, whether the dialog is still mounted or not; the dialog effect no longer owns the eviction.
- R6-F3 (low): accepted. One invalidation per answer.
