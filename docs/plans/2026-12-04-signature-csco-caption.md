# Plan: signature caption COO → CSCO

Date: 2026-12-04 · Branch: `feature/signature-csco-caption` (flow §2.0) · Tier: Fast · Job: feature
Modules: [forecast/wo-signature](../modules/forecast/wo-signature/README.md)

## Brief

- Goal: the "Disetujui Oleh" caption on print and screen signature areas shows "Direktur / COO". The correct role is CSCO.
- Expected result: every signature area shows "( Direktur / CSCO )" (Recommendation print and the other pages with the same block).
- Non-goals: no backend, contract, or permission change. No layout change.

## Design

Replace the text "Direktur / COO" with "Direktur / CSCO" in each place it is written:
- `apps/web/src/lib/utils/print-signature.ts` → `DIRECTOR_CAPTION` (Recommendation, discontinue, RM planning, and other users of the constant).
- `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/components/ui/print-report.tsx`.
- `apps/web/src/features/forecast/components/forecast-print.ts`, `apps/web/src/features/purchase/po/candidates/candidates-print.ts`.
- PO print column "Sign of COO" (`po-print.ts:229`): per the user's answer at the Plan stop.
- Tests that assert the old text change with it. Module docs `forecast/wo-signature` get the same rename.
Coverage: Clear.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | T1 | claude:opus-5.5 | b8ad4bde6 → ff0e20220 | `vitest print-signature.test.ts` red, then `test:logic`, `test:ui` | 0 | logic 4284 passed, ui 3296 passed |
| T2 | T2 | claude:opus-5.5 | b8ad4bde6 → ff0e20220 | `grep "Direktur / COO" apps docs/modules` | 0 | only the 2026-11-24 history line keeps COO |
| security | – | claude:opus-5.5 | ff0e20220 | `check:security` | 0 | PASS (24 changed files) |
| T1 | fe | FE | ui text | files of Design + `apps/web/src/test/**` | `frontend-dev-flow` | update tests to "CSCO" first (red), then source; `bun run --cwd apps/web test:logic` and `test:ui` green | – |
| T2 | docs | SA | docs | `docs/modules/forecast/wo-signature/{README,flow,ui}.md` | `module-documentation` | `grep -rn "Direktur / COO" apps docs/modules` is empty | T1 |

## Execution Context

- Plan approved: user, 2026-12-04 (Plan stop, flow §5; PO "Sign of COO" included)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5
- Code reviewer: none (text-only change)
- Review cap: 1
- Finish: stop before push (default)
- Team mode: team
- Positions: SA=mikaeladityan; ARC=mikaeladityan; BE=n/a; FE=mikaeladityan; QA=mikaeladityan

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| T1 | T1 | claude:opus-5.5 | b8ad4bde6 → 70762336a | `vitest print-signature.test.ts` red (4 failed), then `test:logic`, `test:ui` | 0 | logic 4284 passed, ui 3296 passed |
| T2 | T2 | claude:opus-5.5 | b8ad4bde6 → 70762336a | `grep "Direktur / COO" apps docs/modules` | 0 | only the 2026-11-24 history line keeps COO |
| security | – | claude:opus-5.5 | ff0e20220 | `check:security` | 0 | PASS (24 changed files) |

| T3 | T3 | claude:opus-5.5 | 9035f3196 → f0d0817e7 | web `gate`, api `gate`, api `test`, `check:parity --strict`, `check:security` | 0 | web 4284 logic passed; api 8928 passed; parity 0 errors; security PASS (2 scopes) |

T3 (user, 2026-12-04): remove the unused `index` in `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:97`. It already failed the web typecheck on `main` (TS6133).

## Record

Verify: web `gate` green (conventions, arch, tsc, logic 4284); `test:ui` 3296 passed; api `gate` green; api `test` 8928 passed on the disposable DB `flamboyan_sigcsco_test` (the shared `flamboyan_test` lacks newer migrations, P2021); parity strict 0 errors; `check:security` PASS.

QA report: n/a — text-only change.

Lessons: none — no incident.
