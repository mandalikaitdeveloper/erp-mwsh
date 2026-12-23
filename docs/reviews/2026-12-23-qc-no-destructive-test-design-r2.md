# Review — qc no destructive test, DESIGN r2

- Reviewed SHA: 7e21b0078 (delta from 6ff7b8b31)
- Reviewer: AGY 1.6.2, model gemini-4-neon-high, `cli` read-only (`--mode plan --sandbox`), detached worktree `loach-review`
- Author: claude-opus-5-6 (this session)
- Verdict: REVISE (0 high, 1 medium). F1–F9 of r1 are fixed

## Dispositions (claude-opus-5-6)

- F1: accepted. data.md now gives the order: lock, guard, then the removal steps.

## Reply (verbatim)

Verdict: REVISE
Summary: Round 1 findings F1–F7 and F9 are fixed and verified against the source files, and F8's lock order, `ACCESS EXCLUSIVE` mode, and drop order are added `[Certain]`. One medium defect was introduced by the Round 2 delta in `docs/modules/qc/special-test/data.md:152-154`: the new drop-order bullet was inserted before `"The guard then counts..."`, so the migration sequence now drops the three columns and restores `qc_lots_quality_status_check` before the guard counts those columns `[Certain]`.

Findings:
- id: F1
  severity: medium
  rule: module-documentation, BR29, AB15
  path: docs/modules/qc/special-test/data.md:150-154
  evidence: |
    Lines 150–154 read in order:
    1. "It runs in one transaction. Its first statement locks `qc_lots`, `qc_decision_special_tests`, `qc_issues`, and `qc_issue_items`, in this order, in `ACCESS EXCLUSIVE` mode. ... No write comes between the guard and the removal."
    2. "It drops the triggers and functions, then restores `qc_lots_quality_status_check`, then drops the three columns. It uses no `CASCADE`."
    3. "The guard then counts destructive tests, Goods Issues with `special_test_id`, and lots with `special_sample_qty <> 0`. Any count above 0 raises an error that names the three counts. Nothing changes."

    Because bullet 2 was inserted between the lock bullet and `"The guard then counts..."`, the spec prescribes dropping `destructive`, `special_test_id`, and `special_sample_qty` and restoring `qc_lots_quality_status_check` before the guard executes. Running in that order fails with a CHECK violation (`23514`) on a rejected lot with `special_sample_qty > 0` before the guard raises its count error, fails with `42703 undefined_column` when the guard queries the dropped columns, and contradicts `AB15` ("It fails before the first change").
  fix: Move bullet 2 (`data.md:152`) below the guard bullet (`data.md:153-154`) and state explicitly that it runs after the guard passes (lock → guard → drop triggers/functions, restore `qc_lots_quality_status_check`, drop the index, foreign key, CHECKs, and three columns without `CASCADE`).

