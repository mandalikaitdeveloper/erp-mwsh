# CODE review fe r2 — forecast-model-switch-margin

- Reviewed commit: `7e2fcbaa1` (delta `3e61bb4b5..7e2fcbaa1 -- apps/web/ docs/reviews/`)
- Reviewer: codex (Orca 1.4.283), model `gpt-6.1-sol`, effort `medium`
- Review worktree: detached `msm-review` at `7e2fcbaa1`; `git status --short` empty before and after
- Builder: claude:sonnet (fe track)

Verdict: APPROVED
Summary: [Certain] Delta 3e61bb4b5..7e2fcbaa1 memperbaiki F1–F7 berdasarkan pemeriksaan kode. Tidak ditemukan cacat baru atau temuan high/medium terbuka.

Findings:
- Tidak ada.

Coverage:
- Memeriksa sembilan file delta, ui.md, plan, disposisi r1, katalog frontend, bagian DESIGN terkait, dan tes terdampak.
- F1 fixed: apps/web/src/features/forecast/rm/rm.queries.ts:81 menetapkan staleTime: 30_000. apps/web/src/test/forecast/rm/rm.queries.test.ts:140 memeriksa nilai tersebut.
- F2 fixed: apps/web/src/features/forecast/settings/components/engine-settings-section.tsx:338 memakai InputForm di dalam FormProvider. Controller meneruskan name, ref, dan onBlur melalui apps/web/src/components/ui/form/input.tsx:39–53.
- Konversi margin: InputForm memanggil onChange(Number(val)) sebelum callback tambahan (form/input.tsx:65–70). Nilai 0 tetap angka 0. Field kosong ditimpa menjadi undefined sebelum form.trigger pada engine-settings-section.tsx:356–364.
- Payload tetap selalu menyertakan margin melalui fallback nilai tersimpan atau default pada global-settings-panel.tsx:220–224. Pesan Indonesia tersedia pada engine-settings-section.tsx:348–354; pemetaan API tetap melalui handleApiFormError pada global-settings-panel.tsx:239.
- F3 fixed: model-history-dialog.tsx:34–36 memisahkan nama dan MAPE memakai justify-between, text-right, dan tabular-nums.
- F4 fixed: model-history-dialog.tsx:85 menjelaskan pilihan Auto maupun manual.
- F5 fixed: tujuh label berpindah ke model-history.labels.ts:3, dengan Record<ForecastModelDecisionReasonDTO, string>.
- F6 fixed: model-history-dialog.tsx:29, :41, dan :67 mendeklarasikan tipe props bernama.
- F7 fixed: model-history-dialog.tsx:51 memakai formatQuantity. MAPE dan ambang memakai helper formatPercent baru pada apps/web/src/lib/utils/index.ts:68.
- formatPercent mempertahankan satuan persen masukan, memakai id-ID, memberikan dua desimal, dan menangani null/undefined/NaN. Tes baru mencakup pemisah ribuan serta parameter desimal 0 dan 1.
- formatQuantity dan formatter lama tidak diubah. Formatter bernama sama pada outlet/safety-stock dan history-snapshot-diff tetap memakai definisi lokalnya.
- Tes form existing mencakup nilai tersimpan, default, nilai 0, field tersembunyi, penolakan negatif, dan error 422. Tes dialog mencakup ketujuh alasan, pilihan manual, MAPE null, dan format dua desimal.
- Tidak ada perubahan pada mutasi, otorisasi, transport, idempotency, atau request per baris dalam delta. F8 tidak dibuka kembali.

Limitations: Tidak menjalankan tes, gate, atau browser sesuai instruksi. Bukti hasil author tidak diverifikasi ulang. Fokus keyboard, layout, dan urutan event dinilai statis. Tes baru cache memeriksa opsi, bukan simulasi buka ulang setelah 30 detik. Tes form existing belum mencakup field margin yang dikosongkan atau fokus otomatis secara eksplisit.

## Dispositions (orchestrator, 2026-11-30)

No findings. The fe track CODE loop closes at `7e2fcbaa1`.
