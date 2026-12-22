# Plan: back-merge main (QC error focus #1069, Prodev sample removal #1075) into staging

Date: 2026-12-23 · Branch: `chore/back-merge-qc-error-focus-prodev-sample` (flow §2.0) · Tier: Fast · Job: chore
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: `origin/main` `0369fc96a` holds #1069 (focus the first field with an error in QC dialogs, hotfix) and #1075 (remove the fixed Prodev sample line from Keputusan Akhir). `staging` `3fd981070` does not. The release PR `staging` → `main` needs them.
- Expected result: `staging` has both changes. Each main test passes on `staging`. The web gate, `test:ui`, and the AC58 `rg` of `docs/modules/item/release/README.md` pass.
- Non-goals: no behavior beyond #1069 and #1075; no change to `main`; no API, `@erp/shared`, or migration change (main has none in this range); #1068 stays out.

## Design

- Range: 14 commits, 31 files, +923 −61, all in `apps/web`, `docs/`. Trial merge (`git merge-tree`): 3 conflicts.
- C1 `incoming-receive-dialog.tsx` imports: keep the staging `@/features/qc/...` paths and add `useFocusFirstError`.
- C2 `docs/lessons/README.md`: main L608, L609 collide with staging L608, L609 (L616). Renumber them to L646, L647 (staging max L645). Update every citation in the merged tree.
- C3 L456 entry file: staging folded it (`7b4f74833`); main appends "a plan mini that edits a dialog needs the same search". Keep the deletion. Add that rule to `feature-plan` → Plan mini step 2 with (L456), and name both owner files in the L456 index row.
- Port (BR4 of the #1049 back-merge, AC58): main's new `incoming-receive-focus.test.tsx` uses `sj_number`, `sj_date`, `sj_qty`, and `SURAT_JALAN`. Rename them to `delivery_note_number`, `delivery_note_date`, `delivery_note_qty`, and `DELIVERY_NOTE`, as the staging tests do. UI text and the `SJ-01` value stay.
- Main plan and review files come in unchanged (history). Their lesson ids stay main ids; this plan records the map.
- Known Deviations (L456): `docs/DESIGN.md` has no row for any merged dialog file (grep 2026-12-23).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | merge, test port | merge of `origin/main` `0369fc96a`; `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, `apps/web/src/test/qc/incoming/incoming-receive-focus.test.tsx` | `frontend-testing` | `git diff --check HEAD^1` reports no conflict marker; `cd apps/web && bunx vitest run src/test/qc` green; AC58 `rg` empty; web `tsc` exit 0 | – |
| T2 | docs | ARC | lessons | `docs/lessons/README.md`, `docs/lessons/L646-*.md`, `docs/lessons/L647-*.md`, `apps/web/src/features/qc/use.focus-first-error.ts`, `.agents/skills/feature-plan/SKILL.md` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exit 0; `rg -n 'L60[89]' apps/web/src/features/qc .agents` shows only staging ids | T1 |
| T3 | fe | QA | verify, gates | evidence `docs/reviews/2026-12-23-back-merge-qc-error-focus-prodev-sample-fe-security.md`, this plan | `frontend-verify` | `frontend-verify` Definition of done all green; CODE review by Codex APPROVED | T2 |

## Execution Context

- Plan approved: user, 2026-12-23 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline, in an Orca worker session of the Main executor (orca `worker-start`, L277)
- Main executor: claude:claude-sonnet-5-5 (user, Plan stop)
- Code reviewer: codex:gpt-6-luna medium, parallel slices
- Review cap: 5
- Finish: push + draft PR + CI check (user, Plan stop)
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Lesson id map (main → staging): L608 → L646, L609 → L647. L456 stays folded.

QA report: n/a — a back-merge of two merged and QA-signed main changes; QA runs the verify gate (T3).

Lessons: PENDING
