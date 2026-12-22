# QC full inspection on main: DESIGN review, round 1

- Reviewed commit: 8e324418e
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (5 high, 4 medium, 1 low)

The author checked each finding against the code before its disposition.

| ID | Disposition |
|---|---|
| F1 | Accepted. data.md → Units that stay in the lot; A10, AC46. A10 adds a refusal, so the user confirms it in the start bundle |
| F2 | Accepted. The same table covers a reversal alone, a replacement, and a quality correction; AC32 and AC44 |
| F3 | Accepted. The plan reads the undecided quantity minus the carried issue, and "Cek lagi" carries 0; data.md has both tables |
| F4 | Accepted. BR4 compares with the quantity without the carried issue; AC48 |
| F5 | Accepted. data.md → Lines for Purchasing, api.md → Changed readers, the PO detail in ui.md, and the fixture of AC42 |
| F6 | Accepted. A quality draft names its check and its action; ui.md → States, AC47 |
| F7 | Accepted. BR20 names the three forms, and AC45 uses "Mulai dari awal" and the failed read |
| F8 | Accepted in another way: a corrected Cek ulang starts an empty form, which is the behavior of today. AC40 now says so |
| F9 | Accepted. I7 freezes the marker of a RECHECK |
| F10 | Accepted. The findings are anchored to `main` |

## Reply of the reviewer

