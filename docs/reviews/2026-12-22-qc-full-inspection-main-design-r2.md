# QC full inspection on main: DESIGN review, round 2

- Reviewed commit: 56f722a2c (delta from 8e324418e)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (1 high, 4 medium, 1 low)

The author checked each finding against the code before its disposition.

| ID | Disposition |
|---|---|
| F1 | Accepted. The base of the entries is compared also when an open form takes a new version; AC47 |
| F2 | Accepted. A draft without a base is restored only on a lot without any quality check |
| F3 | Accepted. data.md separates the carried issue (REJECT) from the waiting issue (plan, bounds, BR4, A10); AC46 |
| F4 | Accepted. A quality correction names its own recovery: correct the count first; AC44 |
| F5 | Accepted for the missing Elements rows and the named commands. Rejected for the move of the two hooks to the outcome layer: `useQCMutation` (`apps/web/src/features/qc/incoming/qc-mutation.ts:47`) has this gap today, this change adds no write and no request field to the two commands, and the new refusal is a 400 before any write, as their present ones. `AGENTS.md` → Coding guidelines 6. Recorded as a follow-up in the README |
| F6 | Accepted. The callers are in the Codebase findings, with a mark for those that need the whole history |

## Reply of the reviewer

```text
Verdict: REVISE
Summary: [Certain] I checked the DESIGN delta at 56f722a2c against all ten dispositions from round 1. The main remaining risks are duplicate rejects after a stale refresh and a reservation that can outlive its final decision. Clarify draft identity, reservation expiry, correction recovery and lost answers before implementation.

Findings:
- id: F1
  severity: high
  rule: BR19, BR20, AC47
  path: docs/modules/qc/full-inspection/ui.md:183-189
  evidence: The new rule checks a stored draft on opening, yet STALE_VERSION keeps the entries. A leaves Cek 1 open with five issues. B saves those five as RECHECK. A gets 409 and accepts the refreshed plan. On main, acceptPlans sets the new row without resetting the issues (use.incoming-decision-form.ts:385-429). Save uses the refreshed versions (:460-481). Releasing the unchanged five now proposes ten rejects. AC47 covers only reopening.
  fix: Compare the predecessor and action on every refresh that can rebind entries, including Tampilkan Rencana Terbaru. Keep entries only for the same check. Start a changed check empty with the notice. Keep an uncertain attempt isolated with its original payload. Test the open-dialog race.
- id: F2
  severity: medium
  rule: BR20, BR19, H06
  path: docs/modules/qc/full-inspection/ui.md:184-186
  evidence: No BR19 issue does not establish the identity of an old draft. A saves a draft of a Release with sorting lines for HOLD A before deployment. B replaces A with HOLD B through Cek lagi. Neither has a RECHECK. The exception restores the old lines and release reason against B. The old key has no HOLD slug (use.qc-draft.ts:8-10). The same exception can restore entries after a reversed first RECHECK despite AC40.
  fix: Automatically restore an unmarked quality draft only when the history proves its stage. Otherwise keep it separate and start empty with the notice. Distinguish a marked first check with a null predecessor from a legacy draft. Test a replaced HOLD without carried issues.
- id: F3
  severity: medium
  rule: BR19, A10, S12
  path: docs/modules/qc/full-inspection/data.md:108-112,135-147
  evidence: All three eligibility conditions still hold after DECIDED. On a COUNT lot of 1,000, lend ten from HOLD, record RECHECK five, then Release zero and decide GOOD 985 and REJECT five. Return the ten without a sort. A reversal of that return leaves zero HOLD. A10 refuses it for the five already posted to REJECT. Main returns non-DIRECT loans to HOLD and permits this reversal (goods-issue.shared.ts:28,55-67 and issue.service.ts:468-471,632-639). The exemption for the final write does not cover later writes.
  fix: Distinguish historical lines from the outstanding reservation. End that reservation when an active DECIDED covers it. Recompute it on correction using restored stock. Test return and reversal after a final decision, then correction and another decision without losing the original evidence.
- id: F4
  severity: medium
  rule: AC44, A10, BR17
  path: docs/modules/qc/full-inspection/api.md:83
  evidence: The only recovery says “Koreksi Cek ulang dulu”. Before counting, record RECHECK five, HOLD nine, then Cek lagi releasing with two. Count three while the five are excluded. Correcting the Release would restore five and must fail. The suggested correction of the earlier RECHECK is itself blocked by the newer checks (incoming-decision-correction.shared.ts:31-37). No recovery order is given for this case.
  fix: Keep the AC44 message for a count against active issues. For a correction that would restore issues, direct the user to restore sufficient HOLD first. In this fixture correct the count above five, then retry the Release correction. Test rollback and the successful retry.
- id: F5
  severity: medium
  rule: A10, FS10, FS12, DS-M07, FQ08
  path: docs/modules/qc/full-inspection/api.md:83-96
  evidence: A10 changes quality correction and loan-return reversal. The lost-answer table covers count correction, Goods Issue reversal and loan return. Those are different commands. use.incoming.ts:314-324 and issue/use.issue.ts:100-107 use useQCMutation for the two affected commands. It changes the key on an edit and has no uncertain state (incoming/qc-mutation.ts:12-22,55-75). Lose a successful return-reversal answer and change the reason. The next request uses a new key and can report an already reversed event instead of replaying success.
  fix: Name both affected commands, their UI actions and their post-replay refusals. Apply the existing page-owned outcome flow to each affected write. Preserve the key, target and payload through uncertainty. Cover the lost reply, confirmed A10 refusal, generic rejection and refresh failure. Add the missing Goods Issue form and Balik Pengembalian Elements rows for AC46.
- id: F6
  severity: low
  rule: docs/conventions/discovery.md §5
  path: docs/modules/qc/full-inspection/README.md:27-73
  evidence: The migration references now match main. Round 1 F10 also requested the affected plan, final-decision and report callers. They remain absent. The draft reference identifies the form union and key only. In particular, the chosen-version reader drops RECHECK before computing planQuantity, and the report builds its defect sections from active decisions only.
  fix: Cite incoming.decision.service.ts:133-140, incoming-decision-view.shared.ts:103-109, incoming-decision-rules.shared.ts:228, incoming.final-decision.service.ts:94-102, quality-report-print.ts:76-80,121-123 and use.incoming-decision-form.ts:158-160,385-429. Identify which callers need the unfiltered history.

Coverage: DESIGN round 2, 8e324418e..56f722a2c. Checked the prior review and all changed hunks in README.md, ui.md, data.md and api.md against the relevant lifecycle and locks in unchanged flow.md. Checked BR19–BR20, AC32, AC36–AC48, AB12, A8–A10, BR4, I7, SOP decisions, consumer links, screen names and permission cells. The matrix has no empty cells. The PO detail consumes both changed reads. Round 1 F1 covers both debits while pending, with the later boundary in F3 above. R1 F2 covers projected balances but leaves recovery open. R1 F3–F5 address the sampling basis, coverage and historical PO line selection. R1 F6 remains partial. R1 F7–F9 resolve the three-form loading scope, empty correction start and marker freeze. R1 F10 remains partial.
Checked AGENTS.md, CLAUDE.md, product context, review prompt, discovery, module documentation, testing policy, relevant DESIGN rules, both catalogs and review, security and auth checklists. Compared the named shared calculations, Incoming decision and final services, rules, view, posting, corrections, QC migrations, Purchasing follow-up, forms, report, draft store and affected issue commands. Short code references are under apps/api/src/modules/application/qc, apps/web/src/features/qc and their incoming folders.
### Coverage (owasp.md)
- Idempotency: found F5. Checked operation and actor scope, optional hash fields, replay order, dialog key retention and the two legacy mutation paths.
- Race conditions: found F1. Checked competing form refreshes, PO, Incoming and lot locks, aggregate debits and atomic replacement. Parallel T07 evidence belongs to implementation.
- N+1: not found. Manually checked the batched PO history, shared photo membership, plan and detail reads. No proposed per-row HTTP call. Verify T09 and exact FQ07 calls in CODE.
- A01 Access control / API1 / API5 / API7: not found. Checked category read, receive, correction, release and issue keys, PO membership and photo scope. No user-supplied URL. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Application route group and existing body limits remain. No CORS or header change.
- A03 Supply chain: n/a. No dependency changes.
- A04 Cryptography: n/a. No credential, secret or transport changes.
- A05 Injection: not found. Checked bounded text, mapped print data and database filters. No new raw HTML or dynamic SQL.
- A06 Insecure design / API6: found F1–F4. Checked repeated checks, replacement, remaining quantities and correction order.
- A07 Authentication / API2: not found. Existing application identity and replay category checks remain.
- A08 Data integrity: found F1–F3. Checked carried lines, settled stock, historical photos, marker immutability and recovery across checks. No new callback or job.
- A09 Logging and alerting: not found. Existing correction and issue audit paths remain. The move records audit and activity. No alerting change.
- A10 Exceptional conditions: found F1, F2, F4 and F5. Checked delayed and failed draft reads, stale versions, invalid corrections and lost replies.
- API3 Object properties: not found. Checked strict inputs, server quantities, actor and mapped optional responses.
- API4 Resource consumption: not found. Checked recheck, photo, weight and reason limits and batched reads. No new list.
- API9 Inventory: not found. Changed reads have PO consumers. No public or integration route added.
- API10 Third-party APIs: n/a. No new third-party response handling.
Limitations: Static delta review only. No tests, gates, browser runs, database queries or earlier build branches. team:whoami could not reach origin/main. The requested detached SHA matched and the review evidence was available locally.
```
