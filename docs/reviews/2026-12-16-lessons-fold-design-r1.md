# Review: lessons fold 2026-12-16 — DESIGN round 1

Reviewed commit: 3e0304dfb · Base: 34b9e3894 (origin/staging) · Stage: DESIGN (workflow docs, lessons fold)
Reviewer: Codex via Orca worker · Model: gpt-6-luna · Effort: high · Mode: detached review worktree, read-only spec, four parallel slices
Reviewer choice: the user chose codex gpt-6-luna high on 2026-12-16 (`docs/plans/2026-12-16-lessons-fold.md`).

Slices: s1 = backend, database, conventions (50 lessons); s2 = frontend (29); s3 = orchestrator, review, tracking, bug-fix, start-feature (43); s4 = phase skills, flow, QA and testing docs, S4 status rows, index (50).

## Slice s1 reply

Verdict: REVISE. Summary: Saya menemukan dua defect pasti dalam backend-testing/SKILL.md: literal backslash-backticks pada aturan env child dan baris run migration yang menggabungkan dua command dengan teks plus next line. Perbaiki kedua baris lalu tinjau ulang; saya tidak mengubah file. Findings: - id: F1-s1-F1; severity: medium; lesson: L417; path: .agents/skills/backend-testing/SKILL.md:93; evidence: karakter backslash sebelum backtick pada --no-env-file dan process.env tampak literal sehingga Markdown inline code rusak; fix: In an env validation test, spawn the child bun with cwd apps/api, --no-env-file, and the parent process.env. Give it safe values for unrelated required variables. Without the flag, Bun loads a deleted variable back from .env (L171, L417). - id: F1-s1-F2; severity: medium; lesson: L537; path: .agents/skills/backend-testing/SKILL.md:112; evidence: entri command memuat teks plus next line dan membuka inline code tanpa menutupnya sebelum command berikutnya, sehingga perintah per-file sulit disalin; fix: pisahkan menjadi dua entri command: bun run test:migration untuk kontrak migrasi; NODE_ENV=test bun test --serial ./src/test/migration/<file> untuk satu file migrasi (L537). Coverage: Saya membaca delta pada 19 owner files dan isi 50 lesson slice dari commit 34b9e3894; saya juga menjalankan git diff --check. Limitations: Saya tidak menjalankan build atau test karena review ini read-only.

## Slice s2 reply

Verdict: REVISE\nSummary: Saya memeriksa seluruh 29 lesson pada 13 file pemiliknya; satu duplikasi teks membuat aturan dialog berulang persis. Baris duplicate berada di server-errors-and-dialogs.md dan perlu dihapus.\nFindings:\n- id: F1-s2-F1\n  severity: low\n  lesson: L461, L496\n  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:109\n  evidence: Kalimat 'A confirming submit sends the values and row versions shown at open, not the live query. Ask for a review of each row that changed since then (L461, L496).' muncul dua kali berturut-turut.\n  fix: Hapus kemunculan kedua; pertahankan satu kalimat.\nCoverage: L388 L398 L428 L429 L430 L442 L450 L453 L456 L461 L465 L472 L478 L496 L502 L507 L511 L512 L534 L538 L539 L541 L545 L547 L550 L553 L554 L556 L562; semua 13 file frontend yang dicantumkan dalam tugas.\nLimitations: Tidak ada; HEAD cocok dengan commit wajib dan semua lesson serta diff pemilik diperiksa.

## Slice s3 reply

Verdict: REVISE
Summary: [Certain] Most lessons are carried into their owner files, but the CODE effort rule remains advisory and several inserted sentences contain literal doubled backticks. These defects violate the lesson conditions and the requested artifact check.
Findings:
- id: F1-s3-F1
  severity: medium
  lesson: L557
  path: .agents/skills/orchestrator/references/review-loop.md:9
  evidence: “propose effort `high` ... the roster records the user's choice” still permits a CODE reviewer to run at medium effort, while L557 requires CODE review slices to run at high effort.
  fix: “Set every Codex CODE review slice to effort `high`; tell the reviewer that reading any repo file is allowed (L557).”
- id: F1-s3-F2
  severity: low
  lesson: L492
  path: .agents/skills/orchestrator/SKILL.md:133
  evidence: Inserted inline code uses literal doubled backticks around `env` and `test:setup`, creating visible Markdown artifacts.
  fix: Replace ``env`` with `env` and ``test:setup`` with `test:setup`.
- id: F1-s3-F3
  severity: low
  lesson: L555
  path: .agents/skills/orchestrator/references/worktree-env.md:34
  evidence: Inserted inline code uses literal doubled backticks around `REDIS_DB`, creating a visible Markdown artifact.
  fix: Replace ``REDIS_DB`` with `REDIS_DB`.
- id: F1-s3-F4
  severity: low
  lesson: L467
  path: .agents/skills/orchestrator/references/transports.md:219
  evidence: Inserted inline code uses literal doubled backticks around `check`, creating a visible Markdown artifact.
  fix: Replace ``check`` with `check`.
Coverage: Checked all 43 assigned lesson entries and the listed owner files for L390 L391 L399 L401 L403 L408 L409 L415 L418 L423 L426 L427 L436 L437 L443 L444 L448 L449 L451 L454 L467 L485 L486 L488 L489 L491 L492 L497 L499 L504 L513 L519 L521 L526 L530 L531 L532 L533 L551 L555 L557 L560 L561.
Limitations: Read-only review at the specified base and HEAD; no edits or commands that write to the repository.

## Slice s4 reply

Verdict: APPROVED
Summary: Folded rules preserve the conditions I checked and appear at the relevant planning, design, execution, QA, or verification step. S4 status rows and lesson index entries are consistent with the reviewed slice. No defects found.
Findings: None.
Coverage: Reviewed all 50 assigned lesson entries at base 34b9e3894 and their owner changes at 3e0304dfb across phase skills, flow, QA, testing docs, S4 status rows, and docs/lessons/README.md.
Limitations: None.

## Author decisions

| Finding | Decision | Fix |
|---|---|---|
| F1-s1-F1 (L417) | accepted | literal `\` before backticks removed; the line split into three sentences |
| F1-s1-F2 (L537) | accepted | two command lines in the code block |
| F1-s2-F1 (L461, L496) | accepted | the repeated sentence removed |
| F1-s3-F1 (L557) | accepted | `review-loop.md`: every Codex CODE review slice runs at effort `high` |
| F1-s3-F2, F3, F4 (L492, L555, L467) | accepted | doubled backticks fixed; a diff grep finds no other doubled or escaped backtick in added lines |

Fix commit: 5b3837005. Round 2: delta of s1, s2, s3 on the fix commit.
