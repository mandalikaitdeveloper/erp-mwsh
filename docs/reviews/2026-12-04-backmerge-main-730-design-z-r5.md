# DESIGN review — back-merge main #730 into staging, slice z, round 5 (scope-limited)

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04)
Reviewed commit: 45b5393e2 (plan delta b1ce389eb..45b5393e2)
Prompt: /tmp/skills-compaction/bm-prompt-z-r5.txt

## Reviewer output

Verdict: REVISE
Summary: **[Certain]** SHA, verdict, dan jumlah disposisi r1–r4 cocok dengan catatan review. Ledger perlu membedakan hasil review dari status proses dan mencatat alasan penolakan r3 secara akurat.

Findings:

- id: F1
  severity: medium
  rule: Flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:58
  problem: Baris 58–61 mengisi `Exit` dengan `0`, termasuk saat verdict `REVISE`. Flow §7 meminta verdict, SHA yang ditinjau, dan jumlah temuan high atau medium yang masih terbuka. Kolom `Evidence` juga memakai pola nama dan elipsis untuk beberapa catatan.
  fix: Gunakan `review-DESIGN` di `Stage` dan `r1`–`r4` di `Task`. Isi `Exit` sesuai Flow §7. Cantumkan path lengkap setiap catatan di `Evidence`.
- id: F2
  severity: medium
  rule: Flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:63
  problem: Jumlah 46 benar, tetapi `text unchanged from a parent` memberi satu alasan untuk semua penolakan. Catatan r3 baris 39 menyebut konflik L392 yang sudah ada. Baris 41 menyebut struktur kalimat yang sama dan batas ukuran `AGENTS.md`. Delta r3 menunjukkan teks kalimat itu berubah.
  fix: Pertahankan jumlah 46 dan rujuk alasan dalam catatan r1–r3. Jika alasan r3 diringkas, bedakan konflik L392 dari batas ukuran `AGENTS.md`.
- id: F3
  severity: low
  rule: Plan mini template §Record
  location: docs/plans/2026-12-04-backmerge-main-730.md:67
  problem: Baris `Fast` hanya menunjuk ke ledger. Template plan mini baris 52 dan `docs/qa/README.md:13` meminta hasil verifikasi di `## Record`.
  fix: Cantumkan SHA `b1ce389eb` dan hasil pemeriksaan dari baris `verify` di `## Record`.
- id: F4
  severity: low
  rule: Writing standard §5
  location: docs/plans/2026-12-04-backmerge-main-730.md:71
  problem: `Each accepted finding was a one-step port slip` memakai istilah yang kabur dan memperluas alasan r1 ke seluruh ronde. Catatan r3 baris 40 dan 43 mencatat penghapusan syarat `text[]` yang ditambahkan saat perbaikan r2. Frasa `the AGENTS.md budget overflow is L421` juga tidak menyebut pemeriksaan yang ditetapkan L421.
  fix: Batasi alasan kesalahan pemindahan aturan pada r1. Jelaskan penghapusan syarat `text[]` secara terpisah. Tulis bahwa L421 menetapkan `check:workflow` setelah back-merge yang mengubah `AGENTS.md` di kedua cabang.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed: review rows use `review-DESIGN`, `r1`–`r4`, the verdict with the reviewed SHA and the high/medium counts in `Exit`, and full record paths |
| F2 | fixed: the self-review QA row names the three reasons and points to the r1–r3 records |
| F3 | fixed: `## Record` holds the verify results at b1ce389eb |
| F4 | fixed: the Lessons line separates the r1 port gaps, the r3 revert, and the L421 check |

Review cap: this is round 5 of 5 (flow §7). The fix commit changes only this plan's ledger rows and `## Record`.
