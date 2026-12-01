# DESIGN review r4 — forecast-model-switch-margin

- Reviewed commit: `69eb3eb44` (delta `5ad9ca2db..69eb3eb44`)
- Reviewer: codex (Orca 1.4.283 worker `ctx_d37b7269dea6`), model `gpt-6.1-sol`, effort `high`
- Review worktree: detached `msm-review` at `69eb3eb44`; `git status --short` empty before and after
- Author: claude:claude-opus-5-5

Verdict: APPROVED
Summary: [Certain] F1 putaran 3 sudah diperbaiki pada desain. Delta tidak menambah temuan yang perlu diperbaiki.

Findings:
- Tidak ada.

Coverage: SHA awal dan akhir cocok dengan 69eb3eb44. Delta 5ad9ca2db..69eb3eb44 diperiksa pada README.md, data.md, dan flow.md. Dispositions putaran 3 dibaca. BR3 pada docs/modules/forecast/model-switch-margin/README.md:131, D-2 pada README.md:202, data.md:50–54, serta flow.md:50–58 memakai batas legacy yang sama: rm_forecasts.updated_at < forecast_settings.model_decisions_since.

F1 putaran 3: fixed. apps/api/prisma/schema.prisma:2495 menetapkan generated_in sebagai DateTime @db.Date, sedangkan :2499 menetapkan updated_at sebagai DateTime @updatedAt. Writer run pada apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:465–491 mengisi timestamp UTC saat insert dan update. Penelusuran rg atas rm_forecasts dan rMForecast di apps/api/src/modules menemukan writer lain pada rm-forecast.mutation.shared.ts:73,106,282,370,440,470. Operasi Prisma memakai @updatedAt; finalize dan reopen mengisi updated_at secara eksplisit pada :443 dan :473. Propagasi Others memakai helper yang sama. Reset menghapus baris, bukan memperbarui timestamp. Tidak ditemukan writer lain yang mempertahankan timestamp lama saat memperbarui baris.

Kedua kasus AC28 pada docs/modules/forecast/model-switch-margin/README.md:178 diperiksa. Migrasi 1 Desember 10:00 UTC dan penulisan FG aktif 11:00 UTC menghasilkan predicate false, sehingga THETA tidak menjadi model sebelumnya. Baris November yang terakhir ditulis 30 November menghasilkan predicate true, sehingga THETA menjadi model sebelumnya. Hilangnya kelayakan legacy setelah perubahan manual, rasio, finalize, atau reopen sesuai kebijakan last written pada README.md:202,258. Keputusan pengguna dalam Clarifications tidak dibuka kembali.

Limitations: Pemeriksaan statis tahap DESIGN terbatas pada delta dan bukti terkait. Implementasi predicate dan migrasi baru belum tersedia untuk diperiksa. ui.md dan api.md tidak berubah dalam delta dan tidak ditinjau ulang seluruhnya. Tes, gate, database, serta browser tidak dijalankan sesuai instruksi. Tidak ada file yang diubah.

## Dispositions (author, 2026-11-30)

No findings. The DESIGN loop closes at `69eb3eb44`.
