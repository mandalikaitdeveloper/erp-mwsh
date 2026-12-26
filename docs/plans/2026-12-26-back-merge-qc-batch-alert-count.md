# Plan: back-merge main (QC batch alert action #1087, actual box contents #1088) into staging

Date: 2026-12-26 · Branch: `chore/back-merge-qc-batch-alert-count` (flow §2.0) · Tier: Fast · Job: chore
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: `origin/main` `268bfcd03e` holds two kujangga PRs that `staging` `09618ab147` does not hold. The release PR `staging` → `main` needs them.
  - #1087 (`bugfix/qc-reload-button`): the QC batch alert opens "Ubah Terima Fisik".
  - #1088 (`feature/qc-count-actual-content`): the user types the actual box contents in Cek Kuantitas. It also carries `bugfix/qc-sj-file-required`: the Surat Jalan file is required when the SJ number is absent.
- Expected result: `staging` has both changes. Each main test passes on `staging`. The API QC suite, the web gate, `test:ui`, and the AC58 `rg` of `docs/modules/item/release/README.md` pass.
- Non-goals: no behavior beyond #1087 and #1088; no change to `main`. Main has no migration, `@erp/shared`, permission, or queue change in this range.

## Design

- Range: merge base `6ce6ff1311`, 8 commits, 47 files, +819 −221. Areas: `apps/api` (QC receive service, s3 test, internal SJ tests), `apps/web` (qc incoming), `docs/`. Trial merge (`git merge-tree`): 17 conflicts.
- Conflict rule: take the staging file and apply main's hunk of `git diff 6ce6ff1311 268bfcd03e -- <file>` onto it. Main wins for behavior (#1049 BR1).
- Port (#1049 BR4, AC58): main's added lines name the old SJ names. Rename them as staging does:
  - `sj_number`, `sj_date`, `sj_number_internal`, `sj_number_absent` → `delivery_note_number`, `delivery_note_date`, `delivery_note_number_internal`, `delivery_note_number_absent`.
  - The `SURAT_JALAN` document type → `DELIVERY_NOTE`.
  - These names stay: the part `sj_files`, the error codes `QC_SJ_*`, the local `SJ_*` constants, the value prefix `SJ-`, and the Indonesian UI text.
- Lessons: main `L617` collides with staging `L617` (L616). Renumber main's to `L658` (staging max `L657`). Update every citation in the merged tree.
- Module docs `qc/final-decision/{api,flow,ui}.md`: keep both sides, with the port names.
- Main plan and review files come in unchanged (history). Their lesson id stays the main id; this plan records the map.
- Known Deviations (L456): check `docs/DESIGN.md` for rows of the merged dialog files in T1.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be+fe | BE, FE | merge, port | merge of `origin/main` `268bfcd03e`; the 17 conflict paths; every file of `git diff --name-only 6ce6ff1311 268bfcd03e -- apps` | `backend-testing`, `frontend-testing` | `git diff --check` reports no conflict marker; AC58 `rg` empty; API `bun test src/test/qc/incoming src/test/lib/s3.test.ts` green; `cd apps/web && bunx vitest run src/test/qc` green; API and web `tsc` exit 0 | – |
| T2 | docs | ARC | lessons | `docs/lessons/README.md`, `docs/lessons/L658-*.md`, citations of `L617` from main | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exit 0; no lesson id twice | T1 |
| T3 | be+fe | QA | verify, gates | security evidence `docs/reviews/2026-12-26-back-merge-qc-batch-alert-count-security.md`, this plan | `backend-verify`, `frontend-verify` | backend and frontend Definition of done all green; CODE review by Codex APPROVED | T2 |

## Execution Context

- Plan approved: user, 2026-12-26 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline, in an Orca worker session of the Main executor (orca `worker-start`, L277)
- Orchestrator: claude:claude-opus-5-5
- Main executor: claude:claude-sonnet-5-5 (user, Plan stop)
- Code reviewer: codex:gpt-6-luna medium, parallel slices
- Review cap: 5
- Finish: push + draft PR + CI check (user, Plan stop)
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Lesson id map (main → staging): L617 → L658.

QA report: n/a — a back-merge of two merged and QA-signed main changes; QA runs the verify gate (T3).
