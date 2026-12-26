# CODE review r3 — check-positions batch API

- Reviewed commit: 4fac171041
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only` (`CODEX_HOME=~/.codex`), check of the round 2 fixes
- Verdict: REVISE (2 medium)
- Round: 3

## Slice S

Verdict: REVISE
Summary: [Certain] Delta `4fac171041` memperbaiki dua contoh dari CP2-F1 dan memperbarui plan. Dua bentuk respons GitHub yang tidak valid masih dapat memicu fallback otorisasi.

Findings:
- id: CP3-F1
  severity: medium
  rule: docs/team.md → Position guard
  path: scripts/check-positions.ts:212
  evidence: `hasSignatureData` menerima `author: {}` dan `committer: {}` meski `verified: true`. Baris 307–313 menghasilkan atribusi `undefined`. Baris 172–175 lalu memakai penulis PR dan pusher. Gate dapat lulus jika keduanya memiliki posisi yang sesuai.
  fix: Terima `null` atau objek dengan `login` berupa string yang tidak kosong. Tolak bentuk lain sebelum menentukan atribusi.
- id: CP3-F2
  severity: medium
  rule: docs/team.md → Position guard
  path: scripts/check-positions.ts:417
  evidence: `toListAnswer` meneruskan body lookup `{items: []}`. `getAllPages` pada baris 383–388 menerimanya sebagai halaman internal yang kosong. Lookup yang salah bentuk itu dapat menghilangkan atribusi track PR dan memicu fallback.
  fix: Validasi bentuk JSON di `githubGet` sebelum membentuk `ListPage`. Wajibkan array untuk lookup PR dan objek dengan array `commits` untuk compare.

Round 2 status:
CP2-F1 — partly fixed. `scripts/check-positions.ts:304` menolak entri berisi SHA saja. Tes pada `scripts/__tests__/check-positions.test.ts:765` mencakup penolakan `{commits: []}` dari lookup. CP3-F1 dan CP3-F2 menunjukkan celah yang tersisa.  
CP2-F2 — fixed. `docs/plans/2026-12-26-check-positions-batch-api.md:9` menjelaskan jumlah lookup per commit yang relevan. Baris 30 merujuk ke putaran yang memberi persetujuan.

Coverage: Saya memeriksa delta putaran 3, catatan putaran 2, perubahan plan, dan tes regresi. Saya menelusuri parsing respons, paginasi, urutan atribusi, fallback, dan exit CI.

Limitations: Review ini statis berdasarkan delta yang diberikan. Saya tidak menjalankan Git, `team:whoami`, atau tes. Hasil PR #1108 untuk 580 commit dalam 27 detik dengan 0 galat berasal dari laporan worker.
## Dispositions (orchestrator, ARC)

Both accepted. The old code accepted the same two malformed shapes (`detail?.author?.login` on `{}`, and `{items: []}` in `getAllPages`), so they are not a regression of this branch, but the fix is small and closes the gate: validate every GitHub answer shape before use.
