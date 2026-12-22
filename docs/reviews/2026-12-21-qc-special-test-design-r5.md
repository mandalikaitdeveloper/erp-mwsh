# Review — qc special test, DESIGN r5

- Reviewed SHA: a17973a9c (delta from e54c486a5)
- Reviewer: codex (Orca 1.4.314, Codex 0.179.0), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Author: claude-opus-5-5 (this session)
- Verdict: APPROVED (1 low)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Ketiga temuan r4 sudah diperbaiki dan tersisa satu catatan ringan tentang pemuatan ulang setelah penolakan pasti.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/qc/special-test/ui.md:190–205
  evidence: [Certain] Delta menghapus instruksi muat ulang setelah STALE_VERSION dan QC_SPECIAL_SAMPLE_LOT_DECIDED (e54c486a5, ui.md:193,198). [Likely] Jika lot diputuskan sesudah detail dibuka, Balik bisa tetap aktif setelah 409 karena useQCRefusal hanya memanggil show (use.qc-command.ts:91–95).
  fix: Pulihkan instruksi muat ulang detail setelah kedua penolakan pasti agar tanda default dan status Balik mengikuti data terbaru.

Fixed check: F1 fixed (tiga kode pascareplay, 429 dan IDEMPOTENCY_CONFLICT mempertahankan kunci serta isi permintaan) | F2 fixed (replay A setelah B tetap menampilkan B dari special_default_slug terbaru) | F3 fixed (useQCCommand milik halaman, isCurrent, alasan, versi dan kunci tetap selama hasil belum pasti)
Coverage: [Certain] HEAD a17973a9c, delta tersimpan identik dengan git diff e54c486a5..a17973a9c, ui.md:124,142,190–205, disposisi r4, kontrak detail terkait, use.issue.ts, use.qc-command.ts, use.sampling-standard.ts, ADR 0015, B5, S11, D12–D14, FD05, FS10, FS12, FQ08, DS-M07 dan kebijakan pengujian
Limitations: Tinjauan statis delta DESIGN saja sesuai tugas, tanpa pengujian, gate atau verifikasi implementasi

## Dispositions

| Finding | Disposition |
|---|---|
| F1 (low) | accepted — ui.md States: the page reloads the detail after a definite refusal of `set-special-default` and of "Balik". Two sentences; no further round (low only, flow §7) |

DESIGN review closed: APPROVED in round 5 of 5.
