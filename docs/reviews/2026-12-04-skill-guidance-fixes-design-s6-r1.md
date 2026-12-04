# DESIGN review s6, round 1

Reviewed commit: 0e02f00240898b20e802aa4ff46b4a62296976d4 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5
Slice files: see `/tmp/skill-guidance-fixes/files-s6.txt` (listed below)

- .agents/skills/branch-finish/SKILL.md
- .agents/skills/feature-discovery/SKILL.md
- .agents/skills/feature-execute/SKILL.md
- .agents/skills/feature-plan/SKILL.md
- .agents/skills/github-tracking/SKILL.md
- .agents/skills/start-feature/SKILL.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Slice s6 masih memuat konflik tentang status PRD dalam mode solo, penggunaan ledger pada tier Bug, dan syarat independensi reviewer. Ledger juga menandai dua item audit sebagai selesai meski teks terkait masih perlu ditangani.

Findings:
- id: F1
  severity: medium
  rule: W5
  path: .agents/skills/feature-plan/SKILL.md:170
  evidence: Teks baru menyebut bahwa tugas records menetapkan `implemented` dan `branch-finish` §3 hanya memeriksa. Namun, rujukan yang dikutip, `docs/prd/README.md:30` dan `:35`, menyatakan bahwa `branch-finish` menetapkan status tersebut. `feature-execute/SKILL.md:152` dan flow §7 mengharuskan perubahan status masuk sebelum review CODE terakhir.
  fix: Rujuk flow §7 dan `feature-execute` §4 untuk penetapan status sebelum review. Catat koreksi `docs/prd/README.md` di ledger jika tetap di luar lingkup perubahan ini.
- id: F2
  severity: medium
  rule: W2
  path: .agents/skills/branch-finish/SKILL.md:33
  evidence: Teks baru menyatakan bahwa laporan Bug di `## Record` “replaces the ledger”. Template plan mini untuk Fast dan Bug tetap memiliki `## Ledger` dan meminta baris `self-review <code>` sebelum serah terima di `.agents/skills/feature-plan/templates/plan-mini.md:40`.
  fix: Nyatakan bahwa `## Record` memuat bukti review Bug untuk pemeriksaan `branch-finish`. Pertahankan instruksi ledger dan self-review yang berlaku.
- id: F3
  severity: medium
  rule: W9
  path: .agents/skills/feature-execute/SKILL.md:32
  evidence: Frasa “is not the agent and model family” dapat meloloskan reviewer dari CLI lain yang memakai keluarga model yang sama. `.agents/prompt-review.md:50` menetapkan keluarga berdasarkan model. Baris 52 memuat larangan terpisah bagi builder untuk mereview kodenya sendiri.
  fix: Nyatakan syarat keluarga model yang berbeda dan larangan self-review kode dalam dua kalimat. Kutip aturan 0 dan 1.
- id: F4
  severity: low
  rule: W6
  path: .agents/skills/github-tracking/SKILL.md:44
  evidence: Baris `Branch cleanup` menempatkan pertanyaan sebelum push tanpa menyebut kondisi auto-delete. Pada pengaturan `off` yang tercatat, baris 79 dan `branch-finish/SKILL.md:225` menempatkan pertanyaan penghapusan setelah merge.
  fix: Tulis kedua kondisi di baris tabel. Saat auto-delete aktif, tanyakan pilihan sebelum push. Saat nonaktif, tanyakan penghapusan setelah merge.
- id: F5
  severity: low
  rule: W10
  path: .agents/skills/feature-plan/templates/plan.md:101
  evidence: Template masih menyebut `repo setting not verified`, padahal `POLICY.md:40` mencatat pengaturan `off`. Ini cocok dengan teks dan nomor baris yang disebut dalam audit W10. Ledger baris 74 menandai W10 selesai tanpa alasan untuk mempertahankan teks template.
  fix: Pertahankan `PENDING` untuk nilai yang akan diisi pada plan baru. Arahkan pengisian nilai tersebut ke `POLICY.md`.
- id: F6
  severity: low
  rule: W11
  path: .agents/skills/github-tracking/scripts/gh.ts:22
  evidence: Audit W11 menyebut skill dan komentar `gh.ts`. Skill memakai istilah `track PR into a feature branch`, tetapi komentar masih menyebut `split mode`. Ledger baris 74 menandai W11 selesai tanpa mencatat bagian ini.
  fix: Catat bahwa perubahan komentar ditunda karena plan mengecualikan skrip.
