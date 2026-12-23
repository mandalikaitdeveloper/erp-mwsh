# Review — qc no destructive test, DESIGN r3

- Reviewed SHA: 6f1763a55 (delta from 7e21b0078)
- Reviewer: AGY 1.6.2, model gemini-4-neon-high, `cli` read-only (`--mode plan --sandbox`), detached worktree `loach-review`
- Author: claude-opus-5-6 (this session)
- Verdict: APPROVED, no findings

## Reply (verbatim)

Verdict: APPROVED
Summary: Round 2 finding F1 is fixed in [data.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/docs/modules/qc/special-test/data.md#L150-L156): the migration sequence now locks the four tables in `ACCESS EXCLUSIVE` mode, runs the zero-count guard first, and executes all drops and the `qc_lots_quality_status_check` restoration without `CASCADE` only after the guard passes `[Certain]`. Verified against [migration.sql](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/apps/api/prisma/migrations/20261221152205_qc_special_test/migration.sql), [schema.prisma](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/apps/api/prisma/schema.prisma), and the "Sortir 100%" [migration.sql](file:///private/tmp/claude-501/s/443015880968/scratchpad/review/full-inspection/migration.sql), the delta introduces no dependency error, contradiction, or defect `[Certain]`.

Findings:
none

Coverage:
- Policy & context: [AGENTS.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/AGENTS.md), [CLAUDE.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/CLAUDE.md), [product-context.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/docs/product-context.md), [owasp.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/.agents/skills/backend-dev-flow/references/rules/owasp.md).
- Round 2 record & Round 3 delta: [design-r2-record.md](file:///private/tmp/claude-501/s/443015880968/scratchpad/review/design-r2-record.md), [delta-r3.diff](file:///private/tmp/claude-501/s/443015880968/scratchpad/review/delta-r3.diff).
- Module docs checked around the delta: [data.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/docs/modules/qc/special-test/data.md#L130-L159), [README.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/docs/modules/qc/special-test/README.md#L200-L518) (`BR29`, `AC54`, `AB15`, `SOP decisions`), [flow.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/docs/modules/qc/special-test/flow.md#L100-L105).
- Round 2 F1 verification against source SQL and schema:
  - Verified the lock → guard → DDL order in [data.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/docs/modules/qc/special-test/data.md#L150-L156) satisfies `BR29` and `AB15` (guard reads `destructive`, `special_test_id`, and `special_sample_qty` before any column drop or `qc_lots_quality_status_check` alteration).
  - Verified every removed object and no-`CASCADE` drop dependency against [migration.sql](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/apps/api/prisma/migrations/20261221152205_qc_special_test/migration.sql) and [schema.prisma](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/apps/api/prisma/schema.prisma) (`QCLot`, `QCIssue`, `QCDecisionSpecialTest`): all 9 triggers and 8 functions drop first, `qc_lots_quality_status_check` restores while `special_sample_qty = 0` holds for every row, then `qc_issues_special_test_id_key`, `qc_issues_special_test_fkey`, the 3 remaining CHECKs (`qc_decision_special_tests_destructive_check`, `qc_issues_special_test_check`, `qc_lots_special_sample_qty_check`), and the 3 columns drop cleanly while keeping `(id, decision_id)` for `qc_decision_defects_special_test_fkey`.
  - Verified against [full-inspection/migration.sql](file:///private/tmp/claude-501/s/443015880968/scratchpad/review/full-inspection/migration.sql) and [full-inspection/data.md](file:///private/tmp/claude-501/s/443015880968/scratchpad/review/full-inspection/data.md) that none of the "Sortir 100%" constraints or triggers depend on the three dropped columns.

### Coverage (owasp.md)
- Idempotency: n/a (Round 3 delta touches only the DDL migration order in `data.md`).
- Race conditions: not found in R3 delta (checked [data.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/docs/modules/qc/special-test/data.md#L150-L156): single transaction acquires `ACCESS EXCLUSIVE` locks on `qc_lots`, `qc_decision_special_tests`, `qc_issues`, and `qc_issue_items` in service lock order before running the guard and DDL).
- N+1: n/a (Round 3 delta touches only DDL migration rules).
- A01 Access control / API1 / API5 / API7: n/a (Round 3 delta changes no route, permission, or outbound call; tenant isolation n/a per S09).
- A02 Misconfiguration / API8: n/a (Round 3 delta changes no config, CORS, headers, or body limits).
- A03 Supply chain: n/a (Round 3 delta adds no dependency).
- A04 Cryptography: n/a (Round 3 delta touches no secrets, hashing, or tokens).
- A05 Injection: n/a (Round 3 delta defines static DDL/guard migration rules with no user input).
- A06 Insecure design / API6: not found in R3 delta (checked `BR29` and `AB15` against [data.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/docs/modules/qc/special-test/data.md#L150-L156)).
- A07 Authentication / API2: n/a (Round 3 delta touches no authentication or session handling).
- A08 Data integrity: not found in R3 delta (checked [data.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/docs/modules/qc/special-test/data.md#L150-L156): guard runs before any DDL and fails on any count > 0, including reversed Goods Issues, preventing silent data loss or partial alteration without `CASCADE`).
- A09 Logging and alerting: n/a (Round 3 delta touches no logging or activity-log rules).
- A10 Exceptional conditions: not found in R3 delta (checked [data.md](file:///Users/mandalikait/orca/workspaces/erp-flamboyan/loach-review/docs/modules/qc/special-test/data.md#L152-L153): non-zero guard counts raise an error naming all three counts and abort the transaction with no change).
- API3 Object properties: n/a (Round 3 delta touches no request or response schema).
- API4 Resource consumption: n/a (Round 3 delta touches no pagination, rate limit, or payload cap).
- API9 Inventory: n/a (Round 3 delta touches no endpoint inventory).
- API10 Third-party APIs: n/a (Round 3 delta touches no third-party integration).

Limitations:
- Round 3 read-only delta review without shell execution or repository-wide text search: only [delta-r3.diff](file:///private/tmp/claude-501/s/443015880968/scratchpad/review/delta-r3.diff), [design-r2-record.md](file:///private/tmp/claude-501/s/443015880968/scratchpad/review/design-r2-record.md), the affected module doc sections, the existing special-test and full-inspection migrations, and the cited `schema.prisma` models were inspected; the unchanged sections from Rounds 1–2 were not re-audited.
