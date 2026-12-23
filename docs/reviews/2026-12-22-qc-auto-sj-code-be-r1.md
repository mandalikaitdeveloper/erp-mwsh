# CODE review, round 1, be track: QC automatic SJ number

Reviewed commit: `7e01e8ea9` · Reviewer: Codex CLI, `gpt-6.3-astra`, effort high (Orca) · Date: 2026-12-22

Verdict: REVISE
Summary: [Certain] The receive and replacement transactions follow the documented check order and store one final result. The database still accepts a blank replacement, activity logs lose information, and several tests miss their stated scenarios.
Findings:
- id: C1
  severity: medium
  rule: D13, BR68, BR69, I23
  path: apps/api/prisma/migrations/20261222230000_qc_internal_sj/migration.sql:29
  evidence: A direct writer can clear the mark with sj_number = '' and retain the valid date. The empty string differs from the internal number and passes IS NOT NULL. The receipt then has no usable SJ number and the trigger forbids a subsequent correction. The HTTP schema rejects this input.
  fix: Enforce a nonempty, trimmed replacement in the transition guard only. Test empty, whitespace-only and space-padded internal numbers against the named guard without invalidating old rows.
  disposition: accepted; ARC contract fix: the guard of I23 requires a trimmed, nonempty replacement
- id: C2
  severity: medium
  rule: BR67, S02
  path: apps/api/src/modules/application/qc/incoming/incoming.controller.ts:82
  evidence: A marked receive logs the same SJ text as an unmarked receipt with that supplier number. The Activity Log screen renders this description directly (apps/web/src/features/activity-log/components/table/columns.tsx:55). A reader cannot tell that the supplier supplied no number.
  fix: Label the SJ as Nomor internal when incoming.sj_number_internal is true. Identify the old number as internal in the replacement entry too. Test marked and unmarked descriptions.
  disposition: accepted; BE fix dispatch
- id: C3
  severity: medium
  rule: S02, BR71
  path: apps/api/src/modules/application/qc/incoming/incoming.controller.ts:114
  evidence: Both numbers can contain 100 characters. With the Incoming number, slug and prose, the log exceeds 255 characters. apps/api/src/lib/activity-logger.ts:38 truncates the new number, so two replacements differing only at the end are indistinguishable in that field. The domain event keeps both values.
  fix: Use a compact replacement description that prioritizes both numbers and preserves the changed-lot count. Test maximum-length values and account for the act-as prefix.
  disposition: accepted; BE fix dispatch
- id: C4
  severity: medium
  rule: S26, L139
  path: apps/api/src/modules/application/qc/incoming/incoming.controller.ts:61
  evidence: Adding SJ input to the log at line 113 triggers the controller-wide L139 check. Cancel and correction still interpolate body.reason directly (lines 61 and 101). StockReasonSchema permits embedded line breaks. A multiline reason produces a multiline activity description. The refused create also logs raw po_slug at line 45.
  fix: Apply withoutControlChars to all remaining request text in this controller's activity descriptions. Add multiline regression cases and update the security evidence.
  disposition: accepted; BE fix dispatch
- id: C5
  severity: medium
  rule: T07, T11, AB35
  path: apps/api/src/test/qc/incoming/incoming.internal-sj.replace.test.ts:196
  evidence: Both concurrent replacements use the default RECEIVER. Even the sequential other@test.local case at line 186 passes undefined as the ID, which defaults to TEST_STAFF_ID (incoming.fixture.ts:24). A regression that scopes stale checks to the same actor would pass. The race also discards the HTTP status.
  fix: Race two distinct authorized actor IDs with different numbers. Assert 409 STALE_VERSION, the winning number and actor, and exactly one SJ event. Keep the identical-key race on one actor.
  disposition: accepted; BE fix dispatch
- id: C6
  severity: medium
  rule: T01, AC89
  path: apps/api/src/test/qc/incoming/incoming.internal-sj.receive.test.ts:41
  evidence: AC89 requires box lines. The marked body sends only quantity and batch. The fixture at incoming.internal-sj.fixture.ts:46 never includes packing_lines, even for the multipart success case. A regression rejecting marked receipts with the actual form's box lines passes all these tests.
  fix: Send valid packing_lines totaling the received amount in AC89 and the multipart success test. Assert the persisted lines, batch and HOLD quantity.
  disposition: accepted; BE fix dispatch
- id: C7
  severity: low
  rule: T01, AC90, AC93
  path: apps/api/src/test/qc/incoming/incoming.internal-sj.receive.test.ts:98
  evidence: AC93 takes 005 and checks only the refusal. It never requests the fresh suggestion. AC90 supplies 005 directly without a stored 004 and calls the aggregate helper after saving. An endpoint returning the taken number again for this waiting Incoming would pass.
  fix: Seed 004, submit that taken number, then request the waiting Incoming's suggestion and assert 005. Save it with both marks and verify 006 on another waiting Incoming.
  disposition: accepted; BE fix dispatch
