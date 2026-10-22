# CODE review r2 — KT receive to FG (branch feature/kt-receive-to-fg)

Reviewer: Codex CLI `gpt-6.1-sol`, effort low, `codex exec -s read-only`. Builder: Claude Code. Reviewed commit: `dfc0e749` (fixes of r1). Review cap 2 reached.

Verdict: REVISE
Summary: [Certain] Pada `dfc0e749`, fix count dan dua fix frontend menutup temuan r1. Temuan periode backend belum tertutup: saldo lot terkini masih mengubah hasil bulan lama.

Findings:
- id: F1
  severity: medium
  rule: BR9, BR11, AC6
  where: apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:104
  evidence: KT 100 diterima dan menjadi GOOD pada Oktober, lalu seluruhnya diserahkan ke FG pada November. Snapshot QC Oktober tetap 100; saldo lot terkini menjadi 0. Membaca Recommendation Oktober menghasilkan `LEAST(0,100)=0` untuk Di QC, sementara stok FG Oktober belum memuat penerimaan November. Coverage turun dan kebutuhan anchor naik secara keliru. Test baru hanya memeriksa bulan sebelum receipt.
  fix: Hitung saldo lot kind FG sesuai periode baca dari riwayat mutasi, termasuk mengembalikan pengurangan setelah akhir bulan. Tambahkan regression test pembacaan Oktober sebelum dan sesudah handover November; Di QC Oktober harus tetap 100.
## Dispositions

- F1: fixed after the cap. `loadQcFgLotStock` now starts from the exact-month RM in QC snapshot (BR9) and subtracts the HOLD + GOOD of lots of kind RM received by the month end. A later handover no longer changes a past month. Regression test: a lot emptied later still gives 100 in the read month. Not re-reviewed (cap 2).
