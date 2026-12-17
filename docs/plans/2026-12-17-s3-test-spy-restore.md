# Plan: restore the S3Client prototype spy of the s3 lib tests

Date: 2026-12-17 · Branch: `bugfix/s3-test-spy-restore` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: -

## Brief

- Goal: `apps/api/src/test/lib/s3.test.ts` leaks its `S3Client.prototype.file` spy into later test files of the same process.
- Expected result: `s3.presign-limit.test.ts` uses the real Bun presign in any file order; the main CI `backend-integration` job passes it.
- Non-goals: no production source change.

## Design

Symptom: CI `backend-integration` of staging back-merge PR #991 failed at `apps/api/src/test/lib/s3.presign-limit.test.ts:44` ("Received function did not throw / Received value: https://bucket.r2.dev/test/id/uuid.webp?sig=abc"). Main has the same two files from #990; its CI did not run (billing).
Trigger: `s3.test.ts` runs before `s3.presign-limit.test.ts` in one `bun test` process without `--isolate`.
Expected result source: the user (2026-12-17, "Ya, bugfix PR ke main": the same `afterAll` restore and lesson as staging).
Root cause [Certain, reproduced]: `s3.test.ts` calls `spyOn(S3Client.prototype, "file")` and never restores it; the prototype is shared by the process. While it leaks, the real-Bun `not.toThrow()` checks pass against the mock.
Fix: keep the spy in `fileSpy` and restore it in `afterAll`. Staging has the same fix (3801042cd, staging lesson L571).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | test | `apps/api/src/test/lib/s3.test.ts`, `docs/lessons/` | `backend-testing` | `bun test` (no `--isolate`) on copies of both files with the mock file first fails first, then passes; `bun run --cwd apps/api test src/test/lib/s3.test.ts src/test/lib/s3.presign-limit.test.ts` | – |

## Execution Context

- Plan approved: user, 2026-12-17 ("Ya, bugfix PR ke main"; the fix and lesson named in the question)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session; the same fix the user approved on staging)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: push + PR to `main`
- Team mode: team
- Positions: SA=n/a; ARC=n/a; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:opus-5.5 | 11b80f0a4 → 1baa46219 | `bun test` (no `--isolate`) on copies of `s3.test.ts` then `s3.presign-limit.test.ts`; `bun run --cwd apps/api test src/test/lib/s3.test.ts src/test/lib/s3.presign-limit.test.ts` | 1 → 0 | RED: 29 pass, 1 fail ("the untrimmed Mandarin header is the case Bun rejects"); GREEN: 30 pass, 0 fail in both runs. Lesson L537 (staging L571) |
| self-review BE | T1 | claude:opus-5.5 | 1baa46219 | `backend-testing` checklist; `typecheck:heap` | 0 | test-only change; the guard test fails while the mock leaks |
| review-CODE | 1 | codex:gpt-6-luna medium | 1baa46219 | `codex exec -s read-only` | APPROVED, 0 | [r1](../reviews/2026-12-17-s3-test-spy-restore-code-branch-r1.md) |
| verify | T1 | claude:opus-5.5 | 1baa46219 | `backend-verify.ts` (full) | 0 | bun, prisma, migrate, conventions, arch, typecheck, shared (2462 pass), test 10155 pass 0 fail, parity, web; `security-quality: PASS (4 changed files, 0 security scope(s))` |

## Record

Bug: `s3.presign-limit.test.ts:44` failed in CI with the mock URL `https://bucket.r2.dev/test/id/uuid.webp?sig=abc` (staging back-merge PR #991); main has the same files from #990.
Root cause: `apps/api/src/test/lib/s3.test.ts` spied on the shared `S3Client.prototype.file` and never restored it; a later file in the same process got the mock — evidence: local `bun test` (no `--isolate`) on copies of both files, mock file first.
Fix: keep the spy in `fileSpy` and restore it in `afterAll` (1baa46219).
Test: "the untrimmed Mandarin header is the case Bun rejects" — failed before (29 pass, 1 fail), passes after (30 pass, 0 fail).
Verification: full `backend-verify` on 1baa46219 green (10155 pass, 0 fail; `security-quality: PASS (4 changed files, 0 security scope(s))`).
Security: none — checked: test-only change, no production source.
Review: `docs/reviews/2026-12-17-s3-test-spy-restore-code-branch-r1.md` (APPROVED at 1baa46219).
Related risks: none.

QA report: n/a — Bug tier, not required

Lessons: L537 (staging L571)
