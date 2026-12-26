# CODE review r4 — Recommendation approval, track be-basis

- Reviewed commit: e9d9153f3c (delta 066c945b4f..e9d9153f3c, apps and packages, branch feature/recommendation-approval-v3-contract)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_a106abd36a6f
- Verdict: APPROVED (0 high, 0 medium, 3 low). Round 3: 9 of 9 fixed; B2-R1-F2 rejection stands; B3-R1-F3 fixed
- Round: 4
- Review checkout: detached scratch checkout at e9d9153f3c; `git status --short` empty before and after

## Slice R4

Verdict: APPROVED  
Summary: [Certain] Kesembilan temuan putaran 3 telah diperbaiki. `replaceDraft` mengembalikan 404 `NOT_FOUND` jika WO masih belum terlihat saat pemeriksaan kelengkapan, dan 409 `STALE_RM_WORK_ORDER` jika WO sudah terlihat tetapi tidak termasuk dalam baris yang dikunci. Tidak ada temuan high atau medium.

Findings:

- id: R4-F1
  severity: low
  rule: T04
  path: apps/api/src/test/purchase/po/po.allocation-gate.test.ts:447
  evidence: Tes mengganti fungsi internal `assertLockedWorkOrderUnits` dengan `spyOn` untuk mengatur waktu commit. T04 membatasi `spyOn` pada I/O eksternal.
  fix: Atur waktu commit dengan sinkronisasi transaksi uji sambil menjalankan `assertLockedWorkOrderUnits` tanpa spy.

- id: R4-F2
  severity: low
  rule: T01
  path: apps/api/src/test/purchase/po/po.allocation-gate.test.ts:424
  evidence: Kedua tes baru hanya memeriksa `code`. Perubahan status HTTP saja tetap lolos. Komentar pada baris 407 juga menyebut hook melakukan commit, padahal jalur 404 berhenti sebelum hook dan commit terjadi di `finally`.
  fix: Periksa `statusCode` dan `code` pada kedua tes. Tegaskan bahwa jalur 404 berhenti sebelum hook, lalu sesuaikan komentarnya.

- id: R4-F3
  severity: low
  rule: AGENTS.md §3
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1189
  evidence: `requestWorkOrderIds` mengulang ekstraksi ID dari `allocationWorkOrderIds` pada baris 1427. Jalur create pada baris 1564 juga masih menghapus duplikat sendiri.
  fix: Gunakan satu helper untuk mengambil ID WO yang unik dan terurut pada jalur lock, pemeriksaan kelengkapan, dan validasi penulisan.

Round 1 status:

- B1-R3-F1: fixed. Kedua fixture memeriksa `CANCELLED` dan `open_qty = 0` (`recommendation-fixtures.test.ts:183–185, 204–208`).
- B1-R3-F2: fixed. Guard menolak WO `APPROVED` sebelum menghapus penanda legacy. Tes memeriksa bahwa penanda dan status WO tetap utuh (`recommendation-units.ts:106–117`, `recommendation-fixtures.test.ts:123–131`).
- B1-R3-F3: fixed. Dua objek dengan satu key meminta `SHARED` lalu `EXCLUSIVE`. Tes memeriksa `ExclusiveLock` (`recommendation-flow.content.test.ts:356–371`).
- B1-R3-F4: fixed. Kedua transaksi penahan dilepas lewat `finally`, termasuk saat permintaan `SHARED` gagal atau replace berhenti sebelum hook (`recommendation-flow.content.test.ts:340–350`, `po.allocation-gate.test.ts:416–422`).
- B2-R3-F1: fixed. `finally` melepas dan menunggu transaksi penahan meski replace gagal sebelum hook (`po.allocation-gate.test.ts:416–422`, `race.ts:41`).
- B2-R3-F2: fixed. Urutan `EXCLUSIVE` lalu `SHARED` juga harus menghasilkan `ExclusiveLock` (`recommendation-flow.content.test.ts:356–371`).
- B3-R3-F1: fixed. Pemeriksaan kelengkapan berjalan setelah validasi item dan sebelum pemeriksaan unit. Tes meminta 20 dari WO alur baru dan 30 dari WO yang terlambat terlihat, lalu memeriksa `STALE_RM_WORK_ORDER` dan draft tetap utuh (`po.service.ts:1517–1531`, `po.allocation-gate.test.ts:446–464`).
- B3-R3-F2: fixed. Jika replace pertama selesai sebelum hook, tes langsung melaporkan kode hasilnya (`po.allocation-gate.test.ts:522–535`).
- B3-R3-F3: fixed. Kedua urutan permintaan mode untuk satu key memeriksa `ExclusiveLock` langsung di `pg_locks` (`recommendation-flow.content.test.ts:356–371`).
- B2-R1-F2: rejection stands. Alokasi bersih 12 untuk WO berkuantitas 10 dihitung penuh sesuai BR27 (`sign-off.legacy-guard.test.ts:185–193`).
- B3-R1-F3: fixed. Disposisi putaran 2 menerima contoh dua unit. Lock `EXCLUSIVE` tetap berlaku dan tes memeriksa replace kedua ditolak dengan `RECOMMENDATION_LEGACY_CLOSED` (`recommendation-gate.shared.ts:164–178`, `po.allocation-gate.test.ts:487–540`).

Coverage: Delta enam berkas, seluruh temuan B1–B3, kedua disposisi putaran 1, dan urutan validasi draft create serta replace yang terdampak.  
Limitations: Pemeriksaan statis. Git, tes, dan gate tidak dijalankan. Berkas S1 dan jalur T14–T16 di luar delta tidak ditinjau ulang.

## Dispositions (orchestrator, ARC)

APPROVED (no high, no medium). The three lows are fixed on this branch (no deferred follow-ups); a one-slice delta round then covers the head code.

- R4-F1 (low): accepted. Time the late commit without a `spyOn` on `assertLockedWorkOrderUnits` (T04: spies only for external IO): use an existing test hook of the service or a held-lock transaction from `src/test/fixtures/race.ts`. If no such seam exists without a production change, keep the spy and report the evidence.
- R4-F2 (low): accepted. Assert `statusCode` and `code` in both tests; state that the 404 path stops before the hook and fix the comment.
- R4-F3 (low): accepted. One helper returns the unique, sorted WO ids of a request; the lock path, the completeness check, and the write validation of create and replace use it.
