# Plan: back-merge main test spy fix (#992) into staging

Date: 2026-12-17 · Branch: `chore/back-merge-s3-test-spy-restore` (flow §2.0) · Tier: Fast (back-merge, plan mini) · Job: chore
Modules: -

## Brief

- Goal: bring `origin/main` 3a20e5205 (#992) into `staging`.
- Expected result: `staging` holds the main history of #992. The test change is already on staging (3801042cd, #991), so the merge adds only records.
- Non-goals: no code change.
- Input: user, 2026-12-17: "Hapus branch + back-merge".

## Design

1. Merge `origin/main` with a merge commit (T1). Trial merge: one conflict, `docs/lessons/README.md`; `apps/api/src/test/lib/s3.test.ts` merges clean (same change on both sides).
2. Main L537 is the same rule as staging L571 (#991). Drop the L537 file on staging and add the mapping line `main L537 is L571`; main records keep L537.
3. Docs-only diff against staging: no build and no app tests (testing policy). Run `lessons.ts check`, `check:workflow`, `check:plan-gate`, `check:commit-msg`.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | merge | merge commit; `docs/lessons/README.md` | `lessons-learned` | no conflict marker; `git diff origin/staging -- apps packages` is empty; `lessons.ts check`; `check:workflow`; `check:plan-gate`; `check:commit-msg` | – |

## Execution Context

- Plan approved: user, 2026-12-17 ("Hapus branch + back-merge")
- Execution mode: 1
- Transport: inline (this session)
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: none (chore default, flow §2.0; docs-only diff)
- Review cap: -
- Finish: push + PR to `staging`
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:opus-5.5 | 62c2e233e → 7ab92fe03 → (this commit) | `git merge --no-ff origin/main`; `git rm` of the main L537 file | 1 → 0 | One conflict (`docs/lessons/README.md`, staging side kept). The first `git rm` failed on the staged file, so the merge commit kept the L537 file; this commit removes it and adds the L537 → L571 line. `git diff origin/staging -- apps packages` empty; `lessons.ts check` ok. No lesson: a one-step slip fixed at once |

## Record

QA report: n/a — back-merge, docs-only diff

Lessons: none — a mapping of the same rule (main L537 = staging L571)
