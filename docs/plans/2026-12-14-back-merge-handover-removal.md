# Plan: back-merge main (PO draft wizard #924, QC handover removal #925) into staging

Date: 2026-12-14 · Branch: `chore/back-merge-handover-removal` (flow §2.0) · Tier: Fast (back-merge, plan mini) · Job: chore
Modules: [qc/handover-to-fg](../modules/qc/handover-to-fg/README.md), [purchase](../modules/purchase/README.md)

## Brief

- Goal: bring `origin/main` 826486538 (PR #924 and PR #925) into `staging`.
- Expected result: `staging` has the PO draft wizard and financials sheet (#924) and no QC handover code (#925). The Kertas Tester pairing helper lives in `qc/internal/`. The data migration `20261214120000_remove_handover_role_permissions` is in the tree.
- Non-goals: no new behavior. Change only the conflict resolution and what the stricter staging checks demand.
- Input: user, 2026-12-14: "Sudah saya merge keduanya lanjut back-merge".

## Design

1. Merge `origin/main` with a merge commit (T1). The trial merge has 19 conflicting paths.
2. Modify/delete conflicts (staging edited the handover files, main deleted them): delete them. Delete conflicts where staging removed a test that main edited (`anchor-group.qc.test.ts`, `rm-planning.paired-stock.test.ts`): stay deleted (staging removed the anchor-group logic).
3. Content conflicts: `rm-planning.source.shared.ts` and `incoming-list-table.tsx` take the staging side (main only changed comments or a removed column that staging already dropped); `warehouse.service.ts` keeps the staging item-stock reads and drops the `qCHandover` reads; `forbid-act-as.routes.test.ts` keeps staging's disposal route and drops the handover routes; `rm-open-po.received.test.ts` keeps staging's test body with main's renamed title; `docs/modules/warehouse/transfer/README.md` keeps both lines.
4. Lessons: main's new lesson L535 collides with staging's L535 (`codegraph-cli-missing`). Renumber main's lesson to L556 (next free id after L555) in its file, its index row, and its citation in `docs/plans/2026-12-14-purchase-po-draft-submit-form.md`. Main's other index rows (L501 to L534) are older renumberings of staging rows; the staging block stays.
5. Staging-only checks that the merged code meets: FA05 (relative imports of two or more levels) fails in two files that #924 added (`financials-sheet.tsx`, `submit-financials-recap.tsx`): use the `@/` alias. The baselines `module-folders.baseline.ts` (arch) and `f002-baseline.ts` (web) list handover entries that no longer exist: delete them and update the counts in their tests (internal folders 10 → 9, F002 baseline 45 → 36).
6. #925 has a deploy prerequisite (BR8): before the staging deploy, check that the database has no unfinished handover. The staging database is a development database.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | merge | merge commit; conflict files above; two FA05 import fixes; two baselines and their tests; lesson renumber | `backend-dev-flow`, `frontend-dev-flow` | no conflict marker; shared gate; API gate and affected API tests one by one; `test:migration`; web gate; `test:ui`; web build | – |

Finish: push + PR to `staging`.

## Execution Context

- Plan approved: user, 2026-12-14 ("lanjut back-merge")
- Execution mode: 1
- Transport: inline (this session)
- GitHub tracking: no
- Executor: claude:sonnet-5-5 (this session)
- Code reviewer: none (not asked; both source PRs had a CODE review APPROVED; the resolutions are listed in Design)
- Finish: push + PR to `staging`
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:sonnet-5-5 | d7069b576 → merge | `git merge --no-ff origin/main` (19 conflicts resolved per Design); shared gate 3188 pass; API gate 0 fail (arch counts fixed); 55 affected API test files pass one by one; `test:migration` 998 pass; web gate 6547 pass; `test:ui` 5491 pass; `check:parity --strict` 0 error; web build ok; `check:workflow` 0 error | 0 | decisions: handover files deleted, anchor-group tests stay deleted, staging side taken in `rm-planning.source.shared.ts` and `incoming-list-table.tsx`; lesson L535 (main) → L556; two FA05 fixes in `financials-sheet.tsx` and `submit-financials-recap.tsx`; arch baseline 10 → 9 internal folders; F002 baseline 45 → 36. No `check:security` run: no new production logic, only the merge and 6 import paths. no lesson |
| fix | T1 | claude:sonnet-5-5 | e62f8b503 → next | `bun run test:scripts` (347 pass after the fix; 1 fail before: `team queue > the repo PRD parses and every row has a known status`), `bun run typecheck:scripts` 0 error | 0 | root cause: the PRD status cell of the termin-tracking row started with `S1 implemented ...`, which `statusOf` reads as unknown; the same failure exists on `origin/staging` and `origin/main` (checked with `parseFeatures` on each). It made the hosted `sop-gate` job red on this PR; fixed here with the prefix `implemented;`. no lesson |
