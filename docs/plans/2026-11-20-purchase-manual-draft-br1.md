# Plan: Purchase manual draft BR-1

Date: 2026-11-20 · Branch: `mikaeladityan/purchase-manual-drafts-two-active-drafts-with-on` (Orca branch, kept by user decision 2026-11-20) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: a MANUAL draft that holds an RM blocks "Tambah ke PO" of a Work Order for that RM (issue #359).
- Expected result: only a Work Order PO (`FORECAST_WORK_ORDER`, `MIXED`) holds an RM for BR-1. A MANUAL PO never blocks a Work Order draft, and Candidates does not name it as `active_po`.
- Non-goals: no change to the PO Open quantity in Recommendation and Forecast RM (a MANUAL PO still counts there). No migration, contract, permission, or web change.

## Design

- Symptom: draft A (MANUAL, RM X) and draft B (MANUAL, RM X). "Tambah ke PO" of a WO for RM X into A returns 400 "RM X sudah masuk PO aktif B; hapus draft PO tersebut dulu" (`po.service.ts:1351`). The same error occurs for a new WO draft while one MANUAL draft holds RM X.
- Trigger: `addCandidateToDraft` (`candidates.service.ts:576`) → `replaceDraft` → A becomes `MIXED` → `assertNoActivePoLineForRm` (`po.service.ts:1951`) finds the line of B.
- Root cause: `activePoLineWhere` (`po.service.ts:1290-1304`) matches lines of every reserving PO, MANUAL included. The `source !== "MANUAL"` skip (`po.service.ts:1546`, `:1951`) covers only the PO that is saved, not the PO that holds the line.
- Expected result source: `docs/App/purchase/PRD.md:25,160`, `docs/App/purchase/business-flow.md:492`, UI text `rm-supplier-compare-dialog.tsx:275` ("Satu RM hanya boleh di satu PO Work Order per bulan"). User confirmation 2026-11-20: option 1, "PO Manual tetap akan keluar PO Open di Recommendation/Forecast RM".
- Fix: `activePoLineWhere` adds `source: { not: "MANUAL" }`. It serves the guard and `findActivePoByRm` (Candidates `active_po`), so both follow one rule.
- Failing tests (RED in scratch worktree, exit 1): `po.service.test.ts` "issue #359" ×2 (same 400 message as the issue); `candidates.service.test.ts` "issue #359" (`active_po` is the MANUAL draft, not null).
- Docs: `PRD.md:160` and `business-flow.md:492` state that a MANUAL PO does not block a Work Order PO.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | service | `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/test/purchase/po/po.service.test.ts`, `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts`, `docs/App/purchase/PRD.md`, `docs/App/purchase/business-flow.md` | `backend-database`, `backend-testing` | `bun run --cwd apps/api test src/test/purchase/po/po.service.test.ts src/test/purchase/po/candidates/candidates.service.test.ts` (fails first: 3 "issue #359" tests); API typecheck | – |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet (subagent of this session, chosen by the user at the Plan stop)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| RED | T1 | claude:opus-5-5 | d12bbc2e3 (scratch worktree `/tmp/purchase-br1/repro`, DB `flamboyan_br1_test`, `REDIS_DB=7`) | `bun run --cwd apps/api test src/test/purchase/po/po.service.test.ts -t "issue #359"`; same for `candidates.service.test.ts` | 1 | 2 failed ("RM RM PO Service sudah masuk PO aktif po-…"); 1 failed (`active_po` not null) |
| probe | T1 | claude:opus-5-5 | scratch | `source: { not: "MANUAL" }` in `activePoLineWhere`; BR-1 tests of `po.service.test.ts`; full `candidates.service.test.ts` | 0 | 7 passed; 26 passed |
| RED | T1 | claude:sonnet-5-5 | 3a11feef2 (this branch, tests applied from scratch) | `bun run --cwd apps/api test src/test/purchase/po/po.service.test.ts src/test/purchase/po/candidates/candidates.service.test.ts` | 1 | 162 pass, 3 fail (the 3 "issue #359" tests) |
| GREEN | T1 | claude:sonnet-5-5 | 3a11feef2 → 2ac0b2970 | same command; `bun run --cwd apps/api typecheck` | 0 | 165 pass, 0 fail; tsc clean. no lesson |
| security | T1 | claude:sonnet-5-5 | 2ac0b2970 → HEAD | `backend-security-review`; `bun run check:security -- --base d12bbc2e3 --head HEAD` | 0 | `docs/reviews/2026-11-20-purchase-manual-draft-br1-be-security.md`: PASS, F1 information accepted; `security-quality: PASS (7 changed files, 1 security scope(s))` |
| check | T1 | claude:opus-5-5 | a16537666 | same two test files; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test src/test/purchase` | 0 | coordinator rerun with exit codes: 165 pass, 0 fail; tsc exit 0; purchase folder 890 pass, 0 fail (56 files). Scratch worktree removed |
| CODE r1 | T1 | codex:gpt-6-luna medium | c30541d8c | `codex exec -s read-only` (`.agents/prompt-review.md`, stage CODE) | 0 | APPROVED, no findings (`docs/reviews/2026-11-20-purchase-manual-draft-br1-code-branch-r1.md`) |
| verify | – | claude:opus-5-5 | 077c5f41c | `backend-verify` full gate (`bun .agents/skills/backend-verify/scripts/backend-verify.ts`); `check-protected-branch --branch bugfix/purchase-manual-draft-br1`; `check-commit-msg --range origin/main..HEAD` | 0 | bun, prisma, migrate (dev + `flamboyan_br1_test`), conventions (0 error, 1 warn R007 in untouched `forecast/settings/settings.service.ts:171`), arch, typecheck, shared (31 + 1561 pass), test (6397 pass, 0 fail, 446 files), parity (0 error), web typecheck, security `security-quality: PASS (8 changed files, 1 security scope(s))`; remote branch name passes (local Orca name kept, user decision 2026-11-20); 6 subjects ok |
| merge | – | claude:opus-5-5 | d67811e91 → 7e759fc4b | `git merge origin/main` (389bb0286, PR #371); `prisma migrate deploy` on `flamboyan_br1_test` and dev `flamboyan` (user go-ahead; additive `forecast_groups_name_trgm_idx`) | 0 | no conflict, no file changed on both sides; PR diff unchanged (8 files) |
| verify | – | claude:opus-5-5 | 7e759fc4b | `backend-verify` full gate | 0 | all 11 steps ✅: conventions 0 error, 1 warn R007 (untouched); shared 31 + 1586 pass; test 6439 pass, 0 fail, 448 files; parity 0 error; web ✅; `security-quality: PASS (8 changed files, 1 security scope(s))` |

## Record

Bug: two MANUAL drafts hold RM X. "Tambah ke PO" of a Work Order for RM X into one of them returns 400 "RM X sudah masuk PO aktif <other draft>; hapus draft PO tersebut dulu" (issue #359). A single MANUAL draft also blocks a new Work Order draft for RM X, and Candidates names it as `active_po`.
Root cause: `activePoLineWhere` matched lines of every reserving PO, MANUAL included; the `source !== "MANUAL"` skip covered only the saved PO — evidence: `po.service.ts:1290-1304` (before), `:1546`, `:1951`; the RED rows above.
Fix: `activePoLineWhere` adds `source: { not: "MANUAL" }`; the guard and `findActivePoByRm` follow it. PRD BR-1 and `business-flow.md` name the case (`2ac0b2970`).
Test: `po.service.test.ts` "issue #359: a MANUAL draft of the same RM does not block a Work Order-backed draft (BR-1)" and "issue #359: a Work Order merges into one of two MANUAL drafts of the same RM (BR-1)"; `candidates.service.test.ts` "issue #359: a MANUAL PO of this month is not the active PO of a candidate (BR-1)" — failed before (162 pass / 3 fail), pass after (165 / 0).
Verification: affected tests 165 pass / 0 fail, exit 0; `src/test/purchase` 890 pass / 0 fail, exit 0; API typecheck exit 0; `security-quality: PASS (7 changed files, 1 security scope(s))`. The full gate follows in `branch-finish` §2.
Security: F1 information, accepted (a MANUAL PO and a Work Order PO can share an RM in one month, by user decision 2026-11-20); no high, medium, or low finding — checked: authorization, input, SQL, integrity, N+1, OWASP rows (`docs/reviews/2026-11-20-purchase-manual-draft-br1-be-security.md`).
Review: `docs/reviews/2026-11-20-purchase-manual-draft-br1-code-branch-r1.md` — APPROVED, no findings (codex:gpt-6-luna medium, commit `c30541d8c`)
Related risks: a MANUAL PO still counts as PO Open in Recommendation and Forecast RM (user decision, unchanged). The UI text at `rm-supplier-compare-dialog.tsx:275` already matches the rule.

QA report: n/a — solo mode, Bug tier

Lessons: none — the bug was a product rule gap that the PRD already stated; the only slip (executor exit codes hidden by a `tail` pipe) was one step, and the coordinator rerun caught it. `lessons.ts check`: ok (0 active).