- id: C8
  severity: low
  rule: D13, I23
  path: apps/api/src/test/migration/qc-internal-sj.migration.test.ts:226
  evidence: After replacement, setSj already throws I23. refusalOf stops at the first error, so setMark never executes. A guard allowing a simultaneous reset of the number, date and mark could still pass this assertion. Line 243 covers a mark-only change on another row.
  fix: Restore all three fields in one UPDATE after replacement. Assert I23 on that statement.
  disposition: accepted; BE fix dispatch
- id: C9
  severity: low
  rule: T06, T07
  path: apps/api/src/test/qc/incoming/incoming.internal-sj.replace.test.ts:200
  evidence: The two held-lock tests release only after waitForLockWaiters succeeds (also lines 216–218). A setup timeout leaves the holder waiting and the requests running into cleanup. The identical-key case also delays attaching rejection handlers.
  fix: Use settleUnderHeldLock from incoming.internal-batch.fixture.ts for both tests. It attaches handlers immediately and releases and settles in finally.
  disposition: accepted; BE fix dispatch
- id: C10
  severity: low
  rule: S11, T08
  path: apps/api/src/test/qc/incoming/incoming.internal-sj.replace.test.ts:335
  evidence: Each retry occurs while current state still equals the stored answer. The marked receive test at incoming.internal-sj.receive.test.ts:261 does the same. A retry that reloads current SJ data instead of preserving the first answer would pass these cases.
  fix: Replace the SJ between a marked receive or lot-only save and its retry. Change an open batch before replaying a replacement. Assert original fields and history in the replay and newer state in the database.
  disposition: accepted; BE fix dispatch
- id: C11
  severity: low
  rule: T01, BR71, AC96
  path: apps/api/src/test/qc/incoming/incoming.internal-sj.replace.test.ts:104
  evidence: AC96 names the time, but the assertion checks only the actor and change fields. Schema parsing accepts any valid timestamp. Mapping the receipt time to the replacement would pass.
  fix: Compare the timeline slug and created_at to the stored QC_SJ_NUMBER event with a distinct receipt timestamp.
  disposition: accepted; BE fix dispatch
- id: C12
  severity: low
  rule: H02, T10 plan task
  path: docs/reviews/2026-12-22-qc-auto-sj-be-security.md:59
  evidence: The evidence says both cross-field validators run again in the service. A direct changeSupplierBatches call with only idempotency_key skips both optional steps at incoming.supplier-batch.service.ts:162–166 and writes an empty keyed event at line 173. The route correctly rejects it.
  fix: Describe which checks run only at the HTTP boundary. If the service promises the same refusal, share the refinement and test that the direct call writes no event.
  disposition: accepted; the evidence names which checks run only at the route
- id: C13
  severity: low
  rule: N4
  path: apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts:389
  evidence: After a replacement, every detail projection and storeResult adds a payload query. This contradicts the literal no-new-query statement in docs/plans/2026-12-22-qc-auto-sj.md:71. The lookup is bounded and avoids loading all stored results.
  fix: Record the one conditional timeline query as an explicit N4 exception and verify its statement count before and after replacement. Keep unrelated audit payloads out of the read.
  disposition: accepted; N4 of the plan names the conditional read, and a statement-count test covers it
Coverage: All 26 changed files in 63743280d..7e01e8ea9, T4, T24, T25, T7–T10, N1–N6, BR63–BR71, AC89–AC101, AB32–AB36, I22–I23 and the security evidence. Checked the receive order, file titles, final mark, combined writes, replay, timeline, legacy equal values and SJ readers. Tracking edit state and lock-only reads do not render an SJ.
### Coverage (owasp.md)
- Idempotency: found C10 in test coverage. Hashes preserve legacy inputs. Actor-scoped keys, both replay checks and one final storeResult are present.
- Race conditions: found C5, C8, C9 in tests. Verified PO, shipment, Incoming and number lock order and the locked replacement.
- N+1: not found. Reviewed selects and statement-count tests. C13 is one conditional query per detail.
- A01 Access control / API1 / API5 / API7: not found. Checked the 39 route registrations, category checks, replay access and actor source. No URL fetch. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Body limits retained. No CORS, header or public route changes.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no credential or key changes.
- A05 Injection: found C4. SQL remains parameterized.
- A06 Insecure design / API6: found C1 and test gaps C5–C7. BE-SEC-01 accepted by design.
- A07 Authentication / API2: not found. Existing application identity and 401/403 checks retained.
- A08 Data integrity: found C1 and C8. Lot, SJ and event writes share one transaction. Receipt and stock rows remain unchanged on replacement.
- A09 Logging and alerting: found C2–C4 and C11. No alerting change.
- A10 Exceptional conditions: not found. Reviewed documented field paths, 400/409/422 ordering, rollback and object cleanup.
- API3 Object properties: found C12 in evidence. Strict HTTP inputs and mapped optional response fields checked.
- API4 Resource consumption: not found. Checked payload, file, text and lot caps. Timeline reads only matching event payloads.
- API9 Inventory: n/a, no new endpoint. Postman update belongs to T18.
- API10 Third-party APIs: n/a, no new external API consumption.
Limitations: Static review only. No files changed and no tests, builds or gates run. Test results come from the supplied evidence. The O7 scan output was unavailable at this commit. team:whoami could not reach origin/main. Web implementation and the separate destructive-test branch were excluded.
