# PLAN review r1 — large-data benchmark (combined DESIGN+PLAN, Standard)

Reviewed commit: `a5d8e03ad` · Reviewer: Codex (Orca worker) `gpt-6-luna`, effort `high` ·
Dispatch: `ctx_c2003fb861b0` (rerun of `ctx_b16d3c50d1b8`, which returned `BLOCKED` on a wrong
worktree HEAD; L296) · Author: Claude Code `claude-opus-5-5`

## Reply (verbatim)

```text
REVISE: benchmark safety and coverage gaps
Verdict: REVISE
Summary: [Certain] I reviewed the ADR and plan at the requested commit and checked the required repository guidance and code references. I found five concrete gaps in target safety, flow coverage, idempotency, rollback cleanup, and review ordering. No files were changed, and no tests or gates were run.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/architecture/0014-large-data-benchmark.md:102
  evidence: The runner calls `pg_ctl restart` whenever `BENCH_PGDATA` is set (also plan N2 at `docs/plans/2026-11-25-large-data-benchmark.md:72-74`), but the guard only validates the database URL name, development target, Redis index, and URL host (`ADR 0014:50-54`). Scenario: a valid `flamboyan_bench_test` URL passes while `BENCH_PGDATA` points to the development cluster data directory; the harness then restarts that unrelated PostgreSQL instance.
  fix: Bind the restart target to the parsed database host and port and verify the data directory is the dedicated benchmark instance; add a refusal test for a mismatched PGDATA/URL pair.
- id: F2
  severity: medium
  rule: -
  path: docs/plans/2026-11-25-large-data-benchmark.md:56,78
  evidence: The runner must benchmark the deepest page of FG stock list and summary (ADR 0014:98), but fixtures create only 2,000 finished goods. The FG stock service paginates `finishGood.findMany` (`apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:271-285`) and skips all stock reads when that page has no IDs (`:288-302`). At `take=20`, page 500 skips 9,980 finished goods, returns none, and bypasses the `fg_stocks` read; the T8 verification only checks page 500/501 generically.
  fix: Define explicit page/take and filters for each FG flow, then ensure the selected deep page contains rows and exercises `fg_stocks`; assert that in the runner test and report.
- id: F3
  severity: medium
  rule: S11
  path: docs/plans/2026-11-25-large-data-benchmark.md:56,72-74
  evidence: The concurrent stock flows do not specify idempotency-key generation. S11 requires a stored key per stock posting. If concurrent requests reuse one payload key, the idempotency replay check (`apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:447-452`) turns nominal postings into replays, so concurrency and balance results do not represent independent writes.
  fix: Specify a unique UUID key for every independent posting and reuse a key only in the dedicated replay flow; verify distinct movement rows as well as final balance.
- id: F4
  severity: medium
  rule: -
  path: docs/architecture/0014-large-data-benchmark.md:113-116
  evidence: The write EXPLAIN is described as `BEGIN … ROLLBACK`, and T9 checks unchanged movement count (`docs/plans/2026-11-25-large-data-benchmark.md:57`), but neither specifies rollback in `finally` or connection release on failure. If `EXPLAIN ANALYZE` throws after `BEGIN`, the connection can remain in an aborted transaction holding locks and disrupt later flows.
  fix: Require rollback in a `finally` block and connection release/close on every path; test cleanup after a forced EXPLAIN error.
- id: F5
  severity: medium
  rule: -
  path: docs/plans/2026-11-25-large-data-benchmark.md:60-64
  evidence: T12 requires execution after the whole-branch CODE review, then T13 changes the ADR status and documentation. The feature-plan SOP requires records before the CODE branch review (`.agents/skills/feature-plan/SKILL.md`, Docs last), so this ordering leaves the final documentation changes outside that review unless a second review is explicitly scheduled.
  fix: Define the pre-run review as a scoped harness review and schedule the whole-branch CODE review after T13, or add an explicit final review of the records changes.

Coverage: Read AGENTS.md, CLAUDE.md, docs/product-context.md, ADR 0014 and the full plan; applied backend rules, testing policy, discovery guidance, and feature-plan checklist. Verified the listed pagination, list-window, activity-log, Prisma model, stock-ledger, FG stock route/service, activity logger, test-environment, EXPLAIN parser, parallel-test, k6 safety, app/router, and ADR 0012/0013 references. Checked BR/AC mappings, ownership, dependencies, task skills and verifications, idempotency, concurrency, and N+1 scope.
Limitations: The worktree had no `.codegraph` index, so I used direct read-only source inspection. The harness is not implemented yet, so runtime cleanup and report redaction could only be assessed from the design and plan; tests and gates were not run as instructed.
```

## Dispositions

- F1 — accepted. `BENCH_PGDATA` was not bound to the benchmark URL. Fix: ADR 0014 §5 Cold and warm (port from `postmaster.pid` = URL port, differs from the development port, `postgresql.conf` includes the profile); new AB4; T6 Verification.
- F2 — accepted. Verified `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:271-302`: the service pages finish goods first and skips the stock read on an empty page. Fix: ADR §5 flow 3 uses page 100 at `take=20` and the latest month; AC6b; T8 Verification.
- F3 — accepted (S11). Fix: ADR §5 flow 2 and 4 (one new UUID per posting, only the replay flow reuses a key); AC7b; T8 Verification.
- F4 — accepted. Fix: ADR §6 (`ROLLBACK` and client release in `finally`); AC12b; T9 Verification.
- F5 — accepted. Fix: T12 runs after the track merge and before T13; the whole-branch CODE review covers harness, report, and records (N3).

Candidate lessons: L296 (review worktree HEAD race), written in the fix commit.
