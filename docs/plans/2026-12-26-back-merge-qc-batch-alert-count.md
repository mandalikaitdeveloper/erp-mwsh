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
| task | T1 | claude:claude-sonnet-5-5 | `821a29a46` → `1c57f0e6be` | `git diff --cached --check`; AC58 `rg`; `bun test src/test/qc/incoming src/test/lib/s3.test.ts`; `vitest run src/test/qc --maxWorkers=2`; API and web `tsc --noEmit` (8 GB heap) | 0 | 17 conflicts resolved; port to `delivery_note_*`, `DELIVERY_NOTE`, and the grant `qc:category:local:read` in the batch alert test; AC58 `rg` empty; API 85 tests (internal-sj + s3) passed; web qc 139 files, 3240 tests passed (4 failed before the grant port, then 5/5); `git diff --check` only flags trailing space in main's review record (history, unchanged) |
| task | T2 | claude:claude-sonnet-5-5 | in `1c57f0e6be` | `lessons.ts check` | 0 | main L617 → L658 (file, heading, README row) done in the merge commit; lessons ok (658 lessons). The only main citation of L617 is its own plan file (history, kept) |
| verify | T3 | claude:claude-sonnet-5-5 | `1c57f0e6be` | `bun run check:bun` | 0 | Bun matches the pin |
| verify | T3 | claude:claude-sonnet-5-5 | `1c57f0e6be` | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | 0 | 0 error, 1 warn (R007 item-forecast, not in this range); archunit 128 tests passed |
| verify | T3 | claude:claude-sonnet-5-5 | `1c57f0e6be` | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 0 | 0 error, 6 warn (F003 advisory); 610 files, 7180 tests passed |
| verify | T3 | claude:claude-sonnet-5-5 | `1c57f0e6be` | `bun run --cwd apps/web test:ui --maxWorkers=2` | 0 | 467 files, 6613 tests passed |
| verify | T3 | claude:claude-sonnet-5-5 | `1c57f0e6be` | `bun scripts/check-parity.ts --strict` | 0 | 0 error, 0 warn |
| security | T3 | claude:claude-sonnet-5-5 | `1c57f0e6be` → `0f0a59ebe6` | `backend-security-review`; `frontend-security-review` | 0 | `docs/reviews/2026-12-26-back-merge-qc-batch-alert-count-security.md`, no finding |
| verify | T3 | claude:claude-sonnet-5-5 | `0f0a59ebe6` | `bun run check:security -- --base <merge-base> --head HEAD` | 0 | PASS (49 changed files, 2 security scopes) |
| self-review BE | T1 | claude:claude-sonnet-5-5 | `1c57f0e6be` | `git diff origin/staging..HEAD -- apps/api` | 0 | main's receive rule kept (file required with the mark); only the names differ from main |
| self-review FE | T1 | claude:claude-sonnet-5-5 | `1c57f0e6be` | `git diff origin/staging..HEAD -- apps/web` | 0 | main's behavior kept; only the names and one test grant differ from main |
| self-review ARC | T2 | claude:claude-sonnet-5-5 | `1c57f0e6be` | `git diff origin/staging..HEAD -- docs/lessons` | 0 | lesson map L617 → L658 only; no rule changed |
| review | CODE r1 | codex:gpt-6-luna medium (7 Orca slices) | `611a82104f` | `.agents/prompt-review.md` stage CODE | 0 | APPROVED; S3 split into S3a and S3b; S3b-F1 rejected with evidence, S3b r2 APPROVED; `docs/reviews/2026-12-26-back-merge-qc-batch-alert-count-code-branch-r1.md` |
| finish | – | claude:claude-opus-5-5 | `05bc83c508` | `check:security` (merge base `09618ab147`); `lessons.ts check`; `check-protected-branch --base staging`; `check-positions`; `check-commit-msg`; `check:plan-gate`; `check:golden`; `check:workflow`; `check:bun` | 0 | security PASS (50 files); lessons ok (658); positions 0 errors; 16 subjects ok (2 length warnings on main's merge subjects); plan-gate ok; golden ok; workflow 0 error; Bun 1.4.5. Gate reuse: T3 verify rows hold, later commits change only review records and ledger rows (`POLICY.md` → Manual merge rule, item 3). Full parallel API suite: CI (test Redis 6380 not running locally) |
| self-review QA | T3 | claude:claude-opus-5-5 | `05bc83c508` | interdiff `git diff 6ce6ff1311 268bfcd03e -- apps packages` vs `git diff 09618ab147 1c57f0e6be -- apps packages` | 0 | merged `apps/` changes equal main's except the `delivery_note_*` and `DELIVERY_NOTE` port, `seedItemQcContext`, and the staging test grant `qc:category:local:read` |
| review | CODE r2 | codex:gpt-6-luna medium (1 Orca worker) | `cd232a23b7` | `.agents/prompt-review.md` stage CODE, delta `611a82104f..cd232a23b7` | 0 | APPROVED; `docs/reviews/2026-12-26-back-merge-qc-batch-alert-count-code-branch-r2.md` |

## Record

Lesson id map (main → staging): L617 → L658. The #1108 merge into staging renumbered it L658 → L667: the #1108 branch already used L658–L666.

QA report: n/a — a back-merge of two merged and QA-signed main changes; QA runs the verify gate (T3).

Lessons: none new — the S3 split and the S3b-F1 rejection are reviewer-run limits that existing rules cover (lessons.ts check ✅, 658 lessons)
