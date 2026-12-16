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
2. Port (T2, bebeb7958): staging has three more downloads with the same unbounded header: `warehouse/stock/condition/condition.service.ts`, `disposal/disposal.service.ts`, `outlet-return/outlet-return.service.ts`. They now use `buildContentDisposition`. RED: one long Mandarin name test per service failed on the real Bun presign; GREEN after the port. Shared probe: `apps/api/src/test/fixtures/presign-probe.ts`.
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
| task | T2 | claude:opus-5.5 | a36969406 → bebeb7958 | `bun run test` on the three warehouse tests (RED), then with the lib, QC, and term-document tests (GREEN) | 1 → 0 | RED: 3 fail on `not.toThrow()` of the real Bun presign; GREEN: 106 pass, 0 fail across 7 files |

## Record

QA report: n/a — back-merge, Fast tier

Lessons: none — the port repeats the #990 root cause (L536 / staging L569)
