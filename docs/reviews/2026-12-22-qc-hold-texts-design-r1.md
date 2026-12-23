# Review — qc form templates, DESIGN r1

- Reviewed SHA: 7fd4a275a
- Reviewer: codex on Orca, model gpt-6.3-astra, effort high, detached review worktree `tuskfish-review`
- Author: claude-opus-5-6 (this session)
- Verdict: REVISE (4 high, 8 medium, 4 low)
- `git status --short` was empty in both worktrees before and after.

## Dispositions

All 16 findings are **accepted** and fixed in the next commit.

| Finding | Fix |
|---|---|
| F1 | BR6, AB7, ui.md → Unggah BA: the upload keeps the version of the moment it opened |
| F2 | AC29, flow.md → Correction row and "The form exists", ui.md → menu and watermark |
| F3 | AC18, AC21, AC24 corrected. BR20 does not change. The user sees the effect in the start bundle |
| F4 | api.md → Replay, flow.md sequence, AB6 |
| F5 | AB8, SOP row S02/S03: `OMIT_BODY` |
| F6 | AC27, flow.md → sample decision and both test rows |
| F7 | A6, AC28, flow.md status row 4; AC26 has a released count |
| F8 | api.md existing fields, flow.md sources per value |
| F9 | `inspection_form` comes from the detail read |
| F10 | data.md → Reads |
| F11 | flow.md state table, W3, ui.md lock note |
| F12 | AB5 |
| F13 | data.md I5, api.md `hold_action` |
| F14 | flow.md sequence |
| F15 | ui.md permission matrix |
| F16 | README Codebase findings, flow.md STALE_VERSION, ui.md U6 |

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] I reviewed the five design documents at 7fd4a275a against the QC implementation and rule catalogs. A refreshed upload can lock different text from the signed copy, and two acceptance cases contradict the stored quantities. Revise the replay, correction, and print rules before implementation.

Findings:
- id: F1
  severity: high
  rule: D12, D14, BR6, AB2
  path: docs/modules/qc/form-templates/flow.md:44
  evidence: Open Unggah BA at version 7 with signed text A. Another user saves B at version 8. A detail refresh makes use.ba-upload.ts:82 submit 8 via Math.max, even for the file chosen at 7. The same happens on retry after the 409 refresh at line 70. attachment.service.ts:259–273 accepts 8 and locks B against paper A. Penyerahan shares the hook (use.penyerahan.ts:114–119).
  fix: Bind the first upload to the version reviewed at opening. Advance only from its own successful upload responses. On stale data require review of the current BA before a new attempt on either screen. Preserve exact uncertain retries. Test both lock orders and refresh before submission. Limit the guarantee to version checks because the server cannot verify paper content.
- id: F2
  severity: high
  rule: BR8, BR13, BR24, D14, T07
  path: docs/modules/qc/form-templates/flow.md:53
  evidence: A quantity HOLD can survive a RECEIVE correction (incoming.count-outcome.test.ts:293–310). Its count.reversed stays false (incoming-count-view.shared.ts:95). The form rule still accepts it, and lotSteps reports count HOLD despite final DONE. ui.md:51,97 omit the receipt guard. lot-documents-menu.tsx:33–35 hides the menu for this case, and count-report-print.ts:49 checks only count.reversed. Neither path delivers the promised cancelled BA.
  fix: Check the lot RECEIVE correction before eligibility and status. Hide inspection and edits, retain a historical BA download with DIBATALKAN, and cover direct check corrections too. Test both serialization orders with corrections. A correction committed first must block a fresh revision. A saved revision must survive a later correction.
- id: F3
  severity: high
  rule: BR16, BR19, BR20
  path: docs/modules/qc/form-templates/README.md:133
  evidence: AC18 and AC21 require visual defects of 12 and 25 with zero quality Issue. decision-calculation.ts:116–138,159–164 counts visual defects even below Re or after an override. incoming.final-decision.service.ts:123–125 stores that quality quantity. With 52,000 counted, AC18 gives Good 51,988 and Issue 12. A release reason does not erase AC21 defects.
  fix: Expect RELEASE SEBAGIAN with the actual Good and Issue in both cases. Keep the test verdict and release reason. Use zero visual defects for a separate full RELEASE case. Give AC24 a separate counted quality HOLD before Tolak seluruh lot. A RELEASED check cannot be rejected directly (incoming-decision-rules.shared.ts:97–102).
- id: F4
  severity: high
  rule: S05, S11, T08, FS10, FS12
  path: docs/modules/qc/form-templates/flow.md:33
  evidence: Both replay lookups precede the category guard, with no return branch. Returning immediately could disclose the stored Incoming after category revocation. Falling through after an identical commit would hit the new version or a later signature. incoming-lock.shared.ts:109–148 reauthorizes stored results. The design also leaves the request identity unspecified. Equal bodies can target different Holds on the same Incoming.
  fix: Specify operation and actor scope, UUID key, and a hash covering Incoming, owner kind and slug, expected version and normalized texts. Use storedReplay and settleMutation with read or receive on both replay paths. Return authorized matches before mutable guards, with no second log. Cover revoked grants, different targets, parallel duplicates and retries after lock or correction. List definite post-replay codes for useQCCommand. Preserve the entire uncertain request including its version and identity.
