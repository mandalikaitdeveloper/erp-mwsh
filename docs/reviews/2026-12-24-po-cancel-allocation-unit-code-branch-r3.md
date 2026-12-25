# CODE branch review r3 — PO cancel allocation unit (D9, T27)

- Reviewed commit: b93e041a96 (delta 2c17446c73..b93e041a96, apps and packages: the code after round 2, incl. the live QA fix LQ-F1)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L655)
- Verdict: APPROVED (2 low)
- Round: 3
- Review checkout: detached scratch checkout at b93e041a96; `git status --short` empty before and after

## Slice S

Verdict: APPROVED
Summary: [Certain] Delta `b93e041a96` tidak menyisakan temuan high atau medium. Ringkasan kirim ulang memakai jumlah dan satuan dari payload awal. Ada dua temuan low pada pesan setelah konflik.

Findings:
- id: R3-F1
  severity: low
  rule: DS-W03, AC23
  path: apps/web/src/features/purchase/po/components/form/po-conflict-notice.tsx:18
  evidence: Jika reload setelah 409 mengembalikan PO yang sudah `CANCELLED`, pesan tetap meminta pengguna mengisi ulang kuantitas. Skenario C2 mengembalikan Open 0 dan menampilkan baris tanpa input “Manual”.
  fix: Sesuaikan petunjuk dengan data terbaru. Arahkan pengguna untuk menutup dialog jika seluruh baris memiliki Open 0.
- id: R3-F2
  severity: low
  rule: DS-M01
  path: apps/web/src/features/purchase/po/components/form/po-conflict-notice.tsx:16
  evidence: Pesan status baru memakai `<div role="alert">` dengan gaya lokal. DS-M01 menetapkan komponen `Alert` untuk status halaman atau bagian.
  fix: Gunakan `Alert` dengan varian `warning` untuk pesan setelah reload.

Round 2 status:  
R2-F1: fixed. `cancel-dialog.tsx:241–265` memakai payload dan snapshot awal. Tes integrasi `po.cancel-dialog.integration.test.tsx:397–421` memeriksa `2 ROLL` setelah GET versi sama dan memeriksa payload kirim ulang.  
R2-F2: not fixed. Disposisi menerima SQL apa adanya. `metrics.sql:4` masih mencakup baris tertutup, dan `metrics-after.sql:4–5` masih menggabungkan metrik kedua jalur. Ketiga log terbaru menunjukkan `ratio_scope = 0` dan `audit_rows = 0`.  
R2-F3: fixed. URL mentah dan segmen path contoh Postman di baris 18067 dan 18076 memakai `pcdlg-po-11`, sesuai fixture C11.

Coverage: Delta ronde 3, ketiga temuan ronde 2, fixture `detail_after` untuk 17 respons 200, contoh C11, perubahan tes QA, tangkapan layar LQ-F1, skrip dan log rehearsal ketiga clone, serta runbook §4 dan §8.

Limitations: Review statis memakai delta yang diberikan. Identitas commit tidak diverifikasi lewat Git. Tes, gate, rehearsal, dan browser tidak dijalankan. LQ-F2 dinilai dari tes tambahan dan laporan QA.

## Dispositions (orchestrator, ARC and QA)

Decision "Lewati ronde low-only" (2026-12-25) applies: the lows are fixed without another round.
- R3-F1 (low): accepted. When every line of the reloaded PO has Open 0, the message tells the user to close the dialog instead of entering a quantity again.
- R3-F2 (low): accepted. The new message uses the `Alert` component with its warning variant (DS-M01). The older `PoConflictNotice` is staging code and stays.
- R2-F2 stays "no change" (the round 2 disposition: the ratio scope is 0 on every clone).
