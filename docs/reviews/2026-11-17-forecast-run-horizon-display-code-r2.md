# Review: forecast run horizon display — CODE round 2

- Stage: CODE (Standard, whole branch), delta from `ba5268083`
- Reviewer: codex:gpt-6.1-sol, effort high, `codex exec -s read-only`
- Reviewed commit: `583645199`
- Verdict: REVISE (F1, F2 closed; F3 incomplete)

## Reviewer reply

```text
Summary: [Certain] F1 dan F2 sudah diperbaiki. F3 belum lengkap: pemilihan ulang masih diabaikan ketika horizon URL sama dengan shared horizon.

Findings:
- id: F3
  severity: medium
  rule: BR23, AC21
  path: apps/web/src/features/forecast/components/index.tsx:258
  evidence: Sentinel hanya digunakan ketika `table.horizon !== setting.fg_horizon_months`. Dengan URL `horizon=3` dan shared horizon 3, memilih “3 Bulan” tetap tidak memanggil `onValueChange`. PUT dan `clearHorizon` tidak berjalan. Override bertahan, sehingga perubahan shared horizon berikutnya tidak diikuti tabel. Tes baru pada `forecast-list.test.tsx:277` hanya mencakup nilai berbeda, yaitu URL 3 dan shared 4.
  fix: Gunakan keberadaan override URL sebagai kondisi sentinel, termasuk ketika nilainya sama dengan shared horizon. Tambahkan tes pemilihan ulang melalui pointer dan keyboard. Pastikan override dihapus hanya setelah penyimpanan berhasil.

Coverage: Delta putaran 2, disposisi F1–F3, konteks perubahan komponen dan hook, empat tes baru, primitive Select, serta identitas job backend.

Limitations: Review statis tanpa perubahan berkas. Tes, gates, dan browser tidak dijalankan sesuai instruksi. Hasil verifikasi penulis tidak diverifikasi ulang.```

## Dispositions

| ID | Severity | Disposition | Fix |
|---|---|---|---|
| F3 (r2) | medium | accepted: the r1 sentinel compared the URL horizon with the shared one; a URL horizon equal to the shared value still blocked the re-pick | Table state exposes `hasUrlHorizon`; the Horizon select uses the sentinel whenever the URL has a horizon. Tests "a holder can re-pick a URL horizon equal to the shared one…" and "without a URL horizon, re-picking…" failed first |

The review cap (2) is reached. One scope-limited round on the fix diff follows (`orchestrator/references/review-loop.md` step 7).
Candidate lessons: none (same finding, incomplete first fix).
