# Plan: calc purity arch test (A09, P1)

Date: 2026-11-25 · Branch: `chore/calc-purity-arch-test` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-` (architecture gate) · Issue: #434

## Brief

- Goal: the existing pure calculation files have no gate that keeps them free of I/O and clock reads.
- Expected result: `bun run --cwd apps/api check:arch` fails when a selected calculation file imports database, Redis, queue, HTTP, UI, or a service or shared module, or reads the clock.
- Non-goals: no new layer or folder, no file moves, no production code change. `purchase/internal/purchase-order.shared.ts` (PO discount and totals) stays out: it mixes calculation with `new Date()` defaults and `RequestUser`.

## Design

- Codebase finding: the selected files are already clean on `26a1bc13f`. The rule is a regression guard (fitness function), not a fix.
- Selected boundary (`P1_FILES`): every `src/**/*.calc.utils.ts` (glob, so new calc files are covered), plus the explicit files `lib/planning/forecast.formula.utils.ts`, `lib/planning/forecast.stock-allocation.utils.ts`, `lib/planning/recipe-bom.utils.ts`, `lib/outlet-safety-stock.ts`, `modules/application/purchase/internal/purchase.coverage.utils.ts`. Each has a golden test today.
- Mechanism: a `Bun.Glob` text scan, the same shape as `D1 forecast` (`layers.arch.test.ts:58`). ArchUnitTS checks only internal imports, so it cannot reject `hono` or `bullmq` (`docs/conventions/architecture-tests.md` → Known limits).
- Forbidden value imports: `config/{prisma,redis,queue,env}`, `hono`, `bullmq`, `ioredis`, `pg`, `@prisma/adapter-pg`, `googleapis`, `lib/s3`, `react`, `apps/web`, and relative `*.service`, `*.shared`, `*.route`, `*.controller`, `*.queue` modules (closes the transitive path). `import type` is allowed.
- Allowed: `@prisma/client` (four files use `Prisma.Decimal`, a value type with no I/O), `@erp/shared`, `lib/errors`, and other `P1_FILES`.
- Forbidden clock reads: `new Date()` with no argument and `Date.now()`. `new Date(value)` stays allowed.
- Proof of rejection (AC2): a pure detector function, tested with literal source strings in the same test file. No fixture file on disk (AGENTS.md rule 8).
- An explicit file that is missing fails the test, so a rename cannot turn the rule green by accident.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | tests | `apps/api/src/test/arch/calc-purity.arch.test.ts` | `backend-testing` | `bun run --cwd apps/api check:arch` green; detector cases with a forbidden import or clock read fail first (RED before the detector exists); golden tests `bun test src/test/forecast/forecast.formula.utils.test.ts src/test/forecast/recipe/recipe-bom.utils.test.ts src/test/forecast/discontinue/discontinue.calc.utils.test.ts src/test/forecast/rm/anchor-group/anchor-group.calc.utils.test.ts src/test/outlet/safety-stock/safety-stock.calc.test.ts` in `apps/api` green | – |
| T2 | docs | BE | docs + skill | `.agents/skills/backend-dev-flow/references/rules/architecture.md` (new `## A09`), `.agents/skills/backend-dev-flow/references/rules.md` (A09 row, P1 checker row), `docs/conventions/architecture-tests.md` (P1 row) | `backend-dev-flow` | `rg -n -e "A09" -e "P1" .agents/skills/backend-dev-flow/references/rules.md .agents/skills/backend-dev-flow/references/rules/architecture.md docs/conventions/architecture-tests.md` | T1 |
| T3 | be | BE | verify | – (hand-off: code reviewer of another model family on the final commit) | `backend-verify` | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`, `bun run check:bun`, `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` | T2 |

## Execution Context

- Plan approved: user, 2026-11-25 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet (subagent of this session; gates, review, and finish run in this session)
- Code reviewer: codex:gpt-6-luna high (another model family; required because T2 edits `.agents/`)
- Review cap: 2
- Finish: stop before push (default)
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N

A plan mini has no `Parallel executors`, `Doc reviewer`, `GitHub tracking`, `Base commit`, or
`Environment per track` field. `feature-execute` §1 checks only the fields above.

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | – | claude:opus | `b769532cc` | `bun run --cwd apps/api check:arch`; golden tests with `ARCH_ONLY=1` | 0 | arch 33 pass; golden 75 pass (after `bunx prisma generate` in the new worktree) |
| build | T1 | claude:sonnet | `b769532cc` → `2e985b7e8` | `ARCH_ONLY=1 bun test src/test/arch/calc-purity.arch.test.ts`; `bun run check:arch` | 0 | RED with stub detector: 6 pass, 12 fail; GREEN 18 pass; arch 51 pass; mutation (`config/prisma` import in `forecast.formula.utils.ts`) fails and names the file, then reverted; no lesson (BSD `sed 1i` retry and a typecheck OOM without the 8 GB heap are known, L067) |
| build | T2 | claude:sonnet | `2e985b7e8` → `452cc8eca` | `rg -n -e "A09" -e "P1" <3 files>` | 0 | 6 hits; sentence-length self-check: only table rows flagged, each cell ≤ 25 words; no lesson |
| verify | T3 | claude:opus | `452cc8eca` | `bun .agents/skills/backend-verify/scripts/backend-verify.ts --skip web` | 0 | bun, prisma, migrate (153, dev + test), conventions, arch 51, typecheck, shared 1978 pass, test 8021 pass 0 fail, parity 0 error, security PASS (0 scope); web skipped: no contract change |
| security | – | claude:opus | `452cc8eca` | Fast security check (flow §2.1) | – | n/a: no production source under `apps/api/src/` changed (test and docs only) |
| review r1 | – | codex:gpt-6-luna high | `48acdb977` | Orca worker, detached review worktree | – | REVISE, F1 medium accepted (`docs/reviews/2026-11-25-calc-purity-code-branch-r1.md`); review worktree clean after the review |
| fix | F1 | claude:sonnet | `48acdb977` → `3ed3136e5` | `ARCH_ONLY=1 bun test src/test/arch/calc-purity.arch.test.ts`; `bun run check:arch`; `typecheck`; `check:conventions` | 0 | RED regex: 22 pass, 5 fail; GREEN AST: 27 pass; arch 60 pass (rerun by coordinator); mutations `config/prisma` import and `Date()` both fail and name the file; lesson L296 |
| review r2 | – | codex:gpt-6-luna high | `0550d255a` | new Orca worker, review worktree detached before start | – | APPROVED; F2, F3 low accepted, F4 low rejected (verbatim reviewer reply) (`docs/reviews/2026-11-25-calc-purity-code-branch-r2.md`) |
| fix | F2, F3 | claude:sonnet | `0550d255a` → `3c4455fe9` | `ARCH_ONLY=1 bun test src/test/arch/calc-purity.arch.test.ts`; coordinator rerun of `check:arch`, `typecheck`, `check:conventions` | 0 | RED: type-only import-equals case fails (28 pass, 1 fail); GREEN 29 pass; arch 62 pass; typecheck and conventions exit 0; no new lesson (F2 is a one-step slip covered by L296) |
| review r3 | – | codex:gpt-6-luna high | `f8696301f` | new Orca worker, scope-limited fix check (prompt-review rule 5) | – | APPROVED, no findings (`docs/reviews/2026-11-25-calc-purity-code-branch-r3.md`); review loop closed |
| finish verify | – | claude:opus | `22f4a2b4c` | `backend-verify.ts --skip web`; `--only migration-test`; `check:arch` in the review worktree without env files (L065) | 0 | bun, prisma, migrate, conventions, arch 62, typecheck, shared 1978, test 8032 pass 0 fail, parity 0 error, security PASS (10 files, 0 scope); migration-test 410 pass 0 fail (413 ran); arch without env 62 pass; branch and commit-msg checks exit 0. Supersedes the `## Record` verify line |
| close-out | – | claude:opus | `22f4a2b4c` | `lessons.ts check` | 0 | Lessons: L296. Incidents: F1 → L296; F2 → covered by L296; review worktree created at `main`, detached before the reviewer read code → L274 guard gap, user decision at the end stop. Fold due: 99 active lessons |
| end stop | – | user | `6bca00764` | AskUserQuestion | – | push + draft PR; fix the L274 gap on this branch |
| fix | L274 | claude:opus | `6bca00764` → `f69b09a51` | `lessons.ts check` | 1 → 0 | `transports.md` reviewer steps: `--base-branch`, SHA check first in the spec, SHA check after each start; L274 Guard and Evidence updated. Incident: `lessons.ts check` piped into `tail -1` hid exit 1 and commit `94711704e` ran with a 23-word sentence; fixed in `f69b09a51`; lesson L297 |
| lesson | L297 | claude:opus | `f69b09a51` | `lessons.ts check` (redirected, exit tested) | 0 | `lessons-learned/SKILL.md` step 5 forbids piping the check |
| review docs r1 | – | codex:gpt-6-luna high | `acf9fe4da` | Orca worker, review worktree detached and checked before the start | – | REVISE: W1, W2 medium accepted (`docs/reviews/2026-11-25-calc-purity-workflow-docs-r1.md`) |
| fix | W1, W2 | claude:opus | `acf9fe4da` → next commit | `lessons.ts check` (redirected, exit tested) | 0 | reviewer and worker worktree lines of `transports.md` §3 follow L289 (`git worktree add`); SHA check before each start; untested `--base-branch` path and the `send` recovery removed; L274 points to L289; L289 Guard filled with the repeat as Evidence. Incident: `lessons.ts find` output cut with `head -10` hid L289; covered by the existing L289 hit, no new lesson |
| review docs r2 | – | codex:gpt-6-luna high | `9e7c68b29` | Orca worker, SHA checked before the start | – | APPROVED, no findings (`docs/reviews/2026-11-25-calc-purity-workflow-docs-r2.md`); workflow docs loop closed |
| finish checks | – | claude:opus | `9e7c68b29` | `git diff --stat 22f4a2b4c..HEAD -- apps packages`; `check:bun`; `check-parity --strict`; `check:security` (merge-base); `lessons.ts check` | 0 | no `apps/` or `packages/` change since the full gate at `22f4a2b4c`, so that gate stands; parity 0 error; security PASS (16 files, 0 scope); Lessons: L296, L297 (L274 and L289 updated). Fold due: 100 active lessons |

## Record

Fast: the verify output goes here.

Backend verification (`452cc8eca`, worktree DBs `flamboyan_calcpurity` and `flamboyan_calcpurity_test`, test `REDIS_DB` 8):
bun ✅ prisma ✅ migrate ✅ conventions ✅ arch ✅ (51) typecheck ✅ shared ✅ (1978) test ✅ (8021) parity ✅ web ⏭️ (no contract change) security ✅ PASS.

QA report: n/a — test and docs only; no endpoint, screen, or form change

Lessons: PENDING
