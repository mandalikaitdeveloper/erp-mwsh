# Plan: PO editor split under 400 lines

Date: 2026-11-20 · Branch: `refactor/po-editor-split` (flow §2.0) · Tier: Fast (user override, 2026-11-20: T2 adds a second track and touches several API modules, which §2.0 rates Standard; the user chose Fast because T2 removes dead code only) · Job: refactor
Modules: [purchase](../modules/purchase/README.md); T2 also touches forecast, inventory, outlet, suppliers, `src/lib`

## Brief

- Goal: `po-editor.tsx` has 404 lines, over the 400-line advisory limit (F003). Issue #361.
- Goal T2: the web gate `tsc` fails on `main` with 32 unused-code errors in `apps/api/src`. Issue #373.
- Expected result: `po-editor.tsx` is under 400 lines with the same behavior. The existing editor
  and wizard tests stay green.
- Non-goals: no change to UI, wording, submit flow, or the destination warehouse options. T2: no
  behavior change, no exported signature change, no change to the API tsconfig flags.

## Design

Move the incomplete-key responsibility into a new hook `use-incomplete-keys.ts` in the same
folder, next to `use-clear-warehouse-error.ts`. The hook owns the `incompleteKeys` state,
`markIncomplete` (gate key → form path, `po-editor.tsx:243-255`), the effect that follows
`initial.completeness_missing` (`po-editor.tsx:259-264`), and the derived messages
(`po-editor.tsx:146-150`). It reads `no_additional_charges` and `vat_exempt` itself through
`useWatch`; the editor passes the watched charges in. The editor keeps the submit flow and calls
`markIncomplete` from the hook. Expected size: about 380 lines. The hook imports only
`po-incomplete` (feature root) and `./po-form-path`, so FA04 holds (L191).
Coverage: no behavior change; the existing tests cover the gate-key messages and field errors.

