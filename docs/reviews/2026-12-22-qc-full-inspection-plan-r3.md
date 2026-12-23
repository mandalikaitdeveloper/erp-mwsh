# PLAN review of QC full inspection, round 3

- Reviewed commit: `db9e82ddb` (delta `bf8bb6570..db9e82ddb`)
- Reviewer: codex (Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

Verdict: REVISE
Summary: [Certain] Moving the I6 reason guard to T29 solves the early rejection of existing Cek ulang requests. T6 still requires a failing migration check, and the fork and T30 hand-offs conflict with the staging workflow. Two special-test controls need explicit replacements.

Findings:
- id: F7
  severity: medium
  rule: T05, L234
  path: docs/plans/2026-12-22-qc-full-inspection.md:119-123,126-144
  evidence: N4 now covers the allocation, list, ordering and photo groups. The recheckOf helper in apps/api/src/test/qc/incoming/incoming.special-test-issue.test.ts:78-80 also serves two exceptions. At :212-230 the unknown photo must fail after the issue and stock inserts. Keeping its one special defect hits BR15 at Re 1 first. Zeroing the defects removes the photo under test. At :265-279 a non-destructive one-defect control must save with no Goods Issue. The destructive-only replacement leaves that RECHECK invalid.
  fix: Add both call sites to N4. Use specialCheckOf with a reasoned Release and preserve the failing line and photo in the rollback case. Keep a valid non-destructive save with the zero-issue assertion at :277.

- id: F20
  severity: high
  rule: L319, orchestrator O4, feature-execute §6
  path: docs/plans/2026-12-22-qc-full-inspection.md:63-66,161-166
  evidence: N8 correctly predicts the live-label failure. origin/staging:apps/api/src/test/migration/qc-audit-event-type-main-values.migration.test.ts:68-81 compares both the historical rebuild and the fully migrated database to the same 27 labels. T6 adds a 28th. The contract worker must run test:migration before committing (origin/staging:.agents/skills/orchestrator/SKILL.md:124-133 and references/worker-spec.md:114-115). The caller exception covers type errors only. Listing the failed assertion at hand-off or omitting migrations from the BE baseline cannot make T6 green.
  fix: Arrange a separately reviewed compatibility change on the staging base before T6. Preserve the exact historical labels and compare the live database with the current Prisma enum. That change needs no future label and can pass on both schemas. Require a green migration run in T6 and recheck the prerequisite at T5.

- id: F21
  severity: medium
  rule: flow §6.1–6.2, orchestrator O5
  path: docs/plans/2026-12-22-qc-full-inspection.md:63-65,188-192,232-234
  evidence: T6 is the contract SHA, but T7 becomes the fork SHA for both tracks. origin/staging:docs/ai-development-flow.md:385,409,420 and origin/staging:docs/team.md:431-432 require both tracks to fork at the contract commit when a lock exists. The separate reset correctly keeps setup.ts out of that commit. It does not qualify for the no-contract fork rule.
  fix: Fork both tracks at T6. Keep the separate ARC reset on the integration branch and explicitly bring it into the BE branch before T10 runs its reset and order tests. Record the actual fork and synchronization separately.

- id: F22
  severity: high
  rule: docs/team.md Position boundary, Worktrees, Hand-offs
  path: docs/plans/2026-12-22-qc-full-inspection.md:44-45,71-72,79-82,233
  evidence: T16 and T22 finish the reviewed tracks. The last merge sets built with ARC next. T29 then lists BE in the ledger, and T30 writes a new BE test directly on the integration branch after the BE review. origin/staging:docs/team.md:128-130,141-145,383-390,431-434 requires a contract-locked hand-off to BE, a BE worktree and a reviewed track PR. A ledger entry alone changes none of these, even with one holder. The later QA review still exists.
  fix: Keep the late guard. Define a reviewed BE follow-up from the T29 SHA with an explicit PRD hand-off, BE branch, self-review, peer review and ARC merge before T23. Resolve any deviation from the single-track-PR workflow before execution.

- id: F23
  severity: low
  rule: L227
  path: docs/modules/qc/full-inspection/README.md:22
  evidence: The overview still promises two migrations. Plan lines 63,80,116-118 now require two T6 folders and a third T29 migration.
  fix: Describe the enum, the inspection schema and the later I6 reason guard as three migrations.

- id: F24
  severity: low
  rule: -
  path: docs/modules/qc/full-inspection/README.md:205-210,214
  evidence: The old A7 assumption still says this feature freezes three BA fields. The confirmed answer limits the change to adding the action. Plan lines 169-171,254 assign the freeze decision to the other workspace.
  fix: Replace the stale assumption with the confirmed scope. Keep the existing held quantity and findings as regression expectations without assigning new snapshot behavior to this feature.

Coverage: Reviewed bf8bb6570..db9e82ddb, the round 2 dispositions in docs/reviews/2026-12-22-qc-full-inspection-plan-r2.md:114-120, the revised dependency graph, N1, N2, N4, N8, N10–N14, N16, N19, and the README clarification delta. A5 and A6 match the confirmed decisions. Plan below means docs/plans/2026-12-22-qc-full-inspection.md.
- F1 closed. Plan:63-65,188-192 keeps setup.ts out of the lock and probes the reset after table creation. F21 covers the new fork choice.
- F7 open in part. Plan:126-144 misses the two helper overrides detailed above.
- F10 closed. Plan:77,226 covers both wait labels, actions after reversal, and both rendered result histories.
- F13 closed. Plan:66,80-81,196-207 separates at-check and move reasons, DELETE, individual field updates, legacy whitespace rejection and the new NULL guard.
- F15 closed. Plan:174-184 distinguishes unchanged and changed input, terminal codes, an offline pause and an identity switch.
- F17 closed. Plan:66-68,172-173 links T10–T12 to the missing notes and cites the existing CHECK at line 147.
- F18 closed. Plan:54,63-67,73,80,188-192 removes pre-lock BE work. T11 stores the reason and T17 asks for it before T29 enforces it. F22 concerns the new post-merge hand-off.
- F19 closed. Plan:64,71,78,82,232-234 removes pre-fork BE production changes. The reset is test-only under origin/staging:scripts/check-security-quality.ts:39-42. T23 requires both evidence files.

### Coverage (owasp.md)
- Idempotency: not found. Checked N12 key reuse, replay and recovery.
- Race conditions: not found. Checked the retained N17 parallel sends and move conflicts.
- N+1: not found. N4 retains the three-row control and T11 checks detail reads.
- A01 Access control / API1 / API5 / API7: not found. Checked preservation of permission controls and T14 category and release checks.
- A02 Misconfiguration / API8: found F20 on the migration gate and F21 on the fork baseline.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No cryptographic change.
- A05 Injection: n/a. No new SQL construction or untrusted query input in this delta.
- A06 Insecure design / API6: found F22 on the post-merge BE review boundary.
- A07 Authentication / API2: not found. N12 prevents a delayed send after an account change.
- A08 Data integrity: found F7 on proof of stock rollback. Checked N16 and the deferred I6 enforcement.
- A09 Logging and alerting: not found. T14 retains one audit event and activity log. F20 covers enum verification.
- A10 Exceptional conditions: found F7 on reaching the intended photo refusal after posting.
- API3 Object properties: not found. Checked N16 at-check reasons and protected updates.
- API4 Resource consumption: not found. N4 retains the sample bounds and list query proof.
- API9 Inventory: not found. T23 retains the Postman update and validation.
- API10 Third-party APIs: n/a. No integration change.

Limitations: Read-only PLAN delta and README review. No files changed, tests, builds or gates run. The staging checks use the local origin/staging snapshot 50e233fcc. T5 must verify the eventual back-merge.

## Disposition

| ID | Decision | Fix |
|---|---|---|
| F7 | accepted | two rows in N4 for the rollback case and for the test that destroys nothing |
| F20 | accepted, another fix | the design adds no audit event type. The move uses `INCOMING_UPDATED` with its kind, so no enum, label, or `staging` test changes (N8, data.md) |
| F21 | accepted | both tracks fork at T6; BE merges the reset T7 before its first order test (N14) |
| F22 | accepted, another fix | T29 and T30 are removed. The reason of a Cek ulang is a service rule, as the reason of a Release at Re is today (data.md). This narrows D13, and the start bundle names it for the user |
| F23 | accepted | one migration |
| F24 | accepted | A7 has the confirmed scope |