Coverage:
- Policy & context: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`.
- Round 1 record & diffs: `/private/tmp/claude-501/s/443015880968/scratchpad/review/design-r1-record.md`, `/private/tmp/claude-501/s/443015880968/scratchpad/review/delta-r2.diff`, `/private/tmp/claude-501/s/443015880968/scratchpad/review/design-7e21b0078.diff`.
- Module docs (delta sections and surrounding context): `docs/modules/qc/special-test/{README,api,data,flow,ui}.md`.
- Round 1 disposition checks (F1–F9):
  - F1: verified fixed in `README.md:146-153` and `api.md:185-186` against `goods-issue.shared.ts:89-128`, `incoming-decision-posting.shared.ts:43-65,147-166`, `incoming.decision.service.ts:262-364`, `incoming-decision-rules.shared.ts:45-80,119`, `incoming-decision-view.shared.ts`, `incoming-decision-correction.shared.ts:19-22`, `issue.service.ts:87,212-235,552-579`, and `reject-followup.shared.ts:66-87`.
  - F2: verified fixed (`AC58` in `README.md:48,229,340,344,417,426,510` and `ui.md:238`).
  - F3: verified fixed (`README.md:382-390` `SOP decisions` table for `H06`, `D11`, `D12–D14`, `S10`, `S11`).
  - F4: verified fixed (`ui.md:248`, `api.md:177`) against `full-inspection/{api,ui,data,README}.md`, `full-inspection/incoming.full-inspection.service.ts`, `full-inspection/full-inspection-move-card.tsx`, and `full-inspection/migration.sql`.
  - F5: verified fixed (`ui.md:245`) against `quality-report-print.ts:43-72`.
  - F6: verified fixed (`README.md:219,229,231-232`).
  - F7: verified fixed (`README.md:138,146-157,167`) against `decision-calculation.ts:116-124`, `use.incoming-decide.ts:24`, `use.issue.ts:85`, `issue-detail.tsx:49,93`, `ba-hold-print.ts:52-81`, `quality-report-print.ts:43-72`, `decision-hold-panel.tsx:30-43`, `incoming-decision-history.tsx:144-159`, `incoming-lot-quantities.tsx:93-94`, and `full-inspection/incoming-decision-forms.ts`.
  - F8: lock order, `ACCESS EXCLUSIVE` mode, and no-`CASCADE` drop order verified against `20261221152205_qc_special_test/migration.sql`; ordering inversion introduced in `data.md:152-154` (reported as F1).
  - F9: verified fixed (`ui.md:218-224` permission matrix, `README.md:331` `AC49`, `README.md:339` `AC57`).

### Coverage (owasp.md)
- Idempotency: not found in R2 delta (checked `README.md:390` S11, `api.md:174,177,188-189`, and `full-inspection/incoming.full-inspection.service.ts:47`: removing `reason` from the move request keeps the hash identical for requests without `reason`, and strict parse refuses `destructive` before replay lookup).
- Race conditions: found: F1 (`data.md:150-154` locks tables in `ACCESS EXCLUSIVE` order `qc_lots` first, but places the drop/restore step before the data guard).
- N+1: n/a (DESIGN R2 delta adds no query or API call; only removes fields/branches).
- A01 Access control / API1 / API5 / API7: not found in R2 delta (checked `ui.md:218-224` permission matrix for `qc:issue:reverse` and `qc:incoming:release` against `full-inspection/ui.md:145`; no new route or outbound URL; tenant isolation n/a per S09).
- A02 Misconfiguration / API8: n/a (DESIGN R2 delta changes no CORS, headers, body limits, or config).
- A03 Supply chain: n/a (DESIGN R2 delta adds no dependency).
- A04 Cryptography: n/a (DESIGN R2 delta touches no secrets, hashing, or tokens).
- A05 Injection: not found in R2 delta (checked `api.md:185-186` and `goods-issue.shared.ts:107-127`: `applyLotChanges` remains parameterized tagged-template `$executeRaw`).
- A06 Insecure design / API6: not found in R2 delta (checked `README.md:340,382-390`, `api.md:174,177`, `ui.md:238,248`; strict request refusal of `destructive` and removal of unused `reason` on `full-inspections`).
- A07 Authentication / API2: n/a (DESIGN R2 delta touches no authentication or session handling).
- A08 Data integrity: found: F1 (`data.md:152-154` puts column drops and CHECK restoration before the AB15 data-preservation guard).
- A09 Logging and alerting: n/a (DESIGN R2 delta changes no logging or activity-log policy).
- A10 Exceptional conditions: not found in R2 delta (checked `api.md:174,189`: parse error 422 `VALIDATION_ERROR`, removed error codes recorded in `api.md:181,193` and `ui.md:251`).
- API3 Object properties: not found in R2 delta (checked `api.md:174,177` and `README.md:389` S10: strict schemas refuse removed `destructive` and `reason` request properties; response DTOs drop removed fields).
- API4 Resource consumption: n/a (DESIGN R2 delta changes no pagination, rate limit, or payload size cap).
- API9 Inventory: not found in R2 delta (checked `api.md:170-193`: no endpoint added or removed; breaking H06 removal documented in `README.md:386` and `api.md:193`).
- API10 Third-party APIs: n/a (DESIGN R2 delta touches no third-party integration).

Limitations:
- Round 2 read-only delta review without shell execution or repository-wide text search (`rg`/CodeGraph CLI): only the R2 delta (`delta-r2.diff`), the surrounding module doc sections, the R1 record, and the cited source files were inspected.
- Only the copied `feature/qc-full-inspection` files in `/private/tmp/claude-501/s/443015880968/scratchpad/review/full-inspection/` were readable (for example, `incoming-decision.schema.ts` and `incoming-errors.ts` on `feature/qc-full-inspection` were not present in that directory).
