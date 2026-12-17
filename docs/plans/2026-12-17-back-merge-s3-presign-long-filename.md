# Plan: back-merge main S3 presign fix (#990) into staging

Date: 2026-12-17 · Branch: `chore/back-merge-s3-presign-long-filename` (flow §2.0) · Tier: Fast (back-merge, plan mini) · Job: chore
Modules: qc, purchase (PO term document), inventory (FG stock reject), warehouse/stock (condition, disposal, outlet return)

## Brief

- Goal: bring `origin/main` 210467dea (#990) into `staging`.
- Expected result: `staging` has `buildContentDisposition` and the `S3_PRESIGN_ERROR` mapping, and every attachment download on staging signs a long or non-Latin file name.
- Non-goals: no new behavior beyond the port of the same fix to staging-only services.
- Input: user, 2026-12-17: "ya, hapus branch dan lanjut back-merge" (after the merge of #990).

## Design

1. Merge `origin/main` with a merge commit (T1, a36969406). One conflict: `docs/lessons/README.md`. Main L536 is staging L569 (L536 is taken on staging); main records keep L536.
2. Port (T2, efad40117): staging has three more downloads with the same unbounded header: `warehouse/stock/condition/condition.service.ts`, `disposal/disposal.service.ts`, `outlet-return/outlet-return.service.ts`. They now use `buildContentDisposition`. RED: one long Mandarin name test per service failed on the real Bun presign; GREEN after the port. Shared probe: `apps/api/src/test/fixtures/presign-probe.ts`.
3. No migration and no contract change.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | ARC | merge | merge commit; `docs/lessons/README.md`, L569 | `lessons-learned` | no conflict marker; `lessons.ts check`; `lessons.ts merge-check origin/main` | – |
| T2 | be | BE | port | the three warehouse services and their tests, `apps/api/src/test/fixtures/presign-probe.ts` | `backend-testing` | the three new tests fail first, then pass | T1 |
| T3 | verify | QA | verify | – | `backend-verify` | full backend gate (base = merge-base with staging), `check:workflow` | T2 |

Gates after T3: security evidence for the port, CODE review Codex `gpt-6-luna` medium (`codex exec -s read-only`). Finish: push + PR to `staging`.

## Execution Context

- Plan approved: user, 2026-12-17 ("lanjut back-merge")
- Execution mode: 1
- Transport: inline (this session)
- GitHub tracking: no
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 3
- Finish: push + PR to `staging`
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N
- Environment: dev DB `flamboyan_bm_s3`, test DB `flamboyan_bm_s3_test`, Redis 6382 (dev index 15, test index 14)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:opus-5.5 | 85a78d43e → a36969406 | `git merge origin/main` | 1 → 0 | one conflict, `docs/lessons/README.md`: staging side kept, main L536 added as L569 with a mapping line |
| task | T2 | claude:opus-5.5 | a36969406 → efad40117 | `bun run test` on the three warehouse tests (RED), then with the lib, QC, and term-document tests (GREEN) | 1 → 0 | RED: 3 fail on `not.toThrow()` of the real Bun presign; GREEN: 106 pass, 0 fail across 7 files |
| task | T1 merge-check | claude:opus-5.5 | 1bd0b0b9a | `lessons.ts merge-check origin/main` | 1 | main L352, L360, L388 "lost": staging holds them as L359, L371, L431 from earlier back-merges (older divergence, no lesson); `lessons.ts check` 0 |
| review-CODE | 1 | codex:gpt-6-luna medium | 1bd0b0b9a | slices port, merge | APPROVED (port), REVISE (merge, F1 medium) | [r1](../reviews/2026-12-17-back-merge-s3-presign-long-filename-code-r1.md) |
| task | F1 fix | claude:opus-5.5 | 1bd0b0b9a → 8d310ce82 | `lessons.ts check` | 0 | L388 → L431 mapping line |
| review-CODE | 2 | codex:gpt-6-luna medium | 8d310ce82 | delta | APPROVED, 0 | [r2](../reviews/2026-12-17-back-merge-s3-presign-long-filename-code-r2.md) |
| verify | T3 | claude:opus-5.5 | 1bd0b0b9a, 8d310ce82 | `backend-verify.ts` (full on 1bd0b0b9a; `--only test,parity,web,security` on 8d310ce82); `check:workflow` | 1 → 0 | bun, prisma, migrate, conventions, arch, typecheck, shared 3294 pass on 1bd0b0b9a; `check:workflow` 0 error. Test run 1 refused: another session's parallel run held test Redis 6380 (`item-s11-integration`), waited. Run 2: 3 timeouts in `item/issuance/issuance-report.test.ts` under load; the file alone 20 pass. Run 3 on 8d310ce82 with no other run: test 13314 pass, 0 fail; parity, web ok; `security-quality: PASS (22 changed files, 1 security scope(s))`. No lesson: shared-machine load, not this diff |
| task | reorder | claude:opus-5.5 | 1557a745d → 418f3b176 | `check:plan-gate`; `git cherry-pick -x` onto the merge commit; `git diff <old head> <new head>` | 1 → 0 | plan-gate refused the port commit before the plan commit. The unpushed commits were replayed with the plan first; the tree is identical (empty diff), so the reviewed and verified content is unchanged. Old SHAs in these records were updated (port efad40117, scan record 1bd0b0b9a, F1 fix 8d310ce82). Lesson L570 |
| task | CI fix | claude:opus-5.5 | f9b955227 → (this commit) | CI `backend-integration` on PR #991; local `bun test` (no `--isolate`) with `s3.test.ts` first, then `s3.presign-limit.test.ts` | 1 → 0 | RED: 29 pass, 1 fail ("Received value: https://bucket.r2.dev/..."), the prototype spy of `s3.test.ts` leaked; GREEN: 30 pass after `afterAll(fileSpy.mockRestore)`. Other CI failures (`backend-migration` SQLSTATE 23001 vs 23503, FK cleanup in `item/import/import.forecast.test.ts` and `forecast/rm/fixtures/item-planning.fixture.ts`) also fail on the staging head 85a78d43e; `sop-gate` is billing. Lesson L571 |
| review-CODE | 3 | codex:gpt-6-luna medium | 3801042cd | delta (CI fix) | APPROVED, 0 | [r3](../reviews/2026-12-17-back-merge-s3-presign-long-filename-code-r3.md); `typecheck:heap` 0 |

## Record

QA report: n/a — back-merge, Fast tier

Lessons: L570 (plan before the port commit of a back-merge), L571 (restore a Bun prototype spy); the port itself repeats the #990 root cause (L536 / staging L569)