- id: F7
  severity: low
  rule: W9
  path: .agents/skills/backend-code-review/SKILL.md:45
  evidence: Instruksi yang sama tentang reviewer yang tidak menjalankan gate masih mengutip “rule 6”. Aturan 6 di `.agents/prompt-review.md:74` membahas dua penulis dalam satu working tree. Larangan menjalankan gate ada di item 6 prompt pada baris 184.
  fix: Gunakan rujukan ke item 6 prompt seperti pada `feature-execute/SKILL.md:200`.
- id: F8
  severity: low
  rule: W8
  path: .agents/skills/feature-execute/SKILL.md:66
  evidence: Frasa “with `_test` in the name” terlalu luas untuk guard yang dirujuk. `flamboyan_testing` mengandung `_test`, tetapi `assertTestEnvironment` menolaknya karena pola di `apps/api/src/test/test-environment.ts:78` mensyaratkan akhir nama atau garis bawah setelah `_test`.
  fix: Nyatakan bahwa nama database harus berakhir dengan `_test` atau mengandung `_test_`.
- id: F9
  severity: low
  rule: Writing standard
  path: .agents/skills/feature-execute/SKILL.md:198
  evidence: Kalimat dari “Before the review” sampai “item 6” melebihi 25 kata dengan rujukannya. Kalimat itu juga memuat tiga tindakan, yaitu menjalankan parity, menyerahkan hasil, dan membatasi tindakan reviewer.
  fix: Pisahkan tindakan penulis dan aturan reviewer menjadi kalimat pendek.

Coverage: Diff dan daftar enam skill slice s6 pada `0e02f00240898b20e802aa4ff46b4a62296976d4`. Saya memeriksa Brief, Design, Decisions, dan Ledger plan mini, audit §A, Writing standard serta ringkasan aturan backend dan frontend di `AGENTS.md`, flow §§2.0, 2.1, 3, 5, 6.4, dan 7, `POLICY.md`, Status values di PRD, Positions dan tanggung jawab QA di `docs/team.md`, aturan 0–9 dan item prompt review, `bug-fix`, serta guard lingkungan tes. Pencarian silang mencakup `.agents`, `AGENTS.md`, `docs/conventions`, dan flow.

Limitations: Pemeriksaan dibatasi pada slice s6 dan rujukan terkait. Status auto-delete diperiksa dari `POLICY.md` pada commit yang ditinjau. Tes dan gate tidak dijalankan. `team:whoami` mencoba mengakses `origin/main` lewat fetch internal dan gagal. Bukti untuk review tersedia pada commit lokal.
## Dispositions

F1: accepted — feature-plan/SKILL.md rule 5 now says the status edits land before the last CODE review (flow §7, feature-execute §4 step 3) and branch-finish §3 checks them. docs/prd/README.md still says "Solo mode: branch-finish step 3" sets `implemented`: out of plan scope (non-goal: no flow-doc change); recorded as step-2 follow-up.
F2: accepted — branch-finish/SKILL.md Bug tier: the bug report goes in `## Record`; its `## Ledger` keeps the self-review rows (plan-mini template).
F3: accepted — feature-execute/SKILL.md checklist: the reviewer's model family differs from each executor (rule 0); a builder never reviews its own code (rule 1).
F4: accepted — github-tracking/SKILL.md Branch cleanup row names both cases: auto-delete on → ask before the §5 push; off (POLICY.md) → ask `hapus branch?` after the merge.
F5: accepted — feature-plan/templates/plan.md Branch cleanup line points to the setting in POLICY.md instead of "repo setting not verified".
F6: rejected — out of plan scope (non-goal: no script or flow-doc change); the `split mode` comment in github-tracking/scripts/gh.ts:22 is recorded as step-2 follow-up.
F7: not processed here — owned by fork A (backend-code-review).
F8: accepted — feature-execute/SKILL.md: the test database name ends with `_test` or contains `_test_` (TEST_DATABASE_NAME = /_test(?:$|_)/, test-environment.ts).
F9: accepted — feature-execute/SKILL.md: the parity sentence is split into author steps and the reviewer rule.
