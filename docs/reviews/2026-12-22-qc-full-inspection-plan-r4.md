# PLAN review of QC full inspection, round 4, with the design delta

- Reviewed commit: `fe61e169b` (delta `db9e82ddb..fe61e169b`)
- Reviewer: codex (Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

Verdict: APPROVED
Summary: [Certain] DESIGN delta APPROVED. PLAN APPROVED. All six prior findings are closed, with no new findings in db9e82ddb..fe61e169b.

Findings:
None.

Coverage: Reviewed the plan and design delta at fe61e169b against docs/reviews/2026-12-22-qc-full-inspection-plan-r3.md:85-94, the feature-plan checks, and the relevant team and contract rules on origin/staging. Plan means docs/plans/2026-12-22-qc-full-inspection.md. Module paths below are under docs/modules/qc/full-inspection/.
- F7 closed. Plan:134-136 now distinguishes posting-only fixtures from the rollback and non-destructive controls in apps/api/src/test/qc/incoming/incoming.special-test-issue.test.ts:212-230,265-279. A reasoned Release preserves the unknown photo through the issue and stock writes and preserves the zero-Goods-Issue control.
- F20 closed. Plan:63,70,114-115,160-163 and data.md:53-59 retain the existing audit enum. INCOMING_UPDATED with a payload kind follows apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts:173-181. The result writer preserves that payload at apps/api/src/modules/application/qc/internal/qc.shared.ts:280-281. The historical and live label assertions at origin/staging:apps/api/src/test/migration/qc-audit-event-type-main-values.migration.test.ts:68-81 remain compatible. T6 requires green checks.
- F21 closed. Plan:62-66,185-186,225-227 uses T6 for both contract and fork. ARC commits the reset separately at T7. T9 records both SHAs. BE merges T7 before T10 order tests. FE needs no reset. This matches origin/staging:docs/team.md:368,431-432. Existing resets delete the parent decisions and counts after truncating child tables (apps/api/src/test/setup.ts:39-60), so an empty order table does not block the T6 baseline.
- F22 closed. Plan:44-45,54,71-72,78-80 removes T29 and T30. T23 follows the two reviewed merges. The rationale at data.md:84,94-100 is correct for required presence. The existing CHECK in apps/api/prisma/migrations/20261216094251_qc_lot_quality/migration.sql:132-135 rejects blank text but permits NULL for RECHECK and RELEASED. The staging equivalent is 20261221090300_qc_lot_quality/migration.sql:132-135. packages/shared/src/qc/incoming/decision-calculation.ts:168-173 returns false for RECHECK, so incoming.decision.service.ts:300 currently discards even a supplied reason. An immediate presence CHECK would break these writes. The other writer, incoming.final-decision.service.ts:122-124, writes DECIDED.
- F22 service proof is sufficient for the proposed application scope. Plan:67,73,107-108,116-120,144-147,202-205,216,219 covers persistence, AC18 below and at Re, AC19 missing reason, AC31 both reasons and their labels, AB1 direct refusal without writes, and replay of an older request. I6 still rejects blank recheck_reason when supplied (Plan:199). A direct SQL insert can still omit deviation_reason for RECHECK. The D13 exception remains a user decision for the start bundle.
- F23 closed. README.md:22, data.md:58, and Plan:63,114-115 consistently specify one migration without a Prisma enum change.
- F24 closed. README.md:205-210 and Plan:166-168,219,247 limit the BA change to the action. The other workspace owns freezing and template changes.
- Cross-file consistency checked against README.md:98-100,126-129,139,150,224-229, api.md:26-27,58-64,97-98, flow.md:38-39, data.md:53-59,84,94-100 and ui.md:58-59,121-124,133,169. LOT_SORTED remains the only added value on an existing response enum. Move history reads the order and preserves the original BA.

### Coverage (owasp.md)
- Idempotency: not found. Checked move scope, payload preservation, duplicate sends and old-request replay in T14, N5 and N17.
- Race conditions: not found. Checked locked reason validation and the two move versus recheck outcomes.
- N+1: not found. Checked retained T11 detail and N6 batched read proofs.
- A01 Access control / API1 / API5 / API7: not found. T14 retains release permission, category scope and wrong-Incoming controls.
- A02 Misconfiguration / API8: not found. Checked migration baseline, fork SHA and T7 reset delivery.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No cryptographic change.
- A05 Injection: not found. The audit payload uses the existing structured Prisma writer.
- A06 Insecure design / API6: not found. Checked direct RECHECK refusal and post-HOLD reason requirements.
- A07 Authentication / API2: not found. T14 retains the unauthenticated request test.
- A08 Data integrity: not found within the proposed scope. Checked I6, legacy rows, service-only presence enforcement and stock rollback. The D13 limitation is recorded above.
- A09 Logging and alerting: not found. T14 checks one typed payload event and one activity log.
- A10 Exceptional conditions: not found. N4 preserves the photo failure after stock writes and the rollback assertions.
- API3 Object properties: not found. Checked separate reason fields and the order as the source of move history.
- API4 Resource consumption: not found. Checked the retained query-count controls.
- API9 Inventory: not found. Checked the remaining breaking enum and reload notice against T23 and the release instructions.
- API10 Third-party APIs: n/a. No integration change.

Limitations: Read-only delta review. No files changed and no tests, builds or gates run. The staging comparison used local origin/staging at 50e233fcc. T5 checks the actual back-merge base. Approval covers the design and plan review only. The start bundle still needs the user decision on D13.
