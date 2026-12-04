# CODE review fe r3 — item stock S7c2 (delta)

Reviewed commit: 1f152ac6d (delta git diff d70959eaf..1f152ac6d -- apps/web, 152 lines, 4 files)
Reviewer: Codex CLI gpt-6-luna, effort high, `codex exec -s read-only`, detached worktree item-stock-s7c2-review-fe (`git status` clean after)
Author: Claude Code (claude:sonnet)
Verdict: REVISE (1 medium). R3-F1 and R1-F1 of r2 confirmed fixed.

## Dispositions (orchestrator, 2026-12-04)

| Finding | Sev | Disposition |
|---|---|---|
| F1 drafts and reason survive a status change while the correction mode is closed | medium | accepted: clear drafts, row errors, and reason on a status change that ends the correction statuses, also with the mode closed; test after "Tutup" |

## Raw reply

Verdict: REVISE
Summary: **[Certain]** HEAD cocok dengan `1f152ac6d`. R3-F1 dan R1-F1 sudah diperbaiki, tetapi draf dan alasan koreksi tidak dibersihkan jika status berubah setelah mode koreksi ditutup.

Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/warehouse/stock-opname/components/detail/index.tsx:99
  evidence: Pembersihan saat status berubah hanya berjalan ketika `correctionMode` bernilai `true`. Setelah pengguna menekan “Tutup” pada hasil tak pasti, status bisa berubah saat mode tertutup; draf dan alasan tetap tersimpan, membuat `hasUnsaved` tetap aktif.
  fix: Bersihkan draf, kesalahan baris, dan alasan saat terdeteksi perubahan status yang mengakhiri mode koreksi, termasuk ketika mode sedang tertutup. Tambahkan tes untuk perubahan status setelah “Tutup”.

Coverage: Memverifikasi commit, disposisi R3-F1 dan R1-F1, lifecycle key/payload pada pengiriman ulang, serta pembersihan saat Buang, simpan, dan perubahan status dalam delta.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi.