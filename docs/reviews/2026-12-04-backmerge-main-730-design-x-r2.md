# DESIGN review — back-merge main #730 into staging, slice x (round-1 slices a, b, d), round 2

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04)
Reviewed commit: 419e664da (delta 30dcc634b..419e664da) · Fix commit: 295352082
Prompt: /tmp/skills-compaction/bm-prompt-x-r2.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Perbaikan DS-M07 sudah sesuai pada `419e664da`. Verifikasi basis PR, panduan laporan, dan dua instruksi masih perlu diperbaiki. Pemeriksaan posisi tidak dapat menjangkau `origin/staging`, sehingga review memakai commit lokal.

Findings:

- id: F1
  severity: medium
  rule: Flow §2.0.1 butir 5
  location: .agents/skills/frontend-verify/SKILL.md:59
  problem: Langkah 6 meminta fetch, tetapi tetap menjalankan grep tanpa `--base`. `verify-greps.ts:171` masih mencoba `origin/main` jika merge base dengan `origin/staging` gagal. `backend-verify.ts:220` juga masih mengabaikan kegagalan fetch staging sebelum memilih basis scan.
  fix: Wajibkan fetch dan validasi ref basis PR yang sesuai. Hentikan verifikasi jika fetch atau perhitungan merge base gagal. Berikan basis PR secara eksplisit ke grep frontend dan merge base ke scan keamanan.

- id: F2
  severity: medium
  rule: L392
  location: .agents/skills/export-csv/references/table-report-core.md:137
  problem: Aturan baru mewajibkan jumlah statement tetap, tetapi contoh di baris 119 menghitung per batch 1.000 ID. Baris 136 juga mengizinkan batch yang membuat jumlah statement naik seiring jumlah ID.
  fix: Gunakan operasi set-based untuk menghitung dan membaca hasil `SELECTED` dalam contoh. Hapus opsi batch ID dari panduan `reportRows`.

- id: F3
  severity: medium
  rule: Flow §2
  location: .agents/skills/export-csv/SKILL.md:24
  problem: Paragraf tier kini menetapkan Full untuk endpoint, tombol, dan skema laporan baru. Baris 31 masih menetapkan **Standard** untuk pekerjaan baru pada jalur yang sama.
  fix: Ubah status pada baris 31 menjadi **Standard at least** dan rujuk ketentuan Full pada paragraf tier.

- id: F4
  severity: low
  rule: Flow §2.0.2 butir 3 dan Writing standard §6
  location: .agents/skills/backend-code-review/references/gate-protocol.md:87
  problem: Langkah 6 berisi 22 kata. Daftar dalam kurung juga melewatkan hotfix untuk bugfix mendesak, yang tetap memakai `bug-fix` sesuai alur jenis pekerjaan asal.
  fix: Gunakan satu kondisi berdasarkan skill. Tulis `If the job uses the bug-fix skill, record the scan output in the bug report's Security line.`

- id: F5
  severity: low
  rule: L336
  location: .agents/skills/backend-testing/SKILL.md:119
  problem: Kedua pemicu `ANALYZE` sudah tercantum. Frasa `before the test checks ... a timed query` masih bisa dibaca sebagai pemeriksaan hasil setelah query berjalan.
  fix: Nyatakan bahwa `ANALYZE` harus selesai sebelum tes menjalankan `EXPLAIN` atau query untuk mengukur waktu atau menguji timeout.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | rejected: out of scope. The fallback in verify-greps.ts:171 and backend-verify.ts:220 exists on staging before the merge; the merge changed no script. Listed for a follow-up |
| F2 | fixed: the L392 bullet binds all SELECTED ids with one ANY(...) per statement (table-report-core.md) |
| F3 | fixed: the path table says Standard at least; Full per Tier (export-csv) |
| F4 | fixed: step 6 keys on the bug-fix skill (gate-protocol.md) |
| F5 | fixed: ANALYZE finishes before EXPLAIN, a timed query, or a timeout check (backend-testing) |

Candidate lessons: none. AGENTS.md budget overflow is covered by L421 (check:workflow after an AGENTS.md change).