- id: F5
  severity: medium
  rule: S03, S26
  path: docs/modules/qc/form-templates/README.md:206
  evidence: Omitting texts from logActivity still leaves both PATCH bodies in operational request logs. app.ts:77–88 excludes only the existing QC decisions path. middleware/request.logger.ts:38–57 logs validated or small refused JSON. lib/logger.ts:6–10 masks none of these four names.
  fix: Add both nested PATCH paths to OMIT_BODY for accepted, rejected and unauthenticated requests. Check that a sentinel in each field never reaches request logs. Keep the BA number in the activity log.
- id: F6
  severity: medium
  rule: BR16, BR17, BR18, BR19
  path: docs/modules/qc/form-templates/flow.md:60
  evidence: A legacy DECIDED row can have no own or referenced sample (schema.prisma:3605–3615, incoming-stored-result.shared.ts:24–37). activeDecisions retains it. The visual rule requires a sampled decision and gives no value when none exists. BR17 needs a known defect count. BR18 and line 61 also leave different readings of an absent special test versus an absent sample.
  fix: Specify both test cells for a legacy decision without evidence. Distinguish null sample from zero defects without a plan. Keep the status from active decided quantities. Cover both a fully decided legacy lot and one with an undecided remainder.
- id: F7
  severity: medium
  rule: BR13, BR18, BR19, BR24
  path: docs/modules/qc/form-templates/flow.md:68
  evidence: A released count of zero is valid (incoming.count.test.ts:127–133). With quality released first, hold_qty becomes zero without a DECIDED row. lotSteps returns DONE for both checks and final (final-decision-calculation.ts:23–29). Row 5 requires READY, so row 6 prints BELUM SELESAI despite BR19 saying both checks done. No final decision can follow (incoming.final-decision.service.ts:95–98).
  fix: Define the terminal zero-count outcome explicitly in BR19 and the table. Add cases with and without a prior quality result. Also give AC26 an active count, or no printable form remains after the only check is corrected.
- id: F8
  severity: medium
  rule: BR12, BR15, BR22, BR24
  path: docs/modules/qc/form-templates/ui.md:136
  evidence: api.md:24–29 and data.md do not trace the existing detail fields used at ui.md:71,123,136–141. A receipt can have packing_lines, a HOLD has box_lines, and total_box_count reads only RELEASED counts (incoming-decision-view.shared.ts:159–174). A quality-only lot has no opened count. activeDecisions also keeps DECIDED and a HOLD followed by a sample-reusing Release (decision-calculation.ts:90–99). Treating all as checks can print the final decision date or notes as inspection data.
  fix: Link the existing detail sources for lot_code, item, PO, SJ, supplier, batch, unit, received_on, received_qty, held quantity, files, corrections, versions and stored test plans. Specify box source and null fallback for HOLD, RECHECK, quality-only and legacy lots. Define which occurred_on, count.note, releaseReason(count), decision.notes, RELEASED deviation_reason and BA numbers qualify, including simultaneous Holds, replaced Holds and later decisions. Use each Hold's own fields.
- id: F9
  severity: medium
  rule: FA10, D07, H06
  path: docs/modules/qc/form-templates/flow.md:62
  evidence: The design sums Good and Issue for the official form and derives its status from those totals. api.md:10–13,26–29 adds only text and history fields. A pure function in shared still computes business totals on the client if only the print calls it. FA10 specifically bars client totals.
  fix: Run the shared calculation in the detail projection and expose the optional authoritative result on the existing GET. Reuse summarizeLotDecisions with scaled arithmetic. Keep formatting in the print and update the additive contract inventory.
- id: F10
  severity: medium
  rule: BR10, D02, D10, S22
  path: docs/modules/qc/form-templates/data.md:75
  evidence: The history requires the newest 20 across both owner types. Revisions only order one Hold. The indexes at line 39 cover owner and revision, with no defined cross-owner tie-break or bounded retrieval strategy. Two changes with equal changed_at can move in or out of the window. A full sort can read every historical text despite the output limit.
  fix: Define a deterministic order across Holds and the supporting access path. Bound candidates per owner with indexed reads, then select 20 per lot and fetch each predecessor by owner and revision. Verify equal timestamps, interleaved owners and the first displayed row whose predecessor is outside the window.
- id: F11
  severity: medium
  rule: BR6, BR7
  path: docs/modules/qc/form-templates/flow.md:21
  evidence: The permanence claim also appears at README.md:62. Correcting a later Release or replacement can reopen the earlier HOLD (incoming.count-outcome.test.ts:258, incoming.decision-hold.test.ts:229,292). attachment.service.ts:197–204,335 then permits deletion again. One deletion can also leave other active files (decision-ba-upload-dialog.tsx:18,27–34).
  fix: Describe deletion as unavailable while the Hold remains ended. Preserve the lock until the last active file is deleted after reopening. Update the singular instruction at ui.md:52 and cover multiple files and reopening.
