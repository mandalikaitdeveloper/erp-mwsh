# CODE review r7 — PO cancel allocation unit (D9), track fe

- Reviewed commit: b748584be0 (delta 1857aff24c..b748584be0, apps only, branch bugfix/po-cancel-allocation-unit-fe)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_e99b5f4fd5ff
- Verdict: APPROVED (0 high, 0 medium, 1 low). Round 6: 2 of 2 fixed
- Round: 7
- Review checkout: detached scratch checkout at b748584be0; `git status --short` empty before and after

## Slice R7

Verdict: APPROVED
Summary: **[Certain]** Kedua temuan ronde 6 sudah diperbaiki. Delta `b748584be0` tidak menambah temuan high atau medium. Satu temuan low ada pada cara tes menunggu PATCH.

Findings:

- id: R7-F1
  severity: low
  rule: "-"
  path: apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx:564
  evidence: `while (cancelMock.mock.calls.length === 0) await Promise.resolve()` terus mengantrekan mikrotugas jika regresi mencegah PATCH dimulai. Timer timeout tes tidak mendapat giliran, sehingga suite dapat macet.
  fix: Batasi jumlah iterasi, lalu periksa bahwa `cancelMock` dipanggil sekali sebelum mengeklik “Coba lagi” dalam blok `act` yang sama.

Round 1 status: R6-F1: fixed. `cancel-dialog.tsx:112` membaca `slot.get()` secara sinkron sebelum GET. Tes mengeklik “Coba lagi” setelah PATCH dimulai saat tombol masih aktif, lalu memeriksa bahwa jumlah tetap 1 ROLL dan payload “Kirim Ulang” sama.
R6-F2: fixed. `cancel-dialog.test.tsx:535–546` mengisi 1 ROLL, menahan GET, memicu `submit` langsung pada form, dan memeriksa bahwa PATCH tidak terkirim.

Coverage: Seluruh delta ronde 7, kedua disposisi ronde 6, dan interaksi GET, PATCH, serta “Kirim Ulang” yang terdampak.
Limitations: Review statis berdasarkan diff dan checkout yang diberikan. Tes dan gate tidak dijalankan. Saya menjalankan `bun run team:whoami` saat boot. Skrip itu memanggil Git secara tidak langsung dan upaya fetch gagal.

## Dispositions (orchestrator, ARC)

APPROVED. Per the user decision of 2026-12-25 ("Lewati ronde low-only"), the low is fixed without another per-track round; the branch CODE review (T27) covers the head.

- R7-F1 (low): accepted. Bound the wait loop (a fixed number of iterations), and assert that `cancelMock` was called once before the "Coba lagi" click in the same `act` block.
