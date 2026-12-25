# CODE review r6 — PO cancel allocation unit (D9), track fe

- Reviewed commit: 1857aff24c (delta 84560d3908..1857aff24c, apps only, branch bugfix/po-cancel-allocation-unit-fe)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_e99b5f4fd5ff
- Verdict: REVISE (1 medium, 1 low). Round 5: R5-F1 partly fixed
- Round: 6
- Review checkout: detached scratch checkout at 1857aff24c; `git status --short` empty before and after

## Slice R6

Verdict: REVISE
Summary: **[Certain]** Delta `1857aff24c` mengunci form selama GET ulang. Satu celah masih memungkinkan GET ulang mereset kuantitas yang ditampilkan setelah PATCH dimulai.

Findings:

- id: R6-F1
  severity: medium
  rule: DS-M07 / AC23
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:111
  evidence: `retryRead()` memeriksa `cancel.isSaving` dan `uncertain` dari render terakhir. `cancel.submit()` sudah mengunci slot secara sinkron sebelum React merender status simpan (`use-command-outcome.ts:164–182`). Jika “Coba lagi” diproses dalam jeda itu, GET ulang tetap berjalan. Pada pembatalan 1 ROLL dari sisa 2 ROLL, jawaban PATCH bisa hilang lalu GET mereset tampilan ke 0 ROLL (`cancel-dialog.tsx:102,115`). “Kirim Ulang” tetap mengirim 1 ROLL dari payload awal (`use-command-outcome.ts:239`).
  fix: Periksa fase terkini melalui `slot.get()` sebelum memulai GET ulang. Uji klik “Coba lagi” setelah PATCH dimulai dan sebelum render status simpan.
- id: R6-F2
  severity: low
  rule: "-"
  path: apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx:539
  evidence: Tes mengeklik tombol simpan yang sudah dinonaktifkan. Tes tetap lolos jika pemeriksaan `retrying.current` di handler submit dihapus (`cancel-dialog.tsx:170`).
  fix: Picu event `submit` langsung pada form dengan isian valid saat GET ditahan. Pastikan PATCH tetap tidak terkirim.

Round 1 status: R5-F1: partly fixed. GET yang sedang berjalan sudah mengunci tombol, input, dan handler submit. Arah sebaliknya masih bergantung pada render status simpan (`cancel-dialog.tsx:111,170,228,233,255`).

Coverage: Seluruh delta ronde 6, disposisi R5-F1, serta interaksi GET ulang, PATCH, dan “Kirim Ulang” yang terdampak.

Limitations: Review statis berdasarkan diff dan checkout yang diberikan. Identitas commit dan skenario waktu eksekusi belum diverifikasi. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

- R6-F1 (medium): accepted. `retryRead()` reads the current phase from the slot (`slot.get()`), not from the last render, before it starts a GET. Test a "Coba lagi" click after the PATCH starts and before the saving state renders.
- R6-F2 (low): accepted. Fire the form `submit` event directly with valid input while the GET is held; assert no PATCH.
