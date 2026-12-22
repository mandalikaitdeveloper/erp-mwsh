# DESIGN review of QC full inspection, round 3

- Reviewed commit: `db94f6e9d` (delta `406eab924..db94f6e9d`)
- Reviewer: codex (Codex CLI 0.179.0, Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high (user, 2026-12-22: Codex)
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

Verdict: REVISE
Summary: [Certain] DESIGN round 3 at db94f6e9d resolves the direct zero-count refusal and privileged replacement cases. Two medium issues remain in the new ordering guarantee and the correction-state table. The other findings concern wording and source evidence.

Findings:
- id: F5
  severity: medium
  rule: D13, D14, I5
  path: docs/modules/qc/full-inspection/data.md:83,87-90
  evidence: The new premise equates serialization under the lot lock with increasing (created_at, id). Both tables use millisecond timestamps and UUIDs (20261019090000_qc_incoming/migration.sql:132,151 and apps/api/prisma/schema.prisma:3510,3525,3591,3604). Consider an ordered HOLD and then a result with the same timestamp and a lower UUID. The result passes I5 before insertion. The HOLD still sorts last afterward, so I5 permits another result. Locking serialized both inserts. The service reads precisely that order (incoming-decision-rules.shared.ts:56-60 and incoming-count-posting.shared.ts:121,301). I7 prevents later edits but cannot establish the initial order.
  fix: Require each result to sort strictly after the current predecessor, or enforce equivalent unambiguous result ownership. State how a tie or earlier key is handled. Keep the service and database definition of newest consistent.
  disposition: accepted. The service makes `created_at` strictly later, and I5 refuses a tie or an earlier key.

- id: F20
  severity: medium
  rule: A1, A6, BR17, D13
  path: docs/modules/qc/full-inspection/flow.md:24-33 and README.md:139-140,199-201 and api.md:39,47
  evidence: The new correction table restores Held or Waiting from the surviving HOLD regardless of balance. Choose Sortir before counting, then have Kepala QC release without a result and with a reason. Only rejection requires a count here (incoming-decision-rules.shared.ts:94-102). The HOLD is now closed. AC32 permits an ordinary count of zero. Correcting that Release restores the earlier HOLD with zero units because the Release moved none (incoming-decision-correction.shared.ts:32-41,60 and incoming-decision-posting.shared.ts:50-68). This violates 20261221152205_qc_special_test/migration.sql:147-151. The UI also derives DONE at zero (final-decision-calculation.ts:23-29).
  fix: Specify that a correction cannot expose a quality HOLD with zero balance. Refuse that correction without changing history and direct the operator to reverse or correct the zero count first. Preserve ordinary zero counts without an open HOLD.
  disposition: accepted. A6 and flow.md refuse that correction. AC34.

- id: F21
  severity: low
  rule: D13, I3
  path: docs/modules/qc/full-inspection/data.md:81
  evidence: I3 now covers both inserts and the missing-line case, but says one deferred trigger covers two tables. A trigger attaches to one table. The repository uses separate registrations for related tables (20261221152205_qc_special_test/migration.sql:487-491,512-517,567-571).
  fix: Describe a shared deferred check triggered on inserts into each table. This preserves the intended invariant.
  disposition: accepted. One shared check with a trigger on each table.

- id: F16
  severity: low
  rule: discovery §5, S05
  path: docs/modules/qc/full-inspection/README.md:31-39,48
  evidence: The split correction permissions and most references now match 63743280d. The release claim at line 36 lacks a source. Lines 31 and 36 also generalize across all checks following a HOLD. Cek lagi starts a new sample and bypasses the prior-HOLD release exception. Its lines have source SAMPLE (incoming.decision.service.ts:264-271,311). The one-to-three-box run still lacks its calculation reference.
  fix: Scope SORTING and the release override to reuse of the held sample. Cite incoming.decision.service.ts:264-271,311, decision-calculation.ts:168-172 and count-calculation.ts:79-90 at the recorded SHA.
  disposition: accepted. The two claims are scoped to a reused sample, with sources.

Coverage: DESIGN round 3, 406eab924..db94f6e9d, five full-inspection document diffs and all twelve dispositions in docs/reviews/2026-12-22-qc-full-inspection-design-r2.md. F2, F3, F6, F7, F10, F13, F14, F15, F18 and F19 are addressed for their reported scenarios. F5 now protects the full header and both insertion paths. Its ordering claim remains open. F16 is partially addressed. F20 concerns the interaction of the new correction table and AC32. F21 concerns the revised I3 wording. Checked the cited discovery sources at 63743280d, relevant Prisma models and migrations, shared decision and count calculations, Incoming posting, correction and history, issue versions, web recovery and print behavior. Short file references use apps/api/prisma/migrations, apps/api/src/modules/application/qc/incoming and its internal directory, and packages/shared/src/qc/incoming.

### Coverage (owasp.md)
- Idempotency: not found. Checked authorized replay, the added refusal codes and uncertain generic 422 handling.
- Race conditions: found F5. Compared the split issue reversal and return races with their version checks.
- N+1: not found. The delta introduces no per-row service or browser calls.
- A01 Access control / API1 / API5 / API7: not found. Checked privileged replacements, release versus rejection, count and correction grants. No URL fetch.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: n/a, no new query construction or untrusted text sink in the delta.
- A06 Insecure design / API6: found F5 and F20 in result ownership and zero-balance restoration.
- A07 Authentication / API2: not found. No authentication change. Reviewed replay and command scope.
- A08 Data integrity: found F5, F20 and F21. Checked the header freeze, aggregate guard and correction lifecycle.
- A09 Logging and alerting: not found. Corrected orders remain in history and the audit requirements are unchanged.
- A10 Exceptional conditions: found F20. Checked stale versions, lost refusals, maintenance reload and rollback.
- API3 Object properties: not found. The full replacement guard now applies to every role.
- API4 Resource consumption: n/a, no changed limits or bulk operations.
- API9 Inventory: not found. The move route includes 400 and the form separates eligibility from reason errors.
- API10 Third-party APIs: n/a, no integration change.

Limitations: Read-only static delta review. No plan review, file changes, tests, builds or gates. A5–A7 were evaluated as defaults. The scenarios above follow from the design and current code without executing future migrations.
