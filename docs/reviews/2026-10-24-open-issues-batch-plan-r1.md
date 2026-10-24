# PLAN review r1 — open issues batch (branch bugfix/open-issues-batch)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `1ed751c2`.

Verdict: REVISE  
Summary: [Certain] Plan covers five issues and gives verification steps. #147 scope lacks complete writer inventory, and excludes raw INSERT timestamp defaults without confirming production timezone.

Findings:
- id: F1
  severity: medium
  rule: D04
  path: docs/plans/2026-10-24-open-issues-batch.md:36-40, 63
  evidence: Plan claims 45 bare `NOW()` calls across 15 files, but T6 refers to a “list in the change brief scope”; change brief names only examples. T7 checks bare `NOW()` only, so equivalent `now()` and `CURRENT_TIMESTAMP` writes may escape coverage.
  fix: List all affected paths and locations. Scan and define handling for case variants and equivalent timestamp expressions; make T6 verify every identified writer.

- id: F2
  severity: medium
  rule: D04
  path: docs/plans/2026-10-24-open-issues-batch.md:75-78
  evidence: N3 excludes raw `INSERT` statements relying on `DEFAULT CURRENT_TIMESTAMP`, while requiring production session timezone to stay UTC. Plan has no step verifying production timezone. Issue #147 proposes checking it; local dev/test timezone evidence does not establish production state.
  fix: Add a read-only production timezone verification with an owner, or include affected default-based writes in the fix scope.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, full plan, all five source issue files, requested shared schemas and helpers, user service, RBAC locks and lock-wait test, RM issuance-order test, forecast settings test and service, conventions checker, backend rules, testing policy, stock-ledger writer, and receipt service sample. No tests or gates run.

Limitations: Did not enumerate all 15 timestamp writer files or inspect production database timezone; plan lacks that inventory and production evidence.

## Dispositions

- F1: accepted. Case-insensitive scan found 16 more lowercase `now()` lines in 3 more files (total 61 lines, 18 files). N5 lists every file and count; T6 Verification reruns the scan; R010 (T7) covers `now()` in any case, `CURRENT_TIMESTAMP`, and `LOCALTIMESTAMP`. Fixed in `824774ca`.
- F2: accepted with a scope decision. A scan of every raw `INSERT INTO` column list against the `@default(now())` columns found no insert that relies on a timestamp default. After T6 the application writes do not depend on the production session zone, so the production `SHOW timezone;` check is optional (owner: the user), recorded in N3. Fixed in `824774ca`.
