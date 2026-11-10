# Forecast FG safety stock — whole-feature CODE review r2

scope: fix-only (Bug tier)

Date: 2026-11-10
Stage: CODE
Reviewed commit: 9ffb7942 (branch `bugfix/forecast-fg-safety-review-fixes`, base `cf838daa`)
Author: Claude Code (`claude-fable-5-2`)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only`, new session per run
Target: `git diff cf838daa 9ffb7942`, the bug report (two bugs, `bug-fix` §8 format), and the round 1
record `2026-11-10-forecast-fg-safety-full-code-branch-r1.md`.

## First run: BLOCKED (author-side cause)

The first run answered `BLOCKED` with no code finding: it could not find the round 1 record. The
author had switched the worktree to a docs branch after the launch, and the prompt named the record
by its repository path. A `BLOCKED` reply with zero findings is unread (L004). The author copied the
record from its commit (`git show d2cba088:<path>`) to `/tmp/fg-safety/full-code-branch-r1.md`, named
that copy in the prompt, and ran the round again. Lesson L099.

First reply (verbatim):

```text
Verdict: BLOCKED
Summary: **[Certain]** Saya tidak menemukan masalah high atau medium pada diff yang diperiksa. Saya tidak dapat memastikan penutupan empat temuan karena catatan putaran 1 yang ditunjuk tidak tersedia pada `9ffb7942` maupun di direktori `docs/reviews`.

Findings:
- Tidak ada temuan kode terbuka dalam cakupan yang diperiksa.

Coverage: Membaca `AGENTS.md`, laporan bug, diff tersimpan, seluruh berkas yang berubah, Implementation record modul, dan checklist backend/frontend code review serta security review. Memeriksa daftar default RM master, Recommendation, legacy table export, Recipe BOM dan materials; jalur laporan dan ekspor; pembaca horizon Forecast FG, loader, pembuat laporan, run dialog, Others, dan tautan terkait. Hook Forecast FG mengabaikan `search.horizon`; loader memasok horizon pengaturan bersama; pembuat laporan memakai nilai hook. `QueryForecastSchema` masih menerima horizon untuk API dan validasi route, tetapi jalur halaman web yang diperiksa menggantinya dengan nilai pengaturan. Tes Januari memeriksa Sales M−1 lintas tahun, pembulatan, histori, detail, dan sort. Tes Others memeriksa penambahan Gudang sebelum alokasi stok serta pemisahan tab Others. Kedua tes tampak menguji aturan yang dinyatakan.

Limitations: `docs/reviews/2026-11-10-forecast-fg-safety-full-code-branch-r1.md` tidak ditemukan di working tree atau commit `9ffb7942`; karena itu saya tidak bisa mencocokkan disposisi tepat untuk `be-fg F1`, `fe-rm F1/F2`, dan `tests-api F1`. Tes dan gate tidak dijalankan sesuai instruksi.
```

## Second run — reply (verbatim)

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium yang terbuka. Kedua bug punya tes yang mereproduksi gejalanya, dan perbaikannya menangani akar masalah. Bukti keamanan backend dan frontend mencakup diff; saya tidak menjalankan tes atau gate.

Findings:
- none

Coverage: Membaca `AGENTS.md`, laporan bug, diff `cf838daa..9ffb7942`, seluruh berkas yang berubah, implementation record, disposisi putaran 1, serta checklist backend/frontend code review dan security review. Temuan be-fg F1 tertutup: kedua daftar default laporan RM menghapus kolom outlet dan total; tes memeriksa laporan master tanpa `columns`, daftar Recommendation, ekspor tabel lama yang memakai daftar bersama, serta permintaan eksplisit atas key lama. Fe-rm F1 tertutup: hook Forecast FG memakai horizon bersama atau default 4; route loader mengesampingkan horizon URL, pembuat laporan dan parameter CSV menerima nilai dari hook, dan dialog run memakai form terpisah. Forecast Others tetap membaca horizon URL; tautan `?horizon=` yang ditemukan menuju Recipe BOM dan tetap sesuai perilakunya. Untuk horizon valid, `QueryForecastSchema` masih menerima URL tersebut, tetapi nilainya tidak mengubah periode Forecast FG yang ditampilkan atau dikirim laporan/ekspor. Default Recipe BOM dan CSV Recipe BOM tidak memuat kolom safety stock; pemeriksaan materials dan ekspor RM lama tidak menemukan daftar default lain yang menampilkan kolom outlet/total. Fe-rm F2 tertutup lewat koreksi komentar; tests-api F1 tertutup lewat asersi prasyarat permission. Tes Januari memeriksa Sales Desember tahun sebelumnya, pembulatan Gudang, list/detail, dan sort. Tes Others memeriksa Gudang dari Sales M−1, penambahan M1 sebelum alokasi stok, dan pemisahan dari daftar reguler.

Limitations: Tes, gate, database, dan browser tidak dijalankan sesuai instruksi. Penilaian tes dan dampak UI didasarkan pada pembacaan statis kode dan diff.
```

## Dispositions

No finding. The four findings of round 1 (`be-fg` F1, `fe-rm` F1, `fe-rm` F2, `tests-api` F1) are closed
by `9ffb7942`. Verdict of the round: APPROVED (0 high, 0 medium, 0 low).
