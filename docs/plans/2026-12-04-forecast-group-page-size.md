# Plan: forecast group page size

Date: 2026-12-04 · Branch: `hotfix/forecast-group-page-size` (flow §2.0) · Tier: Bug · Job: hotfix
Modules: [forecast](../modules/forecast/README.md)
Origin: regression of PR #719 (ADR 0026, `docs/plans/2026-12-04-datatable-page-size-cap.md`)

## Brief

- Goal: Forecast Settings → Groups fails with 422 after the user picks 250 or 500 rows in Anchor Group.
- Expected result: the Groups list accepts `take` 1–500 with default 25, like every paged list of ADR 0026.
- Non-goals: the FG option lookup (`QueryForecastFgOptionSchema`, cap 100), other sections.

## Design

- Symptom: Anchor Group → "per halaman" 250 → switch section to Groups → the group list request answers 422 `VALIDATION_ERROR`; the section shows its error state.
- Trigger: the sections share one URL `take` (`apps/web/src/features/forecast/settings/use.settings.ts:78`, typed from `QueryRmAnchorGroupSchema`, 1–500 since #719); a section switch keeps it (`components/settings-page.tsx:36`); `useGroupTableState` sends it (`use.settings.ts:407`).
- Root cause: #719 raised Anchor Group, Buffer, and History to 500 but left `QueryForecastGroupSchema.take` at 100 (`packages/shared/src/forecast/settings/group.schema.ts:99`). Probe: anchor accepts 250/500, group refuses (`too_big`).
- Expected result source: ADR 0026 and the user's rule "paged: default 25, up to 500" (2026-12-04); the user chose this fix at the end stop of #719 ("Groups ikut 1–500").
- Fix: `QueryForecastGroupSchema.take` → `zListTake`; the Groups select `GROUP_PAGE_SIZES` (`components/group-list.tsx:15`, `[25, 50, 100]`) → 10, 25, 50, 100, 250, 500. The group list is a small master table: one `findMany` + count (no per-row read).
- Tier note: the contract change only widens a cap under the approved ADR 0026; no new business rule. Coverage: Clear.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | ARC | shared contract + tests | `packages/shared/src/forecast/settings/group.schema.ts`, `packages/shared/src/forecast/settings/settings.schema.test.ts`, `apps/api/src/test/forecast/settings/settings.routes.test.ts` | `backend-dev-flow`, `backend-testing` | Fails first: group take 500 accepted, 501 refused, default 25; route `GET /groups?take=500` → 200 with take 500, `take=501` → 422. `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test src/test/forecast/settings`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | – |
| T2 | fe | FE | ui + logic test | `apps/web/src/features/forecast/settings/components/group-list.tsx`, a test in `apps/web/src/test/forecast/settings/` | `frontend-ui`, `frontend-testing` | Fails first: the Groups page-size options are 10–500, and a URL take 250 from Anchor gives a group query that `QueryForecastGroupSchema` accepts. `bun run --cwd apps/web test:ui -- src/test/forecast/settings`; `bun run --cwd apps/web test:logic -- src/test/forecast/settings`; web typecheck | T1 |

## Execution Context

- Plan approved: user, 2026-12-04 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:sonnet (user, 2026-12-04)
- Code reviewer: codex:gpt-6-luna medium (second Codex account)
- Review cap: 2 (hotfix)
- Finish: push + PR to `main` + CI check, then a back-merge PR into `staging` (user, 2026-12-04)
- Team mode: team (`docs/team.md` at `origin/main`); this holder holds SA, ARC, BE, FE, QA
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| probe | – | claude:opus | 69f0ec979 | `bun /tmp/forecast-group-hotfix/probe.ts` | 0 | anchor accepts take 250/500; group refuses (`too_big`) |
| build | T1 | claude:sonnet | 69f0ec979 → b5e8a1bd6 | `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test src/test/forecast/settings`; `turbo typecheck --filter=@erp/api --filter=@erp/web` | 1 → 0 | RED: group take 500 refused (`too_big`), route take=500 failed; GREEN: shared 2266, api 181, typecheck 3/3 |
| build | T2 | claude:sonnet | b5e8a1bd6 → 32fe7960e | `bun run --cwd apps/web test:ui -- src/test/forecast/settings`; `test:logic -- src/test/forecast/settings`; web typecheck | 1 → 0 | RED: options `[25,50,100]`; GREEN: ui 238, logic 124, typecheck 0 |
| security | T1–T2 | claude:opus | 32fe7960e | `docs/reviews/2026-12-04-forecast-group-page-size-security.md` | 0 | PASS |
| verify | all | claude:opus | b724bb608 | `check:bun`; shared gate; api gate; api test; parity; web gate; `test:ui`; greps; `check:security --base <merge-base origin/main>`; commit-msg; plan-gate; protected-branch | 0 | shared 2266; api 8928 pass; web logic 4284; UI 3296; security PASS (11 files); first security run had an empty base (`scripts/base-branch.ts` is staging-only), rerun with origin/main |
| fix | CI | claude:opus | d93824c4a → HEAD | cherry-pick from staging: 6af72a22d (benchmark fixtures reset), 31ec389c4 (restore the QC incoming S3 fake), 2c60a324a (BR14 AC21 ASCII seed; the COLLATE "C" production commits a8313419e and 66e56a0b4 stay on staging); `bun run --cwd apps/api test:serial` | 0 | CI run 47315778441: hosted runner + REDIS_DB fixed 4 of 9; serial local run 8928 pass, 0 fail; the RM CSV round-trip passes locally in both time zones |
| fix | CI | claude:opus | a01645218 → 9e3fd5c88 | `bun run --cwd apps/api test src/test/inventory/rm/rm.service.test.ts`; API typecheck | 0 | CI run 47319261126: 8927 pass, 1 fail (RM round-trip); test now exports only its own RM (user choice), 80 pass; L389; review codex APPROVED (`docs/reviews/2026-12-04-forecast-group-page-size-ci-tests-r1.md`) |
| back-merge | – | claude:opus | main 03b772858 → staging | `chore/back-merge-forecast-group-page-size` | 0 | Lesson ids renumbered on staging (L118): L387 → L430, L388 → L431, L389 → L432; the RM test comment cites L432. backend-integration keeps the staging self-hosted runner (user, 2026-12-04); the self-hosted risk of PR jobs on staging stays a separate follow-up |

## Record

Bug: Forecast Settings → Groups answers 422 after Anchor Group leaves a URL `take` of 250 or 500.
Root cause: the sections share one URL `take`; #719 raised it to 500 for Anchor, Buffer, and History but left `QueryForecastGroupSchema.take` at 100 — evidence: `group.schema.ts:99`, `use.settings.ts:78`, `settings-page.tsx:36`, probe.
Fix: group take → `zListTake`; Groups options 10–500 (b5e8a1bd6, 32fe7960e).
Test: `settings.schema.test.ts` group take 1–500; route `GET /groups?take=500` → 200, `take=501` → 422; `group-list.test.tsx` options; `use.settings.test.tsx` shared URL take 250 — failed before (schema, route, options), pass after.
Verification: see the ledger rows `build T1`, `build T2`, and `verify`.
Security: none — checked: guard and permission unchanged, hard cap 500, list window, small master table (`docs/reviews/2026-12-04-forecast-group-page-size-security.md`).
Review: `docs/reviews/2026-12-04-forecast-group-page-size-code-r1.md` — APPROVED (codex gpt-6-luna, round 1).
Related risks: none found; the reviewer checked every section schema that reads the shared URL `take`.

QA report: n/a — Bug tier hotfix (`docs/qa/README.md`)

Lessons: L387 (raise a shared URL field cap in every reader), L388 (REDIS_DB in the API job, hosted runner), L389 (scope a test export to its own rows)
