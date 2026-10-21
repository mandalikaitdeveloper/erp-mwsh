# CODE review A1+A2 r2 — forecast anchor groups

- Reviewed commit: `a729f08d`
- Reviewer: codex-cli 0.163.0, `gpt-6.1-sol`, effort low, read-only (round 2 of 2)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Review untuk a729f08d07bbfb72e2a868bb200083526b71003b. D1–D2 tertutup; fix D3 menimbulkan ketidakcocokan pasti pada component test. Tidak ditemukan high atau medium lain pada jalur perhitungan yang diperiksa.

Findings:
- id: D4
  severity: medium
  rule: FQ01, AC13
  path: apps/web/src/test/forecast/settings/components/anchor-group-form-dialog.test.tsx:128
  evidence: Assertion exact masih mencari `1 lembar = 0,357142857 · 1 pack = 35,714285714`. Formatter setelah fix D3 menghasilkan `1 lembar = 0,357142857 satuan stok RM · 1 pack = 35,714285714 satuan stok RM`. Komponen memakai formatter nyata, tanpa mock. Assertion tidak cocok; laporan UI green belum membuktikan kondisi setelah fix tersebut.
  fix: Perbarui expected text sesuai tampilan baru. Jalankan kembali component test dan suite settings UI pada SHA hasil perbaikan.

- id: D3
  severity: low
  rule: AC13
  path: apps/web/src/features/forecast/settings/anchor-group-form.schema.ts:135
  evidence: Formatter proyek sudah dipakai, tetapi preview dan minimum beli memakai satuan generik “satuan stok RM”. AC13 meminta satuan aktual, misalnya KG.
  fix: Teruskan UOM anchor melalui kontrak lalu tampilkan pada preview dan minimum beli.

Coverage: Diff A1/A2 tersimpan dan fix diff; kedua migrasi beserta backfill/CHECK; Prisma/shared contract; BOM gross khusus member; penjumlahan stok sekali; anchor stock; safety rounding dan outlet safety; urutan anchor; jalur RM_ENGINE/non-group; form reference/null; kolom TESTER; overflow CSS; tes terkait D1–D3, AC2–AC4e, AC12–AC14. Pemeriksaan statis tidak menemukan `any`, pelanggaran layer, N+1, atau perubahan transaksi baru pada fix diff.

Limitations: Tanpa tes, gates, browser, Git, atau perubahan file. Hasil runtime berasal dari orchestrator. Identitas SHA terhadap working tree tidak diverifikasi mandiri. Overflow layout hanya diperiksa statis. `RTK.md` tidak ditemukan.
## Dispositions

- D4 accepted (medium): fixed in `f0d0afe0` (test text only). Verified by the orchestrator: the test failed on `a729f08d` (1 of 13) and the settings UI suite passes 195/195 after the fix. Cap reached; no third review round (Standard cap 2, user 2026-10-21).
- D3 accepted risk (low): the unit shows as \"satuan stok RM\". Follow-up: a `uom` field on the planning row and the group items in `@erp/shared`.
