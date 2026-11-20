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

## Record

Bug only: the `bug-fix` report goes here at the end.

QA report: n/a — solo mode, Bug tier

Lessons: <pending>
