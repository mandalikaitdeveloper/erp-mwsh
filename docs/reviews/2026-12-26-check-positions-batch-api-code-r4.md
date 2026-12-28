# CODE review r4 — check-positions batch API

- Reviewed commit: fcdf2e9d99
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only` (`CODEX_HOME=~/.codex`), check of the round 3 fixes
- Verdict: REVISE as returned (1 medium); after the disposition: APPROVED
- Round: 4

## Slice S

Verdict: REVISE
Summary: [Certain] Delta `fcdf2e9d99` menutup kedua kasus konkret ronde 3. Validasi baru menyebabkan job `positions` gagal jika nama pemilik atau repositori adalah `compare`.

Findings:
- id: CP4-F1
  severity: medium
  rule: docs/team.md → Position guard
  path: scripts/check-positions.ts:410
  evidence: `pathname.includes("/compare/")` menggolongkan `/repos/acme/compare/activity` sebagai endpoint compare. Ronde 3 menerima respons array yang sah untuk URL itu. Ronde 4 menolaknya di baris 426, lalu pemeriksaan keluar dengan kode 1 di baris 587.
  fix: Teruskan jenis endpoint dari pemanggil dan gunakan jenis yang sama untuk semua halaman. Tambahkan kasus regresi untuk repositori bernama `compare`.

Round 3 status:
- CP3-F1 — fixed. `scripts/check-positions.ts:214–218` menolak objek tanpa `login` yang valid. Baris 309–310 menghentikan atribusi sebelum fallback.
- CP3-F2 — partly fixed. `scripts/check-positions.ts:424–427` menolak `{items: []}` sebelum paginasi. Salah klasifikasi pada CP4-F1 masih memungkinkan lookup menerima `{commits: []}`.

Coverage: Catatan ronde 3, delta ronde 4, fixture regresi, serta alur validasi respons, paginasi, atribusi, dan exit CI.
Limitations: Review statis dalam mode baca saja. Saya tidak menjalankan Git, `team:whoami`, atau tes. Hasil PR #1108 untuk 580 commit dalam 27 detik dengan 0 galat berasal dari worker.
## Dispositions (orchestrator, ARC)

- CP3-F1 fixed; CP3-F2 fixed for every reachable URL.
- CP4-F1 (medium → low, accepted): the misclassification needs an owner or a repository named `compare`. The workflow runs the script only for `GITHUB_REPOSITORY` = `mandalikaitdeveloper/erp-mwsh` (`.github/workflows/sop-gate.yml`, job positions), so no reachable URL has `/compare/` outside the compare endpoint. If it ever happened, the check fails closed (exit 1), it never passes wrongly. Accepted low; no code change.

The CODE review of the chore is APPROVED on `fcdf2e9d99`.
