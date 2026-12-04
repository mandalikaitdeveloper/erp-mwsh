# DESIGN review — back-merge main #730 into staging, slice y (round-1 slices c, e), round 2

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04)
Reviewed commit: 419e664da (delta 30dcc634b..419e664da) · Fix commit: 295352082
Prompt: /tmp/skills-compaction/bm-prompt-y-r2.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Ketiga perbaikan slice e terverifikasi di HEAD. Delta slice c masih perlu menyelaraskan pemicu eskalasi keamanan, memperbaiki perintah paritas, dan memisahkan pemetaan tipe commit.

Findings:
- id: F1
  severity: medium
  rule: Flow §2 → Fast path
  location: .agents/skills/start-feature/SKILL.md:99
  problem: Baris baru mewajibkan eskalasi untuk perubahan kontrol keamanan lain. Flow §2 baris 176 menentukan kelayakan Fast dari daftar `AGENTS.md:194`, yang masih melewatkan pemicu tersebut.
  fix: Tambahkan perubahan kontrol keamanan ke daftar Fast path di `AGENTS.md`. Jadikan `start-feature` merujuk ke daftar itu.
- id: F2
  severity: medium
  rule: L135
  location: .agents/skills/feature-plan/references/plan-checks.md:25
  problem: Task `fe` terakhir diarahkan menjalankan `check-parity --strict`. `package.json:40` mendaftarkan `check:parity` dan menunjuk ke `scripts/check-parity.ts`.
  fix: Gunakan `bun scripts/check-parity.ts --strict` jika route backend sudah ada di worktree. Pertahankan rujukan ke Task rules, rule 2, untuk kondisi lainnya.
- id: F3
  severity: low
  rule: Writing standard 8, 18
  location: docs/ai-development-flow.md:109
  problem: Satu butir masih menetapkan tiga pemetaan independen untuk `refactor`, `chore`, dan `docs`. Ketiganya setara dengan pemetaan pada butir terpisah di atasnya.
  fix: Beri `refactor`, `chore`, dan `docs` satu butir masing-masing.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed: the security trigger moved to AGENTS.md → Fast path; start-feature keeps the pointer. check:workflow 0 error (AGENTS.md 32764 bytes) |
| F2 | fixed: `bun scripts/check-parity.ts --strict` (plan-checks.md) |
| F3 | fixed: one list item per job (flow §2.0 rule 6) |

Candidate lessons: none. AGENTS.md budget overflow is covered by L421 (check:workflow after an AGENTS.md change).