```text
Verdict: REVISE
Summary: [Certain] I reviewed the five DESIGN documents at 8e324418e against main. BR19 leaves paths that can consume reserved issues, restore an invalid balance, or count the same units twice. The design needs explicit rules for those paths, sampling, Purchasing history, and draft recovery before approval.

Findings:
- id: F1
  severity: high
  rule: BR19, S12, D14, T07
  path: docs/modules/qc/full-inspection/data.md:118-124
  evidence: On a counted non-DIRECT lot of 1,000, a RECHECK sets five units aside. A manual HOLD issue of 997 can leave three. The current guards check free HOLD, an open HOLD status and RELEASED only (qc/internal/goods-issue.shared.ts:43-67,175-198). Reversing a loan return uses those same guards (qc/issue/issue.service.ts:633-639). The REJECT calculation caps five at three (decision-calculation.ts:159-164). A debit of 1,000 even ends the lot (final-decision-calculation.ts:26).
  fix: Define the minimum remaining HOLD for each affected debit under the lot lock. Protect carried units and leave a checkable balance while RECHECK waits. Cover both debit paths, aggregated lines, and both race orders with a quality check.
- id: F2
  severity: high
  rule: BR19, AC44, A9, D12–D14
  path: docs/modules/qc/full-inspection/flow.md:33-49
  evidence: AC44 guards a new count. A reversal alone bypasses postCount (incoming-count-posting.shared.ts:312,348-370). Receive five, confirm a surplus count of 1,000, then record a RECHECK with seven issues. Reversing the count restores five while seven remain carried. The provisional plan gets −2 and parseQuantity throws (sampling-plan.calc.utils.ts:89-93,126). A second path starts with RECHECK 5, HOLD 9, then Cek lagi releasing two issues before counting. Count three while the earlier five are excluded. Correct that Release. The restored HOLD has three units and five carried issues. A6 checks only zero.
  fix: Check the projected balance and surviving history before committing either correction. Reject an impossible restoration with a documented error and recovery order. Allow an atomic replacement whose final state is valid. Qualify AC32 at README.md:153 so zero remains valid only without an open quality HOLD or carried issues. Test equality, underflow and rollback.
- id: F3
  severity: high
  rule: BR19, A9, S10, S12
  path: docs/modules/qc/full-inspection/data.md:112-119
  evidence: A counted lot normally uses accepted_qty for planQuantity (incoming-decision-view.shared.ts:68-78). Start with 1,000, five visual issues and a passing destructive test of 13 during RECHECK. HOLD becomes 987. Subtracting five from accepted_qty gives a live plan of 995, but the sample bound is 982. A chosen full plan requests 995 and cannot pass assertSpecialSamplesFit (incoming-decision-rules.shared.ts:228-242,249-251). Also, an open HOLD still carries the five for sorting. Its live plan already serves Cek lagi before the replacement exists (incoming-decision-view.shared.ts:103-109). Applying the same five there samples replaced goods on the wrong basis.
  fix: Define the available quantity for each action. Exclude units already issued once. Reset prior issues for the proposed Cek lagi sample and its bounds, while retaining them for the open HOLD and sort. Specify identical visual and special plan keys across detail, chosen versions and save. Cover destructive issues and the AC39 replacement before and after correction.
- id: F4
  severity: medium
  rule: BR4, BR19, A9
  path: docs/modules/qc/full-inspection/README.md:97
  evidence: With 1,000 undecided and five set aside, a chosen full visual plan examines all 995 remaining units. If that check finds nine issues, 995 is still smaller than the unchanged undecided quantity of 1,000. The numerical BR4 test offers a sort although its first sentence forbids one. A move from that HOLD has the same ambiguity.
  fix: Compare visual coverage with the quantity available to that check after excluding previous carried issues. Specify the basis for a later move. Test both refusals and the ordinary partial sample in AC38.
- id: F5
  severity: high
  rule: BR19, AC42, S05, S13, D09
  path: docs/modules/qc/full-inspection/api.md:99
  evidence: In AC36 the RECHECK owns its sample. The final decision points to Cek 2 (incoming.decision.service.ts:296-300, incoming.final-decision.service.ts:122-125). The earlier five are not children of Cek 2. Removing the RECHECK exclusion at reject-followup.shared.ts:72 cannot retrieve them. The current follow-up preserves lines as of each decision, including VOIDED rows. Its photo authorization uses the same lines (:69-72,99-117,143-152). A current-lot sum loses the original evidence after correction or attaches a later check to an older follow-up.
  fix: Define an ordered, batched lot history as of each final decision for Purchasing. Use the same qualifying lines for the PO detail and photo access. Test a voided rejection followed by new checks, plus excluded destructive, replaced, corrected and other-PO photos. Give AC42 a COUNT or DIRECT fixture with a photo, since LEGACY creates no follow-up (incoming-decision-posting.shared.ts:107-110). Add the PO consumer and permission to ui.md and the affected Purchase scope to README.md:22-23.
- id: F6
  severity: high
  rule: BR19, BR20, AC37, H06
  path: docs/modules/qc/full-inspection/ui.md:173-177
  evidence: The design restores older drafts and keeps stale entries. The draft key contains account, form and lot only (use.qc-draft.ts:8-10). Save a draft with five issues on device A. On device B save those five as RECHECK. Reopen A on Cek 2. The draft restores its lines against fresh versions (use.incoming-decision-form.ts:158-160,209-215,477-479). Releasing the unchanged five proposes ten rejects. Waiting for the read or reloading the tab does not prevent this. A draft from a different HOLD can also populate the wrong result.
  fix: Bind draft applicability to the check or predecessor and the action, including the owning HOLD. Define safe recovery for unmarked drafts and stale forms when the check changes. Keep incompatible entries available separately and start the new check empty. Cover same-lot progression, a stale retry, and opening then closing another stage.
- id: F7
  severity: medium
  rule: BR20, AC45, DS-O05, DS-W01
  path: docs/modules/qc/full-inspection/README.md:166
  evidence: AC45 asks for Buang after a successful stored draft read. The dialogs suppress that prompt when the draft is kept (incoming-decision-dialog.tsx:71, count-lot-dialog.tsx:101). The stored draft action is Mulai dari awal (lot-draft-notice.tsx:8, final-decision/README.md:287). Buang discards unsaved edits when storage is unavailable. BR20 says a lot form, but AC45 omits Keputusan Akhir, which uses the same hook (incoming-final-dialog.tsx:111-115).
  fix: Specify the participating forms and distinguish successful restore and reset from failed storage and discard. Test delayed reads, close or lot switch before completion, A to B to A, and preservation of an uncertain attempt. Include the final dialog or state the scope limit explicitly.
- id: F8
  severity: medium
  rule: AC40, BR19
  path: docs/modules/qc/full-inspection/README.md:161
  evidence: AC40 says the corrected RECHECK supplies its entries “as today”. In incoming-decision-forms.ts:206-225, (result === "RECHECK") !== reversed is false for a reversed RECHECK. A lone corrected check therefore supplies no entries. With an earlier live RECHECK, the helper may copy the earlier carried lines instead.
  fix: Specify AC40 as changed behavior. Give the just-corrected check precedence over older entries. Define which visual lines, reusable photos and special-test fields return. Test RECHECK 5, RECHECK 3, reverse the second. Only five remain carried and only the corrected entries may prefill.
- id: F9
  severity: medium
  rule: A8, BR17, BR19, D13, S13
  path: docs/modules/qc/full-inspection/data.md:85-97
  evidence: A8 makes deviation_reason determine whether stock counts toward REJECT. I7 freezes orders and results, then names full_count, checked_qty and recheck_reason on other checks. It leaves deviation_reason on an ordinary RECHECK mutable. The existing CHECK accepts null or nonblank text (20261216094251_qc_lot_quality/migration.sql:132-135). Clearing the reason drops five units. Adding one to an old check activates historical rejects. The current writer does drop unsolicited reasons (incoming.decision.service.ts:299-300).
  fix: Protect the RECHECK marker and its classification on both row images in the update guard. Preserve legacy nulls and the deployment window for old inserts. Cover both marker changes and retain correction by reversal.
- id: F10
  severity: low
  rule: docs/conventions/discovery.md §5
  path: docs/modules/qc/full-inspection/README.md:29-66
  evidence: The findings still name staging migrations 20261221090600 and 20261222090400. Main has 20261217090100_qc_check_outcome:30 and 20261221152205_qc_special_test:147. The 500-weight limit is in incoming-count.schema.ts:12,56. The correction permissions are in incoming.service.ts:449-454. The reason logic is in decision-calculation.ts:168-172. The PurchaseOrderItem claim lacks a line (schema.prisma:1976). The draft reader and final-decision callers are absent.
  fix: Anchor the findings to main with the real paths and lines. Name the affected plan, final decision, Purchasing photo, print and draft callers. Keep historical staging references separately.

Coverage: DESIGN round 1 at 8e324418e. Read AGENTS.md, CLAUDE.md, product context, review instructions, the five full-inspection documents and prior design dispositions. Checked BR19–BR20, AC36–AC45, AB12, A8–A9, interactions with approved rules, I1–I7, SOP decisions, consumers, screens, permission cells and error paths. All listed endpoints have consumers. All new AC rows name screens. Checked both rule catalogs, review, security and auth checklists, module documentation, discovery, testing policy and relevant DESIGN rules. Compared the named shared calculations, incoming services, internal rules, views, count posting, corrections, Purchasing, forms, print, QC migrations and related stock and draft callers. Short references use packages/shared/src/qc/incoming, apps/api/src/modules/application, apps/api/prisma/migrations and apps/web/src/features/qc.
### Coverage (owasp.md)
- Idempotency: not found. Checked actor scope, optional hash inputs, correction hash, two replay reads, AB3, AB9 and lost-answer rules. Verify FS10 key reuse and T08 in CODE.
- Race conditions: found F1, F2 and F6. Checked PO, Incoming and lot locks, correction order, competing stock paths and delayed draft reads.
- N+1: not found. Manually checked batched history, test, plan and follow-up reads and web detail calls. Keep F5 batched. Verify exact FQ07 calls in CODE.
- A01 Access control / API1 / API5 / API7: found F5 for historical photo scope. Checked action keys, category grants, lot ownership and photo membership. No user URL. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: not found. Existing body limits and application route group remain. No header or CORS change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No change to credentials, secrets or transport.
- A05 Injection: not found. Checked bounded reason fields, existing print renderer and parameterized database reads. No new raw HTML or dynamic SQL proposed.
- A06 Insecure design / API6: found F1–F6 and F9. Checked abuse cases, quantity authority and sensitive transitions.
- A07 Authentication / API2: not found. Existing application identity and replay category checks remain.
- A08 Data integrity: found F1–F6 and F9. Checked stock conservation, correction history, marker stability and draft reuse. No callbacks or new jobs.
- A09 Logging and alerting: not found. Move specifies audit and activity records. No alerting change proposed.
- A10 Exceptional conditions: found F2, F3, F6–F8. Checked invalid balances, refusal recovery, draft failure and stale entries.
- API3 Object properties: not found. Strict inputs, server-computed quantities and actor, and optional mapped responses checked.
- API4 Resource consumption: not found. Checked three-recheck limit, photo caps, weight cap, bounded text and batched reads. No new list.
- API9 Inventory: not found. The new move is an application endpoint with a dialog consumer. No public or integration route added.
- API10 Third-party APIs: n/a. No new third-party response handling.
Limitations: Static DESIGN review only. No implementation, tests, gates, browser checks or database inspection ran. The earlier feature branches and plan were outside scope. team:whoami could not reach origin/main. The detached target SHA matched and all review evidence was available locally.
```
