# DESIGN review of QC full inspection, round 2

- Reviewed commit: `406eab924` (delta `f29e279b0..406eab924`)
- Reviewer: codex (Codex CLI 0.179.0, Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high (user, 2026-12-22: Codex)
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

Verdict: REVISE
Summary: [Certain] DESIGN round 2 at 406eab924 fixes the main permission matrix, request hashing and projected quantities. Remaining contradictions affect zero counts, corrections, database guarantees and error handling. I accept the narrower BA guarantee in F11 and part of the F16 disposition.

Findings:
- id: F13
  severity: high
  rule: A1, A6, D13
  path: docs/modules/qc/full-inspection/README.md:129,179-180,188-189 and api.md:68
  evidence: The new zero guard covers only a full count. A1 allows a quality order before an ordinary count. An ordinary RELEASED count of zero is legal today (apps/api/src/test/qc/incoming/incoming.count.test.ts:127-135). It sets hold_qty to zero while quality_status remains HOLD (incoming-count-posting.shared.ts:205-214,242-245). That violates 20261221152205_qc_special_test/migration.sql:147-151. AC30 only covers a positive balance with zero sortable units.
  fix: Apply the pre-posting guard to every count path that would leave an open quality HOLD with no balance, including replacements and overrides. Preserve the ordinary zero case without a quality HOLD. Cover rollback and the distinct zero-rest case.
  disposition: accepted. A6 covers every count path. AC32. The present failure is a finding in README.

- id: F5
  severity: high
  rule: D13, S13, I2-I5, I7
  path: docs/modules/qc/full-inspection/data.md:80-87
  evidence: I7 omits lot_id, created_at and defect_qty. Moving a full count to a sibling lot of the same Incoming satisfies the existing composite FK (apps/api/prisma/schema.prisma:3510-3537). Backdating it before its HOLD makes that HOLD newest again. Neither update runs the I5 insert trigger. Clearing defect_qty and recommendation on an ordered quality HOLD invalidates I2 (decision-calculation.ts:88). Existing box-line guards block UPDATE and DELETE only (20261216074827_qc_lot_count/migration.sql:111-117). A later line INSERT can invalidate I3 unless it also fires the deferred check.
  fix: Protect ownership, ordering and sample identity on both old and new row images. Reject updates that turn ordinary rows into results. Require I3 on header creation and later line inserts, including null and missing-line cases. State that I5 relies on serialized, chronologically ordered inserts under the lot lock.
  disposition: accepted. I7 freezes the whole row. I3 fires on both inserts. The ordering premise of I5 is stated.

- id: F2
  severity: medium
  rule: BR8, A4
  path: docs/modules/qc/full-inspection/api.md:31,37-44 and flow.md:35 and README.md:125
  evidence: The first-match table after reversal does not force a full replacement. Reverse the 995 full count from an ordered 998 HOLD. A release holder can submit an eight-box replacement of 998 with a reason and no full_count. Row 40 permits it. Line 44, flow and AC26 require a full replacement.
  fix: Check the source full_count flag before dispatching a replacement through the table. Require full_count and all boxes regardless of role. Keep reversal alone and a separate authorized override distinct. Test the privileged case and atomic rollback.
  disposition: accepted. One rule before the table, for every role. AC26.

- id: F6
  severity: medium
  rule: BR17, A4
  path: docs/modules/qc/full-inspection/flow.md:21,33-35 and data.md:13-14
  evidence: Correcting the source HOLD does not always return to Checking. An ordinary quality HOLD can be followed by Cek lagi ending in a new ordered HOLD. Correcting the latter restores the earlier plain HOLD (decision-calculation.ts:95-99, incoming-decision-forms.ts:171-174). A COUNT correction can also replace the source immediately. The data text still says a result correction reopens the order even when the replacement commits.
  fix: Derive the destination from the newest surviving check after all writes. Include restored Held, no predecessor, replacement and reversal-only outcomes. Preserve the superseded order as history.
  disposition: accepted. The state after a correction comes from the newest check that is left. AC33.

- id: F3
  severity: medium
  rule: BR6, A5
  path: docs/modules/qc/full-inspection/README.md:185-187 and flow.md:34 and ui.md:133-134
  evidence: The new blanket ban on putting units back while a sort is active also describes correcting the final decision. That correction restores the already sorted units to HOLD. The sort cannot be corrected first because the final decision is newer (incoming-decision-correction.shared.ts:32-39,60 and incoming-decision-posting.shared.ts:59-66). A manual reversal or loan return after finalization also cannot be resolved by correcting the sort first.
  fix: Limit A5 to credits of units outside the saved sort. Explicitly allow reversal of the dependent final decision subject to its existing guards. Specify final correction, then sort correction, then external credit, including manual issues and loans.
  disposition: accepted. A5 names the Goods Issue reversal and the loan return only, and gives the order of the corrections.

- id: F7
  severity: medium
  rule: D14, T07
  path: docs/modules/qc/full-inspection/flow.md:66 and api.md:70-75
  evidence: The race row groups reversal and return. A return checks expected_lot_version (issue.service.ts:445-457). A whole issue reversal checks only the issue version (issue.service.ts:546-555). A sort increments the lot version (incoming-decision-posting.shared.ts:66). With versions checked first, a concurrent return on the old lot version gets STALE_VERSION before QC_LOT_SORTED.
  fix: Split the two races. State the expected error for each winner and for a fresh return after the sort. Keep the same 409 refusal with no posting.
  disposition: accepted. The races are split.

- id: F18
  severity: medium
  rule: BR10, S10
  path: docs/modules/qc/full-inspection/api.md:39 and flow.md:31,37
  evidence: The new table requires a reason for both Release and Tolak seluruh lot, describing both as current behavior. For an AC1 HOLD with nine defects the recommendation is HOLD. REJECT_LOT then needs no deviation reason (decision-calculation.ts:168-172 and decision-calculation.test.ts:70-75). The form and service omit it (incoming-decision-forms.ts:439-440 and incoming.decision.service.ts:300).
  fix: Separate the two actions. Keep the release reason mandatory and preserve the existing conditional rejection reason. Specify cases above and below Re.
  disposition: accepted. Release and the rejection have their own rows.

- id: F14
  severity: medium
  rule: H06
  path: docs/modules/qc/full-inspection/ui.md:168 and api.md:82-83
  evidence: The enum breaks are now recorded. The promised reload prompt cannot come from a previously loaded client on a successful response containing the new enums. The old parser throws a local 502 with "Coba lagi" (incoming/qc-response.ts:5-8, incoming/incoming-request.ts:6, issue/issue.service.ts:15,29). Retrying that query loads the same unsupported value.
  fix: Identify a delivery mechanism available to old tabs, such as a maintenance notice requiring a full reload. Otherwise remove the automatic prompt claim. Keep the old draft recovery instructions.
  disposition: accepted. No automatic prompt is claimed. The release notice carries it.

- id: F19
  severity: medium
  rule: FS10, FS12, DS-M07
  path: docs/modules/qc/full-inspection/api.md:70-75 and ui.md:133-134,159-166
  evidence: The new QC_LOT_SORTED refusal is shown as a normal dialog error. If the first refusal is lost and a resend returns it, the current return and reversal lists omit it (issue/use.issue.ts:43,66,85,92). The command stays uncertain and cannot acknowledge the refusal (apps/web/src/hooks/use-command-outcome.ts:246-256,292-315). The new QC_FULL_INSPECTION_NOT_OFFERED code needs the same classification on affected commands.
  fix: Identify the per-command refusals guaranteed to occur only after replay. Specify recovery for a lost refusal on return, reversal, choice and move. Preserve uncertainty for generic 422 responses. Cover a saved replay and an uncommitted rejected resend.
  disposition: accepted. api.md → Lost answers lists the codes per command.

- id: F15
  severity: low
  rule: DS-M01, DS-M02
  path: docs/modules/qc/full-inspection/api.md:11,68,72 and ui.md:114,162
  evidence: A second move now returns 400, absent from the endpoint error list. The move maps all 422s to reason. A BR4 refusal on a 501-box KG HOLD returns QC_FULL_INSPECTION_NOT_OFFERED with no visible reason field.
  fix: Add 400 to the route row. Map eligibility failures to the dialog and field errors to the visible reason only.
  disposition: accepted. 400 is in the route row. The eligibility refusal goes to the dialog.

- id: F10
  severity: low
  rule: BR11, BR17
  path: docs/modules/qc/full-inspection/README.md:95-96,120 and flow.md:46-49
  evidence: The revised projections, AC15 and AC24 work. AC21 names a BA but supplies only a legacy RECHECK and the default finished count. Neither creates a BA (lot-documents-menu.tsx:42-45,55-69). The main sequence still lacks a finished-count precondition before saving the sort.
  fix: Give AC21 an explicit historical HOLD with a BA and a released count. Include print coverage. State that the main sequence begins with a finished count of 1,000.
  disposition: accepted. AC21 has a HOLD with a BA. The main flow names the finished count.

- id: F16
  severity: low
  rule: discovery §5, S05
  path: docs/modules/qc/full-inspection/README.md:28-46,59-67
  evidence: The scope, migrations and provisional status are fixed. The recorded discovery base 63743280d permits stable path and line evidence even when the build base differs (docs/conventions/discovery.md:149-153). Lines 44-45 still generalize correct to every check, contradicting the revised matrix and incoming.service.ts:449-455.
  fix: Qualify the discovery claim as a quality correction. Anchor remaining code claims to the documented discovery SHA with paths and lines. Keep symbols for navigation.
  disposition: accepted. Code claims have path and line at 63743280d. The correction claim is split by kind.

Coverage: DESIGN round 2 only. Checked the five document diffs from f29e279b0 to 406eab924 and all dispositions in docs/reviews/2026-12-22-qc-full-inspection-design-r1.md. F1 matrix, F4 predecessor and sample link under lock, F8 conditional hashes, F9 destructive calculation, F12 eligibility and F17 reason mapping are addressed. F11 partial disposition accepted. BR12 and A7 accurately distinguish the fixed action, held quantity and findings from the live batch and reversal display (prints/lot-document.ts:25, ba-hold-print.ts:52-54,74-86 and count-report-print.ts:49-57). F16 partial disposition remains open as described above. F18–F19 concern the delta. Checked affected parts of shared QC calculation and schemas, Prisma models and guards, Incoming posting, correction, replay and history, Goods Issue return and reversal, web forms, print availability, parsers and command recovery. Short references use packages/shared/src/qc/incoming, apps/api/src/modules/application/qc, apps/api/prisma/migrations and apps/web/src/features/qc.

### Coverage (owasp.md)
- Idempotency: found F19 in lost-refusal handling. F8 preserves absent hash fields and replay order.
- Race conditions: found F5 and F7. Checked lock paths, movement versions and competing writes.
- N+1: not found. The delta adds no per-row client fetch or specified query loop.
- A01 Access control / API1 / API5 / API7: not found in the revised matrix. Checked count, receive, correct, release and category scope. No URL fetch.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found. Checked the new reason bounds, trimming and NUL rejection.
- A06 Insecure design / API6: found F2, F3, F6, F13 and F18 in transitions and exception handling.
- A07 Authentication / API2: not found. No new authentication path. Checked replay access against current category guards.
- A08 Data integrity: found F2, F3, F5 and F13. Checked replacement, correction and balance constraints.
- A09 Logging and alerting: not found. Move still records audit, actor and activity.
- A10 Exceptional conditions: found F7, F13–F15 and F19 in conflicts, recovery and client compatibility.
- API3 Object properties: found F2 in replacement flag handling. Checked mixed request cases.
- API4 Resource consumption: not found. Checked the 500-weight cap and text limits.
- API9 Inventory: found F15 in move endpoint error coverage.
- API10 Third-party APIs: n/a, no integration change.

Limitations: Static delta review only. No plan review, file changes, tests, builds or gates. A5–A7 were evaluated as defaults. Future triggers and concurrent behavior were assessed from the design and existing code.
