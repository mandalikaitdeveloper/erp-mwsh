# Review — qc form templates, DESIGN r2

- Reviewed SHA: b26035a00 (delta from 7fd4a275a)
- Reviewer: codex on Orca, model gpt-6.3-astra, effort high, detached review worktree `tuskfish-review`
- Author: claude-opus-5-6 (this session)
- Verdict: REVISE (1 high, 2 medium, 3 low)

## Dispositions

All six findings are **accepted**.

| Finding | Fix |
|---|---|
| F1 | A stale refusal closes the dialog and drops the files. A new upload needs a new opening (ui.md, AB7) |
| F7 | BR19 names the released count of 0 (A6, shown to the user in the start bundle). AC16 and AC24 have a count above 0. No quantities for this case |
| F8 | The held quantity of a quantity Hold is `received_qty` of its lot (api.md, ui.md) |
| F12 | AB5 has separate results for (a) and (b) |
| F16 | Line anchors added |
| F17 | data.md no longer claims the lock order for equal times |

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] I checked all 16 accepted findings against the five-file delta at b26035a00. The first upload now uses the opening version, but a stale retry can still lock different text against the same signed file. Resolve the retry, zero-count status and quantity source before approval.

Findings:
- id: F1
  severity: high
  rule: BR6, AB7, D14
  path: docs/modules/qc/form-templates/ui.md:82–86
  evidence: Open at v7 with signed A. B commits at v8. The first upload correctly fails, but the dialog keeps A and the next Unggah uses v8. No review step gates that click. The download is outside the modal on both pages (lot-ba-section.tsx:32, waiting-actions.tsx:63). Closing it clears a settled selection (use.ba-upload.ts:120–123). The warning alone leaves the original retry failure possible.
  fix: After a definite stale refusal, block submission until the operator reviews the refreshed BA. Require a new selection or explicit confirmation tied to that version on both pages. Keep uncertain resends identical. Extend AB7 through the second click and another intervening edit.
- id: F7
  severity: medium
  rule: BR19, AC16, AC24, AC28
  path: docs/modules/qc/form-templates/README.md:153
  evidence: Receive 1,000 and release 0 without a quality check. AC16 at line 141 requires BELUM SELESAI. AC28 and flow.md:87 require ISSUE. With quality released first, AC24 at line 149 instead requires MENUNGGU KEPUTUSAN RILIS. BR19 at line 107 still lacks the zero exception. No DECIDED row exists, so flow.md:71 and ui.md:145 also yield Good 0 and Issue 0 under ISSUE.
  fix: Insert the A6 exception into BR19 before HOLD and READY. Limit AC16 and the waiting case of AC24 to positive undecided quantities. Specify the displayed quantities or omit the breakdown for this no-decision case. Preserve BR20.
- id: F8
  severity: medium
  rule: BR12, BR24, AC2
  path: docs/modules/qc/form-templates/api.md:13–15
  evidence: The added source list assigns held_qty to counts and decisions. Only decisions have it (packages/shared/src/qc/incoming/incoming.schema.ts:474–497,522). With 1,000 received and 800 counted on Hold, the quantity BA holds 1,000. Both baCountHoldOf and the print read lot.received_qty (incoming-decision-forms.ts:155, count-report-print.ts:53).
  fix: Map quantity Holds to lot.received_qty and quality Holds to decision.held_qty in the source list and dialog header. Keep count.actual_qty for the comparison.
- id: F12
  severity: low
  rule: FS03, T11
  path: docs/modules/qc/form-templates/README.md:166
  evidence: AB5 still gives all four outputs one expectation for any of three inputs. A script string only in a BA text must be absent from the inspection form (ui.md:147). A test name cannot appear in the text history.
  fix: Give separate assertions for BA fields in both BAs and history, and a check note or test name in the inspection form. Assert absence of the four BA fields there.
- id: F16
  severity: low
  rule: discovery.md §5
  path: docs/modules/qc/form-templates/README.md:42–53
  evidence: The new Reuse and Recommendation entries address the missing sections. The upload permissions, lotSteps, print permissions and layout still lack line anchors. The new qc.shared.ts and print-report.ts reuse references also omit them.
  fix: Add the relevant anchors, including attachment.service.ts:120–121,191–204, final-decision-calculation.ts:23, use.lot-print.ts:12, qc.shared.ts:194–216,438 and print-report.ts:395,429,470.
- id: F17
  severity: low
  rule: BR10, D10
  path: docs/modules/qc/form-templates/data.md:77–80
  evidence: The new order is deterministic but cannot guarantee the stated lock order. At one changed_at, a quantity revision 8 followed by a quality revision 1 sorts the earlier change as newer. At the window boundary this can exclude the later change.
  fix: If lock order is required, use a per-lot increasing value such as the version after the write to break ties. Otherwise document the deterministic tie rule without claiming lock order. Cover equal timestamps across owners.

Coverage: DESIGN round 2, git diff 7fd4a275a..b26035a00 -- docs/modules, README.md, api.md, data.md, flow.md and ui.md under qc/form-templates. Checked the round 1 record and focused source references. F2, F3, F4, F5, F6, F9, F11, F13, F14 and F15 are resolved. F10 now has bounded indexed reads and deterministic selection, with the new ordering claim covered by F17. F1, F7, F8, F12 and F16 remain partial. AC18 and AC21 respect unchanged BR20.
### Coverage (owasp.md)
- Idempotency: not found, checked actor and operation scope, target and version hash, both replay paths and definite refusal codes.
- Race conditions: found F1, checked upload, correction order and replay under lock.
- N+1: not found, checked set-based current revisions, history candidates and predecessor reads.
- A01 Access control / API1 / API5 / API7: not found, checked category reauthorization, action grants and matrix. No new URL fetch. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a, unchanged limits and transport.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: found F12 in the proposed escaping checks.
- A06 Insecure design / API6: found F1, F7 and F8 in retry and print scenarios.
- A07 Authentication / API2: n/a, unchanged identity flow.
- A08 Data integrity: found F1 and F17, checked clearing, corrections, reopening and server totals.
- A09 Logging and alerting: not found, checked OMIT_BODY and non-replay activity logging before response. No alerting change.
- A10 Exceptional conditions: found F1, checked stale, locked and corrected paths.
- API3 Object properties: found F8 in the response field inventory. Server owns the result.
- API4 Resource consumption: not found, checked the 20-row per-owner and per-lot limits.
- API9 Inventory: not found, both PATCH routes and the detail GET have consumers.
- API10 Third-party APIs: n/a, no new integration.
Limitations: Read-only delta review at b26035a00. No file changes, tests, gates or browser runs. Team identity was unavailable because origin/main was unreachable. No review of implementation or physical signatures.
