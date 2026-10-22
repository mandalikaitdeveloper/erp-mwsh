# CODE review r1 — KT receive to FG (branch feature/kt-receive-to-fg)

Reviewer: Codex CLI `gpt-6.1-sol`, effort low, `codex exec -s read-only`. Builder: Claude Code. Reviewed commit: `6e3914b9`. Two slices: backend + shared, frontend + docs.

## Backend slice

Verdict: REVISE
Summary: [Certain] Diff backend hingga `6e3914b9` memiliki bypass kuantitas bulat dan pencampuran periode stok KT. Keduanya memengaruhi saldo atau Recommendation.

Findings:
- id: F1
  severity: high
  rule: BR6, S12
  where: apps/api/src/modules/application/qc/incoming/incoming.service.ts:970
  evidence: Incoming FG menerima SJ 10.5, lalu receive 10 unit. Count dengan `matches_sj=true` tanpa `actual_qty` melewati guard. Baris 988 mengambil aktual 10.5 dari SJ, lalu memposting tambahan HOLD 0.5. Sisa pecahan tidak bisa diserahkan ke FG.
  fix: Validasi nilai `actual` setelah resolusi `matches_sj`, sebelum menulis count atau stok. Tambahkan regression test SJ pecahan dengan `matches_sj=true`.

- id: F2
  severity: medium
  rule: BR9, AC6
  where: apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:98
  evidence: Lot KT FG diterima Oktober sebanyak 100, masih HOLD. Membaca Recommendation September tetap menghitung 100 sebagai Di QC karena query mengambil saldo lot saat ini tanpa filter periode. Coverage member naik dan kebutuhan anchor turun meskipun barang belum diterima pada September.
  fix: Teruskan periode baca ke `loadQcFgLotStock`. Hitung saldo QC sesuai periode dengan pemisahan kind FG; jangan gunakan saldo lot terkini untuk semua periode. Tambahkan test lintas bulan sebelum receive dan sesudah handover.

## Frontend slice

Verdict: REVISE
Summary: [Certain] Diff FE `6e3914b9` masih memiliki dua celah: validasi jumlah bulat belum efektif dan dialog penerimaan belum menampilkan identitas FG.

Findings:
- id: F1
  severity: medium
  rule: BR6
  where: apps/web/src/features/qc/handover/components/handover-editor.tsx:218
  evidence: Pada lot FG, pengguna dapat mengetik 10.5 lalu menyimpan. `step="1"` tidak memvalidasi karena `QCForm` memakai `noValidate`; `CheckSchema` juga menerima pecahan. Request tetap dikirim, lalu backend menolak 422.
  fix: Validasi `Number.isInteger(qty)` untuk baris dengan destination_kind FG sebelum request. Tampilkan error pada field jumlah; pertahankan pecahan untuk RM.

- id: F2
  severity: medium
  rule: -
  where: docs/modules/qc/handover-to-fg/ui.md:9
  evidence: Baris dialog penerimaan ditandai implemented, tetapi `handover-receive-dialog.tsx:90-99` tetap menyebut penerimaan ke RM dan hanya menampilkan identitas RM. Saat menerima handover FG, petugas diminta mengonfirmasi identitas barang tanpa kode/nama FG yang akan diposting.
  fix: Sesuaikan dialog berdasarkan `handover.destination_kind`. Tampilkan kode/nama `item.fg` di setiap lot dan jelaskan perpindahan QC RM ke stok FG 1:1. Tambahkan pengujian dialog penerimaan FG.

## Dispositions

- BE F1: fixed. The count checks the resolved actual quantity; regression test for matches_sj on a fractional SJ.
- BE F2: fixed. `loadQcFgLotStock` takes the read month: lots received after the month are excluded, capped by the exact-month QC stock; regression test.
- FE F1: fixed. `fractionalFgRows` blocks a fractional FG quantity before the request; logic test.
- FE F2: fixed. The receive dialog names the FG warehouse and the paired FG per lot; UI test.