- id: F12
  severity: medium
  rule: FS03, T11
  path: docs/modules/qc/form-templates/README.md:153
  evidence: AB5 expects both prints and history to show a script string entered in a BA text. FRM-QC-02 Catatan at ui.md:141 consumes check notes, release reasons and BA numbers. It has no BA text field. A logic test alone cannot verify the rendered history.
  fix: Test BA text escaping in both BA variants and the history UI. Use a check note or test name for inspection escaping. Assert the four BA texts stay absent from the inspection form.
- id: F13
  severity: low
  rule: BR2, BR10
  path: docs/modules/qc/form-templates/data.md:70
  evidence: I5 says a Hold without texts has no row. Clearing all four optional texts after revision 1 requires an all-null revision because I6 forbids deleting the old row. api.md:26 does not distinguish cleared texts from a never-edited Hold.
  fix: Restrict the no-row statement to never-edited Holds. Define the cleared response, history and repeat-clear behavior. State that editing starts from the current texts. Apply the note fallback only on print.
- id: F14
  severity: low
  rule: S02, C03
  path: docs/modules/qc/form-templates/flow.md:37
  evidence: The sequence sends 200 before writing the activity log. incoming.controller.ts:110–113 awaits logActivity before sendSuccess. Post-response work can be lost.
  fix: Place the awaited non-replay activity log after the transaction and before the response.
- id: F15
  severity: low
  rule: FS01
  path: docs/modules/qc/form-templates/ui.md:146
  evidence: The four columns claim seeded roles. prisma/seed-data/rbac.ts:3–19 defines system roles and generic positions. prisma/seed.ts:127–136 adds purchasing roles. Neither creates those QC or RM profiles. README.md:69–73 also omits the RM profile.
  fix: Label the columns as illustrative permission combinations. Align them with README actors and state the PO grants for each action.
- id: F16
  severity: low
  rule: -
  path: docs/modules/qc/form-templates/README.md:42
  evidence: The discovery section lacks the reuse and recommendation entries of discovery.md §5. Lines 42–48 omit line anchors for key claims. The affected upload and print callers include use.ba-upload.ts:82 and penyerahan/use.penyerahan.ts:36–45,114–119. flow.md:49 also promises every open check gets STALE_VERSION, although use.incoming-decision-form.ts:107–113,478 follows a refreshed Hold version.
  fix: Record the reusable replay, command, lock and print helpers with caller locations. Qualify STALE_VERSION as applying to a request carrying an older version. Reconcile the Penyerahan statement at ui.md:29 with the shared warning at line 77.

Coverage: DESIGN round 1 at 7fd4a275a. Reviewed README, ui, api, data and flow, BR1–BR24, AC1–AC26, AB1–AB6, SOP choices, permission cells and consumers for both PATCH routes and GET. Checked all named print, BA, shared calculation, service, projection and Prisma sources, plus correction paths, fixtures, logging, authorization and both upload callers. Traced RECHECK alone, HOLD replacement and reuse, reversed checks and receipts, reopened Holds, Tolak seluruh lot stored as DECIDED, partial and legacy lots, zero count, and samples.
### Coverage (owasp.md)
- Idempotency: found F4, replay access, request identity and uncertain resend.
- Race conditions: found F1, F2, F4, upload refresh, corrections and concurrent retries. Incoming then lot matches existing locks.
- N+1: not found, set-based revision and history queries, one detail read, batched BA photo links. Exact HTTP assertions await implementation.
- A01 Access control / API1 / API5 / API7: found F4, F15. Checked action grants, nested ownership and PO scope. No new URL fetch. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found, checked the existing 2 MiB limit and unchanged transport.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no change to credentials or cryptographic operations.
- A05 Injection: not found in the escaped print primitive. F12 corrects the proposed checks.
- A06 Insecure design / API6: found F1–F4, F6–F9, F11. Reviewed all abuse cases.
- A07 Authentication / API2: n/a, existing application identity and session flow unchanged.
- A08 Data integrity: found F2, F3, F9, F11, F13. Checked immutable revisions, owner constraints and correction order.
- A09 Logging and alerting: found F5, F14. No alerting changes.
- A10 Exceptional conditions: found F4, checked stale, locked, corrected, uncertain and refresh-failed paths.
- API3 Object properties: not found, strict four-text input and server-owned actor, time and revision.
- API4 Resource consumption: found F10, checked body, text and history bounds.
- API9 Inventory: not found, each documented endpoint has a consumer.
- API10 Third-party APIs: n/a, no new integration.
Limitations: Read-only design review. No tests, gates or browser runs. No plan or implementation at this stage. Team identity could not be verified because origin/main was unreachable. The original paper forms and the separate staging migration were outside the reviewed checkout.
