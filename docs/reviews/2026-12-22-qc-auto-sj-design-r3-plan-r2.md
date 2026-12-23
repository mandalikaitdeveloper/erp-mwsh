# DESIGN review round 3 and PLAN review round 2: QC automatic SJ number

Reviewed commit: `79159f215` · Reviewer: Codex CLI, `gpt-6.3-astra`, effort high (Orca) · Date: 2026-12-22

Design verdict: APPROVED
Plan verdict: REVISE
Summary: [Certain] The design resolves D1–D6. The plan still gives incorrect expected results for migration and multipart tests, and two test suites run before their required changes. Correct these verification steps before execution.
Findings:
- id: P1
  severity: medium
  rule: AB32, S10
  path: docs/plans/2026-12-22-qc-auto-sj.md:39
  evidence: T7 now owns the multipart parser but says “the forged forms 422”. AB32 includes marking an Incoming that already stores an SJ number (README.md:589). A valid marked payload without SJ fields passes the parser. The stored number requires 400 QC_STATE_INVALID at sj_number_absent (api.md:203–206).
  fix: Split the route assertions. Expect 201 for a valid receipt, 422 for conflicting fields or a missing internal number, and 400 for the stored number. Check that refusals write nothing.
  disposition: accepted, fixed in the next commit
- id: P2
  severity: medium
  rule: L055, feature-plan rule 1
  path: docs/plans/2026-12-22-qc-auto-sj.md:37
  evidence: T24 changes both message assertions and runs incoming.supplier-batch.test.ts. The assertion at line 342 uses the message from internal/incoming-internal-batch.shared.ts:22. Only T7 owns that writer, and T7 depends on T24 through T25. The duplicate message at line 387 has its writer in T24.
  fix: Move internalBatchFixed and its file into T24 for the wording change. Alternatively, move the line 342 assertion to T7 and rerun the supplier-batch suite there. Name the failing message test before changing each writer.
  disposition: accepted, fixed in the next commit
- id: P5
  severity: medium
  rule: D13, I22, I23, L223
  path: docs/plans/2026-12-22-qc-auto-sj.md:38
  evidence: T25 says “each case is refused with the migration and accepted on the schema before it”. The earlier schema lacks sj_number_internal, so a marked insert cannot succeed there. A valid receipt must succeed after migration. Legacy equal texts must survive with a false mark (data.md:27,54–55). A full correction keeps its receipt and mark.
  fix: Seed legacy rows without the column in an isolated test schema. Apply the real migration and verify preservation. Accept the valid receipt sequence, first replacement and full correction. Reject marked waiting rows, missing dates, repeat replacements, date-only edits and edits after cancellation. Check the named guard for each refusal.
  disposition: accepted, fixed in the next commit
- id: P7
  severity: medium
  rule: L055, L120, feature-plan rule 1
  path: docs/plans/2026-12-22-qc-auto-sj.md:45-46
  evidence: T13 changes the receive label and runs all Incoming UI tests. T14 still owns incoming-detail-session.test.tsx. That test opens Terima Fisik and looks up /^Nomor tanpa batch/ at lines 47, 82 and 87. The new label “Nomor internal” (ui.md:219) breaks the positive lookup before T14.
  fix: Move incoming-detail-session.test.tsx to T13. Update both label queries with the receive component and keep the session reset assertions.
  disposition: accepted, fixed in the next commit
- id: P12
  severity: low
  rule: L319, feature-plan rule 10
  path: docs/plans/2026-12-22-qc-auto-sj.md:38
  evidence: The new test task T25 runs only test:migration. That script runs bun test --serial (apps/api/package.json:30). T24 checks types before this file exists and T7 checks them after the T25 commit.
  fix: Add bun run --cwd apps/api typecheck to T25 verification.
  disposition: accepted, fixed in the next commit
Coverage: Reviewed 95e4a3494..79159f215 and the prior review record. D1–D6 are closed against the receipt constraints, receive and correction writes, conflict handling, grants and equal-text cases. P3, P4, P6 and P8–P11 are closed. Checked optional lots callers, projections before storeResult, parity and separate app checks, hash conflicts, hook recovery, Tracking refresh, ownership, writer suites and statement counts. P1, P2, P5 and P7 remain partial as described above. BR68 stays unlimited. The destructive test stays on its separate branch.
Limitations: Static review at 79159f215 only. No files changed and no tests, gates or database queries ran. team:whoami could not reach origin/main, so ownership checks used the committed team table.
