# CODE review — act-as, QA fix delta r1

Reviewed commit: cf5a8ae54 (branch feature/act-as)
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only` (new session)
Author: claude:sonnet worker
Target: delta `git diff 95338a14d..2702f0b19` (4 files): the fixes of QA finding Q2 (`docs/qa/2026-11-17-act-as.md`)

## Reviewer reply

Verdict: APPROVED
Summary: **[Certain]** `removeQueries` menghapus seluruh query target sebelum token berubah; tes integrasi memasang daftar target lebih dulu, lalu menjalankan start dengan urutan tersebut. **[Certain]** Status sesi juga dapat dibaca memakai act-as token; tidak ditemukan query own-session-only lain yang terpengaruh.

Findings:
- none

Coverage: Delta empat file: `use.act-as-session.ts`, `use.act-as.ts`, dan kedua tes terkait. Saya memeriksa Q2, Session behavior di `ui.md`, plan, QA report, query act-as, status API, serta pemanggil status dan target. Tes memeriksa token saat request dikirim dan mengizinkan GET tambahan memakai token sendiri.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Hasil browser setelah perbaikan berasal dari konteks yang Anda berikan; saya tidak mengulanginya.
## Dispositions

None: no findings. The QA fix delta is APPROVED (0 high, 0 medium open).
