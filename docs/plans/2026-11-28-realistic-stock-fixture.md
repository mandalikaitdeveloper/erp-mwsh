# Plan: realistic fg_stocks density in the benchmark fixture

Date: 2026-11-28 · Branch: `hotfix/realistic-stock-fixture` (flow §2.0.2 urgent change, from `main`) · Tier: Fast · Job: chore

Urgent: the user wants the realistic fixture on `main` with the benchmark harness, before the next `staging` release (user, 2026-11-28).
Modules: `-` (dev tooling: `apps/api/scripts/benchmark/`)

## Brief

- Goal: the benchmark fixture puts a `fg_stocks` row in every location and condition for every item (340 rows per item-month), so the report listed the FG stock list as a bottleneck that real data does not have (#517, closed 2026-11-28).
- Expected result: the fixture matches the measured real density, and the FG stock cases stop being false candidates.
- Non-goals: no change to the measured flows, the thresholds, or any production code. Earlier reports stay as history.

## Design

Measured on the development database (read-only, 2026-11-28): 2.3–4.0 `fg_stocks` rows per FG per month (max 4) over the last 4 months; 9 active warehouses and 32 active outlets.

1. `resolve()` defaults (`apps/api/scripts/benchmark/fixtures.ts:172-173`): 170 locations / 20 warehouses become 41 / 9.
2. `fg_stocks` batch SQL (`fixtures.ts:120-131`): the row number decodes into item (fastest) × slot × condition × month, with 2 location slots per item. Slot `k` of item `i` uses location `(i + k × ⌊L / 2⌋) mod L`, so the two slots differ when `L ≥ 2`. Each item-month holds 4 rows (2 locations × 2 conditions); the unique key holds; a partial month still covers every item first. With `L = 1` the fixture uses one slot.
3. The hot item (`bench-fg-0000`) keeps slot 0 at `bench-loc-000`, so the hot-item balance check reads the same row as before.
4. ADR 0020 gets an amendment section for the density; the playbook names it. ADR 0014 §4 stays as history.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | script | `apps/api/scripts/benchmark/fixtures.ts`, `apps/api/src/test/scripts/benchmark-fixtures.test.ts` | `backend-testing`, `backend-database` | `bun run --cwd apps/api test src/test/scripts/` fails first: default parents 41 locations (9 warehouses, 32 outlets); every item of a full month has exactly 4 `fg_stocks` rows at 2 distinct locations, GOOD and REJECT each; the unique key holds; the hot item has its GOOD row at `bench-loc-000`. Then every benchmark test passes and `bun run --cwd apps/api typecheck` | – |
| T2 | be | BE | benchmark | – (numbers in `## Record`; output in `/tmp/realistic-stock-fixture/`) | `backend-database` | `bench:large -- --size 1000000 --reset --cases fg-stock-read --out /tmp/realistic-stock-fixture` (with EXPLAIN, so the candidate list is computed) on the VPS-profile instance: integrity checks `ok`; FG stock cases are not bottleneck candidates; p50 and p95 recorded against run r7 | T1 |
| T3 | docs | ARC | docs | `docs/architecture/0020-large-data-benchmark-phase-2.md` (amendment), `docs/testing/large-data-benchmark.md` | `module-documentation` | ADR amendment names the density, the source, and #517; playbook states the defaults; `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS; `backend-verify`; flow §2.0.2 item 4 checks print 0; hand-off: PR into `main`, then the back-merge PR into `staging` the same day | T2 |

## Execution Context

- Plan approved: user, 2026-11-28 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:claude-opus-5-5 (this session; user, 2026-11-28)
- Code reviewer: none (chore, flow §2.0; no change under root `scripts/`, `.claude/`, `.gemini/`, or `.github/workflows/`)
- Review cap: –
- Finish: push + PR into `main` (user: target "main (urgent)", 2026-11-28), then the back-merge PR into `staging` (flow §2.0.2 item 7); the user merges both
- Team mode: solo (`bun run team:whoami` reads `origin/main`: solo)
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| move to main | – | claude:claude-opus-5-5 | `origin/staging` → `origin/main` `756096f66` | `git rebase --onto origin/main <staging base>`; `git branch -m hotfix/realistic-stock-fixture` (flow §2.0.2 item 5) | 0 | The user chose `main (urgent)` at the Plan stop. Only the plan commit moved; harness identical on `main` and `staging`; item 4: same commits 0, same patches 0 |
| T1 | T1 | claude:claude-opus-5-5 | `9726a87b1` → T1 commit | `bun run --cwd apps/api test src/test/scripts/`; `bun run --cwd apps/api typecheck` | 0 | RED: 2 fail (41-location parents; 4 rows per item-month). GREEN: 165 pass; typecheck 0 errors |
| T2 | T2 | claude:claude-opus-5-5 | `ce541f8a7` | `bench:large -- --size 1000000 --reset --cases fg-stock-read --out /tmp/realistic-stock-fixture` (BENCH_PGDATA set; VPS-profile instance; Redis 6380 index 7) | 0 | `fg_stocks` 1,000,000 rows; integrity 0 `not ok`; every threshold row `pass`. List page-1 p50 c=1/10/25: 0.9/3.4/8.8 ms (r7 dense: 7.2/72.4/185.8). The `fg_stocks` query reads 80 rows (was 6,800). Expectation not met as written: the four FG stock cases stay BR8 candidates through the ratio trigger, from the `finish_goods` count over the 2,000 fixture items (0.1 ms, fixed size); recorded in ADR 0020 Amendment 1, the BR8 rule unchanged (out of scope) |
| T3 | T3 | claude:claude-opus-5-5 | `dc16c65e1` | `backend-verify.ts --skip web`; arch without env (L065); web typecheck (L257); flow §2.0.2 item 4; `check-protected-branch`, `check-commit-msg`, `check:plan-gate`, `lessons.ts check` | 0 | bun, prisma, migrate, conventions, arch, typecheck, shared, test 8,313 pass, parity, security PASS (5 files, 0 security scopes); arch without env 74 pass; web typecheck ok; same commits 0, same patches 0; branch ok; 4 subjects ok; plan-gate ok; lessons ok |
| self-review BE | T3 | claude:claude-opus-5-5 | `dc16c65e1` | plan mini checklist | 0 | T1–T3 done; one Verification clause not met as written (FG stock cases stay ratio candidates through the fixed `finish_goods` count), recorded in T2 and ADR 0020 Amendment 1 |

## Record

```
Backend verification (final code dc16c65e1):
- bun ✅  prisma ✅  migrate ✅  conventions ✅  arch ✅  typecheck ✅
- shared ✅  test ✅ (8,313 pass, 0 fail)  parity ✅
- web ⏭️ in the gate (no contract change); turbo run typecheck --filter=@erp/web ✅
- security ✅ security-quality: PASS (5 changed files, 0 security scope(s)) — no production source
- arch without env files ✅ 74 pass
- flow §2.0.2 item 4: same commits 0, same patches 0
```

QA report: n/a — dev tooling, no endpoint, screen, or form change

Lessons: none — the dense fixture came from an assumption in ADR 0014 §4 that no lesson rule covers yet; ADR 0020 Amendment 1 records the source rule (measure real density before a fixture shape)