T2: the web `tsc` applies `noUnusedLocals`, `noUnusedParameters`, and `verbatimModuleSyntax` to
the API sources it reaches through the RPC types. Each of the 32 symbols is dead: for example the
`*_EXPORT_MAX_ROWS` constants are replaced by `assertReportSize`, and `approval.service.ts` no
longer calls the approval-rate helpers. Remove unused imports, locals, and types. Prefix an unused
parameter with `_` so the signature stays. Use `import type` for `ZodSchema`.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | hooks + components | `apps/web/src/features/purchase/po/components/form/use-incomplete-keys.ts`, `apps/web/src/features/purchase/po/components/form/po-editor.tsx` | `frontend-ui` | `bun run --cwd apps/web test:ui -- src/test/purchase/po` and `test:logic` on `src/test/purchase/po` green before and after (L074); `wc -l` of `po-editor.tsx` < 400; web typecheck | – |
| T2 | be | BE | lib + services + controllers | the 23 `apps/api/src` files of #373 | `backend-dev-flow` | web `tsc` 0 errors; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd apps/api test` green | T1 |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet (subagent of this session)
- Code reviewer: none (refactor on Fast, flow §2.0; user override for T2)
- Review cap: n/a
- Finish: stop before push (default)
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | T1 | claude:sonnet | 1b5a51f17 → 1b5a51f17 | `bun run --cwd apps/web test:ui -- src/test/purchase/po` and `test:logic -- src/test/purchase/po` | 0 | ui 46 files / 612 tests; logic 61 files / 577 tests; no lesson |
| build | T1 | claude:sonnet | 1b5a51f17 → 948853a94 | same two commands after the change; `wc -l po-editor.tsx` | 0 | same counts; 404 → 379 lines; no lesson |
| verify | T1 | claude:sonnet | 948853a94 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 2 | conventions 0 error; arch 10 tests pass; tsc 32 errors in apps/api/src only, identical with T1 reverted (user decision, #373) |
| verify | T1 | claude:sonnet | 948853a94 | `bun run --cwd apps/web test:logic` / `test:ui` (full) | 0 / 0 | logic 373 files / 3000 tests; ui 237 files / 2109 tests |
| verify | T1 | claude:sonnet | 948853a94 | `bun .agents/skills/frontend-verify/scripts/verify-greps.ts` | 0 | no hit (51 added lines) |
| security | T1 | claude:sonnet | 948853a94 → 6dd4765ca | `bun run check:security -- --base d12bbc2e3 --head HEAD` (run twice) | 0 / 0 | `docs/reviews/2026-11-20-po-editor-split-fe-security.md`; PASS (4 changed files, 1 security scope(s)) both runs |
| self-review FE | T1 | claude:sonnet | 948853a94 | `frontend-security-review` Fast check + canonical greps | 0 | Findings: none; user reviewed the diff |
| build | T2 | claude:sonnet | 7cb486ffa → 1ff83ceaf | edits in 23 `apps/api/src` files (unused code only) | 0 | web `tsc` 32 → 0 errors; `RM_EXPORT_MAX_ROWS` export deleted (no other user); `SUPPLIER_EXPORT_MAX_ROWS` export kept (supplier tests use it); no lesson |
| verify | T2 | claude:sonnet | 1ff83ceaf | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` / `bun run --cwd apps/api gate` | 0 / 0 | web: 0 error, arch 10, logic 3000 tests; api: conventions 0 error, arch 31 tests, tsc clean |
| verify | T2 | claude:sonnet | 1ff83ceaf | `bun run --cwd apps/api test` (`.env.test`, REDIS_DB 4) | 1 | 6393 pass, 1 fail: `forecast-growth.seed.test.ts` (seed child process); the file also fails alone with T2 stashed (baseline), outside T2; superseded by the next row: the worktree `purchase-po-list-keep-supplier-name-search-insid` ran its suite on the same `flamboyan_test` + REDIS_DB 4 pair at the same time (L031, flow §6.4) |
| verify | T2 | claude:opus-5-5 | 722d8ea45 | `bun run --cwd apps/api test` on an own pair (`flamboyan_posplit_test`, REDIS_DB 9, migrated with `DATABASE_URL=… bunx prisma migrate deploy`) | 0 | 446 files, 6394 pass, 0 fail; the seed test passes alone and in the suite |
| verify | T2 | claude:sonnet | 1ff83ceaf | `bun scripts/check-parity.ts --strict` | 0 | 0 error |
| security | T2 | claude:sonnet | 1ff83ceaf → 3a03e3ebf | `bun run check:security -- --base d12bbc2e3 --head HEAD` (run twice) | 0 / 0 | `docs/reviews/2026-11-20-po-editor-split-be-security.md`; PASS (28 changed files, 2 security scope(s)) both runs |
| self-review BE | T2 | claude:sonnet | 1ff83ceaf | `backend-security-review` Fast check | 0 | Findings: none |
| merge | T1, T2 | claude:opus-5-5 | b734646bd → 63cd56c26 | `git merge origin/main` (81608ec07: #371, #374) | 0 | no conflict, no file overlap; new migration applied to `flamboyan_posplit_test` |
| verify-final | T1, T2 | claude:opus-5-5 | 63cd56c26 | `bun run check:bun`; api `gate`; web `gate` (heap 8192) | 0 / 0 / 0 | api: 0 error, 1 existing R007 warn, arch 31 pass, tsc clean; web: arch 10, logic 373 files / 3000 tests, tsc clean |
| verify-final | T1, T2 | claude:opus-5-5 | 63cd56c26 | `bun run --cwd apps/web test:ui` | 0 | 237 files / 2109 tests |
| verify-final | T1, T2 | claude:opus-5-5 | 63cd56c26 | `bun run --cwd apps/api test` then `test:migration` (own pair, REDIS_DB 9) | 0 / 0 | 448 files, 6439 pass, 0 fail; migration 37 files, 265 pass, 3 existing skips, 0 fail (L065) |
| verify-final | T1, T2 | claude:opus-5-5 | 63cd56c26 | `bun scripts/check-parity.ts --strict`; `check:security --base 81608ec07 --head HEAD` | 0 / 0 | parity 0 error; `security-quality: PASS (28 changed files, 2 security scope(s))` |

## Record

Fast: the verify output.

- `bun run check:bun` → exit 0 (Bun 1.3.14)
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 2 (conventions 0 error, 2 existing warns; arch 4 files / 10 tests pass; `tsc --noEmit` fails)
- `bun run --cwd apps/web test:logic` → exit 0, 373 files / 3000 tests
- `bun run --cwd apps/web test:ui` → exit 0, 237 files / 2109 tests
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts` → exit 0, no hit (51 added lines)
- `bun run check:security -- --base d12bbc2e3df18189043d303e2bfe5b837cc81be0 --head HEAD` → exit 0, `security-quality: PASS (4 changed files, 1 security scope(s))`; rerun identical (L158)
- `bun .agents/skills/lessons-learned/scripts/lessons.ts check` → exit 0
- Build: not run (no route, config, or dependency change). `bun audit`: not run (no dependency change).

T2 verify (#373):

- `bunx tsc --noEmit` in `apps/web` → exit 0, 0 errors (was 32)
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (conventions 0 error, arch 10 tests, logic 373 files / 3000 tests)
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` → exit 0 (conventions 0 error, 1 existing warn R007; arch 31 tests; tsc clean)
- `bun run --cwd apps/api test` → exit 0 on this worktree's own pair (`flamboyan_posplit_test`, REDIS_DB 9): 446 files, 6394 pass, 0 fail. The earlier exit 1 (`forecast-growth.seed.test.ts`) came from a second worktree that ran its suite on the shared `flamboyan_test` + REDIS_DB 4 pair at the same time (L031).
- `bun scripts/check-parity.ts --strict` → exit 0
- `bun run check:security -- --base d12bbc2e3df18189043d303e2bfe5b837cc81be0 --head HEAD` → exit 0, `security-quality: PASS (28 changed files, 2 security scope(s))`; rerun identical (L158)

Gate: exit 0 — the web gate is green after T2 (1ff83ceaf); the tsc baseline of 32 errors in apps/api/src is fixed by the T2 commit (#373). Earlier result at T1: exit 2, identical with T1 reverted, 0 in apps/web.

Final verify (63cd56c26, after the `origin/main` merge): every command above exit 0; see the `verify-final` ledger rows. Readiness: Ready for PR.

QA report: n/a — solo mode, Fast refactor

Lessons: none — the incidents were one-step slips or already covered (typecheck needs the heap option and a generated Prisma client: L024, L033; BSD sed with a slash: no repeat risk; the copied main-checkout `.env.test` shared a test pair with another worktree: L031 and flow §6.4 already hold the rule)
