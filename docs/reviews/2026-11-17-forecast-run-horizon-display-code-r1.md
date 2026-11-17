# Review: forecast run horizon display — CODE round 1

- Stage: CODE (Standard, whole branch)
- Reviewer: codex:gpt-6.1-sol, effort high, `codex exec -s read-only`
- Reviewed commit: `ba5268083`
- Verdict: REVISE (3 medium)

## Reviewer reply

```text
Summary: [Certain] Ditemukan tiga masalah medium. Identitas job global digunakan ulang, sehingga pembaruan tabel dapat terlewat atau terjadi sebelum run selesai.

Findings:

- id: F1
  severity: medium
  rule: BR21, AC18, FQ01
  path: apps/web/src/features/forecast/components/run-dialog.tsx:99
  evidence: Guard `reportedJobId.current === jobId` tidak direset oleh `clearJob`. Backend selalu memakai `"forecast-run-global"` untuk run global (`apps/api/src/modules/application/forecast/run/queue/run.queue.ts:7,39`). Setelah run global horizon 3 selesai, run global horizon 5 berikutnya selalu ditolak guard tersebut. Tabel tetap memakai horizon sebelumnya. Tes baru tidak menjalankan dua run global berurutan pada instance yang sama.
  fix: Gunakan identitas submission untuk guard, bukan hanya jobId. Tambahkan tes dua run global dengan jobId sama dan parameter berbeda.

- id: F2
  severity: medium
  rule: BR21, AC19, FD05
  path: apps/web/src/features/forecast/components/run-dialog.tsx:102
  evidence: Efek menganggap cached `completed` sebagai keberhasilan submission terbaru. Selesaikan run global, tinggalkan halaman, lalu kembali dalam lima menit dan jalankan run baru. Ref kembali kosong, tetapi cache status masih menggunakan jobId global yang sama. `forecast.queries.ts:43` menghentikan polling pada `completed`; `lib/query.ts:15` menetapkan staleTime 15 menit. Callback langsung memakai `variables` baru meskipun run tersebut masih berjalan atau akhirnya gagal.
  fix: Bersihkan status terminal lama sebelum mengamati submission baru. Pastikan completion berasal dari submission aktif. Tambahkan tes dengan cache `completed` lama, kemudian run baru berstatus queued dan failed.

- id: F3
  severity: medium
  rule: BR23
  path: apps/web/src/features/forecast/components/index.tsx:258
  evidence: Dengan URL horizon 3 dan shared horizon 4, pilih kembali “3 Bulan” untuk menyimpan shared horizon 3. Tidak ada PUT dan URL tetap memiliki override. Select dikontrol oleh `table.horizon`; Radix hanya memanggil `onValueChange` ketika nilai berbeda (`react-use-controllable-state/dist/index.mjs:40`). Tes hanya memilih nilai berbeda, yaitu 6.
  fix: Tangani pemilihan ulang nilai aktif ketika override URL tersedia. Simpan shared horizon sekali, lalu hapus override setelah sukses. Tambahkan tes pointer dan keyboard.

Coverage: Seluruh sepuluh file berubah dibaca lengkap, termasuk lima file tes. Pemeriksaan mencakup README BR18, BR21–BR23, AC15–AC22, AB7, SOP decisions; bagian UI/flow terkait; T6–T8, N1–N2, ledger; serta security evidence. Katalog FA/FT/FD/FF/FU/FS/FQ, docs/DESIGN.md, dan testing-policy diterapkan. Diperiksa juga pergantian toolbar/row, variables setelah clearJob, dialog tertutup, StrictMode, perubahan prop horizon, callback clearHorizon, query key loader/tabel, konsumen normalizeForecastQuery/search.horizon/route id, serta penerusan horizon ke CSV/print. Idempotency FS10: tidak ditemukan pelanggaran baru; schema run tidak memiliki idempotency_key. Race conditions: F2; updater router memakai prev sesuai L163. N+1 FD06: tidak ditemukan panggilan per baris.

Limitations: Review statis tanpa perubahan berkas. Tes, gates, dan browser tidak dijalankan sesuai instruksi. Hasil verifikasi penulis, termasuk asal 32 error typecheck, tidak diverifikasi ulang.```

## Dispositions

| ID | Severity | Disposition | Fix |
|---|---|---|---|
| F1 | medium | accepted (confirmed: `run.queue.ts:7,39-41` reuses `forecast-run-global`) | `run-dialog.tsx` keys the report on `jobId` + mutation `submittedAt`; test "a second global run under the same job id…" failed first (1 of 2 calls) |
| F2 | medium | accepted (confirmed: `forecast.queries.ts` stops polling on a terminal state; 15-minute staleTime). Also fixes the pre-existing stale "completed" display of a second global run | `useActionRunForecast` removes the cached status of the returned job id; tests in `run-dialog.test.tsx` and `use.forecast.test.tsx` failed first |
| F3 | medium | accepted (Radix Select fires `onValueChange` only on change) | The Horizon select gets a value no item has while the URL horizon differs from the shared one, and shows the text through `SelectValue` children; test "a holder can save the URL horizon itself…" failed first |

Candidate lessons: F1/F2 → L175 (written). F3: no lesson (one-off).
