# CODE review r5 (extra round, r4 fix diff): print popup on low-spec PCs

Reviewed commit: `7d97bc7b48b8f9e73f930e305108eb039dd22f80` (fix diff `7bda4bfe..7d97bc7b`)
Reviewer: Codex CLI 0.164.0, `gpt-6.1-sol`, effort high (`codex exec -s read-only`), new session
Scope: verification of r4 F5 and F6, and r3 F2; the user approved this round over the cap
Earlier record: `docs/reviews/2026-10-28-print-popup-low-spec-render-code-branch-r4.md`

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] F5, F6, dan r3 F2 tertutup berdasarkan kode dan tes regresi. Tidak ditemukan temuan high atau medium pada diff perbaikan. Ada satu ketidaksesuaian dokumentasi low.

Findings:
- id: F7
  severity: low
  rule: plan N7
  path: docs/plans/2026-10-28-print-popup-low-spec-render.md:198
  evidence: "[Certain] Catatan menyatakan kembali ke ERP dalam 1,5 detik masih menghasilkan blocked. Jika blur sudah tertangkap, print-host.ts:32 menetapkan opened=true secara permanen. Fokus kembali tidak meresetnya; pemeriksaan pada :44 tidak menghasilkan blocked."
  fix: "Hapus batas tersebut atau jelaskan kondisi ketika kehilangan fokus tidak teramati. Riwayat blur yang tertangkap tetap mempertahankan proses cetak."

Closure:
- F5: closed — `apps/web/src/features/forecast/components/print-host.ts:28` dan `:32` mempertahankan riwayat kehilangan fokus. Tes `apps/web/src/test/forecast/components/print-host.test.ts:150`, “prints a slow print window that took the focus while the ERP tab stayed visible (CODE r4 F5)”, memeriksa `ready` pada detik ketiga dan pengiriman laporan.
- F6: closed — `docs/plans/2026-10-28-print-popup-low-spec-render.md:157` sekarang memakai kriteria riwayat yang sama dengan N7 pada `:191`. Tes “reports a blocked popup when the ERP tab stays visible for 1.5 s” pada `apps/web/src/test/forecast/components/print-host.test.ts:113` memeriksa hasil blocked dengan fokus awal true.
- r3 F2: closed — riwayat hidden tetap tersimpan pada `apps/web/src/features/forecast/components/print-host.ts:30`. Tes “prints a slow print tab after the user went back to the ERP tab before 1.5 s (CODE r3 F2)” pada `apps/web/src/test/forecast/components/print-host.test.ts:133` tetap mencakup hidden → visible → ready.

Coverage: Seluruh diff, semua berkas kode dan tes berubah, N2/N7, referensi skill, security evidence, dan UIT diperiksa. Katalog frontend dan testing policy diterapkan. Nilai visibility/focus awal dibaca setelah `window.open` dan pemanggilan `load`, masih dalam click task sebelum await pertama. Kedua listener dipasang sinkron dan dilepas oleh `stop()` saat ready atau timer 1,5 detik selesai. Ready yang diproses lebih dahulu membatalkan pemeriksaan; keputusan blocked menutup channel. Tidak ditemukan regresi baru di luar keterbatasan heuristik yang disepakati. Keputusan pengguna tentang r3 F3 tetap dipertahankan.

Limitations: Tes, gate, dan browser tidak dijalankan. Bukti RED/GREEN dan browser berasal dari catatan builder. Cleanup listener, visibility awal hidden, dan urutan task tepat pada batas 1,5 detik tidak memiliki tes langsung. Tidak ada berkas diubah.
## Dispositions

| Finding | Severity | Disposition |
|---|---|---|
| F7 | low | Accepted, left open on purpose. A plan edit after this approval would void it (`.agents/prompt-review.md` rule 4); the merge rule blocks only open high and medium findings. Correction of plan N7 "Known limit": a blur that the ERP tab sees keeps the print even when the user clicks back within 1.5 s. The only remaining false "blocked" is a print window that opens without hiding the ERP tab and without taking the focus. Fix the plan text in the next change to this module (follow-up session `print-host-migration`) |

The CODE review gate is closed on `7d97bc7b`. Later commits on this branch add only review records
and plan ledger rows.
