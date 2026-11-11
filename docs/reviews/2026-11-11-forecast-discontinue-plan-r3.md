# PLAN review r3 — forecast discontinue

- Reviewed commit: `d89d8876`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`
- Previous rounds: r1, r2 (F1-F5 confirmed closed)

## Reply

Verdict: REVISE  
Summary: [Certain] F1–F5 are closed in the current plan. The plan still needs a defined API route contract and explicit verification for report limits and material-view batching.

Findings:
- id: F6
  severity: medium
  rule: H06
  path: docs/plans/2026-11-11-forecast-discontinue.md:107-115
  evidence: T1 locks shared schemas, while T5 and T8 name route files and mounts without specifying the HTTP method and full path for each endpoint. T9 depends only on T1 and requires exact `apiFetch` calls. The new FG list has no legacy route to supply its path.
  fix: Add an endpoint table to the plan with each method, path, query/body, response, and permission. Use it as the source for T9 service calls and tests.

- id: F7
  severity: medium
  rule: S18
  path: docs/plans/2026-11-11-forecast-discontinue.md:114
  evidence: T8 verifies columns, escaping, and ALL/SELECTED exports, but omits the required 50,000-row cap checked before reading rows, stale-selection 409, 413 body limit, and export activity log. The `export-csv` skill requires these checks.
  fix: Add those cases to T8’s verification, including a cap test that proves counting happens before row reads.

- id: F8
  severity: medium
  rule: D09
  path: docs/plans/2026-11-11-forecast-discontinue.md:112,140-142
  evidence: T6 tests material aggregation and paging, but does not specify query-count or batch-shape checks. N5’s batching evidence is attached to T4, whose test list covers the anchor/loss service; it does not clearly verify the separate material service. The testing policy requires a one-row and many-row N+1 check for list queries.
  fix: Add material-view batching verification to T6. Assert query count or batched query shape for one and multiple FG/RM rows.

Coverage: AGENTS.md, CLAUDE.md, product context, Forecast README, the full plan, both prior review records and F1–F5 dispositions; backend and frontend rule catalogs and review/auth/security checklists; testing policy, DESIGN.md DS rules, export-csv skill; all eight legacy files; design-cited General and Prodev source paths; repository search results for `prodev_projection_id IS NULL` and `prodev_projection_id: null`, including tests, scripts, seeds, and web paths; plan tasks, ownership, dependencies, and execution context.

Limitations: The new feature implementation does not exist at this plan stage. I did not run tests or gates, as instructed.
## Dispositions

- F6 (medium): **accepted.** The plan named route files but no method or path. A new section "API contract" lists every route with method, path, input, response, permission, and task. T9 tests its `apiFetch` calls against that table.
- F7 (medium): **accepted.** `export-csv` requires `count()` before rows, the 50,000 cap, 409 stale selection, 413, and the export activity log (`.agents/skills/export-csv/SKILL.md:59-60,73-74,114,119`; S18). T8 verifies each.
- F8 (medium): **accepted.** T6 now verifies the material view with an equal query count for 1 FG/1 RM and 5 FG/12 RM, one batched statement per read (D09, T09).
