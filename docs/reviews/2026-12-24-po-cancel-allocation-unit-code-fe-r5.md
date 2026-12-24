# CODE review r5 — PO cancel allocation unit (D9), track fe

- Reviewed commit: 84560d3908 (delta ca12e6c227..84560d3908, apps only, branch bugfix/po-cancel-allocation-unit-fe)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_e99b5f4fd5ff
- Verdict: REVISE (1 medium). Round 4: R4-F1 fixed
- Round: 5
- Review checkout: detached scratch checkout at 84560d3908; `git status --short` empty before and after

## Slice R5

Verdict: REVISE
Summary: [Certain] “Coba lagi” menerapkan batas dan versi terbaru setelah GET berhasil. Satu regresi medium masih terbuka karena GET ulang dapat mereset kuantitas yang ditampilkan saat pengiriman pembatalan berlangsung.

Findings:
- id: R5-F1
  severity: medium
  rule: DS-M07 / AC23
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:107
  evidence: `retryRead()` memanggil `adopt()` setelah GET selesai. `adopt()` mereset kuantitas ke 0, sementara tombol dan handler simpan tetap aktif selama GET (`:102`, `:164`, `:249`). Pengguna bisa memulai GET ulang lalu mengirim pembatalan 4 kg dari sisa 10 kg. Jika jawaban PATCH hilang dan GET selesai, dialog terkunci dengan kuantitas 0 kg, tetapi “Kirim Ulang” masih mengirim 4 kg dari payload percobaan awal (`use.po-command.ts:83`, `use-command-outcome.ts:239`).
  fix: Kunci pengiriman selama GET ulang dan cegah GET ulang dimulai selama pengiriman. Uji dengan GET yang ditahan dan jawaban PATCH yang hilang.

Round 1 status: R4-F1: fixed. GET yang berhasil memperbarui data dialog dan `expected_version` (`cancel-dialog.tsx:48–49`, `:99–110`). Tes baru memeriksa penurunan batas dari 10 kg ke 4 kg, pesan saat pengguna mengisi 5 kg, dan versi terbaru pada payload (`po-detail-page.test.tsx:506–529`).
Coverage: Seluruh delta ronde 5 untuk `84560d3908`, disposisi R4-F1, serta dampak GET ulang pada batas, versi, dan pengiriman ulang.
Limitations: Review statis memakai diff dan checkout yang disediakan. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

- R5-F1 (medium): accepted. A retry read and a save never overlap: lock "Simpan Pembatalan" and the save handler while the retry GET runs, and do not start a retry GET while a save or resend runs. Test a held retry GET with a lost PATCH answer: the dialog keeps the submitted quantities, and "Kirim Ulang" sends the same payload that the dialog shows.
