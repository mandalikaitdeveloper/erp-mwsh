# CODE review r2 (delta after the merges) — Purchase Payment month filter

Reviewed commit: `537763254` · Reviewer: Codex CLI 0.179.0, `gpt-6.1-sol`, effort high

Verdict: APPROVED

Summary: [Certain] Tidak ada temuan high atau medium. Resolusi konflik mempertahankan seluruh baris lesson tanpa ID ganda atau penanda konflik; satu referensi lama masih tertinggal.

Findings:

- **id:** F1
  **severity:** low
  **rule:** Pemeriksaan 2 — konsistensi penomoran MonthPicker.
  **path:line:** [docs/plans/2026-12-31-stock-opname-start-fixed-date.md:67](../plans/2026-12-31-stock-opname-start-fixed-date.md)
  **evidence:** Catatan aktif masih menyatakan `L698 and L699 are in PR #1241`. Setelah merge, lesson MonthPicker menjadi L701. L698 sekarang menunjuk lesson container query dari staging.
  **fix:** Ganti L698 menjadi L701 pada catatan tersebut.

Coverage: Seluruh delta A–C; POLICY item 3; kedua plan; indeks lesson; L698–L701; perubahan kedua skill; laporan dan panduan QA; rekaman CODE branch serta QA final terkait. Referensi L698/L701 ditelusuri. Ledger dan perubahan QA sesuai rekaman review. Tidak ditemukan secret, nama supplier nyata, atau angka bisnis nyata dalam tambahan delta.

Limitations: Review statis pada `537763254`. Tidak mengubah berkas atau menjalankan git, tes, maupun gate. Kesamaan diff aplikasi dan status CI mengikuti informasi pengguna; kode yang sudah disetujui tidak ditinjau ulang.

## Disposition

- F1 (low): accepted as is. L698 in that record means the MonthPicker lesson, now L701. A change of the plan text needs a new
  review round (`POLICY.md` → Manual merge rule, item 3), so this record and the ledger give the new number.
- Code: `git patch-id --verbatim` of the PR diff under `apps/` and `packages/` equals the approved diff of each job.
