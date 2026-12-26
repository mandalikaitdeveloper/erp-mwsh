# CODE review r1 — check-positions batch API

- Reviewed commit: ab9270f9ea
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only` (`CODEX_HOME=~/.codex`, L658 on PR #1108)
- Verdict: REVISE (1 high, 2 medium, 2 low)
- Round: 1

## Slice S

Verdict: REVISE
Summary: [Certain] Batas 250 commit GitHub dapat menghilangkan atribusi track PR tanpa menggagalkan gate. Pemindaian seluruh riwayat PR juga dapat menghabiskan kuota CI, meski PR yang diperiksa kecil.

Findings:
- id: CP1-F1
  severity: high
  rule: docs/team.md → Position guard
  path: scripts/check-positions.ts:250
  evidence: GitHub mengembalikan maksimal 250 commit per PR meski dipaginasi. Kode menerima daftar itu tanpa memeriksa kelengkapannya. SHA yang hilang masih bisa lolos pemeriksaan compare di baris 264, lalu mendapat identitas lain melalui fallback. `checkIntegration` memakai identitas tersebut untuk menentukan izin. [Dokumentasi GitHub](https://docs.github.com/en/rest/pulls/pulls?apiVersion=2022-11-28#list-commits-on-a-pull-request)
  fix: Buktikan bahwa daftar commit setiap track PR yang relevan lengkap. Jika daftar mencapai 250 dan kelengkapannya belum terbukti, ambil daftar lengkap atau hentikan gate. Tambahkan tes tiga halaman yang menyisakan SHA ke-251 meski compare memuatnya.

- id: CP1-F2
  severity: medium
  rule: "-"
  path: scripts/check-positions.ts:235
  evidence: Kode membaca daftar closed PR tanpa batas berdasarkan rentang commit. Baris 249–250 juga memanggil endpoint commit secara berurutan untuk setiap merged PR. Dengan 1.000 merged PR historis ke `staging`, panggilan daftar dan commit saja melampaui kuota standar `GITHUB_TOKEN`. Dengan lebih dari 2.000 closed PR, `maxPages` menghentikan gate sebelum compare. Release reguler memakai `staging` sebagai `headRef` (`docs/ai-development-flow.md:126`). [Kuota GitHub Actions](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api?apiVersion=2022-11-28#primary-rate-limit-for-github_token-in-github-actions)
  fix: Batasi pembacaan ke PR yang relevansinya terhadap rentang SHA bisa dibuktikan. Tambahkan tes release kecil dengan riwayat `staging` besar.

- id: CP1-F3
  severity: medium
  rule: docs/team.md → Position guard
  path: scripts/check-positions.ts:246
  evidence: [Likely] Untuk SHA yang sudah ada di default branch, GitHub mendokumentasikan endpoint lama sebagai pencarian PR yang memperkenalkan commit. Kode baru memilih dari seluruh merged PR yang daftar commitnya memuat SHA. Release membawa SHA dari default branch `staging` (`POLICY.md:41`). Fixture paritas di `scripts/__tests__/check-positions.test.ts:567` hanya memodelkan daftar baru, sehingga belum membuktikan bahwa kedua endpoint memilih login yang sama pada release. [Kontrak endpoint lama](https://docs.github.com/en/rest/commits/commits?apiVersion=2022-11-28#list-pull-requests-associated-with-a-commit)
  fix: Tambahkan fixture dari respons kedua endpoint untuk SHA di default branch, termasuk SHA dengan lebih dari satu kandidat track PR. Pertahankan hasil lama ketika kandidat berbeda.

- id: CP1-F4
  severity: low
  rule: L667
  path: docs/lessons/L667-batch-github-calls-per-pr.md:24
  evidence: L667, plan baris 27, dan komentar tes baris 558 menyebut 600 panggilan lama untuk fixture 300 commit. Fixture memberi 50 commit atribusi track PR. Kode lama melewati panggilan detail untuk 50 commit itu, sehingga totalnya 550 dengan satu halaman per lookup.
  fix: Catat 550 untuk fixture tersebut dan lima untuk kode baru. Sebut 600 hanya untuk skenario satu halaman tanpa atribusi track PR.

- id: CP1-F5
  severity: low
  rule: flow §7
  path: docs/plans/2026-12-26-check-positions-batch-api.md:27
  evidence: Baris bukti build memakai susunan kolom `Ledger` di tabel `Tasks`. Bagian `Ledger` di baris 44–50 kosong, termasuk bukti `self-review ARC`.
  fix: Pindahkan bukti build ke `Ledger` dengan tahap `task`. Catat `self-review ARC` beserta SHA dan bukti pemeriksaannya.

Coverage: Saya memeriksa delta `ab9270f9ea`, aturan posisi, jalur CI, atribusi, paginasi, tes, L667, dan ledger. Compare mengikuti `Link: rel="next"` dan menolak setiap SHA wajib yang hilang. Galat API dan halaman ke-21 menghentikan pemeriksaan. Tes mencakup prioritas track PR, aturan tanda tangan, dan beberapa kondisi gagal. [Batas compare GitHub](https://docs.github.com/en/rest/commits/commits?apiVersion=2022-11-28#compare-two-commits)

Limitations: Review ini statis dan baca-saja. Saya tidak menjalankan Git atau tes. Hasil 11 detik pada PR #1108 berasal dari laporan orkestrator. Saya tidak memverifikasi log CI privat atau respons API PR tersebut secara independen.
## Dispositions (orchestrator, ARC)

All accepted. The list-per-PR design is not equal to the old rule (250-commit cap, the whole PR history of a release head, the association of a commit on the default branch). New design for round 2: keep the old endpoint `/commits/{sha}/pulls` per commit with the same filter (exact parity), but only for the commits that change a position-owned path of the diff (the other commits cannot produce an error in `checkIntegration`), run with bounded concurrency; take the signature details from the paged compare once (fail closed on a missing SHA). Fix F4 and F5.
