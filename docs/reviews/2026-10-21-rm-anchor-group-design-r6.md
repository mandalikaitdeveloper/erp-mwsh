# DESIGN review r6 — forecast anchor groups (scope change)

- Reviewed commit: `95b07f14728932ef96bd1cd8000521fe8d9df8fb`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium (user choice 2026-10-21), `codex exec -s read-only`
- Author: claude:claude-opus-5-5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Desain `95b07f14728932ef96bd1cd8000521fe8d9df8fb` masih memiliki dua celah medium pada eligibility RM_ENGINE dan alokasi Open PO. AC1 benar: `562500 ÷ 256 = 2197,265625` lembar; `21,97265625` pack; `784,737723… KG`. Penghapusan OUTLET_USAGE, override satu arah, dan aturan stok member sudah tercatat.

Findings:

- id: F6
  severity: medium
  rule: S12
  path: docs/modules/forecast/anchor-group/flow.md:48
  evidence: Pengecualian eligibility anchor tanpa resep masih dibatasi “Active mode”, juga pada README BR11. Namun `rm-planning.scope.shared.ts:144` menerapkan syarat resep ketika `input.activeMode || input.group !== undefined`. Skenario: RM_ENGINE, `group=TESTER`, anchor tanpa baris resep, satu member ACTIVE dengan demand positif. Syarat resep tetap berlaku karena group terisi; pengecualian desain hanya mencakup mode aktif. Anchor dapat hilang dari tab dan export meskipun BR7 menjanjikan kebutuhan grup pada kedua mode.
  fix: Perluas aturan eligibility anchor secara eksplisit ke kedua mode. Tambahkan AC6 untuk RM_ENGINE, termasuk list, count, search, sort, report, dan export.

- id: F26
  severity: medium
  rule: S12
  path: docs/modules/forecast/anchor-group/flow.md:30
  evidence: Desain memakai Open PO “of the same read”, tetapi baris 32 membatasinya ke `open_po_months` TESTER. Kode saat ini menjumlahkan seluruh outstanding PO tanpa filter periode (`rm-forecast.read.shared.ts:58–72`); `calculatePlanning` mengurangi total tersebut (`rm-planning.read.shared.ts:82–93`). Skenario: demand member 232 PCS, yield 232, stok/safety nol, horizon PO satu bulan, PO 232 PCS di luar horizon. Recommendation member menjadi nol melalui total lama, tetapi alokasi terbatas horizon menghasilkan kebutuhan anchor satu lembar.
  fix: Tetapkan satu definisi Open PO untuk recommendation member dan konversi anchor. Jika memakai horizon, jelaskan tanggal acuan, perlakuan PO historis, serta pembatasan yang sama pada kedua cabang. Tambahkan AC untuk PO di luar horizon.

- id: F27
  severity: low
  rule: H06
  path: docs/modules/forecast/anchor-group/api.md:21
  evidence: Daftar endpoint terdampak tidak mencakup `GET /forecast/rm/:rm_slug`. Endpoint tersebut juga menghasilkan planning overlay, tetapi pada RM_ENGINE mewajibkan hasil run (`rm-forecast.read.shared.ts:640–645`) dan memilih forecast engine (`:724–750`). BR7 menyatakan forecast engine grup tidak dibaca, sementara AC8 mempertahankan history. Batas antara detail planning dan history belum dinyatakan.
  fix: Nyatakan apakah detail mengikuti proyeksi grup atau tetap menjadi tampilan engine. Catat pengecualiannya pada BR7/API, atau tambahkan endpoint detail sebagai caller terdampak beserta AC.

Coverage: Keenam dokumen target dibaca penuh; review ronde 1–5 dan disposisinya diperiksa. Perbaikan terdahulu mencakup BR5/BR5b, fallback invalid, unit stok FG, safety/horizon, backfill ambigu, permission, overflow, pagination, serta metode report. BR8 dan BR10 diperlakukan sebagai keputusan pengguna.


## Dispositions

- F6 accepted: the anchor exception applies whenever the recipe filter applies (`activeMode || group`, `rm-planning.scope.shared.ts:144`), in both modes. AC6 covers `RM_ENGINE`.
- F26 accepted: one Open PO definition. Step F uses the same total outstanding open PO of the member RM that its recommendation subtracts (`fetchOpenPoQuantityMap`, `rm-forecast.read.shared.ts:52-72`), without a period filter. `open_po_months` stays a display setting, as today.
- F27 accepted: the detail `GET /forecast/rm/:rm_slug` follows the group projection for group RM in both modes and does not require an RM run for them. Its engine history block stays as today.
