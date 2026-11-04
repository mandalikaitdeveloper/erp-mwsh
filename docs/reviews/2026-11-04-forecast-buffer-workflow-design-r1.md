# Workflow docs review (DESIGN) r1 — forecast-buffer lessons

- Reviewed commit: `0c729e53` (diff `origin/main..0c729e53` limited to `.agents/` and `docs/lessons/`, 5 files)
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan --sandbox` (read-only; write probe refused, L070)
- Author: claude-code:claude-opus-5-5
- Scope: lessons L071 (worker database URL without a query string) and L072 (one `--create-only` call per phase), renumbered from L070/L071 after `main` added an unrelated L070

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Perubahan alur kerja pada commit `0c729e53` secara tepat mengabadikan pelajaran L071 dan L072 dari pipeline `forecast-buffer`, memperbaiki aturan allowlist worker Claude untuk menghindari penolakan wildcard dan globbing zsh, serta menambahkan guard migrasi create-only di orchestrator O4 tanpa konflik dengan L070. Seluruh temuan yang ada tergolong `low` terkait batas panjang kalimat penulisan STE dan klarifikasi jumlah aturan allowlist.

Findings:
- id: F1
  severity: low
  rule: docs/conventions/writing-standard.md:47
  path: .agents/skills/orchestrator/references/transports.md:126-128
  evidence: Kalimat `"Write each URL without a query string (?schema=public is the Postgres default): zsh globs an unquoted ?, and the exact rule cannot match a quoted form (L071)."` terdiri dari 27 kata. Kalimat ini berbentuk instruksi prosedural (dimulai dengan kata kerja perintah `"Write..."`) sehingga melebihi batas maksimal 20 kata untuk kalimat prosedural (aturan 6) dan juga melebihi batas 25 kata untuk kalimat deskriptif (aturan 7). Kalimat tersebut juga memuat lebih dari satu pesan/instruksi dalam satu kalimat (aturan 8).
  fix: Pecah menjadi kalimat-kalimat pendek: `"Write each URL without a query string (L071). Postgres uses the public schema by default. zsh globs an unquoted ?, and the exact rule cannot match a quoted form."`

- id: F2
  severity: low
  rule: docs/conventions/writing-standard.md:47
  path: .agents/skills/orchestrator/SKILL.md:109-112
  evidence: Kalimat instruksi prosedural `"After phase B, compare the _prisma_migrations.checksum of each new migration on the track dev database with shasum -a 256 of its file."` memiliki panjang 22 kata jika whitespace pada argumen `shasum -a 256` dihitung sebagai kata terpisah, yang melebihi batas maksimal 20 kata untuk kalimat prosedural.
  fix: Pecah atau perpendek menjadi: `"After phase B, verify each new migration on the track dev database. Compare its _prisma_migrations.checksum with shasum -a 256 of its file."`

- id: F3
  severity: low
  rule: -
  path: .agents/skills/orchestrator/references/transports.md:124-125
  evidence: Frasa `"append one exact rule per track URL: "Bash(env DATABASE_URL=<url> bunx prisma migrate deploy)" and the same for migrate status"` menyebutkan `"one exact rule"` namun mendefinisikan dua aturan perintah (`deploy` dan `migrate status`) untuk setiap URL track (dan pada praktiknya track memiliki dev db URL dan test db URL). Ini berpotensi membingungkan executor yang menafsirkan hanya 1 aturan yang perlu ditambahkan.
  fix: Perjelas formulasi menjadi: `"For a contract or be worker, append exact rules per track URL for migrate deploy and migrate status: "Bash(env DATABASE_URL=<url> bunx prisma migrate deploy)" and "Bash(env DATABASE_URL=<url> bunx prisma migrate status)"."`

Coverage:
- Diff review: `.design-board/forecast-buffer/review-0c729e53-workflow.diff` (seluruh 5 file).
- Workflow & policy docs: `AGENTS.md` (komunikasi & standar penulisan ASD-STE100), `docs/ai-development-flow.md` §8 (Failures, Scratch, No hooks), `docs/conventions/writing-standard.md`.
- Orchestrator docs & skills: `.agents/skills/orchestrator/SKILL.md` (bagian O3, O4, O5), `.agents/skills/orchestrator/references/transports.md` (§1, §2 Workers, allowlist `CLAUDE_WORKER_TOOLS`).
- Permissions & environment: `.claude/settings.json` (`allow`, `ask`, `deny`), `apps/api/.env.test`.
- Lessons system & files: `.agents/skills/lessons-learned/SKILL.md`, `.agents/skills/lessons-learned/scripts/lessons.ts` (aturan `checkLessons`, `sentences`, `citesId`, threshold fold), `docs/lessons/README.md` (baris L068–L072), `docs/lessons/L070-agy-reviewer-sandbox.md`, `docs/lessons/L071-worker-db-url-no-query.md`, `docs/lessons/L072-one-create-only-per-phase.md`.
- Review guidelines & cross-checks: `.agents/prompt-review.md` ("Workflow docs"), `docs/reviews/2026-11-03-po-header-reviewer-safety.md`, `docs/plans/2026-11-03-forecast-buffer.md` (ledger baris incident L071 & L072).

Limitations:
- Review dibatasi pada tahap DESIGN workflow docs secara murni pembacaan file statis (aturan no-shell).
- Tidak ada perintah shell, eksekusi test/script (`lessons.ts check`, git, dsb.), atau gate CI yang dijalankan.
- Tidak ada file yang dibuat, diubah, atau dihapus selama proses review.


## Dispositions

| ID | Severity | Disposition | Fix |
|---|---|---|---|
| F1 | low | accepted | `transports.md`: sentence split; one instruction per sentence |
| F2 | low | accepted | `orchestrator/SKILL.md` O4: checksum step split into two sentences |
| F3 | low | accepted | `transports.md`: "two exact rules for each track URL (dev and test)", both rules written out |

Loop closed at r1 (APPROVED, low findings fixed; no rule changed).
